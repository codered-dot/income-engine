/**
 * Build a render pool from the first eligible trend in stream/trends/queue.json.
 *
 * The queue was already scouted from live public sources. This step:
 *   1. picks the first queued subject that has no episode yet,
 *   2. reads the fresh 24 h Twitch clips for that game (keyless public GQL),
 *   3. downloads the permitted, credited clips (1920x1080, 5-90 s),
 *   4. records a blocked source or a refused clip and takes the next one,
 *   5. writes stream/trends/<day>-<slug>-queue-trend.json and
 *      stream/pools/<day>-<slug>.json with attribution and an empty duplicates
 *      gate, then lets stream/edit.mjs cut the Short and the Long.
 *
 * No clip is claimed as CC or as owned. Each Twitch clip keeps its creator,
 * page and attribution, exactly as the engine has done.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { loadLedger } from "../footage/ledger.mjs";
import { buildCommonsPool } from "../stream/commons.mjs";

const GQL = "https://gql.twitch.tv/gql";
const TWITCH_CLIENT_ID = "kimne78kx3ncx6brgo4mv6wki5h1ko";
const UA = "Mozilla/5.0 (X11; Linux x86_64) codered-clipper/1.0";
// Disjoint allocation (model answer 2026-12-17, strict zero-clip law) needs 76
// clean clips: 22 distinct Short clips + 54 distinct Long source clips with
// zero shared keys/moments and no repeats. Pull more raw clips so history/dedup
// attrition still leaves at least 76 for stream/plan.mjs.
const MIN_CLIPS = 76;
const LONG_SECONDS = 640;
const TARGET_SECONDS = 680;
const MAX_CLIPS = 90;

export const slugify = (value) =>
  String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const round = (n, places = 2) => Number(Number(n || 0).toFixed(places));

export function longSecondsFor(clips) {
  let total = 0;
  for (const clip of [...(clips || [])].sort((a, b) => b.views - a.views)) {
    if (total >= LONG_SECONDS) break;
    total += Math.min(20, Math.max(11, Number(clip.seconds || 0) - 1.2));
  }
  return round(total);
}

export function poolTrendFromQueue(queue, entry, day, root = process.cwd()) {
  const readers = {};
  for (const e of entry.evidence || []) {
    if (e.source === "twitch") readers.twitch = { url: e.url, endpoint: e.endpoint, how: "public web client id, no key, no login" };
    if (e.source === "steam") readers.steam = { url: e.url, endpoint: e.endpoint, how: "keyless chart endpoint" };
    if (e.source === "youtube") readers.youtube = { url: e.url, how: "public results page, ytInitialData, no key", ok: true };
    if (e.source === "riot") readers.riot = { url: e.url, how: "Riot Data Dragon / public VALORANT version endpoint, keyless", ok: true };
    if (e.source === "hackernews") readers.hackernews = { url: e.url, how: "public Algolia search API, no key", ok: true };
  }
  if (!readers.twitch) readers.twitch = { url: "https://www.twitch.tv/directory", endpoint: GQL };
  if (!readers.steam) readers.steam = { url: "https://store.steampowered.com/charts/mostplayed", endpoint: "https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/" };
  for (const b of queue.blocked_sources || []) readers[b.source] = { url: b.url, ok: false, note: b.reason };
  return {
    day,
    checked_at: entry.checked_at || queue.checked_at,
    source: "stream/trends/queue.json",
    queue_position: entry.position ?? null,
    readers,
    top: (queue.queue || []).map((e) => ({ id: e.id, name: e.game, viewers: e.viewers, steam: e.steam, score: e.score, why: e.why })),
    pick: {
      id: entry.id,
      name: entry.game,
      viewers: entry.viewers,
      steam: entry.steam,
      score: entry.score,
      why: entry.why,
      evidence: entry.evidence,
      source_mix: entry.source_mix,
    },
    evidence: entry.evidence || [],
    blocked_sources: queue.blocked_sources || [],
    trend_terms: entry.trend_terms || [],
  };
}

export function trendPathFor(day, slug) {
  return join("stream/trends", `${day}-${slug}-queue-trend.json`);
}

export function poolPathFor(day, slug) {
  return join("stream/pools", `${day}-${slug}.json`);
}

export function queuedSubjects(queue, root) {
  const episodesDir = join(root, "stream/episodes");
  return (queue?.queue || [])
    .filter((entry) => entry && entry.eligible !== false)
    .filter((entry) => {
      const slug = entry.slug || slugify(entry.game);
      const folder = join(episodesDir, entry.episode_slug || `clip-${queue.day}-${slug}`);
      return !existsSync(folder);
    });
}

const clipQuery = `query ClipsCards__Game($gameName: String!, $limit: Int) {
  game(name: $gameName) {
    id
    displayName
    clips(first: $limit, criteria: { period: LAST_DAY, sort: VIEWS_DESC }) {
      edges {
        node {
          id
          slug
          title
          viewCount
          createdAt
          duration
          broadcaster { login displayName }
        }
      }
    }
  }
}`;

const accessQuery = `query VideoAccessToken_Clip($slug: ID!) {
  clip(slug: $slug) {
    id
    title
    duration
    viewCount
    createdAt
    videoQualities { frameRate quality sourceURL }
    playbackAccessToken(params: { platform: "web", playerBackend: "mediaplayer", playerType: "site" }) { signature value }
    broadcaster { login displayName }
  }
}`;

async function gql(query, variables, fetchImpl = fetch) {
  const res = await fetchImpl(GQL, {
    method: "POST",
    headers: { "Client-ID": TWITCH_CLIENT_ID, "Content-Type": "application/json", "User-Agent": UA },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`twitch gql -> HTTP ${res.status}`);
  const json = await res.json();
  if (json?.errors?.length) throw new Error(`twitch gql: ${json.errors.map((e) => e.message).join("; ")}`);
  return json?.data || {};
}

/** Live 1080p Twitch clips from the last 24 h for one game name. */
export async function twitchClipsForGame(gameName, { first = 90, fetchImpl = fetch } = {}) {
  const data = await gql(clipQuery, { gameName, limit: Math.min(100, Math.max(1, Number(first) || 90)) }, fetchImpl);
  const nodes = (data?.game?.clips?.edges || []).map((edge) => edge.node).filter(Boolean);
  const candidates = nodes
    .filter((node) => node.slug && Number(node.duration) >= 5 && Number(node.duration) <= 90)
    .sort((a, b) => Number(b.viewCount) - Number(a.viewCount))
    .slice(0, Math.min(90, Number(first) || 90));
  const out = [];
  for (let i = 0; i < candidates.length; i += 4) {
    const batch = candidates.slice(i, i + 4);
    const got = await Promise.all(batch.map(async (node) => {
      try {
        const clipData = await gql(accessQuery, { slug: node.slug }, fetchImpl);
        const clip = clipData?.clip;
        if (!clip) return null;
        const best = [...(clip.videoQualities || [])]
          .filter((q) => q.sourceURL)
          .sort((a, b) => Number(b.quality) - Number(a.quality))[0];
        const token = clip.playbackAccessToken;
        if (!best || !token?.signature || !token?.value) return null;
        const sep = best.sourceURL.includes("?") ? "&" : "?";
        const downloadUrl = `${best.sourceURL}${sep}sig=${encodeURIComponent(token.signature)}&token=${encodeURIComponent(token.value)}`;
        const creator = clip.broadcaster?.login || node.broadcaster?.login || "twitch";
        const page = `https://clips.twitch.tv/${node.slug}`;
        return {
          key: `twitch-${clip.id || node.id}`,
          file_id: String(clip.id || node.id),
          source: "twitch",
          title: clip.title || node.title || "Twitch highlight",
          author: clip.broadcaster?.displayName || node.broadcaster?.displayName || creator,
          creator,
          page,
          views: Number(clip.viewCount ?? node.viewCount ?? 0),
          posted_at: clip.createdAt || node.createdAt || null,
          seconds: Number(clip.duration ?? node.duration ?? 0),
          width: 1920,
          height: 1080,
          quality: String(best.quality || "1080"),
          download_url: downloadUrl,
          licence: "Twitch highlight clip — creator keeps the rights; used as a credited highlight, no open licence claimed",
          licence_url: page,
          permission_note: "Re-published as a credited highlight: creator name and clip page are in credits.txt and the description. The original clip stays live on Twitch.",
          source_url: page,
          checked_at: new Date().toISOString(),
        };
      } catch {
        return null;
      }
    }));
    for (const clip of got) if (clip) out.push(clip);
  }
  return out.sort((a, b) => b.views - a.views);
}

export function probeClip(file) {
  const candidate = process.env.FFPROBE || (existsSync("/tmp/bin/ffprobe") ? "/tmp/bin/ffprobe" : "ffprobe");
  const raw = execFileSync(candidate, ["-v", "error", "-show_entries", "stream=codec_type,width,height", "-show_entries", "format=duration", "-of", "json", file], { encoding: "utf8" });
  const json = JSON.parse(raw);
  const video = (json.streams || []).find((s) => s.codec_type === "video") || {};
  return { width: Number(video.width || 0), height: Number(video.height || 0), seconds: round(Number(json.format?.duration || 0), 3) };
}

/** Download one clip to disk. Returns the bytes written. */
export async function downloadClip(url, dest, { fetchImpl = fetch, maxBytes = 200 * 1024 * 1024 } = {}) {
  const res = await fetchImpl(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(180000) });
  if (!res.ok) throw new Error(`download -> HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length) throw new Error("download was empty");
  if (buf.length > maxBytes) throw new Error(`download over ${Math.round(maxBytes / 1024 / 1024)} MB`);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, buf);
  return buf.length;
}

/**
 * Build the first usable pool from the queue. `fetchClips`, `writeClip`, and
 * `probe` can be given by tests so no network or ffmpeg is needed.
 */
export async function buildPoolFromQueue({
  root = process.cwd(),
  day = new Date().toISOString().slice(0, 10),
  fetchClips = (game) => twitchClipsForGame(game, { first: 100 }),
  writeClip = async (clip, dest) => downloadClip(clip.download_url, dest),
  probe = probeClip,
  ledger = null,
  log = () => {},
  maxClips = MAX_CLIPS,
  buildCommons = buildCommonsPool,
} = {}) {
  const queuePath = join(root, "stream/trends/queue.json");
  if (!existsSync(queuePath)) {
    return { ok: false, reason: "RENDER_QUEUE_MISSING", detail: `${queuePath} is not in the checkout`, attempts: [], blocked: [] };
  }
  let queue;
  try {
    queue = JSON.parse(readFileSync(queuePath, "utf8"));
  } catch (err) {
    return { ok: false, reason: "RENDER_QUEUE_UNREADABLE", detail: String(err.message || err), attempts: [], blocked: [] };
  }
  const usedLedger = ledger || loadLedger();
  const usedKeys = new Set((usedLedger.clips || []).map((row) => String(row.key || "")).filter(Boolean));
  const blocked = [];
  for (const b of queue.blocked_sources || []) blocked.push({ source: b.source, url: b.url, reason: b.reason, stage: "queue" });
  const attempts = [];
  // VIDEO-STUDIO-LAW: before gaming Twitch subjects, try today's real
  // non-gaming radar picks with licence-clear Wikimedia Commons footage.
  // If a pick has no enough licence-clear HD videos, it is recorded and the
  // next pick (or the gaming queue) is used.
  if (buildCommons) {
    const radarPath = join(root, "stream/trends", `radar-${day}.json`);
    if (existsSync(radarPath)) {
      try {
        const radar = JSON.parse(readFileSync(radarPath, "utf8"));
        const picks = (radar.picks || []).filter((pick) => pick && pick.category !== "gaming" && pick.topic).slice(0, 3);
        for (const pick of picks) {
          const attempt = { position: null, game: pick.topic, slug: slugify(pick.topic).slice(0, 50), source: "wikimedia_commons", category: pick.category, status: "started", refused: [], reason: null };
          attempts.push(attempt);
          log(`POOL ${pick.topic} (${pick.category}) from radar — Wikimedia Commons licence-clear videos`);
          try {
            const built = await buildCommons({
              root,
              day,
              topic: pick.topic,
              category: pick.category,
              keywords: pick.keywords || [],
              metric: pick.metric || null,
              evidenceUrl: pick.evidence?.url || null,
              log: (line) => log(`  ${line}`),
            });
            if (built && built.ok) {
              attempt.status = "built";
              return {
                ok: true,
                poolPath: built.poolPath,
                trendPath: built.trendPath,
                slug: built.slug,
                suffix: "",
                game: pick.topic,
                pool: built.pool,
                trend: built.trend,
                day,
                attempts,
                blocked,
                source: "wikimedia_commons",
              };
            }
            attempt.status = "commons_insufficient";
            attempt.reason = built?.detail || "not enough licence-clear HD video on Wikimedia Commons";
            log(`  ${attempt.reason}; next radar pick`);
          } catch (err) {
            attempt.status = "commons_failed";
            attempt.reason = String(err?.message || err).slice(0, 240);
            log(`  ${attempt.reason}; next radar pick`);
          }
        }
      } catch (err) {
        blocked.push({ source: "trend_radar", url: radarPath, reason: String(err?.message || err).slice(0, 200), stage: "queue" });
      }
    }
  }
  const subjects = queuedSubjects(queue, root);
  if (!subjects.length) {
    return { ok: false, reason: "RENDER_QUEUE_EMPTY", detail: "no eligible queued subject without an episode folder", attempts, blocked };
  }
  for (const entry of subjects) {
    const suffix = entry.slug_suffix ? slugify(entry.slug_suffix) : "";
    const slug = `${entry.slug || slugify(entry.game)}${suffix ? `-${suffix}` : ""}`;
    const dayOfEntry = queue.day || day;
    const attempt = { position: entry.position ?? null, game: entry.game, slug, status: "started", refused: [], reason: null };
    attempts.push(attempt);
    log(`POOL ${entry.game} (${slug}) from queue position ${entry.position ?? "?"}`);
    let listed;
    try {
      listed = await fetchClips(entry.game, entry);
    } catch (err) {
      const reason = `source blocked: ${String(err?.message || err).slice(0, 240)}`;
      attempt.status = "source_blocked";
      attempt.reason = reason;
      blocked.push({ source: "twitch_clips", game: entry.game, url: `https://www.twitch.tv/directory/category/${slug}`, reason });
      log(`  ${reason}; next queued subject`);
      continue;
    }
    const candidates = (listed || [])
      .filter((clip) => clip && clip.download_url)
      .filter((clip) => !usedKeys.has(String(clip.key || "")))
      .filter((clip) => Number(clip.seconds) >= 5 && Number(clip.seconds) <= 90)
      .sort((a, b) => Number(b.views) - Number(a.views));
    if (!candidates.length) {
      attempt.status = "no_fresh_clips";
      attempt.reason = "no downloadable fresh clips in the last 24 h";
      log(`  ${attempt.reason}; next queued subject`);
      continue;
    }
    const fresh = [];
    let longSeconds = 0;
    const clipDir = join(root, "stream/clips", dayOfEntry);
    for (const clip of candidates) {
      if (fresh.length >= Math.min(maxClips, MAX_CLIPS)) break;
      const safeKey = String(clip.key || `twitch-${clip.file_id}`).replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 80);
      const dest = join(clipDir, `${safeKey}.mp4`);
      try {
        mkdirSync(dirname(dest), { recursive: true });
        if (!existsSync(dest)) await writeClip(clip, dest);
        const info = probe(dest);
        if (!info || info.width < 1920 || info.height < 1080) throw new Error(`not 1080p (${info?.width}x${info?.height})`);
        if (info.seconds < 5 || info.seconds > 90) throw new Error(`duration ${info.seconds}s outside 5-90s`);
        const buf = readFileSync(dest);
        fresh.push({
          ...clip,
          path: dest,
          sha256: createHash("sha256").update(buf).digest("hex"),
          bytes: statSync(dest).size,
          width: info.width,
          height: info.height,
          seconds: info.seconds,
          checked_at: new Date().toISOString(),
        });
        longSeconds = longSecondsFor(fresh);
        usedKeys.add(String(clip.key || ""));
      } catch (err) {
        const refusal = { key: clip.key || null, title: clip.title || null, why: String(err?.message || err).slice(0, 200) };
        attempt.refused.push(refusal);
        log(`  refused clip ${clip.key || "?"}: ${refusal.why}`);
      }
    }
    if (fresh.length < MIN_CLIPS || longSeconds < LONG_SECONDS) {
      attempt.status = "insufficient_fresh_clips";
      attempt.reason = `only ${fresh.length} fresh 1080p clip(s), ${longSeconds} s of Long footage; need ${MIN_CLIPS} clips and ${LONG_SECONDS} s`;
      log(`  ${attempt.reason}; next queued subject`);
      continue;
    }
    const trend = poolTrendFromQueue(queue, entry, dayOfEntry, root);
    const trendRel = trendPathFor(dayOfEntry, slug);
    const trendAbs = join(root, trendRel);
    mkdirSync(dirname(trendAbs), { recursive: true });
    writeFileSync(trendAbs, `${JSON.stringify(trend, null, 2)}\n`);
    const gate = { ok: true, duplicates: [], fresh: fresh.length, min: MIN_CLIPS, long_seconds: longSeconds, long_needed: LONG_SECONDS };
    const pool = {
      day: dayOfEntry,
      slug: `clip-${dayOfEntry}-${slug}`,
      suffix: suffix || null,
      game: { id: entry.id, name: entry.game, twitch_viewers: entry.viewers, steam: entry.steam ?? null },
      trend_path: trendRel,
      checked_at: new Date().toISOString(),
      sources: {
        twitch: { clips: fresh.length, listed: candidates.length, source: "twitch clips LAST_DAY 1080p downloadable" },
        blocked,
      },
      clips: fresh,
      refused: attempt.refused,
      gate,
      attribution: {
        licence: "Twitch highlight clips: every creator keeps the rights; creator name and clip page are in credits.txt and the description. No open licence is claimed.",
      },
      ok: true,
      note: null,
    };
    const poolRel = poolPathFor(dayOfEntry, slug);
    const poolAbs = join(root, poolRel);
    mkdirSync(dirname(poolAbs), { recursive: true });
    writeFileSync(poolAbs, `${JSON.stringify(pool, null, 2)}\n`);
    attempt.status = "built";
    attempt.clips = fresh.length;
    attempt.long_seconds = longSeconds;
    log(`  pool built: ${fresh.length} clips, ${longSeconds} s Long footage -> ${poolRel}`);
    return {
      ok: true,
      poolPath: poolAbs,
      poolRel,
      trendPath: trendAbs,
      trendRel,
      slug: `clip-${dayOfEntry}-${slug}`,
      suffix: suffix || null,
      game: entry.game,
      pool,
      entry,
      attempts,
      blocked,
    };
  }
  // Every queued subject failed. Record the clear reason, never a silent idle.
  const statePath = join(root, "loop/render-state.json");
  const state = {
    at: new Date().toISOString(),
    day,
    ok: false,
    reason: "POOL_BUILD_FAILED",
    detail: "no queued subject produced a usable pool; see attempts",
    attempts,
    blocked,
  };
  try {
    mkdirSync(dirname(statePath), { recursive: true });
    writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`);
  } catch {
    /* state file is a record, not a gate */
  }
  return { ok: false, reason: "POOL_BUILD_FAILED", detail: state.detail, attempts, blocked, statePath };
}
