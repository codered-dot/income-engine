/**
 * TikTok video-id identity: the read-back accepts only an id that is new
 * against the ledger and the pre-upload content-manager snapshot.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { assertCoverFile, coverGate, newestTikTokId, pickNewIds, videoTimeFromId } from "../loop/browser/tiktok.mjs";
import { buildTikTokInit } from "../loop/mirror-adapters.mjs";

const idAt = (seconds, tail = 1) => (BigInt(seconds) << 32n | BigInt(tail)).toString();

test("an id already in the ledger or the snapshot is never new", () => {
  const oldId = "7719262752207818006";
  assert.deepEqual(pickNewIds([oldId, "1112223334445556667"], [oldId, "1112223334445556667"]), []);
});

test("only the new id is returned", () => {
  const oldId = "7719262752207818006";
  const freshId = idAt(1797309600, 7);
  assert.deepEqual(pickNewIds([oldId], [oldId, freshId]), [freshId]);
});

test("two new ids: the newest by the id's own timestamp wins", () => {
  const older = idAt(1797309000, 9);
  const newer = idAt(1797309600, 2);
  assert.ok(videoTimeFromId(newer) > videoTimeFromId(older));
  assert.equal(newestTikTokId([older, newer]), newer);
  assert.equal(newestTikTokId([newer, older]), newer);
});

test("the old hot-spring id is refused when the ledger already holds it", () => {
  const ledger = ["7719262752207818006"];
  const contentManagerIds = ["7719262752207818006"];
  assert.equal(newestTikTokId(pickNewIds(ledger, contentManagerIds)), null);
});

test("TikTok API init always sends the measured video_cover_timestamp_ms", () => {
  const body = buildTikTokInit({ description: "captions", publicFileUrl: "https://example.test/v.mp4", coverTimestampMs: 730 });
  assert.equal(body.post_info.video_cover_timestamp_ms, 730);
  assert.equal(body.source_info.video_url, "https://example.test/v.mp4");
  // Missing timestamp must fail instead of letting TikTok use a black frame 0.
  assert.throws(() => buildTikTokInit({ description: "captions", publicFileUrl: "https://example.test/v.mp4" }), /TIKTOK_COVER_TIMESTAMP_REQUIRED/);
  assert.throws(() => buildTikTokInit({ description: "captions", publicFileUrl: "https://example.test/v.mp4", coverTimestampMs: -5 }), /TIKTOK_COVER_TIMESTAMP_REQUIRED/);
});

test("a black or near-black TikTok cover is refused before upload", () => {
  // The old Dota 2 TikTok cover was a black first frame: mean luma 16, no bright area.
  assert.throws(
    () => coverGate({ yAvg: 16, yLow: 16, yHigh: 16, yMax: 16, satAvg: 0 }),
    /BLACK_THUMBNAIL/,
  );
  assert.throws(
    () => coverGate({ yAvg: 8, yLow: 0, yHigh: 18, yMax: 22, satAvg: 1 }),
    /BLACK_THUMBNAIL/,
  );
  // A real bright gameplay frame passes and reports its measured brightness.
  const good = coverGate({ yAvg: 74, yLow: 6, yHigh: 190, yMax: 235, satAvg: 24 });
  assert.equal(good.ok, true);
  assert.ok(good.measured.meanLuma >= 45);
  assert.ok(good.measured.range >= 20);
});

function findFfmpeg() {
  for (const candidate of [process.env.FFMPEG, "/tmp/ff/bin/ffmpeg", "/tmp/bin/ffmpeg", "/usr/bin/ffmpeg"]) {
    if (candidate && existsSync(candidate)) return candidate;
  }
  try {
    return execFileSync("which", ["ffmpeg"], { encoding: "utf8" }).trim() || null;
  } catch {
    return null;
  }
}

const ffmpeg = findFfmpeg();

test("end-to-end: a black cover file is rejected and a bright cover file passes", { skip: !ffmpeg }, () => {
  process.env.FFMPEG = ffmpeg;
  const dir = mkdtempSync(join(tmpdir(), "tiktok-cover-"));
  const black = join(dir, "black.jpg");
  const bright = join(dir, "bright.jpg");
  execFileSync(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=black:s=1080x1920", "-frames:v", "1", "-q:v", "2", black]);
  execFileSync(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=1080x1920", "-frames:v", "1", "-q:v", "2", bright]);
  assert.throws(() => assertCoverFile(black), /BLACK_THUMBNAIL/);
  const ok = assertCoverFile(bright);
  assert.equal(ok.ok, true);
  assert.ok(ok.measured.meanLuma >= 45);
});
