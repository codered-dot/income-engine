/**
 * Per-platform trend checks and the new four-slot cadence schedule.
 *
 * These tests use a fake fetch so they never touch a live platform, and they
 * read the real queue/ledger for the ARK 04:20:20.541Z window simulation.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { checkPlatformTrend, planDuePlatformWork } from "../loop/platform-trend.mjs";
import { platformCapacity, PLATFORM_CADENCE } from "../loop/cadence.mjs";
import { nextLoopRunUtc, LOOP_CRON_MINUTES } from "../loop/upload-queue.mjs";
import { ARK_SLOT_UTC, MIN_GAP_MS, RUNS_PER_DAY, buildScheduleBlock, readSchedule, validateSchedule } from "../loop/cadence-schedule.mjs";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const NOW = Date.parse("2026-12-17T00:00:00.000Z");

function response(status, body) {
  return { ok: status >= 200 && status < 300, status, text: async () => body };
}

function ytPage(title, views, published = "2 hours ago") {
  const data = {
    contents: {
      twoColumnSearchResultsRenderer: {
        primaryContents: {
          sectionListRenderer: {
            contents: [{
              itemSectionRenderer: {
                contents: [{
                  videoRenderer: {
                    videoId: "vid1",
                    title: { runs: [{ text: title }] },
                    viewCountText: { simpleText: `${views} views` },
                    publishedTimeText: { simpleText: published },
                    navigationEndpoint: { commandMetadata: { webCommandMetadata: { url: "/watch?v=vid1" } } },
                  },
                }],
              },
            }],
          },
        },
      },
    },
  };
  return `<html><script>var ytInitialData = ${JSON.stringify(data)};</script></html>`;
}

function mockFetch({ youtube = {}, dailymotion = {}, odysee = {}, tiktok = null, rumble = null } = {}) {
  return async (url, opts = {}) => {
    const u = String(url);
    if (u.includes("youtube.com/gaming") || u.includes("youtube.com/results")) {
      const key = Object.keys(youtube).find((name) => decodeURIComponent(u).toLowerCase().includes(name.toLowerCase())) || Object.keys(youtube)[0] || "";
      const hit = youtube[key] || { title: "Unrelated video", views: 10 };
      return response(200, ytPage(hit.title, hit.views, hit.published));
    }
    if (u.includes("dailymotion.com")) {
      const key = Object.keys(dailymotion).find((name) => decodeURIComponent(u).toLowerCase().includes(name.toLowerCase())) || "";
      const hit = dailymotion[key] || { title: "Unrelated", views: 5 };
      return response(200, JSON.stringify({ list: [{ id: "dm1", title: hit.title, views_total: hit.views, url: "https://www.dailymotion.com/video/dm1", created_time: Math.floor(NOW / 1000) - 3600 }] }));
    }
    if (u.includes("odysee.com")) {
      const text = String(opts.body || "{}");
      const key = Object.keys(odysee).find((name) => text.toLowerCase().includes(name.toLowerCase())) || "";
      const hit = odysee[key] || { title: "Unrelated" };
      return response(200, JSON.stringify({ result: { items: [{ name: "od1", value: { title: hit.title }, canonical_url: "lbry://od1", meta: { effective_amount: 1 } }] } }));
    }
    if (u.includes("tiktok.com")) {
      if (tiktok) return response(200, tiktok);
      return response(200, "<html><body>login wall, no list</body></html>");
    }
    if (u.includes("rumble.com")) {
      if (rumble) return response(200, rumble);
      return response(403, "<title>Just a moment...</title>");
    }
    return response(404, "not found");
  };
}

test("platform cadence policy has checked sources and per-platform ceilings", () => {
  assert.equal(PLATFORM_CADENCE.youtube.episodesPer24h, 7);
  assert.equal(PLATFORM_CADENCE.youtube.videosPer24h, 14);
  assert.equal(PLATFORM_CADENCE.tiktok.episodesPer24h, 7);
  assert.equal(PLATFORM_CADENCE.tiktok.videosPer24h, 14);
  for (const platform of ["rumble", "odysee"]) {
    assert.equal(PLATFORM_CADENCE[platform].episodesPer24h, 10);
    assert.equal(PLATFORM_CADENCE[platform].videosPer24h, 20);
  }
  for (const platform of ["youtube", "tiktok", "rumble", "odysee"]) {
    assert.match(PLATFORM_CADENCE[platform].source, /^https:\/\//);
    assert.match(PLATFORM_CADENCE[platform].checked_at, /^2026-12-/);
  }
  assert.ok(PLATFORM_CADENCE.youtube.videosPer24h < 16, "YouTube stays below the 16 uploads that triggered uploadLimitExceeded");
  assert.ok(PLATFORM_CADENCE.tiktok.videosPer24h < 15, "TikTok stays below the ~15 posts/day Direct Post guidance");
  assert.equal(PLATFORM_CADENCE.dailymotion.episodesPer24h, 1);
  assert.equal(PLATFORM_CADENCE.dailymotion.videosPer24h, 1);
});

test("a blocked platform check is recorded honestly and invents no live number", async () => {
  const root = mkdtempSync(join(tmpdir(), "trend-blocked-"));
  mkdirSync(join(root, "loop"), { recursive: true });
  mkdirSync(join(root, "stream/trends"), { recursive: true });
  writeFileSync(join(root, "loop/platform-rules-2026.json"), "{}");
  const tiktok = await checkPlatformTrend({ platform: "tiktok", kind: "short", game: "ARK: Survival Ascended", episode: "clip-a", root, now: NOW, fetchImpl: mockFetch(), save: false });
  assert.equal(tiktok.ok, false);
  assert.match(tiktok.blocked, /login or payment|not reachable/i);
  assert.equal(tiktok.fallback, true);
  assert.equal(tiktok.metrics, null);
  assert.equal(tiktok.source, "blocked_source_unreachable_without_login_or_payment");
  assert.match(tiktok.note, /no live number was invented/i);
  const rumble = await checkPlatformTrend({ platform: "rumble", kind: "long", game: "ARK: Survival Ascended", episode: "clip-a", root, now: NOW, fetchImpl: mockFetch(), save: false });
  assert.equal(rumble.ok, false);
  assert.match(rumble.blocked, /login or payment|not reachable/i);
  assert.equal(rumble.metrics, null);
});

test("a live free platform read records its evidence URL and score", async () => {
  const root = mkdtempSync(join(tmpdir(), "trend-live-"));
  mkdirSync(join(root, "loop"), { recursive: true });
  mkdirSync(join(root, "stream/trends"), { recursive: true });
  writeFileSync(join(root, "loop/platform-rules-2026.json"), "{}");
  const check = await checkPlatformTrend({
    platform: "youtube",
    kind: "short",
    game: "ARK: Survival Ascended",
    episode: "clip-ark",
    root,
    now: NOW,
    fetchImpl: mockFetch({ youtube: { ARK: { title: "ARK: Survival Ascended clip", views: "120000" } } }),
    save: false,
  });
  assert.equal(check.ok, true);
  assert.equal(check.metrics.relevant, 1);
  assert.equal(check.metrics.recent_24h, 1);
  assert.match(check.evidenceUrl, /youtube\.com\/gaming/);
  assert.ok(check.score > 0);
});

test("each platform picks its own trending episode among due candidates and saves evidence", async () => {
  const root = mkdtempSync(join(tmpdir(), "trend-pick-"));
  mkdirSync(join(root, "loop"), { recursive: true });
  mkdirSync(join(root, "stream/trends"), { recursive: true });
  mkdirSync(join(root, "stream/episodes/clip-a"), { recursive: true });
  mkdirSync(join(root, "stream/episodes/clip-b"), { recursive: true });
  writeFileSync(join(root, "loop/platform-rules-2026.json"), JSON.stringify({ trends: { base_sets: { youtube_short: ["shorts", "gaming"], youtube_long: ["gaming"], dailymotion: ["gaming"], tiktok: ["gaming"], rumble: [], odysee: [] }, sources: [] } }));
  writeFileSync(join(root, "stream/episodes/clip-a/seo.json"), JSON.stringify({ game: "Game Alpha" }));
  writeFileSync(join(root, "stream/episodes/clip-b/seo.json"), JSON.stringify({ game: "Game Beta" }));
  const slot = "2026-12-16T00:00:00.000Z";
  const items = {};
  for (const episode of ["clip-a", "clip-b"]) {
    for (const platform of ["youtube", "dailymotion"]) {
      for (const kind of ["short", "long"]) {
        items[`${episode}|${platform}|${kind}`] = { episode, platform, kind, scope: "video", state: "withheld", reason: "EPISODE_WINDOW", earliestAllowedUtc: slot, releaseSlotUtc: slot };
      }
    }
  }
  const queue = { version: 1, items };
  const fetchImpl = mockFetch({
    youtube: {
      "Game Alpha": { title: "Game Alpha clip", views: "900000" },
      "Game Beta": { title: "Game Beta clip", views: "1000" },
    },
    dailymotion: {
      "Game Alpha": { title: "Game Alpha clip", views: 100 },
      "Game Beta": { title: "Game Beta clip", views: 800000 },
    },
  });
  const plan = await planDuePlatformWork({ root, queue, ledger: { records: [] }, now: NOW, fetchImpl, save: true });
  assert.equal(plan.dueCount, 8);
  const youtubePick = plan.assignments.find((row) => row.platform === "youtube");
  const dailymotionPick = plan.assignments.find((row) => row.platform === "dailymotion");
  assert.equal(youtubePick.episode, "clip-a", "YouTube Shorts and Long pick Game Alpha from YouTube's own trend");
  assert.equal(dailymotionPick.episode, "clip-b", "Dailymotion picks Game Beta from Dailymotion's own trend");
  assert.deepEqual(youtubePick.kinds.sort(), ["long", "short"]);
  assert.equal(youtubePick.trend.every((row) => /youtube\.com/.test(row.evidenceUrl)), true);
  assert.equal(dailymotionPick.trend.every((row) => /dailymotion\.com/.test(row.evidenceUrl)), true);
  assert.equal(existsSync(join(root, "stream/trends/platform-checks.json")), true);
  const saved = JSON.parse(readFileSync(join(root, "stream/trends/platform-checks.json"), "utf8"));
  assert.equal(saved.checks["youtube-short"].episode, "clip-a");
  assert.equal(saved.checks["dailymotion-long"].episode, "clip-b");
  assert.equal(saved.history.length, 4);
  const terms = JSON.parse(readFileSync(join(root, "stream/trends", `platform-${new Date(NOW).toISOString().slice(0, 10)}.json`), "utf8"));
  assert.equal(terms.platforms.youtube.ok, true);
  assert.ok(Array.isArray(terms.youtube));
});

test("a refused episode is left out of the platform plan so its dead slot cannot be picked again", async () => {
  const root = mkdtempSync(join(tmpdir(), "trend-refused-"));
  mkdirSync(join(root, "loop"), { recursive: true });
  mkdirSync(join(root, "stream/trends"), { recursive: true });
  mkdirSync(join(root, "stream/episodes/clip-refused"), { recursive: true });
  mkdirSync(join(root, "stream/episodes/clip-next"), { recursive: true });
  writeFileSync(join(root, "loop/platform-rules-2026.json"), "{}");
  writeFileSync(join(root, "stream/episodes/clip-refused/seo.json"), JSON.stringify({ game: "Game Refused" }));
  writeFileSync(join(root, "stream/episodes/clip-next/seo.json"), JSON.stringify({ game: "Game Next" }));
  writeFileSync(join(root, "loop/refused-episodes.json"), JSON.stringify({
    version: 1,
    episodes: { "clip-refused": { slug: "clip-refused", do_not_publish: true } },
  }));
  const now = Date.parse("2026-12-17T13:47:00.000Z");
  const past = "2026-12-17T13:10:01.232Z";
  const future = "2026-12-17T15:08:00.000Z";
  const items = {};
  for (const [episode, earliest] of [["clip-refused", past], ["clip-next", future]]) {
    for (const platform of ["youtube", "rumble", "tiktok", "odysee"]) {
      for (const kind of ["short", "long"]) {
        items[`${episode}|${platform}|${kind}`] = {
          episode, platform, kind, scope: "video", state: "withheld", reason: "EPISODE_WINDOW",
          earliestAllowedUtc: earliest, releaseSlotUtc: earliest,
        };
      }
    }
  }
  const queue = { version: 1, items };
  const blockedFetch = async () => response(403, "blocked in test");
  const skipped = await planDuePlatformWork({ root, queue, ledger: { records: [] }, now, fetchImpl: blockedFetch, save: false });
  assert.equal(skipped.dueCount, 0, "the refused episode is not due work");
  assert.equal(skipped.assignments.length, 0);
  assert.equal(skipped.nextSlotUtc, future);
  assert.equal(skipped.nextSlotEpisode, "clip-next");
  const wouldRun = await planDuePlatformWork({
    root, queue, ledger: { records: [] }, now, fetchImpl: blockedFetch,
    refusedEpisodes: [], save: false,
  });
  assert.equal(wouldRun.dueCount, 8);
  assert.equal(wouldRun.assignments.every((row) => row.episode === "clip-refused"), true);
});

test("the automatic workflow commits the refused episode list", () => {
  const workflow = readFileSync(join(ROOT, ".github/workflows/auto.yml"), "utf8");
  assert.match(workflow, /loop\/refused-episodes\.json/);
});

test("5-run randomised schedule: >= 4 h spacing, ARK fixed first, queue depth and next-block randomness", () => {
  const schedule = readSchedule(ROOT);
  const trendQueue = JSON.parse(readFileSync(join(ROOT, "stream/trends/queue.json"), "utf8"));
  const queue = JSON.parse(readFileSync(join(ROOT, "loop/upload-queue.json"), "utf8"));
  assert.ok(schedule, "loop/cadence-schedule.json exists");
  const valid = validateSchedule(schedule);
  assert.equal(valid.ok, true, valid.problems.join("; "));
  assert.equal(RUNS_PER_DAY, 5);
  assert.equal(MIN_GAP_MS, 240 * 60 * 1000);
  assert.equal(schedule.runs_per_day, 5);
  assert.equal(schedule.slots.length, 5);
  assert.ok(schedule.min_gap_minutes >= 240, "min gap is at least 240 minutes");
  assert.equal(schedule.slots[0].at_utc, ARK_SLOT_UTC);
  assert.equal(schedule.slots[0].episode, "clip-2026-12-16-ark-survival-ascended");
  assert.equal(schedule.slots[0].fixed, true);
  assert.equal(schedule.slots.slice(1).every((slot) => slot.fixed === false), true);
  for (let i = 1; i < schedule.slots.length; i += 1) {
    const gap = Date.parse(schedule.slots[i].at_utc) - Date.parse(schedule.slots[i - 1].at_utc);
    assert.ok(gap >= MIN_GAP_MS, `gap ${i} is at least 240 minutes`);
    assert.ok(gap <= 336 * 60 * 1000, `gap ${i} is at most 5h36m`);
  }
  assert.ok(new Set(schedule.gaps_minutes.map((g) => Math.round(g))).size > 1, "gaps are random, not equal");
  assert.ok(new Set(schedule.slots.map((slot) => slot.at_utc.slice(11, 16))).size > 1, "no single fixed clock point");
  assert.ok(trendQueue.queue.length >= 5, "trend queue covers at least five future runs");
  for (const slot of schedule.slots) {
    const rows = Object.values(queue.items || {}).filter((item) => item.episode === slot.episode && item.scope === "video");
    assert.ok(rows.length >= 8, `${slot.episode} has durable queue rows`);
  }
  let seed = 123456789;
  const seeded = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const nextBlock = buildScheduleBlock({
    startUtc: "2026-12-18T04:20:20.541Z",
    episodes: Array.from({ length: 5 }, (_, i) => ({ episode: `clip-next-${i}`, game: `Next Game ${i}` })),
    random: seeded,
  });
  const nextValid = validateSchedule(nextBlock);
  assert.equal(nextValid.ok, true, nextValid.problems.join("; "));
  assert.equal(nextBlock.slots.every((slot) => slot.fixed === false), true, "next block has no fixed slot");
  assert.equal(nextBlock.slots.length, 5);
  for (let i = 1; i < nextBlock.slots.length; i += 1) {
    const gap = Date.parse(nextBlock.slots[i].at_utc) - Date.parse(nextBlock.slots[i - 1].at_utc);
    assert.ok(gap >= MIN_GAP_MS, `next gap ${i} is at least 240 minutes`);
  }
  assert.ok(new Set(nextBlock.gaps_minutes.map((g) => Math.round(g))).size > 1, "next block gaps are random");
});
