/**
 * Metadata generator vs. the gate, over every trend term file we have.
 *
 * The fixture holds the exact junk that broke the dry run: a kana trend term
 * (らいじん), a view count ("630 views"), CHAPTERS, "captioned", "voice-over",
 * "music", "subtitles" and "narration". The generator must emit plain ASCII
 * that passes validateAllPlatformMeta and the real checkEpisode gate.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import {
  PLATFORM_KEYS,
  buildPlatformMetadata,
  collectTrendTerms,
  validateAllPlatformMeta,
  validatePlatformMeta,
} from "../loop/platform-meta.mjs";
import { checkEpisode } from "../loop/rules.mjs";

const ROOT = resolve(new URL("..", import.meta.url).pathname);

function fakeMp4({ seconds = 500, width = 1080, height = 1920 } = {}) {
  const mvhd = Buffer.alloc(32);
  mvhd.write("mvhd", 0, "ascii");
  mvhd.writeUInt8(0, 4);
  mvhd.writeUInt32BE(1000, 16);
  mvhd.writeUInt32BE(Math.round(seconds * 1000), 20);
  const moov = Buffer.concat([Buffer.from([0, 0, 0, mvhd.length + 8]), Buffer.from("moov"), mvhd]);
  const tkhd = Buffer.alloc(88);
  tkhd.write("tkhd", 0, "ascii");
  tkhd.writeUInt8(0, 4);
  tkhd.writeUInt32BE(width * 65536, 80);
  tkhd.writeUInt32BE(height * 65536, 84);
  const trak = Buffer.concat([Buffer.from([0, 0, 0, tkhd.length + 8]), Buffer.from("trak"), tkhd]);
  const ftyp = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(16)]);
  return Buffer.concat([ftyp, moov, trak, Buffer.alloc(64, 1)]);
}

const NON_ASCII = /[^ -~]/;
const NON_ASCII_TEXT = /[^\t\n\r -~]/;
const CLAIMS = /\b(narration|narrated|narrator|voice[\s-]?overs?|voiceovers?|tts|chapters?)\b/i;
const VIEW_COUNT = /\b\d[\d.,]*\s*[kKmM]?\s*views?\b/i;
const CHAPTERS = /(^|\n)\s*chapters?\s*:?\s*(\n|$)/i;
const TIMESTAMP = /^\s*\d{1,2}:\d{2}\b/m;

async function assertGatePasses(all, label) {
  const check = validateAllPlatformMeta(all);
  assert.equal(check.ok, true, `${label}: ${check.failures.join("; ")}`);
  for (const platform of PLATFORM_KEYS) {
    for (const kind of ["short", "long"]) {
      const m = all.platforms[platform][kind];
      assert.equal(validatePlatformMeta(m).ok, true, `${label} ${platform}:${kind} platform gate`);
      assert.ok(!NON_ASCII.test(m.title), `${label} ${platform}:${kind} ASCII title`);
      assert.ok(!NON_ASCII_TEXT.test(m.description), `${label} ${platform}:${kind} ASCII description`);
      for (const tag of [...m.tags, ...m.hashtags]) {
        assert.ok(!NON_ASCII.test(tag), `${label} ${platform}:${kind} ASCII tag ${JSON.stringify(tag)}`);
        assert.ok(!CLAIMS.test(tag), `${label} ${platform}:${kind} tag has no claim word: ${tag}`);
        assert.ok(!VIEW_COUNT.test(tag), `${label} ${platform}:${kind} tag has no view count: ${tag}`);
      }
      assert.ok(!CLAIMS.test(`${m.title}\n${m.description}`), `${label} ${platform}:${kind} no claim words`);
      assert.ok(!VIEW_COUNT.test(`${m.title}\n${m.description}`), `${label} ${platform}:${kind} no view count`);
      const timelineAllowed = kind === "long" && ["rumble", "odysee", "dailymotion"].includes(platform);
      assert.ok(!CHAPTERS.test(m.description), `${label} ${platform}:${kind} no CHAPTERS block`);
      if (timelineAllowed) {
        assert.ok((m.description.match(/^\s*\d{1,2}:\d{2}\b/gm) || []).length >= 3, `${label} ${platform}:${kind} has 3+ Timeline timestamps`);
      } else {
        assert.ok(!TIMESTAMP.test(m.description), `${label} ${platform}:${kind} has no timestamps`);
      }

      // The real publisher gate, on this row's title and description.
      const dir = mkdtempSync(join(tmpdir(), "meta-gate-"));
      const short = join(dir, "short.mp4");
      const long = join(dir, "long.mp4");
      writeFileSync(short, fakeMp4({ seconds: 30, width: 1080, height: 1920 }));
      writeFileSync(long, fakeMp4({ seconds: 500, width: 1920, height: 1080 }));
      const meta = { title: m.title, description: m.description, tags: m.tags };
      const gate = await checkEpisode({
        dir,
        files: [short, long],
        videos: [
          { kind: "short", path: short, seconds: 30, title: m.title, meta },
          { kind: "long", path: long, seconds: 500, title: m.title, meta },
        ],
        verify: {
          law_version: 2,
          law_tag: "VIDEO-STUDIO-LAW-2026-12-17",
          edit: {
            law: "VIDEO-STUDIO-LAW-2026-12-17",
            unique_moments: true,
            hook_seconds: 3,
            hook_cuts: 3,
            speeds_distinct: 5,
            motions_distinct: 6,
            grade: "eq=contrast=1.08",
            captions_burned: 40,
            captions_all_on_beat: true,
            sound_design: ["original_synth_score", "original_sfx"],
          },
          short: { audio: { source: "clip + original score", generated: ["original_synth_score", "original_sfx"] }, text: { burned_in: ["beat-timed captions"], captionFiles: [], captions: { count: 19, hook_cues: 3, all_on_beat: true, bpm: 120 } } },
          long: { audio: { source: "clip + original score", generated: ["original_synth_score", "original_sfx"] }, text: { burned_in: ["beat-timed captions"], captionFiles: [], captions: { count: 33, hook_cues: 3, all_on_beat: true, bpm: 120 } } },
        },
      });
      assert.equal(gate.ok, true, `${label} ${platform}:${kind} checkEpisode: ${JSON.stringify(gate.problems)}`);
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

test("every trend term file in the checkout passes the metadata gate", async () => {
  const dir = join(ROOT, "stream/trends");
  if (!existsSync(dir)) {
    // The checkout used by this local test has no trend folder; the fixture
    // test below covers every file shape. CI's checkout has queue.json.
    assert.equal(existsSync(dir), false);
    return;
  }
  const files = readdirSync(dir).filter((name) => name.endsWith(".json")).sort();
  assert.ok(files.length > 0, "stream/trends holds JSON files");
  for (const name of files) {
    const { games } = gamesFromFile(join(dir, name));
    const list = games.length ? games : ["Path of Exile 2"];
    for (const game of list) {
      const all = buildPlatformMetadata({
        root: ROOT,
        day: "2026-12-15",
        game,
        clipCount: 31,
        viewers: 79190,
        steam: { rank: 4, last_week_rank: 87 },
        checkedAt: "2026-12-15T12:10:34.652Z",
        creators: ["Pestily", "らいじん", "六希夫", "CohhCarnage"],
      });
      await assertGatePasses(all, `${name} ${game}`);
    }
  }
});

test("adversarial trend terms are transliterated, dropped, and never reach the gate", async () => {
  const root = mkdtempSync(join(tmpdir(), "trend-junk-"));
  const dir = join(root, "stream/trends");
  mkdirSync(dir, { recursive: true });
  const junk = ["らいじん", "630 views", "1.2M views", "CHAPTERS", "0:00 intro", "captioned", "voice-over", "music", "subtitles", "narration", "DotaPatch", "ClutchMoments"];
  writeFileSync(join(dir, "queue.json"), JSON.stringify({
    day: "2026-12-15",
    queue: [{
      game: "Path of Exile 2",
      why: ["hot right now #DotaPatch", "630 views", "らいじん captioned CHAPTERS", "voice-over music"],
      evidence: [{ source: "youtube", url: "https://www.youtube.com/results?search_query=Path+of+Exile+2+clips" }],
    }],
    refused_episodes: [{ slug: "clip-2026-12-15-path-of-exile-2", do_not_publish: true, reasons: ["GENERATED_AUDIO"] }],
  }));
  writeFileSync(join(dir, "terms-2026-12-15.json"), JSON.stringify({
    hashtags: junk,
    terms: junk,
    keywords: junk,
    tiktok: junk,
    youtube: junk,
    game: junk,
    game_hashtags: ["poeclips", "らいじん"],
    tiktok_hashtags: junk,
    youtube_hashtags: junk,
  }));
  writeFileSync(join(dir, "platform-terms.json"), JSON.stringify({
    terms: ["#Shorts", "#らいじん", "630 views", "captioned", "music", "gameplay"],
    game_hashtags: junk,
  }));
  writeFileSync(join(dir, "terms-2026-12-15-path-of-exile-2.json"), JSON.stringify({
    game: "Path of Exile 2",
    hashtags: junk,
    game_hashtags: ["poeclips", "630 views", "CHAPTERS"],
  }));

  const terms = collectTrendTerms(root, "2026-12-15", "Path of Exile 2");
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

  const files = readdirSync(dir).filter((name) => name.endsWith(".json")).sort();
  for (const name of files) {
    const { games } = gamesFromFile(join(dir, name));
    const list = games.length ? games : ["Path of Exile 2"];
    for (const game of list) {
      const all = buildPlatformMetadata({
        root,
        day: "2026-12-15",
        game,
        clipCount: 32,
        viewers: 79190,
        steam: { rank: 4, last_week_rank: 87 },
        checkedAt: "2026-12-15T09:56:20.995Z",
        creators: ["らいじん", "Pestily", "オバマ"],
      });
      await assertGatePasses(all, `${name} ${game}`);
      assert.ok(all.trends.terms.general.includes("raijin"));
    }
  }

  // A non-ASCII game name is transliterated for the title and hashtags.
  const kanaGame = buildPlatformMetadata({
    root,
    day: "2026-12-15",
    game: "らいじん",
    clipCount: 10,
    viewers: 1234,
    checkedAt: "2026-12-15T09:56:20.995Z",
    creators: [],
  });
  assert.equal(kanaGame.game, "raijin");
  for (const platform of PLATFORM_KEYS) {
    for (const kind of ["short", "long"]) {
      assert.match(kanaGame.platforms[platform][kind].title, /^raijin\b/i);
    }
  }
  await assertGatePasses(kanaGame, "kana game name");

  // Even if an un-sanitized terms object is handed in directly, the hashtag
  // builder drops junk and keeps the output clean.
  const direct = buildPlatformMetadata({
    root: "/tmp/no-such-trend-root",
    day: "2026-12-15",
    game: "Path of Exile 2",
    clipCount: 5,
    viewers: 1000,
    checkedAt: "2026-12-15T09:56:20.995Z",
    creators: ["らいじん"],
    terms: {
      general: junk,
      tiktok: junk,
      youtube: junk,
      game: junk,
      sources: [],
      checked_at: "2026-12-15",
    },
  });
  await assertGatePasses(direct, "direct raw terms");
  assert.ok(direct.platforms.tiktok.short.hashtags.some((tag) => /^#raijin$/i.test(tag)));
});
