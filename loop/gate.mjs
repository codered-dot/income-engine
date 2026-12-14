/**
 * Publish gate for one episode.
 *
 *   node loop/gate.mjs <episodeDir> <assetUrl> <sha256> [categoryId]
 *
 * The gate is the only thing that decides whether an episode may publish.
 * It writes the item into loop/queue.json, always with privacy "unlisted",
 * when and only when three things hold:
 *   1. the credit block is complete: every clip, every author, every licence,
 *      every source link and the licence line for the video
 *   2. description.txt holds a title and a description
 *   3. the asset at assetUrl hashes to the expected sha256
 * A missing or unclear licence stops the gate with LICENCE_INCOMPLETE.
 * A hash mismatch stops it with HASH_MISMATCH.
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const UA = "CodeRed-publish-loop/1.0";
const QUEUE = new URL("./queue.json", import.meta.url);

const [rawEpisode = "", assetUrl = "", expectedSha = "", categoryArg = "15"] = process.argv
  .slice(2)
  .map((s) => String(s).trim());

const stop = (code, detail) => {
  console.error(JSON.stringify({ gate: "STOP", code, detail }, null, 2));
  process.exit(1);
};

if (!rawEpisode || !assetUrl || !expectedSha) {
  stop("USAGE", "node loop/gate.mjs <episodeDir> <assetUrl> <sha256> [categoryId]");
}

const episodeDir = rawEpisode.replace(/\/+$/, "");
const episodeId = episodeDir.split("/").filter(Boolean).pop() || "";
const creditsPath = `${episodeDir}/credits.txt`;
const descriptionPath = `${episodeDir}/description.txt`;

if (!existsSync(creditsPath)) stop("LICENCE_INCOMPLETE", `missing ${creditsPath}`);
if (!existsSync(descriptionPath)) stop("LICENCE_INCOMPLETE", `missing ${descriptionPath}`);

const credits = await readFile(creditsPath, "utf8");
const descriptionRaw = await readFile(descriptionPath, "utf8");

// --- 1. credit block -------------------------------------------------------
const clipLines = credits
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line.split(" — ").length >= 3);

const licenceTokens = /CC0|CC BY|Pixabay Content License|Public domain/i;
const clipLinesWithLicence = clipLines.filter((line) => licenceTokens.test(line));
const shareAlike = (credits.match(/CC BY-SA/g) || []).length;
const sourceLinks = (credits.match(/https:\/\/\S+/g) || []).length;
const licenceLine = /^Licence for this video:\s*\S+/m.test(credits);

const licenceReport = {
  clipsListed: clipLines.length,
  clipsWithLicence: clipLinesWithLicence.length,
  sourceLinks,
  shareAlikeLines: shareAlike,
  licenceLine,
};

if (
  clipLines.length < 1 ||
  clipLinesWithLicence.length !== clipLines.length ||
  sourceLinks < clipLines.length ||
  !licenceLine
) {
  stop("LICENCE_INCOMPLETE", licenceReport);
}

// --- 2. title and description ---------------------------------------------
const parsed = /^TITLE:[ \t]*(.+?)[ \t]*\r?\n\s*\r?\nDESCRIPTION:[ \t]*\r?\n([\s\S]*)$/.exec(
  descriptionRaw.replace(/^\uFEFF/, "").trim(),
);
if (!parsed) stop("DESCRIPTION_INCOMPLETE", "description.txt needs TITLE: and DESCRIPTION: blocks");

const title = parsed[1].trim();
const body = `${parsed[2].replace(/\s+$/, "")}\n`;
if (!title || body.trim().length < 40) stop("DESCRIPTION_INCOMPLETE", { title, bodyLength: body.length });

const tags = [];
for (const tag of body.match(/#[A-Za-z0-9_]+/g) || []) {
  const plain = tag.slice(1);
  if (!tags.includes(plain)) tags.push(plain);
}

// --- 3. the asset hash -----------------------------------------------------
let res;
try {
  res = await fetch(assetUrl, { headers: { "user-agent": UA } });
} catch (err) {
  stop("ASSET_UNREACHABLE", `${assetUrl} -> ${err.cause?.message || err.message}`);
}
if (!res.ok) stop("ASSET_UNREACHABLE", `${assetUrl} -> ${res.status}`);
const buf = Buffer.from(await res.arrayBuffer());
const sha256 = createHash("sha256").update(buf).digest("hex");

if (sha256 !== expectedSha.toLowerCase()) {
  stop("HASH_MISMATCH", { expected: expectedSha.toLowerCase(), actual: sha256, bytes: buf.length });
}

// --- write the item --------------------------------------------------------
const queue = existsSync(QUEUE) ? JSON.parse(await readFile(QUEUE, "utf8")) : { items: [] };
queue.items = (queue.items || []).filter((item) => item.id !== `${episodeId}-short-1`);

const item = {
  id: `${episodeId}-short-1`,
  kind: "short",
  status: "ready",
  licences: "cleared",
  assetUrl,
  sha256,
  bytes: buf.length,
  title,
  description: body,
  tags: tags.slice(0, 30),
  categoryId: categoryArg || "15",
  language: "en",
  privacy: "unlisted",
  episode: `${episodeDir}/`,
  note: `Gated ${new Date().toISOString()} by loop/gate.mjs. Licence block complete and unabridged (${licenceReport.clipsListed} clips, ${shareAlike} CC BY-SA lines). Hash checked before enqueue. Shorts cut only, never the episode master.`,
};

queue.items.push(item);
await writeFile(QUEUE, `${JSON.stringify(queue, null, 2)}\n`);

console.log(
  JSON.stringify(
    {
      gate: "PASS",
      item: item.id,
      privacy: item.privacy,
      title,
      sha256,
      bytes: buf.length,
      tags: item.tags,
      licence: licenceReport,
    },
    null,
    2,
  ),
);
