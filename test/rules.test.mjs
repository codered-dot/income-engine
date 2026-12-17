/**
 * The render gate, proved without a platform.
 *
 * Every rule gets a bad episode that must be refused by name, and one clean
 * episode that must pass. The files are real MP4 headers, so the frame size is
 * read the same way it is read in a run.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { checkEpisode, mp4Size } from "../loop/rules.mjs";

/** An MP4 header with a real mvhd (duration) and tkhd (frame size). */
function fakeMp4({ seconds = 500, width = 1080, height = 1920 } = {}) {
  const mvhd = Buffer.alloc(32);
  mvhd.write("mvhd", 0, "ascii");
  mvhd.writeUInt8(0, 4);
  mvhd.writeUInt32BE(1000, 16);
  mvhd.writeUInt32BE(Math.round(seconds * 1000), 20);
  const moov = Buffer.concat([Buffer.from([0, 0, 0, mvhd.length + 8]), Buffer.from("moov"), mvhd]);

  // The tkhd box: 4 bytes of size, then "tkhd", then the payload. Width and
  // height are the last two 16.16 numbers of the payload (offsets 80 and 84
  // from the start of the box type).
  const tkhd = Buffer.alloc(88);
  tkhd.write("tkhd", 0, "ascii");
  tkhd.writeUInt8(0, 4);
  tkhd.writeUInt32BE(width * 65536, 80);
  tkhd.writeUInt32BE(height * 65536, 84);
  const trak = Buffer.concat([Buffer.from([0, 0, 0, tkhd.length + 8]), Buffer.from("trak"), tkhd]);

  const ftyp = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(16)]);
  return Buffer.concat([ftyp, moov, trak, Buffer.alloc(64, 1)]);
}

/** A folder with a Short, a Long, and whatever else the case needs. */
function episode({ short = {}, long = {}, extra = {}, verify = null } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "rules-"));
  const shortPath = join(dir, "short.mp4");
  const longPath = join(dir, "long.mp4");
  writeFileSync(shortPath, fakeMp4({ seconds: 30, ...short }));
  writeFileSync(longPath, fakeMp4({ seconds: 500, ...long }));
  const files = [shortPath, longPath];
  for (const [name, body] of Object.entries(extra)) {
    const path = join(dir, name);
    writeFileSync(path, body);
    files.push(path);
  }
  if (verify) {
    const path = join(dir, "verify.json");
    writeFileSync(path, JSON.stringify(verify));
    files.push(path);
  }
  const meta = { title: "Path of Exile 2: 30 clips everyone watched today", description: "Raw gameplay. Footage: the game itself.", tags: ["poe"] };
  const videos = [
    { kind: "short", path: shortPath, seconds: short.seconds ?? 30, title: meta.title, meta },
    { kind: "long", path: longPath, seconds: long.seconds ?? 500, title: meta.title, meta },
  ];
  return { dir, files, videos, meta, verify };
}

const codes = (gate) => gate.problems.map((problem) => problem.code);

const CLEAN_VERIFY = { audio: { source: "game", generated: false }, captions: false, burnedText: false, width: 1080, height: 1920 };

test("the frame size is read from the header", () => {
  assert.deepEqual(mp4Size(fakeMp4({ width: 1080, height: 1920 })), { width: 1080, height: 1920 });
  assert.deepEqual(mp4Size(fakeMp4({ width: 1920, height: 1080 })), { width: 1920, height: 1080 });
  assert.deepEqual(mp4Size(Buffer.from("not a video")), { width: 0, height: 0 });
});

test("a clean episode passes", async () => {
  const ctx = episode({ verify: CLEAN_VERIFY });
  const gate = await checkEpisode(ctx);
  assert.equal(gate.ok, true, JSON.stringify(gate.problems));
});

test("generated audio is refused", async () => {
  const ctx = episode({ verify: { ...CLEAN_VERIFY, audio: { source: "tts", generated: true } } });
  const gate = await checkEpisode(ctx);
  assert.equal(gate.ok, false);
  assert.ok(codes(gate).includes("GENERATED_AUDIO"), JSON.stringify(gate.problems));
});

test("a caption file in verify.json or on disk is refused", async () => {
  const inVerify = await checkEpisode(episode({ verify: { ...CLEAN_VERIFY, captionFile: "short.srt" } }));
  assert.ok(codes(inVerify).includes("CAPTION_FILE"), JSON.stringify(inVerify.problems));
  const onDisk = await checkEpisode(episode({ verify: CLEAN_VERIFY, extra: { "short.srt": "1\n00:00:01,000 --> 00:00:02,000\nhi\n" } }));
  assert.ok(codes(onDisk).includes("CAPTION_FILE"), JSON.stringify(onDisk.problems));
});

test("burned text is refused", async () => {
  const gate = await checkEpisode(episode({ verify: { ...CLEAN_VERIFY, burnedText: true } }));
  assert.ok(codes(gate).includes("BURNED_TEXT"), JSON.stringify(gate.problems));
});

test("a non-ASCII title is refused", async () => {
  const ctx = episode({ verify: CLEAN_VERIFY });
  ctx.videos[0].title = "Path of Exile 2: 30 clips | らいじん";
  const gate = await checkEpisode(ctx);
  assert.ok(codes(gate).includes("TITLE_NON_ASCII"), JSON.stringify(gate.problems));
});

test("a view count in the description is refused", async () => {
  const ctx = episode({ verify: CLEAN_VERIFY });
  ctx.videos[1].meta = { ...ctx.meta, description: "Clip 1: 1.2M views. Clip 2: 340k views." };
  const gate = await checkEpisode(ctx);
  assert.ok(codes(gate).includes("VIEW_COUNT_IN_DESCRIPTION"), JSON.stringify(gate.problems));
});

test("a CHAPTERS block is refused", async () => {
  const ctx = episode({ verify: CLEAN_VERIFY });
  ctx.videos[1].meta = { ...ctx.meta, description: "Raw gameplay.\n\nCHAPTERS\n00:00 Start\n01:00 Middle" };
  const gate = await checkEpisode(ctx);
  assert.ok(codes(gate).includes("CHAPTERS_BLOCK"), JSON.stringify(gate.problems));
});

test("the old captioned and voice-over line is refused", async () => {
  const ctx = episode({ verify: CLEAN_VERIFY });
  ctx.videos[0].meta = { ...ctx.meta, description: "Edited by CodeRed Engine: trimmed, captioned, colour-graded, 1.02x, new voice-over." };
  const gate = await checkEpisode(ctx);
  assert.ok(codes(gate).includes("CLAIMS_CAPTIONS_OR_VOICE"), JSON.stringify(gate.problems));
});

test("a Long under 8 minutes is refused", async () => {
  const ctx = episode({ verify: CLEAN_VERIFY, long: { seconds: 300 } });
  ctx.videos[1].seconds = 300;
  const gate = await checkEpisode(ctx);
  assert.ok(codes(gate).includes("LONG_UNDER_8_MIN"), JSON.stringify(gate.problems));
});

test("a file under 1080p is refused", async () => {
  const ctx = episode({ verify: CLEAN_VERIFY, short: { width: 720, height: 1280 } });
  const gate = await checkEpisode(ctx);
  assert.ok(codes(gate).includes("UNDER_1080P"), JSON.stringify(gate.problems));
});

test("a Short master over 64 MiB is refused", async () => {
  const ctx = episode({ verify: CLEAN_VERIFY });
  truncateSync(ctx.videos[0].path, 64 * 1024 * 1024 + 1);
  const gate = await checkEpisode(ctx);
  assert.equal(gate.ok, false);
  assert.ok(codes(gate).includes("SHORT_OVER_64MIB"), JSON.stringify(gate.problems));
});

test("a missing verify.json is refused, and the test clip flag names itself", async () => {
  const refused = await checkEpisode(episode());
  assert.ok(codes(refused).includes("VERIFY_MISSING"), JSON.stringify(refused.problems));
  const allowed = await checkEpisode({ ...episode(), allowMissingVerify: true });
  assert.equal(allowed.ok, true, JSON.stringify(allowed.problems));
  assert.ok(allowed.notes.some((note) => /VERIFY_MISSING allowed/.test(note)));
});

test("every problem is named at once, not one at a time", async () => {
  const ctx = episode({ verify: { audio: { generated: true }, burnedText: true, captionFile: "x.vtt" }, long: { seconds: 200 } });
  ctx.videos[0].title = "Path of Exile 2 | らいじん";
  ctx.videos[0].meta = { ...ctx.meta, description: "1.2M views\n\nCHAPTERS\n00:00 Start" };
  const gate = await checkEpisode(ctx);
  for (const code of ["GENERATED_AUDIO", "BURNED_TEXT", "CAPTION_FILE", "TITLE_NON_ASCII", "VIEW_COUNT_IN_DESCRIPTION", "CHAPTERS_BLOCK", "LONG_UNDER_8_MIN"]) {
    assert.ok(codes(gate).includes(code), `${code} missing from ${JSON.stringify(codes(gate))}`);
  }
});

// ---- VIDEO-STUDIO-LAW v2 gate -------------------------------------------
const LAW_TAG = "VIDEO-STUDIO-LAW-2026-12-17";
const MODERN_VERIFY = {
  law_version: 2,
  law_tag: LAW_TAG,
  edit: {
    law: LAW_TAG, unique_moments: true, hook_seconds: 3, hook_cuts: 3, speeds_distinct: 5, motions_distinct: 6,
    grade: "eq=contrast=1.08", captions_burned: 52, captions_all_on_beat: true, sound_design: ["original_synth_score", "original_sfx"],
  },
  short: { audio: { source: "clip + original score", generated: ["original_synth_score", "original_sfx"] }, text: { burned_in: ["beat-timed captions"], captionFiles: [], captions: { count: 19, hook_cues: 3, all_on_beat: true, bpm: 120 } } },
  long: { audio: { source: "clip + original score", generated: ["original_synth_score", "original_sfx"] }, text: { burned_in: ["beat-timed captions"], captionFiles: [], captions: { count: 33, hook_cues: 3, all_on_beat: true, bpm: 120 } } },
};
const modernMeta = { title: "Synthetic Test Game: 19 Clips Worth Watching Today", description: "Synthetic Test Game is trending today: 1,234 viewers on Twitch now, read 2026-12-17 at https://www.twitch.tv/directory.\n\nClips: 19 sourced highlights. Edited with a 3-second hook, tight beat-aligned cuts, dynamic zoom/pan/speed, colour grade, original sound design and burned beat-timed captions.\n\nStart here: https://codered-dot.github.io/income-engine/start/", tags: ["a", "b", "c", "d", "e"] };

test("VIDEO-STUDIO-LAW v2 gate: a clean modern episode passes", async () => {
  const ctx = episode({ verify: MODERN_VERIFY });
  ctx.videos[0].title = modernMeta.title; ctx.videos[0].meta = modernMeta;
  ctx.videos[1].title = modernMeta.title; ctx.videos[1].meta = modernMeta;
  const gate = await checkEpisode(ctx);
  assert.equal(gate.ok, true, JSON.stringify(gate.problems));
});

test("VIDEO-STUDIO-LAW v2 gate: missing edit proof, non-original audio, TTS and sidecar captions are refused", async () => {
  const noProof = { ...MODERN_VERIFY, edit: { ...MODERN_VERIFY.edit, captions_burned: 0 } };
  const a = await checkEpisode(episode({ verify: noProof }));
  assert.ok(codes(a).includes("EDIT_LAW_FAILED"), JSON.stringify(a.problems));
  const badAudio = { ...MODERN_VERIFY, short: { ...MODERN_VERIFY.short, audio: { source: "clip + music", generated: ["downloaded_music"] } } };
  const b = await checkEpisode(episode({ verify: badAudio }));
  assert.ok(codes(b).includes("GENERATED_AUDIO"), JSON.stringify(b.problems));
  const tts = { ...MODERN_VERIFY, long: { ...MODERN_VERIFY.long, tts: true } };
  const c = await checkEpisode(episode({ verify: tts }));
  assert.ok(codes(c).includes("GENERATED_AUDIO"), JSON.stringify(c.problems));
  const sidecar = await checkEpisode(episode({ verify: MODERN_VERIFY, extra: { "short.ass": "[Script Info]" } }));
  assert.ok(codes(sidecar).includes("CAPTION_FILE"), JSON.stringify(sidecar.problems));
});
