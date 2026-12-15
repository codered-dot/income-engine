/**
 * The automatic loop: one run, one episode, one Short and one Long.
 *
 *   node loop/auto.mjs [--episode stream/episodes/<id>] [--dry-run] [--no-render]
 *
 * What it does, in order:
 *   1. takes loop/auto.lock, so two runs cannot upload the same file twice;
 *   2. picks a row that failed or stayed pending and is due for its one retry;
 *   3. otherwise picks the newest episode that still has work it can do now;
 *   4. otherwise renders the next stream/pools/<day>-<game>.json, when one and
 *      its stream/trends/<day>.json exist;
 *   5. runs loop/broadcast.mjs for all five platforms and both kinds;
 *   6. folds the report into loop/retry-state.json and writes loop/last-auto.json.
 *
 * A platform limit is a known-limit row, not a red run. A real failure is
 * retried once on the next run; after two runs it is capped and needs a person.
 * Nothing here deletes, replaces or re-uploads a published video.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { basename, join, relative, resolve } from "node:path";
import { ORDER } from "./browser/index.mjs";
import { pickVideos, sha256, walk } from "./episode.mjs";
import { alreadyPublished } from "./ledger-guard.mjs";
import { buildPoolFromQueue } from "./pool.mjs";
import {
  acquireLock,
  episodeHasActionableWork,
  latestReportRows,
  orderPoolsByQueue,
  releaseLock,
  retryDecision,
  retryKey,
  skipListForEpisode,
  updateRetryState,
} from "./auto-policy.mjs";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const LEDGER = join(ROOT, "loop/ledger.json");
const REPORTS = join(ROOT, "loop/reports");
const RETRY = join(ROOT, "loop/retry-state.json");
const LOCK = join(ROOT, "loop/auto.lock");
const LAST = join(ROOT, "loop/last-auto.json");

const readJson = async (path, fallback) => {
  if (!existsSync(path)) return fallback;
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return fallback;
  }
};

const slugify = (value) =>
  String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function parseArgs(argv) {
  const out = { episode: "", dryRun: false, noRender: false, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => argv[++i];
    if (arg === "--episode" || arg === "-e") out.episode = next() || "";
    else if (arg.startsWith("--episode=")) out.episode = arg.slice(10);
    else if (arg === "--dry-run") out.dryRun = true;
    else if (arg === "--no-render") out.noRender = true;
    else if (arg === "--json") out.json = true;
  }
  return out;
}

async function listReports() {
  if (!existsSync(REPORTS)) return [];
  const names = (await readdir(REPORTS)).filter((name) => name.endsWith(".json")).sort().reverse();
  const out = [];
  for (const name of names) {
    const report = await readJson(join(REPORTS, name), null);
    if (report && report.episode) out.push(report);
  }
  return out;
}

function episodeDir(report) {
  const local = join(ROOT, "stream/episodes", report.episode);
  if (existsSync(local)) return local;
  if (report.dir && existsSync(report.dir)) return report.dir;
  return null;
}

/** The Short and Long hashes of one episode, by kind. */
async function episodeHashes(dir) {
  const { short, long } = await pickVideos(await walk(dir));
  const out = {};
  for (const file of [short, long].filter(Boolean)) {
    out[file === short ? "short" : "long"] = sha256(await readFile(file));
  }
  return out;
}

/** The oldest report row that is due for its one retry. */
async function pickRetryEpisode(reports, retryState, ledger, now, latestRows) {
  const hashes = new Map();
  for (const report of reports) {
    const dir = episodeDir(report);
    if (!dir) continue;
    if (!hashes.has(report.episode)) hashes.set(report.episode, await episodeHashes(dir));
    const byKind = hashes.get(report.episode);
    for (const row of report.rows || []) {
      const key = retryKey(report.episode, row.platform, row.kind);
      if (latestRows.get(key) !== row) continue;
      if (!byKind[row.kind]) continue;
      if (alreadyPublished(ledger, byKind[row.kind], row.platform)) continue;
      const decision = retryDecision({ row, state: retryState.rows?.[key], now, ledger });
      if (decision.action === "retry") {
        return {
          episode: report.episode,
          reason: `${row.platform} ${row.kind}: ${decision.reason}`,
          decision,
        };
      }
    }
  }
  return null;
}

/** The newest episode that still has work it can do now. */
async function newestActionableEpisode(ledger, retryState, latestRows, now) {
  const dir = join(ROOT, "stream/episodes");
  if (!existsSync(dir)) return null;
  const names = (await readdir(dir, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .reverse();
  for (const name of names) {
    const full = join(dir, name);
    const { short, long } = await pickVideos(await walk(full));
    if (!short) continue;
    const videos = [];
    for (const file of [short, long].filter(Boolean)) {
      videos.push({ kind: file === short ? "short" : "long", sha256: sha256(await readFile(file)) });
    }
    if (episodeHasActionableWork({ episode: name, videos, ledger, retryState, latestRows, platforms: ORDER, now })) {
      return full;
    }
  }
  return null;
}

/** The next subject the trend queue names, for an honest idle row. */
async function nextQueuedSubject() {
  const queue = await readJson(join(ROOT, "stream/trends/queue.json"), null);
  const first = (queue?.queue || []).find((item) => item?.eligible !== false);
  if (!first) return null;
  return {
    position: first.position ?? null,
    game: first.game || null,
    slug: first.episode_slug || first.slug || null,
    checkedAt: first.checked_at || queue.checked_at || null,
  };
}

/** The next pool that has a matching trend file and no finished episode. */
async function findRenderPool() {
  const dir = join(ROOT, "stream/pools");
  if (!existsSync(dir)) return null;
  const queue = await readJson(join(ROOT, "stream/trends/queue.json"), null);
  const names = (await readdir(dir)).filter((name) => name.endsWith(".json")).sort().reverse();
  const pools = [];
  for (const name of names) {
    const poolPath = join(dir, name);
    const pool = await readJson(poolPath, null);
    if (!pool?.ok || !pool.day || !pool.game?.name) continue;
    const candidates = [
      pool.trend_path ? resolve(ROOT, pool.trend_path) : null,
      join(ROOT, "stream/trends", `${pool.day}.json`),
      join(ROOT, "stream/trends", `${pool.day}-${pool.slug ? String(pool.slug).replace(/^clip-\d{4}-\d{2}-\d{2}-/, "") : slugify(pool.game.name)}-queue-trend.json`),
    ].filter(Boolean);
    const trendPath = candidates.find((candidate) => existsSync(candidate));
    if (!trendPath) continue;
    pools.push({
      poolPath,
      trendPath,
      day: pool.day,
      slug: pool.slug || `clip-${pool.day}-${slugify(pool.game.name)}`,
      suffix: pool.suffix || null,
      game: pool.game.name,
    });
  }
  for (const pool of orderPoolsByQueue(pools, queue)) {
    const dirForEpisode = join(ROOT, "stream/episodes", pool.slug);
    if (existsSync(dirForEpisode)) {
      const { short, long } = await pickVideos(await walk(dirForEpisode));
      if (short && long) continue;
    }
    return pool;
  }
  return null;
}

async function writeRenderState(state) {
  try {
    await writeFile(join(ROOT, "loop/render-state.json"), `${JSON.stringify({ at: new Date().toISOString(), ...state }, null, 2)}\n`);
  } catch {
    /* the render state is a record, not a gate */
  }
}

async function renderNext() {
  let pool = await findRenderPool();
  let build = null;
  if (!pool) {
    // Close the render gap: take the first eligible queued trend, build its
    // pool from credited Twitch highlights, and record any blocked source.
    build = await buildPoolFromQueue({ root: ROOT, day: new Date().toISOString().slice(0, 10), log: (line) => console.log(line) });
    if (!build.ok) {
      const next = await nextQueuedSubject();
      await writeRenderState({ ok: false, ...build, nextSubject: next });
      return {
        ok: false,
        reason: build.reason || "RENDER_QUEUE_EMPTY",
        detail: build.detail || (next
          ? `next queued subject: ${next.game} (${next.slug}); no usable pool could be built`
          : "no stream/trends/queue.json with an eligible subject"),
        attempts: build.attempts || [],
        blocked: build.blocked || [],
        nextSubject: next,
        nextAction: "read loop/render-state.json; fix the blocked source or add a pool",
      };
    }
    pool = {
      poolPath: build.poolPath,
      trendPath: build.trendPath,
      day: build.pool.day,
      slug: build.slug,
      suffix: build.suffix,
      game: build.game,
    };
  }
  const renderer = join(ROOT, "stream/edit.mjs");
  if (!existsSync(renderer)) {
    return { ok: false, reason: "RENDERER_MISSING", detail: `${renderer} is not in the checkout`, pool: pool.poolPath };
  }
  const args = ["stream/edit.mjs", "--pool", relative(ROOT, pool.poolPath), "--trend", relative(ROOT, pool.trendPath)];
  if (pool.suffix) args.push("--suffix", pool.suffix);
  console.log(`RENDER ${pool.slug} from ${relative(ROOT, pool.poolPath)}`);
  const result = spawnSync(process.execPath, args, {
    cwd: ROOT,
    stdio: "inherit",
    env: process.env,
    timeout: 45 * 60 * 1000,
  });
  if (result.status !== 0) {
    const detail = `stream/edit.mjs exited ${result.status ?? result.signal}`;
    await writeRenderState({ ok: false, reason: "RENDER_FAILED", detail, pool: pool.poolPath, trend: pool.trendPath, episode: pool.slug });
    return {
      ok: false,
      reason: "RENDER_FAILED",
      detail,
      pool: pool.poolPath,
      trend: pool.trendPath,
      nextAction: "read the render log and loop/render-state.json; the pool is still queued",
    };
  }
  // The render gate must run before the episode can be published. Without it
  // the broadcaster refuses the folder with VERIFY_MISSING.
  const verifyResult = spawnSync(process.execPath, ["stream/verify.mjs", "--episode", `stream/episodes/${pool.slug}`], {
    cwd: ROOT,
    stdio: "inherit",
    env: process.env,
    timeout: 20 * 60 * 1000,
  });
  if (verifyResult.status !== 0) {
    const detail = `stream/verify.mjs exited ${verifyResult.status ?? verifyResult.signal}`;
    await writeRenderState({ ok: false, reason: "VERIFY_FAILED", detail, pool: pool.poolPath, trend: pool.trendPath, episode: pool.slug });
    return {
      ok: false,
      reason: "VERIFY_FAILED",
      detail,
      pool: pool.poolPath,
      trend: pool.trendPath,
      nextAction: "read the render log and loop/render-state.json; do not publish this folder",
    };
  }
  return { ok: true, episode: pool.slug, pool: pool.poolPath, trend: pool.trendPath, pool_build: build ? { attempts: build.attempts, blocked: build.blocked } : null };
}

async function writeAutoReport(report) {
  await mkdir(REPORTS, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const path = join(REPORTS, `auto-${stamp}.json`);
  await writeFile(path, `${JSON.stringify(report, null, 2)}\n`);
  await writeFile(LAST, `${JSON.stringify(report, null, 2)}\n`);
  return path;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const lock = acquireLock(LOCK);
  if (!lock.ok) {
    console.log(`AUTO_LOCKED ${LOCK}: ${lock.held?.pid || "another run"} has held it since ${lock.held?.at || "unknown"}. Nothing was uploaded.`);
    return 0;
  }

  try {
    const ledger = await readJson(LEDGER, { records: [] });
    const retryState = await readJson(RETRY, { version: 1, rows: {} });
    const now = Date.now();
    let episode = args.episode ? basename(args.episode) : "";
    let source = episode ? "argument" : "";
    let render = null;

    const reports = await listReports();
    const latestRows = latestReportRows(reports);

    if (!episode) {
      const retry = await pickRetryEpisode(reports, retryState, ledger, now, latestRows);
      if (retry) {
        episode = retry.episode;
        source = `retry: ${retry.reason}`;
      }
    }

    if (!episode) {
      const latest = await newestActionableEpisode(ledger, retryState, latestRows, now);
      if (latest) {
        episode = basename(latest);
        source = "newest actionable episode";
      }
    }

    if (!episode && !args.noRender) {
      render = await renderNext();
      if (render.ok) {
        episode = render.episode;
        source = "rendered";
      }
    }

    if (!episode) {
      const report = {
        at: new Date().toISOString(),
        episode: null,
        source: "none",
        render,
        nextSubject: render?.nextSubject || null,
        rows: [
          {
            stage: "render",
            ok: false,
            skipped: render?.reason || "NO_EPISODE",
            reason: render?.reason || "NO_EPISODE",
            detail: render?.detail || "no episode and no render pool",
            nextAction: render?.nextAction || "add a pool and its trend file, or dispatch this workflow with an existing episode",
          },
        ],
        links: [],
      };
      const path = await writeAutoReport(report);
      console.log(`AUTO_IDLE ${report.rows[0].reason}: ${report.rows[0].detail}`);
      console.log(`report: ${path}`);
      return 0;
    }

    const skip = skipListForEpisode(retryState, episode);
    const broadcastArgs = [
      "loop/broadcast.mjs",
      "--episode",
      `stream/episodes/${episode}`,
      "--platforms",
      "all",
      "--kinds",
      "short,long",
    ];
    if (skip.length) broadcastArgs.push("--skip", skip.join(","));
    if (args.dryRun) broadcastArgs.push("--dry-run");

    console.log(`AUTO ${episode} (${source})${skip.length ? ` skip=${skip.join(",")}` : ""}${args.dryRun ? " dry-run" : ""}`);
    const result = spawnSync(process.execPath, broadcastArgs, {
      cwd: ROOT,
      stdio: "inherit",
      env: process.env,
      timeout: 170 * 60 * 1000,
    });
    const code = result.status ?? 1;
    const broadcast = await readJson(join(ROOT, "loop/last-broadcast.json"), null);
    const nextRetry = broadcast ? updateRetryState(retryState, broadcast, Date.now()) : retryState;
    await writeFile(RETRY, `${JSON.stringify(nextRetry, null, 2)}\n`);

    const trimRow = (row) => ({
      platform: row.platform,
      kind: row.kind,
      ok: row.ok,
      skipped: row.skipped || null,
      reason: row.reason || null,
      url: row.url || null,
      id: row.id || null,
      state: row.state || null,
      nextAction: row.nextAction || null,
      detail: row.detail ? String(row.detail).slice(0, 600) : null,
    });
    const summaryRows = (broadcast?.rows || []).map(trimRow);
    const report = {
      at: new Date().toISOString(),
      episode,
      source,
      render,
      skip,
      broadcastExit: code,
      broadcast: broadcast
        ? { episode: broadcast.episode, at: broadcast.at, dryRun: broadcast.dryRun, links: broadcast.links || [], rows: summaryRows }
        : null,
      retry: nextRetry,
      rows: summaryRows,
      links: broadcast?.links || [],
    };
    const path = await writeAutoReport(report);
    console.log(`AUTO_DONE ${episode} exit=${code} links=${report.links.length} report=${path}`);
    if (args.json) console.log(JSON.stringify(report, null, 2));
    return code;
  } finally {
    releaseLock(lock);
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (isMain) {
  main()
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(`AUTO_FAILED ${err?.stack || err}`);
      process.exit(2);
    });
}

export { main };
