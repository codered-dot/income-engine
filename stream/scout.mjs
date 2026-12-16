#!/usr/bin/env node
/**
 * The trend scout: one subject of the day, chased from free sources across
 * Twitch, Steam, YouTube, TikTok, Instagram, Riot and Hacker News.
 *
 *   node stream/scout.mjs --day 2026-12-15 [--skip "Path of Exile 2,Hollow Knight: Silksong"]
 *
 * Every source is free and keyless. A source that blocks this host is written
 * down as blocked, with its status and its URL — never faked. A game that was a
 * subject inside the last 14 days (stream/subjects.json) is skipped, so the
 * channel does not repeat itself.
 *
 * Output: stream/trends/<day>-scout.json. The "pick" is the chosen game, with
 * every number that chose it and the URL and time each number came from.
 * `stream/edit.mjs --trend <that file>` writes the same file into the episode
 * record as its evidence.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { steamMostPlayed, steamName, twitchTopGames } from "./trends.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(HERE, "..");
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const argv = process.argv.slice(2);
const flag = (n, d = null) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 ? argv[i + 1] : d;
};
const day = flag("day", new Date().toISOString().slice(0, 10));
const now = () => new Date().toISOString();
const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const log = (s) => console.log(s);

async function text(url, { headers = {} } = {}) {
  const res = await fetch(url, { headers: { "user-agent": UA, "accept-language": "en-US,en;q=0.9", ...headers }, signal: AbortSignal.timeout(30000) });
  return { status: res.status, ok: res.ok, body: await res.text(), url };
}
async function json(url, { headers = {} } = {}) {
  const res = await fetch(url, { headers: { "user-agent": UA, accept: "application/json", ...headers }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`${new URL(url).host} -> HTTP ${res.status}`);
  return res.json();
}

// ---- YouTube: the public search page, no key. Real view counts of the results.
/** "54 min ago", "1h ago", "3d ago" -> age in hours, or null if not a relative age. */
export function ageHours(text) {
  const m = /^(\d+)\s*(mo|month|min|minute|sec|second|hour|day|week|year|s|m|h|d|w|y)\b/i.exec(String(text ?? "").trim());
  if (!m) return null;
  const n = Number(m[1]);
  const u = m[2].toLowerCase();
  if (u === "s" || u.startsWith("sec")) return n / 3600;
  if (u === "m" || u.startsWith("min")) return n / 60;
  if (u === "h" || u.startsWith("hour")) return n;
  if (u === "d" || u.startsWith("day")) return n * 24;
  if (u === "w" || u.startsWith("week")) return n * 168;
  if (u === "mo" || u.startsWith("month")) return n * 720;
  if (u === "y" || u.startsWith("year")) return n * 8760;
  return null;
}
function walk(node, visit) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const x of node) walk(x, visit);
    return;
  }
  visit(node);
  for (const v of Object.values(node)) walk(v, visit);
}
export async function youtubeSearch(query) {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=en&gl=US`;
  try {
    const page = await text(url);
    if (!page.ok) return { ok: false, status: page.status, url, reason: `YouTube -> HTTP ${page.status}` };
    const m = /var ytInitialData = (\{[\s\S]*?\});<\/script>/.exec(page.body);
    if (!m) return { ok: false, status: page.status, url, reason: "no ytInitialData on the page" };
    const data = JSON.parse(m[1]);
    const videos = [];
    walk(data, (node) => {
      if (!node.videoRenderer) return;
      const v = node.videoRenderer;
      const viewsRaw = v.viewCountText?.simpleText ?? v.viewCountText?.runs?.map((r) => r.text).join("") ?? "";
      const published = v.publishedTimeText?.simpleText ?? null;
      const watch = v.navigationEndpoint?.commandMetadata?.webCommandMetadata?.url ?? null;
      videos.push({
        id: v.videoId,
        title: v.title?.runs?.map((r) => r.text).join("") ?? "",
        channel: v.ownerText?.runs?.[0]?.text ?? null,
        views: Number(String(viewsRaw).replace(/[^\d]/g, "")) || 0,
        published,
        url: watch ? `https://www.youtube.com${watch}` : null,
      });
    });
    const top = videos.slice(0, 20);
    const recent = top.filter((v) => {
      const h = ageHours(v.published);
      return h != null && h < 24;
    });
    return {
      ok: true,
      url,
      videos: top.length,
      total_views: top.reduce((n, v) => n + v.views, 0),
      top_views: top[0]?.views ?? 0,
      top_video: top[0] ?? null,
      recent_24h: recent.length,
      recent_24h_sample: recent.slice(0, 5).map((v) => ({ title: v.title, views: v.views, published: v.published, url: v.url })),
      sample: top.slice(0, 5).map((v) => ({ title: v.title, views: v.views, published: v.published, url: v.url })),
    };
  } catch (error) {
    return { ok: false, url, reason: String(error.message ?? error) };
  }
}

// ---- TikTok: public search page, no login. Say so when it is a login wall.
export async function tiktokSearch(query) {
  const url = `https://www.tiktok.com/search?q=${encodeURIComponent(query)}`;
  try {
    const page = await text(url);
    if (!page.ok) return { ok: false, status: page.status, url, reason: `TikTok -> HTTP ${page.status}` };
    const m = /<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application\/json">([\s\S]*?)<\/script>/.exec(page.body);
    if (!m) return { ok: false, status: page.status, url, reason: "no data block on the page" };
    const body = m[1];
    const items = (body.match(/itemList/g) ?? []).length;
    if (!items) {
      return { ok: false, status: page.status, url, reason: "login wall: the page asks for a login and carries no item list" };
    }
    const data = JSON.parse(body);
    const stats = [];
    walk(data, (node) => {
      if (node.stats) stats.push({ plays: Number(node.stats.playCount ?? 0), likes: Number(node.stats.diggCount ?? 0) });
    });
    return { ok: true, status: page.status, url, items: stats.length, total_plays: stats.reduce((n, s) => n + s.plays, 0), sample: stats.slice(0, 5) };
  } catch (error) {
    return { ok: false, url, reason: String(error.message ?? error) };
  }
}

// ---- Instagram: public tag page, no login. Say so when it is a login wall.
export async function instagramTag(tag) {
  const url = `https://www.instagram.com/explore/tags/${encodeURIComponent(tag)}/`;
  try {
    const page = await text(url);
    if (!page.ok) return { ok: false, status: page.status, url, reason: `Instagram -> HTTP ${page.status}` };
    const media = (page.body.match(/edge_media/g) ?? []).length;
    const wall = /login/i.test(page.body) && !media;
    if (wall) return { ok: false, status: page.status, url, reason: "login wall: the page asks for a login and carries no media" };
    return { ok: true, status: page.status, url, media };
  } catch (error) {
    return { ok: false, url, reason: String(error.message ?? error) };
  }
}

// ---- Riot: the current live patch of a Riot game, from a free public endpoint.
export async function riotPatch(gameName) {
  const n = norm(gameName);
  try {
    if (n.includes("league of legends")) {
      const versions = await json("https://ddragon.leagueoflegends.com/api/versions.json");
      return { ok: true, game: "League of Legends", patch: versions[0], url: "https://ddragon.leagueoflegends.com/api/versions.json", how: "Riot Data Dragon, keyless" };
    }
    if (n.includes("valorant")) {
      const v = await json("https://valorant-api.com/v1/version");
      return { ok: true, game: "VALORANT", patch: v.data?.buildVersion ?? v.data?.manifestId ?? null, url: "https://valorant-api.com/v1/version", how: "public VALORANT version endpoint, keyless" };
    }
    if (n.includes("teamfight")) {
      const v = await json("https://ddragon.leagueoflegends.com/api/versions.json");
      return { ok: true, game: "Teamfight Tactics", patch: v[0], url: "https://ddragon.leagueoflegends.com/api/versions.json", how: "Riot Data Dragon, keyless" };
    }
  } catch (error) {
    return { ok: false, url: null, reason: String(error.message ?? error) };
  }
  return null;
}

// ---- Hacker News: Algolia's public search API and the official top list.
export async function hackerNews(query, { days = 7 } = {}) {
  const since = Math.floor(Date.now() / 1000) - days * 86400;
  const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&tags=story&numericFilters=created_at_i%3E${since}`;
  try {
    const body = await json(url);
    const hits = (body.hits ?? []).map((h) => ({
      title: h.title,
      points: Number(h.points ?? 0),
      comments: Number(h.num_comments ?? 0),
      at: h.created_at,
      page: `https://news.ycombinator.com/item?id=${h.objectID}`,
      url: h.url ?? null,
    }));
    return { ok: true, url, days, stories: hits.length, points: hits.reduce((n, h) => n + h.points, 0), top: hits.slice(0, 5) };
  } catch (error) {
    return { ok: false, url, reason: String(error.message ?? error) };
  }
}

export async function hackerNewsTop() {
  try {
    const ids = await json("https://hacker-news.firebaseio.com/v0/topstories.json");
    const top = [];
    for (const id of ids.slice(0, 10)) top.push(await json(`https://hacker-news.firebaseio.com/v0/item/${id}.json`));
    return { ok: true, url: "https://news.ycombinator.com/", count: top.length, top: top.map((s) => ({ title: s.title, points: s.score ?? 0, page: `https://news.ycombinator.com/item?id=${s.id}` })) };
  } catch (error) {
    return { ok: false, url: "https://news.ycombinator.com/", reason: String(error.message ?? error) };
  }
}

async function main() {
  const checked_at = now();
  // Games already used as a subject inside 14 days: never the pick again.
  const subjectsPath = join(HERE, "subjects.json");
  const subjects = existsSync(subjectsPath) ? JSON.parse(readFileSync(subjectsPath, "utf8")) : [];
  const recent = new Set(subjects.filter((s) => (new Date(day) - new Date(s.day)) / 86400000 < 14).map((s) => norm(s.game)));
  for (const s of String(flag("skip", "")).split(",").map((x) => norm(x)).filter(Boolean)) recent.add(s);

  // 1. Twitch + Steam, read in the same minute.
  const [games, steam] = await Promise.all([twitchTopGames({ first: 40 }), steamMostPlayed()]);
  const named = [];
  for (const row of steam.slice(0, 40)) {
    const meta = await steamName(row.appid);
    if (meta?.name) named.push({ ...row, name: meta.name, released: meta.released ?? null });
  }
  const rows = [];
  for (const g of games.slice(0, 14)) {
    const key = norm(g.name);
    const hit = named.find((s) => norm(s.name) === key) ?? named.find((s) => norm(s.name).includes(key) || key.includes(norm(s.name)));
    rows.push({
      id: g.id,
      name: g.name,
      viewers: g.viewers,
      steam: hit ? { rank: hit.rank, last_week_rank: hit.last_week_rank, peak: hit.peak, jump: hit.jump, appid: hit.appid } : null,
      used: recent.has(key),
    });
  }
  log(`read at ${checked_at}: ${rows.length} Twitch categories, Steam chart ${named.length} names`);

  // 2. The other free sources, game by game for the candidates that are not used.
  const candidates = rows.filter((r) => !r.used);
  const enrich = [];
  for (const row of candidates) {
    const query = `${row.name} clips`;
    const [yt, tt, ig, hn] = await Promise.all([youtubeSearch(query), tiktokSearch(row.name), instagramTag(norm(row.name).replace(/ /g, "")), hackerNews(row.name)]);
    const riot = await riotPatch(row.name);
    const viewsScore = Math.min(1, Math.log10((yt.total_views ?? 0) + 1) / 7);
    const viewersScore = Math.min(1, Math.log10(row.viewers + 1) / 6);
    const steamScore = row.steam ? 0.5 * Math.min(1, row.steam.peak / 1200000) + 0.5 * Math.min(1, Math.max(0, row.steam.jump) / 40) : 0;
    const hnScore = Math.min(1, Math.log10((hn.points ?? 0) + (hn.stories ?? 0) + 1) / 3);
    const score = Number((0.4 * viewersScore + 0.25 * viewsScore + 0.25 * steamScore + 0.1 * hnScore).toFixed(4));
    const why = [
      `${row.viewers.toLocaleString("en-US")} viewers on Twitch now`,
      row.steam ? `Steam rank ${row.steam.rank} this week (${row.steam.last_week_rank} last week), peak ${row.steam.peak.toLocaleString("en-US")}` : "no Steam chart match",
      yt.ok ? `YouTube: ${yt.videos} results for "${query}", ${yt.total_views.toLocaleString("en-US")} views in total` : `YouTube blocked: ${yt.reason}`,
      tt.ok ? `TikTok: ${tt.items} results, ${tt.total_plays} plays` : `TikTok not readable: ${tt.reason}`,
      ig.ok ? `Instagram: ${ig.media} tag items` : `Instagram not readable: ${ig.reason}`,
      hn.ok ? `Hacker News: ${hn.stories} stories in 7 days, ${hn.points} points` : `Hacker News blocked: ${hn.reason}`,
      riot?.ok ? `Riot: live patch ${riot.patch}` : null,
    ].filter(Boolean);
    enrich.push({ ...row, score, why, signals: { youtube: yt, tiktok: tt, instagram: ig, hackernews: hn, riot } });
    log(`  ${row.score === undefined ? "" : ""}${score.toFixed(3)}  ${row.name}: ${why.join(" | ")}`);
  }
  enrich.sort((a, b) => b.score - a.score);

  const hnTop = await hackerNewsTop();
  const pick = enrich[0] ?? null;
  const evidence = {
    day,
    checked_at,
    readers: {
      twitch: { url: "https://www.twitch.tv/directory", endpoint: "https://gql.twitch.tv/gql", how: "public web client id, no key, no login" },
      steam: { url: "https://store.steampowered.com/charts/mostplayed", endpoint: "https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/", how: "keyless chart endpoint" },
      youtube: { url: "https://www.youtube.com/results", how: "public results page, ytInitialData, no key", ok: true },
      tiktok: { url: "https://www.tiktok.com/search", how: "public search page, no login", ok: Boolean(pick?.signals?.tiktok?.ok), note: pick?.signals?.tiktok?.ok ? null : pick?.signals?.tiktok?.reason ?? null },
      instagram: { url: "https://www.instagram.com/explore/tags/", how: "public tag page, no login", ok: Boolean(pick?.signals?.instagram?.ok), note: pick?.signals?.instagram?.ok ? null : pick?.signals?.instagram?.reason ?? null },
      riot: { url: "https://ddragon.leagueoflegends.com/api/versions.json", how: "Riot Data Dragon and the public VALORANT version endpoint, keyless", ok: Boolean(pick?.signals?.riot?.ok) },
      hackernews: { url: "https://hn.algolia.com/api/v1/search", endpoint: "https://news.ycombinator.com/", how: "public Algolia search API and the official top list, no key", ok: hnTop.ok },
    },
    top: enrich.slice(0, 8).map((r) => ({
      id: r.id,
      name: r.name,
      viewers: r.viewers,
      steam: r.steam,
      score: r.score,
      why: r.why,
      signals: r.signals,
    })),
    skipped_used: rows.filter((r) => r.used).map((r) => ({ name: r.name, viewers: r.viewers, reason: "a subject inside the last 14 days" })),
    hackernews_top: hnTop.top ?? [],
    pick: pick
      ? {
          id: pick.id,
          name: pick.name,
          viewers: pick.viewers,
          steam: pick.steam,
          score: pick.score,
          why: pick.why,
          evidence_urls: {
            twitch: "https://www.twitch.tv/directory",
            steam: pick.steam ? "https://store.steampowered.com/charts/mostplayed" : null,
            youtube: pick.signals.youtube.url ?? null,
            hackernews: pick.signals.hackernews.url ?? null,
            riot: pick.signals.riot?.url ?? null,
            tiktok: pick.signals.tiktok.url ?? null,
            instagram: pick.signals.instagram.url ?? null,
          },
          signals: pick.signals,
        }
      : null,
  };
  const outDir = join(HERE, "trends");
  mkdirSync(outDir, { recursive: true });
  const path = join(outDir, `${day}-scout.json`);
  writeFileSync(path, `${JSON.stringify(evidence, null, 2)}\n`);
  log(`\npick: ${pick?.name ?? "none"} (game id ${pick?.id ?? "?"}) score ${pick?.score ?? "?"}`);
  log(`evidence: ${path} — read ${checked_at}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`scout failed: ${error.message}`);
    process.exit(1);
  });
}
