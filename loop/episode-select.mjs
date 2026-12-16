/**
 * Episode selection with the render gate BEFORE the choice.
 *
 * The loop never picks an episode that the gate would refuse:
 *   - episodes in loop/refused-episodes.json are skipped with their reason;
 *   - refused_episodes from stream/trends/queue.json (do_not_publish) are
 *     loaded into the same skip list;
 *   - every candidate runs loop/rules.mjs checkEpisode (audio, metadata,
 *     files, duration, frame size) before it can be selected;
 *   - a candidate that fails is recorded in the skip list and the scan moves
 *     to the next episode, so a bad episode cannot hide a good one.
 *
 * The retry lane still goes first, then the newest actionable episode.
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { alreadyPublished } from "./ledger-guard.mjs";
import { dueBroadcastFilter, episodeHasActionableWork, latestReportRows, retryDecision, retryKey, skipListForEpisode } from "./auto-policy.mjs";
import { mp4Duration, pickVideos, readSeo, sha256, walk } from "./episode.mjs";
import { ensureEpisodeMedia } from "../stream/fetch-media.mjs";
import { checkEpisode } from "./rules.mjs";
import { queueKey, readUploadQueue, syncQueueFromLedger } from "./upload-queue.mjs";

export const REFUSED_FILE = "loop/refused-episodes.json";

async function readJson(path, fallback) {
  if (!existsSync(path)) return fallback;
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return fallback;
  }
}

function normalizeEntry(entry, source = "skip list") {
  if (!entry) return null;
  const raw = typeof entry === "string" ? { slug: entry } : entry;
  const slug = String(raw.slug || raw.episode || "").trim();
  if (!slug || raw.do_not_publish === false) return null;
  const reasons = Array.isArray(raw.reasons)
    ? raw.reasons.map(String)
    : raw.reason
      ? [String(raw.reason)]
      : raw.error
        ? [String(raw.error)]
        : [];
  const codes = Array.isArray(raw.codes) && raw.codes.length
    ? raw.codes.map(String)
    : [...new Set(reasons.map((line) => String(line).split(":")[0].trim()).filter(Boolean))];
  return {
    ...raw,
    slug,
    game: raw.game || null,
    reasons,
    codes,
    do_not_publish: true,
    leave_untouched: true,
    source: raw.source || source,
  };
}

/** Load loop/refused-episodes.json and merge do-not-publish entries from the queue. */
export async function loadRefusedEpisodes(root) {
  const path = join(root, REFUSED_FILE);
  const saved = await readJson(path, null);
  const episodes = {};
  const add = (entry, source) => {
    const clean = normalizeEntry(entry, source);
    if (clean && !episodes[clean.slug]) episodes[clean.slug] = clean;
  };
  if (Array.isArray(saved)) {
    for (const entry of saved) add(entry, "skip list");
  } else if (saved && typeof saved === "object") {
    if (saved.episodes && typeof saved.episodes === "object") {
      for (const [slug, entry] of Object.entries(saved.episodes)) add({ ...(entry || {}), slug: entry?.slug || slug }, "skip list");
    }
  }
  const queue = await readJson(join(root, "stream/trends/queue.json"), null);
  for (const entry of queue?.refused_episodes || []) add(entry, "trend queue refused_episodes");
  return {
    version: 1,
    updated_at: saved?.updated_at || null,
    episodes,
  };
}

export async function writeRefusedEpisodes(root, refused) {
  const path = join(root, REFUSED_FILE);
  await mkdir(dirname(path), { recursive: true });
  refused.version = 1;
  refused.updated_at = new Date().toISOString();
  await writeFile(path, `${JSON.stringify(refused, null, 2)}\n`);
  return path;
}

/** Add one episode to the skip list with the exact gate reason. */
export async function recordRefused(root, slug, problems, { game = null, source = "publisher guard", refused = null } = {}) {
  const store = refused || (await loadRefusedEpisodes(root));
  const list = (problems || []).map((problem) => {
    if (typeof problem === "string") return problem;
    const code = problem?.code || "REFUSED";
    const detail = problem?.detail ? `: ${problem.detail}` : "";
    return `${code}${detail}`;
  });
  const codes = [...new Set((problems || []).map((problem) => (
    typeof problem === "string" ? String(problem).split(":")[0].trim() || "REFUSED" : problem?.code || "REFUSED"
  )))];
  const at = new Date().toISOString();
  store.episodes[slug] = {
    slug,
    ...(game ? { game } : {}),
    refused_by: source,
    error: "EPISODE_REFUSED",
    reasons: list.length ? list : ["EPISODE_REFUSED"],
    codes: codes.length ? codes : ["EPISODE_REFUSED"],
    do_not_publish: true,
    leave_untouched: true,
    source,
    recorded_at: store.episodes[slug]?.recorded_at || at,
    last_seen_at: at,
  };
  if (!refused) await writeRefusedEpisodes(root, store);
  return store.episodes[slug];
}

/** Run the render gate on one episode folder and return its hashes and metadata. */
export async function evaluateEpisode(dir, episodeId) {
  const files = await walk(dir);
  const { short, long } = await pickVideos(files);
  if (!short) {
    return {
      ok: false,
      problems: [{ code: "NO_SHORT", detail: "the folder holds no Short file (.mp4)" }],
      notes: [],
      rules: [],
      files,
      videos: [],
      hashes: {},
      seo: null,
    };
  }
  const rawSeo = await readJson(join(dir, "seo.json"), {});
  const seo = readSeo(rawSeo, episodeId);
  const videos = [];
  const hashes = {};
  for (const [kind, path] of [["short", short], ["long", long]]) {
    if (!path) continue;
    const buf = await readFile(path);
    const digest = sha256(buf);
    hashes[kind] = digest;
    videos.push({
      kind,
      path,
      name: basename(path),
      bytes: buf.length,
      sha256: digest,
      seconds: mp4Duration(buf) || Number(seo[kind].duration) || 0,
      title: seo[kind].title,
      meta: seo[kind],
    });
  }
  const verify = await readJson(join(dir, "verify.json"), null);
  const gate = await checkEpisode({ dir, files, videos, verify });
  return {
    ...gate,
    dir,
    files,
    videos: videos.map((video) => ({ kind: video.kind, sha256: video.sha256, path: video.path })),
    hashes,
    seo,
  };
}

function episodeDir(root, report) {
  const local = join(root, "stream/episodes", report.episode);
  if (existsSync(local)) return local;
  if (report.dir && existsSync(report.dir)) return report.dir;
  return null;
}

/**
 * Queue order for episodes (first queued first). Existing queue insertion order
 * is the durable FIFO: an earlier episode gets the next window before a later
 * one is considered. Episodes with no queue rows keep the newest-name order.
 */
export function queueEpisodeOrder(queue) {
  const order = new Map();
  let index = 0;
  for (const item of Object.values(queue?.items || {})) {
    if (!item || item.scope !== "video" || !item.episode || order.has(item.episode)) continue;
    order.set(item.episode, index);
    index += 1;
  }
  return order;
}

/**
 * Choose the next episode: retry lane first, then newest actionable, but only
 * after every candidate passes the render gate. Refused candidates go into the
 * skip list and the scan continues.
 */
export async function selectEpisode({
  root,
  ledger = { records: [] },
  retryState = { rows: {} },
  reports = [],
  latestRows = null,
  platforms = [],
  now = Date.now(),
  exclude = [],
  log = () => {},
} = {}) {
  const refusedPath = join(root, REFUSED_FILE);
  const hadFile = existsSync(refusedPath);
  const refused = await loadRefusedEpisodes(root);
  let dirty = !hadFile && Object.keys(refused.episodes).length > 0;
  const excluded = new Set(exclude);
  const cache = new Map();
  const rowsByKey = latestRows || latestReportRows(reports);
  const uploadQueue = await readUploadQueue(root);
  syncQueueFromLedger(uploadQueue, ledger);

  const save = async () => {
    if (!dirty) return;
    await writeRefusedEpisodes(root, refused);
    dirty = false;
  };

  const usable = async (slug, dir = null) => {
    if (excluded.has(slug)) return null;
    const known = refused.episodes[slug];
    if (known) {
      log(`SKIP_REFUSED ${slug}: ${known.reasons.join(" | ") || known.error || "do_not_publish"}`);
      return null;
    }
    if (cache.has(slug)) return cache.get(slug);
    const folder = dir || join(root, "stream/episodes", slug);
    if (!folder || !existsSync(folder)) {
      cache.set(slug, null);
      return null;
    }
    const media = await ensureEpisodeMedia(folder, { root, log: (line) => log(line) });
    if (!media.ok) {
      log(`MEDIA_UNAVAILABLE ${slug}: ${media.failed.map((f) => `${f.path} (${f.error})`).join("; ")}`);
      cache.set(slug, null);
      return null;
    }
    const info = await evaluateEpisode(folder, slug);
    if (!info.ok) {
      await recordRefused(root, slug, info.problems, { game: info.seo?.game || null, refused });
      dirty = true;
      cache.set(slug, null);
      log(`REFUSED ${slug}: ${info.problems.map((problem) => `${problem.code}: ${problem.detail}`).join(" | ")}`);
      return null;
    }
    cache.set(slug, info);
    return info;
  };

  // 0. Scheduled episode-window rows that are due now, in queue order. The
  // next planned episode gets the window before legacy retry rows from older
  // episodes can preempt it.
  const scheduledSeen = new Set();
  for (const item of Object.values(uploadQueue.items || {})) {
    if (item?.scope !== "video" || item.state !== "withheld" || item.reason !== "EPISODE_WINDOW") continue;
    if (scheduledSeen.has(item.episode)) continue;
    const earliest = Date.parse(item.earliestAllowedUtc || "");
    if (!Number.isFinite(earliest) || earliest > now) continue;
    scheduledSeen.add(item.episode);
    const due = dueBroadcastFilter(uploadQueue, item.episode, { now, skip: skipListForEpisode(retryState, item.episode) });
    if (!due.hasQueue || !due.due.length) continue;
    const dir = join(root, "stream/episodes", item.episode);
    const info = await usable(item.episode, dir);
    if (!info) continue;
    await save();
    return { episode: item.episode, dir, source: "scheduled episode window", gate: info };
  }

  // 1. Retry lane: only rows that are the latest for their episode/platform/kind.
  for (const report of reports) {
    const slug = report?.episode;
    if (!slug || excluded.has(slug) || refused.episodes[slug]) continue;
    const dir = episodeDir(root, report);
    if (!dir) continue;
    const info = await usable(slug, dir);
    if (!info) continue;
    const due = dueBroadcastFilter(uploadQueue, slug, { now, skip: skipListForEpisode(retryState, slug) });
    for (const row of report.rows || []) {
      if (!row || row.scope) continue; // thumbnail/limit records are never upload rows
      const key = retryKey(slug, row.platform, row.kind, row.scope);
      if (rowsByKey.get(key) !== row) continue;
      if (!info.hashes[row.kind]) continue;
      if (alreadyPublished(ledger, info.hashes[row.kind], row.platform)) continue;
      // The queue is authoritative: a paused, future-withheld or otherwise
      // not-due row must not pull the loop back to an old episode.
      if (due.hasQueue && !due.due.includes(`${slug}|${row.platform}|${row.kind}`)) continue;
      const qItem = uploadQueue.items[queueKey(slug, row.platform, row.kind)];
      if (qItem) {
        if (qItem.state === "uploaded" || qItem.state === "uploading" || qItem.needsHuman) continue;
        if (qItem.state === "withheld") {
          const earliest = Date.parse(qItem.earliestAllowedUtc || "");
          if (Number.isFinite(earliest) && earliest > now) continue;
          if (qItem.waitingFor && uploadQueue.items[qItem.waitingFor]?.state !== "uploaded") continue;
        }
      }
      const decision = retryDecision({ row, state: retryState.rows?.[key], now, ledger });
      if (decision.action === "retry") {
        await save();
        return {
          episode: slug,
          dir,
          source: `retry: ${row.platform} ${row.kind}: ${decision.reason}`,
          gate: info,
          decision,
        };
      }
    }
  }

  // 2. Newest episode that passes the gate and still has work it can do now.
  const episodesDir = join(root, "stream/episodes");
  if (existsSync(episodesDir)) {
    const queueOrder = queueEpisodeOrder(uploadQueue);
    const names = (await readdir(episodesDir, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort((a, b) => {
        const ai = queueOrder.has(a) ? queueOrder.get(a) : Number.MAX_SAFE_INTEGER;
        const bi = queueOrder.has(b) ? queueOrder.get(b) : Number.MAX_SAFE_INTEGER;
        if (ai !== bi) return ai - bi;
        return b.localeCompare(a);
      });
    for (const slug of names) {
      const info = await usable(slug);
      if (!info) continue;
      const videos = Object.entries(info.hashes).map(([kind, sha256Value]) => ({ kind, sha256: sha256Value }));
      const hasQueueItems = Object.values(uploadQueue.items).some((item) => item.episode === slug && item.scope === "video");
      const actionable = hasQueueItems
        ? (() => {
            const skipForSlug = skipListForEpisode(retryState, slug);
            const due = dueBroadcastFilter(uploadQueue, slug, { now, skip: skipForSlug });
            return due.hasQueue && due.due.length > 0;
          })()
        : episodeHasActionableWork({ episode: slug, videos, ledger, retryState, latestRows: rowsByKey, platforms, now });
      if (actionable) {
        await save();
        return {
          episode: slug,
          dir: join(episodesDir, slug),
          source: "newest actionable episode",
          gate: info,
        };
      }
    }
  }

  await save();
  return null;
}
