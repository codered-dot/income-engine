/**
 * Browser-free tests for the thumbnail engine.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  assertFirstFrameBright,
  checkThumbnailFile,
  chooseBestFrame,
  dimensionsFor,
  firstBrightFrameMs,
  frameStatsAt,
  generateThumbnails,
  jpegDimensions,
  measureFrameVariance,
  resolveThumbnail,
  MIN_FIRST_FRAME_VARIANCE,
  parseSignalStats,
  sampleTimes,
  scoreFrame,
  validateThumbStats,
} from "../loop/thumbnails.mjs";
import { THUMBNAIL_VARIANTS } from "../stream/lib/law.mjs";

const SAMPLE = `
lavfi.signalstats.YMIN=0
lavfi.signalstats.YLOW=8
lavfi.signalstats.YAVG=72.4
lavfi.signalstats.YHIGH=190
lavfi.signalstats.YMAX=235
lavfi.signalstats.SATAVG=18.2
`;

test("signalstats parser and the brightness gate reject the old dark thumbnail and pass a real frame", () => {
  const stats = parseSignalStats(SAMPLE);
  assert.equal(stats.yAvg, 72.4);
  assert.equal(stats.yHigh, 190);
  const good = validateThumbStats(stats);
  assert.equal(good.ok, true);

  // Measured old Dota thumbnail: mean luma 35.7, not black by max but far too dark.
  const old = validateThumbStats({ yAvg: 35.6994, yLow: 0, yHigh: 110, yMax: 255, satAvg: 16.4 });
  assert.equal(old.ok, false);
  assert.ok(old.failures.some((f) => /below 45/.test(f)));

  // Near-uniform black is refused on every measure.
  const black = validateThumbStats({ yAvg: 2, yLow: 0, yHigh: 4, yMax: 8, satAvg: 0 });
  assert.equal(black.ok, false);
  assert.ok(black.failures.length >= 2);
});

test("frame chooser prefers bright, high-contrast, saturated frames and avoids the dark fade", () => {
  const samples = [
    { at: 0, stats: { yAvg: 16, yLow: 16, yHigh: 16, satAvg: 0 } },
    { at: 2, stats: { yAvg: 70, yLow: 5, yHigh: 180, satAvg: 20 } },
    { at: 5, stats: { yAvg: 71, yLow: 20, yHigh: 150, satAvg: 8 } },
  ];
  const best = chooseBestFrame(samples);
  assert.equal(best.at, 2);
  assert.ok(scoreFrame(best.stats) > scoreFrame(samples[2].stats));
});

test("thumbnail dimensions and sample times are per kind", () => {
  assert.deepEqual(dimensionsFor("short"), { width: 1080, height: 1920 });
  assert.deepEqual(dimensionsFor("long"), { width: 1280, height: 720 });
  assert.deepEqual(dimensionsFor("long", "tiktok"), { width: 1280, height: 720 });
  const shortTimes = sampleTimes("short", 39.6);
  assert.ok(shortTimes.every((t) => t >= 0.7 && t < 39.6));
  const longTimes = sampleTimes("long", 576);
  assert.ok(longTimes.length >= 8);
  assert.ok(longTimes.every((t) => t >= 0.7 && t < 576));
});

function findBinary(name) {
  if (process.env[name === "ffmpeg" ? "FFMPEG" : "FFPROBE"]) return process.env[name === "ffmpeg" ? "FFMPEG" : "FFPROBE"];
  for (const candidate of [`/tmp/ff/bin/${name}`, `/tmp/bin/${name}`, `/usr/bin/${name}`, `/usr/local/bin/${name}`]) {
    if (existsSync(candidate)) return candidate;
  }
  try {
    return execFileSync("which", [name], { encoding: "utf8" }).trim();
  } catch {
    return null;
  }
}

const ffmpeg = findBinary("ffmpeg");
const ffprobe = findBinary("ffprobe");

test("end-to-end: a fade-from-black first frame is refused, and generated thumbnails pass the luma gate", { skip: !ffmpeg || !ffprobe }, () => {
  process.env.FFMPEG = ffmpeg;
  process.env.FFPROBE = ffprobe;
  const dir = mkdtempSync(join(tmpdir(), "thumb-proof-"));
  const fade = join(dir, "fade.mp4");
  const short = join(dir, "short.mp4");
  const long = join(dir, "long.mp4");
  // A black fade-in like the old edit.mjs punch() filter: t=0 is black.
  execFileSync(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=1080x1920:d=2:r=30", "-vf", "fade=t=in:st=0:d=0.2", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", fade]);
  assert.throws(() => assertFirstFrameBright(fade, "fade"), /BLACK_FIRST_FRAME/);
  // Frame 0 of the fade is flat/black: variance is near zero.
  const fade0 = frameStatsAt(fade, 0);
  assert.ok(fade0.variance < MIN_FIRST_FRAME_VARIANCE, `fade variance ${fade0.variance}`);

  // A clip that opens with 0.5 s of black and then turns bright: the measured
  // first bright frame must find the real time, not a hardcoded 1000 ms.
  const late = join(dir, "late-bright.mp4");
  execFileSync(ffmpeg, [
    "-y", "-hide_banner", "-loglevel", "error",
    "-f", "lavfi", "-i", "color=c=black:s=1080x1920:d=0.5:r=30",
    "-f", "lavfi", "-i", "testsrc2=s=1080x1920:d=1.5:r=30",
    "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0",
    "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", late,
  ]);
  assert.throws(() => assertFirstFrameBright(late, "late"), /BLACK_FIRST_FRAME/);
  const found = firstBrightFrameMs(late);
  assert.ok(found.ms >= 400 && found.ms <= 900, `measured first bright frame ${found.ms} ms`);
  assert.ok(found.stats.yAvg >= 24 && found.stats.variance >= MIN_FIRST_FRAME_VARIANCE);

  // The new cut has no fade: first frame is bright and the generated thumb is not black.
  execFileSync(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=1080x1920:d=2:r=30", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", short]);
  execFileSync(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=1920x1080:d=2:r=30", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", long]);
  const first = assertFirstFrameBright(short, "short");
  assert.equal(first.ok, true);
  assert.ok(first.measured.meanLuma >= 24);
  assert.ok(first.measured.variance >= MIN_FIRST_FRAME_VARIANCE, `short frame 0 variance ${first.measured.variance}`);
  const v0 = measureFrameVariance(short, 0);
  assert.ok(v0.variance >= MIN_FIRST_FRAME_VARIANCE);
  assert.ok(firstBrightFrameMs(short).ms === 0, "a bright first frame is timestamp 0");

  const thumbs = generateThumbnails({ episodeDir: dir, shortFile: short, longFile: long, prefix: "t" });
  assert.equal(thumbs.short.width, 1080);
  assert.equal(thumbs.short.height, 1920);
  assert.equal(thumbs.long.width, 1280);
  assert.equal(thumbs.long.height, 720);
  for (const kind of ["short", "long"]) {
    assert.ok(thumbs[kind].stats.meanLuma >= 45, `${kind} mean luma ${thumbs[kind].stats.meanLuma}`);
    assert.ok(thumbs[kind].stats.yHigh >= 70);
    const recheck = checkThumbnailFile(thumbs[kind].file);
    assert.equal(recheck.ok, true, `${kind}: ${recheck.failures.join("; ")}`);
    for (const platform of ["tiktok", "youtube", "rumble", "dailymotion", "odysee"]) {
      assert.ok(existsSync(join(dir, thumbs[kind].platforms[platform])), `${kind} ${platform} copy exists`);
    }
  }
  assert.deepEqual(jpegDimensions(join(dir, thumbs.long.platforms.tiktok)), { width: 1280, height: 720 });
  assert.deepEqual(jpegDimensions(join(dir, thumbs.long.platforms.youtube)), { width: 1280, height: 720 });
  assert.equal(resolveThumbnail(dir, thumbs, "tiktok", "long", "best_score"), thumbs.long.variants.A.file);
  assert.equal(resolveThumbnail(dir, thumbs, "youtube", "long", "best_score"), thumbs.long.variants.A.file);
  for (const kind of ["short", "long"]) {
    assert.deepEqual(Object.keys(thumbs[kind].variants).sort(), ["A", "B", "C"], `${kind} 3-variant test plan`);
    for (const id of ["A", "B", "C"]) {
      const v = thumbs[kind].variants[id];
      assert.ok(existsSync(join(dir, v.path)), `${kind} variant ${id} exists`);
      assert.equal(v.text.value, THUMBNAIL_VARIANTS[id].text, `${kind} variant ${id} exact hook text`);
      assert.ok(v.text.words >= 1 && v.text.words <= 3, `${kind} variant ${id} 1-3 word ASCII hook`);
      assert.match(v.text.value, /^[\x20-\x7E]+$/);
      assert.equal(v.legible_at_168x94?.ok, true, `${kind} variant ${id} OCR legible at 168x94`);
      assert.equal(v.legible_at_168x94?.ocr?.read?.toUpperCase(), THUMBNAIL_VARIANTS[id].text, `${kind} variant ${id} OCR read`);
      assert.ok(v.legible_at_168x94?.text_box_height_ratio >= 0.22, `${kind} variant ${id} badge height >= 22%`);
    }
    assert.equal(thumbs[kind].platform_variant, "A");
  }
  assert.deepEqual(Object.keys(thumbs.short.variants), ["A", "B", "C"]);
  assert.equal(thumbs.short.variants.A.text.value, THUMBNAIL_VARIANTS.A.text);
  assert.equal(thumbs.long.variants.A.text.value, THUMBNAIL_VARIANTS.A.text);
  assert.equal(resolveThumbnail(dir, thumbs, "tiktok", "long"), join(dir, thumbs.long.platforms.tiktok));
  assert.equal(resolveThumbnail(dir, thumbs, "youtube", "long"), join(dir, thumbs.long.platforms.youtube));
});
