#!/usr/bin/env node
/**
 * The trend queue: the next five episodes, in order, with the evidence of each.
 *
 *   node stream/queue.mjs --day 2026-12-15
 *
 * Every run reads the free, keyless sources again — Twitch top games and the
 * last 24 hours of Twitch clips, the Steam chart, YouTube public search results,
 * TikTok and Instagram public pages, the Riot patch endpoints and Hacker News —
 * and writes stream/trends/queue.json.
 *
 * The rules live here, not in a person:
 *   1. A game that already has an episode folder is never queued again.
 *   2. The same game is never two entries in a row.
 *   3. The same source mix is never two entries in a row. The last built
 *      episode counts as the entry before position 1.
 *   4. A subject qualifies only if its own numbers are from the last 24 hours:
 *      Twitch viewers read now, Twitch clips posted in the last 24 hours, and a
 *      downloadable 1080p clip set that can carry a 9:15 Long. YouTube, Steam,
 *      Riot and Hacker News numbers are read in the same minute and stamped with
 *      that time. A source that answers with a login wall is written down as
 *      blocked, never filled with an invented number.
 *   5. A subject with too little licence-clear, credited footage is dropped and
 *      the next subject is taken. The reason is written in the queue file.
 *
 * After an episode is built, run this again. The new episode folder excludes
 * that subject, so the queue drops it and scouts a replacement: five deep again.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { steamMostPlayed, steamName, twitchClips, twitchTopGames } from "./trends.mjs";
import { hackerNews, instagramTag, riotPatch, tiktokSearch, youtubeSearch } from "./scout.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(HERE, "..");
const argv = process.argv.slice(2);
const flag = (n, d = null) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 ? argv[i + 1] : d;
};
const day = flag("day", new Date().toISOString().slice(0, 10));
const size = Number(flag("size", 5));
const outPath = resolve(ROOT, flag("out", join("stream", "trends", "queue.json")));
const now = () => new Date().toISOString();
const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const slugOf = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const log = (s) => console.log(s);

// A refused episode folder is not a valid episode: it is recorded so nobody
// publishes it by accident, and its subject may be rendered again under a new
// slug. The refusal list survives every queue refresh.
const priorQueue = existsSync(outPath) ? (() => {
  try {
    return JSON.parse(readFileSync(outPath, "utf8"));
  } catch {
    return null;
  }
})() : null;
const refusedEpisodes = Array.isArray(priorQueue?.refused_episodes) ? priorQueue.refused_episodes : [];
const refusedBySlug = new Set(refusedEpisodes.map((r) => r?.slug).filter(Boolean));
const refusedByGame = new Map();
for (const r of refusedEpisodes) {
  if (!r?.game) continue;
  const key = norm(r.game);
  if (!refusedByGame.has(key) || r.replacement_suffix) refusedByGame.set(key, r);
}

// Sources that answered with a login wall or an error this run. Never invented.
const BLOCKED = [];
const block = (source, url, reason) => {
  if (!BLOCKED.some((b) => b.source === source && b.reason === reason)) BLOCKED.push({ source, url, reason });
};

function readEpisodes() {
  const dir = join(HERE, "episodes");
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    const recPath = join(dir, name, "record.json");
    if (!existsSync(recPath)) continue;
    try {
      const rec = JSON.parse(readFileSync(recPath, "utf8"));
      if (rec?.game?.name) {
        out.push({
          slug: rec.slug ?? name,
          game: rec.game.name,
          built_at: rec.built_at ?? rec.written_at ?? null,
          record: rec,
        });
      }
    } catch {
      // A folder without a readable record cannot be a valid episode; ignore it.
    }
  }
  return out.sort((a, b) => String(b.built_at ?? "").localeCompare(String(a.built_at ?? "")));
}

/** Hacker News hits that really name this game, not a word that happens to match. */
function relevantHn(stories, game) {
  const g = norm(game);
  if (!g) return [];
  const tokens = g.split(" ").filter((t) => t.length >= 3 && !["the", "and", "for", "from", "with"].includes(t));
  return (stories ?? []).filter((h) => {
    const t = norm(h.title);
    return t.includes(g) || (tokens.length > 0 && tokens.every((tok) => t.includes(tok)));
  });
}

/** The source mix of an episode that was already built, for the rotation rule. */
function mixOfRecord(rec) {
  const mix = ["twitch"];
  if (rec.game?.steam) mix.push("steam");
  const tr = rec.trend ?? {};
  if (tr.readers?.youtube?.ok !== false && tr.readers?.youtube) mix.push("youtube");
  if (tr.readers?.tiktok?.ok) mix.push("tiktok");
  if (tr.readers?.instagram?.ok) mix.push("instagram");
  if (tr.readers?.riot?.ok) mix.push("riot");
  const row = (tr.top ?? []).find((g) => norm(g.name) === norm(rec.game?.name));
  const hn = row?.signals?.hackernews;
  const checked = Date.parse(tr.checked_at ?? rec.built_at ?? "");
  if (hn?.ok) {
    const recent = relevantHn(hn.top ?? [], rec.game.name).filter((h) => {
      const at = Date.parse(h.at ?? "");
      return Number.isFinite(at) && Number.isFinite(checked) && Math.abs(checked - at) <= 24 * 3600 * 1000;
    });
    if (recent.length) mix.push("hackernews");
  }
  return [...new Set(mix)].sort();
}

/** The same clip maths the renderer uses: does this clip set reach a 9:15 Long? */
function longSecondsFor(clips) {
  const ordered = [...clips].sort((a, b) => b.views - a.views);
  let total = 0;
  for (const clip of ordered) {
    if (total >= 555) break;
    total += Math.min(20, Math.max(11, clip.seconds - 1.2));
  }
  return Number(total.toFixed(2));
}

export async function enrich(row, checkedAt) {
  const slug = slugOf(row.name);
  const [clips, yt, tt, ig, hn, riot] = await Promise.all([
    twitchClips(row.id, { first: 100 }).catch((error) => ({ __error: String(error.message ?? error) })),
    youtubeSearch(`${row.name} clips`),
    tiktokSearch(row.name),
    instagramTag(slug.replace(/-/g, "")),
    hackerNews(row.name, { days: 1 }),
    riotPatch(row.name),
  ]);

  if (!tt.ok) {
    const reason = tt.reason ?? "login wall";
    block("tiktok", tt.url ?? `https://www.tiktok.com/search?q=${encodeURIComponent(row.name)}`, reason);
  }
  if (!ig.ok) {
    const reason = ig.reason ?? "login wall";
    block("instagram", ig.url ?? `https://www.instagram.com/explore/tags/${slug.replace(/-/g, "")}/`, reason);
  }
  if (!yt.ok) block("youtube", yt.url ?? "https://www.youtube.com/results", yt.reason ?? "no result");

  const allClips = Array.isArray(clips) ? clips : [];
  const usable = allClips.filter((c) => c.download_url && c.seconds >= 5 && c.seconds <= 90);
  const hd = usable.filter((c) => String(c.quality ?? "").includes("1080"));
  const within24h = hd.filter((c) => {
    const posted = Date.parse(c.posted_at ?? "");
    return Number.isFinite(posted) && Date.parse(checkedAt) - posted <= 24 * 3600 * 1000 + 60 * 1000;
  });
  const longSeconds = longSecondsFor(within24h);

  const hnHits = hn.ok ? relevantHn(hn.top ?? [], row.name) : [];
  const hnRecent = hnHits.length
    ? {
        ok: true,
        url: hn.url,
        stories: hnHits.length,
        points: hnHits.reduce((n, h) => n + Number(h.points ?? 0), 0),
        top: hnHits.slice(0, 3),
      }
    : { ok: true, url: hn.url, stories: 0, points: 0, top: [], note: "no story that names the game in the last 24 h" };

  const signals = {
    twitch: { ok: true, url: "https://www.twitch.tv/directory", viewers: row.viewers },
    twitch_clips: {
      ok: !clips.__error,
      url: "https://gql.twitch.tv/gql",
      page: `https://www.twitch.tv/directory/category/${slug}`,
      listed: allClips.length,
      usable_24h: usable.length,
      hd_1080_24h: within24h.length,
      long_seconds_from_top_clips: longSeconds,
      error: clips.__error ?? null,
    },
    steam: row.steam
      ? {
          ok: true,
          url: "https://store.steampowered.com/charts/mostplayed",
          endpoint: "https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/",
          rank: row.steam.rank,
          last_week_rank: row.steam.last_week_rank,
          peak: row.steam.peak,
          jump: row.steam.jump,
          appid: row.steam.appid,
        }
      : null,
    youtube: yt.ok
      ? {
          ok: true,
          url: yt.url,
          results: yt.videos,
          total_views: yt.total_views,
          recent_24h: yt.recent_24h ?? 0,
          recent_24h_sample: yt.recent_24h_sample ?? [],
          top_video: yt.top_video ? { title: yt.top_video.title, views: yt.top_video.views, published: yt.top_video.published, url: yt.top_video.url } : null,
        }
      : { ok: false, url: yt.url, reason: yt.reason ?? "no result" },
    tiktok: tt.ok
      ? { ok: true, url: tt.url, items: tt.items ?? 0, total_plays: tt.total_plays ?? 0 }
      : { ok: false, url: tt.url, reason: tt.reason ?? "login wall", blocked: true },
    instagram: ig.ok
      ? { ok: true, url: ig.url, media: ig.media ?? 0 }
      : { ok: false, url: ig.url, reason: ig.reason ?? "login wall", blocked: true },
    hackernews: hnRecent,
    riot: riot?.ok
      ? { ok: true, url: riot.url, game: riot.game, patch: riot.patch, how: riot.how }
      : riot
        ? { ok: false, url: riot.url ?? null, reason: riot.reason ?? "no patch endpoint" }
        : null,
  };

  const sourceMix = [];
  if (signals.twitch.ok || signals.twitch_clips.ok) sourceMix.push("twitch");
  if (signals.steam?.ok) sourceMix.push("steam");
  if (signals.youtube.ok) sourceMix.push("youtube");
  if (signals.riot?.ok) sourceMix.push("riot");
  if (signals.hackernews.ok && signals.hackernews.stories > 0) sourceMix.push("hackernews");
  if (signals.tiktok.ok) sourceMix.push("tiktok");
  if (signals.instagram.ok) sourceMix.push("instagram");
  sourceMix.sort();

  const reasons = [];
  let eligible = true;
  if (!yt.ok) {
    eligible = false;
    reasons.push(`YouTube public search failed (${yt.reason ?? "no result"})`);
  }
  if (!clips.__error && within24h.length < 6) {
    eligible = false;
    reasons.push(`only ${within24h.length} downloadable 1080p Twitch clips in the last 24 h; 6 needed for a Short`);
  }
  if (!clips.__error && longSeconds < 555) {
    eligible = false;
    reasons.push(`the ${within24h.length} fresh 1080p clips carry only ${longSeconds} s of Long footage; 555 s needed`);
  }
  if (clips.__error) {
    eligible = false;
    reasons.push(`Twitch clip list failed (${clips.__error})`);
  }

  const viewersScore = Math.min(1, Math.log10(row.viewers + 1) / 6);
  const viewsScore = Math.min(1, Math.log10((yt.total_views ?? 0) + 1) / 7);
  const steamScore = row.steam ? 0.5 * Math.min(1, row.steam.peak / 1200000) + 0.5 * Math.min(1, Math.max(0, row.steam.jump) / 40) : 0;
  const hnScore = Math.min(1, Math.log10(signals.hackernews.points + signals.hackernews.stories + 1) / 3);
  const score = Number(
    (0.4 * viewersScore + 0.25 * viewsScore + 0.25 * steamScore + 0.1 * hnScore + (riot?.ok ? 0.03 : 0)).toFixed(4),
  );

  const why = [
    `${row.viewers.toLocaleString("en-US")} viewers on Twitch now (read ${checkedAt})`,
    `${within24h.length} downloadable 1080p Twitch clips in the last 24 h, ${longSeconds} s of Long footage`,
    row.steam
      ? `Steam rank ${row.steam.rank} this week (${row.steam.last_week_rank} last week), peak ${row.steam.peak.toLocaleString("en-US")}`
      : "no Steam chart match",
    yt.ok ? `YouTube: ${yt.videos} results, ${Number(yt.total_views).toLocaleString("en-US")} views in total, ${yt.recent_24h ?? 0} posted in the last 24 h` : `YouTube failed: ${yt.reason}`,
    riot?.ok ? `Riot: live patch ${riot.patch}` : null,
    signals.hackernews.stories ? `Hacker News: ${signals.hackernews.stories} matching stories in the last 24 h, ${signals.hackernews.points} points` : "Hacker News: no matching story in the last 24 h",
    tt.ok ? `TikTok: ${tt.items} results` : `TikTok blocked: ${tt.reason}`,
    ig.ok ? `Instagram: ${ig.media} tag items` : `Instagram blocked: ${ig.reason}`,
  ].filter(Boolean);

  const evidence = [
    {
      source: "twitch",
      number: `${row.viewers.toLocaleString("en-US")} viewers now`,
      url: "https://www.twitch.tv/directory",
      endpoint: "https://gql.twitch.tv/gql",
      checked_at: checkedAt,
    },
    {
      source: "twitch_clips",
      number: `${within24h.length} downloadable 1080p clips in the last 24 h; top clips carry ${longSeconds} s`,
      url: `https://www.twitch.tv/directory/category/${slug}`,
      endpoint: "https://gql.twitch.tv/gql",
      checked_at: checkedAt,
    },
  ];
  if (signals.steam?.ok) {
    evidence.push({
      source: "steam",
      number: `rank ${signals.steam.rank} this week (${signals.steam.last_week_rank} last week), peak ${signals.steam.peak}`,
      url: signals.steam.url,
      endpoint: signals.steam.endpoint,
      checked_at: checkedAt,
    });
  }
  if (signals.youtube.ok) {
    evidence.push({
      source: "youtube",
      number: `${signals.youtube.results} results, ${signals.youtube.total_views} total views, ${signals.youtube.recent_24h} posted in the last 24 h`,
      url: signals.youtube.url,
      checked_at: checkedAt,
    });
  }
  if (signals.riot?.ok) {
    evidence.push({
      source: "riot",
      number: `${signals.riot.game} live patch ${signals.riot.patch}`,
      url: signals.riot.url,
      checked_at: checkedAt,
    });
  }
  if (signals.hackernews.stories > 0) {
    evidence.push({
      source: "hackernews",
      number: `${signals.hackernews.stories} matching stories in the 24 h, ${signals.hackernews.points} points`,
      url: signals.hackernews.url,
      checked_at: checkedAt,
    });
  }

  return {
    id: String(row.id),
    game: row.name,
    slug,
    score,
    eligible,
    drop_reasons: reasons,
    viewers: row.viewers,
    steam: row.steam,
    checked_at: checkedAt,
    source_mix: sourceMix,
    why,
    why_fresh_today: `Read ${checkedAt}: ${row.viewers.toLocaleString("en-US")} viewers live on Twitch, ${within24h.length} Twitch clips posted in the last 24 h, and public YouTube numbers read in the same minute.`,
    footage: {
      source: "Twitch clips (LAST_DAY, 1080p, downloadable)",
      usable_24h: usable.length,
      hd_1080_24h: within24h.length,
      long_seconds_from_top_clips: longSeconds,
      licence: "Twitch highlight clips: each creator keeps the rights; used as a credited highlight with creator name and clip page in credits.txt and in the description. No open licence is claimed.",
    },
    numbers: {
      twitch_viewers: row.viewers,
      twitch_clips_hd_24h: within24h.length,
      long_seconds_from_top_clips: longSeconds,
      steam: row.steam ? { rank: row.steam.rank, last_week_rank: row.steam.last_week_rank, peak: row.steam.peak, jump: row.steam.jump } : null,
      youtube: signals.youtube.ok
        ? { results: signals.youtube.results, total_views: signals.youtube.total_views, recent_24h: signals.youtube.recent_24h }
        : null,
      riot: signals.riot?.ok ? { game: signals.riot.game, patch: signals.riot.patch } : null,
      hackernews_24h: signals.hackernews.ok ? { matching_stories: signals.hackernews.stories, points: signals.hackernews.points } : null,
    },
    evidence,
    signals,
  };
}

async function main() {
  const checkedAt = now();
  const allEpisodes = readEpisodes();
  const episodes = allEpisodes.filter((ep) => !refusedBySlug.has(ep.slug));
  const excluded = new Map();
  for (const ep of episodes) excluded.set(norm(ep.game), { game: ep.game, slug: ep.slug, reason: "an episode folder already exists for this subject" });
  const last = episodes[0] ?? null;
  const lastMix = last ? mixOfRecord(last.record) : [];
  const lastGame = last?.game ?? null;

  // 1. Twitch and Steam, read in the same minute.
  const [games, steam] = await Promise.all([twitchTopGames({ first: 40 }), steamMostPlayed()]);
  const named = [];
  for (const row of steam.slice(0, 40)) {
    const meta = await steamName(row.appid);
    if (meta?.name) named.push({ ...row, name: meta.name });
  }
  const allRows = [];
  for (const g of games.slice(0, 30)) {
    const key = norm(g.name);
    const hit = named.find((s) => norm(s.name) === key) ?? named.find((s) => norm(s.name).includes(key) || key.includes(norm(s.name)));
    allRows.push({
      id: g.id,
      name: g.name,
      viewers: g.viewers,
      steam: hit ? { rank: hit.rank, last_week_rank: hit.last_week_rank, peak: hit.peak, jump: hit.jump, appid: hit.appid } : null,
      used: excluded.get(key) ?? null,
    });
  }
  log(`queue read at ${checkedAt}: ${allRows.length} Twitch categories, ${named.length} Steam names, ${episodes.length} existing episode folder(s)`);

  const candidates = allRows.filter((r) => !r.used);
  const dropped = [];
  for (const r of allRows.filter((r) => r.used)) {
    dropped.push({ game: r.name, id: String(r.id), viewers: r.viewers, reason: `dropped: ${r.used.reason} (${r.used.slug})` });
  }

  // 2. Enrich the unused candidates, a few at a time so the free sources are not hammered.
  const enriched = [];
  const limit = 18;
  const pool = candidates.slice(0, limit);
  for (let i = 0; i < pool.length; i += 4) {
    const batch = pool.slice(i, i + 4);
    const got = await Promise.all(batch.map((row) => enrich(row, checkedAt)));
    enriched.push(...got);
    for (const r of got) log(`  ${r.score.toFixed(3)}  ${r.game}: ${r.eligible ? "ok" : r.drop_reasons.join("; ")} | mix ${r.source_mix.join("+")}`);
  }
  for (const r of candidates.slice(limit)) {
    dropped.push({ game: r.name, id: String(r.id), viewers: r.viewers, reason: `not needed: outside the top ${limit} unused categories read this run` });
  }
  for (const r of enriched) {
    if (!r.eligible) dropped.push({ game: r.game, id: r.id, viewers: r.viewers, reason: `dropped: footage gate: ${r.drop_reasons.join("; ")}` });
  }
  for (const r of enriched) {
    const refused = refusedByGame.get(norm(r.game));
    if (!refused) continue;
    const suffix = (String(refused.replacement_suffix || "r2").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "r2");
    r.slug_suffix = suffix;
    r.rebuild_of_refused = refused.slug;
    r.why = [`new render after the publisher refused ${refused.slug}; do not publish that folder`, ...r.why];
  }

  // 3. Pick five in order. Each pick must differ from the one before in both
  //    game and source mix. The last built episode is the entry before slot 1.
  const remaining = enriched.filter((r) => r.eligible).sort((a, b) => b.score - a.score);
  const queue = [];
  let prevGame = lastGame ? norm(lastGame) : null;
  let prevMix = lastMix;
  while (queue.length < size) {
    let picked = null;
    for (const cand of remaining) {
      if (norm(cand.game) === prevGame) continue;
      if (prevMix.length && cand.source_mix.join("+") === prevMix.join("+")) continue;
      picked = cand;
      break;
    }
    if (!picked) break;
    remaining.splice(remaining.indexOf(picked), 1);
    queue.push(picked);
    prevGame = norm(picked.game);
    prevMix = picked.source_mix;
  }
  for (const r of remaining) {
    dropped.push({
      game: r.game,
      id: r.id,
      viewers: r.viewers,
      score: r.score,
      reason: queue.length >= size ? `eligible but not selected: lower score (${r.score}) than the five chosen` : `rotation blocked: no slot with a different source mix from the previous entry`,
    });
  }

  if (queue.length < size) {
    console.error(`queue is only ${queue.length} deep; ${size} needed. Add more candidates or check the sources.`);
  }

  const out = {
    version: 1,
    day,
    updated_at: now(),
    checked_at: checkedAt,
    target_depth: size,
    rules: {
      no_reuse: "a game with an episode folder in stream/episodes is never queued again",
      no_same_game_twice_in_row: true,
      no_same_source_mix_twice_in_row: true,
      fresh_window_hours: 24,
      qualification: "live Twitch viewers read now, at least 6 downloadable 1080p Twitch clips posted in the last 24 h, and enough of those clips to carry a 555 s Long. YouTube and the other sources are read in the same minute and stamped with checked_at. A blocked source is recorded, never filled in.",
      footage_rights: "credited Twitch highlight clips; the creator keeps the rights; creator name and clip page are in credits.txt and the description. No open licence is claimed.",
      refused_episodes: "a folder refused by the publisher is recorded with its reason and do_not_publish; it is not a valid episode, is left untouched, and its subject may be rendered again under a new slug",
      refresh: "rebuild this file after every episode build: the new episode folder removes that subject and this script scouts a replacement, always five deep",
    },
    rotation: {
      last_built: last ? { game: last.game, slug: last.slug, built_at: last.built_at, source_mix: lastMix } : null,
      first_entry_differs_from_last_built_mix: last ? (queue[0] ? queue[0].source_mix.join("+") !== lastMix.join("+") : false) : true,
      order_rule: "slot 1 differs from the last built episode; every later slot differs from the slot before in game and in source mix",
    },
    blocked_sources: BLOCKED,
    refused_episodes: refusedEpisodes,
    used_excluded: episodes.map((e) => ({ game: e.game, slug: e.slug, built_at: e.built_at, reason: "episode folder exists" })),
    dropped,
    queue: queue.map((r, index) => {
      const { signals, ...rest } = r;
      return {
        position: index + 1,
        episode_slug: `clip-${day}-${r.slug}${r.slug_suffix ? `-${r.slug_suffix}` : ""}`,
        ...rest,
      };
    }),
  };

  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(out, null, 2)}\n`);
  log("");
  log(`queue (${queue.length}/${size}) → ${outPath}`);
  for (const e of out.queue) {
    log(`  ${e.position}. ${e.game} — ${e.numbers.twitch_viewers.toLocaleString("en-US")} Twitch viewers, ${e.numbers.twitch_clips_hd_24h} fresh 1080p clips, mix ${e.source_mix.join("+")} — checked ${e.checked_at}`);
  }
  if (queue.length < size) process.exit(3);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`queue failed: ${error.message}`);
    process.exit(1);
  });
}
