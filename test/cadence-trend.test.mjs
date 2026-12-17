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

test("10-run randomised schedule: ARK first live slot after the window, full 24h simulation, per-platform caps and trend checks", async () => {
  const queue = JSON.parse(readFileSync(join(ROOT, "loop/upload-queue.json"), "utf8"));
  const ledger = JSON.parse(readFileSync(join(ROOT, "loop/ledger.json"), "utf8"));
  const trendQueue = JSON.parse(readFileSync(join(ROOT, "stream/trends/queue.json"), "utf8"));
  const schedule = readSchedule(ROOT);
  const blockedFetch = async () => response(403, "blocked in test");
  const ark = "clip-2026-12-16-ark-survival-ascended";
  const scheduledEpisodes = schedule.slots.map((slot) => slot.episode);

  // The live repo queue and ledger gain real uploads as scheduled slots pass.
  // Reset every scheduled episode in this in-memory copy to its pre-slot state
  // so the 24h simulation always starts from the same clean point, whatever
  // has already been published in the live repository.
  for (const slot of schedule.slots) {
    for (const platform of ["youtube", "rumble", "dailymotion", "tiktok", "odysee"]) {
      for (const kind of ["short", "long"]) {
        const item = queue.items[`${slot.episode}|${platform}|${kind}`];
        if (!item) continue;
        item.state = "withheld";
        item.reason = platform === "dailymotion" ? "DAILYMOTION_PAUSED" : "EPISODE_WINDOW";
        item.earliestAllowedUtc = platform === "dailymotion" ? null : slot.at_utc;
        item.earliestAllowedBerlin = null;
        item.id = null;
        item.url = null;
        item.videoId = null;
        item.uploadedAt = null;
        item.lastAttemptAt = null;
        item.attempts = 0;
        item.readBack = false;
        item.verified = false;
        item.needsHuman = false;
        item.waitingFor = null;
        item.waitingForVideo = false;
        item.claimId = null;
        delete item.detail;
        delete item.nextAction;
      }
    }
  }
  ledger.records = (ledger.records || []).filter((row) => {
    const item = String(row.item || "");
    return !scheduledEpisodes.some((episode) => item.startsWith(`${episode}-`) || row.episode === episode);
  });
  // Real fallback/retry uploads (for example the League of Legends YouTube
  // Short and Long after the refused slots) are not scheduled episodes; drop
  // any ledger row inside the simulated 24h window so it cannot consume cap
  // early and the simulation starts from a clean rolling day.
  const simulationStartMs = Date.parse(nextLoopRunUtc(Date.parse(schedule.slots[0].at_utc))) - 24 * 60 * 60 * 1000;
  ledger.records = ledger.records.filter((row) => {
    const at = Date.parse(row.at || "");
    return Number.isFinite(at) && at < simulationStartMs;
  });

  // The persisted schedule has ten random slots over 24h; only ARK is fixed.
  assert.ok(schedule, "loop/cadence-schedule.json exists");
  const valid = validateSchedule(schedule);
  assert.equal(valid.ok, true, valid.problems.join("; "));
  assert.equal(schedule.runs_per_day, RUNS_PER_DAY);
  assert.equal(schedule.slots.length, 10);
  assert.equal(schedule.slots[0].at_utc, ARK_SLOT_UTC);
  assert.equal(schedule.slots[0].episode, ark);
  assert.equal(schedule.slots[0].fixed, true);
  assert.equal(schedule.slots.slice(1).every((slot) => slot.fixed === false), true);
  assert.equal(schedule.slots.slice(1).every((slot) => slot.at_utc !== ARK_SLOT_UTC), true);
  for (let i = 1; i < schedule.slots.length; i += 1) {
    const gap = Date.parse(schedule.slots[i].at_utc) - Date.parse(schedule.slots[i - 1].at_utc);
    assert.ok(gap >= MIN_GAP_MS, `gap ${i} is at least 45 minutes`);
    assert.ok(gap <= 243 * 60 * 1000, `gap ${i} is at most 4h03m`);
  }
  assert.ok(new Set(schedule.gaps_minutes.map((g) => Math.round(g))).size > 1, "gaps are random, not equal");
  assert.ok(new Set(schedule.slots.map((slot) => slot.at_utc.slice(11, 16))).size > 1, "no single fixed clock point");

  // Queue depth: 5 rendered episodes + 10 queued subjects = 15 available for 10 runs/day.
  assert.equal(trendQueue.queue.length, 10, "trend queue is ten subjects deep");
  assert.equal(new Set(scheduledEpisodes).size, 10);
  const subjectEpisodes = new Set(trendQueue.queue.map((entry) => entry.episode_slug));
  const scheduledSubjects = schedule.slots.filter((slot) => slot.subject);
  assert.equal(scheduledSubjects.length, 5);
  assert.equal(scheduledSubjects.every((slot) => subjectEpisodes.has(slot.episode)), true);
  assert.ok(trendQueue.queue.length >= 10, "at least ten subjects exist for ten runs/day");
  assert.ok(5 + trendQueue.queue.length >= 10, "rendered episodes plus queued subjects cover ten runs/day");

  // Every scheduled episode has durable queue rows at its random slot; DM stays paused.
  for (const slot of schedule.slots) {
    for (const platform of ["youtube", "rumble", "dailymotion", "tiktok", "odysee"]) {
      for (const kind of ["short", "long"]) {
        const item = queue.items[`${slot.episode}|${platform}|${kind}`];
        assert.ok(item, `${slot.episode} ${platform} ${kind} row exists`);
        assert.equal(item.releaseSlotUtc, slot.at_utc);
        if (platform === "dailymotion") {
          assert.ok(["DAILYMOTION_PAUSED", "DAILYMOTION_APPEAL_PAUSED"].includes(item.reason), `dailymotion stays paused (${item.reason})`);
          assert.equal(item.earliestAllowedUtc, null);
        } else {
          assert.equal(item.reason, "EPISODE_WINDOW");
          assert.equal(item.earliestAllowedUtc, slot.at_utc);
        }
      }
    }
  }

  // Poller: every 15 minutes; first poll after the ARK window is 04:30Z.
  assert.deepEqual(LOOP_CRON_MINUTES, [0, 15, 30, 45]);
  assert.equal(nextLoopRunUtc(Date.parse("2026-12-17T04:20:30.000Z")), "2026-12-17T04:30:00.000Z");
  assert.equal(nextLoopRunUtc(Date.parse("2026-12-17T04:15:00.000Z")), "2026-12-17T04:30:00.000Z");

  const t0415 = Date.parse("2026-12-17T04:15:00.000Z");
  const before = await planDuePlatformWork({ root: ROOT, queue, ledger, now: t0415, fetchImpl: blockedFetch, refusedEpisodes: [], save: false });
  assert.equal(before.dueCount, 0);
  assert.ok(before.futureCount > 0);
  assert.equal(before.nextSlotUtc, ARK_SLOT_UTC);
  assert.equal(before.nextSlotEpisode, ark);

  // First live poll after ARK opens: 04:30:00Z picks ARK on all four active platforms.
  const t0430 = Date.parse("2026-12-17T04:30:00.000Z");
  const atArk = await planDuePlatformWork({ root: ROOT, queue, ledger, now: t0430, fetchImpl: blockedFetch, refusedEpisodes: [], save: false });
  assert.equal(atArk.dueCount, 8, "ARK has 8 active uploads due: YouTube, Rumble, TikTok, Odysee x Short/Long");
  assert.deepEqual(atArk.assignments.map((row) => row.platform).sort(), ["odysee", "rumble", "tiktok", "youtube"]);
  for (const row of atArk.assignments) {
    assert.equal(row.episode, ark);
    assert.deepEqual(row.kinds.sort(), ["long", "short"]);
    assert.ok(row.trend.every((check) => check.checked_at && check.source && check.evidenceUrl));
  }
  assert.equal(atArk.assignments.some((row) => row.platform === "dailymotion"), false);

  // Full 24h simulation: ten random slots, each at the next 15-minute poll.
  const liveLedger = { records: [...(ledger.records || [])] };
  const uploads = [];
  for (const slot of schedule.slots) {
    const slotMs = Date.parse(slot.at_utc);
    const pollIso = nextLoopRunUtc(slotMs);
    const pollMs = Date.parse(pollIso);
    const plan = await planDuePlatformWork({ root: ROOT, queue, ledger: liveLedger, now: pollMs, fetchImpl: blockedFetch, refusedEpisodes: [], save: false });
    const expectedPlatforms = slot.index < 7 ? ["odysee", "rumble", "tiktok", "youtube"] : ["odysee", "rumble"];
    assert.equal(plan.assignments.length, expectedPlatforms.length, `slot ${slot.index} (${slot.episode}) assignments at ${pollIso}`);
    assert.deepEqual(plan.assignments.map((row) => row.platform).sort(), expectedPlatforms);
    for (const row of plan.assignments) {
      assert.equal(row.episode, slot.episode, `slot ${slot.index} ${row.platform} picks the due episode`);
      assert.deepEqual(row.kinds.sort(), ["long", "short"]);
      assert.ok(row.trend.every((check) => check.checked_at && check.source && check.evidenceUrl), `${row.platform} trend check ran before upload`);
    }
    if (slot.index >= 7) {
      assert.deepEqual(plan.cadenceSkipped.map((row) => row.platform).sort(), ["tiktok", "youtube"], `slot ${slot.index} YouTube/TikTok wait at 14 videos/24h`);
    }
    for (const row of plan.assignments) {
      for (const kind of row.kinds) {
        const at = pollIso;
        liveLedger.records.push({ episode: slot.episode, platform: row.platform, kind, item: `${slot.episode}-${kind}-1`, ok: true, dryRun: false, id: `${row.platform}-${kind}-${slot.episode}`, url: "https://example.com/x", at });
        const item = queue.items[`${slot.episode}|${row.platform}|${kind}`];
        if (item) {
          item.state = "uploaded";
          item.uploadedAt = at;
          item.earliestAllowedUtc = null;
          item.earliestAllowedBerlin = null;
          item.id = `${row.platform}-${kind}-${slot.episode}`;
          item.url = "https://example.com/x";
        }
        uploads.push({ slot: slot.index, episode: slot.episode, platform: row.platform, kind, at });
      }
    }
  }

  const count = (platform) => uploads.filter((row) => row.platform === platform).length;
  assert.equal(count("youtube"), 14, "YouTube: 7 episodes x Short+Long = 14 videos in 24h");
  assert.equal(count("tiktok"), 14, "TikTok: 7 episodes x Short+Long = 14 videos in 24h");
  assert.equal(count("rumble"), 20, "Rumble: 10 episodes x Short+Long = 20 videos in 24h");
  assert.equal(count("odysee"), 20, "Odysee: 10 episodes x Short+Long = 20 videos in 24h");
  assert.equal(count("dailymotion"), 0, "Dailymotion stays paused");
  assert.equal(uploads.length, 68, "68 links in the rolling 24h while Dailymotion is paused");
  assert.equal(new Set(uploads.map((row) => row.slot)).size, 10, "all ten runs published");

  const afterLastPoll = Date.parse("2026-12-18T03:20:00.000Z");
  for (const [platform, used, cap] of [["youtube", 14, 14], ["tiktok", 14, 14], ["rumble", 20, 20], ["odysee", 20, 20]]) {
    const status = platformCapacity({ platform, ledger: liveLedger, now: afterLastPoll });
    assert.equal(status.used, used, `${platform} used ${used} in the rolling 24h`);
    assert.equal(status.cap, cap, `${platform} cap is ${cap}`);
    assert.equal(status.allowed, false, `${platform} is at its cap after ten runs`);
    assert.equal(status.nextAllowedUtc, "2026-12-18T04:30:00.000Z", `${platform} next opens when the first upload leaves the window`);
  }
  const dm = platformCapacity({ platform: "dailymotion", ledger: liveLedger, now: afterLastPoll });
  assert.equal(dm.used, 0);
  assert.equal(dm.cap, 1);

  // Next opening: after the oldest uploads leave the window, YouTube/TikTok take one backlog episode.
  const nextOpen = Date.parse("2026-12-18T04:30:00.000Z");
  for (const platform of ["youtube", "tiktok", "rumble", "odysee"]) {
    assert.equal(platformCapacity({ platform, ledger: liveLedger, now: nextOpen }).allowed, true, `${platform} opens at ${new Date(nextOpen).toISOString()}`);
  }
  const reopened = await planDuePlatformWork({ root: ROOT, queue, ledger: liveLedger, now: nextOpen, fetchImpl: blockedFetch, refusedEpisodes: [], save: false });
  assert.deepEqual(reopened.assignments.map((row) => row.platform).sort(), ["tiktok", "youtube"], "backlog YouTube/TikTok rows open at the next 24h boundary");
  assert.ok(scheduledEpisodes.includes(reopened.assignments[0].episode), "reopened assignment is one of the scheduled episodes");

  // Next 24h block: all ten slots random, no fixed clock point, gaps still random.
  let seed = 123456789;
  const seeded = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const nextBlock = buildScheduleBlock({
    startUtc: "2026-12-18T04:20:20.541Z",
    episodes: Array.from({ length: 10 }, (_, i) => ({ episode: `clip-next-${i}`, game: `Next Game ${i}` })),
    random: seeded,
  });
  const nextValid = validateSchedule(nextBlock);
  assert.equal(nextValid.ok, true, nextValid.problems.join("; "));
  assert.equal(nextBlock.slots.every((slot) => slot.fixed === false), true, "next block has no fixed slot");
  assert.ok(new Set(nextBlock.gaps_minutes.map((g) => Math.round(g))).size > 1, "next block gaps are random");
});
