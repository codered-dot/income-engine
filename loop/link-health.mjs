/**
 * Daily link health: re-read every published link in the upload queue and
 * mark any link that no longer resolves as DEAD_LINK with the platform's
 * answer. It never deletes, replaces or re-uploads a video.
 *
 * The check is once per UTC day. loop/link-health.json stores lastRunDate,
 * counts and the per-link results. Run with --force to check again on the
 * same day, or --dry-run to check without writing the queue or state file.
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { Stop } from "./browser/session.mjs";
import { readBackPublished, readBackRumble, validatePublicUrl } from "./publish-readback.mjs";
import { readUploadQueue, withQueueLock, writeUploadQueue } from "./upload-queue.mjs";

export const LINK_HEALTH_FILE = "loop/link-health.json";
const ROOT = resolve(new URL("..", import.meta.url).pathname);
const BROWSER_UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const clean = (value) => String(value ?? "").trim();
const oneLine = (value, max = 400) => clean(value).replace(/\s+/g, " ").slice(0, max);

async function checkRumbleLink(item, { fetchImpl = fetch } = {}) {
  const id = clean(item.id);
  const publicUrl = validatePublicUrl("rumble", id, clean(item.url));
  const endpoint = `https://rumble.com/api/Media/oembed.json?url=${encodeURIComponent(publicUrl)}`;
  let res;
  try {
    res = await fetchImpl(endpoint, { headers: { "user-agent": BROWSER_UA, accept: "application/json" } });
  } catch (err) {
    throw new Stop("READBACK_FAILED", `rumble public oEmbed request failed: ${oneLine(err?.message || err, 240)}`);
  }
  const body = await res.text().catch(() => "");
  if (!res.ok) {
    throw new Stop("READBACK_NOT_PUBLIC", `rumble public oEmbed for ${publicUrl} -> HTTP ${res.status}: ${oneLine(body, 240)}`);
  }
  let json;
  try {
    json = JSON.parse(body);
  } catch {
    throw new Stop("READBACK_FAILED", `rumble public oEmbed returned non-JSON: ${oneLine(body, 160)}`);
  }
  const provider = clean(json?.provider_name).toLowerCase();
  const title = clean(json?.title);
  const author = clean(json?.author_name);
  if (!provider.includes("rumble")) {
    throw new Stop("READBACK_MISMATCH", `rumble public oEmbed provider is ${JSON.stringify(json?.provider_name || "")}`);
  }
  if (!title) throw new Stop("READBACK_NOT_PUBLIC", `rumble public oEmbed returned no title for ${publicUrl}`);
  return readBackRumble({
    id,
    url: publicUrl,
    publicCheck: {
      ok: true,
      id,
      url: publicUrl,
      title,
      state: "published",
      source: `rumble public oEmbed (${author || "author seen"})`,
    },
  });
}

/** Re-read one published queue link through the platform's public view. */
export async function checkPublishedLink(item, { fetchImpl = fetch } = {}) {
  const platform = clean(item?.platform);
  const id = clean(item?.id);
  const url = clean(item?.url);
  if (!platform || !id) {
    throw new Stop("DEAD_LINK", `${platform || "unknown"}: published queue item has no public video id`);
  }
  if (!url) {
    throw new Stop("DEAD_LINK", `${platform}: published queue item has no public url`);
  }
  if (platform === "rumble") return checkRumbleLink(item, { fetchImpl });
  if (platform === "dailymotion") {
    const canonical = validatePublicUrl("dailymotion", id, url);
    const rb = await readBackPublished("dailymotion", { id, fetchImpl });
    if (canonical !== rb.url) {
      throw new Stop("READBACK_MISMATCH", `dailymotion: queue url ${canonical} does not match public read-back ${rb.url}`);
    }
    return rb;
  }
  if (platform === "youtube") {
    const canonical = validatePublicUrl("youtube", id, url);
    const rb = await readBackPublished("youtube", { id, fetchImpl });
    if (canonical !== rb.url) {
      throw new Stop("READBACK_MISMATCH", `youtube: queue url ${canonical} does not match public read-back ${rb.url}`);
    }
    return rb;
  }
  if (platform === "tiktok") {
    const canonical = validatePublicUrl("tiktok", id, url);
    const rb = await readBackPublished("tiktok", { id, url: canonical, fetchImpl });
    if (canonical !== rb.url) {
      throw new Stop("READBACK_MISMATCH", `tiktok: queue url ${canonical} does not match public read-back ${rb.url}`);
    }
    return rb;
  }
  if (platform === "odysee") {
    return readBackPublished("odysee", { id, url, fetchImpl });
  }
  throw new Stop("READBACK_FAILED", `${platform}: no link-health check exists`);
}

function answerOf(err) {
  const reason = clean(err?.reason || err?.name);
  const message = oneLine(err?.message || err, 600);
  return reason ? `${reason}: ${message}` : message;
}

/** Queue items that hold a published link to check. */
export function linkHealthTargets(queue) {
  return Object.entries(queue?.items || {}).filter(([, item]) =>
    item && item.scope === "video" && (item.state === "uploaded" || item.reason === "DEAD_LINK"),
  );
}

export async function runLinkHealth({
  root = ROOT,
  now = Date.now(),
  fetchImpl = fetch,
  force = false,
  dryRun = false,
  log = () => {},
} = {}) {
  const checkedAt = new Date(now).toISOString();
  const date = checkedAt.slice(0, 10);
  const statePath = join(root, LINK_HEALTH_FILE);
  let prior = null;
  if (existsSync(statePath)) {
    try {
      prior = JSON.parse(await readFile(statePath, "utf8"));
    } catch {
      prior = null;
    }
  }
  if (!force && prior?.lastRunDate === date) {
    log(`LINK_HEALTH_SKIP ${date}: already checked today (${prior.checkedAt || "earlier"})`);
    return {
      skipped: true,
      reason: "ALREADY_CHECKED_TODAY",
      date,
      lastRunDate: prior.lastRunDate,
      checkedAt: prior.checkedAt || null,
      total: prior.total || 0,
      live: prior.live || 0,
      dead: prior.dead || 0,
    };
  }

  const queue = await readUploadQueue(root);
  const targets = linkHealthTargets(queue);
  const results = [];
  for (const [key, item] of targets) {
    let result;
    try {
      const rb = await checkPublishedLink(item, { fetchImpl });
      result = {
        key,
        episode: item.episode,
        platform: item.platform,
        kind: item.kind,
        id: item.id || rb.id || null,
        url: rb.url || item.url || null,
        state: "LIVE",
        source: rb.source || "read-back passed",
        answer: rb.source || "read-back passed",
      };
    } catch (err) {
      result = {
        key,
        episode: item.episode,
        platform: item.platform,
        kind: item.kind,
        id: item.id || null,
        url: item.url || null,
        state: "DEAD_LINK",
        source: null,
        answer: answerOf(err),
      };
    }
    results.push(result);
    if (result.state === "LIVE") {
      log(`LINK_OK ${result.platform} ${result.kind} ${result.id || "-"} ${result.url || "-"} ${result.source}`);
    } else {
      log(`LINK_DEAD ${result.platform} ${result.kind} ${result.id || "-"} ${result.url || "-"} ${answerOf({ message: result.answer })}`);
    }
  }

  const summary = {
    lastRunDate: date,
    checkedAt,
    total: results.length,
    live: results.filter((row) => row.state === "LIVE").length,
    dead: results.filter((row) => row.state === "DEAD_LINK").length,
    results,
  };
  if (dryRun) return { skipped: false, dryRun: true, ...summary };

  const byKey = new Map(results.map((row) => [row.key, row]));
  await withQueueLock(root, async () => {
    const latest = await readUploadQueue(root);
    let changed = false;
    for (const [key, result] of byKey) {
      const item = latest.items[key];
      if (!item) continue;
      if (result.state === "LIVE") {
        const wasDead = item.state === "failed" && item.reason === "DEAD_LINK";
        item.linkHealth = { state: "LIVE", checkedAt, source: result.source, url: result.url || item.url || null };
        if (wasDead) {
          item.state = "uploaded";
          item.reason = null;
          item.detail = `link health: LIVE; ${result.source}`;
          item.needsHuman = false;
          item.nextAction = null;
        }
        item.updatedAt = checkedAt;
      } else {
        // Keep the id, url, uploadedAt, sha256 and neverReupload flag. The link
        // is marked dead for a person; nothing is deleted or re-uploaded.
        item.state = "failed";
        item.reason = "DEAD_LINK";
        item.detail = `link health: DEAD_LINK; ${item.platform} answer: ${result.answer}`;
        item.needsHuman = true;
        item.nextAction = "link no longer resolves; do not delete or re-upload automatically; inspect the platform answer";
        item.linkHealth = { state: "DEAD_LINK", checkedAt, answer: result.answer, url: item.url || null };
        item.updatedAt = checkedAt;
      }
      changed = true;
    }
    if (changed) {
      latest.updated_at = checkedAt;
      await writeUploadQueue(root, latest);
    }
  }, { now });

  await mkdir(dirname(statePath), { recursive: true });
  await writeFile(statePath, `${JSON.stringify(summary, null, 2)}\n`);
  return { skipped: false, ...summary };
}

function parseArgs(argv) {
  const out = { force: false, dryRun: false, json: false, now: Date.now() };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => argv[++i] || "";
    if (arg === "--force") out.force = true;
    else if (arg === "--dry-run") out.dryRun = true;
    else if (arg === "--json") out.json = true;
    else if (arg === "--now") out.now = Date.parse(next());
    else if (arg.startsWith("--now=")) out.now = Date.parse(arg.slice(6));
  }
  if (!Number.isFinite(out.now)) out.now = Date.now();
  return out;
}

async function cliMain() {
  const args = parseArgs(process.argv.slice(2));
  const summary = await runLinkHealth({
    root: ROOT,
    now: args.now,
    force: args.force,
    dryRun: args.dryRun,
    log: (line) => console.log(line),
  });
  if (args.json) {
    console.log(JSON.stringify(summary, null, 2));
  } else if (summary.skipped) {
    console.log(`LINK_HEALTH_DONE day=${summary.date} skipped=ALREADY_CHECKED_TODAY live=${summary.live} dead=${summary.dead}`);
  } else {
    console.log(`LINK_HEALTH_DONE day=${summary.lastRunDate} live=${summary.live} dead=${summary.dead}${summary.dryRun ? " dry_run=true" : ""}`);
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (isMain) {
  cliMain().catch((err) => {
    console.error(`LINK_HEALTH_FAILED ${err?.stack || err}`);
    process.exit(2);
  });
}
