#!/usr/bin/env node
/**
 * Post-window public-link readback.
 *
 * Runs right after the automatic loop. It reads the completed window outcomes
 * from loop/window-record.json and loop/upload-queue.json and records, for each
 * of the eight non-Dailymotion video rows (youtube/rumble/tiktok/odysee x
 * short/long), whether a public link came back.
 *
 * A row passes only when:
 *   - the upload state is uploaded / already_published; and
 *   - it carries an id and a public URL that passes the platform URL rules in
 *     loop/publish-readback.mjs (partner/media URLs do not pass).
 *
 * Any missing link, state other than uploaded, or invalid URL is listed in
 * misses and makes the command exit 1. The report is written to
 * loop/window-readback.json and merged by episode, so an earlier window's
 * record stays in the file.
 *
 * Dailymotion is not checked or changed here: it stays paused and untouched.
 *
 *   node loop/window-readback.mjs [--episode <id>] [--dry-run] [--now <iso>] [--out <path>]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { validatePublicUrl } from "./publish-readback.mjs";
import { readUploadQueue } from "./upload-queue.mjs";
import { readWindowRecord } from "./window-record.mjs";

export const WINDOW_READBACK_FILE = "loop/window-readback.json";
export const READBACK_PLATFORMS = ["youtube", "rumble", "tiktok", "odysee"];
export const READBACK_KINDS = ["short", "long"];

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const clean = (value, max = 1200) => {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text ? text.slice(0, max) : null;
};

function publicLinkProblem(platform, id, url) {
  const videoId = clean(id) || "";
  const address = clean(url) || "";
  if (!videoId) return "NO_ID";
  if (!address) return "NO_PUBLIC_URL";
  try {
    validatePublicUrl(platform, videoId, address);
    return null;
  } catch (err) {
    return `INVALID_PUBLIC_URL: ${clean(err?.message || err, 300) || "rejected"}`;
  }
}

function readExisting(root) {
  const path = join(root, WINDOW_READBACK_FILE);
  if (!existsSync(path)) return { version: 1, updatedAt: null, windows: {} };
  try {
    const raw = JSON.parse(readFileSync(path, "utf8"));
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { version: 1, updatedAt: null, windows: {} };
    return {
      version: 1,
      updatedAt: raw.updatedAt || null,
      windows: raw.windows && typeof raw.windows === "object" && !Array.isArray(raw.windows) ? raw.windows : {},
    };
  } catch {
    return { version: 1, updatedAt: null, windows: {} };
  }
}

/**
 * Pure-ish builder: reads the queue and window record under root and returns
 * the readback report for the named episodes. It writes no files and makes no
 * network requests.
 */
export async function buildWindowReadback({ root = ROOT, episodes = [], now = Date.now() } = {}) {
  const queue = await readUploadQueue(root);
  const record = readWindowRecord(root);
  const checkedAt = new Date(now).toISOString();
  const result = { version: 1, updatedAt: checkedAt, windows: {} };

  for (const episode of episodes) {
    const win = record.windows?.[episode] || null;
    const rows = {};
    const misses = [];
    for (const platform of READBACK_PLATFORMS) {
      for (const kind of READBACK_KINDS) {
        const key = `${platform}|${kind}`;
        const q = queue.items?.[`${episode}|${platform}|${kind}`] || null;
        const w = win?.rows?.[key] || null;
        const queueState = q?.state || null;
        const windowState = w?.state || null;
        const state = windowState || queueState || "missing";
        const uploaded =
          queueState === "uploaded" ||
          windowState === "uploaded" ||
          windowState === "already_published";
        const id = clean(q?.id || w?.id, 200);
        const url = clean(q?.url || w?.url, 600);
        const linkProblem = uploaded ? publicLinkProblem(platform, id, url) : null;
        const source = [queueState === "uploaded" ? "queue" : null, windowState === "uploaded" || windowState === "already_published" ? "window-record" : null]
          .filter(Boolean)
          .join("+") || null;
        const reason = !uploaded
          ? clean(w?.reason || q?.reason || `STATE_${String(state).toUpperCase()}`, 300)
          : linkProblem;
        const publicLink = Boolean(uploaded && !linkProblem);
        const row = {
          platform,
          kind,
          state,
          queueState,
          windowState,
          uploaded,
          publicLink,
          linkCameBack: publicLink,
          id: id || null,
          url: url || null,
          linkSource: source,
          reason: publicLink ? null : reason,
          detail: clean(w?.detail || q?.detail, 500),
          queueReadBack: q?.readBack === true,
          queueNeedsHuman: q?.needsHuman === true,
        };
        rows[key] = row;
        if (!publicLink) misses.push(key);
      }
    }
    const linksBack = Object.values(rows).filter((row) => row.publicLink).length;
    result.windows[episode] = {
      episode,
      checkedAt,
      windowRecordExists: Boolean(win),
      windowStatus: win?.status || null,
      nextAllowedUtc: win?.nextAllowedUtc || null,
      expectedRows: READBACK_PLATFORMS.length * READBACK_KINDS.length,
      linksBack,
      missingLinks: misses.length,
      complete: misses.length === 0,
      rows,
      misses,
    };
  }
  return result;
}

/** Add one episode's fresh readback while keeping earlier episodes' records. */
export function mergeWindowReadback(existing, fresh) {
  const base = existing && typeof existing === "object" ? existing : { version: 1, updatedAt: null, windows: {} };
  const merged = {
    version: 1,
    updatedAt: fresh?.updatedAt || new Date().toISOString(),
    windows: {
      ...(base.windows && typeof base.windows === "object" && !Array.isArray(base.windows) ? base.windows : {}),
      ...(fresh?.windows || {}),
    },
  };
  return merged;
}

function parseArgs(argv) {
  const out = { episode: "", dryRun: false, nowMs: null, out: "", root: "" };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--episode" || arg === "-e") out.episode = argv[++i] || "";
    else if (arg.startsWith("--episode=")) out.episode = arg.slice(10);
    else if (arg === "--dry-run") out.dryRun = true;
    else if (arg === "--now") out.nowMs = Date.parse(argv[++i] || "");
    else if (arg.startsWith("--now=")) out.nowMs = Date.parse(arg.slice(6));
    else if (arg === "--out") out.out = argv[++i] || "";
    else if (arg.startsWith("--out=")) out.out = arg.slice(6);
    else if (arg === "--root") out.root = argv[++i] || "";
    else if (arg.startsWith("--root=")) out.root = arg.slice(7);
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const root = args.root ? resolve(args.root) : ROOT;
  const record = readWindowRecord(root);
  let episodes = [];
  if (args.episode) {
    episodes = [args.episode];
  } else if (record.currentEpisode) {
    episodes = [record.currentEpisode];
  } else {
    const keys = Object.keys(record.windows || {});
    if (keys.length) episodes = [keys[keys.length - 1]];
  }
  const now = Number.isFinite(args.nowMs) ? args.nowMs : Date.now();
  if (!episodes.length) {
    console.log("WINDOW_READBACK_SKIP no loop/window-record.json; nothing to read back yet");
    process.exit(0);
  }

  const fresh = await buildWindowReadback({ root, episodes, now });
  const existing = readExisting(root);
  const merged = mergeWindowReadback(existing, fresh);
  const target = args.out ? resolve(root, args.out) : join(root, WINDOW_READBACK_FILE);

  if (args.dryRun) {
    console.log(JSON.stringify(merged, null, 2));
  } else {
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, `${JSON.stringify(merged, null, 2)}\n`);
    console.log(`WINDOW_READBACK_WRITE ${target}`);
  }

  let missing = 0;
  const summaryLog = args.dryRun ? console.error : console.log;
  for (const episode of episodes) {
    const win = fresh.windows[episode];
    missing += win.missingLinks;
    summaryLog(
      `WINDOW_READBACK ${episode} linksBack=${win.linksBack}/${win.expectedRows} missing=${win.missingLinks}${win.misses.length ? ` misses=${win.misses.join(",")}` : ""}`,
    );
  }
  process.exit(missing > 0 ? 1 : 0);
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (isMain) {
  main().catch((err) => {
    console.error("WINDOW_READBACK_FAILED", String(err?.message || err).slice(0, 500));
    process.exit(2);
  });
}
