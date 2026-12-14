/**
 * Mirror one finished episode to the platforms that are not YouTube.
 *
 *   node loop/mirror.mjs --episode <episodeDir> [--platforms a,b] [--max 2]
 *   node loop/mirror.mjs --asset <file> --kind short --description-file <description.txt>
 *
 * The loop runs this every cycle. YouTube is shut to new uploads, so the same
 * master goes to the platform that is cheapest to publish to. Dailymotion is
 * that platform: the file goes from disk over its API, three secrets, no
 * browser, no stake, free, and the public URL is live when the call returns.
 *
 * Rules this file cannot break:
 *   - no credential, no call. A platform with an incomplete set is skipped and
 *     the exact missing names are reported. Nothing is guessed, nothing faked.
 *   - the ledger is the duplicate guard. A sha256 already recorded for a
 *     platform is never sent to that platform again, and one file is never
 *     sent twice in one run.
 *   - the credit block must be final in the description: clips, authors,
 *     licences, links and the licence line. If it is not, nothing is sent.
 *   - no spend. Odysee stakes LBC per publish and stays off unless the owner
 *     sets LOOP_ALLOW_DEPOSIT=1 for that run.
 *   - nothing here can fail a run: every error is caught, written to
 *     loop/mirror-report.json, and the exit code stays 0.
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { RULES, credentials, forPlatform, parseDescription, readBack, uploadTo } from "./mirror-adapters.mjs";

const QUEUE = new URL("./queue.json", import.meta.url);
const LEDGER = new URL("./ledger.json", import.meta.url);
const REPORT = new URL("./mirror-report.json", import.meta.url);

const ALL = ["dailymotion", "rumble", "odysee", "tiktok"];
const argOf = (name, fallback = "") => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? String(process.argv[i + 1] || "") : fallback;
};

const platforms = (argOf("platforms", ALL.join(",")) || ALL.join(","))
  .split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
const episodeDir = argOf("episode").replace(/\/+$/, "");
const maxUploads = Number(argOf("max", "2")) || 2;

const readJson = async (url, fallback) => (existsSync(url) ? JSON.parse(await readFile(url, "utf8")) : fallback);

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
  // The platform-side name comes from the title, never from the file name.
  const slugBase = meta.title.split(/\s*[|:—–]\s*/)[0]
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40)
    || asset.split("/").pop().replace(/\.[a-z0-9]+$/i, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return [{
    ...meta,
    kind,
    item: `${slugBase}-${kind}`,
    fileName: asset.split("/").pop(),
    sha256,
    bytes: buf.length,
    buf,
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
      sha256,
      bytes: buf.length,
      buf,
      fileName: `${row.id}.mp4`,
      publicFileUrl: row.publicFileUrl || argOf("file-url"),
      slug: row.id.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60),
    });
  }
  return out;
}

const ledger = await readJson(LEDGER, { records: [] });
ledger.records = ledger.records || [];
const today = new Date().toISOString().slice(0, 10);
const report = [];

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
    if (uploads >= maxUploads) {
      report.push({ item: raw.item, platform, skipped: "CAP_REACHED", cap: maxUploads });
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
    const doneToday = ledger.records.filter((r) => r.platform === platform && r.ok && String(r.at).slice(0, 10) === today).length;
    if (doneToday >= rule.perDay) {
      report.push({ item: raw.item, platform, skipped: "DAY_CAP", published: doneToday, cap: rule.perDay });
      continue;
    }
    if (rule.maxBytes && raw.bytes > rule.maxBytes) {
      report.push({ item: raw.item, platform, skipped: "FILE_TOO_LARGE", bytes: raw.bytes });
      continue;
    }

    const item = forPlatform(raw, platform);
    try {
      const res = await uploadTo(platform, item, raw.buf);
      sentThisRun.add(`${raw.sha256}:${platform}`);
      uploads += 1;
      const at = new Date().toISOString();
      ledger.records.push({
        sha256: raw.sha256, platform, item: raw.item, id: res.id, url: res.url, at, ok: true, dryRun: false, bytes: raw.bytes,
      });
      const back = await readBack(platform, res.url).catch((err) => ({ url: res.url, error: String(err?.message || err).slice(0, 200) }));
      report.push({ item: raw.item, platform, ok: true, url: res.url, readBack: back });
    } catch (err) {
      if (err?.skipped) report.push({ item: raw.item, platform, skipped: err.skipped, detail: String(err.message).slice(0, 200) });
      else report.push({ item: raw.item, platform, ok: false, error: String(err?.message || err).slice(0, 400) });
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
  witness: platforms.map((p) => ({ platform: p, ...credentials(p) })),
  report,
};
await writeFile(REPORT, `${JSON.stringify(out, null, 2)}\n`);
console.log(JSON.stringify(out, null, 2));
