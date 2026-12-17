/**
 * Browser-free tests for the per-platform metadata engine under
 * VIDEO-STUDIO-LAW 2026-12-17: more relevant hashtags, below each platform
 * ceiling, and trend-specific tags from fresh evidence.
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
  gameHashtags,
  validateAllPlatformMeta,
  validatePlatformMeta,
} from "../loop/platform-meta.mjs";
import { START_LINE } from "../stream/seo.mjs";

const base = {
  root: "/tmp/no-such-trend-root",
  day: "2026-12-15",
  game: "Dota 2",
  clipCount: 31,
  viewers: 50742,
  steam: { rank: 2, last_week_rank: 2 },
  checkedAt: "2026-12-15T12:10:34.652Z",
  creators: ["icebergdoto", "Gorgc", "ramzes"],
  chapters: [{ start: 0, title: "Opening" }, { start: 12, title: "Fight" }, { start: 24, title: "Finale" }],
};

test("all five platforms and both kinds pass the metadata gate", () => {
  const all = buildPlatformMetadata(base);
  const check = validateAllPlatformMeta(all);
  assert.deepEqual(check.failures, []);
  assert.equal(check.ok, true);
  for (const platform of PLATFORM_KEYS) {
    for (const kind of ["short", "long"]) {
      const m = all.platforms[platform][kind];
      assert.ok(m, `${platform}:${kind} exists`);
      assert.equal(m.language, "en");
      assert.match(m.title, /^Dota 2\b/i, `${platform}:${kind} title leads with the keyword`);
      assert.match(m.description.split("\n")[0], /^Dota 2\b/i, `${platform}:${kind} first line has the keyword`);
      assert.match(m.description, /https?:\/\//, `${platform}:${kind} has evidence links`);
    }
  }
});

test("hashtag sets follow the 2026-12-17 quality bar: TikTok 3-5, YouTube Short 3-5, YouTube Long 5-8, Dailymotion 5-8, Rumble/Odysee 0", () => {
  const all = buildPlatformMetadata(base);
  for (const kind of ["short", "long"]) {
    assert.equal(all.platforms.tiktok[kind].hashtags.length, 5);
    assert.ok(all.platforms.youtube.short.hashtags.length >= 3 && all.platforms.youtube.short.hashtags.length <= 5, "yt short 3-5");
    assert.ok(all.platforms.youtube.long.hashtags.length >= 5 && all.platforms.youtube.long.hashtags.length <= 8, "yt long 5-8");
    assert.ok(all.platforms.youtube[kind].hashtags.some((h) => /^#dota2$/i.test(h)));
    assert.equal(all.platforms.rumble[kind].hashtags.length, 0);
    assert.equal(all.platforms.odysee[kind].hashtags.length, 0);
    assert.ok(all.platforms.dailymotion[kind].hashtags.length >= 5 && all.platforms.dailymotion[kind].hashtags.length <= 8, "dailymotion 5-8");
    assert.equal(new Set(all.platforms.tiktok[kind].hashtags.map((h) => h.toLowerCase())).size, 5, "no duplicate hashtags");
    for (const platform of PLATFORM_KEYS) {
      const m = all.platforms[platform][kind];
      for (const tag of m.hashtags) assert.match(tag, /^#[A-Za-z0-9]{2,25}$/, `${platform}:${kind} clean hashtag ${tag}`);
    }
  }
  assert.deepEqual(all.platforms.youtube.short.hashtags.slice(0, 3), ["#Shorts", "#dota2", "#dota2clips"]);
  assert.ok(all.platforms.youtube.short.title.endsWith("#Shorts"));
  assert.ok(all.platforms.youtube.short.description.includes("#Shorts #dota2 #dota2clips"));
  assert.ok(all.platforms.youtube.long.tags.length <= 20 && all.platforms.youtube.long.tags.length >= 5);
  assert.equal(all.platforms.rumble.short.tags.length, 10);
  assert.equal(all.platforms.odysee.long.tags.length, 5);
  assert.equal(all.platforms.dailymotion.short.tags.length, 8);
  assert.ok(all.platforms.youtube.long.description.includes(all.platforms.youtube.long.hashtags.join(" ")));
  assert.ok(all.platforms.dailymotion.short.description.includes(all.platforms.dailymotion.short.hashtags.join(" ")));
});

test("descriptions are not one copy pasted to all platforms, and the /start/ line stays at the end", () => {
  const all = buildPlatformMetadata(base);
  const titles = new Set();
  const descriptions = new Set();
  for (const platform of PLATFORM_KEYS) {
    for (const kind of ["short", "long"]) {
      const m = all.platforms[platform][kind];
      titles.add(m.title);
      descriptions.add(m.description);
      assert.match(m.description, /3-second hook/i, `${platform}:${kind} discloses the edit`);
      assert.match(m.description, /original sound design/i);
      assert.match(m.description, /burned beat-timed captions/i);
      if (platform === "tiktok") {
        assert.ok(m.description.endsWith(START_COMPACT));
        assert.equal(m.caption, m.description);
        assert.ok(m.description.includes(m.hashtags.join(" ")));
      } else {
        assert.ok(m.description.endsWith(START_LINE), `${platform}:${kind} ends with full /start/ line`);
      }
      if (platform === "youtube" || platform === "dailymotion") {
        assert.ok(m.description.includes(m.hashtags.join(" ")), `${platform}:${kind} hashtags in description`);
      }
      if (platform === "rumble" || platform === "odysee") {
        assert.ok(!m.description.includes("#"), `${platform}:${kind} uses tags, not hashtags`);
      }
    }
  }
  assert.ok(titles.size >= 5, "platform titles differ");
  assert.ok(descriptions.size >= 5, "platform descriptions differ");
  assert.notEqual(all.platforms.youtube.short.title, all.platforms.youtube.long.title);
});

test("tools limits: long game names still fit under 100 characters and Shorts keep #Shorts", () => {
  const all = buildPlatformMetadata({
    ...base,
    game: "ARK: Survival Ascended",
    clipCount: 12,
  });
  const check = validateAllPlatformMeta(all);
  assert.equal(check.ok, true, check.failures.join("; "));
  for (const platform of PLATFORM_KEYS) {
    for (const kind of ["short", "long"]) {
      const m = all.platforms[platform][kind];
      assert.ok(m.title.length <= (platform === "dailymotion" ? 255 : 100), `${platform}:${kind} title length ${m.title.length}`);
      assert.ok(m.description.length <= (platform === "dailymotion" ? 3000 : platform === "tiktok" ? 2200 : 5000));
    }
  }
  assert.ok(all.platforms.youtube.short.title.endsWith("#Shorts"));
});

test("trend terms refresh from the live queue, a scraped terms file and a radar snapshot", () => {
  const root = mkdtempSync(join(tmpdir(), "trend-meta-"));
  mkdirSync(join(root, "stream/trends"), { recursive: true });
  writeFileSync(join(root, "stream/trends/queue.json"), JSON.stringify({
    day: "2026-12-15",
    queue: [{
      game: "Dota 2",
      why: ["hot right now #DotaPatch", "new #ClutchMoments"],
      evidence: [{ source: "youtube", url: "https://www.youtube.com/results?search_query=Dota+2+clips" }],
    }],
    blocked_sources: [{ source: "tiktok", reason: "login wall" }],
  }));
  writeFileSync(join(root, "stream/trends/terms-2026-12-15.json"), JSON.stringify({
    hashtags: ["DotaPatch", "ClutchMoments"],
    tiktok: ["dota2clips", "DotaPatch"],
    youtube: ["DotaPatch", "ClutchMoments"],
  }));
  writeFileSync(join(root, "stream/trends/radar-2026-12-15.json"), JSON.stringify({
    day: "2026-12-15",
    topics: {
      gaming: [{ topic: "Dota 2", hashtags: ["Dota2Meta", "NewPatch"], keywords: ["dota patch"], evidence: { url: "https://virlo.ai/trending/gaming-tech" } }],
    },
    picks: [],
  }));
  const terms = collectTrendTerms(root, "2026-12-15", "Dota 2");
  assert.ok(terms.general.includes("DotaPatch"));
  assert.ok(terms.game.includes("dota2clips"));
  assert.ok(terms.trend.includes("Dota2Meta"));
  const all = buildPlatformMetadata({ ...base, root });
  assert.ok(all.trends.sources.some((s) => s.includes("queue.json")));
  assert.ok(all.trends.sources.some((s) => s.includes("terms-2026-12-15.json")));
  assert.ok(all.trends.sources.some((s) => s.includes("radar-2026-12-15.json")));
  assert.ok(all.platforms.youtube.long.hashtags.some((h) => /^#DotaPatch$/.test(h)), "fresh scraped tag is used");
  assert.ok(all.platforms.youtube.long.hashtags.some((h) => /^#Dota2Meta$/.test(h)), "radar tag is used");
  assert.ok(all.platforms.youtube.short.hashtags.some((h) => /^#Dota2Meta$/.test(h)));
  assert.ok(all.platforms.tiktok.short.hashtags.some((h) => /^#DotaPatch$/.test(h)));
  assert.ok(all.platforms.tiktok.short.hashtags.length === 5);
  const check = validateAllPlatformMeta(all);
  assert.equal(check.ok, true, check.failures.join("; "));
});

test("gameHashtags is compact and has no duplicate suffix variants", () => {
  assert.deepEqual(gameHashtags("Dota 2"), ["dota2", "dota2clips"]);
  assert.deepEqual(gameHashtags("PUBG: BATTLEGROUNDS"), ["pubg", "pubgclips"]);
});

test("non-gaming category gets category hashtags and no Twitch viewer claim", () => {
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
  assert.ok(m.hashtags.some((h) => /#entertainment|#movies|#popculture|#film/i.test(h)));
  assert.ok(!/viewers on Twitch/i.test(m.description));
});

test("the metadata gate refuses bad platform copy", () => {
  const all = buildPlatformMetadata(base);
  const bad = { ...all.platforms.tiktok.short, hashtags: ["#a", "#b", "#c", "#d", "#e", "#f"] };
  const r = validatePlatformMeta(bad);
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => /hashtags 6/.test(f)));
  const noLink = { ...all.platforms.youtube.long, description: "Dota 2 highlights\n\nno link\nmusic" };
  assert.equal(validatePlatformMeta(noLink).ok, false);
  const viewCount = { ...all.platforms.youtube.long, description: "Dota 2 highlights\n\nhttps://example.com\n\n1000 views\n\n" + START_LINE };
  assert.equal(validatePlatformMeta(viewCount).ok, false);
  assert.equal(validatePlatformMeta({ ...all.platforms.rumble.short, title: "Dota 2 " + "x".repeat(120) }).ok, false);
  const overHashtags = { ...all.platforms.youtube.short, hashtags: Array.from({ length: 13 }, (_, i) => `#tag${i}`) };
  assert.equal(validatePlatformMeta(overHashtags).ok, false);
});
