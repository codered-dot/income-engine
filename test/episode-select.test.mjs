/**
 * Episode selection runs the gate before choosing.
 *
 * Reproduces the bad dry run: a retry row points at clip-2026-12-15-path-of-exile-2
 * (generated audio + dirty old metadata), the clean replacement is -r2, and a
 * newer bad folder must also be refused. The old episode must be recorded in
 * loop/refused-episodes.json and the clean r2 chosen; its metadata rows pass the
 * gate and are never EPISODE_REFUSED.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { evaluateEpisode, loadRefusedEpisodes, selectEpisode } from "../loop/episode-select.mjs";
import { buildPlatformMetadata, validatePlatformMeta, PLATFORM_KEYS } from "../loop/platform-meta.mjs";
import { sha256 } from "../loop/episode.mjs";

const OLD = "clip-2026-12-15-path-of-exile-2";
const CLEAN = "clip-2026-12-15-path-of-exile-2-r2";
const DOTA = "clip-2026-12-15-dota-2";
const BAD_NEWER = "clip-2026-12-16-path-of-exile-bad";
const PLATFORMS = ["youtube", "rumble", "dailymotion", "tiktok", "odysee"];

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

const CLEAN_SEO = {
  slug: CLEAN,
  game: "Path of Exile 2",
  query: "Path of Exile 2",
  title: "Path of Exile 2 - the 32 clips everyone watched today",
  description: "Path of Exile 2 is the game of the day: 79,190 viewers on Twitch now, and Steam rank 4 this week (87 last week), read 2026-12-15 at https://www.twitch.tv/directory and https://store.steampowered.com/charts/mostplayed.\n\nClips: 32 Twitch highlights posted in the last 24 hours, used as credited highlights; every creator keeps the rights to their clip. Streamers: Pestily, AgroMorph, CohhCarnage. Clip pages and full attribution: credits.txt. Raw gameplay only, and the sound is each clip's own game audio.",
  tags: ["path of exile 2", "gaming", "twitch", "gameplay", "highlights", "codered"],
  streamers: ["Pestily", "AgroMorph", "CohhCarnage"],
  trend: { checked_at: "2026-12-15T09:56:20.995Z" },
};

const OLD_SEO = {
  slug: OLD,
  game: "Path of Exile 2",
  query: "Path of Exile 2",
  title: "Path of Exile 2: 30 clips everyone watched today | らいじん",
  description: "Path of Exile 2 is the game of the day.\n\nCHAPTERS\n0:00 らいじん — 630 views\n\nEdited by CodeRed Engine: trimmed, captioned, colour-graded, 1.02x, new voice-over.",
  tags: ["poe", "らいじん"],
  streamers: ["らいじん"],
  trend: { checked_at: "2026-12-15T00:20:00.000Z" },
};

const CLEAN_VERIFY = {
  audio: { source: "clip", generated: [] },
  text: { burned_in: [], captionFiles: [], subtitleStreams: 0 },
  short: { seconds: 39.6 },
  long: { seconds: 563.2 },
};

const OLD_VERIFY = {
  short: { seconds: 39.6, speechSeconds: 27.91 },
  long: { seconds: 563.334, speechSeconds: 363.49 },
};

function writeEpisode(root, slug, { seo, verify, shortSeconds = 39.6, longSeconds = 563.2 } = {}) {
  const dir = join(root, "stream/episodes", slug);
  mkdirSync(dir, { recursive: true });
  const shortPath = join(dir, `${slug}-short.mp4`);
  const longPath = join(dir, `${slug}-long.mp4`);
  const shortBuf = Buffer.concat([fakeMp4({ seconds: shortSeconds, width: 1080, height: 1920 }), Buffer.from(slug)]);
  const longBuf = Buffer.concat([fakeMp4({ seconds: longSeconds, width: 1920, height: 1080 }), Buffer.from(slug)]);
  writeFileSync(shortPath, shortBuf);
  writeFileSync(longPath, longBuf);
  writeFileSync(join(dir, "seo.json"), JSON.stringify({ ...seo, slug }, null, 2));
  writeFileSync(join(dir, "verify.json"), JSON.stringify(verify, null, 2));
  return { dir, shortHash: sha256(shortBuf), longHash: sha256(longBuf) };
}

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "select-"));
  mkdirSync(join(root, "loop"), { recursive: true });
  mkdirSync(join(root, "stream/trends"), { recursive: true });
  const old = writeEpisode(root, OLD, { seo: OLD_SEO, verify: OLD_VERIFY });
  const clean = writeEpisode(root, CLEAN, { seo: CLEAN_SEO, verify: CLEAN_VERIFY });
  const dota = writeEpisode(root, DOTA, {
    seo: { ...CLEAN_SEO, slug: DOTA, game: "Dota 2", query: "Dota 2", title: "Dota 2 - the 31 clips everyone watched today" },
    verify: CLEAN_VERIFY,
  });
  const badNewer = writeEpisode(root, BAD_NEWER, { seo: { ...OLD_SEO, slug: BAD_NEWER }, verify: OLD_VERIFY });

  const ledger = {
    records: PLATFORMS.flatMap((platform) => [
      { platform, kind: "short", sha256: dota.shortHash, ok: true, id: `${platform}-short`, url: `https://example.com/${platform}/short`, at: "2026-12-15T12:00:00Z" },
      { platform, kind: "long", sha256: dota.longHash, ok: true, id: `${platform}-long`, url: `https://example.com/${platform}/long`, at: "2026-12-15T12:00:00Z" },
    ]),
  };
  const reports = [
    {
      at: "2026-12-15T14:52:25.451Z",
      episode: OLD,
      rows: PLATFORMS.flatMap((platform) => ["short", "long"].map((kind) => ({
        platform,
        kind,
        ok: false,
        reason: "EPISODE_REFUSED",
        detail: "GENERATED_AUDIO | TITLE_NON_ASCII | VIEW_COUNT_IN_DESCRIPTION | CHAPTERS_BLOCK | CLAIMS_CAPTIONS_OR_VOICE",
      }))),
    },
  ];
  return { root, old, clean, dota, badNewer, ledger, reports };
}

test("old bad episode from the retry lane is refused and recorded; clean r2 is chosen", async () => {
  const f = fixture();
  const picked = await selectEpisode({
    root: f.root,
    ledger: f.ledger,
    retryState: { version: 1, rows: {} },
    reports: f.reports,
    platforms: PLATFORMS,
    now: Date.parse("2026-12-15T15:10:00.000Z"),
  });
  assert.ok(picked, "a passing episode must be chosen");
  assert.equal(picked.episode, CLEAN);
  assert.equal(picked.source, "newest actionable episode");
  assert.notEqual(picked.episode, OLD);
  assert.notEqual(picked.episode, BAD_NEWER);
  assert.notEqual(picked.episode, DOTA);

  const refusedPath = join(f.root, "loop/refused-episodes.json");
  assert.equal(existsSync(refusedPath), true, "skip list file is written");
  const refused = await loadRefusedEpisodes(f.root);
  assert.ok(refused.episodes[OLD], "old Path of Exile episode is in the skip list");
  assert.ok(refused.episodes[OLD].codes.includes("GENERATED_AUDIO"), JSON.stringify(refused.episodes[OLD]));
  assert.ok(refused.episodes[OLD].codes.includes("TITLE_NON_ASCII"));
  assert.ok(refused.episodes[OLD].reasons.join(" ").includes("speechSeconds"));
  assert.equal(refused.episodes[OLD].do_not_publish, true);
  assert.equal(refused.episodes[BAD_NEWER]?.codes.includes("GENERATED_AUDIO"), true, "newer bad folder is also refused");
  assert.equal(refused.episodes[CLEAN], undefined, "clean episode is not refused");

  // Every generated row for the chosen episode passes the metadata gate.
  const seo = CLEAN_SEO;
  const all = buildPlatformMetadata({
    root: f.root,
    day: "2026-12-15",
    game: seo.game,
    clipCount: 32,
    viewers: 79190,
    steam: { rank: 4, last_week_rank: 87 },
    checkedAt: seo.trend.checked_at,
    creators: seo.streamers,
  });
  for (const platform of PLATFORM_KEYS) {
    for (const kind of ["short", "long"]) {
      const check = validatePlatformMeta(all.platforms[platform][kind]);
      assert.equal(check.ok, true, `${platform}:${kind}: ${check.failures.join("; ")}`);
    }
  }
  assert.equal(all.game, "Path of Exile 2");
  const gate = await evaluateEpisode(f.clean.dir, CLEAN);
  assert.equal(gate.ok, true, JSON.stringify(gate.problems));
});

test("a refused episode stays skipped on later runs, even if its files change", async () => {
  const f = fixture();
  await selectEpisode({
    root: f.root,
    ledger: f.ledger,
    retryState: { version: 1, rows: {} },
    reports: f.reports,
    platforms: PLATFORMS,
    now: Date.parse("2026-12-15T15:10:00.000Z"),
  });
  // Someone fixes the old folder's verify.json; it has do_not_publish and must
  // not be picked again. Remove r2 so only the refused old folder remains.
  writeFileSync(join(f.old.dir, "verify.json"), JSON.stringify(CLEAN_VERIFY));
  writeFileSync(join(f.old.dir, "seo.json"), JSON.stringify({ ...CLEAN_SEO, slug: OLD }));
  const { rmSync } = await import("node:fs");
  rmSync(f.clean.dir, { recursive: true, force: true });
  rmSync(f.badNewer.dir, { recursive: true, force: true });
  // Mark Dota fully published so nothing else is actionable.
  const refusedAgain = await selectEpisode({
    root: f.root,
    ledger: f.ledger,
    retryState: { version: 1, rows: {} },
    reports: [],
    platforms: PLATFORMS,
    now: Date.parse("2026-12-15T16:00:00.000Z"),
  });
  assert.equal(refusedAgain, null, "the refused old folder is never re-picked");
  const refused = await loadRefusedEpisodes(f.root);
  assert.ok(refused.episodes[OLD]);
});

test("a queue refused_episodes entry is seeded into the skip list before any pick", async () => {
  const root = mkdtempSync(join(tmpdir(), "select-queue-"));
  mkdirSync(join(root, "loop"), { recursive: true });
  mkdirSync(join(root, "stream/trends"), { recursive: true });
  writeEpisode(root, OLD, { seo: CLEAN_SEO, verify: CLEAN_VERIFY });
  writeFileSync(join(root, "stream/trends/queue.json"), JSON.stringify({
    refused_episodes: [{
      slug: OLD,
      game: "Path of Exile 2",
      error: "EPISODE_REFUSED",
      reasons: ["GENERATED_AUDIO: verify.json reports short.speechSeconds=27.91", "TITLE_NON_ASCII: らいじん"],
      do_not_publish: true,
      replacement_slug: CLEAN,
    }],
  }));
  const refused = await loadRefusedEpisodes(root);
  assert.equal(refused.episodes[OLD].do_not_publish, true);
  assert.ok(refused.episodes[OLD].codes.includes("GENERATED_AUDIO"));
  const picked = await selectEpisode({
    root,
    ledger: { records: [] },
    retryState: { rows: {} },
    reports: [],
    platforms: PLATFORMS,
    now: Date.parse("2026-12-15T15:10:00.000Z"),
  });
  assert.equal(picked, null, "only the queue-refused episode exists; it must not be picked");
  assert.equal(existsSync(join(root, "loop/refused-episodes.json")), true);
  assert.ok(JSON.parse(readFileSync(join(root, "loop/refused-episodes.json"), "utf8")).episodes[OLD]);
});

test("selecting ignores thumbnail-only known-limit rows in the retry lane", async () => {
  const f = fixture();
  const reports = [{
    episode: CLEAN,
    rows: [{
      platform: "youtube", kind: "short", scope: "thumbnail", ok: false,
      skipped: "PLATFORM_LIMIT", reason: "YOUTUBE_THUMBNAIL_403",
      platformLimit: { nextAllowedUtc: "2026-12-16T15:00:00.000Z" },
    }],
  }];
  const picked = await selectEpisode({
    root: f.root,
    ledger: f.ledger,
    retryState: { rows: {} },
    reports,
    platforms: PLATFORMS,
    now: Date.parse("2026-12-15T15:10:00.000Z"),
  });
  assert.equal(picked.episode, CLEAN);
  assert.equal(picked.source, "newest actionable episode");
});
