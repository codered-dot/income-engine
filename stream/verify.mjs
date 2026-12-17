#!/usr/bin/env node
/**
 * The gate for one stream episode: the Short and the Long, measured on the
 * delivered files and their cut evidence.
 *
 *   node stream/verify.mjs --episode stream/episodes/<slug>
 *
 * VIDEO-STUDIO-LAW 2026-12-17 is enforced here:
 *   - every cut is a unique source moment; no overlap across Short and Long;
 *   - 3 s hook of three 1 s cuts, tight beat-aligned cuts, varied speed and
 *     camera motion, colour grade, burned captions on the 120 BPM beat;
 *   - creators' clip audio mixed with original synthesized score/SFX; no TTS,
 *     no narration, no third-party music;
 *   - 11 rules for the Short (S1-S11) and 8 for the Long (L1-L8).
 * Exit 4 if any rule fails.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { probe } from "../video/pipeline/lib/audio.mjs";
import { BEAT_BPM, LAW_TAG, LAW_VERSION, SHORT_HOOK_CUTS, SHORT_HOOK_SECONDS, assertUniqueMoments } from "./plan.mjs";
import { cuesOnBeat } from "./captions.mjs";
import { checkSeoMeta } from "./seo.mjs";
import { checkOutputGuard } from "./guard.mjs";
import { ensureEpisodeMedia } from "./fetch-media.mjs";
import { runQualityGates } from "../skills/video/lib/run-gates.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const argv = process.argv.slice(2);
const flag = (name, fallback = null) => {
  const at = argv.indexOf(`--${name}`);
  return at >= 0 ? argv[at + 1] : fallback;
};
if (!flag("episode")) {
  console.error("usage: node stream/verify.mjs --episode stream/episodes/<slug>");
  process.exit(1);
}
const episode = resolve(ROOT, flag("episode"));
const media = await ensureEpisodeMedia(episode, { root: ROOT, log: (line) => console.error(line) });
if (!media.ok) {
  console.error(`EPISODE_MEDIA_MISSING ${episode}: ${media.failed.map((f) => `${f.path} (${f.error})`).join("; ")}. Nothing was verified.`);
  process.exit(2);
}
const FFMPEG = process.env.FFMPEG ?? "/tmp/bin/ffmpeg";
const FFPROBE = process.env.FFPROBE ?? "/tmp/bin/ffprobe";

const rules = [];
const measure = (id, name, fn) => {
  try {
    const r = fn();
    rules.push({ id, name, ok: Boolean(r.ok), detail: r.detail });
  } catch (error) {
    rules.push({ id, name, ok: false, detail: `could not measure: ${error.message}` });
  }
};
const failAll = (ids, names, reason) => {
  for (const [i, id] of ids.entries()) rules.push({ id, name: names[i], ok: false, detail: reason });
};
const readJson = (path) => {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
};
const readText = (path) => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
};
const sha256 = (file) =>
  new Promise((done, fail) => {
    const hash = createHash("sha256");
    const stream = createReadStream(file);
    stream.on("data", (d) => hash.update(d));
    stream.on("end", () => done(hash.digest("hex")));
    stream.on("error", fail);
  });

const streamsOf = (file) =>
  JSON.parse(
    execFileSync(FFPROBE, ["-v", "error", "-show_entries", "stream=index,codec_type,codec_name,duration", "-of", "json", file], {
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    }),
  ).streams ?? [];

const audioFingerprint = (file) => {
  const pcm = execFileSync(FFMPEG, ["-v", "error", "-i", file, "-map", "0:a:0", "-f", "s16le", "-ac", "1", "-ar", "16000", "-"], {
    maxBuffer: 1024 * 1024 * 1024,
  });
  return createHash("sha256").update(pcm).digest("hex");
};

const record = readJson(join(episode, "record.json"));
const cutShort = readJson(join(episode, "cut-short.json"));
const cutLong = readJson(join(episode, "cut-long.json"));
const seo = readJson(join(episode, "seo.json"));
const credits = readText(join(episode, "credits.txt"));
const captionFiles = existsSync(episode) ? readdirSync(episode).filter((f) => /\.(ass|ssa|srt|vtt|sbv)$/i.test(f)) : [];

function audioRule(cut, file) {
  const declared = cut.audio ?? null;
  if (!declared) return { ok: false, detail: "the cut has no audio block: nothing says what the sound is" };
  const generated = Array.isArray(declared.generated) ? declared.generated : [];
  const allowed = generated.length >= 2 && generated.every((g) => /^original_/.test(String(g)));
  const forbiddenSpeech = declared.tts === true || declared.narration === true || declared.voiceover === true || declared.voice === true;
  const sourceOk = String(declared.source || "").includes("clip") && /original/i.test(String(declared.source || ""));
  const mixed = declared.mixed === true && declared.original === true;
  const score = declared.sound_design && typeof declared.sound_design === "object" && declared.sound_design.original === true;
  const bpmOk = Number(declared.bpm) === BEAT_BPM;
  const measured = audioFingerprint(file);
  const same = measured === declared.fingerprint;
  return {
    ok: allowed && !forbiddenSpeech && sourceOk && mixed && Boolean(score) && bpmOk && same,
    detail: `${declared.source}; ${generated.length} original layer(s); TTS/voice ${forbiddenSpeech ? "declared" : "none"}; ${bpmOk ? `${BEAT_BPM} BPM` : "wrong BPM"}; fingerprint ${measured.slice(0, 12)}… ${same ? "matches" : "does NOT match"} the cut`,
  };
}

function textRule(cut) {
  const burned = Array.isArray(cut?.text?.burned_in) ? cut.text.burned_in : [];
  const stats = cut?.text?.captions ?? null;
  const editCaps = cut?.edit?.captions ?? null;
  const bpm = Number(stats?.bpm || editCaps?.bpm || BEAT_BPM);
  const count = Number(stats?.count ?? 0);
  const hook = Number(stats?.hook_cues ?? 0);
  const onBeat = stats?.all_on_beat === true && editCaps?.all_on_beat === true && bpm === BEAT_BPM;
  return {
    ok: burned.length > 0 && stats && count >= 3 && hook >= SHORT_HOOK_CUTS && onBeat && captionFiles.length === 0 && cut?.text?.subtitles == null,
    detail: `${count} burned caption cue(s), ${hook} hook cue(s), all on beat: ${onBeat ? "yes" : "no"}, ${captionFiles.length} sidecar caption file(s), burned_in declared: ${burned.length}`,
  };
}

function momentsAudit() {
  if (!cutShort || !cutLong) return { ok: false, overlaps: [], moments: 0, distinctClips: 0, reason: "cut files missing" };
  return assertUniqueMoments({
    shortSegments: cutShort.segments || [],
    longHook: cutLong.hook || [],
    longSegments: cutLong.segments || [],
  });
}

function editChecks(cut, kind, audit) {
  const segs = kind === "short" ? cut?.segments || [] : [...(cut?.hook || []), ...(cut?.segments || [])];
  const hook = kind === "short" ? segs.slice(0, SHORT_HOOK_CUTS) : cut?.hook || [];
  const hookSeconds = hook.reduce((sum, s) => sum + Number(s.seconds || 0), 0);
  const hookClips = new Set(hook.map((s) => s.clip).filter(Boolean));
  const speeds = new Set(segs.map((s) => Number(s.speed)).filter(Number.isFinite));
  const motions = new Set(segs.map((s) => s.motion).filter(Boolean));
  const gradeOk = /eq=/.test(cut?.grade || "") && /colorbalance=/.test(cut?.grade || "") && /unsharp=/.test(cut?.grade || "");
  const edit = cut?.edit || {};
  const lawOk = Number(cut?.law_version) === LAW_VERSION && cut?.law === LAW_TAG && edit.unique_moments === true && edit.moments_unique_across_episode === true;
  const capsOk = edit.captions?.all_on_beat === true && Number(edit.captions?.count || 0) >= (kind === "short" ? 5 : 10) && Number(edit.captions?.hook_cues) === SHORT_HOOK_CUTS;
  const soundOk = edit.sound_design?.original === true && Array.isArray(edit.sound_design?.layers) && edit.sound_design.layers.length >= 4;
  const ok = lawOk && hook.length === SHORT_HOOK_CUTS && Math.abs(hookSeconds - SHORT_HOOK_SECONDS) <= 0.05 && hookClips.size === SHORT_HOOK_CUTS
    && speeds.size >= 3 && motions.size >= 4 && gradeOk && capsOk && soundOk && audit.ok && audit.overlaps.length === 0;
  return {
    ok,
    detail: `law ${cut?.law || "missing"}; hook ${hook.length} cuts/${hookSeconds.toFixed(1)}s/${hookClips.size} clips; ${segs.length} cuts; speeds ${speeds.size} (${[...speeds].join("/")}); motions ${motions.size}; grade ${gradeOk ? "yes" : "no"}; captions on beat ${capsOk ? "yes" : "no"}; sound design ${soundOk ? "original" : "missing"}; overlaps ${audit.overlaps.length}`,
  };
}

const shortBytes = cutShort ? await sha256(cutShort.file).catch(() => null) : null;
const longBytes = cutLong ? await sha256(cutLong.file).catch(() => null) : null;
const audit = momentsAudit();

// ---------------- Short ----------------
const S_IDS = ["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8", "S9", "S10", "S11"];
const S_NAMES = [
  "short is 1080x1920, h264, aac",
  "short is 36 to 45 s",
  "short audio is clip audio + original score/SFX, no TTS or third-party music",
  "short burns beat-timed captions on the 120 BPM grid, no caption file or subtitle stream",
  "short uses unique source moments: every cut is a different clip and no window overlaps",
  "short is genuinely edited: 3 s hook, varied speed/motion, grade, own hash",
  "short audio runs the length of the picture",
  "credits name every clip page and creator",
  "clips are fresh and none is a ledger duplicate",
  "seo title, description and tags are clean",
  "short master is not over 50 MB",
];

if (!cutShort || !existsSync(cutShort.file)) {
  failAll(S_IDS, S_NAMES, cutShort ? `file missing: ${cutShort.file}` : "cut-short.json missing");
} else {
  const info = probe(FFPROBE, cutShort.file);
  const streams = streamsOf(cutShort.file);
  const subs = streams.filter((s) => s.codec_type === "subtitle");
  const audio = streams.find((s) => s.codec_type === "audio") ?? null;
  const video = streams.find((s) => s.codec_type === "video") ?? null;

  measure("S1", S_NAMES[0], () => ({
    ok: info.width === 1080 && info.height === 1920 && info.codec === "h264" && info.audioCodec === "aac" && subs.length === 0,
    detail: `${info.width}x${info.height} ${info.fps.toFixed(0)}fps ${info.codec}/${info.profile} audio ${info.audioCodec}, ${subs.length} subtitle stream(s)`,
  }));
  measure("S2", S_NAMES[1], () => ({ ok: info.seconds >= 36 && info.seconds <= 45, detail: `${info.seconds.toFixed(2)} s` }));
  measure("S3", S_NAMES[2], () => audioRule(cutShort, cutShort.file));
  measure("S4", S_NAMES[3], () => {
    const r = textRule(cutShort);
    return { ok: r.ok && subs.length === 0, detail: `${r.detail}, ${subs.length} subtitle stream(s)` };
  });
  measure("S5", S_NAMES[4], () => {
    const segs = cutShort.segments ?? [];
    const keys = segs.map((s) => s.clip).filter(Boolean);
    const repeats = keys.filter((k, i) => keys.indexOf(k) !== i);
    return {
      ok: segs.length >= 15 && new Set(keys).size >= 15 && repeats.length === 0 && audit.ok && audit.overlaps.length === 0 && cutShort.edit?.unique_moments === true,
      detail: `${segs.length} cuts, ${new Set(keys).size} distinct clips, repeated clips ${repeats.length}, source overlaps ${audit.overlaps.length}, unique moments ${cutShort.edit?.unique_moments === true ? "yes" : "no"}`,
    };
  });
  measure("S6", S_NAMES[5], () => {
    if (!longBytes) return { ok: false, detail: "cut-long.json missing: short cannot be proved different from long" };
    const r = editChecks(cutShort, "short", audit);
    const declared = cutShort.sha256 ?? null;
    return {
      ok: r.ok && shortBytes === declared && shortBytes !== longBytes,
      detail: `${r.detail}; sha256 ${String(shortBytes).slice(0, 12)}… ${shortBytes === declared ? "matches" : "does NOT match"} cut; short and long ${shortBytes === longBytes ? "are the same file" : "differ"}`,
    };
  });
  measure("S7", S_NAMES[6], () => {
    const v = Number(video?.duration ?? info.seconds);
    const a = Number(audio?.duration ?? 0);
    return { ok: Boolean(audio) && Math.abs(a - v) <= 0.35, detail: `video ${v.toFixed(2)} s, audio ${a.toFixed(2)} s, difference ${Math.abs(a - v).toFixed(2)} s` };
  });
  measure("S8", S_NAMES[7], () => {
    if (!credits) return { ok: false, detail: "credits.txt missing" };
    const clips = record?.clips ?? [];
    const missingPage = clips.filter((c) => c.page && !credits.includes(c.page));
    const missingCreator = clips.filter((c) => c.creator && !credits.includes(c.creator));
    return {
      ok: clips.length > 0 && missingPage.length === 0 && missingCreator.length === 0,
      detail: `${clips.length} credited clips, ${missingPage.length} page(s) missing, ${missingCreator.length} creator(s) missing`,
    };
  });
  measure("S9", S_NAMES[8], () => {
    const clips = record?.clips ?? [];
    const built = Date.parse(record?.built_at ?? "");
    const old = clips.filter((c) => !(Math.abs(built - Date.parse(c.posted_at ?? "")) <= 26 * 3600 * 1000));
    const dupes = record?.ledger?.gate?.duplicates ?? null;
    return {
      ok: clips.length >= 2 && old.length === 0 && Array.isArray(dupes) && dupes.length === 0,
      detail: `${clips.length} clips, ${old.length} older than 26 h, ${dupes ? dupes.length : "no"} ledger duplicates`,
    };
  });
  measure("S10", S_NAMES[9], () => {
    if (!seo) return { ok: false, detail: "seo.json missing" };
    const r = checkSeoMeta({ ...seo, game: seo.game ?? record?.game?.name ?? "" });
    return {
      ok: r.ok,
      detail: r.ok
        ? `title ${String(seo.title).length} chars ASCII; description ${String(seo.description).length} chars; ${(seo.tags ?? []).length} tags`
        : r.failures.join("; "),
    };
  });
  measure("S11", S_NAMES[10], () => {
    const bytes = statSync(cutShort.file).size;
    const kbps = Math.round((bytes * 8) / info.seconds / 1000);
    return { ok: bytes <= 50 * 1000 * 1000, detail: `${bytes} bytes (${(bytes / 1e6).toFixed(2)} MB), ${kbps} kbps total; limit 50.00 MB` };
  });
}

// ---------------- Long ----------------
const L_IDS = ["L1", "L2", "L3", "L4", "L5", "L6", "L7", "L8"];
const L_NAMES = [
  "long is 1920x1080, h264, aac",
  "long is 9 minutes or more",
  "long audio is clip audio + original score/SFX, no TTS or third-party music",
  "long uses unique source moments: three or more clips, no window overlaps with Short or Long",
  "the long is chaptered in the cut after the 3 s hook, and no chapter text is in the metadata",
  "long has its own hash on disk and is different from the short",
  "credits cover every creator in the long",
  "long is genuinely edited: 3 s hook, varied speed/motion, burned captions, sound design, grade",
];

if (!cutLong || !existsSync(cutLong.file)) {
  failAll(L_IDS, L_NAMES, cutLong ? `file missing: ${cutLong.file}` : "cut-long.json missing");
} else {
  const info = probe(FFPROBE, cutLong.file);
  const streams = streamsOf(cutLong.file);
  const subs = streams.filter((s) => s.codec_type === "subtitle");
  const known = new Set((record?.clips ?? []).map((c) => c.key));

  measure("L1", L_NAMES[0], () => ({
    ok: info.width === 1920 && info.height === 1080 && info.codec === "h264" && info.audioCodec === "aac" && subs.length === 0,
    detail: `${info.width}x${info.height} ${info.fps.toFixed(0)}fps ${info.codec}/${info.profile} audio ${info.audioCodec}, ${subs.length} subtitle stream(s)`,
  }));
  measure("L2", L_NAMES[1], () => ({ ok: info.seconds >= 555 && info.seconds <= 1200, detail: `${info.seconds.toFixed(2)} s (${(info.seconds / 60).toFixed(2)} min)` }));
  measure("L3", L_NAMES[2], () => audioRule(cutLong, cutLong.file));
  measure("L4", L_NAMES[3], () => {
    const all = [...(cutLong.hook || []), ...(cutLong.segments || [])];
    const used = new Set(all.flatMap((s) => s.clipsUsed ?? (s.clip ? [s.clip] : [])));
    const foreign = [...used].filter((k) => known.size && !known.has(k));
    const capsOk = textRule(cutLong).ok && subs.length === 0;
    return {
      ok: used.size >= 3 && foreign.length === 0 && audit.ok && audit.overlaps.length === 0 && cutLong.edit?.unique_moments === true && capsOk,
      detail: `${used.size} distinct clips, ${foreign.length} not in record, overlaps ${audit.overlaps.length}, unique moments ${cutLong.edit?.unique_moments === true ? "yes" : "no"}, captions ${capsOk ? "on beat" : "missing"}`,
    };
  });
  measure("L5", L_NAMES[4], () => {
    const segs = cutLong.segments ?? [];
    const hookSeconds = (cutLong.hook || []).reduce((sum, s) => sum + Number(s.seconds || 0), 0);
    let clock = hookSeconds;
    const bad = segs.filter((s) => {
      const ok = s.chapter?.start != null && Math.abs(Number(s.chapter.start) - clock) <= 0.06 && String(s.chapter.title ?? "").trim().length > 0 && s.source_start != null && s.source_end != null;
      clock += Number(s.seconds || 0);
      return !ok;
    });
    return { ok: segs.length >= 3 && bad.length === 0, detail: `${segs.length} chaptered cuts after ${hookSeconds.toFixed(1)} s hook, ${bad.length} with a missing or wrong start` };
  });
  measure("L6", L_NAMES[5], () => {
    const declared = cutLong.sha256 ?? null;
    return {
      ok: longBytes === declared && longBytes !== shortBytes,
      detail: `on-disk sha256 ${String(longBytes).slice(0, 12)}… ${longBytes === declared ? "matches" : "does not match"} the cut, short and long ${longBytes === shortBytes ? "are the same file" : "differ"}`,
    };
  });
  measure("L7", L_NAMES[6], () => {
    if (!credits) return { ok: false, detail: "credits.txt missing" };
    const creators = [...new Set((cutLong.clips ?? []).map((c) => c.creator).filter(Boolean))];
    const missing = creators.filter((c) => !credits.includes(c));
    return { ok: creators.length > 0 && missing.length === 0, detail: `${creators.length} creators, ${missing.length} missing from credits.txt` };
  });
  measure("L8", L_NAMES[7], () => editChecks(cutLong, "long", audit));
}

const priorVerify = readJson(join(episode, "verify.json"));
const report = {
  slug: record?.slug ?? null,
  law: "VIDEO-STUDIO-LAW 2026-12-17: unique source moments; 3 s hook; tight beat-aligned cuts; varied speed and motion; colour grade; original sound design; burned beat-timed captions; no TTS or narration",
  law_version: LAW_VERSION,
  law_tag: LAW_TAG,
  short: cutShort ? { file: cutShort.file, bytes: cutShort.bytes ?? null, sha256: shortBytes, seconds: cutShort.seconds ?? null } : null,
  long: cutLong ? { file: cutLong.file, bytes: cutLong.bytes ?? null, sha256: longBytes, seconds: cutLong.seconds ?? null } : null,
  edit: {
    law: LAW_TAG,
    unique_moments: audit.ok,
    moments: audit.moments,
    distinct_clips: audit.distinctClips,
    overlaps: audit.overlaps,
    short: cutShort?.edit ?? null,
    long: cutLong?.edit ?? null,
    hook_seconds: SHORT_HOOK_SECONDS,
    hook_cuts: SHORT_HOOK_CUTS,
    captions_burned: Number(cutShort?.edit?.captions?.count || 0) + Number(cutLong?.edit?.captions?.count || 0),
    captions_all_on_beat: Boolean(cutShort?.edit?.captions?.all_on_beat && cutLong?.edit?.captions?.all_on_beat),
    grade: cutShort?.grade || null,
    speeds_distinct: new Set((cutShort?.segments ?? []).map((s) => Number(s.speed))).size,
    motions_distinct: new Set((cutShort?.segments ?? []).map((s) => s.motion)).size,
    sound_design: ["original_synth_score", "original_sfx"],
  },
  rules,
  ok: false,
  at: new Date().toISOString(),
};
for (const [key, cut] of [["short", cutShort], ["long", cutLong]]) {
  if (!cut || !existsSync(cut.file)) continue;
  const info = probe(FFPROBE, cut.file);
  const streams = streamsOf(cut.file);
  report[key].probe = { width: info.width, height: info.height, fps: info.fps, codec: info.codec, profile: info.profile, seconds: info.seconds, vBitRate: info.vBitRate, audioCodec: info.audioCodec };
  report[key].streams = streams.map((s) => ({ type: s.codec_type, codec: s.codec_name, duration: s.duration ?? null }));
  report[key].audio = { source: cut.audio?.source, generated: cut.audio?.generated ?? [], original: true, fingerprint: audioFingerprint(cut.file) };
  report[key].text = {
    burned_in: cut.text?.burned_in ?? [],
    captions: cut.text?.captions ?? null,
    captionFiles,
    subtitleStreams: streams.filter((s) => s.codec_type === "subtitle").length,
  };
}

const guard = checkOutputGuard(episode, { verify: [priorVerify, report], seo, cutShort, cutLong });
const gSpeech = guard.failures.filter((f) => f.code === "GENERATED_AUDIO" || f.code === "GENERATED_SPEECH" || f.code === "VERIFY_MISSING");
const gTitle = guard.failures.filter((f) => f.code === "TITLE_NON_ASCII" || f.code === "TITLE_MISSING");
const gText = guard.failures.filter((f) => ["CAPTION_FILE", "CAPTION_REQUIRED", "EDIT_LAW", "UNLICENSED_AUDIO"].includes(f.code));
report.rules = [
  ...rules,
  {
    id: "G1",
    name: "no TTS, narration, voice-over or unlicensed audio; original sound design only",
    ok: gSpeech.length === 0,
    detail: gSpeech.length ? gSpeech.map((f) => f.detail).join("; ") : "no generated speech or unlicensed audio reported on either track",
  },
  { id: "G2", name: "title is plain ASCII", ok: gTitle.length === 0, detail: gTitle.length ? gTitle.map((f) => f.detail).join("; ") : "seo title is plain ASCII" },
  {
    id: "G3",
    name: "burned captions are present on beat, with no sidecar caption file or subtitle track",
    ok: gText.length === 0,
    detail: gText.length ? gText.map((f) => f.detail).join("; ") : "burned beat-timed captions present; no sidecar file, no subtitle stream",
  },
];
const modern = Number(cutShort?.law_version) >= 2 || Number(cutLong?.law_version) >= 2;
if (modern) {
  const quality = runQualityGates(episode);
  writeFileSync(join(episode, "quality-gates.json"), `${JSON.stringify(quality, null, 2)}\n`);
  report.quality_gates = { ok: quality.ok, failures: quality.failures, gates: quality.gates.map((g) => ({ skill: g.skill, ok: g.ok, errors: g.errors?.length || 0 })) };
  report.rules.push({
    id: "Q1",
    name: "all 10 VIDEO skill gates pass (rights, action, pacing, storytelling, safe zones, loudness, metadata, thumbnails, anti-duplication, cadence)",
    ok: quality.ok,
    detail: quality.ok ? "10/10 gates passed" : quality.failures.slice(0, 8).map((f) => `${f.skill}:${f.code}`).join("; "),
  });
} else {
  report.quality_gates = { skipped: "legacy pre-law episode; the 10 quality gates apply to law-v2 renders" };
}
report.ok = report.rules.every((r) => r.ok);
if (!argv.includes("--no-write")) writeFileSync(join(episode, "verify.json"), `${JSON.stringify(report, null, 2)}\n`);

console.log(`\n${report.slug ?? episode}`);
for (const r of report.rules) console.log(`  ${r.ok ? "PASS" : "FAIL"}  ${r.id} ${r.name}: ${r.detail}`);
console.log(`\n${report.ok ? "PASS" : "FAIL"} — ${report.rules.filter((r) => !r.ok).length} rule(s) failed`);
if (!report.ok) process.exit(4);
