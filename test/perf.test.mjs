/**
 * Unit tests for the self-measure record shape and the +short / +6h schedule.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  buildPerfItem,
  episodeOf,
  kindOf,
  nextCheckPlan,
  perfItemKey,
  unknownMetrics,
} from "../loop/perf.mjs";

const record = {
  platform: "youtube",
  item: "clip-2026-12-15-valorant-long",
  id: "abc123",
  url: "https://www.youtube.com/watch?v=abc123",
  at: "2026-12-15T21:00:00.000Z",
  ok: true,
  dryRun: false,
};

const seo = {
  game: "VALORANT",
  title: "VALORANT highlights",
  tags: ["valorant"],
  thumbnails: {
    long: {
      path: "thumbs/long-1280x720.jpg",
      frame_at: 12.4,
      cover_timestamp_ms: 0,
      platforms: { youtube: "thumbs/youtube-long.jpg" },
    },
  },
  platforms: {
    youtube: {
      long: { title: "VALORANT - 91 clips from today", hashtags: ["#valorant", "#gaming"], thumbnail: "thumbs/youtube-long.jpg" },
    },
  },
};

test("a published item records platform, kind, episode, topic, title, hashtags, thumbnail variant and time", () => {
  const item = buildPerfItem(record, seo, null);
  assert.equal(kindOf(record), "long");
  assert.equal(episodeOf(record), "clip-2026-12-15-valorant");
  assert.equal(perfItemKey(record), "youtube|long|clip-2026-12-15-valorant|abc123");
  assert.equal(item.platform, "youtube");
  assert.equal(item.kind, "long");
  assert.equal(item.episode, "clip-2026-12-15-valorant");
  assert.equal(item.topic, "VALORANT");
  assert.equal(item.title, "VALORANT - 91 clips from today");
  assert.deepEqual(item.hashtags, ["#valorant", "#gaming"]);
  assert.equal(item.thumbnailVariant, "thumbs/youtube-long.jpg");
  assert.equal(item.coverTimestampMs, 0);
  assert.equal(item.publishedAt, "2026-12-15T21:00:00.000Z");
  assert.deepEqual(item.checks, []);
});

test("checks run shortly after publish, once more at +6 h, then stop", () => {
  const published = "2026-12-15T21:00:00.000Z";
  const at = (iso) => Date.parse(iso);
  let item = buildPerfItem(record, seo, null);
  let plan = nextCheckPlan(item, record, at("2026-12-15T21:05:00Z"));
  assert.deepEqual(plan, { due: true, label: "publish+short" });
  item.checks.push({ at: "2026-12-15T21:05:00Z", label: "publish+short", metrics: { status: "ok", views: 1 } });
  plan = nextCheckPlan(item, record, at("2026-12-16T01:00:00Z"));
  assert.equal(plan.due, false);
  plan = nextCheckPlan(item, record, at("2026-12-16T03:05:00Z"));
  assert.deepEqual(plan, { due: true, label: "publish+6h" });
  item.checks.push({ at: "2026-12-16T03:05:00Z", label: "publish+6h", metrics: { status: "ok", views: 10 } });
  plan = nextCheckPlan(item, record, at("2026-12-17T03:05:00Z"));
  assert.equal(plan.due, false);
  assert.equal(plan.reason, "complete");
  assert.equal(published, item.publishedAt);
});

test("an error retries after 30 minutes and never fakes a count", () => {
  const item = buildPerfItem(record, seo, null);
  item.checks.push({ at: "2026-12-15T21:05:00Z", label: "publish+short", metrics: { status: "error", views: null } });
  assert.equal(nextCheckPlan(item, record, Date.parse("2026-12-15T21:20:00Z")).due, false);
  assert.deepEqual(nextCheckPlan(item, record, Date.parse("2026-12-15T21:36:00Z")), { due: true, label: "retry-after-error" });
  for (const platform of ["tiktok", "rumble"]) {
    const unknown = unknownMetrics(platform);
    assert.equal(unknown.status, "unknown");
    assert.equal(unknown.views, null);
    assert.equal(unknown.likes, null);
    assert.equal(unknown.comments, null);
  }
});
