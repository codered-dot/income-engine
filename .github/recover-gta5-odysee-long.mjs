/**
 * Temporary recovery (deleted by its own workflow commit): record the GTA V
 * Odysee long that run 53 uploaded and that is now public.
 *
 * It verifies the public claim first (resolve API + public claim-page
 * read-back). If the claim does not resolve to our channel, or the read-back
 * fails, it writes nothing and exits 1. It makes no upload and no delete.
 */
import fs from "node:fs";
import { finishQueueItem, readUploadQueue, writeUploadQueue } from "../loop/upload-queue.mjs";
import { readWindowRecord, summarizeWindow, writeWindowRecord } from "../loop/window-record.mjs";
import { buildWindowReadback, mergeWindowReadback } from "../loop/window-readback.mjs";
import { readBackPublished } from "../loop/publish-readback.mjs";

const root = process.cwd();
const episode = "clip-2026-12-16-grand-theft-auto-v";
const item = `${episode}-long`;
const queueKey = `${episode}|odysee|long`;
const claimName = item;
const shortId = "7";
const fullClaimId = "74aeaf239bf7f7ad5b0d6751c60152f320ad4e1f";
const id = `${claimName}:${shortId}`;
const url = `https://odysee.com/@coderedengine:9/${claimName}:${shortId}`;
const channelId = "9fcefc3f33c014974a46a52563549439ef75af1d";
const sha256 = "3347b5e02f6da7afd3ff05e9f1ca65fe87993ce4d6d5c7face097d57a0ad7a39";
const bytes = 91084952;
const read = (path) => JSON.parse(fs.readFileSync(path, "utf8"));
const write = (path, value) => fs.writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);

async function resolvePublic() {
  const res = await fetch("https://api.na-backend.odysee.com/api/v1/proxy?m=resolve", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 codered-clipper/1.0",
    },
    body: JSON.stringify({ jsonrpc: "2.0", method: "resolve", params: { urls: [`lbry://${claimName}`] }, id: 1 }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`resolve HTTP ${res.status}`);
  const body = await res.json();
  const result = body?.result && typeof body.result === "object" ? body.result : {};
  const value = Object.values(result).find((v) => v && !v.error && v.name === claimName);
  if (!value) throw new Error(`public resolve has no claim ${claimName}`);
  const signer = value.signing_channel || {};
  if (value.claim_id !== fullClaimId) throw new Error(`claim id mismatch: ${value.claim_id}`);
  if (signer.claim_id !== channelId || signer.name !== "@coderedengine") throw new Error(`channel mismatch: ${signer.name} ${signer.claim_id}`);
  if (value.canonical_url !== `lbry://@coderedengine#9/${claimName}#${shortId}`) throw new Error(`canonical url mismatch: ${value.canonical_url}`);
  if (value.is_channel_signature_valid !== true) throw new Error("channel signature is not valid");
  if (!(Number(value.confirmations) >= 1)) throw new Error(`claim has no confirmation yet: ${value.confirmations}`);
  const v = value.value || {};
  if (v.source?.name !== `${claimName}.mp4`) throw new Error(`source name mismatch: ${v.source?.name}`);
  if (String(v.source?.size) !== String(bytes)) throw new Error(`source size mismatch: ${v.source?.size} (wanted ${bytes})`);
  if (Number(v.video?.width) !== 1920 || Number(v.video?.height) !== 1080) throw new Error(`video shape mismatch: ${v.video?.width}x${v.video?.height}`);
  return {
    claimId: value.claim_id,
    confirmations: value.confirmations,
    height: value.height,
    creation: new Date(Number(value.meta?.creation_timestamp) * 1000).toISOString(),
    video: v.video,
    fileBytes: String(v.source.size),
  };
}

const resolved = await resolvePublic();
const readBack = await readBackPublished("odysee", { id, url, claimName });
if (!readBack?.ok) throw new Error("public read-back did not pass");
console.log(
  `VERIFIED claim ${claimName}:${shortId} full=${resolved.claimId} confirmations=${resolved.confirmations} height=${resolved.height} created=${resolved.creation} ${resolved.video.width}x${resolved.video.height} bytes=${resolved.fileBytes} readBack=${readBack.source}`,
);

const now = Date.now();
const nowIso = new Date(now).toISOString();
const detail = `uploaded and passed public read-back: odysee public claim page canonical link; ${url} (recovered from the public claim that run 53 uploaded at ${resolved.creation}; a false ALREADY_PUBLISHED blocked its record; no new upload was made; claim id ${fullClaimId})`;

// 1. Queue row: pending/ALREADY_PUBLISHED -> uploaded, with the public link.
const queueBefore = await readUploadQueue(root);
const qBefore = queueBefore.items?.[queueKey];
if (!qBefore) throw new Error(`queue row ${queueKey} is missing`);
if (qBefore.state === "uploaded" && (qBefore.id !== id || qBefore.url !== url)) {
  throw new Error(`queue row ${queueKey} is uploaded with another id/url: ${qBefore.id} ${qBefore.url}`);
}
if (qBefore.state !== "uploaded") {
  await finishQueueItem(root, queueKey, { now, id, url, uploadedAt: nowIso, readBack: true, verified: true, detail });
}
const queueAfter = await readUploadQueue(root);
const qAfter = queueAfter.items[queueKey];
if (!qAfter || qAfter.state !== "uploaded" || qAfter.id !== id || qAfter.url !== url || qAfter.readBack !== true) {
  throw new Error(`queue update failed for ${queueKey}`);
}
qAfter.detail = detail;
qAfter.nextAction = "uploaded and read back; no further action";
qAfter.updatedAt = nowIso;
queueAfter.updated_at = nowIso;
await writeUploadQueue(root, queueAfter);

// 2. Ledger record (idempotent by platform + item + id).
const ledger = read("loop/ledger.json");
if (!Array.isArray(ledger.records)) throw new Error("loop/ledger.json has no records array");
if (!ledger.records.some((r) => r.platform === "odysee" && r.item === item && r.id === id)) {
  ledger.records.push({
    sha256,
    platform: "odysee",
    item,
    kind: "long",
    id,
    url,
    at: nowIso,
    ok: true,
    dryRun: false,
    readBack: true,
    duration: 574,
    claimSource: "recovery: odysee resolve API and public claim page",
    claimName,
  });
  ledger.updatedAt = nowIso;
  // loop/ledger.json keeps its one-space indentation.
  fs.writeFileSync("loop/ledger.json", `${JSON.stringify(ledger, null, 1)}\n`);
}

// 3. Retry state: the stale failed row for this uploaded link is gone.
const retry = read("loop/retry-state.json");
if (retry.rows && Object.prototype.hasOwnProperty.call(retry.rows, queueKey)) {
  delete retry.rows[queueKey];
  retry.updatedAt = nowIso;
  write("loop/retry-state.json", retry);
}

// 4. Window record: the row is uploaded and read back; summary becomes complete.
const rec = await readWindowRecord(root);
const win = rec.windows?.[episode];
if (!win) throw new Error(`window-record has no window ${episode}`);
const row = win.rows?.["odysee|long"];
if (!row) throw new Error("window-record has no odysee|long row");
row.state = "uploaded";
row.reason = null;
row.detail = "uploaded and read back";
row.id = id;
row.url = url;
row.claimId = null;
row.updatedAt = nowIso;
const summary = summarizeWindow(win);
win.status = summary.status;
win.summary = summary;
await writeWindowRecord(root, rec, { now });

// 5. Window read-back: rebuild from queue + window record, then require 8/8.
const existing = read("loop/window-readback.json");
const fresh = await buildWindowReadback({ root, episodes: [episode], now });
const rb = fresh.windows?.[episode];
if (!rb) throw new Error("window read-back did not build");
if (!rb.complete || rb.linksBack !== 8 || (rb.misses || []).length || (rb.unverifiedUploads || []).length) {
  throw new Error(`window read-back not complete: linksBack=${rb.linksBack} misses=${(rb.misses || []).join(",")} unverified=${(rb.unverifiedUploads || []).join(",")}`);
}
write("loop/window-readback.json", mergeWindowReadback(existing, fresh));

console.log(`WINDOW_RECORD ${episode} status=${summary.status} counts=${JSON.stringify(summary.counts)}`);
console.log(`WINDOW_READBACK ${episode} linksBack=${rb.linksBack}/${rb.expectedRows} missing=${rb.missingLinks} complete=${rb.complete}`);
console.log("state recovery applied");
