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
    if (u.includes("youtube.com/results")) {
      const key = Object.keys(youtube).find((name) => decodeURIComponent(u).toLowerCase().includes(name.toLowerCase())) || "";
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

test("platform cadence policy has checked sources and the new four-episode ceiling", () => {
  for (const platform of ["youtube", "tiktok", "rumble", "odysee"]) {
    assert.equal(PLATFORM_CADENCE[platform].episodesPer24h, 4);
    assert.equal(PLATFORM_CADENCE[platform].videosPer24h, 8);
    assert.match(PLATFORM_CADENCE[platform].source, /^https:\/\//);
    assert.match(PLATFORM_CADENCE[platform].checked_at, /^2026-12-/);
  }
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
  assert.match(tiktok.blocked, /login wall/i);
  assert.equal(tiktok.fallback, true);
  assert.equal(tiktok.metrics, null);
  assert.equal(tiktok.source, "tiktok public search page (free, no login)");
  assert.match(tiktok.note, /no live number was invented/i);
  const rumble = await checkPlatformTrend({ platform: "rumble", kind: "long", game: "ARK: Survival Ascended", episode: "clip-a", root, now: NOW, fetchImpl: mockFetch(), save: false });
  assert.equal(rumble.ok, false);
  assert.match(rumble.blocked, /Cloudflare|bot challenge/i);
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
  assert.match(check.evidenceUrl, /youtube\.com\/results/);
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

test("ARK 04:20:20.541Z window: 04:11 run waits, 04:41 run picks ARK on all four active platforms, later slots respect 4 episodes/24h", async () => {
  const queue = JSON.parse(readFileSync(join(ROOT, "loop/upload-queue.json"), "utf8"));
  const ledger = JSON.parse(readFileSync(join(ROOT, "loop/ledger.json"), "utf8"));
  const blockedFetch = async () => response(403, "blocked in test");
  const t0411 = Date.parse("2026-12-17T04:11:00.000Z");
  const t0420 = Date.parse("2026-12-17T04:20:20.541Z");
  const t0441 = Date.parse("2026-12-17T04:41:00.000Z");

  // The schedule still puts the first run after the window opening at 04:41Z.
  assert.equal(nextLoopRunUtc(Date.parse("2026-12-17T04:20:30.000Z")), "2026-12-17T04:41:00.000Z");
  assert.ok(LOOP_CRON_MINUTES.includes(41));
  assert.ok(LOOP_CRON_MINUTES.length > 2, "schedule frequency is higher than the old 2 runs per hour");

  const before = await planDuePlatformWork({ root: ROOT, queue, ledger, now: t0411, fetchImpl: blockedFetch, save: false });
  assert.equal(before.dueCount, 0);
  assert.ok(before.futureCount > 0);
  assert.equal(before.nextSlotUtc, "2026-12-17T04:20:20.541Z");
  assert.equal(before.nextSlotEpisode, "clip-2026-12-16-ark-survival-ascended");

  const ark = "clip-2026-12-16-ark-survival-ascended";
  assert.equal(queue.items[`${ark}|youtube|short`].earliestAllowedUtc, "2026-12-17T04:20:20.541Z");
  assert.equal(queue.items[`${ark}|dailymotion|short`].reason, "DAILYMOTION_PAUSED");

  const atArk = await planDuePlatformWork({ root: ROOT, queue, ledger, now: t0441, fetchImpl: blockedFetch, save: false });
  assert.equal(atArk.dueCount, 8, "ARK has 8 active uploads due: YouTube, Rumble, TikTok, Odysee x Short/Long");
  assert.deepEqual(atArk.assignments.map((row) => row.platform).sort(), ["odysee", "rumble", "tiktok", "youtube"]);
  for (const row of atArk.assignments) {
    assert.equal(row.episode, ark);
    assert.deepEqual(row.kinds.sort(), ["long", "short"]);
    assert.ok(row.trend.every((check) => check.checked_at && check.source && check.evidenceUrl));
  }
  assert.equal(atArk.assignments.some((row) => row.platform === "dailymotion"), false);

  // Simulate the four slots and one uploaded Short+Long per active platform.
  const slots = [
    ["clip-2026-12-16-ark-survival-ascended", "2026-12-17T04:41:10.000Z"],
    ["clip-2026-12-16-grand-theft-auto-vi", "2026-12-17T10:38:20.541Z"],
    ["clip-2026-12-16-grand-theft-auto-v", "2026-12-17T16:27:20.541Z"],
    ["clip-2026-12-16-pubg-battlegrounds", "2026-12-17T22:44:20.541Z"],
    ["clip-2026-12-16-world-of-warcraft", "2026-12-18T04:51:20.541Z"],
  ];
  const liveLedger = { records: [...(ledger.records || [])] };
  for (const [episode, slotIso] of slots) {
    const now = Date.parse(slotIso) + 1000;
    const plan = await planDuePlatformWork({ root: ROOT, queue, ledger: liveLedger, now: Date.parse(slotIso), fetchImpl: blockedFetch, save: false });
    assert.equal(plan.dueCount, 8, `${episode} has all 8 active uploads due at ${slotIso}`);
    assert.equal(plan.assignments.length, 4, `${episode} publishes on 4 active platforms at ${slotIso}`);
    for (const platform of ["youtube", "rumble", "tiktok", "odysee"]) {
      const row = plan.assignments.find((item) => item.platform === platform);
      assert.ok(row, `${platform} assignment exists at ${slotIso}`);
      assert.equal(row.episode, episode);
      assert.equal(platformCapacity({ platform, ledger: liveLedger, now: Date.parse(slotIso) }).used < 8, true, `${platform} has room at ${slotIso}`);
    }
    for (const platform of ["youtube", "rumble", "tiktok", "odysee"]) {
      for (const kind of ["short", "long"]) {
        liveLedger.records.push({ episode, platform, kind, item: `${episode}-${kind}-1`, ok: true, dryRun: false, id: `${platform}-${kind}-${episode}`, url: "https://example.com/x", at: slotIso });
        const item = queue.items[`${episode}|${platform}|${kind}`];
        if (item) {
          item.state = "uploaded";
          item.uploadedAt = slotIso;
          item.earliestAllowedUtc = null;
          item.earliestAllowedBerlin = null;
          item.id = `${platform}-${kind}-${episode}`;
          item.url = "https://example.com/x";
        }
      }
    }
  }
  const afterWow = Date.parse("2026-12-18T04:52:00.000Z");
  const cap = platformCapacity({ platform: "youtube", ledger: liveLedger, now: afterWow });
  assert.equal(cap.used, 8, "four episodes x Short+Long = 8 YouTube uploads in the rolling 24h");
  assert.equal(cap.allowed, false);
  assert.equal(cap.nextAllowedUtc, "2026-12-18T10:38:20.541Z", "next slot opens when the GTA VI upload leaves the window");
  const wait = await planDuePlatformWork({ root: ROOT, queue, ledger: liveLedger, now: afterWow, fetchImpl: blockedFetch, save: false });
  assert.equal(wait.assignments.length, 0, "nothing can publish after 8 uploads until the window opens");
});
