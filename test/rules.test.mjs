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

test("a Short master over 50 MB is refused", async () => {
  const ctx = episode({ verify: CLEAN_VERIFY });
  truncateSync(ctx.videos[0].path, 50 * 1000 * 1000 + 1);
  const gate = await checkEpisode(ctx);
  assert.equal(gate.ok, false);
  assert.ok(codes(gate).includes("SHORT_OVER_50MB"), JSON.stringify(gate.problems));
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
