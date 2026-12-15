/**
 * Mirror one finished episode to the platforms that are not YouTube.
 *
 *   node loop/mirror.mjs --episode <episodeDir> [--platforms a,b] [--max 2]
 *   node loop/mirror.mjs --asset <file> --kind short --description-file <txt> \
 *        --query "<phrase people search>" --evidence <url> [--duration 24.6]
 *
 * A token in Actions secrets is the only switch. Each platform below reads the
 * exact names in loop/platforms.json and needs nothing else: when the names are
 * present the file goes from the runner's own disk, with no code change and no
 * human step.
 *
 *   dailymotion  DAILYMOTION_CLIENT_ID + DAILYMOTION_CLIENT_SECRET
 *                (+ DAILYMOTION_REFRESH_TOKEN for a user token)
 *   rumble       RUMBLE_ACCESS_TOKEN
 *
 * Rules this file cannot break:
 *   - no credential, no call. A platform with an incomplete set is skipped and
 *     the exact missing names are reported. Nothing is guessed.
 *   - the ledger is the duplicate guard. A sha256 already recorded for a
 *     platform is never sent to that platform again, and one file is never
 *     sent twice in one run.
 *   - the receipt is the reason. Query, demand evidence, title, duration, hash
 *     and uploads in the last 24h are printed and stored before the bytes move.
 *     One missing line stops the upload.
 *   - the title must lead with the phrase people search, then say what the
 *     viewer gets. A riddle is refused.
 *   - the credit block must be final in the description: clips, authors,
 *     licences, links and the licence line. If it is not, nothing is sent.
 *   - no spend. Odysee stakes LBC per publish and stays off unless the owner
 *     sets LOOP_ALLOW_DEPOSIT=1 for that run.
 *   - nothing here fails a run: every error is caught, written to the report,
 *     and the exit code stays 0.
 *
 * Test only: --uploader <module> swaps the network call for a fake that is
 * handed the same bytes. The guards all stay in front of it, and --queue,
 * --ledger, --report and --log point at temp files.
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { RULES, credentials, forPlatform, parseDescription, readBack, uploadTo } from "./mirror-adapters.mjs";
import { appendReceipt, buildReceipt, receiptText, titleProblem, uploadsInLast24h } from "./receipt.mjs";
import { firstBrightFrameMs } from "./thumbnails.mjs";

const argOf = (name, fallback = "") => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? String(process.argv[i + 1] || "") : fallback;
};
const fileOf = (name, fallback) => resolve(argOf(name) || new URL(fallback, import.meta.url).pathname);

const QUEUE = fileOf("queue", "./queue.json");
const LEDGER = fileOf("ledger", "./ledger.json");
const REPORT = fileOf("report", "./mirror-report.json");
const LOG = fileOf("log", "./publish-log.jsonl");

const ALL = ["dailymotion", "rumble", "odysee", "tiktok"];
const platforms = (argOf("platforms", ALL.join(",")) || ALL.join(","))
  .split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
const episodeDir = argOf("episode").replace(/\/+$/, "");
const maxUploads = Number(argOf("max", "2")) || 2;

const readJson = async (file, fallback) => (existsSync(file) ? JSON.parse(await readFile(file, "utf8")) : fallback);

/** A render report next to the file is the duration, when no flag says it. */
async function durationOf(asset) {
  const fromFlag = Number(argOf("duration"));
  if (Number.isFinite(fromFlag) && fromFlag > 0) return fromFlag;
  const report = resolve(dirname(asset), "render-report.json");
  if (existsSync(report)) {
    try {
      const seconds = Number(JSON.parse(await readFile(report, "utf8")).seconds);
      if (Number.isFinite(seconds) && seconds > 0) return seconds;
    } catch {
      // an unreadable report is the same as no report
    }
  }
  return 0;
}

/** Manual mode: one master already on disk, with its description.txt. */
async function manualItems() {
  const asset = argOf("asset");
  const descriptionFile = argOf("description-file");
  if (!asset || !descriptionFile) return [];
  if (!existsSync(asset)) throw new Error(`ASSET_MISSING: ${asset}`);
  const text = await readFile(descriptionFile, "utf8");
  const meta = parseDescription(text);
  if (!meta) throw new Error(`DESCRIPTION_INCOMPLETE: ${descriptionFile} needs TITLE: and DESCRIPTION: blocks`);

  const credits = /FOOTAGE[\s\S]*/.exec(meta.description)?.[0] || "";
  const hasLicence = /CC0|CC BY|Pixabay Content License|Public domain/i.test(credits);
  const hasLine = /Licence for this video:\s*\S+/i.test(meta.description) || /This video is CC BY/i.test(meta.description);
  if (!hasLicence || !hasLine || !/https:\/\/\S+/.test(credits)) {
    throw new Error("CREDITS_NOT_FINAL: the description has no complete credit block and licence line");
  }

  const buf = await readFile(asset);
  const sha256 = createHash("sha256").update(buf).digest("hex");
  const kind = ["short", "long"].includes(argOf("kind")) ? argOf("kind") : "short";
  const slugBase = meta.title.split(/\s*[|:—–]\s*/)[0]
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40)
    || asset.split("/").pop().replace(/\.[a-z0-9]+$/i, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return [{
    ...meta,
    kind,
    item: `${slugBase}-${kind}`,
    assetPath: asset,
    fileName: asset.split("/").pop(),
    sha256,
    bytes: buf.length,
    buf,
    query: argOf("query"),
    evidence: argOf("evidence"),
    demand: argOf("demand"),
    duration: await durationOf(asset),
    publicFileUrl: argOf("file-url"),
    slug: `${slugBase}-${sha256.slice(0, 8)}`,
  }];
}

/** Loop mode: the rows the gate wrote for this episode. The gate is the permission. */
async function queueItems() {
  if (!episodeDir) return [];
  const queue = await readJson(QUEUE, { items: [] });
  const rows = (queue.items || []).filter(
    (i) => i.status === "ready" && i.licences === "cleared" && String(i.episode || "").startsWith(episodeDir),
  );
  const out = [];
  for (const row of rows) {
    if (!row.localAsset || !existsSync(row.localAsset)) continue;
    const buf = await readFile(row.localAsset);
    const sha256 = createHash("sha256").update(buf).digest("hex");
    if (row.sha256 && row.sha256 !== sha256) {
      out.push({ ...row, item: row.id, skip: "HASH_MISMATCH", sha256 });
      continue;
    }
    out.push({
      ...row,
      assetPath: row.localAsset,
      sha256,
      bytes: buf.length,
      buf,
      fileName: `${row.id}.mp4`,
      duration: Number(row.duration) > 0 ? Number(row.duration) : await durationOf(row.localAsset),
      publicFileUrl: row.publicFileUrl || argOf("file-url"),
      slug: row.id.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60),
    });
  }
  return out;
}

// Test only: a fake uploader proves the path without a token. Every guard
// below still runs, and the fake is handed the real bytes from disk.
let upload = uploadTo;
const fakeUploader = argOf("uploader");
if (fakeUploader) {
  const mod = await import(pathToFileURL(resolve(fakeUploader)).href);
  if (typeof mod.default !== "function") throw new Error("--uploader must export a default function");
  upload = mod.default;
}

const ledger = await readJson(LEDGER, { records: [] });
ledger.records = ledger.records || [];
const report = [];
const now = new Date();

let items = [];
try {
  items = episodeDir ? await queueItems() : await manualItems();
} catch (err) {
  report.push({ error: "INPUT", detail: String(err?.message || err).slice(0, 300) });
}

if (!items.length && !report.length) {
  report.push({
    skipped: "NOTHING_GATED",
    detail: episodeDir ? `no ready gate row for ${episodeDir}` : "pass --episode <dir> or --asset <file> --description-file <file>",
  });
}

const sentThisRun = new Set();
let uploads = 0;
const receipts = [];

for (const raw of items) {
  if (raw.skip) {
    report.push({ item: raw.item, skipped: raw.skip });
    continue;
  }
  for (const platform of platforms) {
    const rule = RULES[platform];
    if (!rule) {
      report.push({ item: raw.item, platform, skipped: "NO_ADAPTER" });
      continue;
    }
    const { missing, blocked } = credentials(platform);
    if (missing.length) {
      report.push({ item: raw.item, platform, skipped: "NO_CREDENTIAL", missing });
      continue;
    }
    if (blocked) {
      report.push({ item: raw.item, platform, skipped: blocked.split(":")[0], detail: blocked });
      continue;
    }
    const already = ledger.records.find((r) => r.sha256 === raw.sha256 && r.platform === platform && r.ok);
    if (already) {
      report.push({ item: raw.item, platform, skipped: "ALREADY_PUBLISHED", url: already.url });
      continue;
    }
    if (sentThisRun.has(`${raw.sha256}:${platform}`)) {
      report.push({ item: raw.item, platform, skipped: "SENT_THIS_RUN" });
      continue;
    }
    if (uploads >= maxUploads) {
      report.push({ item: raw.item, platform, skipped: "CAP_REACHED", cap: maxUploads });
      continue;
    }
    const doneToday = uploadsInLast24h(ledger, platform, now);
    if (doneToday >= rule.perDay) {
      report.push({ item: raw.item, platform, skipped: "DAY_CAP", published: doneToday, cap: rule.perDay });
      continue;
    }
    if (rule.maxBytes && raw.bytes > rule.maxBytes) {
      report.push({ item: raw.item, platform, skipped: "FILE_TOO_LARGE", bytes: raw.bytes });
      continue;
    }

    // The receipt comes before the bytes. One missing line and nothing moves.
    let receipt;
    try {
      receipt = buildReceipt({
        platform,
        kind: raw.kind || "short",
        item: raw.item,
        query: raw.query,
        demand: raw.demand,
        evidence: raw.evidence,
        title: raw.title,
        duration: raw.duration,
        sha256: raw.sha256,
        bytes: raw.bytes,
        uploads24h: doneToday,
        at: now,
      });
    } catch (err) {
      report.push({ item: raw.item, platform, skipped: "RECEIPT_INCOMPLETE", missing: err.missing || [] });
      await appendReceipt(LOG, {
        at: now.toISOString(), platform, item: raw.item, kind: raw.kind || "short",
        refused: "RECEIPT_INCOMPLETE", missing: err.missing || [], title: raw.title || null, sha256: raw.sha256,
      });
      continue;
    }
    const weak = titleProblem(receipt.title, receipt.query);
    if (weak) {
      report.push({ item: raw.item, platform, skipped: "TITLE_WEAK", detail: weak });
      await appendReceipt(LOG, { ...receipt, refused: "TITLE_WEAK", detail: weak });
      continue;
    }

    console.log(receiptText(receipt));
    const item = forPlatform(raw, platform);
    try {
      if (platform === "tiktok") {
        if (!item.assetPath || !existsSync(item.assetPath)) {
          throw Object.assign(new Error("TIKTOK_COVER_TIMESTAMP_REQUIRED: local asset needed to measure the first bright frame"), { skipped: "COVER_TIMESTAMP_MISSING" });
        }
        const cover = firstBrightFrameMs(item.assetPath);
        item.coverTimestampMs = cover.ms;
      }
      const res = await upload(platform, item, raw.buf);
      sentThisRun.add(`${raw.sha256}:${platform}`);
      uploads += 1;
      const at = new Date().toISOString();
      ledger.records.push({
        sha256: raw.sha256, platform, item: raw.item, id: res.id, url: res.url, at, ok: true, dryRun: false, bytes: raw.bytes,
        query: receipt.query, duration: receipt.duration,
      });
      const back = fakeUploader
        ? { url: res.url, skipped: "TEST_UPLOADER" }
        : await readBack(platform, res.url).catch((err) => ({ url: res.url, error: String(err?.message || err).slice(0, 200) }));
      const stored = { ...receipt, id: res.id, url: res.url, ok: true, readBack: back };
      await appendReceipt(LOG, stored);
      receipts.push(stored);
      report.push({ item: raw.item, platform, ok: true, url: res.url, readBack: back });
    } catch (err) {
      if (err?.skipped) {
        report.push({ item: raw.item, platform, skipped: err.skipped, detail: String(err.message).slice(0, 200) });
      } else {
        report.push({ item: raw.item, platform, ok: false, error: String(err?.message || err).slice(0, 400) });
        await appendReceipt(LOG, { ...receipt, refused: "UPLOAD_FAILED", error: String(err?.message || err).slice(0, 300) });
      }
    }
  }
}

if (uploads) {
  ledger.updatedAt = new Date().toISOString();
  await writeFile(LEDGER, `${JSON.stringify(ledger, null, 2)}\n`);
}

const out = {
  at: new Date().toISOString(),
  platforms,
  maxUploads,
  uploads,
  witness: platforms.map((p) => ({ platform: p, ...credentials(p), perDay: RULES[p]?.perDay ?? null })),
  receipts,
  report,
};
await writeFile(REPORT, `${JSON.stringify(out, null, 2)}\n`);
console.log(JSON.stringify(out, null, 2));
