/**
 * What an episode folder is, read from disk: the Short, the Long, the facts in
 * seo.json, and the hash of each file. Nothing here uploads anything.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { ensureEpisodeMedia } from "../stream/fetch-media.mjs";

const VIDEO_EXT = new Set([".mp4", ".mov", ".m4v"]);
export const IMAGE_EXT = new Set([".jpg", ".jpeg", ".png", ".webp"]);

export const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

/** Duration in seconds from the MP4 header. No ffprobe, no extra tool. */
export function mp4Duration(buf) {
  const at = buf.indexOf("mvhd");
  if (at < 0) return 0;
  const version = buf.readUInt8(at + 4);
  const base = at + 8;
  const timescale = version === 1 ? buf.readUInt32BE(base + 16) : buf.readUInt32BE(base + 8);
  const duration = version === 1 ? Number(buf.readBigUInt64BE(base + 20)) : buf.readUInt32BE(base + 12);
  if (!timescale) return 0;
  return duration / timescale;
}

/** Every file in the episode folder. */
export async function walk(dir, out = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, out);
    else out.push(full);
  }
  return out;
}

/** Pick the Short and the Long by name first, then by length. */
export async function pickVideos(files) {
  const videos = files.filter((file) => VIDEO_EXT.has(extname(file).toLowerCase()));
  const byName = (word) => videos.filter((file) => new RegExp(word, "i").test(basename(file)));
  const shorts = byName("short");
  const longs = byName("long").filter((file) => !shorts.includes(file));
  let short = shorts[0] || null;
  let long = longs[0] || null;
  const rest = videos.filter((file) => file !== short && file !== long);
  if ((!short || !long) && rest.length) {
    const sized = [];
    for (const file of rest) sized.push({ file, seconds: mp4Duration(await readFile(file)) });
    sized.sort((a, b) => a.seconds - b.seconds);
    if (!short) short = sized[0]?.file || null;
    if (!long) long = sized[sized.length - 1]?.file || null;
  }
  return { short, long };
}

/** The facts the platforms need, from seo.json, with the episode name as fallback. */
export function readSeo(seo = {}, episodeId = "") {
  const pick = (...values) => values.find((value) => value !== undefined && value !== null && String(value).trim() !== "");
  const short = seo.short || seo.videos?.short || seo.formats?.short || {};
  const long = seo.long || seo.videos?.long || seo.formats?.long || {};
  const base = {
    title: pick(seo.title, episodeId),
    description: pick(seo.description, ""),
    tags: Array.isArray(seo.tags) ? seo.tags.map(String) : [],
    thumbnail: pick(seo.thumbnail, seo.poster, seo.cover, ""),
    query: pick(seo.query, seo.keyword, seo.searchPhrase, ""),
    evidence: pick(seo.evidence, seo.sourceUrl, seo.source, Array.isArray(seo.sources) ? seo.sources[0]?.url : ""),
    category: pick(seo.category, seo.categoryName, "Gaming"),
  };
  const merge = (part, kind) => ({
    ...base,
    ...part,
    title: pick(part.title, kind === "short" ? `${base.title} #Shorts` : base.title),
    description: pick(part.description, base.description),
    tags: Array.isArray(part.tags) && part.tags.length ? part.tags.map(String) : base.tags,
    thumbnail: pick(part.thumbnail, part.poster, seo.thumbnails?.[kind]?.path, base.thumbnail),
    query: pick(part.query, base.query),
    evidence: pick(part.evidence, part.sourceUrl, base.evidence),
  });
  return {
    short: merge(short, "short"),
    long: merge(long, "long"),
    game: pick(seo.game, seo.subject, ""),
    platforms: seo.platforms || seo.metadata?.platforms || null,
    thumbnails: seo.thumbnails || seo.metadata?.thumbnails || null,
  };
}

/** True when these exact bytes are already on that platform. The only guard. */
export function alreadyThere(ledger, hash, platform) {
  return (ledger.records || []).some((row) => row.sha256 === hash && row.platform === platform && row.ok);
}

/** The newest folder under stream/episodes that still has a platform left. */
export async function latestEpisode(root, ledger, platforms) {
  const dir = join(root, "stream/episodes");
  if (!existsSync(dir)) return null;
  const names = (await readdir(dir, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .reverse();
  for (const name of names) {
    const full = join(dir, name);
    const media = await ensureEpisodeMedia(full, { root });
    if (!media.ok) continue;
    const { short, long } = await pickVideos(await walk(full));
    if (!short) continue;
    const hashes = [];
    for (const file of [short, long].filter(Boolean)) hashes.push(sha256(await readFile(file)));
    if (platforms.some((platform) => hashes.some((hash) => !alreadyThere(ledger, hash, platform)))) return full;
  }
  return null;
}
