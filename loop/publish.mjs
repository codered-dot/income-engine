/**
 * CodeRed publish loop.
 * One run = one pass over queue.json. Publishes at most one asset per enabled
 * platform, records each success in ledger.json, prints a short report.
 *
 * It refuses to run unless GATE_REPORT points at a gate report whose verdict is
 * PASS for this episode, it touches only the row that gate produced, and it
 * exits non-zero when an upload failed or when nothing uploaded.
 *
 * Only the short is published. A long row and a long file stay on disk: on a
 * small channel four long videos at 0-1 views spend the upload allowance and
 * give a stranger nothing. LOOP_ALLOW_LONG=1 is the only way back.
 *
 * Every upload carries a receipt: query, demand evidence, title, duration, file
 * hash and uploads in the last 24 hours. It is printed before the bytes move
 * and stored in loop/publish-log.jsonl, one JSON line per video.
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { appendReceipt, buildReceipt, receiptText, titleProblem, uploadsInLast24h } from "./receipt.mjs";

const QUEUE = new URL("./queue.json", import.meta.url);
const LEDGER = new URL("./ledger.json", import.meta.url);
const PLATFORM_STATE = new URL("./platforms.json", import.meta.url);
const PUBLISH_LOG = new URL("./publish-log.jsonl", import.meta.url);
const MAX_STRIKES = 3;

// Long videos at 0-1 views spend the upload allowance and give a stranger
// nothing, so only the short is published. The long is still rendered and kept.
const LONG_PAUSED = process.env.LOOP_ALLOW_LONG !== "1";

const platforms = (process.env.LOOP_PLATFORMS || "youtube")
  .split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
const dryRun = process.env.LOOP_DRY_RUN === "1";
const maxUploads = Number(process.env.LOOP_MAX_UPLOADS || "1") || 1;

const readJson = async (url, fallback) => (existsSync(url) ? JSON.parse(await readFile(url, "utf8")) : fallback);

// The gate report for this episode is the only permission to upload. A missing
// report, or one that does not say PASS, stops the run before it touches a row.
const gateReportPath = process.env.GATE_REPORT || "";
let gateReport = null;
if (gateReportPath && existsSync(gateReportPath)) {
  try {
    gateReport = JSON.parse(await readFile(gateReportPath, "utf8"));
  } catch {
    gateReport = null;
  }
}
if (!gateReport || gateReport.gate !== "PASS" || !gateReport.item) {
  console.log(JSON.stringify({
    refused: "NO_GATE_PASS",
    gateReportPath,
    message: "publish runs only on a gate PASS for this episode; no gate report, or it did not pass",
    report: gateReport,
  }, null, 2));
  process.exit(3);
}

const queue = await readJson(QUEUE, { items: [] });
const ledger = await readJson(LEDGER, { records: [] });
const platformState = await readJson(PLATFORM_STATE, { version: 1, platforms: {} });
platformState.platforms = platformState.platforms || {};

// Three failures in a row switch one platform off. The rest keep running.
const stateOf = (name) => {
  platformState.platforms[name] = platformState.platforms[name] || {
    enabled: true,
    strikes: 0,
    lastError: null,
    lastOkAt: null,
    disabledAt: null,
    disabledReason: null,
  };
  return platformState.platforms[name];
};

// Some asset hosts close the connection for the default undici user agent.
const UA = "CodeRed-publish-loop/1.0";

const hashOf = async (url) => {
  let res;
  try {
    res = await fetch(url, { headers: { "user-agent": UA } });
  } catch (err) {
    throw new Error(`fetch ${url} -> ${err.cause?.message || err.message}`);
  }
  if (!res.ok) throw new Error(`fetch ${url} -> ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  return { sha256: createHash("sha256").update(buf).digest("hex"), buf };
};

const alreadyPublished = (sha256, platform) =>
  ledger.records.some((r) => r.sha256 === sha256 && r.platform === platform && r.ok);

async function youtubeAccessToken() {
  const { YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, YOUTUBE_REFRESH_TOKEN } = process.env;
  if (!YOUTUBE_CLIENT_ID || !YOUTUBE_CLIENT_SECRET || !YOUTUBE_REFRESH_TOKEN) {
    throw new Error("MISSING_SECRET:YOUTUBE_CLIENT_ID|YOUTUBE_CLIENT_SECRET|YOUTUBE_REFRESH_TOKEN");
  }
  const body = new URLSearchParams({
    client_id: YOUTUBE_CLIENT_ID,
    client_secret: YOUTUBE_CLIENT_SECRET,
    refresh_token: YOUTUBE_REFRESH_TOKEN,
    grant_type: "refresh_token",
  });
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  const json = await res.json();
  if (!res.ok || !json.access_token) throw new Error(`youtube token: ${JSON.stringify(json).slice(0, 200)}`);
  return json.access_token;
}

async function publishYouTube(item, buf) {
  const token = await youtubeAccessToken();
  const meta = {
    snippet: {
      title: item.title.slice(0, 100),
      description: item.description.slice(0, 5000),
      tags: (item.tags || []).slice(0, 30),
      categoryId: item.categoryId || "28",
      defaultLanguage: item.language || "en",
    },
    status: {
      privacyStatus: item.privacy || "public",
      selfDeclaredMadeForKids: false,
      license: "youtube",
    },
  };
  const init = await fetch(
    "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json; charset=utf-8",
        "x-upload-content-type": "video/mp4",
        "x-upload-content-length": String(buf.length),
      },
      body: JSON.stringify(meta),
    },
  );
  if (!init.ok) throw new Error(`youtube init ${init.status}: ${(await init.text()).slice(0, 200)}`);
  const location = init.headers.get("location");
  if (!location) throw new Error("youtube init: no upload location");
  if (dryRun) return { id: "DRY_RUN", url: "DRY_RUN" };

  const put = await fetch(location, {
    method: "PUT",
    headers: { "content-type": "video/mp4", "content-length": String(buf.length) },
    body: buf,
  });
  const out = await put.json().catch(() => ({}));
  if (!put.ok) throw new Error(`youtube upload ${put.status}: ${JSON.stringify(out).slice(0, 200)}`);
  return { id: out.id, url: `https://www.youtube.com/watch?v=${out.id}` };
}

const adapters = { youtube: publishYouTube };
const report = [];
let uploads = 0;
let failures = 0;

for (const item of queue.items || []) {
  if (uploads >= maxUploads) break;
  if (item.status !== "ready") continue;
  // Only the row this gate produced. A row from an earlier episode is left alone.
  if (item.id !== gateReport.item) { report.push({ item: item.id, skipped: "NOT_THIS_EPISODE" }); continue; }
  if (item.licences !== "cleared") { report.push({ item: item.id, skipped: "LICENCES_PENDING" }); continue; }
  if (item.kind === "long" && LONG_PAUSED) { report.push({ item: item.id, skipped: "LONG_PAUSED" }); continue; }
  let file;
  try {
    // The gate can queue the rendered file by path: a path is not a URL, so the
    // file is read here and hashed here. The sha256 guard is the same either way.
    if (item.localAsset && existsSync(item.localAsset)) {
      const buf = await readFile(item.localAsset);
      file = { sha256: createHash("sha256").update(buf).digest("hex"), buf };
    } else {
      file = await hashOf(item.assetUrl);
    }
  } catch (err) { failures += 1; report.push({ item: item.id, error: String(err.message || err) }); continue; }
  for (const platform of platforms) {
    if (uploads >= maxUploads) break;
    const adapter = adapters[platform];
    if (!adapter) { report.push({ item: item.id, platform, skipped: "NO_ADAPTER" }); continue; }
    const state = stateOf(platform);
    if (!state.enabled) {
      report.push({ item: item.id, platform, skipped: "PLATFORM_DISABLED", reason: state.disabledReason });
      continue;
    }
    if (alreadyPublished(file.sha256, platform)) { report.push({ item: item.id, platform, skipped: "ALREADY_PUBLISHED" }); continue; }
    // Two uploads a day, and that is a hard ceiling, not a hope. The rail was
    // meant to publish at 06:00 and 18:00 UTC; a third episode still went out at
    // 15:13 because a second run in the same window did not look at the ledger.
    // A burst of uploads is what a spam filter notices first, so the count is
    // read from the ledger before anything is uploaded.
    // Counted by calendar day in UTC, not by a rolling 24 hours: a rolling
    // window would block the evening upload whenever the morning one plus the
    // random start delay pushed the previous evening's upload inside it.
    const cap = Number(process.env.LOOP_MAX_PER_DAY || 2) || 2;
    const today = new Date().toISOString().slice(0, 10);
    const todayCount = (ledger.records || []).filter((row) => row.ok && row.platform === platform
      && String(row.at || "").slice(0, 10) === today).length;
    if (todayCount >= cap) {
      report.push({ item: item.id, platform, skipped: "DAILY_CAP_REACHED", uploadsToday: todayCount, cap });
      continue;
    }
    // Same subject twice is a duplicate to a viewer even when the bytes differ.
    // The beehive episode went out twice today because a crash after the upload
    // looked like a failure, and a second Short on one subject is exactly the
    // pattern that made the feed stop testing this channel.
    const repeated = ledger.records.find((r) => r.ok && r.platform === platform && r.query === receipt.query
      && Date.now() - Date.parse(r.at || 0) < 14 * 24 * 60 * 60 * 1000);
    if (repeated) { report.push({ item: item.id, platform, skipped: "SUBJECT_ALREADY_PUBLISHED", seen: repeated.url }); continue; }

    // The receipt comes before the bytes. One missing line and nothing moves.
    let receipt;
    try {
      receipt = buildReceipt({
        platform,
        kind: item.kind || "short",
        item: item.id,
        query: item.query,
        demand: item.demand,
        evidence: item.evidence,
        title: item.title,
        duration: Number(item.duration || 0),
        sha256: file.sha256,
        bytes: file.buf.length,
        uploads24h: uploadsInLast24h(ledger, platform),
      });
    } catch (err) {
      report.push({ item: item.id, platform, skipped: "RECEIPT_INCOMPLETE", missing: err.missing || [] });
      continue;
    }
    const weak = titleProblem(receipt.title, receipt.query);
    if (weak) { report.push({ item: item.id, platform, skipped: "TITLE_WEAK", detail: weak }); continue; }
    console.log(receiptText(receipt));

    try {
      const res = await adapter(item, file.buf);
      const at = new Date().toISOString();
      ledger.records.push({
        sha256: file.sha256, platform, item: item.id, id: res.id, url: res.url, at, ok: true, dryRun,
        query: receipt.query, duration: receipt.duration, title: receipt.title,
      });
      await appendReceipt(PUBLISH_LOG, { ...receipt, at, id: res.id, url: res.url, ok: true });
      report.push({ item: item.id, platform, ok: true, url: res.url });
      state.strikes = 0;
      state.lastOkAt = at;
      state.lastError = null;
      uploads += 1;
    } catch (err) {
      const message = String(err.message || err).slice(0, 300);
      const state = stateOf(platform);
      // The daily upload cap is a wait, not a fault. Three of them in a row
      // would switch the platform off for good, so it costs no strike at all.
      const quota = /exceeded the number of videos|uploadLimitExceeded|quotaExceeded/i.test(message);
      if (!quota) state.strikes = (state.strikes || 0) + 1;
      state.lastError = message;
      failures += 1;
      if (!quota && state.strikes >= MAX_STRIKES) {
        state.enabled = false;
        state.disabledAt = new Date().toISOString();
        state.disabledReason = `${MAX_STRIKES} failures in a row: ${message}`;
      }
      report.push({ item: item.id, platform, ok: false, error: message, quota, strikes: state.strikes, disabled: !state.enabled });
    }
  }
}

ledger.updatedAt = new Date().toISOString();
await writeFile(LEDGER, JSON.stringify(ledger, null, 2) + "\n");
platformState.updatedAt = ledger.updatedAt;
await writeFile(PLATFORM_STATE, JSON.stringify(platformState, null, 2) + "\n");
console.log(JSON.stringify({ at: ledger.updatedAt, platforms, dryRun, uploads, failures, report }, null, 2));

if (failures > 0) {
  for (const row of report.filter((r) => r.ok === false)) console.error(`upload failed: ${row.item} ${row.error}`);
  process.exit(1);
}
if (uploads === 0) {
  console.error(`uploads: 0. The gate passed for ${gateReport.item}, but no upload happened.`);
  process.exit(2);
}
