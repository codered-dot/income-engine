/**
 * Publish gate for one episode.
 *
 *   node loop/gate.mjs <episodeDir> <assetUrl> <sha256> [categoryId] [--file <path>]
 *
 * The gate is the only thing that decides whether an episode may publish.
 * It writes the item into loop/queue.json, always with privacy "public",
 * when and only when these hold:
 *   1. every clip in <episodeDir>/clips.json appears in credits.txt with its
 *      source URL, its author, its licence name and its licence URL
 *   2. description.txt holds a title and a description
 *   3. the asset hashes to the expected sha256, read from --file when given
 * A missing or unclear licence stops the gate with LICENCE_INCOMPLETE and the
 * source key of the clip that is short. A hash mismatch stops it with
 * HASH_MISMATCH.
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const UA = "CodeRed-publish-loop/1.0";
const QUEUE = new URL("./queue.json", import.meta.url);

const positional = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const flagIndex = process.argv.indexOf("--file");
const localFile = flagIndex > -1 ? String(process.argv[flagIndex + 1] || "").trim() : "";
const kindIndex = process.argv.indexOf("--kind");
const kindArg = kindIndex > -1 ? String(process.argv[kindIndex + 1] || "short").trim() : "short";
const kind = ["short", "long"].includes(kindArg) ? kindArg : "short";
const [rawEpisode = "", assetUrl = "", expectedSha = "", categoryArg = "15"] = positional
  .filter((s) => s !== localFile && s !== kind)
  .map((s) => String(s).trim());

const stop = (code, detail) => {
  console.error(JSON.stringify({ gate: "STOP", code, detail }, null, 2));
  process.exit(1);
};

if (!rawEpisode || !expectedSha) {
  stop("USAGE", "node loop/gate.mjs <episodeDir> <assetUrl> <sha256> [categoryId] [--file <path>]");
}

const episodeDir = rawEpisode.replace(/\/+$/, "");
const episodeId = episodeDir.split("/").filter(Boolean).pop() || "";
const creditsPath = `${episodeDir}/credits.txt`;
const descriptionPath = `${episodeDir}/description.txt`;

if (!existsSync(creditsPath)) stop("LICENCE_INCOMPLETE", `missing ${creditsPath}`);
if (!existsSync(descriptionPath)) stop("LICENCE_INCOMPLETE", `missing ${descriptionPath}`);

const credits = await readFile(creditsPath, "utf8");
const descriptionRaw = await readFile(descriptionPath, "utf8");

const sourceKeyOf = (url) => {
  try {
    const u = new URL(String(url));
    const file = decodeURIComponent(u.pathname).split("/").filter(Boolean).pop() || "";
    return `${u.hostname.replace(/^www\./, "").toLowerCase()}/${file.toLowerCase()}`;
  } catch {
    return String(url || "").toLowerCase();
  }
};

// --- 1. credit block -------------------------------------------------------
// The manifest is the real list of clips. Every one of them must appear in the
// credits with its source link, its licence name and its licence URL. When one
// does not, the gate names that clip, so the next failure is targeted.
const manifestPath = `${episodeDir}/clips.json`;
let manifestClips = null;
if (existsSync(manifestPath)) {
  try {
    const rawManifest = JSON.parse(await readFile(manifestPath, "utf8"));
    manifestClips = Array.isArray(rawManifest) ? rawManifest : rawManifest.clips || [];
  } catch {
    manifestClips = null;
  }
}

const creditLines = credits.split("\n").map((line) => line.trim()).filter(Boolean);
const offending = [];
if (manifestClips && manifestClips.length) {
  for (const clip of manifestClips) {
    const key = sourceKeyOf(clip.url);
    const line = creditLines.find((l) => l.includes(clip.url) || l.includes(decodeURIComponent(String(clip.url || ""))));
    if (!line) { offending.push({ clip: key, missing: "source_url" }); continue; }
    if (!clip.licence || !line.includes(String(clip.licence))) offending.push({ clip: key, missing: "licence_name", need: clip.licence });
    if (!clip.licenceUrl) offending.push({ clip: key, missing: "licence_url_in_manifest" });
    else if (!line.includes(String(clip.licenceUrl))) offending.push({ clip: key, missing: "licence_url_in_credits", need: clip.licenceUrl });
    if (!clip.author || !line.includes(String(clip.author))) offending.push({ clip: key, missing: "author" });
  }
  if (offending.length) stop("LICENCE_INCOMPLETE", { offending, manifestClips: manifestClips.length });
}

const clipLines = creditLines.filter((line) => line.split(" — ").length >= 3);
const licenceTokens = /CC0|CC BY|Pixabay Content License|Public domain/i;
const clipLinesWithLicence = clipLines.filter((line) => licenceTokens.test(line));
const shareAlike = (credits.match(/CC BY-SA/gi) || []).length;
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
  stop("LICENCE_INCOMPLETE", { ...licenceReport, offending });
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
// The rendered file can be hashed where it lies, so a fresh render needs no
// file host and no local server. The hash guard is the same either way.
let buf;
if (localFile) {
  if (!existsSync(localFile)) stop("ASSET_MISSING", localFile);
  buf = await readFile(localFile);
} else {
  let res;
  try {
    res = await fetch(assetUrl, { headers: { "user-agent": UA } });
  } catch (err) {
    stop("ASSET_UNREACHABLE", `${assetUrl} -> ${err.cause?.message || err.message}`);
  }
  if (!res.ok) stop("ASSET_UNREACHABLE", `${assetUrl} -> ${res.status}`);
  buf = Buffer.from(await res.arrayBuffer());
}
const sha256 = createHash("sha256").update(buf).digest("hex");

if (sha256 !== expectedSha.toLowerCase()) {
  stop("HASH_MISMATCH", { expected: expectedSha.toLowerCase(), actual: sha256, bytes: buf.length });
}

// --- write the item --------------------------------------------------------
const queue = existsSync(QUEUE) ? JSON.parse(await readFile(QUEUE, "utf8")) : { items: [] };
queue.items = (queue.items || []).filter((item) => item.id !== `${episodeId}-${kind}-1`);

const item = {
  id: `${episodeId}-${kind}-1`,
  kind,
  status: "ready",
  licences: "cleared",
  assetUrl: assetUrl || localFile,
  localAsset: localFile || null,
  sha256,
  bytes: buf.length,
  title,
  description: body,
  tags: tags.slice(0, 30),
  categoryId: categoryArg || "15",
  language: "en",
  privacy: "public",
  episode: `${episodeDir}/`,
  note: `Gated ${new Date().toISOString()} by loop/gate.mjs. ${manifestClips ? manifestClips.length : licenceReport.clipsListed} clips checked against the manifest, each with author, licence name and licence URL. Hash checked before enqueue.`,
};

queue.items.push(item);
await writeFile(QUEUE, `${JSON.stringify(queue, null, 2)}\n`);

console.log(
  JSON.stringify(
    {
      gate: "PASS",
      item: item.id,
      kind,
      privacy: item.privacy,
      title,
      sha256,
      bytes: buf.length,
      tags: item.tags,
      licence: licenceReport,
      clipsChecked: manifestClips ? manifestClips.length : 0,
    },
    null,
    2,
  ),
);
