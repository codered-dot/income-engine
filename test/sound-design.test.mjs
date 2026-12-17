/**
 * Own 120 BPM sound design: deterministic original score, 7 layers, WAV writer,
 * peak normalised, no external samples.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beatGrid, synthesizeScore, toWav, writeScoreWav, SCORE_BPM, SCORE_LAYERS, SAMPLE_RATE } from "../stream/sound-design.mjs";

test("beat grid is 120 BPM", () => {
  assert.equal(SCORE_BPM, 120);
  assert.deepEqual(beatGrid(2, 120), [0, 0.5, 1, 1.5]);
});

test("score has the seven original layers, is deterministic and peak normalised", () => {
  const a = synthesizeScore({ seconds: 4, cutTimes: [0.5, 1, 2], kind: "short", seed: 42 });
  const b = synthesizeScore({ seconds: 4, cutTimes: [0.5, 1, 2], kind: "short", seed: 42 });
  assert.equal(a.sampleRate, SAMPLE_RATE);
  assert.equal(a.samples, undefined);
  assert.equal(a.left.length, b.left.length);
  assert.deepEqual(SCORE_LAYERS, ["kick", "snare", "hat", "bass", "riser", "impact", "whoosh"]);
  assert.deepEqual(a.layers, SCORE_LAYERS);
  assert.equal(a.cut_count, 3);
  assert.ok(Math.abs(a.peak - 0.72) < 0.01);
  assert.ok(a.rms > 0.001);
  let maxDiff = 0;
  for (let i = 0; i < a.left.length; i += 97) maxDiff = Math.max(maxDiff, Math.abs(a.left[i] - b.left[i]));
  assert.equal(maxDiff, 0);
  for (let i = 0; i < 2000; i += 1) assert.equal(a.left[i], b.left[i]);
  const c = synthesizeScore({ seconds: 4, cutTimes: [0.5, 1, 2], kind: "short", seed: 43 });
  let diff = 0;
  for (let i = 0; i < a.left.length; i += 53) diff = Math.max(diff, Math.abs(a.left[i] - c.left[i]));
  assert.ok(diff > 1e-6, "seed changes noise layers");
});

test("WAV writer makes a valid stereo 48 kHz 16-bit RIFF", () => {
  const dir = mkdtempSync(join(tmpdir(), "score-"));
  const file = join(dir, "score.wav");
  const info = writeScoreWav(file, { seconds: 1.5, kind: "short" });
  const buf = readFileSync(file);
  assert.equal(buf.slice(0, 4).toString("ascii"), "RIFF");
  assert.equal(buf.slice(8, 12).toString("ascii"), "WAVE");
  assert.equal(buf.readUInt16LE(22), 2, "stereo");
  assert.equal(buf.readUInt32LE(24), 48000);
  assert.equal(buf.readUInt16LE(34), 16);
  assert.ok(info.seconds === 1.5);
  assert.match(info.sha256, /^[0-9a-f]{64}$/);
  const wav = toWav(synthesizeScore({ seconds: 0.5 }));
  assert.equal(wav.length, 44 + wav.readUInt32LE(40));
});
