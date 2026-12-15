/**
 * Rumble Studio helpers and the YouTube daily upload limit.
 *
 * These tests touch no network and no browser. They check the pure parts:
 * reading Rumble's finalization answer without eval, accepting only Rumble video
 * URLs, enforcing the plain-ASCII/no-CHAPTERS/no-view-count title rule, and
 * turning YouTube's uploadLimitExceeded into a 24-hour known-limit skip.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { longControlProblem, parseRumbleFinalize, rumbleVideoId, rumbleTitleProblem, VIDEO_URL } from "../loop/browser/rumble.mjs";
import { youtubeUploadLimit, youtubeLimitActive, youtubeThumbnailLimitFromRefusal, youtubeThumbnailLimitActive } from "../loop/broadcast.mjs";

test("Rumble Studio finalization: setSuccess JSON is read without eval", () => {
  const body = `setSuccess({"url":"https:\\/\\/rumble.com\\/shorts\\/v7jx2v0","title":"Path of Exile 2 - the 32 clips everyone watched today","fid":12345,"embed":"<iframe src=\\"https:\\/\\/rumble.com\\/embed\\/v7jx2v0\\"><\\/iframe>","embedMonetize":true})`;
  const parsed = parseRumbleFinalize(body);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.url, "https://rumble.com/shorts/v7jx2v0");
  assert.equal(parsed.title, "Path of Exile 2 - the 32 clips everyone watched today");
  assert.equal(parsed.fid, 12345);
});

test("Rumble Studio finalization: a JS object literal and setErrors are parsed safely", () => {
  const literal = parseRumbleFinalize(`setSuccess({url:'https://rumble.com/v7jx2v0-poe.html',title:'Path of Exile 2',fid:7,embed:'<iframe></iframe>'})`);
  assert.equal(literal.ok, true);
  assert.equal(literal.url, "https://rumble.com/v7jx2v0-poe.html");
  assert.equal(literal.fid, "7");

  const failed = parseRumbleFinalize(`setErrors({"title":"Title is too long","terms":"Must accept terms and conditions"})`);
  assert.equal(failed.ok, false);
  assert.match(failed.error, /Title is too long/);
  assert.match(failed.error, /Must accept terms/);

  assert.equal(parseRumbleFinalize("").ok, false);
  assert.equal(parseRumbleFinalize("not a finalization answer").ok, false);
  assert.equal(parseRumbleFinalize("setSuccess({})").ok, false);
  assert.equal(parseRumbleFinalize(`setSuccess({"url":"https://rumble.com/shorts/v7jx2v0"})`).ok, false);
});

test("Rumble video addresses: Shorts, normal videos and non-video pages", () => {
  for (const url of [
    "https://rumble.com/shorts/v7jx2v0",
    "https://rumble.com/shorts/v7jx2v0?r=1",
    "https://www.rumble.com/v7jx2v0-path-of-exile-2.html",
    "https://rumble.com/v12345.html",
  ]) {
    assert.ok(VIDEO_URL.test(url), url);
    assert.ok(rumbleVideoId(url), url);
  }
  assert.equal(rumbleVideoId("https://rumble.com/shorts/v7jx2v0?r=home"), "v7jx2v0");
  assert.equal(rumbleVideoId("https://rumble.com/v7jx2v0-path-of-exile.html"), "v7jx2v0");
  assert.equal(rumbleVideoId("https://rumble.com/user/coderedengine"), "");
  assert.equal(rumbleVideoId("https://rumble.com/"), "");
  assert.equal(rumbleVideoId("https://example.com/v7jx2v0"), "");
});

test("Rumble title rules: plain ASCII, no CHAPTERS, no view count, length 5..100", () => {
  assert.equal(rumbleTitleProblem("Path of Exile 2 - the 32 clips everyone watched today"), null);
  assert.equal(rumbleTitleProblem(""), "TITLE_MISSING");
  assert.equal(rumbleTitleProblem("abc"), "TITLE_TOO_SHORT");
  assert.equal(rumbleTitleProblem("x".repeat(101)), "TITLE_TOO_LONG");
  assert.equal(rumbleTitleProblem("Path of Exile 2 — en dash"), "TITLE_NON_ASCII");
  assert.equal(rumbleTitleProblem("Path of Exile 2\nCHAPTERS: 0:00 intro"), "TITLE_HAS_CHAPTERS");
  assert.equal(rumbleTitleProblem("CHAPTERS: Path of Exile 2"), "TITLE_HAS_CHAPTERS");
  assert.equal(rumbleTitleProblem("Path of Exile 2 - 1.2M views"), "TITLE_HAS_VIEW_COUNT");
  assert.equal(rumbleTitleProblem("32 views on Path of Exile 2"), "TITLE_HAS_VIEW_COUNT");
});

test("Rumble Long is allowed; a visible Rumble Short control is a recorded stop, not a guess", () => {
  assert.equal(longControlProblem("short", false), null);
  assert.equal(longControlProblem("short", true), null);
  assert.equal(longControlProblem("long", false), null);
  assert.equal(longControlProblem("long", true), "RUMBLE_LONG_CONTROL_DIFFERENCE");
});

test("YouTube uploadLimitExceeded is a known daily limit with a 24-hour next attempt", () => {
  const error = new Error(
    'YOUTUBE_INIT_400: {"error":{"code":400,"message":"The user has exceeded the number of videos they may upload.","errors":[{"message":"The user has exceeded the number of videos they may upload.","domain":"youtube.video","reason":"uploadLimitExceeded"}]}}',
  );
  error.status = 400;
  error.body = error.message.replace(/^YOUTUBE_INIT_400: /, "");
  error.youtubeError = JSON.parse(error.body);
  error.apiReason = "uploadLimitExceeded";

  const now = Date.parse("2026-12-15T12:00:00.000Z");
  const limit = youtubeUploadLimit(error, now);
  assert.ok(limit, "the exact daily limit answer must be classified");
  assert.equal(limit.code, "YOUTUBE_DAILY_UPLOAD_LIMIT");
  assert.equal(limit.apiReason, "uploadLimitExceeded");
  assert.equal(limit.nextAllowedUtc, "2026-12-16T12:00:00.000Z");
  assert.match(limit.nextAllowedBerlin, /^2026-12-16 13:00:00 CET$/);
  assert.equal(limit.failedCall.status, 400);
  assert.match(limit.failedCall.body, /uploadLimitExceeded/);

  // Plain error text is enough too (when the adapter attaches no structured body).
  assert.ok(youtubeUploadLimit(new Error("uploadLimitExceeded"), now));

  // A generic API quota answer is NOT the daily upload limit.
  assert.equal(youtubeUploadLimit(new Error('YOUTUBE_INIT_403: {"error":{"code":403,"message":"The request cannot be completed because you have exceeded your quota.","errors":[{"reason":"quotaExceeded"}]}}'), now), null);
  assert.equal(youtubeUploadLimit(new Error("YOUTUBE_INIT_500: backend error"), now), null);
  assert.equal(youtubeUploadLimit(null, now), null);
});

test("YouTube thumbnail 403 is a known limit: no retry for 24 hours, then the next run tries again", () => {
  const now = Date.parse("2026-12-15T14:52:25.000Z");
  const refusal = {
    state: "refused",
    status: 403,
    detail: "The authenticated user doesn't have permissions to upload and set custom video thumbnails.",
  };
  const limit = youtubeThumbnailLimitFromRefusal(refusal, { item: "clip-test-short", now });
  assert.ok(limit, "403 becomes a known limit");
  assert.equal(limit.code, "YOUTUBE_THUMBNAIL_403");
  assert.equal(limit.status, 403);
  assert.equal(limit.knownLimit, true);
  assert.equal(limit.nextAllowedUtc, "2026-12-16T14:52:25.000Z");
  assert.match(limit.nextAllowedBerlin, /^2026-12-16 15:52:25 CET$/);
  assert.equal(youtubeThumbnailLimitFromRefusal({ ...refusal, status: 500 }, { now }), null);
  assert.equal(youtubeThumbnailLimitFromRefusal({ state: "none" }, { now }), null);

  const active = youtubeThumbnailLimitActive(limit, now + 60 * 60 * 1000);
  assert.ok(active);
  assert.equal(active.code, "YOUTUBE_THUMBNAIL_403");
  assert.equal(active.nextAllowedUtc, limit.nextAllowedUtc);
  assert.equal(youtubeThumbnailLimitActive(limit, Date.parse(limit.nextAllowedUtc)), null, "next run after the review retries");

  // The old saved refusal already on disk (no nextAllowedUtc) also waits 24 h.
  const old = { at: "2026-12-15T00:42:00Z", status: 403, detail: "permissions" };
  const oldActive = youtubeThumbnailLimitActive(old, now);
  assert.ok(oldActive);
  assert.equal(oldActive.nextAllowedUtc, "2026-12-16T00:42:00.000Z");
  assert.equal(youtubeThumbnailLimitActive(old, Date.parse("2026-12-16T00:42:00Z")), null);
  assert.equal(youtubeThumbnailLimitActive({ ...old, status: 500 }, now), null);
});

test("a saved YouTube limit skips until its next attempt time and then clears", () => {
  const limit = youtubeUploadLimit(new Error("uploadLimitExceeded"), Date.parse("2026-12-15T12:00:00.000Z"));
  const saved = { updatedAt: "2026-12-15T12:00:00.000Z", limits: { youtube: limit } };

  const active = youtubeLimitActive(saved, Date.parse("2026-12-15T18:00:00.000Z"));
  assert.ok(active);
  assert.equal(active.nextAllowedUtc, "2026-12-16T12:00:00.000Z");
  assert.equal(active.code, "YOUTUBE_DAILY_UPLOAD_LIMIT");

  assert.equal(youtubeLimitActive(saved, Date.parse("2026-12-16T12:00:00.000Z")), null, "the wait ends at the recorded time");
  assert.equal(youtubeLimitActive({ limits: {} }, Date.parse("2026-12-15T12:00:00.000Z")), null);
  assert.equal(youtubeLimitActive(null, Date.parse("2026-12-15T12:00:00.000Z")), null);
});
