/**
 * Record a Rumble upload that a person made in the browser.
 *
 *   node loop/rumble-record.mjs --pack rumble/<episode>.json --url https://rumble.com/shorts/xxxx
 *
 * Rumble has no API token for us, so the upload is a browser step. This closes
 * the loop: the public URL, the hash and the receipt go into the same ledger
 * and the same publish log as every other platform. The next run then sees the
 * hash for rumble and refuses to send it again, and loop/mirror.mjs does the
 * same if a token ever appears.
 *
 * It never replaces or deletes a video, and it refuses to record a second URL
 * for a pack that already has one: a published video stays where it is.
 */
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { appendReceipt } from "./receipt.mjs";

const arg = (name, fallback = "") => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? String(process.argv[i + 1] || "") : fallback;
};

const packFile = arg("pack");
const url = arg("url").trim();
const ledgerFile = resolve(arg("ledger", new URL("./ledger.json", import.meta.url).pathname));
const logFile = resolve(arg("log", new URL("./publish-log.jsonl", import.meta.url).pathname));

const stop = (code, detail) => {
  console.error(JSON.stringify({ record: "STOP", reason: code, ...detail }, null, 2));
  process.exit(1);
};

if (!packFile || !existsSync(packFile)) stop("PACK_MISSING", { packFile });
if (!/^https:\/\/rumble\.com\/\S+$/i.test(url)) stop("URL_INVALID", { url, detail: "the public Rumble URL, for example https://rumble.com/shorts/v7jx2v0" });

const pack = JSON.parse(await readFile(packFile, "utf8"));
if (!pack?.video?.sha256 || !/^[a-f0-9]{64}$/i.test(pack.video.sha256)) stop("PACK_INCOMPLETE", { packFile, missing: ["video.sha256"] });
if (pack.uploaded?.url) {
  stop("ALREADY_RECORDED", {
    url: pack.uploaded.url,
    detail: "this pack already has a public URL. A published video is never replaced: leave it and record nothing.",
  });
}

const ledger = existsSync(ledgerFile) ? JSON.parse(await readFile(ledgerFile, "utf8")) : { records: [] };
ledger.records = ledger.records || [];
const already = ledger.records.find((r) => r.platform === "rumble" && r.sha256 === pack.video.sha256 && r.ok);
if (already) stop("ALREADY_PUBLISHED", { url: already.url, detail: "the ledger already has this file on Rumble. Nothing to record, nothing to upload." });

const at = arg("at") || new Date().toISOString();
ledger.records.push({
  sha256: pack.video.sha256,
  platform: "rumble",
  item: pack.item || pack.episode,
  id: url.split("/").filter(Boolean).pop(),
  url,
  at,
  ok: true,
  dryRun: false,
  via: "browser",
  bytes: pack.video.bytes,
  query: pack.source?.query || null,
  duration: pack.video.duration || null,
});
ledger.updatedAt = at;
await writeFile(ledgerFile, `${JSON.stringify(ledger, null, 2)}\n`);

await appendReceipt(logFile, {
  at,
  platform: "rumble",
  kind: pack.kind || "short",
  item: pack.item || pack.episode,
  query: pack.source?.query || null,
  demand: pack.source?.demand || null,
  evidence: pack.source?.evidence || null,
  title: pack.title,
  duration: pack.video.duration,
  sha256: pack.video.sha256,
  bytes: pack.video.bytes,
  uploads24h: 0,
  id: url.split("/").filter(Boolean).pop(),
  url,
  ok: true,
  via: "browser",
});

pack.uploaded = { at, url, by: "browser roll" };
await writeFile(packFile, `${JSON.stringify(pack, null, 2)}\n`);

console.log(JSON.stringify({ record: "OK", pack: packFile, url, sha256: pack.video.sha256, at }, null, 2));
