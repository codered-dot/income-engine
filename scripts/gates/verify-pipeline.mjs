/**
 * Virality briefing deterministic checklist gate (fail-closed).
 *
 * Implements the 10 gates G1..G10 from
 * plans/AI-STUDIO-VIRALITY-BRIEFING-2026-12-17.md section 3.2.
 *
 * Stage A (pre-render): G1..G5
 * Stage B (pre-publish): G1..G10 (G1 included so stale evidence cannot publish)
 *
 * The briefing's literal schema bodies (3.1/4.1/4.3) were stripped from the
 * captured plan. The checks use the derived fields that the briefing text
 * names and record that gap in open questions; no gate invents metrics.
 *
 *   node scripts/gates/verify-pipeline.mjs --stage pre-render --episode <dir> \
 *        --briefing stream/trends/virality-briefing.json [--pool stream/pools/x.json]
 *   node scripts/gates/verify-pipeline.mjs --stage pre-publish --episode <dir> \
 *        --briefing stream/trends/virality-briefing.json
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { validateBriefing } from "../briefing/collect-briefing.mjs";
import { evaluateAcceptance, freshnessProblems, STALE_AFTER_HOURS } from "../briefing/heat.mjs";
import { checkEpisodePlaybook, loadViralityPlaybooks, validatePlatformCopy } from "../../loop/virality-playbook.mjs";
import { loadSourceWeights } from "../briefing/heat.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT_DEFAULT = resolve(HERE, "../..");
const FFMPEG = process.env.FFMPEG_BIN || process.env.FFMPEG || (existsSync("/tmp/bin/ffmpeg") ? "/tmp/bin/ffmpeg" : "ffmpeg");
const FFPROBE = process.env.FFPROBE_BIN || process.env.FFPROBE || (existsSync("/tmp/bin/ffprobe") ? "/tmp/bin/ffprobe" : "ffprobe");
const BANNED_CAPTION_WORDS = ["fuck", "fucking", "shit", "bitch", "asshole", "nigger", "cunt"];

const readJson = (file, fallback = null) => {
  try {
    return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : fallback;
  } catch {
    return fallback;
  }
};
const num = (v) => Number(v);
const round = (v, d = 3) => (Number.isFinite(Number(v)) ? Number(Number(v).toFixed(d)) : null);
const isFile = (p) => Boolean(p) && existsSync(p) && statSync(p).isFile();

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", timeout: opts.timeout ?? 120000, maxBuffer: 32 * 1024 * 1024 });
  return { status: r.status ?? 1, stdout: String(r.stdout || ""), stderr: String(r.stderr || ""), error: r.error || null };
}

function parseFps(stream) {
  const raw = stream?.avg_frame_rate || stream?.r_frame_rate || "0/1";
  const [a, b] = String(raw).split("/").map(Number);
  if (Number.isFinite(a) && Number.isFinite(b) && b > 0) return a / b;
  return Number(raw) || 0;
}

export function probeMedia(file) {
  const r = run(FFPROBE, ["-v", "error", "-show_format", "-show_streams", "-of", "json", file], { timeout: 30000 });
  if (r.status !== 0) throw new Error(`ffprobe failed for ${file}: ${r.stderr.slice(0, 200)}`);
  const info = JSON.parse(r.stdout);
  const v = (info.streams || []).find((s) => s.codec_type === "video") || {};
  const a = (info.streams || []).find((s) => s.codec_type === "audio") || {};
  const duration = Number(info.format?.duration || v.duration || 0);
  const bitrate = Number(info.format?.bit_rate || 0) / 1e6;
  const freeze = run(FFMPEG, ["-hide_banner", "-nostats", "-i", file, "-vf", "freezedetect=n=0.003:d=1.5", "-an", "-f", "null", "-"], { timeout: 120000 });
  const freezeHits = (freeze.stderr.match(/freeze_start\s*:/g) || []).length;
  return {
    width: Number(v.width || 0),
    height: Number(v.height || 0),
    fps: parseFps(v),
    duration,
    bitrateMbps: bitrate,
    hasAudio: Boolean(a.codec_type),
    freezeHits,
  };
}

export function probeHookCuts(file) {
  const r = run(FFMPEG, ["-hide_banner", "-nostats", "-i", file, "-t", "3.2", "-vf", "select='gt(scene,0.28)',showinfo", "-an", "-f", "null", "-"], { timeout: 60000 });
  const times = [];
  for (const line of r.stderr.split(/\r?\n/)) {
    if (!/showinfo/i.test(line)) continue;
    const m = /pts_time:\s*([0-9.]+)/.exec(line);
    if (!m) continue;
    const t = Number(m[1]);
    if (Number.isFinite(t) && t <= 3.0 && !times.some((x) => Math.abs(x - t) < 0.02)) times.push(t);
  }
  return { transitions: times, count_including_entry: 1 + times.length };
}

export function probeCrop(file) {
  const r = run(FFMPEG, ["-hide_banner", "-nostats", "-ss", "1", "-i", file, "-t", "2", "-vf", "cropdetect=24:2:0", "-an", "-f", "null", "-"], { timeout: 60000 });
  const matches = [...r.stderr.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)];
  if (!matches.length) return null;
  const [, w, h, x, y] = matches[matches.length - 1].map(Number);
  return { w, h, x, y };
}

export async function measureGateAudio(file, report) {
  const loud = run(FFMPEG, ["-hide_banner", "-nostats", "-i", file, "-af", "loudnorm=print_format=json", "-f", "null", "-"], { timeout: 180000 });
  let integratedLufs = null;
  let truePeakDbfs = null;
  const block = /"input_i"\s*:\s*"(-?[0-9.]+)"/.exec(loud.stderr);
  if (block) integratedLufs = Number(block[1]);
  const tp = /"input_tp"\s*:\s*"(-?[0-9.]+)"/.exec(loud.stderr);
  if (tp) truePeakDbfs = Number(tp[1]);
  // loudnorm input_tp can differ from true peak; ebur128 reports the true peak directly.
  const ebu = run(FFMPEG, ["-hide_banner", "-nostats", "-i", file, "-af", "ebur128=peak=true", "-f", "null", "-"], { timeout: 180000 });
  const ebuBlock = ebu.stderr.slice(ebu.stderr.lastIndexOf("Summary:"));
  const iMatch = /I:\s*(-?[0-9.]+)\s*LUFS/.exec(ebuBlock);
  const tpMatch = /Peak:\s*(-?[0-9.]+)\s*dBFS/.exec(ebuBlock);
  if (iMatch) integratedLufs = Number(iMatch[1]);
  if (tpMatch) truePeakDbfs = Number(tpMatch[1]);
  const silent = run(FFMPEG, ["-hide_banner", "-nostats", "-i", file, "-af", "silencedetect=n=-45dB:d=0.8", "-f", "null", "-"], { timeout: 180000 });
  const silences = (silent.stderr.match(/silence_start\s*:/g) || []).length;
  const rmsRaw = Number(report?.audio?.score_short?.rms ?? report?.audio?.score_long?.rms);
  const synthRmsDbfs = Number.isFinite(rmsRaw) && rmsRaw > 0 ? (rmsRaw <= 1.5 ? 20 * Math.log10(rmsRaw) : rmsRaw) : null;
  return { integratedLufs, truePeakDbfs, silences, synthRmsDbfs };
}

/** 64-bit dHash of one frame: 9x8 grayscale, horizontal neighbor comparison. */
export function computeDHash(file, seconds) {
  const args = ["-v", "error"];
  if (Number.isFinite(Number(seconds))) args.push("-ss", String(Math.max(0, Number(seconds))));
  args.push("-i", file, "-frames:v", "1", "-vf", "scale=9:8,format=gray", "-f", "rawvideo", "-");
  const r = spawnSync(FFMPEG, args, { timeout: 20000, maxBuffer: 1024 });
  if (r.status !== 0 || !r.stdout || r.stdout.length < 72) return null;
  const px = r.stdout;
  let bits = 0n;
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const a = px[row * 9 + col];
      const b = px[row * 9 + col + 1];
      bits = (bits << 1n) | (a > b ? 1n : 0n);
    }
  }
  return bits.toString(16).padStart(16, "0");
}

function hammingHex(a, b) {
  if (!a || !b) return null;
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let count = 0;
  while (x) {
    x &= x - 1n;
    count += 1;
  }
  return count;
}

function episodeFiles(episodeDir, slug) {
  const rec = readJson(join(episodeDir, "record.json"), null);
  const direct = (p) => (p && isFile(p) ? p : null);
  const short = direct(rec?.files?.short) || direct(join(episodeDir, `${slug}-short.mp4`)) || direct(join(episodeDir, "short.mp4"));
  const long = direct(rec?.files?.long) || direct(join(episodeDir, `${slug}-long.mp4`)) || direct(join(episodeDir, "long.mp4"));
  return { short, long };
}

function segmentsOf(cut) {
  if (!cut || !Array.isArray(cut.segments)) return [];
  return cut.segments.flatMap((seg) => {
    const key = seg.clip || seg.clipsUsed?.[0] || seg.left?.clipKey || seg.render?.clipKey || null;
    return [{ ...seg, _key: key }];
  });
}

function gate(id, name, failures, details = {}) {
  return { id, name, ok: failures.length === 0, failures, details };
}

function checkG1({ briefing, now, root }) {
  const failures = [];
  const details = {};
  if (!briefing) return gate("G1", "Evidence & Freshness Audit", ["briefing file missing/unreadable"], details);
  const schema = validateBriefing(briefing, { now, requireFresh: true });
  if (!schema.ok) for (const e of schema.errors) failures.push(`${e.code}: ${e.detail}`);
  const weights = loadSourceWeights(root);
  details.source_weights = weights;
  const candidates = Array.isArray(briefing.candidates) ? briefing.candidates : [];
  const accepted = candidates.filter((c) => c && c.accepted !== false);
  const eligible = candidates.filter((c) => {
    const acc = evaluateAcceptance({
      heat_score: c.heat_score,
      P_sat: c.components?.P_sat ?? c.components?.p_saturation ?? 0,
      non_twitch_sources: c.evidence || [],
      now,
    });
    return acc.accepted;
  });
  if (!candidates.length) failures.push("no candidate topics in briefing");
  else if (!eligible.length && !accepted.some((c) => c.accepted === true)) failures.push("no candidate topic meets heat >=62 or fallback >=52 with P_sat<=7 and 2 fresh non-Twitch sources >=25");
  let maxAge = 0;
  for (const c of candidates) {
    for (const e of c.evidence || []) {
      const at = Date.parse(e.checked_at_utc || "");
      if (Number.isFinite(at)) maxAge = Math.max(maxAge, (now - at) / 3_600_000);
    }
  }
  details.max_signal_age_hours = round(maxAge, 3);
  if (maxAge > STALE_AFTER_HOURS) failures.push(`oldest evidence ${round(maxAge, 2)}h > ${STALE_AFTER_HOURS}h`);
  for (const platform of ["youtube_shorts", "youtube_long", "tiktok", "rumble", "odysee", "dailymotion"]) {
    const p = briefing.platforms?.[platform];
    if (!p) continue;
    if (!p.selected) failures.push(`platforms.${platform} has no selected topic from its own evidence`);
    const fresh = (p.candidates || []).filter((c) => !(c.evidence || []).some((e) => freshnessProblems([e], now).length));
    if (p.selected && !fresh.length && (p.candidates || []).length) failures.push(`platforms.${platform} selected topic has no fresh evidence`);
  }
  const categories = [...new Set(candidates.map((c) => c.category).filter(Boolean))];
  details.categories_present = categories;
  const nonGaming = candidates.some((c) => c.gaming !== true || c.category !== "games");
  if (!nonGaming) failures.push("briefing has no non-gaming candidate; VIRALITY LAW forbids gaming-only briefings");
  if (briefing.ok === false) failures.push(`briefing self-check failed: ${briefing.reason || "not ok"}`);
  return gate("G1", "Evidence & Freshness Audit", failures, details);
}

function checkG2({ episodeDir, pool, options }) {
  const failures = [];
  const details = {};
  const cs = readJson(join(episodeDir, "cut-short.json"), null);
  const cl = readJson(join(episodeDir, "cut-long.json"), null);
  if (!cs || !cl) {
    failures.push("cut-short.json or cut-long.json missing");
    return gate("G2", "Strict Disjoint & Zero-Repeat Check", failures, details);
  }
  const ss = segmentsOf(cs);
  const sl = segmentsOf(cl);
  const shortKeys = ss.map((s) => s._key).filter(Boolean);
  const longKeys = sl.map((s) => s._key).filter(Boolean);
  const shared = shortKeys.filter((k) => new Set(longKeys).has(k));
  if (shared.length) failures.push(`shared clip ids short/long: ${[...new Set(shared)].join(", ")}`);
  for (const [name, segs, keys] of [["short", ss, shortKeys], ["long", sl, longKeys]]) {
    if (keys.length !== segs.length) failures.push(`${name}: ${segs.length - keys.length} segments without clip id`);
    if (new Set(keys).size !== keys.length) failures.push(`${name}: repeated clip id inside ${name}`);
    if (keys.length !== segs.length && segs.length === 0) failures.push(`${name}: no segments`);
  }
  details.short_segments = ss.length;
  details.long_segments = sl.length;
  details.distinct_short = new Set(shortKeys).size;
  details.distinct_long = new Set(longKeys).size;
  // VOD interval overlap: same source clip + overlapping source timestamps.
  const intervals = [...ss, ...sl].map((s) => ({
    kind: s._key && shortKeys.includes(s._key) ? "short" : "long",
    key: s._key,
    start: Number(s.source_start ?? s.start ?? s.left?.start ?? 0),
    end: Number(s.source_end ?? (Number(s.source_start ?? s.start ?? s.left?.start ?? 0) + Number(s.source_span ?? s.seconds ?? 0))),
  })).filter((i) => i.key && Number.isFinite(i.start) && Number.isFinite(i.end) && i.end > i.start);
  const overlaps = [];
  for (let i = 0; i < intervals.length; i += 1) {
    for (let j = i + 1; j < intervals.length; j += 1) {
      const a = intervals[i];
      const b = intervals[j];
      if (a.key !== b.key) continue;
      if (a.start < b.end && b.start < a.end) overlaps.push(`${a.kind}/${a.key} ${a.start}-${a.end} overlaps ${b.kind}/${b.key} ${b.start}-${b.end}`);
    }
  }
  if (overlaps.length) failures.push(...overlaps.slice(0, 5).map((o) => `vod interval overlap: ${o}`));
  details.vod_interval_overlap = overlaps.length;
  // 64-bit dHash keyframe distance (>=12).
  const poolClips = new Map((pool?.clips || []).map((c) => [c.key, c]));
  const dhashFor = options.dhashFor || ((seg) => {
    const clip = pool?.clips?.find((c) => c.key === seg._key);
    const path = clip?.path;
    if (!path || !isFile(path)) return null;
    const t = Number(seg.source_start ?? seg.left?.start ?? 0) + Math.max(0, Number(seg.source_span ?? seg.seconds ?? 1)) / 2;
    return computeDHash(path, t);
  });
  const hashes = [];
  for (const seg of [...ss, ...sl]) {
    let hash = null;
    try {
      hash = dhashFor(seg);
    } catch {
      hash = null;
    }
    if (!hash) continue;
    hashes.push({ key: seg._key, hash });
  }
  details.dhash_computed = hashes.length;
  details.dhash_needed = ss.length + sl.length;
  if (hashes.length) {
    let minDist = 64;
    const collisions = [];
    for (let i = 0; i < hashes.length; i += 1) {
      for (let j = i + 1; j < hashes.length; j += 1) {
        const d = hammingHex(hashes[i].hash, hashes[j].hash);
        if (d === null) continue;
        minDist = Math.min(minDist, d);
        if (d < 12) collisions.push(`${hashes[i].key}~${hashes[j].key} hamming=${d}`);
      }
    }
    details.dhash_min_hamming = minDist;
    if (collisions.length) failures.push(`${collisions.length} dHash pair(s) below Hamming 12 (e.g. ${collisions.slice(0, 3).join(", ")})`);
  }
  if (hashes.length < ss.length + sl.length) failures.push(`dHash unavailable for ${ss.length + sl.length - hashes.length}/${ss.length + sl.length} selected cuts; cannot prove Hamming >=12`);
  details.using_pool_clips = poolClips.size;
  return gate("G2", "Strict Disjoint & Zero-Repeat Check", failures, details);
}

function checkG3({ episodeDir, pool, briefing }) {
  const failures = [];
  const details = {};
  const cs = readJson(join(episodeDir, "cut-short.json"), null);
  const cl = readJson(join(episodeDir, "cut-long.json"), null);
  if (!pool && !cs && !cl) failures.push("no pool or cuts available for diversity check");
  const clips = pool?.clips || [];
  const creators = clips.map((c) => String(c.creator || c.author || "").trim()).filter(Boolean);
  const counts = new Map();
  for (const c of creators) counts.set(c, (counts.get(c) || 0) + 1);
  const distinct = counts.size;
  const maxClips = Math.max(0, ...counts.values());
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  details.pool_clips = clips.length;
  details.distinct_broadcasters = distinct;
  details.max_clips_per_broadcaster = maxClips;
  details.top_broadcasters = top.slice(0, 5);
  if (clips.length) {
    if (distinct < 10) failures.push(`distinct broadcasters ${distinct} < 10`);
    if (maxClips > 6) failures.push(`one broadcaster has ${maxClips} clips > 6`);
  } else if (cs || cl) {
    const all = [...segmentsOf(cs), ...segmentsOf(cl)];
    const cset = new Set(all.map((s) => s.left?.creator || s.creator).filter(Boolean));
    details.distinct_broadcasters = cset.size;
    if (cset.size < 10) failures.push(`distinct broadcasters ${cset.size} < 10`);
  }
  const checked = [];
  for (const c of clips) {
    const rect = c.safe_crop_rect || c.crop_rect || null;
    if (!rect) continue;
    const ratio = Number(rect.area_ratio ?? rect.crop_area_ratio ?? ((Number(rect.w || rect.width) * Number(rect.h || rect.height)) / Math.max(1, Number(c.width) * Number(c.height))));
    if (Number.isFinite(ratio)) checked.push({ key: c.key, ratio });
  }
  details.safe_crop_verified = checked.length;
  if (clips.length && checked.length < clips.length) {
    failures.push(`safe_crop_rect missing/verified for ${clips.length - checked.length}/${clips.length} pool clips (need crop_area_ratio >=0.65)`);
  }
  const badCrops = checked.filter((r) => !(r.ratio >= 0.65));
  if (badCrops.length) failures.push(`${badCrops.length} clips have crop_area_ratio < 0.65`);
  const repostRe = /\b(?:tiktok|instagram\s*reels|reels|youtube\s*shorts|shorts)\b.*\b(?:repost|reupload|compilation)\b|\b(?:repost|reupload|compilation)\b.*\b(?:tiktok|reels|shorts)\b/i;
  const repost = clips.filter((c) => repostRe.test(`${c.title || ""} ${c.page || ""}`));
  if (repost.length) failures.push(`${repost.length} clip title(s) carry repost/competing-platform markers: ${repost.slice(0, 3).map((c) => c.key).join(", ")}`);
  details.repost_marked = repost.length;
  if (briefing?.platforms) details.briefing_platforms = Object.keys(briefing.platforms);
  return gate("G3", "Broadcaster Diversity & Anti-Facecam Verification", failures, details);
}

function attrVector(record, seo, report) {
  const grade = record?.grade && typeof record.grade === "object" ? record.grade : {};
  const anti = record?.anti_template || report?.anti_template || {};
  return {
    lut_id: grade.lut_id ?? record?.lut_id ?? anti.lut_id ?? null,
    caption_palette_id: anti.caption_palette_id ?? record?.caption_palette_id ?? report?.text?.short?.captions?.palette ?? null,
    synth_key: anti.synth_key ?? record?.synth_key ?? report?.audio?.score_short?.synth_key ?? null,
    hook_cut_pattern_id: anti.hook_cut_pattern_id ?? record?.hook_cut_pattern_id ?? report?.edit?.short?.hook_pattern ?? null,
  };
}

function checkG4({ root, episodeDir, now }) {
  const failures = [];
  const details = {};
  const history = readJson(join(root, "state/episode-history.json"), { episodes: [] });
  const episodes = Array.isArray(history?.episodes) ? history.episodes : [];
  const record = readJson(join(episodeDir, "record.json"), null);
  const seo = readJson(join(episodeDir, "seo.json"), null);
  const report = readJson(join(episodeDir, "report.json"), null);
  const attrs = attrVector(record, seo, report);
  details.current_attrs = attrs;
  const missing = Object.entries(attrs).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) details.missing_attrs = missing;
  const prior = episodes
    .filter((e) => e && e.slug !== basename(episodeDir))
    .sort((a, b) => Date.parse(b.checked_at_utc || b.at || 0) - Date.parse(a.checked_at_utc || a.at || 0))
    .slice(0, 5);
  details.history_compared = prior.length;
  if (!prior.length) return gate("G4", "Anti-Template Diversity Gate", failures, { ...details, note: "no prior episodes in state/episode-history.json" });
  if (missing.length) failures.push(`current episode lacks anti-template attrs: ${missing.join(", ")}`);
  const attrsOf = (e) => e.attrs || { lut_id: e.lut_id, caption_palette_id: e.caption_palette_id, synth_key: e.synth_key, hook_cut_pattern_id: e.hook_cut_pattern_id };
  const diffCount = (a, b) => Object.keys(a).filter((k) => a[k] && a[k] !== b[k]).length;
  if (!missing.length) {
    const d1 = diffCount(attrs, attrsOf(prior[0]));
    details.diff_from_last = d1;
    if (d1 < 3) failures.push(`differs in ${d1}/4 attrs from last episode; need >=3`);
    prior.slice(1).forEach((e, i) => {
      const d = diffCount(attrs, attrsOf(e));
      if (d < 2) failures.push(`differs in ${d}/4 attrs from episode t-${i + 2}; need >=2`);
    });
  }
  return gate("G4", "Anti-Template Diversity Gate", failures, details);
}

function checkG5({ episodeDir }) {
  const failures = [];
  const details = {};
  const seo = readJson(join(episodeDir, "seo.json"), null);
  const report = readJson(join(episodeDir, "report.json"), null);
  const cs = readJson(join(episodeDir, "cut-short.json"), null);
  const cl = readJson(join(episodeDir, "cut-long.json"), null);
  if (!cs || !cl) failures.push("cut files missing for caption/chapter plan AST");
  const checkCards = (kind, cards, errors) => {
    if (!Array.isArray(cards) || !cards.length) {
      errors.push(`${kind}: no caption_cards in report.json`);
      return;
    }
    let lastEnd = -Infinity;
    cards.forEach((cue, i) => {
      const text = String(cue?.text ?? "").trim();
      const words = text.split(/\s+/).filter(Boolean);
      if (words.length < 1 || words.length > 4) errors.push(`${kind} cue ${i + 1}: ${words.length} words outside 1-4 ("${text.slice(0, 32)}")`);
      if (words.some((w) => BANNED_CAPTION_WORDS.includes(w.toLowerCase().replace(/[^a-z]/g, "")))) errors.push(`${kind} cue ${i + 1}: banned word in "${text}"`);
      const s = Number(cue.start);
      const e = Number(cue.end);
      if (Number.isFinite(s) && Number.isFinite(e)) {
        if (e <= s) errors.push(`${kind} cue ${i + 1}: end <= start`);
        if (s < lastEnd - 1e-6) errors.push(`${kind} cue ${i + 1}: overlaps previous cue (${s} < ${lastEnd})`);
        lastEnd = Math.max(lastEnd, e);
      } else errors.push(`${kind} cue ${i + 1}: missing numeric start/end`);
    });
  };
  const sf = [];
  const lf = [];
  checkCards("short", report?.text?.short?.caption_cards, sf);
  checkCards("long", report?.text?.long?.caption_cards, lf);
  failures.push(...sf.slice(0, 8), ...lf.slice(0, 8));
  if (sf.length > 8) failures.push(`short: ${sf.length - 8} more caption problems`);
  if (lf.length > 8) failures.push(`long: ${lf.length - 8} more caption problems`);
  const hookCuts = (segs) => segs.filter((s) => Number(s.start) <= 3.0 && Number(s.start) < 3.0).length;
  const ss = segmentsOf(cs);
  const sl = segmentsOf(cl);
  if (hookCuts(ss) < 3) failures.push(`short hook cuts inside [0,3.00]s = ${hookCuts(ss)}, need >=3`);
  if (hookCuts(sl) < 3) failures.push(`long hook cuts inside [0,3.00]s = ${hookCuts(sl)}, need >=3`);
  const chapters = Array.isArray(seo?.chapters) ? seo.chapters : [];
  if (chapters.length < 4) failures.push(`long chapter markers ${chapters.length} < 4`);
  details.short_hook_cuts = hookCuts(ss);
  details.long_hook_cuts = hookCuts(sl);
  details.short_cues = report?.text?.short?.caption_cards?.length ?? 0;
  details.long_cues = report?.text?.long?.caption_cards?.length ?? 0;
  details.chapters = chapters.length;
  return gate("G5", "Caption & Prompt Plan AST Validation", failures, details);
}

function checkG6({ episodeDir, slug, options }) {
  const failures = [];
  const details = {};
  const files = episodeFiles(episodeDir, slug);
  if (!files.short) failures.push("short mp4 not found");
  if (!files.long) failures.push("long mp4 not found");
  const probe = options.mediaProbe || probeMedia;
  for (const [kind, file] of [["short", files.short], ["long", files.long]]) {
    if (!file) continue;
    let p;
    try {
      p = probe(file);
    } catch (err) {
      failures.push(`${kind}: media probe failed: ${String(err.message || err).slice(0, 160)}`);
      continue;
    }
    details[kind] = p;
    if (kind === "short") {
      if (p.width !== 1080 || p.height !== 1920) failures.push(`short resolution ${p.width}x${p.height}, need 1080x1920`);
      if (!(p.fps >= 59.94 || Math.abs(p.fps - 30) < 0.5 || Math.abs(p.fps - 60) < 0.5 || p.fps >= 29.5 && p.fps < 30.5)) failures.push(`short fps ${round(p.fps, 2)} not 30/60/>=59.94`);
      if (p.duration < 36 || p.duration > 45) failures.push(`short duration ${round(p.duration, 2)}s outside 36-45s`);
      if (p.bitrateMbps < 6) failures.push(`short bitrate ${round(p.bitrateMbps, 2)} Mbps < 6 Mbps`);
    } else {
      if (p.width < 1920 || p.height < 1080) failures.push(`long resolution ${p.width}x${p.height} below 1920x1080`);
      if (p.duration < 540 || p.duration > 900) failures.push(`long duration ${round(p.duration, 2)}s outside 540-900s`);
      if (p.bitrateMbps < 8) failures.push(`long bitrate ${round(p.bitrateMbps, 2)} Mbps < 8 Mbps`);
    }
    if (p.freezeHits > 0) failures.push(`${kind}: freezedetect hits ${p.freezeHits} (must be 0 at 1.5s)`.replace("0 at 1.5s", "0 for >=1.5s"));
  }
  return gate("G6", "Container, Resolution, FPS & Duration Probe", failures, details);
}

function checkG7({ episodeDir, slug, options }) {
  const failures = [];
  const details = {};
  const files = episodeFiles(episodeDir, slug);
  const probe = options.hookProbe || probeHookCuts;
  for (const [kind, file] of [["short", files.short], ["long", files.long]]) {
    if (!file) {
      failures.push(`${kind} mp4 not found`);
      continue;
    }
    try {
      const r = probe(file);
      details[kind] = r;
      if (r.count_including_entry < 3) failures.push(`${kind}: ${r.count_including_entry} hook cuts inside 3.00s (need >=3 incl t=0 entry)`);
    } catch (err) {
      failures.push(`${kind}: hook probe failed: ${String(err.message || err).slice(0, 160)}`);
    }
  }
  return gate("G7", "3-Second Hook Scene-Cut Proof", failures, details);
}

async function checkG8({ episodeDir, slug, options }) {
  const failures = [];
  const details = {};
  const files = episodeFiles(episodeDir, slug);
  const report = readJson(join(episodeDir, "report.json"), null);
  const probe = options.audioProbe || measureGateAudio;
  for (const [kind, file] of [["short", files.short], ["long", files.long]]) {
    if (!file) {
      failures.push(`${kind} mp4 not found`);
      continue;
    }
    try {
      const a = await probe(file, report);
      details[kind] = a;
      if (a.integratedLufs === null || a.integratedLufs < -15.5 || a.integratedLufs > -12.5) failures.push(`${kind}: integrated ${a.integratedLufs} LUFS outside -15.5..-12.5`);
      if (a.truePeakDbfs === null || a.truePeakDbfs > -1.0) failures.push(`${kind}: true peak ${a.truePeakDbfs} dBFS > -1.0`);
      if (a.silences > 0) failures.push(`${kind}: ${a.silences} dead silence span(s) >=0.8s at -45dB`);
      if (a.synthRmsDbfs === null || a.synthRmsDbfs < -28) failures.push(`${kind}: original synth RMS ${a.synthRmsDbfs} dBFS < -28 dBFS`);
    } catch (err) {
      failures.push(`${kind}: audio probe failed: ${String(err.message || err).slice(0, 160)}`);
    }
  }
  return gate("G8", "Audio Integrity & Originality Mix", failures, details);
}

function checkG9({ episodeDir, slug, pool, options }) {
  const failures = [];
  const details = {};
  const files = episodeFiles(episodeDir, slug);
  const report = readJson(join(episodeDir, "report.json"), null);
  const cropProbe = options.cropProbe || probeCrop;
  for (const [kind, file, needW, needH] of [["short", files.short, 1080, 1920], ["long", files.long, 1920, 1080]]) {
    if (!file) {
      failures.push(`${kind} mp4 not found`);
      continue;
    }
    const rec = readJson(join(episodeDir, "record.json"), null);
    let dims = null;
    try {
      dims = options.mediaProbe ? options.mediaProbe(file) : probeMedia(file);
    } catch { /* crop below catches missing */ }
    let crop = null;
    try {
      crop = cropProbe(file);
    } catch {
      crop = null;
    }
    details[kind] = { dims: dims ? { width: dims.width, height: dims.height } : null, crop };
    if (!crop) failures.push(`${kind}: cropdetect produced no crop (cannot prove black border <=1%)`);
    else {
      const w = dims?.width || needW;
      const h = dims?.height || needH;
      const borderPct = ((w * h - crop.w * crop.h) / Math.max(1, w * h)) * 100;
      details[kind].black_border_pct = round(borderPct, 3);
      if (borderPct > 1.0) failures.push(`${kind}: black border ${round(borderPct, 3)}% > 1.0%`);
      if (crop.w !== needW || crop.h !== needH) failures.push(`${kind}: cropdetect ${crop.w}x${crop.h} != ${needW}x${needH}`);
    }
    const layout = report?.text?.[kind]?.layout || null;
    const box = layout?.caption_box || null;
    if (!box) failures.push(`${kind}: caption layout box missing; cannot verify ASS safe margin`);
    else {
      const cy = Number(box.y) + Number(box.h) / 2;
      const band = kind === "short" ? [1080, 1260] : [860, 940];
      details[kind].caption_box = box;
      details[kind].caption_center_y = round(cy, 2);
      if (!(cy >= band[0] && cy <= band[1])) failures.push(`${kind}: caption center y=${round(cy, 1)} outside safe band ${band[0]}..${band[1]} (ASS PlayRes)`);
    }
  }
  const wmRe = /\b(?:tiktok|instagram\s*reels|reels|youtube\s*shorts)\b.*\b(?:repost|reupload|compilation)\b/i;
  const flagged = (pool?.clips || []).filter((c) => wmRe.test(`${c.title || ""} ${c.page || ""}`));
  if (flagged.length) failures.push(`${flagged.length} source clip(s) flagged for competing watermark/repost template`);
  details.watermark_flagged = flagged.length;
  details.watermark_check = "pool metadata markers only; frame-border OCR is not available in this repo (open question Q-open-ocr)";
  return gate("G9", "Safe-Zone & Watermark / Black-Bar Audit", failures, details);
}

function checkG10({ episodeDir, root }) {
  const failures = [];
  const details = {};
  const playbooks = loadViralityPlaybooks(root);
  const result = checkEpisodePlaybook(episodeDir, playbooks);
  failures.push(...result.failures);
  details.failures = result.failures.length;
  const seo = readJson(join(episodeDir, "seo.json"), null);
  if (!seo) failures.push("seo.json missing");
  const thumbBytes = [];
  for (const [kind, info] of Object.entries(seo?.thumbnails || {})) {
    const rows = Array.isArray(info?.variants) ? info.variants : Array.isArray(info) ? info : [info];
    for (const row of rows) {
      if (!row) continue;
      const file = row.path ? resolve(episodeDir, row.path) : null;
      if (file && isFile(file)) {
        const bytes = statSync(file).size;
        thumbBytes.push({ kind, path: row.path, bytes });
        if (bytes >= 2 * 1024 * 1024) failures.push(`${kind} thumbnail ${basename(file)} ${bytes} bytes >= 2 MB`);
      }
    }
  }
  details.thumbnails_checked = thumbBytes.length;
  const dmPause = readJson(join(root, "loop/dailymotion-pause.json"), null);
  const dmCopy = seo?.platforms?.dailymotion;
  const dmUploadEnabled = seo?.upload_enabled?.dailymotion === true || dmCopy?.short?.upload_enabled === true || dmCopy?.long?.upload_enabled === true;
  if (dmUploadEnabled) failures.push("Dailymotion upload_enabled=true while paused; only an explicit verified unpause may change this");
  details.dailymotion_paused = dmPause?.paused === true || dmCopy?.short?.paused === true || dmCopy?.long?.paused === true;
  if (!details.dailymotion_paused && !dmUploadEnabled) failures.push("Dailymotion pause state missing; fail closed");
  // Explicit per-platform copy validation (already included via checkEpisodePlaybook,
  // kept here so G10 never depends on a future refactor of that helper).
  if (seo?.platforms) {
    const rows = [];
    for (const [platform, kinds] of Object.entries(seo.platforms)) {
      for (const kind of ["short", "long"]) {
        const copy = kinds?.[kind];
        if (!copy) continue;
        const key = platform === "youtube" ? `youtube_${kind}` : platform;
        rows.push({ platform, key, kind, copy });
      }
    }
    const titles = rows.filter((r) => r.copy?.title && r.key !== "dailymotion" && r.key !== "tiktok").map((r) => ({ platform: r.key, title: r.copy.title }));
    for (const row of rows) {
      const spec = playbooks.platforms[row.key];
      if (!spec) continue;
      const v = validatePlatformCopy(row.key, row.kind, row.copy, {
        comparisonTitles: titles.filter((t) => t.platform !== row.key),
        language: row.copy.language || seo.metadata?.language,
        category: row.copy.category,
        uploadEnabled: row.key === "dailymotion" ? dmUploadEnabled : undefined,
      }, playbooks);
      for (const f of v.failures) if (!failures.includes(`${row.platform}/${row.kind}: ${f}`)) failures.push(`${row.platform}/${row.kind}: ${f}`);
    }
  }
  return gate("G10", "Per-Platform Metadata & Publish Safety Check", failures, details);
}

/**
 * Run the checklist gate.
 * options: { stage, root, episodeDir, briefingPath, poolPath, now, ...probe overrides }
 * Probe overrides allow offline unit tests: mediaProbe, hookProbe, audioProbe,
 * cropProbe, dhashFor.
 */
export async function runPipelineGate(options = {}) {
  const root = resolve(options.root || ROOT_DEFAULT);
  const stage = options.stage || "pre-publish";
  const now = options.now ?? Date.now();
  const episodeDir = options.episodeDir ? resolve(options.episodeDir) : null;
  if (!episodeDir) throw new Error("episodeDir is required");
  const slug = basename(episodeDir);
  const briefingPath = resolve(options.briefingPath || join(root, "stream/trends/virality-briefing.json"));
  const briefing = readJson(briefingPath, null);
  const record = readJson(join(episodeDir, "record.json"), null);
  const poolPath = options.poolPath ? resolve(options.poolPath) : record?.pool ? resolve(root, record.pool) : null;
  const pool = poolPath ? readJson(poolPath, null) : null;
  const probeOptions = { ...options, ...(options.options || {}) };
  const ctx = { root, episodeDir, slug, briefing, pool, poolPath, now, options: probeOptions };
  const gates = [];
  gates.push(checkG1({ briefing, now, root }));
  gates.push(checkG2({ episodeDir, pool, options: probeOptions }));
  gates.push(checkG3({ episodeDir, pool, briefing }));
  gates.push(checkG4({ root, episodeDir, now }));
  gates.push(checkG5({ episodeDir }));
  if (stage !== "pre-render") {
    gates.push(checkG6({ episodeDir, slug, options: probeOptions }));
    gates.push(checkG7({ episodeDir, slug, options: probeOptions }));
    gates.push(await checkG8({ episodeDir, slug, options: probeOptions }));
    gates.push(checkG9({ episodeDir, slug, pool, options: probeOptions }));
    gates.push(checkG10({ episodeDir, root }));
  }
  const failures = [];
  for (const g of gates) for (const f of g.failures) failures.push(`${g.id}: ${f}`);
  const result = {
    gate: "virality-briefing-checklist",
    stage,
    episode: slug,
    checked_at_utc: new Date(now).toISOString(),
    briefing: briefingPath ? briefingPath.replace(`${root}/`, "") : null,
    note: "Derived from plans/AI-STUDIO-VIRALITY-BRIEFING-2026-12-17.md section 3.2. Missing schema bodies and open parameters are in bridge/out/2026-12-17-virality-open-questions-prompt.md.",
    ok: failures.length === 0,
    gates_run: gates.length,
    gates_passed: gates.filter((g) => g.ok).length,
    failure_count: failures.length,
    failures,
    gates,
    warnings: [
      "AJV is not a repo dependency; validation is the deterministic validateBriefing() implementation.",
      "G9 frame-border OCR is not available; watermark check uses source metadata markers.",
    ],
  };
  return result;
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    if (key === "help") { out.help = true; continue; }
    out[key.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = argv[i + 1];
    i += 1;
  }
  return out;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.episode) {
    console.log("usage: node scripts/gates/verify-pipeline.mjs --stage pre-render|pre-publish --episode <dir> [--briefing <json>] [--pool <json>] [--out <json>] [--now ISO]");
    process.exit(args.help ? 0 : 2);
  }
  const root = resolve(args.root || ROOT_DEFAULT);
  const episodeDir = isAbsolute(args.episode) ? args.episode : resolve(root, args.episode);
  const stage = args.stage || "pre-publish";
  const result = await runPipelineGate({
    stage,
    root,
    episodeDir,
    briefingPath: args.briefing,
    poolPath: args.pool,
    now: args.now ? Date.parse(args.now) : Date.now(),
  });
  const outPath = args.out ? resolve(args.out) : join(episodeDir, stage === "pre-render" ? "virality-pre-render.json" : "virality-pre-publish.json");
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(result, null, 2)}\n`);
  console.log(`VIRALITY_GATE ${stage} ${result.episode}: ${result.gates_passed}/${result.gates_run} gates passed, ${result.failure_count} failure(s) -> ${outPath}`);
  for (const f of result.failures.slice(0, 25)) console.log(`  FAIL ${f}`);
  if (result.failures.length > 25) console.log(`  ... ${result.failures.length - 25} more failure(s) in ${outPath}`);
  process.exit(result.ok ? 0 : 1);
}

export { checkG1, checkG2, checkG3, checkG4, checkG5, checkG6, checkG7, checkG8, checkG9, checkG10 };
