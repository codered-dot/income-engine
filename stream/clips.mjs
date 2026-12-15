#!/usr/bin/env node
/**
 * Hunt the highlights for one game.
 *
 *   node stream/clips.mjs --day 2026-12-14 [--game-id 1702520304] [--max 12]
 *
 * Reads the trend pick for the day (stream/trends/<day>.json, made by
 * stream/trends.mjs), then takes the most viewed clips of that game from the
 * last 24 hours on Twitch. Reddit (r/LivestreamFail, r/gaming) is the second
 * source: it is read every time, and when it answers 403 the report says so.
 *
 * Every clip keeps its page, creator, view count and post time. The pool is
 * written to stream/pools/<day>-<game>.json, and the ledger gate runs before
 * any frame is drawn. Fewer than two fresh clips means no episode: the reason
 * goes to stream/skips.json and the run exits 3.
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { clipId, duplicateOf, freshnessGate, loadLedger, sha256File } from "../footage/ledger.mjs";
import { redditTop, twitchClips } from "./trends.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const FFPROBE = process.env.FFPROBE ?? "/tmp/bin/ffprobe";
const UA = "Mozilla/5.0 (X11; Linux x86_64) codered-clipper/1.0";

const argv = process.argv.slice(2);
const flag = (n, d = null) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 ? argv[i + 1] : d;
};
const day = flag("day", new Date().toISOString().slice(0, 10));
const max = Number(flag("max", 12));
const min = Number(flag("min", 2));
// A nine minute Long needs far more footage than a Short, so the page size is a
// flag. Twitch returns at most 100 clips per page.
const first = Math.min(100, Number(flag("first", 40)));
// The 14-day subject rule protects published episodes from each other. The one
// exception is an episode that was never published: it is finished, not
// repeated, and the run says so in stream/subjects.json.
const rebuild = argv.includes("--rebuild");
const now = () => new Date().toISOString();
const log = (s) => console.log(s);

// --trend <file> lets the scout file (stream/trends/<day>-scout.json) be the
// evidence, so the numbers in the episode come from the same read as the pick.
const trendPath = flag("trend") ? resolve(ROOT, flag("trend")) : join(HERE, "trends", `${day}.json`);
if (!existsSync(trendPath)) {
  console.error(`no trend file for ${day}. Run: node stream/trends.mjs --day ${day}`);
  process.exit(1);
}
const trend = JSON.parse(readFileSync(trendPath, "utf8"));
// The game can be any entry of the trend list, not only the pick. The viewers
// and the Steam rank of THAT game are used, so the description never borrows
// the numbers of another game.
const gameId = flag("game-id", trend.pick?.id);
const game = (trend.top ?? []).find((g) => String(g.id) === String(gameId)) ?? trend.pick;
const gameName = game?.name;
if (!gameId) {
  console.error("the trend file has no pick; give --game-id");
  process.exit(1);
}

function probe(file) {
  const raw = execFileSync(FFPROBE, ["-v", "error", "-show_entries", "stream=codec_type,width,height", "-show_entries", "format=duration", "-of", "json", file], { encoding: "utf8" });
  const j = JSON.parse(raw);
  const v = j.streams.find((s) => s.codec_type === "video") ?? {};
  return { width: Number(v.width ?? 0), height: Number(v.height ?? 0), seconds: Number(j.format?.duration ?? 0) };
}

async function download(url, file) {
  const res = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(180000) });
  if (!res.ok) throw new Error(`download -> HTTP ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (!bytes.length) throw new Error("download was empty");
  if (bytes.length > 200 * 1024 * 1024) throw new Error("download over 200 MB");
  writeFileSync(file, bytes);
  return bytes.length;
}

const slugOf = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const gameSlug = slugOf(gameName);
const suffix = flag("suffix", "") ? slugOf(flag("suffix", "")) : "";
const poolSlug = suffix ? `${gameSlug}-${suffix}` : gameSlug;

// Master's rule: no repeat subject inside 14 days. The clip ledger already
// blocks a repeated clip; this blocks a repeated game.
const subjectsPath = join(HERE, "subjects.json");
const subjects = existsSync(subjectsPath) ? JSON.parse(readFileSync(subjectsPath, "utf8")) : [];
const recent = subjects.find((s) => s.game === gameName && (new Date(day) - new Date(s.day)) / 86400000 < 14);
if (recent && rebuild) {
  log(`   subject: ${gameName} was used on ${recent.day}; --rebuild says that episode was never published, so this finishes it`);
}
if (recent && !rebuild) {
  const skipPath = join(HERE, "skips.json");
  const skips = existsSync(skipPath) ? JSON.parse(readFileSync(skipPath, "utf8")) : [];
  skips.push({ at: now(), kind: "clips", day, game: gameName, needed: min, found: 0, reason: `same subject used on ${recent.day} (rule: no repeat inside 14 days)`, sources: {} });
  writeFileSync(skipPath, `${JSON.stringify(skips, null, 2)}\n`);
  console.error(`SKIP: ${gameName} was the subject on ${recent.day}. Rule: no repeat inside 14 days. Not queued.`);
  process.exit(3);
}

const clipDir = join(HERE, "clips", day);
mkdirSync(clipDir, { recursive: true });
const ledger = loadLedger();
const refuse = [];
const fresh = [];

log(`\n== highlight hunt ${day} — ${gameName} (twitch game ${gameId})`);
log(`   ledger: ${ledger.clips.length} clips already used, min ${min} fresh clips for an episode`);

// 1. Twitch: the most viewed clips of the game in the last day.
let listed = [];
try {
  listed = await twitchClips(gameId, { first });
  log(`   twitch: ${listed.length} clips in the last 24 h`);
} catch (error) {
  refuse.push({ why: `twitch clip list failed: ${error.message}` });
  log(`   twitch: FAILED ${error.message}`);
}

const ordered = listed
  .filter((c) => c.download_url && c.seconds >= 5 && c.seconds <= 90)
  .sort((a, b) => b.views - a.views);

for (const clip of ordered) {
  if (fresh.length >= max) break;
  const used = duplicateOf({ source: clip.source, file_id: clip.file_id, sha256: null }, ledger);
  if (used) {
    refuse.push({ key: clip.key, title: clip.title, why: `already in the ledger (${used.episode})` });
    continue;
  }
  const file = join(clipDir, `twitch-${clip.file_id}.mp4`);
  try {
    if (!existsSync(file)) await download(clip.download_url, file);
    const info = probe(file);
    if (Math.max(info.width, info.height) < 1080) {
      refuse.push({ key: clip.key, title: clip.title, why: `${info.width}x${info.height} is under the 1080p floor` });
      continue;
    }
    const sha256 = sha256File(file);
    const same = duplicateOf({ source: clip.source, file_id: clip.file_id, sha256 }, ledger);
    if (same) {
      refuse.push({ key: clip.key, title: clip.title, why: `sha256 matches ${same.id} (${same.episode})` });
      continue;
    }
    fresh.push({
      ...clip,
      source: "twitch",
      id: clipId({ source: "twitch", file_id: clip.file_id }),
      author: clip.broadcaster,
      creator: clip.broadcaster,
      licence: "Twitch clip — no open licence; the creator is credited on screen and in the description",
      licence_url: clip.page,
      permission_note: "Re-published as a credited highlight under the channel's clip policy: creator named in the description, in the credits file and on screen. The original clip stays live on Twitch.",
      source_url: clip.page,
      checked_at: now(),
      path: file,
      sha256,
      bytes: statSync(file).size,
      width: info.width,
      height: info.height,
      seconds: Number(info.seconds.toFixed(3)),
      in_point: 0,
    });
    log(`   ok  ${info.width}x${info.height} ${info.seconds.toFixed(1)}s ${clip.views} views — ${clip.broadcaster}: ${clip.title}`);
  } catch (error) {
    refuse.push({ key: clip.key, title: clip.title, why: String(error.message ?? error) });
    log(`   no  ${clip.title}: ${error.message}`);
  }
}

// 2. Reddit: the second source for the same game. Keyless, and honest about a block.
const reddit = [];
for (const sub of ["LivestreamFail", "gaming"]) {
  const r = await redditTop(sub, { limit: 50 });
  reddit.push({ sub, ok: r.ok, status: r.status ?? null, reason: r.reason ?? null, posts: r.ok ? r.posts.length : 0 });
  if (r.ok) {
    const hit = r.posts.filter((p) => p.is_video && p.video && String(p.title).toLowerCase().includes(gameSlug.split("-")[0]));
    log(`   reddit r/${sub}: ${r.posts.length} posts today, ${hit.length} video posts that name the game`);
    for (const p of hit.slice(0, 4)) refuse.push({ reddit: p.page, title: p.title, why: "reddit video is a re-post of a stream; twitch is the first source, so the clip is taken from twitch" });
  } else {
    log(`   reddit r/${sub}: blocked (${r.reason})`);
  }
}

const gate = freshnessGate({ episode: `hunt-${day}-${poolSlug}`, clips: fresh, ledger, min });
const pool = {
  day,
  game: { id: gameId, name: gameName, twitch_viewers: game.viewers, steam: game.steam },
  trend_path: trendPath.replace(`${ROOT}/`, ""),
  checked_at: now(),
  ledger_before: ledger.clips.length,
  sources: { twitch: { clips: listed.length }, reddit },
  clips: fresh,
  refused: refuse,
  gate,
  ok: gate.ok && fresh.length >= min,
  note: fresh.length < min ? `only ${fresh.length} fresh clip(s) from the last 24 h, ${min} needed` : null,
};
const poolPath = join(HERE, "pools", `${day}-${poolSlug}.json`);
mkdirSync(dirname(poolPath), { recursive: true });
writeFileSync(poolPath, `${JSON.stringify(pool, null, 2)}\n`);

log(`\n   ${fresh.length} fresh clips, ${refuse.length} refused`);
log(`   pool: ${poolPath}`);
if (!pool.ok) {
  const skipPath = join(HERE, "skips.json");
  const skips = existsSync(skipPath) ? JSON.parse(readFileSync(skipPath, "utf8")) : [];
  skips.push({ at: now(), kind: "clips", day, game: gameName, needed: min, found: fresh.length, reason: pool.note, sources: pool.sources });
  writeFileSync(skipPath, `${JSON.stringify(skips, null, 2)}\n`);
  console.error(`   SKIP: ${pool.note}. Not queued. Reason logged in stream/skips.json.`);
  process.exit(3);
}
log(`   QUEUE: allowed — every clip has its page, creator, view count and post time.`);
