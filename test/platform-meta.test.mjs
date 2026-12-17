/**
 * Per-platform metadata matrix from the 2026-12-17 model answer:
 * exact templates with placeholders {GAME}, {GAME_TAG}, {CLIP_COUNT}, {HOOK},
 * {CREATOR}, {ENTRY_PAGE_LINE}; exact title/hashtag/tag counts and lengths.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  PLATFORM_KEYS,
  START_COMPACT,
  buildPlatformMetadata,
  collectTrendTerms,
  fillModelCopy,
  gameHashtags,
  validateAllPlatformMeta,
  validateModelCopy,
  validatePlatformMeta,
} from "../loop/platform-meta.mjs";
import { START_LINE } from "../stream/seo.mjs";
import { LONG_CHAPTERS } from "../stream/lib/law.mjs";

const base = {
  root: "/tmp/no-such-trend-root",
  day: "2026-12-17",
  game: "Dota 2",
  clipCount: 76,
  shortClipCount: 22,
  longClipCount: 54,
  viewers: 50742,
  steam: { rank: 2, last_week_rank: 2 },
  checkedAt: "2026-12-17T12:10:34.652Z",
  creators: ["icebergdoto", "Gorgc", "ramzes"],
};

test("all five platforms and both kinds pass the metadata gate with exact model copy", () => {
  const all = buildPlatformMetadata(base);
  const check = validateAllPlatformMeta(all);
  assert.deepEqual(check.failures, []);
  assert.equal(check.ok, true);
  assert.equal(all.model, "AI-STUDIO-VIDEO-QUALITY-ANSWER-2026-12-17");
  assert.deepEqual(all.placeholders, {
    game: "Dota 2",
    game_tag: "dota2",
    short_clip_count: 22,
    long_clip_count: 54,
    hook: "Zero Margin Left",
    creator: "icebergdoto",
    entry_page_line: START_LINE,
  });
  for (const platform of PLATFORM_KEYS) {
    for (const kind of ["short", "long"]) {
      const m = all.platforms[platform][kind];
      assert.ok(m, `${platform}:${kind} exists`);
      assert.equal(m.language, "en");
      const copyFields = [m.title, m.description, m.caption_hook, ...m.hashtags, ...m.tags].filter((v) => typeof v === "string").join("\n");
      assert.ok(!/\{[A-Z_]+\}/.test(copyFields), `${platform}:${kind} has no unfilled placeholder`);
      if (kind === "short" || platform === "youtube" || platform === "tiktok") {
        assert.ok(["A", "best_score"].includes(m.thumbnail_variant), "3-variant plan resolves best_score to A until a winner is chosen");
      }
      assert.equal(typeof m.title, "string");
      assert.ok(m.title.startsWith("Dota 2") || platform === "tiktok");
    }
  }
  assert.equal(all.platforms.youtube.short.title, "Dota 2: Zero Margin Left #Shorts");
  assert.equal(all.platforms.youtube.long.title, "Dota 2 Raw Cuts: Zero Margin Left (54 Clips) 2026");
  assert.equal(all.platforms.rumble.short.title, "Dota 2 Short Cuts: Zero Margin Left (22 Clips)");
  assert.equal(all.platforms.rumble.long.title, "Dota 2 Full Sequence: Zero Margin Left (54 Cuts)");
  assert.equal(all.platforms.odysee.short.title, "Dota 2 Fast Cut Reel: Zero Margin Left Through 22 Unique Clips");
  assert.equal(all.platforms.odysee.long.title, "Dota 2 Extended Run: Zero Margin Left Over 54 Raw Gameplay Cuts");
  assert.equal(all.platforms.dailymotion.short.title, "Dota 2 Rapid Reel: Zero Margin Left in 22 Moments");
  assert.equal(all.platforms.dailymotion.long.title, "Dota 2 Long Edit: Zero Margin Left | 54 Cuts");
  assert.equal(all.platforms.tiktok.short.caption_hook, "22 distinct Dota 2 moments, zero repeats, 120 BPM pace. Watch how fast the pressure climbs.");
  assert.equal(all.platforms.tiktok.long.caption_hook, "54 distinct Dota 2 moments, zero repeats, 120 BPM pace. Watch how fast the pressure climbs.");
  assert.equal(all.platforms.youtube.short.description.includes("22 distinct Dota 2 raw gameplay cuts"), true);
  assert.equal(all.platforms.youtube.long.description.includes("54 non-repeating Dota 2 raw cuts"), true);
  assert.equal(all.platforms.youtube.short.description.length <= 1200, true);
  assert.equal(all.platforms.youtube.long.description.length <= 4800, true);
  assert.ok(all.platforms.youtube.long.description.includes("CC BY-SA 4.0"));
  assert.equal((all.platforms.youtube.long.description.match(/^\s*\d{1,2}:\d{2}\b/gm) || []).length, 5);
  assert.ok(all.platforms.youtube.short.description.endsWith(START_LINE));
  assert.ok(all.platforms.youtube.long.description.endsWith(START_LINE));
  assert.equal(all.platforms.dailymotion.short.paused, true);
  assert.equal(all.platforms.dailymotion.long.paused, true);
});

test("hashtag and tag counts follow the exact Q4 unified limit table", () => {
  const all = buildPlatformMetadata(base);
  for (const kind of ["short", "long"]) {
    const ytKey = kind === "short" ? "youtube_shorts" : "youtube_long";
    assert.equal(all.platforms.youtube[kind].hashtags.length, kind === "short" ? 3 : 2, "YT hashtags within Q4 range");
    assert.ok(all.platforms.youtube[kind].tags.length >= (kind === "short" ? 5 : 10));
    if (kind === "long") {
      assert.ok(all.platforms.youtube.long.tags.length <= 16);
      const chars = all.platforms.youtube.long.tags.join(",").length;
      assert.ok(chars >= 350 && chars <= 450, `YT Long tag chars ${chars}`);
    }
    assert.equal(all.platforms.tiktok[kind].hashtags.length, 4, "TikTok 4 hashtags");
    assert.deepEqual(all.platforms.rumble[kind].hashtags, []);
    assert.deepEqual(all.platforms.odysee[kind].hashtags, []);
    assert.equal(all.platforms.dailymotion[kind].hashtags.length, 6, "Dailymotion 6 hashtags");
    assert.equal(all.platforms.dailymotion[kind].tags.length, 6);
    assert.ok(all.platforms.rumble[kind].tags.length >= 4 && all.platforms.rumble[kind].tags.length <= 5);
    assert.equal(all.platforms.odysee[kind].tags.length, 5);
    assert.equal(all.platforms.rumble[kind].category, "Gaming");
    assert.equal(all.platforms.rumble[kind].licensing, "non_exclusive");
    assert.equal(all.platforms.dailymotion[kind].channel, "videogames");
    assert.ok(all.platforms.youtube[kind].hashtags.some((h) => /^#dota2$/i.test(h)));
    assert.ok(all.platforms.tiktok[kind].hashtags.some((h) => /^#dota2$/i.test(h)));
  }
  assert.equal(all.platforms.tiktok.short.hashtags.length, 4);
  assert.deepEqual(all.platforms.youtube.long.hashtags, ["#dota2", "#Gaming"]);
  assert.ok(all.platforms.dailymotion.short.hashtags.includes("#ShortForm"));
  assert.ok(all.platforms.dailymotion.long.hashtags.includes("#Widescreen"));
  assert.ok(all.platforms.rumble.short.description.includes("Dota 2"));
  assert.ok(all.platforms.rumble.long.description.includes("08:39 - Final Payoff Sequence"));
  assert.ok(all.platforms.odysee.long.description.includes("00:03 - Opening Drop Pressure"));
  assert.ok(all.platforms.dailymotion.long.description.includes("Timeline:"));
});

test("descriptions differ per platform and follow their order/entry rules", () => {
  const all = buildPlatformMetadata(base);
  for (const kind of ["short", "long"]) {
    const titles = new Set();
    const descriptions = new Set();
    for (const platform of PLATFORM_KEYS) {
      const m = all.platforms[platform][kind];
      titles.add(m.title);
      descriptions.add(m.description);
      if (platform === "tiktok") {
        assert.equal(m.caption, m.description);
        assert.equal(m.description, `${m.caption_hook} ${m.hashtags.join(" ")}`);
        assert.ok(m.description.includes(m.hashtags.join(" ")));
      }
      if (platform === "youtube") {
        assert.ok(!/narration|voice-over|tts/i.test(m.description.replace(/zero narration/gi, "")));
        assert.ok(m.description.includes(m.hashtags.join(" ")));
      }
      if (["rumble", "odysee"].includes(platform)) {
        assert.ok(!m.description.includes("#"), `${platform}:${kind} uses tags, not hashtags`);
      }
      if (platform === "dailymotion") {
        assert.ok(m.description.includes(m.hashtags.join(" ")));
      }
    }
    assert.ok(titles.size >= 5, "platform titles differ");
    assert.ok(descriptions.size >= 5, "platform descriptions differ");
  }
  assert.equal(all.platforms.youtube.short.description.includes("22 distinct"), true);
  assert.equal(all.platforms.youtube.long.description.includes("54 non-repeating"), true);
  assert.equal(all.platforms.tiktok.short.description.includes("22 distinct"), true);
  assert.equal(all.platforms.tiktok.long.description.includes("54 distinct"), true);
  assert.equal(all.platforms.rumble.short.description.includes("22 distinct"), true);
  assert.equal(all.platforms.rumble.long.description.includes("54 non-repeating"), true);
  assert.equal(all.platforms.dailymotion.short.description.includes("22 distinct"), true);
  assert.equal(all.platforms.dailymotion.long.description.includes("54 non-overlapping"), true);
});

test("long game names keep YouTube Short under 48 chars and use the short hook", () => {
  const all = buildPlatformMetadata({
    ...base,
    game: "ARK: Survival Ascended",
    clipCount: 46,
    shortClipCount: 22,
    longClipCount: 54,
  });
  const check = validateAllPlatformMeta(all);
  assert.equal(check.ok, true, check.failures.join("; "));
  assert.ok(all.platforms.youtube.short.title.length >= 28 && all.platforms.youtube.short.title.length <= 50);
  assert.ok(all.platforms.youtube.short.title.endsWith("#Shorts"));
  assert.ok(all.platforms.youtube.short.title.includes("Zero Margin"));
  assert.ok(all.platforms.youtube.long.title.length >= 48 && all.platforms.youtube.long.title.length <= 58);
});

test("the metadata gate refuses bad platform copy", () => {
  const all = buildPlatformMetadata(base);
  const bad = { ...all.platforms.tiktok.short, hashtags: ["#a", "#b", "#c", "#d", "#e", "#f"] };
  const r = validateModelCopy(bad);
  assert.ok(r.some((f) => /tiktok hashtags 6, need 4-5/.test(f)));
  const noLink = { ...all.platforms.youtube.long, description: "Dota 2 highlights\n\nno link\nmusic" };
  assert.equal(validatePlatformMeta(noLink).ok, false);
  const overLong = { ...all.platforms.youtube.long, description: `${all.platforms.youtube.long.description} ${"x".repeat(500)}` };
  assert.equal(validatePlatformMeta(overLong).ok, false);
  const badRumbleTitle = { ...all.platforms.rumble.short, title: "Dota 2 " + "x".repeat(120) };
  assert.equal(validateModelCopy(badRumbleTitle).length > 0, true);
  const shuffled = { ...all.platforms.tiktok.short, hashtags: ["#dota2", "#Gaming", "#RawGameplay", "#Clutch"], caption_hook: "too short" };
  assert.ok(validateModelCopy(shuffled).some((f) => /caption hook/.test(f)));
  const missingPlaceholder = fillModelCopy({ platform: "rumble", kind: "short", game: "Dota 2", gameTag: "dota2", clipCount: 22, hookTitle: "Zero Margin Left", creator: "icebergdoto" });
  assert.ok(validateModelCopy({ platform: "rumble", kind: "short", ...missingPlaceholder }).length === 0);
});

test("non-gaming category uses plain placeholders and no Twitch claim", () => {
  const all = buildPlatformMetadata({
    ...base,
    game: "Avengers Doomsday",
    category: "entertainment",
    viewers: 0,
    steam: null,
    creators: ["filmfan"],
  });
  const check = validateAllPlatformMeta(all);
  assert.equal(check.ok, true, check.failures.join("; "));
  const m = all.platforms.youtube.short;
  assert.equal(m.category, "entertainment");
  assert.ok(m.hashtags.some((h) => /^#AvengersDoomsday$/i.test(h)));
  assert.ok(!/viewers on Twitch/i.test(m.description));
});

test("trend term collection stays clean and traceable even though the fixed model templates do not interpolate terms", () => {
  const root = mkdtempSync(join(tmpdir(), "trend-meta-"));
  mkdirSync(join(root, "stream/trends"), { recursive: true });
  writeFileSync(join(root, "stream/trends/queue.json"), JSON.stringify({
    day: "2026-12-17",
    queue: [{ game: "Dota 2", why: ["hot right now #DotaPatch"], evidence: [{ source: "youtube", url: "https://www.youtube.com/results?search_query=Dota+2+clips" }] }],
    blocked_sources: [{ source: "tiktok", reason: "login wall" }],
  }));
  const terms = collectTrendTerms(root, "2026-12-17", "Dota 2");
  assert.ok(terms.general.includes("DotaPatch"));
  assert.ok(terms.game.includes("dota2clips"));
  const all = buildPlatformMetadata({ ...base, root, day: "2026-12-17" });
  assert.ok(all.trends.sources.some((s) => s.includes("queue.json")));
  assert.equal(validateAllPlatformMeta(all).ok, true);
});

test("gameHashtags is compact and has no duplicate suffix variants", () => {
  assert.deepEqual(gameHashtags("Dota 2"), ["dota2", "dota2clips"]);
  assert.deepEqual(gameHashtags("PUBG: BATTLEGROUNDS"), ["pubg", "pubgclips"]);
});

test("long timeline uses the exact five model chapters", () => {
  assert.deepEqual(LONG_CHAPTERS.map((c) => c.start), [0, 3, 111, 327, 519]);
  const all = buildPlatformMetadata(base);
  for (const p of ["rumble", "odysee", "dailymotion"]) {
    for (const c of LONG_CHAPTERS) {
      const stamp = `${String(Math.floor(c.start / 60)).padStart(2, "0")}:${String(c.start % 60).padStart(2, "0")}`;
      assert.ok(all.platforms[p].long.description.includes(`${stamp} - ${c.title}`), `${p} has ${stamp} ${c.title}`);
    }
  }
});
