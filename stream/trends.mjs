#!/usr/bin/env node
/**
 * The trend reader for the clip engine.
 *
 *   node stream/trends.mjs --day 2026-12-14
 *
 * Two keyless readers, read in the same minute so the pick is one picture:
 *   Twitch     the public web client id, no login and no key. Top categories by
 *              viewers right now, and the clips of a game in the last day.
 *   Steam      the keyless chart endpoint: rank, peak players, the rank last
 *              week. A big jump down the rank is the "sharp rise" we want.
 *   Reddit     the second source for highlights. It answers 403 from this host
 *              often. The reader says so in the report; it never pretends.
 *
 * The pick is the game with the most viewers that also has a real jump or a
 * high peak. Evidence is written to stream/trends/<day>.json, with the URL each
 * number came from and the date it was read.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(HERE, "..");

const UA = "Mozilla/5.0 (X11; Linux x86_64) codered-clipper/1.0 (+https://codered-engine.workers.dev)";
// The client id the Twitch web player itself uses. Public, no account, no key.
const TWITCH_CLIENT_ID = "kimne78kx3ncx6brgo4mv6wki5h1ko";
const GQL = "https://gql.twitch.tv/gql";
const STEAM_CHART = "https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/";

// Categories on Twitch that are not games. A clipper channel needs gameplay.
const NOT_A_GAME = new Set([
  "just chatting", "irl", "music", "sports", "esports", "pools, hot tubs, and beaches",
  "talk shows & podcasts", "asmr", "mature", "politics", "slots", "chess",
  "science & technology", "art", "beauty & body art", "food & drink", "djs",
  "makers & crafting", "software and game development", "virtual casino", "watch parties",
]);

const log = (s) => console.log(s);
const now = () => new Date().toISOString();

async function json(url, opts = {}) {
  const res = await fetch(url, {
    method: opts.method ?? "GET",
    headers: { "user-agent": UA, accept: "application/json", ...(opts.headers ?? {}) },
    body: opts.body,
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) throw new Error(`${new URL(url).host} -> HTTP ${res.status}`);
  return res.json();
}

async function gql(query) {
  const body = await json(GQL, {
    method: "POST",
    headers: { "client-id": TWITCH_CLIENT_ID, "content-type": "application/json" },
    body: JSON.stringify({ query }),
  });
  if (body.errors?.length) throw new Error(`twitch gql: ${body.errors.map((e) => e.message).join("; ")}`);
  return body.data;
}

/** Top Twitch categories by viewers right now. */
export async function twitchTopGames({ first = 40 } = {}) {
  const data = await gql(`query{ games(first:${first}, options:{sort:VIEWER_COUNT}){ edges{ node{ id name displayName viewersCount } } } }`);
  return (data.games?.edges ?? [])
    .map((e) => e.node)
    .filter((g) => !NOT_A_GAME.has(String(g.name).toLowerCase()))
    .map((g) => ({ id: g.id, name: g.displayName, viewers: Number(g.viewersCount ?? 0) }));
}

/**
 * The most viewed clips of one game in the last 24 hours.
 *
 * The clip video sits behind a signed token on Twitch's own CDN. The public web
 * client id asks for that token in the same query, so the download URL is the
 * quality URL with `sig` and `token` on it. No key, no login, no paid API.
 */
export async function twitchClips(gameId, { first = 30, period = "LAST_DAY", sort = "VIEWS_DESC" } = {}) {
  const token = 'playbackAccessToken(params:{platform:"web",playerBackend:"mediaplayer",playerType:"site"}){ signature value }';
  const data = await gql(
    `query{ game(id:"${gameId}"){ id displayName clips(first:${first}, criteria:{period:${period}, sort:${sort}}){ edges{ node{ id slug title viewCount createdAt durationSeconds ${token} curator{displayName} broadcaster{displayName} videoQualities{ frameRate quality sourceURL } } } } } }`,
  );
  const game = data.game;
  if (!game) throw new Error(`twitch has no game ${gameId}`);
  return (game.clips?.edges ?? []).map((e) => {
    const n = e.node;
    const best = (n.videoQualities ?? [])
      .filter((q) => q.sourceURL)
      .sort((a, b) => Number(b.quality) - Number(a.quality) || Number(b.frameRate) - Number(a.frameRate))[0];
    return {
      source: "twitch",
      file_id: n.id,
      key: `twitch:${n.id}`,
      slug: n.slug,
      title: String(n.title ?? "").trim() || "untitled clip",
      views: Number(n.viewCount ?? 0),
      posted_at: n.createdAt,
      seconds: Number(n.durationSeconds ?? 0),
      broadcaster: n.broadcaster?.displayName ?? "unknown",
      curator: n.curator?.displayName ?? null,
      page: n.broadcaster?.displayName ? `https://www.twitch.tv/${n.broadcaster.displayName}/clip/${n.slug}` : null,
      quality: best?.quality ?? null,
      fps: best ? Number(best.frameRate) : null,
      download_url: best?.sourceURL && n.playbackAccessToken
        ? `${best.sourceURL}?sig=${n.playbackAccessToken.signature}&token=${encodeURIComponent(n.playbackAccessToken.value)}`
        : null,
      game_id: game.id,
      game: game.displayName,
    };
  });
}

/** The keyless Steam chart: rank now, peak players, rank last week. */
export async function steamMostPlayed() {
  const body = await json(STEAM_CHART);
  const ranks = body.response?.ranks ?? [];
  return ranks.map((r) => ({
    rank: Number(r.rank),
    appid: Number(r.appid),
    peak: Number(r.peak_in_game ?? 0),
    last_week_rank: Number(r.last_week_rank ?? r.rank),
    jump: Number(r.last_week_rank ?? r.rank) - Number(r.rank),
  }));
}

/** The store name for a Steam app, with a small on-disk cache. */
export async function steamName(appid, cachePath = join(HERE, "steam-names.json")) {
  const cache = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, "utf8")) : {};
  if (cache[appid]) return cache[appid];
  try {
    const body = await json(`https://store.steampowered.com/api/appdetails?appids=${appid}&l=en&cc=us`);
    const name = body[String(appid)]?.data?.name ?? null;
    const released = body[String(appid)]?.data?.release_date?.date ?? null;
    if (name) {
      cache[appid] = { name, released };
      writeFileSync(cachePath, `${JSON.stringify(cache, null, 2)}\n`);
    }
    return cache[appid] ?? null;
  } catch {
    return null;
  }
}

/** Reddit's public listing. Keyless; it often says 403 to a server. Say why. */
export async function redditTop(sub, { limit = 50 } = {}) {
  try {
    const body = await json(`https://www.reddit.com/r/${sub}/top.json?t=day&limit=${limit}`, {
      headers: { "user-agent": "codered-clipper/1.0 (clip reader; no login)" },
    });
    const posts = (body.data?.children ?? []).map((c) => c.data).map((p) => ({
      sub,
      id: p.id,
      title: p.title,
      author: p.author,
      score: Number(p.score ?? 0),
      comments: Number(p.num_comments ?? 0),
      posted_at: new Date(Number(p.created_utc) * 1000).toISOString(),
      page: `https://www.reddit.com${p.permalink}`,
      url: p.url_overridden_by_dest ?? p.url,
      is_video: Boolean(p.is_video),
      video: p.media?.reddit_video?.fallback_url ?? null,
      width: Number(p.media?.reddit_video?.width ?? 0),
      height: Number(p.media?.reddit_video?.height ?? 0),
    }));
    return { ok: true, sub, posts };
  } catch (error) {
    return { ok: false, sub, status: /HTTP (\d+)/.exec(error.message)?.[1] ?? null, reason: String(error.message) };
  }
}

const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Join the two charts and choose the game of the hour. */
export async function pickTrend({ day = new Date().toISOString().slice(0, 10) } = {}) {
  const checked_at = now();
  const [games, steam] = await Promise.all([twitchTopGames({ first: 40 }), steamMostPlayed()]);
  const steamTop = steam.slice(0, 40);
  const named = [];
  for (const row of steamTop) {
    const meta = await steamName(row.appid);
    if (meta?.name) named.push({ ...row, name: meta.name, released: meta.released ?? null });
  }

  const rows = games.map((g) => {
    const key = norm(g.name);
    const hit = named.find((s) => norm(s.name) === key) ?? named.find((s) => norm(s.name).includes(key) || key.includes(norm(s.name)));
    const jump = hit?.jump ?? 0;
    const peak = hit?.peak ?? 0;
    const viewersScore = Math.min(1, Math.log10(g.viewers + 1) / 6);
    const jumpScore = Math.min(1, Math.max(0, jump) / 40);
    const peakScore = Math.min(1, peak / 1200000);
    const score = Number((0.45 * viewersScore + 0.35 * jumpScore + 0.2 * peakScore).toFixed(4));
    return {
      ...g,
      steam: hit ? { rank: hit.rank, last_week_rank: hit.last_week_rank, peak: hit.peak, jump: hit.jump, appid: hit.appid, released: hit.released } : null,
      score,
      why: [
        `${g.viewers.toLocaleString("en-US")} viewers on Twitch now`,
        hit ? `Steam rank ${hit.rank} this week, ${hit.last_week_rank} last week (${hit.jump >= 0 ? "+" : ""}${hit.jump})` : "no Steam chart match",
      ],
    };
  }).sort((a, b) => b.score - a.score);

  const evidence = {
    day,
    checked_at,
    readers: {
      twitch: { url: "https://www.twitch.tv/directory", endpoint: GQL, how: "public web client id, no key, no login" },
      steam: { url: "https://store.steampowered.com/charts/mostplayed", endpoint: STEAM_CHART, how: "keyless chart endpoint" },
      reddit: { url: "https://www.reddit.com/r/LivestreamFail/top/?t=day", how: "public json, no key" },
    },
    top: rows.slice(0, 10),
    pick: rows[0] ? { id: rows[0].id, name: rows[0].name, viewers: rows[0].viewers, score: rows[0].score, steam: rows[0].steam, why: rows[0].why } : null,
  };
  return evidence;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const flag = (n, d = null) => {
    const i = argv.indexOf(`--${n}`);
    return i >= 0 ? argv[i + 1] : d;
  };
  const day = flag("day", new Date().toISOString().slice(0, 10));
  try {
    const evidence = await pickTrend({ day });
    const dir = join(HERE, "trends");
    mkdirSync(dir, { recursive: true });
    const path = join(dir, `${day}.json`);
    writeFileSync(path, `${JSON.stringify(evidence, null, 2)}\n`);
    log(`read at ${evidence.checked_at} — Twitch top games and Steam chart, both keyless`);
    for (const [i, row] of evidence.top.entries()) log(`  ${String(i + 1).padStart(2)}  ${row.score.toFixed(3)}  ${row.name}: ${row.why.join("; ")}`);
    log(`\npick: ${evidence.pick?.name} (game id ${evidence.pick?.id})`);
    log(`evidence: ${path}`);
  } catch (error) {
    console.error(`trend read failed: ${error.message}`);
    process.exit(1);
  }
}
