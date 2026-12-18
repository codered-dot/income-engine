import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { realCountHookSceneCuts, realMeasureLoudness, realCheckBlackBorders } from "../scripts/gates/verify-pipeline.mjs";

const FFMPEG = process.env.FFMPEG_BIN || process.env.FFMPEG || "ffmpeg";
const hasFfmpeg = spawnSync(FFMPEG, ["-version"], { encoding: "utf8" }).status === 0;

test("ffmpeg probes read stderr: hook cuts, loudness summary and black borders on a synthetic clip", { skip: !hasFfmpeg }, () => {
  const dir = mkdtempSync(join(tmpdir(), "probe_ffmpeg_"));
  const clip = join(dir, "clip.mp4");
  // three 1s solid colours with alternating luma (white -> black -> white) -> scene changes near 1.0s and 2.0s; a sine tone
  const gen = spawnSync(FFMPEG, [
    "-hide_banner", "-nostats", "-v", "error", "-y",
    "-f", "lavfi", "-i", "color=c=white:s=320x240:d=1:r=30",
    "-f", "lavfi", "-i", "color=c=black:s=320x240:d=1:r=30",
    "-f", "lavfi", "-i", "color=c=white:s=320x240:d=1:r=30",
    "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=3",
    "-filter_complex", "[0:v][1:v][2:v]concat=n=3:v=1:a=0[v];[3:a]volume=0.5[a]",
    "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", clip,
  ], { encoding: "utf8" });
  assert.equal(gen.status, 0, gen.stderr);

  const cuts = realCountHookSceneCuts(clip);
  assert.ok(cuts.length >= 2, `expected >=2 hook cuts, got ${JSON.stringify(cuts)}`);
  assert.ok(cuts[0] >= 0.8 && cuts[0] <= 1.2, `first cut near 1.0s, got ${cuts[0]}`);
  assert.ok(cuts[1] >= 1.8 && cuts[1] <= 2.2, `second cut near 2.0s, got ${cuts[1]}`);

  const ld = realMeasureLoudness(clip);
  assert.ok(ld.lufs > -40 && ld.lufs < -5, `lufs measured, got ${ld.lufs}`);
  assert.ok(ld.true_peak_db < 0 && ld.true_peak_db > -30, `true peak measured, got ${ld.true_peak_db}`);

  assert.equal(realCheckBlackBorders(clip, 320, 240), true);
  assert.equal(realCheckBlackBorders(clip, 1920, 1080), false);
});
