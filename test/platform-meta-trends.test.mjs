/**
 * Metadata generator vs. the model gate over every trend term file in the
 * checkout plus adversarial junk terms. Model copy is the fixed 2026-12-17
 * matrix (placeholders filled at render time); trend terms remain collected
 * for traceability and are sanitised.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import {
  PLATFORM_KEYS,
  buildPlatformMetadata,
  collectTrendTerms,
  validateAllPlatformMeta,
  validatePlatformMeta,
} from "../loop/platform-meta.mjs";
import { START_LINE } from "../stream/seo.mjs";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const NON_ASCII = /[^ -~]/;
const NON_ASCII_TEXT = /[^\t\n\r -~]/;
const CLAIMS = /\b(narration|narrated|narrator|voice[\s-]?overs?|voiceovers?|tts)\b/i;
const stripNegated = (s) => String(s || "").replace(/\b(zero|no)\s+narration\b/gi, " ");
const VIEW_COUNT = /\b\d[\d.,]*\s*[kKmM]?\s*views?\b/i;
const CHAPTERS = /(^|\n)\s*chapters?\s*:?\s*(\n|$)/i;
const TIMESTAMP = /^\s*\d{1,2}:\d{2}\b/m;

function assertGatePasses(all, label) {
  const check = validateAllPlatformMeta(all);
  assert.equal(check.ok, true, `${label}: ${check.failures.join("; ")}`);
  for (const platform of PLATFORM_KEYS) {
    for (const kind of ["short", "long"]) {
      const m = all.platforms[platform][kind];
      const one = validatePlatformMeta(m);
      assert.equal(one.ok, true, `${label} ${platform}:${kind}: ${one.failures.join("; ")}`);
      assert.ok(!NON_ASCII.test(m.title), `${label} ${platform}:${kind} ASCII title`);
      assert.ok(!NON_ASCII_TEXT.test(m.description), `${label} ${platform}:${kind} ASCII description`);
      for (const tag of [...m.tags, ...m.hashtags]) {
        assert.ok(!NON_ASCII.test(tag), `${label} ${platform}:${kind} ASCII tag ${JSON.stringify(tag)}`);
        assert.ok(!CLAIMS.test(tag), `${label} ${platform}:${kind} tag has no claim word: ${tag}`);
        assert.ok(!VIEW_COUNT.test(tag), `${label} ${platform}:${kind} tag has no view count: ${tag}`);
      }
      const copy = stripNegated(`${m.title}\n${m.description}\n${m.caption_hook || ""}`);
      assert.ok(!CLAIMS.test(copy), `${label} ${platform}:${kind} no claim words`);
      assert.ok(!VIEW_COUNT.test(copy), `${label} ${platform}:${kind} no view count`);
      const timelineAllowed = kind === "long" && ["youtube", "rumble", "odysee", "dailymotion"].includes(platform);
      assert.ok(!CHAPTERS.test(m.description), `${label} ${platform}:${kind} no CHAPTERS block`);
      if (timelineAllowed) {
        assert.ok((m.description.match(/^\s*\d{1,2}:\d{2}\b/gm) || []).length >= 3, `${label} ${platform}:${kind} has 3+ Timeline timestamps`);
      } else {
        assert.ok(!TIMESTAMP.test(m.description), `${label} ${platform}:${kind} has no timestamps`);
      }
      if (platform === "youtube") {
        assert.ok(m.description.length <= (kind === "short" ? 1200 : 4800), `${label} youtube:${kind} Q4 desc max`);
        assert.ok(m.description.trimEnd().endsWith(START_LINE));
      }
      if (platform === "dailymotion") assert.equal(m.paused, true);
    }
  }
}

function gamesFromFile(file) {
  const data = JSON.parse(readFileSync(file, "utf8"));
  const games = new Set();
  if (Array.isArray(data.queue)) for (const row of data.queue) if (row?.game) games.add(String(row.game));
  if (typeof data.game === "string" && data.game.trim()) games.add(data.game);
  if (Array.isArray(data.games)) for (const game of data.games) if (game) games.add(String(game));
  return { data, games: [...games] };
}

test("every trend term file in the checkout passes the metadata gate", () => {
  const dir = join(ROOT, "stream/trends");
  const files = readdirSync(dir).filter((name) => name.endsWith(".json")).sort();
  assert.ok(files.length > 0);
  let checked = 0;
  for (const name of files) {
    let parsed;
    try {
      parsed = gamesFromFile(join(dir, name));
    } catch {
      continue;
    }
    const list = parsed.games.length ? parsed.games : ["Path of Exile 2"];
    for (const game of list) {
      const all = buildPlatformMetadata({
        root: ROOT,
        day: "2026-12-17",
        game,
        clipCount: 76,
        shortClipCount: 22,
        longClipCount: 54,
        viewers: 79190,
        steam: { rank: 4, last_week_rank: 87 },
        checkedAt: "2026-12-17T12:10:34.652Z",
        creators: ["Pestily", "らいじん", "六希夫", "CohhCarnage"],
      });
      assertGatePasses(all, `${name} ${game}`);
      checked += 1;
    }
  }
  assert.ok(checked > 0);
});

test("adversarial trend terms are transliterated, dropped, and never reach the gate", () => {
  const root = mkdtempSync(join(tmpdir(), "trend-junk-"));
  const dir = join(root, "stream/trends");
  mkdirSync(dir, { recursive: true });
  const junk = ["らいじん", "630 views", "1.2M views", "CHAPTERS", "0:00 intro", "captioned", "voice-over", "music", "subtitles", "narration", "DotaPatch", "ClutchMoments"];
  writeFileSync(join(dir, "queue.json"), JSON.stringify({
    day: "2026-12-17",
    queue: [{
      game: "Path of Exile 2",
      why: ["hot right now #DotaPatch", "630 views", "らいじん captioned CHAPTERS", "voice-over music"],
      evidence: [{ source: "youtube", url: "https://www.youtube.com/results?search_query=Path+of+Exile+2+clips" }],
    }],
    refused_episodes: [{ slug: "clip-2026-12-15-path-of-exile-2", do_not_publish: true, reasons: ["GENERATED_AUDIO"] }],
  }));
  writeFileSync(join(dir, "terms-2026-12-17.json"), JSON.stringify({
    hashtags: junk, terms: junk, keywords: junk, tiktok: junk, youtube: junk, game: junk,
    game_hashtags: ["poeclips", "らいじん"], tiktok_hashtags: junk, youtube_hashtags: junk,
  }));
  writeFileSync(join(dir, "platform-terms.json"), JSON.stringify({
    terms: ["#Shorts", "#らいじん", "630 views", "captioned", "music", "gameplay"], game_hashtags: junk,
  }));
  writeFileSync(join(dir, "terms-2026-12-17-path-of-exile-2.json"), JSON.stringify({
    game: "Path of Exile 2", hashtags: junk, game_hashtags: ["poeclips", "630 views", "CHAPTERS"],
  }));

  const terms = collectTrendTerms(root, "2026-12-17", "Path of Exile 2");
  for (const bucket of [terms.general, terms.tiktok, terms.youtube, terms.game]) {
    for (const token of bucket) {
      assert.ok(!NON_ASCII.test(token), `non-ASCII token survived: ${token}`);
      assert.ok(!CLAIMS.test(token), `claim token survived: ${token}`);
      assert.ok(!VIEW_COUNT.test(token), `view-count token survived: ${token}`);
    }
  }
  assert.ok(terms.general.includes("raijin"), "らいじん is transliterated to raijin");
  assert.ok(!JSON.stringify(terms.general).includes("630"), "630 views term is dropped");
  assert.ok(!terms.general.some((t) => /chapters|captioned|voiceover|music|subtitles|narration/i.test(t)));

  for (const game of ["Path of Exile 2", "らいじん"]) {
    const all = buildPlatformMetadata({
      root,
      day: "2026-12-17",
      game,
      clipCount: 76,
      shortClipCount: 22,
      longClipCount: 54,
      viewers: 79190,
      steam: { rank: 4, last_week_rank: 87 },
      checkedAt: "2026-12-17T09:56:20.995Z",
      creators: ["らいじん", "Pestily", "オバマ"],
    });
    assertGatePasses(all, `adversarial ${game}`);
    assert.ok(all.trends.terms.general.includes("raijin"));
  }

  const kanaGame = buildPlatformMetadata({
    root,
    day: "2026-12-17",
    game: "らいじん",
    clipCount: 22,
    shortClipCount: 22,
    longClipCount: 54,
    viewers: 1234,
    checkedAt: "2026-12-17T09:56:20.995Z",
    creators: [],
  });
  assert.equal(kanaGame.game, "raijin");
  assert.match(kanaGame.platforms.youtube.short.title, /^raijin\b/i);
  assertGatePasses(kanaGame, "kana game name");

  const direct = buildPlatformMetadata({
    root: "/tmp/no-such-trend-root",
    day: "2026-12-17",
    game: "Path of Exile 2",
    clipCount: 76,
    shortClipCount: 22,
    longClipCount: 54,
    viewers: 1000,
    checkedAt: "2026-12-17T09:56:20.995Z",
    creators: ["らいじん"],
    terms: { general: junk, tiktok: junk, youtube: junk, game: junk, sources: [], checked_at: "2026-12-17" },
  });
  assertGatePasses(direct, "direct raw terms");
  assert.deepEqual(direct.platforms.youtube.short.hashtags, ["#Shorts", "#pathofexile2", "#Gaming"]);
});
