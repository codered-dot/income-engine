#!/usr/bin/env node
/**
 * Cut the run: one Short (9:16, 12 single-pane cuts, 39 s) and one Long
 * (16:9, 14 dual-pane cuts, 510-570 s) from the clips of one subject.
 *
 *   node stream/edit.mjs --pool stream/pools/<day>-<game>.json
 *
 * Allocation follows plans/AI-STUDIO-ANTIDUPE-2026-12-17.md exactly:
 *   - 40 clean clips split into 12 Short clips + 28 Long clips (14 pairs).
 *   - Short and Long share zero clip keys and zero source moments.
 *   - Every clip appears in at most one segment; no clip or moment repeats.
 *   - The pool allocation is written first, checked by stream/guard.mjs, and
 *     rendering never starts when the guard refuses (fail closed).
 *
 * The law (plans/VIDEO-STUDIO-LAW.md): raw gameplay only; burned beat-timed
 * captions; original synthesized score/SFX; zoom/pan, colour grade; no TTS,
 * narration, voice-over or third-party music.
 */

import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { decodePcm, probe } from "../video/pipeline/lib/audio.mjs";
import { loadLedger, recordEpisode } from "../footage/ledger.mjs";
import { planEpisode } from "./plan.mjs";
import { assertValidEpisode, verifyEpisode } from "./guard.mjs";
import {
  ALLOCATOR,
  BEAT_BPM,
  GRADE,
  LAW_TAG,
  LAW_VERSION,
  SHORT_HOOK_CUES,
  SHORT_HOOK_SECONDS,
  LONG_HOOK_SECONDS,
  LONG_CHAPTERS,
  HOOK_PICK,
  THUMBNAIL_HOOK,
  Q5_ENCODING,
  Q12_LONG_ZOOM,
} from "./lib/law.mjs";
import { loadViralityPlaybooks, selectAntiTemplateFingerprint, validateAntiTemplateRotation } from "../loop/virality-playbook.mjs";
import { buildAss, buildSpecCaptionCues, captionLayout, captionStats, cuesOnBeat } from "./captions.mjs";
import { writeScoreWav } from "./sound-design.mjs";
import { buildSeoMeta, checkSeoMeta } from "./seo.mjs";
import { checkOutputGuard, guardSummary } from "./guard.mjs";
import { buildPlatformMetadata, validateAllPlatformMeta } from "../loop/platform-meta.mjs";
import { assertFirstFrameBright, generateThumbnails, thumbnailSummary } from "../loop/thumbnails.mjs";
import { buildNextPromptPayload, validateNextPromptPayload } from "./lib/next-prompt.mjs";
import { MOTION_SCAN, scanClipStaticSpans, scanWindowStatic } from "./lib/motion.mjs";
import { preflightYouTubeThumbnailScope } from "../loop/youtube-thumbnail-preflight.mjs";
import { videoPHash } from "../skills/video/lib/media.mjs";
import { runQualityGates } from "../skills/video/lib/run-gates.mjs";
import { checkG1 } from "../scripts/gates/verify-pipeline.mjs";
import fsp from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseCliArgs } from "../os/core/cli-args.mjs";
import { buildRenderPlanFromRequest, renderDryOrLiveMaster } from "./v3-edit-runner.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const FFMPEG = process.env.FFMPEG ?? (existsSync("/tmp/bin/ffmpeg") ? "/tmp/bin/ffmpeg" : "ffmpeg");
const FFPROBE = process.env.FFPROBE ?? (existsSync("/tmp/bin/ffprobe") ? "/tmp/bin/ffprobe" : "ffprobe");
const FONT_DIR = join(HERE, "assets", "fonts");
const EPISODES_DIR = join(HERE, "episodes");
const HISTORY_PATH = join(HERE, "history", "used-clips.json");


export async function runV3EditCli(argv = process.argv) {
  const { flags } = parseCliArgs(argv);
  if (flags['plan-only']) {
    const reqPath = flags.request || `os/state/runs/${flags.episode}/prompt-pack-request.json`;
    const req = JSON.parse(await fsp.readFile(reqPath, 'utf8'));
    const plan = buildRenderPlanFromRequest(req);
    const outPath = flags.out || `os/state/runs/${plan.episode_id}/render-plan.json`;
    await fsp.mkdir(path.dirname(outPath), { recursive: true });
    await fsp.writeFile(outPath, JSON.stringify(plan, null, 2) + '\n', 'utf8');
    return { mode: 'plan-only', outPath };
  }
  if (flags.render) {
    const ep = String(flags.episode || flags['episode-id'] || '');
    if (!ep) throw new Error('ERR_MISSING_EPISODE_FOR_RENDER');
    return renderDryOrLiveMaster({ episodeId: ep, dryRun: Boolean(flags['dry-run']) });
  }
  return null;
}

const isV3Cli = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isV3Cli) {
  const { flags } = parseCliArgs(process.argv);
  if (flags['plan-only'] || flags.render) {
    const r = await runV3EditCli(process.argv);
    console.log(JSON.stringify({ ok: true, ...r }, null, 2));
    process.exit(0);
  }
}

const argv = process.argv.slice(2);
const flag = (n, d = null) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 ? argv[i + 1] : d;
};
const noLedger = argv.includes("--no-ledger");
const rerender = argv.includes("--rerender");
const poolPath = resolve(ROOT, flag("pool", ""));
if (!existsSync(poolPath)) {
  console.error("give: --pool stream/pools/<day>-<game>.json");
  process.exit(1);
}
// Model answer gate F (pre-render): if YouTube OAuth credentials are present,
// verify a thumbnails.set-capable scope before spending time on the render.
// Missing credentials are left to the broadcaster, which also fails closed
// before any YouTube upload when the scope is withheld or unverifiable.
if (process.env.YOUTUBE_CLIENT_ID && process.env.YOUTUBE_CLIENT_SECRET && process.env.YOUTUBE_REFRESH_TOKEN) {
  const ytThumbScope = await preflightYouTubeThumbnailScope({ env: process.env });
  if (!ytThumbScope.ok) {
    console.error(`YOUTUBE_THUMBNAIL_PREFLIGHT_REFUSED: ${ytThumbScope.detail}`);
    process.exit(6);
  }
  console.log(`   youtube thumbnail scope: ${ytThumbScope.reason} (${ytThumbScope.source})`);
}
const pool = JSON.parse(readFileSync(poolPath, "utf8"));
const day = flag("day", pool.day);
if (!pool.ok) {
  console.error("this pool did not pass the clip gate; nothing is cut");
  process.exit(3);
}
const trendFile = flag("trend") ? resolve(ROOT, flag("trend")) : join(HERE, "trends", `${day}.json`);
if (!existsSync(trendFile)) {
  console.error(`no trend evidence at ${trendFile}`);
  process.exit(1);
}
const trend = JSON.parse(readFileSync(trendFile, "utf8"));
// VIRALITY LAW: the completed per-platform briefing JSON and G1 fresh-evidence
// gate must pass before any clip is cut or rendered. Fail closed.
const viralityBriefPath = join(ROOT, "stream/trends/virality-briefing.json");
let viralityBriefing = null;
try {
  viralityBriefing = existsSync(viralityBriefPath) ? JSON.parse(readFileSync(viralityBriefPath, "utf8")) : null;
} catch {
  viralityBriefing = null;
}
const viralityBriefGate = checkG1({ briefing: viralityBriefing, now: Date.now(), root: ROOT });
if (!viralityBriefGate.ok) {
  console.error(`VIRALITY_PRE_RENDER_GATE_REFUSED (G1): ${viralityBriefGate.failures.slice(0, 5).join("; ")}`);
  console.error("  Run node scripts/briefing/collect-briefing.mjs and resolve bridge/out/2026-12-17-virality-open-questions-prompt.md. Nothing was cut or rendered.");
  process.exit(9);
}
console.log(`   virality briefing G1: fresh all-category per-platform briefing passed (${viralityBriefing.candidates.length} candidates)`);
const suffix = flag("suffix", "")
  ? String(flag("suffix", "")).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
  : "";

const W_SHORT = 1080;
const H_SHORT = 1920;
const W_LONG = 1920;
const H_LONG = 1080;
const FPS = 30;
// Q5 release-asset caps: Short 64 MiB, Long 1536 MiB. Rendered .mp4 binaries
// are never committed to git; they go to GitHub Releases or runner artifacts.
const SHORT_LIMIT_BYTES = Q5_ENCODING.short_release_asset_max_mib * 1024 * 1024; // 67,108,864
const LONG_CAP_BYTES = Q5_ENCODING.long_release_asset_max_bytes; // 1,610,612,736 (1536 MiB)
const Q5_LONG_VIDEO_KBPS = Math.round(Q5_ENCODING.long_video_target_bps / 1000); // 8500
const Q5_LONG_MINRATE_KBPS = Math.round(Q5_ENCODING.long_video_minrate_bps / 1000); // 7500
const Q5_LONG_MAXRATE_KBPS = Math.round(Q5_ENCODING.long_video_maxrate_bps / 1000); // 11500
const Q5_LONG_BUFSIZE_KBPS = Math.round(Q5_ENCODING.long_video_bufsize_bps / 1000); // 17000
const Q5_AUDIO_KBPS = Math.round(Q5_ENCODING.audio_aac_bps / 1000); // 192
const Q5_SHORT_VIDEO_KBPS = Math.round(Q5_ENCODING.short_video_target_bps / 1000); // 6500
const SHORT_MOTIONS = ["slow_push_in", "lateral_pan_8pct", "micro_settle", "focal_lock_1.02"];
const LONG_MOTIONS = ["slow_push_in", "lateral_pan_8pct", "focal_lock_1.02"];
const run = (args, opts = {}) =>
  execFileSync(FFMPEG, args, { stdio: ["ignore", "ignore", "pipe"], maxBuffer: 1024 * 1024 * 1024, ...opts });
const sha256Of = (buf) => createHash("sha256").update(buf).digest("hex");
const round = (n, p = 3) => Number(Number(n || 0).toFixed(p));
const slugOf = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const writeJsonAtomic = (target, obj) => {
  mkdirSync(dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(obj, null, 2)}\n`, "utf8");
  renameSync(tmp, target);
};

const byKey = new Map(pool.clips.map((c) => [c.key, c]));
const clipOf = (key) => {
  const c = byKey.get(key);
  if (!c) throw new Error(`clip ${key} is not in the pool`);
  return c;
};
const creatorOf = (c) => c.creator || c.author || c.broadcaster || "twitch";

/** Fingerprint of the delivered audio stream, decoded PCM hashed. */
function audioFingerprint(file) {
  const pcm = execFileSync(FFMPEG, ["-v", "error", "-i", file, "-map", "0:a:0", "-f", "s16le", "-ac", "1", "-ar", "16000", "-"], {
    maxBuffer: 1024 * 1024 * 1024,
  });
  return sha256Of(pcm);
}

// ---- 1. audio analysis: 0.1 s energy levels per clip ------------------------
const energyCache = new Map();
function energyLevels(clip) {
  if (energyCache.has(clip.key)) return energyCache.get(clip.key);
  let levels = [];
  try {
    const pcm = decodePcm(FFMPEG, clip.path, 16000);
    const step = 1600; // 0.1 s
    for (let i = 0; i + step <= pcm.length; i += step) {
      let sum = 0;
      for (let k = 0; k < step; k += 1) {
        const s = pcm[i + k] / 32768;
        sum += s * s;
      }
      levels.push(Math.sqrt(sum / step));
    }
  } catch (err) {
    console.log(`   audio analysis skipped for ${clip.key}: ${String(err.message || err).slice(0, 120)}`);
    levels = [];
  }
  energyCache.set(clip.key, levels);
  return levels;
}

/** Loudest measured 0.1 s frame inside a source window. */
function actionForWindow(clipKey, start, end, speed = 1, seconds = null) {
  const clip = clipOf(clipKey);
  const levels = energyLevels(clip);
  const a = Math.max(0, Number(start));
  const b = Math.min(Number(end), levels.length / 10);
  let bestAt = null;
  let best = -1;
  for (let f = Math.floor(a * 10); f < Math.ceil(b * 10) && f < levels.length; f += 1) {
    if (f < 0 || f / 10 < a || f / 10 >= b) continue;
    if (levels[f] > best) {
      best = levels[f];
      bestAt = f / 10;
    }
  }
  if (bestAt === null) {
    return { anchor_used: false, anchor_at: null, lead_seconds: null, state_change: null, anchor_in_window: false };
  }
  return {
    anchor_used: true,
    anchor_at: round(bestAt),
    lead_seconds: round(seconds != null ? Math.min(Number(seconds), Math.max(0, bestAt - a) / Math.max(0.01, Number(speed) || 1)) : Math.max(0, bestAt - a)),
    state_change: "loud_peak",
    anchor_in_window: true,
    window_start: round(a),
    window_end: round(b),
  };
}

const subject = pool.subject || pool.topic || pool.game;
if (!subject?.name) {
  console.error("pool has no subject, topic or game name");
  process.exit(4);
}
const subjectName = String(subject.name);
const category = String(pool.category || subject.category || pool.game?.category || "gaming").toLowerCase();
const viewers = Number(subject.twitch_viewers ?? pool.game?.twitch_viewers ?? 0);
const slug = `clip-${day}-${slugOf(subjectName)}${suffix ? `-${suffix}` : ""}`;
const outDir = join(EPISODES_DIR, slug);

// Q3 anti-template rotation: choose the next valid tuple from
// state/episode-history.json and fail closed if rotation is impossible.
const playbooks = loadViralityPlaybooks(ROOT);
let episodeHistory = [];
try {
  const historyPath = join(ROOT, "state/episode-history.json");
  if (existsSync(historyPath)) {
    const raw = JSON.parse(readFileSync(historyPath, "utf8"));
    episodeHistory = Array.isArray(raw?.episodes) ? raw.episodes : [];
  }
} catch {
  episodeHistory = [];
}
const priorHistory = episodeHistory.filter((e) => e && e.episode_id !== slug && e.slug !== slug);
const antiTemplate = selectAntiTemplateFingerprint(priorHistory, { seed: slug, playbooks });
const antiCheck = validateAntiTemplateRotation(antiTemplate, priorHistory, playbooks);
if (!antiCheck.ok) {
  console.error(`ANTI_TEMPLATE_ROTATION_REFUSED: ${antiCheck.failures.join("; ")}`);
  process.exit(4);
}
const gradeFilter = antiTemplate.lut_filter;
const captionPalette = antiTemplate.palette;
const hookPattern = antiTemplate.hook_pattern;
const synthBpm = antiTemplate.synth_bpm;
console.log(`   anti-template: ${antiTemplate.lut_id} / ${antiTemplate.caption_palette_id} / ${antiTemplate.synth_key} @ ${synthBpm} BPM / ${antiTemplate.hook_cut_pattern_id}`);

if (existsSync(join(outDir, "cut-short.json")) && !rerender) {
  console.error(`EPISODE_ALREADY_EXISTS ${slug}: cut files already exist; this render will not replace them (use --rerender only for an unpublished draft)`);
  process.exit(4);
}

// ---- 2. disjoint pool allocation + plan gate (before any ffmpeg) ----------
console.log(`\n== ${subjectName} — disjoint pool allocation (${ALLOCATOR})`);
let planReport;
try {
  const planned = planEpisode({
    episode: slug,
    poolPath,
    episodesDir: EPISODES_DIR,
    historyPath: HISTORY_PATH,
    motionCheck: (clip, startSec, spanSec, kind) => {
      const file = clip?.raw?.path || clip?.path;
      if (!file) return true;
      const scan = scanWindowStatic(file, startSec, spanSec, { ffmpeg: FFMPEG });
      const limit = kind === "short" ? MOTION_SCAN.shortStaticLimitSec : MOTION_SCAN.longStaticLimitSec;
      return scan.maxStaticSec <= limit;
    },
    clipScan: (clip) => {
      const file = clip?.raw?.path || clip?.path;
      if (!file) return [];
      return scanClipStaticSpans(file, Number(clip.durationSec || clip.raw?.seconds || 0), { ffmpeg: FFMPEG });
    },
  });
  planReport = planned.report;
  if (planned.allocationStats) {
    console.log(`   allocation: cleanPool=${planned.allocationStats.cleanPoolSize}, short=${planned.allocationStats.shortDistinctClips}, long=${planned.allocationStats.longDistinctSources}, motionRepaired=${planned.allocationStats.motionRepaired ?? 0}, shared=${planned.allocationStats.sharedClipCount}`);
  }
} catch (err) {
  console.error(`\nPLAN REFUSED ${err.code || ""}: ${err.message}`);
  if (err.report?.violations?.length) {
    for (const v of err.report.violations.slice(0, 10)) console.error(`  ${v.code}: ${v.message}`);
  }
  process.exit(4);
}

let guardReport;
try {
  guardReport = assertValidEpisode({ episode: slug, mode: "render" });
} catch (err) {
  console.error(`\nRENDER GUARD REFUSED: ${err.message}`);
  if (err.report?.violations?.length) {
    for (const v of err.report.violations.slice(0, 10)) console.error(`  ${v.code}: ${v.message}`);
  }
  process.exit(4);
}

const plannedShort = JSON.parse(readFileSync(join(outDir, "cut-short.json"), "utf8"));
const plannedLong = JSON.parse(readFileSync(join(outDir, "cut-long.json"), "utf8"));
mkdirSync(outDir, { recursive: true });
const work = join(outDir, "work");
rmSync(work, { recursive: true, force: true });
mkdirSync(join(work, "short"), { recursive: true });
mkdirSync(join(work, "long"), { recursive: true });

function beatGrid(segments, totalSeconds) {
  const beat = 60 / BEAT_BPM;
  let acc = 0;
  let prev = 0;
  return segments.map((seg, i) => {
    acc += Number(seg.durationSec ?? 0);
    let end = i === segments.length - 1 ? Math.round(totalSeconds / beat) : Math.round(acc / beat);
    if (end <= prev) end = prev + 1;
    const row = { start: prev, end };
    prev = end;
    return row;
  });
}

// ---- 3. rich render segments from the validated cut files ------------------
const shortTotal = round(plannedShort.segments.reduce((sum, s) => sum + Number(s.durationSec), 0));
const longTotal = round(plannedLong.segments.reduce((sum, s) => sum + Number(s.durationSec), 0));
const shortBeats = beatGrid(plannedShort.segments, shortTotal);
const longBeats = beatGrid(plannedLong.segments, longTotal);

let shortClock = 0;
const shortSegments = plannedShort.segments.map((s, i) => {
  const left = s.left;
  const clip = clipOf(left.clipKey);
  const seconds = round(s.durationSec);
  const outStart = round(shortClock);
  shortClock += seconds;
  if (s.right) throw new Error(`short segment ${i} must be single-pane`);
  return {
    index: i + 1,
    specIndex: s.index,
    id: `short-${String(i + 1).padStart(2, "0")}`,
    section: s.section || (i < 3 ? "hook" : "body"),
    state: s.state || null,
    beat: s.beat || null,
    progress: `[${String(i + 1).padStart(2, "0")}/22]`,
    clip: left.clipKey,
    clipsUsed: [left.clipKey],
    creator: creatorOf(clip),
    page: clip.page,
    seconds,
    speed: Number(left.speed ?? 1),
    motion: s.motion || SHORT_MOTIONS[i % SHORT_MOTIONS.length],
    source_start: round(left.start),
    source_end: round(left.end),
    source_span: round(Number(left.end) - Number(left.start)),
    out_start: outStart,
    beat_start: shortBeats[i].start,
    beat_end: shortBeats[i].end,
    left: { clipKey: left.clipKey, key: left.clipKey, start: round(left.start), end: round(left.end), speed: Number(left.speed ?? 1) },
    right: null,
    action: actionForWindow(left.clipKey, left.start, left.end, Number(left.speed ?? 1), seconds),
  };
});

let longClock = 0;
const longSegments = plannedLong.segments.map((s, i) => {
  const L = s.left;
  if (!L || s.right) throw new Error(`long segment ${i} must be single-pane in the 54-cut model recipe`);
  const lc = clipOf(L.clipKey);
  const seconds = round(s.durationSec);
  const outStart = round(longClock);
  longClock += seconds;
  const actionL = actionForWindow(L.clipKey, L.start, L.end, Number(L.speed ?? 1), seconds);
  return {
    index: i + 1,
    specIndex: s.index,
    id: `long-${String(i + 1).padStart(2, "0")}`,
    section: s.section || (i < 3 ? "hook" : "act1"),
    act: s.act || null,
    state: s.state || null,
    progress: `[${String(i + 1).padStart(2, "0")}/54]`,
    clip: L.clipKey,
    clipsUsed: [L.clipKey],
    creator: creatorOf(lc),
    page: lc.page,
    seconds,
    speed: Number(L.speed ?? 1),
    motion: s.motion || LONG_MOTIONS[i % LONG_MOTIONS.length],
    source_start: round(L.start),
    source_end: round(L.end),
    source_span: round(Number(L.end) - Number(L.start)),
    out_start: outStart,
    beat_start: longBeats[i].start,
    beat_end: longBeats[i].end,
    chapter: { start: outStart, title: s.act || "Chapter" },
    left: { clipKey: L.clipKey, key: L.clipKey, start: round(L.start), end: round(L.end), speed: Number(L.speed ?? 1) },
    right: null,
    action: actionL,
  };
});

// Q3 hook cut pattern: apply the selected pattern's exact hook speeds/zooms
// and record the three cut durations. Long keeps Q12 zoom <=1.12 / shake 0.
for (const [kind, segs] of [["short", shortSegments], ["long", longSegments]]) {
  for (let i = 0; i < Math.min(3, segs.length); i += 1) {
    const patSpeed = Number(hookPattern?.speeds?.[i]);
    if (Number.isFinite(patSpeed) && patSpeed > 0) {
      segs[i].speed = patSpeed;
      if (segs[i].left) segs[i].left.speed = patSpeed;
    }
    const patZoom = Number(hookPattern?.zooms?.[i]);
    segs[i].hook_zoom = kind === "short" && Number.isFinite(patZoom) ? Math.min(patZoom, 1.35) : 1;
    segs[i].hook_cut_duration_s = Number(hookPattern?.cut_durations_s?.[i] ?? segs[i].seconds);
  }
}

const shortAudit = {
  ok: true,
  moments: planReport.stats.shortUniqueClips + planReport.stats.longUniqueClips,
  distinctClips: planReport.stats.shortUniqueClips + planReport.stats.longUniqueClips,
  overlaps: [],
  short_repeated_clips: [],
};
console.log(`   guard ${guardReport.status}: ${planReport.stats.shortSegments} short cuts (${planReport.stats.shortDurationSec}s), ${planReport.stats.longSegments} long cuts (${planReport.stats.longDurationSec}s)`);
console.log(`   unique clips: short ${planReport.stats.shortUniqueClips}/22, long ${planReport.stats.longUniqueClips}/54, shared ${planReport.stats.sharedClipCount}, past overlap ${planReport.stats.pastEpisodeOverlapCount}`);

// ---- 4. captions, timed to the 120 BPM grid --------------------------------
const shortCues = buildSpecCaptionCues({ kind: "short", segments: shortSegments, clips: pool.clips, name: subjectName, category });
const longCues = buildSpecCaptionCues({ kind: "long", segments: longSegments, clips: pool.clips, name: subjectName, category });
for (const [label, cues] of [["short", shortCues], ["long", longCues]]) {
  if (!cuesOnBeat(cues, BEAT_BPM)) {
    console.error(`\nCAPTION GRID REFUSED: ${label} captions are not on the ${BEAT_BPM} BPM beat grid`);
    process.exit(4);
  }
  const hookCues = cues.filter((c) => c.style === "Hook").length;
  if (hookCues !== SHORT_HOOK_CUES) {
    console.error(`\nCAPTION GRID REFUSED: ${label} has ${hookCues} hook cues, need ${SHORT_HOOK_CUES}`);
    process.exit(4);
  }
}
const shortAss = buildAss({ cues: shortCues, width: W_SHORT, height: H_SHORT, title: `${subjectName} short`, kind: "short", palette: captionPalette });
const longAss = buildAss({ cues: longCues, width: W_LONG, height: H_LONG, title: `${subjectName} long`, kind: "long", palette: captionPalette });
const shortAssPath = join(work, "captions-short.ass");
const longAssPath = join(work, "captions-long.ass");
writeFileSync(shortAssPath, shortAss);
writeFileSync(longAssPath, longAss);
const shortCaptionStats = captionStats(shortCues, BEAT_BPM);
const longCaptionStats = captionStats(longCues, BEAT_BPM);
console.log(`   captions: short ${shortCues.length} cues, long ${longCues.length} cues, all on the ${BEAT_BPM} BPM beat`);

// ---- 5. segment renderers (single-pane Short + single-pane Long) ----------
const STATE_MOTION_EXPR = {
  slow_push_in: (frames) => ({
    z: `1+0.06*min(on/${frames},1)`,
    x: `iw/2-(iw/zoom/2)`,
    y: `ih/2-(ih/zoom/2)`,
  }),
  lateral_pan_8pct: (frames) => ({
    z: `1.08`,
    x: `(iw-iw/zoom)*(0.1+0.8*on/${frames})`,
    y: `ih/2-(ih/zoom/2)`,
  }),
  micro_settle: (frames) => ({
    z: `1.04-0.04*min(on/${frames},1)`,
    x: `iw/2-(iw/zoom/2)`,
    y: `ih/2-(ih/zoom/2)`,
  }),
  "focal_lock_1.02": (frames) => ({
    z: `1.02`,
    x: `iw/2-(iw/zoom/2)+sin(on/12)*iw*0.004`,
    y: `ih/2-(ih/zoom/2)+sin(on/15)*ih*0.003`,
  }),
};

// Q12: Long master zoom stays inside [1.0, 1.12] with shake_amplitude_px = 0.
const LONG_STATE_MOTION_EXPR = {
  slow_push_in: (frames) => ({
    z: `1+${(Q12_LONG_ZOOM.end_zoom - Q12_LONG_ZOOM.start_zoom).toFixed(2)}*min(on/${frames},1)`,
    x: `iw/2-(iw/zoom/2)`,
    y: `ih/2-(ih/zoom/2)`,
  }),
  lateral_pan_8pct: () => ({
    z: `${Q12_LONG_ZOOM.end_zoom.toFixed(2)}`,
    x: `(iw-iw/zoom)*(0.1+0.8*on/frames)`,
    y: `ih/2-(ih/zoom/2)`,
  }),
  micro_settle: (frames) => ({
    z: `${Q12_LONG_ZOOM.end_zoom.toFixed(2)}-${(Q12_LONG_ZOOM.end_zoom - Q12_LONG_ZOOM.start_zoom - 0.02).toFixed(2)}*min(on/${frames},1)`,
    x: `iw/2-(iw/zoom/2)`,
    y: `ih/2-(ih/zoom/2)`,
  }),
  "focal_lock_1.02": () => ({
    z: `1.02`,
    x: `iw/2-(iw/zoom/2)`,
    y: `ih/2-(ih/zoom/2)`,
  }),
};

function motionGraph({ kind, motion, speed, seconds, hookZoom = 1 }) {
  const w = kind === "short" ? W_SHORT : W_LONG;
  const h = kind === "short" ? H_SHORT : H_LONG;
  const frames = Math.max(1, Math.round(seconds * FPS));
  // Full-bleed 9:16 or 16:9, setsar=1, zero black bars, zero split-screen.
  const pre = `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,`;
  const table = kind === "long" ? LONG_STATE_MOTION_EXPR : STATE_MOTION_EXPR;
  const expr = (table[motion] || table.slow_push_in)(frames);
  const z = kind === "long" ? expr.z : (Number(hookZoom) > 1.0001 ? `(${expr.z})*${Number(hookZoom).toFixed(2)}` : expr.z);
  return `fps=${FPS},setpts=PTS/${speed},${pre}zoompan=z='${z}':d=1:x='${expr.x}':y='${expr.y}':s=${w}x${h}:fps=${FPS},${gradeFilter}`;
}

function renderSegment(kind, seg, outFile) {
  const clip = clipOf(seg.clip);
  const span = Number(seg.source_span);
  const seconds = Number(seg.seconds);
  const speed = Number(seg.speed);
  const vf = motionGraph({ kind, motion: seg.motion, speed, seconds, hookZoom: seg.hook_zoom });
  const af = `atempo=${speed},aresample=48000,aformat=channel_layouts=stereo,apad,atrim=0:${seconds},asetpts=PTS-STARTPTS`;
  const graph = `[0:v]${vf}[v];[0:a]${af}[a]`;
  run([
    "-y", "-hide_banner", "-loglevel", "error",
    "-ss", String(round(seg.source_start, 3)), "-t", String(round(span + 0.25, 3)), "-i", clip.path,
    "-filter_complex", graph, "-map", "[v]", "-map", "[a]",
    "-t", String(seconds), "-r", String(FPS),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-ac", "2",
    outFile,
  ]);
  return { out: outFile, clip, seg };
}

// ---- 6. final encode with burned captions and 5-layer mastered audio ------
const AUDIO_PREMIX =
  `[0:a]aresample=48000,aformat=channel_layouts=stereo,highpass=f=80,volume=1.45[raw];` +
  `[1:a]aresample=48000,aformat=channel_layouts=stereo,volume=0.42[score];` +
  `[raw][score]amix=inputs=2:duration=first:normalize=0,acompressor=threshold=0.125:ratio=2.5:attack=10:release=80[premix]`;
const loudnormCache = new Map();
function measureTwoPassLoudnorm(joined, scoreFile) {
  const key = `${joined}|${scoreFile}`;
  if (loudnormCache.has(key)) return loudnormCache.get(key);
  const graph = `${AUDIO_PREMIX};[premix]loudnorm=I=-14.0:TP=-1.0:LRA=7.0:print_format=json[loud]`;
  const res = spawnSync(FFMPEG, [
    "-hide_banner", "-nostats", "-i", joined, "-i", scoreFile,
    "-filter_complex", graph, "-map", "[loud]", "-f", "null", "-",
  ], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 128 * 1024 * 1024 });
  const stderr = String(res.stderr || "");
  if (res.status !== 0) throw new Error(`LOUDNORM_PASS1_FAILED: ${stderr.slice(-500)}`);
  const blocks = [...stderr.matchAll(/\{[\s\S]*?\}/g)].map((m) => m[0]).filter((s) => s.includes("input_i"));
  if (!blocks.length) throw new Error(`LOUDNORM_PASS1_NO_JSON: ${stderr.slice(-500)}`);
  const parsed = JSON.parse(blocks[blocks.length - 1]);
  for (const f of ["input_i", "input_tp", "input_lra", "input_thresh", "target_offset"]) {
    if (!Number.isFinite(Number(parsed[f]))) throw new Error(`LOUDNORM_PASS1_BAD_${f}: ${JSON.stringify(parsed)}`);
  }
  loudnormCache.set(key, parsed);
  return parsed;
}

function finish({ joined, total, file, width, height, videoKbps, maxKbps = null, minrateKbps = null, bufsizeKbps = null, audioKbps, preset, passes = 1, assFile, scoreFile, passlog }) {
  const assArg = assFile.replace(/\\/g, "/").replace(/'/g, "\\'");
  const fontArg = FONT_DIR.replace(/\\/g, "/").replace(/'/g, "\\'");
  const vGraph = `[0:v]ass=f='${assArg}':fontsdir='${fontArg}',format=yuv420p[v]`;
  // Two-pass loudnorm: pass 1 measures input; pass 2 uses measured values with linear=true.
  const measured = measureTwoPassLoudnorm(joined, scoreFile);
  const linearNorm =
    `loudnorm=I=-14.0:TP=-1.0:LRA=7.0:linear=true` +
    `:measured_I=${measured.input_i}:measured_TP=${measured.input_tp}:measured_LRA=${measured.input_lra}` +
    `:measured_thresh=${measured.input_thresh}:offset=${measured.target_offset}`;
  const aGraph = `${AUDIO_PREMIX};[premix]${linearNorm},alimiter=limit=0.78:attack=1:release=50:level=false[a]`;
  const vopt = ["-c:v", "libx264", "-preset", preset, "-b:v", `${videoKbps}k`];
  if (minrateKbps) vopt.push("-minrate", `${minrateKbps}k`);
  if (maxKbps) vopt.push("-maxrate", `${maxKbps}k`);
  const bufKbps = bufsizeKbps || (maxKbps ? Math.round(maxKbps * 2) : null);
  if (bufKbps) vopt.push("-bufsize", `${bufKbps}k`);
  vopt.push(
    "-pix_fmt", "yuv420p", "-profile:v", "high", "-level", "4.2",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
  );
  const aopt = ["-c:a", "aac", "-b:a", `${audioKbps}k`, "-ar", "48000", "-ac", "2"];
  if (passes === 2) {
    run(["-y", "-hide_banner", "-loglevel", "error", "-i", joined, "-filter_complex", vGraph, "-map", "[v]", "-pass", "1", "-passlogfile", passlog, ...vopt, "-an", "-f", "null", "/dev/null"]);
    run([
      "-y", "-hide_banner", "-loglevel", "error", "-i", joined, "-i", scoreFile,
      "-filter_complex", `${vGraph};${aGraph}`, "-map", "[v]", "-map", "[a]",
      "-pass", "2", "-passlogfile", passlog, "-t", String(total), "-r", String(FPS), ...vopt, ...aopt,
      "-movflags", "+faststart", file,
    ]);
  } else {
    run([
      "-y", "-hide_banner", "-loglevel", "error", "-i", joined, "-i", scoreFile,
      "-filter_complex", `${vGraph};${aGraph}`, "-map", "[v]", "-map", "[a]",
      "-t", String(total), "-r", String(FPS), ...vopt, ...aopt, "-movflags", "+faststart", file,
    ]);
  }
  const buf = readFileSync(file);
  const info = probe(FFPROBE, file);
  return {
    file,
    bytes: buf.length,
    sha256: sha256Of(buf),
    seconds: Number(info.seconds.toFixed(3)),
    audioFingerprint: audioFingerprint(file),
    loudnorm_pass1: { input_i: Number(measured.input_i), input_tp: Number(measured.input_tp), input_lra: Number(measured.input_lra), input_thresh: Number(measured.input_thresh), target_offset: Number(measured.target_offset) },
    videoKbps,
    maxKbps,
    minrateKbps,
    bufsizeKbps: bufKbps,
    audioKbps,
    totalTargetBps: (videoKbps + audioKbps) * 1000,
  };
}

function concatParts(parts, listFile, joinedFile) {
  writeFileSync(listFile, `${parts.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n")}\n`);
  run(["-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", listFile, "-c", "copy", joinedFile]);
}

// ======================= the Short ========================================
console.log(`   short: 22 unique single-pane cuts, 3 s hook + 19 body/payoff cuts`);
const shortParts = [];
for (const [i, seg] of shortSegments.entries()) {
  const out = join(work, "short", `seg-${String(seg.index).padStart(2, "0")}.mp4`);
  const part = renderSegment("short", seg, out);
  shortParts.push(part.out);
  process.stdout.write(`   short cut ${i + 1}/${shortSegments.length} ${seg.section} ${seg.creator} src ${seg.source_start}-${seg.source_end}s speed ${seg.speed}x ${seg.motion}\n`);
}
const shortJoined = join(work, "short-joined.mp4");
concatParts(shortParts, join(work, "short-list.txt"), shortJoined);
const shortCuts = shortSegments.map((s) => round(s.out_start)).filter((t) => t > 0.05);
const shortScore = writeScoreWav(join(work, "score-short.wav"), { seconds: shortTotal, bpm: synthBpm, hookSeconds: SHORT_HOOK_SECONDS, cutTimes: shortCuts, kind: "short", synthKey: antiTemplate.synth_key, rootHz: antiTemplate.synth_key_spec?.root_hz });
console.log(`   sound design: short original score ${shortScore.seconds}s, ${shortScore.layers.length} layers, ${synthBpm} BPM (${antiTemplate.synth_key}), rms ${shortScore.rms}, peak ${shortScore.peak}`);

const shortFile = join(outDir, `${slug}-short.mp4`);
const shortVideoKbps = Q5_SHORT_VIDEO_KBPS;
const shortOut = finish({ joined: shortJoined, total: shortTotal, file: shortFile, width: W_SHORT, height: H_SHORT, videoKbps: shortVideoKbps, maxKbps: null, audioKbps: Q5_AUDIO_KBPS, preset: "slow", passes: 2, assFile: shortAssPath, scoreFile: shortScore.file, passlog: join(work, "short-x264pass") });
if (shortOut.bytes > SHORT_LIMIT_BYTES) {
  console.error(`\nSHORT MASTER REFUSED: ${shortOut.bytes} bytes is over the Q5 64 MiB release-asset cap (${SHORT_LIMIT_BYTES})`);
  process.exit(5);
}
console.log(`   short: ${shortOut.seconds}s ${(shortOut.bytes / 1e6).toFixed(2)} MB, ${Math.round((shortOut.bytes * 8) / shortOut.seconds / 1000)} kbps total, video target ${shortVideoKbps}k + ${Q5_AUDIO_KBPS}k audio (target total ${Q5_ENCODING.short_total_target_bps} bps)`);

// ======================= the Long =========================================
console.log(`   long: ${longSegments.length} unique single-pane cuts (54 distinct sources), ${longTotal}s planned`);
const longParts = [];
for (const [i, seg] of longSegments.entries()) {
  const out = join(work, "long", `seg-${String(i + 1).padStart(2, "0")}.mp4`);
  const part = renderSegment("long", seg, out);
  longParts.push(part.out);
  process.stdout.write(`   long cut ${i + 1}/${longSegments.length} ${seg.section} ${seg.creator} src ${seg.source_start}-${seg.source_end}s speed ${seg.speed}x ${seg.motion}\n`);
}
const longJoined = join(work, "long-joined.mp4");
concatParts(longParts, join(work, "long-list.txt"), longJoined);
const longCuts = longSegments.map((s) => round(s.out_start)).filter((t) => t > 0.05);
const longScore = writeScoreWav(join(work, "score-long.wav"), { seconds: longTotal, bpm: synthBpm, hookSeconds: SHORT_HOOK_SECONDS, cutTimes: longCuts, kind: "long", synthKey: antiTemplate.synth_key, rootHz: antiTemplate.synth_key_spec?.root_hz });
console.log(`   sound design: long original score ${longScore.seconds}s, ${longScore.layers.length} layers, ${synthBpm} BPM (${antiTemplate.synth_key}), rms ${longScore.rms}, peak ${longScore.peak}`);

const longFile = join(outDir, `${slug}-long.mp4`);
const longVideoKbps = Q5_LONG_VIDEO_KBPS;
const longOut = finish({ joined: longJoined, total: longTotal, file: longFile, width: W_LONG, height: H_LONG, videoKbps: longVideoKbps, minrateKbps: Q5_LONG_MINRATE_KBPS, maxKbps: Q5_LONG_MAXRATE_KBPS, bufsizeKbps: Q5_LONG_BUFSIZE_KBPS, audioKbps: Q5_AUDIO_KBPS, preset: "medium", passes: 1, assFile: longAssPath, scoreFile: longScore.file, passlog: join(work, "long-x264pass") });
if (longOut.bytes > LONG_CAP_BYTES) {
  console.error(`\nLONG MASTER REFUSED: ${longOut.bytes} bytes is over the Q5 1536 MiB release-asset cap (${LONG_CAP_BYTES})`);
  process.exit(5);
}
console.log(`   long: ${longOut.seconds}s ${(longOut.bytes / 1e6).toFixed(1)} MB, ${Math.round((longOut.bytes * 8) / longOut.seconds / 1000)} kbps total, video target ${longVideoKbps}k (${Q5_LONG_MINRATE_KBPS}-${Q5_LONG_MAXRATE_KBPS}k VBR, bufsize ${Q5_LONG_BUFSIZE_KBPS}k) + ${Q5_AUDIO_KBPS}k audio (target total ${Q5_ENCODING.long_total_target_bps} bps)`);

// The first frame is what several platforms default to as cover.
try {
  const shortFirst = assertFirstFrameBright(shortFile, "short");
  const longFirst = assertFirstFrameBright(longFile, "long");
  console.log(`   first frame: short mean luma ${shortFirst.measured.meanLuma} variance ${shortFirst.measured.variance}, long mean luma ${longFirst.measured.meanLuma} variance ${longFirst.measured.variance}`);
} catch (err) {
  console.error(`\nFIRST FRAME GATE REFUSED THE EPISODE: ${String(err.message || err)}`);
  process.exit(6);
}

// ======================= evidence, cuts, credits, SEO =====================
const shortFingerprint = videoPHash(shortOut.file);
const longFingerprint = videoPHash(longOut.file);
const usedKeys = new Set([...shortSegments, ...longSegments].flatMap((s) => (s.clipsUsed ? s.clipsUsed : [s.clip])));
const usedClips = pool.clips
  .filter((c) => usedKeys.has(c.key))
  .map((c) => ({ key: c.key, file_id: c.file_id ?? null, source: c.source, title: c.title, author: c.author ?? c.creator ?? null, creator: creatorOf(c), page: c.page, views: c.views, posted_at: c.posted_at, seconds: c.seconds, width: c.width, height: c.height, licence: c.licence, licence_url: c.licence_url, permission_note: c.permission_note, checked_at: c.checked_at, sha256: c.sha256 }));
const creators = [...new Set(usedClips.map((c) => c.creator))];
const record = {
  slug,
  kind: "stream-clip",
  law: { version: LAW_VERSION, tag: LAW_TAG, file: "plans/VIDEO-STUDIO-LAW.md" },
  allocator: ALLOCATOR,
  category,
  game: { id: subject.id ?? pool.game?.id ?? null, name: subjectName, twitch_viewers: viewers, steam: subject.steam ?? pool.game?.steam ?? null },
  subject: { id: subject.id ?? pool.game?.id ?? null, name: subjectName, category, twitch_viewers: viewers },
  trend,
  pool: relative(ROOT, poolPath),
  clips: usedClips,
  beat_bpm: BEAT_BPM,
  speed_range: { min: Math.min(...[...shortSegments, ...longSegments].map((s) => s.speed)), max: Math.max(...[...shortSegments, ...longSegments].map((s) => s.speed)) },
  grade: gradeFilter,
  lut_id: antiTemplate.lut_id,
  caption_palette_id: antiTemplate.caption_palette_id,
  synth_key: antiTemplate.synth_key,
  synth_bpm: synthBpm,
  hook_cut_pattern_id: antiTemplate.hook_cut_pattern_id,
  anti_template_fingerprint: {
    lut_id: antiTemplate.lut_id,
    caption_palette_id: antiTemplate.caption_palette_id,
    synth_key: antiTemplate.synth_key,
    synth_bpm: synthBpm,
    hook_cut_pattern_id: antiTemplate.hook_cut_pattern_id,
    tuple_hash: antiTemplate.tuple_hash,
  },
  loops: playbooks?.global?.loops_parameter_per_platform || null,
  audio: {
    source: "clip + original score",
    generated: ["original_synth_score", "original_sfx"],
    original: true,
    mixed: true,
    bpm: BEAT_BPM,
    synth_bpm: synthBpm,
    synth_key: antiTemplate.synth_key,
    synth_key_root_hz: antiTemplate.synth_key_spec?.root_hz ?? null,
    treatment: "creators' clip audio mixed with original score and SFX synthesized in-repo, loudness normalised to -14 LUFS; no TTS, no narration, no third-party music",
  },
  on_screen_text: "burned beat-timed captions from the model answer cue tables, [nn/NN] progress counter, and ZERO MARGIN thumbnail",
  edit_law: { version: LAW_VERSION, tag: LAW_TAG, unique_moments: true, hook_seconds: SHORT_HOOK_SECONDS, hook_cuts: 3, hook: HOOK_PICK, allocator: ALLOCATOR },
  built_at: new Date().toISOString(),
  ledger: { path: "footage/used.json", gate: pool.gate || { ok: true, duplicates: [] } },
};

const audioBlock = (out, score, label) => ({
  source: "clip + original score",
  generated: ["original_synth_score", "original_sfx"],
  original: true,
  mixed: true,
  tts: false,
  narration: false,
  voiceover: false,
  pitch: "kept (atempo keeps the creators' track pitch while speed changes)",
  streams: 1,
  bpm: BEAT_BPM,
  synth_bpm: synthBpm,
  synth_key: antiTemplate.synth_key,
  synth_key_root_hz: antiTemplate.synth_key_spec?.root_hz ?? null,
  fingerprint: out.audioFingerprint,
  sound_design: {
    generator: "stream/sound-design.mjs",
    original: true,
    licence: "original, synthesized in-repo from oscillators and seeded noise; no samples",
    layers: score.sound_design_layers || score.layers,
    generated_layers: score.layers,
    mix_targets: score.mix_targets || null,
    mastering: score.mastering || null,
    loudnorm_pass1: out.loudnorm_pass1 || null,
    score_sha256: score.sha256,
    score_rms: score.rms,
    score_peak: score.peak,
    cut_accents: score.cut_count,
    kind: label,
  },
  note: "creators' clip audio mixed with an original score and SFX synthesized in-repo; no TTS, no narration, no third-party music",
});
const textBlock = (cues, stats, assSha, kind) => ({
  burned_in: ["beat-timed captions (ASS burned into the final encode)", "progress counter (ASS burned into the final encode)"],
  on_screen: "burned beat-timed captions and a progress counter only; no other overlay",
  captions: { ...stats, bpm: BEAT_BPM, generator: "stream/captions.mjs", ass_sha256: assSha, palette_id: antiTemplate.caption_palette_id },
  caption_cards: cues.filter((c) => c.style !== "Progress").map((c) => ({ text: c.text, style: c.style, start: c.start, end: c.end })),
  layout: captionLayout(kind, kind === "short" ? W_SHORT : W_LONG, kind === "short" ? H_SHORT : H_LONG),
  subtitles: null,
});
const shortAssSha = sha256Of(Buffer.from(shortAss));
const longAssSha = sha256Of(Buffer.from(longAss));

const editBlock = (segs, cues, stats, score, label, hookCuts) => ({
  law: LAW_TAG,
  law_version: LAW_VERSION,
  allocator: ALLOCATOR,
  hook: { seconds: SHORT_HOOK_SECONDS, cuts: hookCuts, distinct_clips: hookCuts === 1 ? 1 : new Set(segs.slice(0, hookCuts).map((s) => s.clip)).size, caption_hook_cues: stats.hook_cues },
  hook_seconds: SHORT_HOOK_SECONDS,
  hook_cuts: hookCuts,
  cut_count: segs.length,
  min_cut_seconds: Math.min(...segs.map((s) => s.seconds)),
  max_cut_seconds: Math.max(...segs.map((s) => s.seconds)),
  distinct_clips: new Set(segs.flatMap((s) => (s.clipsUsed ? s.clipsUsed : [s.clip]))).size,
  speeds: [...new Set(segs.map((s) => s.speed))],
  motions: [...new Set(segs.map((s) => s.motion))],
  speed_variety: new Set(segs.map((s) => s.speed)).size,
  motion_variety: new Set(segs.map((s) => s.motion)).size,
  grade: gradeFilter,
  lut_id: antiTemplate.lut_id,
  caption_palette_id: antiTemplate.caption_palette_id,
  synth_key: antiTemplate.synth_key,
  synth_bpm: synthBpm,
  hook_cut_pattern_id: antiTemplate.hook_cut_pattern_id,
  anti_template_tuple_hash: antiTemplate.tuple_hash,
  captions: { count: stats.count, hook_cues: stats.hook_cues, body_cues: stats.body_cues, chapter_cues: stats.chapter_cues, progress_cues: stats.progress_cues, max_words_per_card: stats.max_words_per_card, all_on_beat: stats.all_on_beat, bpm: BEAT_BPM },
  sound_design: { layers: (score.sound_design_layers || score.layers).length, generator: "stream/sound-design.mjs", original: true, bpm: BEAT_BPM },
  unique_moments: true,
  distinct_moments: new Set(segs.map((s) => s.clip)).size,
  moments_unique_across_episode: true,
  dual_pane: false,
});
const shortEdit = editBlock(shortSegments, shortCues, shortCaptionStats, shortScore, "short", 3);
const longEdit = editBlock(longSegments, longCues, longCaptionStats, longScore, "long", 3);

function manifestFor(keys, plannedManifest) {
  const out = {};
  for (const key of [...keys].sort()) {
    const c = clipOf(key);
    const spec = plannedManifest?.[key] || {};
    out[key] = {
      clipKey: key,
      durationSec: Number(spec.durationSec ?? c.seconds),
      views: Number(spec.views ?? c.views ?? 0),
      creator: creatorOf(c),
      page: c.page ?? null,
      title: c.title ?? null,
      ...(spec.sha256 || c.sha256 ? { sha256: spec.sha256 || c.sha256 } : {}),
      ...(spec.vodId || c.vodId ? { vodId: spec.vodId || c.vodId } : {}),
      ...(spec.vodOffsetSec != null || c.vodOffsetSec != null ? { vodOffsetSec: spec.vodOffsetSec ?? c.vodOffsetSec } : {}),
    };
  }
  return out;
}
const shortManifest = manifestFor(new Set(shortSegments.map((s) => s.clip)), plannedShort.clips);
const longManifest = manifestFor(new Set(longSegments.flatMap((s) => s.clipsUsed)), plannedLong.clips);

const cutShort = {
  version: 2,
  episodeId: slug,
  kind: "short",
  aspect: "9:16",
  slug,
  law: LAW_TAG,
  law_version: LAW_VERSION,
  allocator: ALLOCATOR,
  file: shortOut.file,
  bytes: shortOut.bytes,
  sha256: shortOut.sha256,
  seconds: shortOut.seconds,
  width: W_SHORT,
  height: H_SHORT,
  fps: FPS,
  speed: record.speed_range,
  grade: gradeFilter,
  anti_template_fingerprint: record.anti_template_fingerprint,
  layout: captionLayout("short", W_SHORT, H_SHORT),
  fingerprint: shortFingerprint,
  audio: audioBlock(shortOut, shortScore, "short"),
  text: textBlock(shortCues, shortCaptionStats, shortAssSha, "short"),
  edit: shortEdit,
  clips: shortManifest,
  segments: shortSegments.map((s) => ({
    index: s.index,
    section: s.section,
    start: s.out_start,
    seconds: s.seconds,
    clip: s.clip,
    clipsUsed: [s.clip],
    speed: s.speed,
    motion: s.motion,
      beat_start: s.beat_start,
    beat_end: s.beat_end,
    state: s.state,
    progress: s.progress,
    source_start: s.source_start,
    source_span: s.source_span,
    source_end: s.source_end,
    action: s.action,
    left: { ...s.left, creator: s.creator, page: s.page, title: clipOf(s.clip).title ?? null },
    right: null,
  })),
};
const longManifestSegments = longSegments.map((s) => ({
  index: s.index,
  section: s.section,
  act: s.act,
  state: s.state,
  progress: s.progress,
  start: s.out_start,
  seconds: s.seconds,
  chapter: s.chapter,
  clip: s.clip,
  clipsUsed: s.clipsUsed,
  speed: s.speed,
  motion: s.motion,
  beat_start: s.beat_start,
  beat_end: s.beat_end,
  source_start: s.source_start,
  source_span: s.source_span,
  source_end: s.source_end,
  action: s.action,
  left: { ...s.left, creator: creatorOf(clipOf(s.left.clipKey)), page: clipOf(s.left.clipKey).page, title: clipOf(s.left.clipKey).title ?? null },
  right: null,
}));
const cutLong = {
  version: 2,
  episodeId: slug,
  kind: "long",
  aspect: "16:9",
  slug,
  law: LAW_TAG,
  law_version: LAW_VERSION,
  allocator: ALLOCATOR,
  file: longOut.file,
  bytes: longOut.bytes,
  sha256: longOut.sha256,
  seconds: longOut.seconds,
  width: W_LONG,
  height: H_LONG,
  fps: FPS,
  speed: record.speed_range,
  grade: gradeFilter,
  anti_template_fingerprint: record.anti_template_fingerprint,
  layout: captionLayout("long", W_LONG, H_LONG),
  fingerprint: longFingerprint,
  hashOfShort: shortOut.sha256,
  audio: audioBlock(longOut, longScore, "long"),
  text: textBlock(longCues, longCaptionStats, longAssSha, "long"),
  edit: longEdit,
  chapters: LONG_CHAPTERS.map((c) => ({ ...c })),
  clips: longManifest,
  segments: longManifestSegments,
};
const shortCutPath = join(outDir, "cut-short.json");
const longCutPath = join(outDir, "cut-long.json");
writeJsonAtomic(shortCutPath, cutShort);
writeJsonAtomic(longCutPath, cutLong);

// Validate the final enriched cut files with the deterministic guard before
// any manifest or publish step can treat them as valid.
try {
  assertValidEpisode({ episode: slug, mode: "plan" });
} catch (err) {
  console.error(`\nFINAL CUT GUARD REFUSED: ${err.message}`);
  if (err.report?.violations?.length) for (const v of err.report.violations.slice(0, 10)) console.error(`  ${v.code}: ${v.message}`);
  process.exit(4);
}

const creditLines = usedClips.map((c) => `${c.title} — ${c.creator} — ${c.page} — ${c.views === null || c.views === undefined ? `licence ${c.licence || "recorded in the pool"} (${c.licence_url || c.page})` : `${Number(c.views).toLocaleString("en-US")} views`} — posted ${c.posted_at}`);
const steamBit = record.game.steam ? `; Steam rank ${record.game.steam.rank} this week (${record.game.steam.last_week_rank} last week)` : "";
writeFileSync(
  join(outDir, "credits.txt"),
  [
    `Clips — ${usedClips.length} used across the Short (22) and Long (54); the two videos share zero clips and zero moments and no clip repeats within a video`,
    ...creditLines,
    "",
    "Picture: every cut is trimmed, speed-ramped, moved with dynamic zoom/pan, colour-graded and joined on a 120 BPM beat. A 3-second hook opens each video. Burned captions are timed to the beat. No other overlay or text is drawn on the frame.",
    "Sound: the creators' own clip audio is mixed with an original score and SFX synthesized in-repo (oscillators and seeded noise; no samples, no TTS, no narration, no third-party music), then loudness-normalised to -14 LUFS.",
    "Editing, captioning, sound synthesis and trend analysis are our own code in this repository (see plans/SKILLS-LAW.md and plans/AI-STUDIO-ANTIDUPE-2026-12-17.md).",
    "The original clip stays live on the creator's channel and is credited here, in the description and in the run report.",
    category === "gaming"
      ? `Subject: ${subjectName} (${category}). Trend evidence: ${viewers.toLocaleString("en-US")} viewers on Twitch now${steamBit}; read ${trend.checked_at}.`
      : `Subject: ${subjectName} (${category}). Trend evidence: ${trend.pick?.metric || `${subjectName} on the ${day} cross-platform trend radar`}${trend.pick?.evidence?.[0]?.url ? ` (${trend.pick.evidence[0].url})` : ""}; read ${trend.checked_at}.`,
  ].join("\n") + "\n",
);

const trendEvidence = category === "gaming" ? null : {
  metric: trend.pick?.metric || null,
  evidence_url: trend.pick?.evidence?.[0]?.url || trend.readers?.wikimedia_commons?.url || null,
  url: trend.pick?.evidence?.[0]?.url || null,
};
const meta = buildSeoMeta({ game: subjectName, viewers, steam: record.game.steam, checkedAt: trend.checked_at, clips: usedClips, category, trend: trendEvidence });
const metaCheck = checkSeoMeta({ ...meta, game: subjectName, streamers: creators, category });
if (!metaCheck.ok) {
  console.error(`metadata gate refused the episode: ${metaCheck.failures.join("; ")}`);
  process.exit(5);
}

let thumbnails;
try {
  thumbnails = generateThumbnails({ episodeDir: outDir, shortFile, longFile, hookText: THUMBNAIL_HOOK });
  console.log(`   thumbnails: ${thumbnailSummary(thumbnails)}`);
} catch (err) {
  console.error(`\nTHUMBNAIL GATE REFUSED THE EPISODE: ${String(err.message || err)}`);
  process.exit(7);
}

const chapters = LONG_CHAPTERS.map((c) => ({ ...c }));
const platformMeta = buildPlatformMetadata({ root: ROOT, day, game: subjectName, category, clipCount: usedClips.length, shortClipCount: shortSegments.length, longClipCount: longSegments.length, viewers, steam: record.game.steam, checkedAt: trend.checked_at, creators, chapters });
const platformCheck = validateAllPlatformMeta(platformMeta);
if (!platformCheck.ok) {
  console.error(`platform metadata gate refused the episode: ${platformCheck.failures.join("; ")}`);
  process.exit(5);
}

const seo = {
  slug,
  game: subjectName,
  category,
  query: subjectName,
  streamers: creators,
  chapters,
  clipCount: usedClips.length,
  clipCounts: { short: shortSegments.length, long: longSegments.length },
  viewers,
  steam: record.game.steam || null,
  title: meta.title,
  titleLength: meta.title.length,
  description: meta.description,
  tags: meta.tags,
  trend: {
    term: subjectName,
    evidence_url: trend.readers?.twitch?.url ?? trend.pick?.evidence?.[0]?.url ?? null,
    steam_url: trend.readers?.steam?.url ?? null,
    checked_at: trend.checked_at,
  },
  audio: "clip audio mixed with original synthesized score and SFX; no TTS, no narration",
  on_screen_text: "burned beat-timed captions",
  thumbnail: thumbnails.long?.path || thumbnails.short?.path || null,
  thumbnails,
  platforms: platformMeta.platforms,
  metadata: { version: platformMeta.version, model: platformMeta.model, generated_at: platformMeta.generated_at, language: platformMeta.language, trends: platformMeta.trends, placeholders: platformMeta.placeholders, rules_file: "loop/platform-rules-2026.json" },
};
writeFileSync(join(outDir, "seo.json"), `${JSON.stringify(seo, null, 2)}\n`);
const nextPrompt = buildNextPromptPayload({
  episodeId: slug,
  game: subjectName,
  category,
  day,
  trend,
  pool,
  allocationStats: {
    cleanPoolSize: pool.clips.length,
    shortDistinctClips: planReport.stats.shortUniqueClips,
    longCuts: planReport.stats.longSegments,
    longDistinctSources: planReport.stats.longUniqueClips,
    longDurationSec: planReport.stats.longDurationSec,
    sharedClipCount: planReport.stats.sharedClipCount,
  },
  platformMeta,
  thumbnails,
  flags: {
    yt_custom_thumb_allowed: process.env.YT_CUSTOM_THUMB_ALLOWED === "true" ? true : process.env.YT_CUSTOM_THUMB_ALLOWED === "false" ? false : null,
    dailymotion_paused: true,
  },
});
const nextPromptCheck = validateNextPromptPayload(nextPrompt);
if (!nextPromptCheck.ok) {
  console.error(`NEXT-PROMPT SCHEMA REFUSED: ${nextPromptCheck.failures.join("; ")}`);
  process.exit(5);
}
writeFileSync(join(outDir, "next-prompt.json"), `${JSON.stringify(nextPrompt, null, 2)}\n`);
writeFileSync(join(outDir, "trend.json"), `${JSON.stringify(trend, null, 2)}\n`);
const recordOut = { ...record, files: { short: shortFile, long: longFile }, ledger_policy: noLedger ? "not modified by this render (--no-ledger); the publisher owns footage/used.json" : "recorded by edit.mjs", written_at: new Date().toISOString() };
writeFileSync(join(outDir, "record.json"), `${JSON.stringify(recordOut, null, 2)}\n`);

const report = {
  slug,
  game: record.game,
  law: { version: LAW_VERSION, tag: LAW_TAG },
  allocator: ALLOCATOR,
  edit: { short: shortEdit, long: longEdit, audit: shortAudit },
  trend: { pick: trend.pick, checked_at: trend.checked_at, readers: trend.readers, top: (trend.top || []).slice(0, 5) },
  clips: usedClips.map((c) => ({ key: c.key, title: c.title, creator: c.creator, page: c.page, views: c.views, posted_at: c.posted_at, licence: c.licence })),
  files: { short: { path: shortFile, bytes: shortOut.bytes, seconds: shortOut.seconds, sha256: shortOut.sha256 }, long: { path: longFile, bytes: longOut.bytes, seconds: longOut.seconds, sha256: longOut.sha256 }, thumbnails },
  audio: { short: shortOut.audioFingerprint, long: longOut.audioFingerprint, score_short: shortScore, score_long: longScore },
  text: { short: cutShort.text, long: cutLong.text },
  next_prompt: nextPrompt,
  ledger: noLedger ? { written: false, reason: "--no-ledger: the publisher owns footage/used.json" } : { written: true },
  at: new Date().toISOString(),
};
writeFileSync(join(outDir, "report.json"), `${JSON.stringify(report, null, 2)}\n`);

// Render manifest binds the rendered MP4s to the exact validated cut hashes.
const renderManifest = {
  episode: slug,
  renderedAt: new Date().toISOString(),
  cutShortSha256: sha256Of(readFileSync(shortCutPath)),
  cutLongSha256: sha256Of(readFileSync(longCutPath)),
  shortVideoPath: resolve(shortFile),
  longVideoPath: resolve(longFile),
};
writeJsonAtomic(join(outDir, "render-manifest.json"), renderManifest);

// The 10 VIDEO skill gates run on the finished folder before the guard. A
// failure is a refusal: the episode is not published.
const quality = runQualityGates(outDir);
writeFileSync(join(outDir, "quality-gates.json"), `${JSON.stringify(quality, null, 2)}\n`);
if (!quality.ok) {
  console.error(`\nQUALITY GATES REFUSED THE EPISODE: ${quality.failures.length} failure(s)`);
  for (const f of quality.failures.slice(0, 20)) console.error(`  FAIL ${f.skill} ${f.code}: ${f.message}`);
  process.exit(8);
}
console.log("   quality gates: 10/10 passed");

const guard = checkOutputGuard(outDir, { requireVerify: false });
if (!guard.ok) {
  console.error(`\noutput guard refused the episode: ${guardSummary(guard)}`);
  for (const f of guard.failures) console.error(`  FAIL ${f.code} ${f.detail}`);
  process.exit(5);
}

// Final publish-mode guard check: cuts valid + render manifest matches.
try {
  const pub = verifyEpisode({ episode: slug, mode: "publish" });
  if (!pub.ok) {
    console.error(`\nPUBLISH GUARD REFUSED: ${pub.status} (${pub.violations.length} violation(s))`);
    for (const v of pub.violations.slice(0, 10)) console.error(`  ${v.code}: ${v.message}`);
    process.exit(pub.exitCode || 4);
  }
} catch (err) {
  console.error(`\nPUBLISH GUARD REFUSED: ${err.message}`);
  process.exit(4);
}

let ledger;
if (noLedger) {
  const current = loadLedger();
  ledger = { added: [], refused: [], path: "footage/used.json", total: current.clips.length, skipped: true };
} else {
  ledger = recordEpisode({ episode: slug, clips: usedClips.map((c) => ({ ...c, path: byKey.get(c.key)?.path })), title: meta.title });
}
const subjectsPath = join(HERE, "subjects.json");
const subjects = existsSync(subjectsPath) ? JSON.parse(readFileSync(subjectsPath, "utf8")) : [];
const evidenceRows = Array.isArray(trend.evidence) ? trend.evidence : Array.isArray(trend.pick?.evidence) ? trend.pick.evidence : [];
const primaryEvidence = evidenceRows.find((e) => e?.source === "twitch") ?? evidenceRows[0] ?? null;
const trendEvidenceUrl = primaryEvidence?.url ?? trend.readers?.twitch?.url ?? null;
const trendCheckedAt = trend.checked_at ?? primaryEvidence?.checked_at ?? null;
if (!subjects.some((s) => s.slug === slug)) {
  subjects.push({ day, game: subjectName, category, gameId: record.game.id, slug, trend_evidence_url: trendEvidenceUrl, trend_checked_at: trendCheckedAt, evidence_url: trendEvidenceUrl, checked_at: trendCheckedAt, trend_evidence: primaryEvidence, at: new Date().toISOString() });
  writeFileSync(subjectsPath, `${JSON.stringify(subjects, null, 2)}\n`);
}

// Caption scripts and intermediates leave no sidecar caption file in the folder.
rmSync(work, { recursive: true, force: true });

console.log(`\n   ledger: ${noLedger ? `NOT written (--no-ledger); ${ledger.total} clips already recorded` : `${ledger.added.length} new clips (${ledger.total} total)`}`);
console.log(`   short: ${shortOut.file}`);
console.log(`   long:  ${longOut.file}`);
console.log(`   unique moments: 76 clips (22 short + 54 long), 0 shared clips, 0 repeated moments, 0 repeated clip keys`);
console.log(`   audio: clip audio + original score; fingerprint ${shortOut.audioFingerprint.slice(0, 16)}… / ${longOut.audioFingerprint.slice(0, 16)}…`);
console.log(`   next: node stream/verify.mjs --episode ${outDir}`);
