/**
 * The learning layer: real measurements seed per-platform playbooks, and the
 * publisher reads the preferred title/hashtags/thumbnail/hour.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  DEFAULT_PREFERENCES,
  bandStart,
  buildPlaybook,
  classifyHashtags,
  classifyThumbnail,
  classifyTitle,
  publishSlotFor,
  updatePlaybooksFromPerf,
} from "../loop/playbook.mjs";
import { buildPlatformMetadata, validateAllPlatformMeta } from "../loop/platform-meta.mjs";
import { parseRumbleHtml, parseTikTokStatsHtml, parseYouTubePublicStatsHtml } from "../loop/perf.mjs";

const NOW = Date.parse("2026-12-16T02:00:00.000Z");
const HOUR = 60 * 60 * 1000;
const at = (ms) => new Date(ms).toISOString();

const item = (extra) => ({
  platform: "tiktok", kind: "short", episode: "clip-test", topic: "Dota 2", ...extra,
  checks: [{ at: at(NOW), label: "publish+short", metrics: extra.metrics }],
});

const perf = {
  items: {
    old: item({
      title: "Dota 2 - the 31 clips everyone watched today",
      hashtags: ["dota 2", "gaming", "twitch", "gameplay", "highlights", "codered"],
      thumbnailVariant: "thumbs/tiktok-short-mid_action.jpg",
      publishedAt: at(NOW - 6 * HOUR),
      metrics: { status: "ok", views: 100, likes: 5, comments: 1 },
      checks: [{ at: at(NOW), label: "publish+6h", metrics: { status: "ok", views: 100 } }],
    }),
    newer: item({
      title: "Dota 2 clips: 31 fresh Twitch moments today",
      hashtags: ["#dota2", "#dota2clips", "#gaming", "#gamingclips", "#gamer"],
      thumbnailVariant: "thumbs/tiktok-short-first_bright.jpg",
      publishedAt: at(NOW - 6 * HOUR),
      metrics: { status: "ok", views: 0, likes: 0, comments: 0 },
      checks: [{ at: at(NOW), label: "publish+6h", metrics: { status: "ok", views: 0 } }],
    }),
    unknown: item({
      title: "Dota 2 - the 31 clips everyone watched today",
      hashtags: ["dota 2", "twitch"],
      publishedAt: at(NOW - 20 * HOUR),
      metrics: { status: "unknown", views: null, reason: "tiktok: blocked" },
      checks: [{ at: at(NOW), label: "publish+short", metrics: { status: "unknown", views: null } }],
    }),
  },
};

test("title, hashtag and thumbnail classifiers map real observed values to variants", () => {
  assert.equal(classifyTitle("Dota 2 - the 31 clips everyone watched today", "tiktok", "short"), "other", "old generic title is not a v2 candidate");
  assert.equal(classifyTitle("Dota 2 top 31 moments you need to see", "tiktok", "short"), "platform_hook");
  assert.equal(classifyTitle("Dota 2 Top Clips: 31 Fast Highlights #Shorts", "youtube", "short"), "platform_hook");
  assert.equal(classifyTitle("Dota 2 Top 31 Clips: Best Moments Today", "tiktok", "short"), "best_moments");
  assert.equal(classifyHashtags(["#valorant", "#valorantclips", "#gaming"], "tiktok"), "platform_default");
  assert.equal(classifyHashtags(["dota 2", "twitch", "gameplay", "codered"], "tiktok"), "keyword_legacy");
  assert.equal(classifyThumbnail("thumbs/tiktok-short-first_bright.jpg"), "first_bright");
  assert.equal(classifyThumbnail("thumbs/tiktok-short-mid_action.jpg"), "mid_action");
  assert.equal(classifyThumbnail(null), "best_score");
});

test("playbook picks the best measured variant by age-normalised views and records why", () => {
  const book = buildPlaybook({ platform: "tiktok", perf, now: NOW });
  assert.equal(book.preferred.title, "platform_hook", "old titles do not count as a v2 measured title; default hook stays");
  assert.equal(book.preferred.hashtags, "keyword_legacy");
  assert.equal(book.preferred.thumbnail, "mid_action");
  assert.equal(book.preferred.publish_hour, "18-23");
  assert.equal(book.preferred.publish_hour_utc, bandStart("18-23"));
  assert.equal(book.measured.measured_items, 2);
  assert.equal(book.measured.unmeasured_items, 1);
  assert.equal(book.measured.total_views, 100);
  assert.match(book.why, /title=platform_hook \(default; no measured views\)/);
  assert.equal(book.stats.title.platform_hook.n, 0, "old titles are classified as other");
  assert.equal(book.stats.title.other.n, 2);
});

test("no measured views keeps the safe defaults instead of choosing blindly", () => {
  const empty = buildPlaybook({ platform: "odysee", perf: { items: {} }, now: NOW });
  assert.deepEqual(empty.preferred, DEFAULT_PREFERENCES);
  assert.equal(empty.measured.measured_items, 0);
  assert.match(empty.why, /no measured views|unmeasured/);
});

test("update writes per-platform JSON and the publisher uses the playbook winners", () => {
  const root = mkdtempSync(join(tmpdir(), "playbooks-"));
  const written = updatePlaybooksFromPerf({ root, perf, now: NOW });
  assert.equal(written.tiktok.preferred.title, "platform_hook");
  const file = join(root, "loop/playbooks/tiktok.json");
  assert.equal(existsSync(file), true);
  const saved = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(saved.seeded_from, "loop/perf.json");
  assert.equal(saved.preferred.hashtags, "keyword_legacy");

  const all = buildPlatformMetadata({
    root,
    day: "2026-12-16",
    game: "Dota 2",
    clipCount: 31,
    viewers: 1000,
    checkedAt: "2026-12-16T01:00:00Z",
    creators: ["icebergdoto"],
  });
  const tiktokShort = all.platforms.tiktok.short;
  assert.equal(tiktokShort.title, "ZERO MARGIN LEFT");
  assert.equal(tiktokShort.title_formula, "platform_hook");
  assert.equal(tiktokShort.hashtag_variant, "keyword_legacy");
  assert.equal(tiktokShort.hashtags.length, 4);
  assert.ok(tiktokShort.hashtags.includes("#dota2"));
  assert.ok(tiktokShort.caption.startsWith("31 distinct Dota 2 moments"));
  assert.equal(tiktokShort.thumbnail_variant, "mid_action");
  assert.equal(tiktokShort.publish_hour, "18-23");
  assert.equal(tiktokShort.publish_hour_utc, 18);
  assert.equal(all.playbooks.tiktok.source, "playbook");
  const check = validateAllPlatformMeta(all);
  assert.equal(check.ok, true, check.failures.join("; "));
});

test("a new episode slot is deterministic, inside the preferred band and randomised by minute", () => {
  const morning = Date.parse("2026-12-16T06:30:00Z");
  const slot = publishSlotFor({ episode: "clip-x", platform: "tiktok", kind: "short", bandId: "18-23", now: morning });
  assert.ok(slot >= Date.parse("2026-12-16T18:00:00Z"));
  assert.ok(slot < Date.parse("2026-12-16T18:46:00Z"));
  assert.equal(slot, publishSlotFor({ episode: "clip-x", platform: "tiktok", kind: "short", bandId: "18-23", now: morning }));
  const inside = publishSlotFor({ episode: "clip-x", platform: "tiktok", kind: "short", bandId: "18-23", now: Date.parse("2026-12-16T19:00:00Z") });
  assert.equal(inside, Date.parse("2026-12-16T19:00:00Z"));
});

test("public page parsers return real integers and keep a challenge as no number", () => {
  const tt = parseTikTokStatsHtml('... "stats":{"diggCount":4,"shareCount":0,"commentCount":0,"playCount":7} ...');
  assert.deepEqual(tt, { views: 7, likes: 4, comments: 0, shares: 0 });
  const yt = parseYouTubePublicStatsHtml('..."viewCount":"1847191351"..."likeCount":"19542927"...');
  assert.deepEqual(yt, { views: 1847191351, likes: 19542927, comments: null });
  const rumble = parseRumbleHtml('<html><title>Just a moment...</title></html>', "Performing security verification");
  assert.equal(rumble.challenge, true);
  assert.equal(rumble.views, null);
  const real = parseRumbleHtml('<script>{"views":1234,"rumbles":12}</script>', "1,234 views");
  assert.equal(real.challenge, false);
  assert.equal(real.views, 1234);
  assert.equal(real.likes, 12);
});
