#!/usr/bin/env node
/**
 * Publish one episode through loop/broadcast.mjs with a durable per-window
 * record.
 *
 * The wrapper runs one platform at a time. Before each platform it writes the
 * rows it is about to attempt as "uploading" in loop/window-record.json; after
 * the broadcast report it folds the real outcome into that record. If the run
 * is killed mid-way, the last written record stays on disk for the workflow's
 * always() commit step, and the next pass refuses to send an unresolved row
 * again. Confirmed uploads are never sent a second time.
 *
 * Dry-run, test clips and runs without an explicit episode keep the single
 * broadcast call unchanged.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { ORDER } from "./browser/index.mjs";
import { resolveEpisodeWindow } from "./episode-window.mjs";
import { publishWindowExitCode } from "./auto-policy.mjs";
import { CADENCE_SLOT_MS } from "./cadence.mjs";
import { readUploadQueue } from "./upload-queue.mjs";
import {
  WINDOW_UPLOAD_UNRESOLVED,
  applyBroadcastRowsToWindow,
  ensureWindowRecord,
  finalizeWindowRecord,
  guardWindowRow,
  readWindowRecord,
  setWindowRow,
} from "./window-record.mjs";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const BROADCAST = join(ROOT, "loop/broadcast.mjs");
const LAST = join(ROOT, "loop/last-broadcast.json");

function parseArgs(argv) {
  const out = { episode: null, platforms: null, kinds: null, skip: null, dryRun: false, passthrough: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--episode") { out.episode = argv[++i] || null; continue; }
    if (arg === "--platforms") { out.platforms = argv[++i] || null; continue; }
    if (arg === "--kinds") { out.kinds = argv[++i] || null; continue; }
    if (arg === "--skip") { out.skip = argv[++i] || null; continue; }
    if (arg === "--dry-run") { out.dryRun = true; continue; }
    out.passthrough.push(arg);
  }
  return out;
}

function runBroadcast(argv) {
  const res = spawnSync(process.execPath, [BROADCAST, ...argv], {
    cwd: ROOT,
    stdio: "inherit",
    env: process.env,
  });
  return res.status ?? 1;
}

function readLastReport() {
  if (!existsSync(LAST)) return null;
  try {
    return JSON.parse(readFileSync(LAST, "utf8"));
  } catch {
    return null;
  }
}

function writeLastReport(report) {
  writeFileSync(LAST, `${JSON.stringify(report, null, 2)}\n`);
}

const rawArgv = process.argv.slice(2);
const args = parseArgs(rawArgv);

// Virality briefing checklist gate (G1-G10): fail closed before any upload.
// The collector writes stream/trends/virality-briefing.json in the workflow
// before auto runs; any missing/stale briefing or failed check stops here.
if (!args.dryRun && args.episode && !args.passthrough.includes("--allow-missing-verify")) {
  const gate = spawnSync(process.execPath, [join(ROOT, "scripts/gates/verify-pipeline.mjs"), "--stage", "pre-publish", "--episode", args.episode], {
    cwd: ROOT,
    stdio: "inherit",
    env: process.env,
    timeout: 12 * 60 * 1000,
  });
  if ((gate.status ?? 1) !== 0) {
    console.error(`VIRALITY_PRE_PUBLISH_GATE_REFUSED ${basename(args.episode)}: nothing was uploaded. Fix the failed checks or answer bridge/out/2026-12-17-virality-open-questions-prompt.md.`);
    process.exit(1);
  }
}

// Dry-run, test clips and runs without an explicit episode keep one call.
if (args.dryRun || !args.episode || args.passthrough.includes("--allow-missing-verify")) {
  process.exit(runBroadcast(rawArgv));
}

const episode = basename(args.episode);
const platforms = args.platforms && args.platforms !== "all"
  ? args.platforms.split(",").map((item) => item.trim()).filter(Boolean)
  : [...ORDER];
const kinds = args.kinds
  ? args.kinds.split(",").map((item) => item.trim()).filter(Boolean)
  : ["short", "long"];
const queue = await readUploadQueue(ROOT);
const windowNow = resolveEpisodeWindow({ root: ROOT, ledger: { records: [] }, now: Date.now() });
const activeOwner = windowNow.active && windowNow.owner === episode;
const startedAt = activeOwner ? windowNow.windowStartedAt : new Date().toISOString();
const nextAllowedUtc = activeOwner ? windowNow.nextAllowedUtc : new Date(Date.now() + CADENCE_SLOT_MS).toISOString();
ensureWindowRecord({
  root: ROOT,
  episode,
  startedAt,
  nextAllowedUtc,
  queue,
  platforms,
  videos: kinds.map((kind) => ({ kind })),
  now: Date.now(),
});

const allRows = [];
const allLinks = [];
let childExit = 0;
let missingReport = false;
let lastReport = null;

for (const platform of platforms) {
  const record = readWindowRecord(ROOT);
  const runKinds = [];
  for (const kind of kinds) {
    const guard = guardWindowRow(record, episode, platform, kind);
    if (!guard.blocked) {
      runKinds.push(kind);
      continue;
    }
    if (guard.kind === "ALREADY_PUBLISHED") {
      allRows.push({
        platform, kind, ok: true, skipped: "ALREADY_PUBLISHED",
        id: guard.row.id, url: guard.row.url, detail: guard.detail,
      });
    } else {
      allRows.push({
        platform, kind, ok: false, skipped: "FAILED", state: "failed",
        reason: WINDOW_UPLOAD_UNRESOLVED, detail: guard.detail,
        nextAction: "needs a person: a prior upload attempt is unresolved; inspect the platform before any retry",
      });
    }
  }
  if (!runKinds.length) continue;

  for (const kind of runKinds) {
    setWindowRow({
      root: ROOT, episode, platform, kind, state: "uploading",
      detail: "upload attempt started", now: Date.now(),
    });
  }
  const childArgs = ["--episode", args.episode, "--platforms", platform, "--kinds", runKinds.join(",")];
  if (args.skip) childArgs.push("--skip", args.skip);
  for (const extra of args.passthrough) {
    if (extra === "--json" || extra === "--latest") continue;
    childArgs.push(extra);
  }
  const code = runBroadcast(childArgs);
  if (code !== 0) childExit = childExit || code;

  const report = readLastReport();
  if (report && report.episode === episode) {
    lastReport = report;
    const rows = (report.rows || []).filter((row) => row.platform === platform);
    applyBroadcastRowsToWindow({ root: ROOT, episode, rows, now: Date.now() });
    allRows.push(...rows);
    allLinks.push(...(report.links || []).filter((link) => link.platform === platform));
  } else {
    // No report: leave the rows in "uploading" so the next pass refuses a duplicate.
    missingReport = true;
    for (const kind of runKinds) {
      allRows.push({
        platform, kind, ok: false, skipped: "FAILED", state: "failed",
        reason: WINDOW_UPLOAD_UNRESOLVED,
        detail: "broadcast exited without a report; upload state is unresolved and needs a person",
        nextAction: "needs a person: inspect the platform before another attempt",
      });
    }
  }
}

finalizeWindowRecord({ root: ROOT, episode, now: Date.now() });
writeLastReport({
  episode,
  at: new Date().toISOString(),
  dryRun: false,
  ...(lastReport?.gate ? { gate: lastReport.gate } : {}),
  ...(lastReport?.warnings ? { warnings: lastReport.warnings } : {}),
  links: allLinks,
  rows: allRows,
});
const finalExit = publishWindowExitCode({ rows: allRows, childExit, missingReport });
const okRows = allRows.filter((row) => row.ok === true);
const failedRows = allRows.filter((row) => row.ok !== true && row.skipped !== "PLATFORM_LIMIT" && row.skipped !== "RETRY_CAP");
if (finalExit === 0 && okRows.length && failedRows.length) {
  console.log(`PUBLISH_WINDOW_PARTIAL_SUCCESS verified=${okRows.length} failed=${failedRows.map((row) => `${row.platform}:${row.kind}:${row.reason || "FAILED"}`).join(",")}`);
}
process.exit(finalExit);
