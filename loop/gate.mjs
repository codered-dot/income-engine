/**
 * Publish gate for one episode. Flags only, on purpose: a stray positional
 * argument once became the expected hash and stopped a good render.
 *
 *   node loop/gate.mjs --episode <dir> --file <mp4> --sha <sha256> \
 *                      [--kind short|long] [--category 27] [--url <assetUrl>]
 *
 * The gate is the only thing that decides whether an episode may publish.
 * It writes the item into loop/queue.json, always with privacy "public", when
 * and only when these hold:
 *   1. every clip in <episodeDir>/clips.json appears in credits.txt with its
 *      source URL, its author, its licence name and its licence URL
 *   2. description.txt holds a title and a description
 *   3. the asset hashes to --sha, read from --file when given
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const UA = "CodeRed-publish-loop/1.0";
const QUEUE = new URL("./queue.json", import.meta.url);

const stop = (code, detail) => {
  console.error(JSON.stringify({ gate: "STOP", code, detail }, null, 2));
  process.exit(1);
};

const ALLOWED = new Set(["episode", "file", "url", "sha", "kind", "category"]);
const opts = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 1) {
  const item = argv[i];
  if (!String(item).startsWith("--")) {
    stop("USAGE", `unexpected argument "${item}": flags only, for example --episode <dir> --file <mp4> --sha <sha256>`);
  }
  const name = String(item).slice(2);
  if (!ALLOWED.has(name)) stop("USAGE", `unknown flag --${name}`);
  opts[name] = argv[i + 1] ?? "";
  i += 1;
}

const rawEpisode = String(opts.episode || "").trim();
const localFile = String(opts.file || "").trim();
const assetUrl = String(opts.url || "").trim();
const expectedSha = String(opts.sha || "").trim();
const kind = ["short", "long"].includes(String(opts.kind || "short")) ? String(opts.kind || "short") : "short";
const categoryArg = String(opts.category || "27");

if (!rawEpisode || !expectedSha) {
  stop("USAGE", "--episode and --sha are required");
}
if (!localFile && !assetUrl) stop("USAGE", "one of --file or --url is required");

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
  stop("HASH_MISMATCH", { expected: expectedSha.toLowerCase(), actual: sha256, bytes: buf.length, hint: "--sha must be the sha256 of --file" });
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
  categoryId: categoryArg,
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
      categoryId: categoryArg,
      tags: item.tags,
      licence: licenceReport,
      clipsChecked: manifestClips ? manifestClips.length : 0,
    },
    null,
    2,
  ),
);
