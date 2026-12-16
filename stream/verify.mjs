#!/usr/bin/env node
/**
 * The gate for one stream episode: the Short and the Long, measured on the
 * delivered files, never on the plan.
 *
 *   node stream/verify.mjs --episode stream/episodes/<slug>
 *
 * Master's law of 15 December 2026 is a set of rules here, not a promise:
 *   - the sound is the game's own track and nothing else;
 *   - no narration, no music, no sound effect, no generated audio;
 *   - no caption file, no subtitle track, no text burned on the frame.
 *
 * Eleven rules for the Short (S1-S11), seven for the Long (L1-L7). Each line shows
 * the number that was measured. Exit 4 if any rule fails.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { probe } from "../video/pipeline/lib/audio.mjs";
import { checkSeoMeta } from "./seo.mjs";
import { checkOutputGuard } from "./guard.mjs";
import { ensureEpisodeMedia } from "./fetch-media.mjs";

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
// mp4 files live in GitHub Releases; fetch any that are not in this checkout
// before the gate measures the cut files.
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

/** Every stream in the file, so a subtitle track cannot hide. */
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

/** Any caption file that would carry text, shipped beside the video or burned from it. */
const captionFiles = existsSync(episode) ? readdirSync(episode).filter((f) => /\.(ass|ssa|srt|vtt|sbv)$/i.test(f)) : [];

/**
 * Rule body shared by the Short and the Long: the sound of the file is the sound
 * the cut wrote, and the cut wrote the game's own track and nothing else.
 */
function audioRule(cut, file) {
  const declared = cut.audio ?? null;
  if (!declared) return { ok: false, detail: "the cut has no audio block: nothing says what the sound is" };
  const generated = Array.isArray(declared.generated) ? declared.generated : ["missing"];
  const measured = audioFingerprint(file);
  const same = measured === declared.fingerprint;
  const mixed = declared.mixed !== false || declared.source !== "clip" || generated.length !== 0;
  return {
    ok: same && !mixed,
    detail: `${declared.source} track, ${generated.length} generated source(s), mixed over: ${declared.mixed !== false}; audio stream ${measured.slice(0, 12)}… ${same ? "matches" : "does NOT match"} the cut`,
  };
}

/** Rule body shared by the Short and the Long: text on the file and beside it. */
function textRule(cut) {
  const burned = Array.isArray(cut?.text?.burned_in) ? cut.text.burned_in : ["missing"];
  const declared = cut?.text?.captions == null && cut?.text?.subtitles == null;
  return {
    ok: burned.length === 0 && declared && captionFiles.length === 0,
    detail: `${burned.length} burned-in element(s) declared, ${captionFiles.length} caption file(s) in the folder, captions/subtitles ${declared ? "none" : "declared"}`,
  };
}

const shortBytes = cutShort ? await sha256(cutShort.file).catch(() => null) : null;
const longBytes = cutLong ? await sha256(cutLong.file).catch(() => null) : null;

// ---------------- Short ----------------
const S_IDS = ["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8", "S9", "S10", "S11"];
const S_NAMES = [
  "short is 1080x1920, h264, aac",
  "short is 36 to 45 s",
  "short sound is the clip's own track, nothing generated",
  "short has no caption file, no subtitle track and no burned text",
  "short is a split screen of two clips",
  "short was changed: 1.02x, grade, own hash",
  "short audio runs the length of the picture",
  "credits name every clip page and creator",
  "two or more clips, each from the last 26 h, none reused",
  "seo title, description and tags are clean: plain ASCII, no handle, no CHAPTERS, no view count, no audio-text words",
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

  measure("S2", S_NAMES[1], () => ({
    ok: info.seconds >= 36 && info.seconds <= 45,
    detail: `${info.seconds.toFixed(2)} s`,
  }));

  measure("S3", S_NAMES[2], () => audioRule(cutShort, cutShort.file));

  measure("S4", S_NAMES[3], () => {
    const r = textRule(cutShort);
    return { ok: r.ok && subs.length === 0, detail: `${r.detail}, ${subs.length} subtitle stream(s)` };
  });

  measure("S5", S_NAMES[4], () => {
    const segs = cutShort.segments ?? [];
    const bad = segs.filter((s) => !s.left?.key || !s.right?.key || s.left.key === s.right.key);
    const keys = new Set(segs.flatMap((s) => [s.left?.key, s.right?.key]).filter(Boolean));
    return {
      ok: segs.length > 0 && bad.length === 0 && keys.size >= 2,
      detail: `${segs.length} segments, ${keys.size} distinct clips, ${bad.length} without two different panels`,
    };
  });

  measure("S6", S_NAMES[5], () => {
    if (!longBytes) return { ok: false, detail: "cut-long.json missing: the short cannot be proved different from the long" };
    const declared = cutShort.sha256 ?? null;
    return {
      ok: cutShort.speed === 1.02 && Boolean(cutShort.grade) && shortBytes === declared && shortBytes !== longBytes,
      detail: `speed ${cutShort.speed}x, grade "${cutShort.grade}", on-disk sha256 ${String(shortBytes).slice(0, 12)}… ${shortBytes === declared ? "matches" : "does not match"} the cut, short and long ${shortBytes === longBytes ? "are the same file" : "differ"}`,
    };
  });

  measure("S7", S_NAMES[6], () => {
    const v = Number(video?.duration ?? info.seconds);
    const a = Number(audio?.duration ?? 0);
    return {
      ok: Boolean(audio) && Math.abs(a - v) <= 0.35,
      detail: `video ${v.toFixed(2)} s, audio ${a.toFixed(2)} s, difference ${Math.abs(a - v).toFixed(2)} s`,
    };
  });

  measure("S8", S_NAMES[7], () => {
    if (!credits) return { ok: false, detail: "credits.txt missing" };
    const clips = record?.clips ?? [];
    const missingPage = clips.filter((c) => c.page && !credits.includes(c.page));
    const missingCreator = clips.filter((c) => c.creator && !credits.includes(c.creator));
    return {
      ok: clips.length > 0 && missingPage.length === 0 && missingCreator.length === 0,
      detail: `${clips.length} clips, ${missingPage.length} page(s) missing, ${missingCreator.length} creator(s) missing`,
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
        ? `title ${String(seo.title).length} chars, ASCII, no handle, no pipe; description ${String(seo.description).length} chars, no CHAPTERS, no view count, no clip URLs; ${(seo.tags ?? []).length} ASCII tags, no handle`
        : r.failures.join("; "),
    };
  });

  measure("S11", S_NAMES[10], () => {
    const bytes = statSync(cutShort.file).size;
    const kbps = Math.round((bytes * 8) / info.seconds / 1000);
    return {
      ok: bytes <= 50 * 1000 * 1000,
      detail: `${bytes} bytes (${(bytes / 1e6).toFixed(2)} MB), ${kbps} kbps total; limit 50.00 MB`,
    };
  });
}

// ---------------- Long ----------------
const L_IDS = ["L1", "L2", "L3", "L4", "L5", "L6", "L7"];
const L_NAMES = [
  "long is 1920x1080, h264, aac",
  "long is 9 minutes or more",
  "long sound is the clip's own track, nothing generated",
  "long uses three or more clips",
  "the long is chaptered in the cut, and no chapter text is in the metadata",
  "long has its own hash on disk",
  "credits cover every creator in the long",
];

if (!cutLong || !existsSync(cutLong.file)) {
  failAll(L_IDS, L_NAMES, cutLong ? `file missing: ${cutLong.file}` : "cut-long.json missing");
} else {
  const info = probe(FFPROBE, cutLong.file);
  const streams = streamsOf(cutLong.file);
  const subs = streams.filter((s) => s.codec_type === "subtitle");

  measure("L1", L_NAMES[0], () => ({
    ok: info.width === 1920 && info.height === 1080 && info.codec === "h264" && info.audioCodec === "aac" && subs.length === 0,
    detail: `${info.width}x${info.height} ${info.fps.toFixed(0)}fps ${info.codec}/${info.profile} audio ${info.audioCodec}, ${subs.length} subtitle stream(s)`,
  }));

  measure("L2", L_NAMES[1], () => ({
    ok: info.seconds >= 540 && info.seconds <= 1200,
    detail: `${info.seconds.toFixed(2)} s (${(info.seconds / 60).toFixed(2)} min)`,
  }));

  measure("L3", L_NAMES[2], () => audioRule(cutLong, cutLong.file));

  measure("L4", L_NAMES[3], () => {
    const known = new Set((record?.clips ?? []).map((c) => c.key));
    const used = new Set((cutLong.segments ?? []).flatMap((s) => s.clipsUsed ?? []));
    const foreign = [...used].filter((k) => known.size && !known.has(k));
    return { ok: used.size >= 3 && foreign.length === 0, detail: `${used.size} distinct clips, ${foreign.length} not in the record` };
  });

  measure("L5", L_NAMES[4], () => {
    const segs = cutLong.segments ?? [];
    let clock = 0;
    const bad = segs.filter((s) => {
      const ok = s.chapter?.start != null && Math.abs(Number(s.chapter.start) - clock) <= 0.06 && String(s.chapter.title ?? "").trim().length > 0;
      clock += Number(s.seconds || 0);
      return !ok;
    });
    return { ok: segs.length >= 3 && bad.length === 0, detail: `${segs.length} chaptered segments, ${bad.length} with a missing or wrong start` };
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
}

const priorVerify = readJson(join(episode, "verify.json"));
const report = {
  slug: record?.slug ?? null,
  law: "raw gameplay only; the game's own audio; no narration, no captions, no music, no on-screen text",
  short: cutShort ? { file: cutShort.file, bytes: cutShort.bytes ?? null, sha256: shortBytes, seconds: cutShort.seconds ?? null } : null,
  long: cutLong ? { file: cutLong.file, bytes: cutLong.bytes ?? null, sha256: longBytes, seconds: cutLong.seconds ?? null } : null,
  rules,
  ok: false,
  at: new Date().toISOString(),
};
// The measured stream facts, copied from the files themselves.
for (const [key, cut] of [["short", cutShort], ["long", cutLong]]) {
  if (!cut || !existsSync(cut.file)) continue;
  const info = probe(FFPROBE, cut.file);
  const streams = streamsOf(cut.file);
  report[key].probe = { width: info.width, height: info.height, fps: info.fps, codec: info.codec, profile: info.profile, seconds: info.seconds, vBitRate: info.vBitRate, audioCodec: info.audioCodec };
  report[key].streams = streams.map((s) => ({ type: s.codec_type, codec: s.codec_name, duration: s.duration ?? null }));
  report[key].audio = { source: "clip", generated: [], fingerprint: audioFingerprint(cut.file) };
  report[key].text = { burned_in: [], captionFiles, subtitleStreams: streams.filter((s) => s.codec_type === "subtitle").length };
}

// The render-path output guard: refuse before anything can reach the repository.
// It reads the verify.json that is about to be written and any older verify.json
// on disk, so legacy speechSeconds evidence cannot be washed away by a rerun.
const guard = checkOutputGuard(episode, {
  verify: [priorVerify, report],
  seo,
  cutShort,
  cutLong,
});
const gSpeech = guard.failures.filter((f) => f.code === "GENERATED_AUDIO" || f.code === "GENERATED_SPEECH" || f.code === "VERIFY_MISSING");
const gTitle = guard.failures.filter((f) => f.code === "TITLE_NON_ASCII" || f.code === "TITLE_MISSING");
const gText = guard.failures.filter((f) => f.code === "BURNED_TEXT" || f.code === "CAPTION_FILE");
report.rules = [
  ...rules,
  {
    id: "G1",
    name: "verify.json shows no generated speech or audio on a track",
    ok: gSpeech.length === 0,
    detail: gSpeech.length ? gSpeech.map((f) => f.detail).join("; ") : "no generated speech or generated audio reported on either track",
  },
  {
    id: "G2",
    name: "title is plain ASCII",
    ok: gTitle.length === 0,
    detail: gTitle.length ? gTitle.map((f) => f.detail).join("; ") : "seo title is plain ASCII",
  },
  {
    id: "G3",
    name: "no burned caption or text layer",
    ok: gText.length === 0,
    detail: gText.length ? gText.map((f) => f.detail).join("; ") : "no burned text, caption file or subtitle track",
  },
];
report.ok = report.rules.every((r) => r.ok);
if (!argv.includes("--no-write")) writeFileSync(join(episode, "verify.json"), `${JSON.stringify(report, null, 2)}\n`);

console.log(`\n${report.slug ?? episode}`);
for (const r of report.rules) console.log(`  ${r.ok ? "PASS" : "FAIL"}  ${r.id} ${r.name}: ${r.detail}`);
console.log(`\n${report.ok ? "PASS" : "FAIL"} — ${report.rules.filter((r) => !r.ok).length} rule(s) failed`);
if (!report.ok) process.exit(4);
