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
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { basename, join, relative, resolve } from "node:path";
import { ORDER } from "./browser/index.mjs";
import { pickVideos, walk } from "./episode.mjs";
import { recordRefused, selectEpisode } from "./episode-select.mjs";
import { buildPoolFromQueue } from "./pool.mjs";
import { loadManifest } from "../stream/fetch-media.mjs";
import { publishEpisodeMedia } from "../stream/release-media.mjs";
import { summarizeThumbnails, thumbnailStepExitCode } from "./thumbnail-errors.mjs";
import { processDueThumbnails, readUploadQueue } from "./upload-queue.mjs";
import { checkEpisodeGate, logEpisodeRefusal, resolveEpisodeWindow, CADENCE_LIMIT } from "./episode-window.mjs";
import { planDuePlatformWork } from "./platform-trend.mjs";
import { allPlatformCapacity, CADENCE_CHECKED_AT, PLATFORM_CADENCE } from "./cadence.mjs";
import { readSchedule, scheduleSummary } from "./cadence-schedule.mjs";
import { recordEpisodeFingerprints } from "./fingerprints.mjs";
import { verifyEpisode as guardVerifyEpisode } from "../stream/guard.mjs";
import { checkG1 } from "../scripts/gates/verify-pipeline.mjs";
import { appendEpisodeHistory } from "../stream/history.mjs";
import {
  acquireLock,
  dueBroadcastFilter,
  latestReportRows,
  orderPoolsByQueue,
  releaseLock,
  skipListForEpisode,
  updateRetryState,
} from "./auto-policy.mjs";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const LEDGER = join(ROOT, "loop/ledger.json");
const REPORTS = join(ROOT, "loop/reports");
const RETRY = join(ROOT, "loop/retry-state.json");
const LOCK = join(ROOT, "loop/auto.lock");
const LAST = join(ROOT, "loop/last-auto.json");
const PRERENDER_LEAD_MS = 3 * 60 * 60 * 1000;
const episodeReady = (episode) => Boolean(episode) && existsSync(join(ROOT, "stream/episodes", episode, "seo.json"));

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

/** Randomised rhythm: delay a scheduled run by 0..maxSeconds, in milliseconds. */
export function jitterDelayMs(randomValue, maxSeconds) {
  const r = Number(randomValue);
  const max = Number(maxSeconds);
  if (!Number.isFinite(max) || max <= 0) return 0;
  const clamped = Number.isFinite(r) ? Math.min(0.999999, Math.max(0, r)) : Math.random();
  return Math.floor(clamped * max * 1000);
}

/** One honest line for the thumbnail outcome of a run. */
export function thumbnailSummaryLine(summary = {}) {
  const skippedReasons = Object.entries(summary.skippedReasons || {});
  const failedReasons = Object.entries(summary.failedReasons || {});
  const parts = [`${Number(summary.verified || 0)} verified`, `${Number(summary.skipped || 0)} skipped`, `${Number(summary.failed || 0)} failed`];
  if (skippedReasons.length) parts.push(`skipped reasons: ${skippedReasons.map(([key, count]) => `${key}=${count}`).join(", ")}`);
  if (failedReasons.length) parts.push(`failed reasons: ${failedReasons.map(([key, count]) => `${key}=${count}`).join(", ")}`);
  if (summary.requiredScopes?.length) parts.push(`required scope: ${summary.requiredScopes.join(", ")}`);
  return parts.join("; ");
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
  const manifest = await loadManifest(ROOT);
  for (const pool of orderPoolsByQueue(pools, queue)) {
    const dirForEpisode = join(ROOT, "stream/episodes", pool.slug);
    if (existsSync(dirForEpisode)) {
      // A folder with its media in GitHub Releases is already rendered.
      if (manifest?.episodes?.[pool.slug]) continue;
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
  // Virality briefing pre-render gate G1: a fresh, all-category, per-platform
  // briefing must exist before any footage is rendered. Fail closed.
  const briefPath = join(ROOT, "stream/trends/virality-briefing.json");
  let briefing = null;
  try {
    briefing = existsSync(briefPath) ? JSON.parse(readFileSync(briefPath, "utf8")) : null;
  } catch {
    briefing = null;
  }
  const briefGate = checkG1({ briefing, now: Date.now(), root: ROOT });
  if (!briefGate.ok) {
    const detail = `G1 briefing gate failed: ${briefGate.failures.slice(0, 3).join("; ")}`;
    await writeRenderState({ ok: false, reason: "VIRALITY_BRIEFING_GATE_FAILED", detail });
    return {
      ok: false,
      reason: "VIRALITY_BRIEFING_GATE_FAILED",
      detail,
      nextAction: "run scripts/briefing/collect-briefing.mjs and resolve bridge/out/2026-12-17-virality-open-questions-prompt.md; nothing was rendered",
    };
  }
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
  // Publish-mode anti-duplication guard: cuts must be valid and the rendered
  // files must match the current cut-file hashes before media can be released.
  const pubGuard = guardVerifyEpisode({ episode: pool.slug, mode: "publish" });
  if (!pubGuard.ok) {
    const detail = `guard publish ${pubGuard.status}: ${pubGuard.violations.slice(0, 3).map((v) => `${v.code}: ${v.message}`).join(" | ")}`;
    await writeRenderState({ ok: false, reason: "GUARD_FAILED", detail, pool: pool.poolPath, trend: pool.trendPath, episode: pool.slug });
    return {
      ok: false,
      reason: "GUARD_FAILED",
      detail,
      pool: pool.poolPath,
      trend: pool.trendPath,
      nextAction: "read the guard report; re-plan and re-render before publishing",
    };
  }
  // Virality pre-render checklist G1-G5 on the finished plan, before any
  // media leaves the runner. Fail closed.
  const preRenderPath = join(ROOT, "stream/episodes", pool.slug, "virality-pre-render.json");
  const preRender = spawnSync(process.execPath, ["scripts/gates/verify-pipeline.mjs", "--stage", "pre-render", "--episode", `stream/episodes/${pool.slug}`], {
    cwd: ROOT,
    stdio: "inherit",
    env: process.env,
    timeout: 15 * 60 * 1000,
  });
  if (preRender.status !== 0) {
    const detail = `virality pre-render gate exited ${preRender.status ?? preRender.signal}; report ${preRenderPath}`;
    await writeRenderState({ ok: false, reason: "VIRALITY_PRE_RENDER_FAILED", detail, pool: pool.poolPath, trend: pool.trendPath, episode: pool.slug });
    return {
      ok: false,
      reason: "VIRALITY_PRE_RENDER_FAILED",
      detail,
      pool: pool.poolPath,
      trend: pool.trendPath,
      nextAction: "read virality-pre-render.json; do not publish this folder until every gate passes",
    };
  }
  // New masters go to GitHub Releases, never git history. The manifest is
  // updated here and committed by auto.yml with the other loop state.
  try {
    const media = await publishEpisodeMedia(join(ROOT, "stream/episodes", pool.slug), { root: ROOT, log: (line) => console.log(line) });
    if (!media.ok) throw new Error(`${media.reason}${media.problems ? `: ${media.problems.join("; ")}` : ""}`);
  } catch (err) {
    const detail = String(err?.message || err).slice(0, 500);
    await writeRenderState({ ok: false, reason: "MEDIA_UPLOAD_FAILED", detail, pool: pool.poolPath, trend: pool.trendPath, episode: pool.slug });
    return {
      ok: false,
      reason: "MEDIA_UPLOAD_FAILED",
      detail,
      pool: pool.poolPath,
      trend: pool.trendPath,
      nextAction: "the rendered media is on the runner only; fix GITHUB_TOKEN/release access and rerun before it is lost",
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

function refreshRadar(day, dryRun = false) {
  const script = join(ROOT, "stream/trend-radar.mjs");
  if (!existsSync(script)) return;
  const radarArgs = [script, "--day", day, "--quiet"];
  if (dryRun) radarArgs.push("--no-write");
  const result = spawnSync(process.execPath, radarArgs, { cwd: ROOT, stdio: "pipe", encoding: "utf8", timeout: 150000 });
  if (result.status === 0) console.log(`RADAR_REFRESHED ${day}: stream/trends/radar-${day}.json`);
  else console.log(`RADAR_REFRESH_FAILED ${day}: ${String(result.stderr || result.error?.message || result.status || "").slice(0, 240)}; existing snapshot or gaming queue continues`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const jitterMax = Number(process.env.AUTO_JITTER_MAX_SEC || 0);
  if (!args.episode && !args.dryRun && jitterMax > 0) {
    const delay = jitterDelayMs(Math.random(), jitterMax);
    if (delay > 0) {
      console.log(`AUTO_JITTER ${delay} ms (randomised rhythm, max ${jitterMax} s)`);
      await new Promise((resolveDelay) => setTimeout(resolveDelay, delay));
    }
  }
  const lock = acquireLock(LOCK);
  if (!lock.ok) {
    console.log(`AUTO_LOCKED ${LOCK}: ${lock.held?.pid || "another run"} has held it since ${lock.held?.at || "unknown"}. Nothing was uploaded.`);
    return 0;
  }

  try {
    // VIDEO-STUDIO-LAW: pull the day's real trends per platform before every run.
    refreshRadar(new Date().toISOString().slice(0, 10), args.dryRun);
    const ledger = await readJson(LEDGER, { records: [] });
    const retryState = await readJson(RETRY, { version: 1, rows: {} });
    const now = Date.now();
    const windowInfo = resolveEpisodeWindow({ root: ROOT, ledger, now });
    let episode = args.episode ? basename(args.episode) : "";
    let source = episode ? "argument" : "";
    let render = null;

    // Cadence: the old one-episode-per-24h refusal is gone. Each platform is
    // checked against its own rolling 24h limit before every upload. An
    // explicit --episode still goes through the per-platform checks below.

    const reports = await listReports();
    const latestRows = latestReportRows(reports);
    let thumbnailRetries = [];
    try {
      const thumbRun = await processDueThumbnails({
        root: ROOT,
        now,
        dryRun: args.dryRun,
        log: (line) => console.log(line),
      });
      thumbnailRetries = thumbRun.rows || [];
      for (const row of thumbnailRetries) {
        console.log(`THUMBNAIL ${row.episode} ${row.kind}: ${row.ok ? "VERIFIED" : row.reason || "NOT_SET"}${row.detail ? ` ${String(row.detail).slice(0, 240)}` : ""}`);
      }
    } catch (err) {
      console.error(`THUMBNAIL_QUEUE_FAILED ${String(err?.message || err).slice(0, 400)}`);
    }
    const thumbnailSummaryFor = (broadcastRows = []) => summarizeThumbnails({ retryRows: thumbnailRetries, broadcastRows });
    const thumbnailExit = (broadcastRows = []) => (
      thumbnailStepExitCode(thumbnailRetries) === 1 || thumbnailStepExitCode(broadcastRows) === 1 ? 1 : 0
    );
    const logThumbnailSummary = (summary) => {
      if (summary?.total) console.log(`THUMBNAIL_SUMMARY ${thumbnailSummaryLine(summary)}`);
    };

    // New cadence: before any upload, read each platform's own trend and pick
    // the due episode for that platform from the platform's own signal. The
    // queue slots spread up to four episodes across a rolling 24 hours.
    const queueSnapshot = await readUploadQueue(ROOT);
    let trendPlan = null;
    if (!episode) {
      trendPlan = await planDuePlatformWork({
        root: ROOT,
        queue: queueSnapshot,
        ledger,
        now: Date.now(),
        log: (line) => console.log(line),
        skipForEpisode: (ep) => skipListForEpisode(retryState, ep),
        save: !args.dryRun,
      });
      const assignments = trendPlan.assignments || [];
      if (assignments.length) {
        const firstEpisode = assignments[0].episode;
        const mine = assignments.filter((item) => item.episode === firstEpisode);
        episode = firstEpisode;
        source = `platform trend plan: ${mine.map((item) => `${item.platform}[${item.kinds.join("+")}]`).join(", ")}`;
      } else if (trendPlan.dueCount > 0) {
        const report = {
          at: new Date().toISOString(),
          episode: null,
          source: "cadence",
          render,
          skipped: "CADENCE_LIMIT",
          trendPlan,
          thumbnailRetries,
          thumbnailSummary: thumbnailSummaryFor(),
          cadence: allPlatformCapacity({ ledger, now: Date.now() }),
          cadencePolicy: { checked_at: CADENCE_CHECKED_AT, platforms: PLATFORM_CADENCE },
          rows: (trendPlan.cadenceSkipped || []).map((item) => ({
            platform: item.platform,
            kind: "all",
            ok: false,
            skipped: "PLATFORM_LIMIT",
            reason: item.reason,
            detail: `${item.platform} has ${item.used}/${item.cap} uploads in the last 24 h; next slot ${item.nextAllowedUtc}`,
            nextAction: `wait until ${item.nextAllowedUtc}`,
          })),
          links: [],
        };
        const path = await writeAutoReport(report);
        console.log(`AUTO_CADENCE_WAIT: ${report.rows.map((row) => row.detail).join("; ")}`);
        logThumbnailSummary(report.thumbnailSummary);
        console.log(`report: ${path}`);
        return thumbnailExit();
      } else {
        const futureWaiting = Object.values(queueSnapshot.items || {}).some((item) =>
          item.scope === "video" && item.state === "withheld" && item.reason === "EPISODE_WINDOW" && Date.parse(item.earliestAllowedUtc || "") > Date.now(),
        );
        const nextSlotMs = Date.parse(trendPlan.nextSlotUtc || "");
        const nextSlotEpisode = trendPlan.nextSlotEpisode || "";
        // A queued subject has no episode folder yet. Render it before its
        // random slot opens, so the slot can publish without waiting.
        if (!args.noRender && !args.dryRun && futureWaiting && nextSlotEpisode && !episodeReady(nextSlotEpisode)
          && Number.isFinite(nextSlotMs) && nextSlotMs - Date.now() <= PRERENDER_LEAD_MS) {
          render = await renderNext();
          const report = {
            at: new Date().toISOString(),
            episode: render.ok ? render.episode : null,
            source: "prerender",
            render,
            skipped: render.ok ? "PRERENDERED" : render.reason || "RENDER_FAILED",
            trendPlan,
            thumbnailRetries,
            thumbnailSummary: thumbnailSummaryFor(),
            schedule: scheduleSummary(readSchedule(ROOT)),
            nextSlotUtc: trendPlan.nextSlotUtc,
            nextSlotEpisode,
            rows: [{
              stage: "render",
              ok: Boolean(render.ok),
              skipped: render.ok ? "PRERENDERED" : render.reason || "RENDER_FAILED",
              reason: render.ok ? null : render.reason || "RENDER_FAILED",
              detail: render.ok
                ? `rendered ${render.episode} before its slot ${trendPlan.nextSlotUtc}`
                : render.detail || "render failed before the next slot",
              nextAction: render.ok ? `wait until ${trendPlan.nextSlotUtc}` : render.nextAction || "inspect loop/render-state.json",
            }],
            links: [],
          };
          const path = await writeAutoReport(report);
          console.log(`AUTO_PRERENDER ${render.ok ? render.episode : render.reason}: next slot ${trendPlan.nextSlotUtc} ${nextSlotEpisode}`);
          logThumbnailSummary(report.thumbnailSummary);
          console.log(`report: ${path}`);
          return thumbnailExit();
        }
        if (!args.noRender && !futureWaiting) {
          render = await renderNext();
          if (render.ok) {
            episode = render.episode;
            source = "rendered";
          }
        }
        if (!episode && !futureWaiting) {
          const picked = await selectEpisode({
            root: ROOT,
            ledger,
            retryState,
            reports,
            latestRows,
            platforms: ORDER,
            now,
            log: (line) => console.log(line),
          });
          if (picked) {
            episode = picked.episode;
            source = picked.source;
          }
        }
        if (!episode && futureWaiting) {
          const report = {
            at: new Date().toISOString(),
            episode: null,
            source: "none",
            skipped: "WAITING_FOR_EPISODE_WINDOW",
            trendPlan,
            thumbnailRetries,
            thumbnailSummary: thumbnailSummaryFor(),
            schedule: scheduleSummary(readSchedule(ROOT)),
            nextSlotUtc: trendPlan.nextSlotUtc,
            nextSlotEpisode: trendPlan.nextSlotEpisode,
            rows: [{
              stage: "schedule",
              ok: false,
              skipped: "WAITING_FOR_EPISODE_WINDOW",
              reason: "WAITING_FOR_EPISODE_WINDOW",
              detail: `next scheduled slot ${trendPlan.nextSlotUtc} for ${trendPlan.nextSlotEpisode}; nothing is due now`,
              nextAction: `wait until ${trendPlan.nextSlotUtc}`,
            }],
            links: [],
          };
          const path = await writeAutoReport(report);
          console.log(`AUTO_WAIT ${trendPlan.nextSlotEpisode}: next slot ${trendPlan.nextSlotUtc}`);
          logThumbnailSummary(report.thumbnailSummary);
          console.log(`report: ${path}`);
          return thumbnailExit();
        }
      }
    }

    if (!episode) {
      const report = {
        at: new Date().toISOString(),
        episode: null,
        source: "none",
        render,
        nextSubject: render?.nextSubject || null,
        thumbnailRetries,
        thumbnailSummary: thumbnailSummaryFor(),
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
      logThumbnailSummary(report.thumbnailSummary);
      console.log(`report: ${path}`);
      return thumbnailExit();
    }

    // A due subject slot may arrive before the pre-render ran (for example
    // after a workflow delay). Render it now, then publish the same episode.
    if (episode && !args.noRender && !args.dryRun && !episodeReady(episode)) {
      render = await renderNext();
      if (!render.ok || render.episode !== episode) {
        const report = {
          at: new Date().toISOString(),
          episode: null,
          source: "render-before-upload",
          render,
          skipped: render.ok ? "PRERENDER_MISMATCH" : render.reason || "RENDER_FAILED",
          trendPlan,
          thumbnailRetries,
          thumbnailSummary: thumbnailSummaryFor(),
          schedule: scheduleSummary(readSchedule(ROOT)),
          rows: [{
            stage: "render",
            ok: false,
            skipped: render.ok ? "PRERENDER_MISMATCH" : render.reason || "RENDER_FAILED",
            reason: render.ok ? "PRERENDER_MISMATCH" : render.reason || "RENDER_FAILED",
            detail: render.ok
              ? `rendered ${render.episode} but the due slot is ${episode}; nothing was uploaded`
              : render.detail || "render failed before upload",
            nextAction: render.nextAction || "inspect loop/render-state.json",
          }],
          links: [],
        };
        const path = await writeAutoReport(report);
        console.log(`AUTO_RENDER_BLOCKED ${episode}: ${report.rows[0].detail}`);
        logThumbnailSummary(report.thumbnailSummary);
        console.log(`report: ${path}`);
        return thumbnailExit();
      }
    }

    let skip = [];
    let code = 1;
    let broadcast = null;
    const tried = [];
    for (let attempt = 0; attempt < 5 && episode; attempt += 1) {
      tried.push(episode);
      skip = skipListForEpisode(retryState, episode);
      // Skip work this run cannot do: only platforms and kinds whose queue
      // item is really due now are passed to the publisher. Every due platform
      // of the chosen episode goes out, even when the platform trend plan picked
      // a leftover retry row from an earlier slot for another platform; the
      // broadcaster still runs that platform's own trend check before upload.
      const due = dueBroadcastFilter(await readUploadQueue(ROOT), episode, { now: Date.now(), skip });
      if (due.hasQueue && !due.due.length) {
        const refusal = null;
        const skippedReport = {
          at: new Date().toISOString(),
          episode,
          source,
          render,
          skip,
          tried,
          thumbnailRetries,
          thumbnailSummary: thumbnailSummaryFor(),
          exitCode: thumbnailExit(),
          window: windowInfo.active ? { owner: windowInfo.owner, windowStartedAt: windowInfo.windowStartedAt, nextAllowedUtc: windowInfo.nextAllowedUtc } : null,
          refusal,
          broadcastExit: 0,
          skipped: "NO_DUE_WORK",
          broadcast: null,
          rows: [{
            platform: "all",
            kind: "all",
            ok: false,
            skipped: "NOT_DUE",
            reason: "NO_DUE_WORK",
            detail: "upload queue has no item due for this episode now; nothing was uploaded",
          }],
          links: [],
        };
        const path = await writeAutoReport(skippedReport);
        console.log(`AUTO_SKIP ${episode}: no queue item is due now; nothing uploaded`);
        logThumbnailSummary(skippedReport.thumbnailSummary);
        console.log(`report: ${path}`);
        return thumbnailExit();
      }
      const broadcastArgs = [
        "loop/publish-window.mjs",
        "--episode",
        `stream/episodes/${episode}`,
        "--platforms",
        due.platforms?.length ? due.platforms.join(",") : "all",
        "--kinds",
        due.kinds?.length ? due.kinds.join(",") : "short,long",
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
      code = result.status ?? 1;
      broadcast = await readJson(join(ROOT, "loop/last-broadcast.json"), null);
      const refusedHere = (broadcast?.rows || []).filter((row) => row.reason === "EPISODE_REFUSED");
      if (code !== 3 || !refusedHere.length) break;
      const problems = broadcast?.gate?.problems?.length
        ? broadcast.gate.problems
        : [{ code: "EPISODE_REFUSED", detail: refusedHere[0]?.detail || "episode refused" }];
      await recordRefused(ROOT, episode, problems, { source: "publisher guard" });
      const next = await selectEpisode({
        root: ROOT,
        ledger,
        retryState,
        reports,
        latestRows,
        platforms: ORDER,
        now: Date.now(),
        exclude: tried,
        log: (line) => console.log(line),
      });
      if (!next) break;
      const nextGate = checkEpisodeGate({ root: ROOT, ledger, episode: next.episode, now: Date.now() });
      if (!nextGate.allowed) {
        logEpisodeRefusal({
          root: ROOT, episode: next.episode, requested: next.episode, platform: "all", code: CADENCE_LIMIT,
          reason: nextGate.reason, blocker: { episode: nextGate.owner, windowStartedAt: nextGate.windowStartedAt, source: nextGate.source },
          nextAllowedUtc: nextGate.nextAllowedUtc,
        });
        break;
      }
      episode = next.episode;
      source = `${next.source} (after ${tried[tried.length - 1]} was refused)`;
      broadcast = null;
    }
    const nextRetry = broadcast ? updateRetryState(retryState, broadcast, Date.now()) : retryState;
    await writeFile(RETRY, `${JSON.stringify(nextRetry, null, 2)}\n`);
    if (!args.dryRun && code === 0 && (broadcast?.links || []).length) {
      try {
        const fp = recordEpisodeFingerprints(ROOT, episode, { links: broadcast.links, at: broadcast.at || new Date().toISOString() });
        console.log(`fingerprints: +${fp.added} for ${episode} (${fp.total} total)`);
      } catch (err) {
        console.error(`fingerprint record failed: ${String(err?.message || err).slice(0, 200)}`);
      }
      try {
        const hist = appendEpisodeHistory(episode, {
          episodesDir: join(ROOT, "stream/episodes"),
          historyPath: join(ROOT, "stream/history/used-clips.json"),
        });
        console.log(`history: +${hist.added} clip-moment records for ${episode} (${hist.total} total)`);
      } catch (err) {
        console.error(`history append failed: ${String(err?.message || err).slice(0, 200)}`);
      }
    }

    const trimRow = (row) => ({
      platform: row.platform,
      kind: row.kind,
      ...(row.scope ? { scope: row.scope } : {}),
      ok: row.ok,
      skipped: row.skipped || null,
      reason: row.reason || null,
      url: row.url || null,
      id: row.id || null,
      state: row.state || null,
      nextAction: row.nextAction || null,
      ...(row.requiredScope ? { requiredScope: row.requiredScope } : {}),
      ...(row.errorClass ? { errorClass: row.errorClass } : {}),
      ...(row.failedCall ? { failedCall: row.failedCall } : {}),
      ...(row.status != null ? { status: row.status } : {}),
      ...(row.unavailable ? { unavailable: true } : {}),
      ...(row.fatal ? { fatal: true } : {}),
      detail: row.detail ? String(row.detail).slice(0, 600) : null,
    });
    const broadcastRows = broadcast?.rows || [];
    const thumbnailSummary = thumbnailSummaryFor(broadcastRows);
    const exitCode = code !== 0 ? code : thumbnailExit(broadcastRows);
    const summaryRows = broadcastRows.map(trimRow);
    const report = {
      at: new Date().toISOString(),
      episode,
      source,
      render,
      schedule: scheduleSummary(readSchedule(ROOT)),
      skip,
      tried,
      thumbnailRetries,
      thumbnailSummary,
      broadcastExit: code,
      exitCode,
      broadcast: broadcast
        ? { episode: broadcast.episode, at: broadcast.at, dryRun: broadcast.dryRun, links: broadcast.links || [], rows: summaryRows }
        : null,
      retry: nextRetry,
      rows: summaryRows,
      links: broadcast?.links || [],
    };
    const path = await writeAutoReport(report);
    console.log(`AUTO_DONE ${episode} exit=${exitCode} links=${report.links.length} report=${path}`);
    logThumbnailSummary(thumbnailSummary);
    if (exitCode !== 0) {
      const fatalRows = [...thumbnailRetries, ...broadcastRows].filter((row) => row && row.scope === "thumbnail" && row.fatal === true);
      for (const row of fatalRows) {
        console.error(`THUMBNAIL_FAILED ${row.episode || episode} ${row.kind}: ${row.reason || "THUMBNAIL_FAILED"} ${String(row.detail || "").slice(0, 240)}`);
      }
      console.error(`AUTO_FAILED_EXIT exit=${exitCode} broadcastExit=${code}`);
    }
    if (args.json) console.log(JSON.stringify(report, null, 2));
    return exitCode;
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
