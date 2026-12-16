#!/usr/bin/env node
/**
 * Browser-free, upload-free proof of the per-platform metadata and thumbnail
 * engine for one episode.
 *
 *   node loop/dryrun-meta.mjs --episode stream/episodes/clip-2026-12-15-dota-2 \
 *     --short /tmp/clip-short.mp4 --long /tmp/clip-long.mp4 --out /tmp/thumb-proof
 *
 * It reads seo.json, builds fresh metadata for all five platforms and both
 * kinds, measures the first frame of each video, generates and measures the
 * Short and Long thumbnails, and prints the result. It never uploads, never
 * edits a published video, and never writes into the episode folder.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { buildPlatformMetadata, validateAllPlatformMeta } from "./platform-meta.mjs";
import { assertFirstFrameBright, checkThumbnailFile, generateThumbnails, measureFrame, thumbnailSummary } from "./thumbnails.mjs";
import { ensureEpisodeMedia } from "../stream/fetch-media.mjs";

const argv = process.argv.slice(2);
const flag = (name, fallback = null) => {
  const at = argv.indexOf(`--${name}`);
  return at >= 0 ? argv[at + 1] : fallback;
};
const episodeDir = resolve(flag("episode", "stream/episodes/clip-2026-12-15-dota-2"));
const outDir = resolve(flag("out", "/tmp/codered-thumb-proof"));
const jsonPath = flag("json", null);
const day = flag("day", "2026-12-15");
const seoPath = join(episodeDir, "seo.json");
if (!existsSync(seoPath)) {
  console.error(`seo.json missing at ${seoPath}`);
  process.exit(2);
}
const seo = JSON.parse(readFileSync(seoPath, "utf8"));
const media = await ensureEpisodeMedia(episodeDir, { root: process.cwd(), log: (line) => console.error(line) });
if (!media.ok) {
  console.error(`EPISODE_MEDIA_MISSING ${episodeDir}: ${media.failed.map((f) => `${f.path} (${f.error})`).join("; ")}`);
  process.exit(2);
}
const shortFile = resolve(flag("short", join(episodeDir, `${seo.slug}-short.mp4`)));
const longFile = resolve(flag("long", join(episodeDir, `${seo.slug}-long.mp4`)));
const legacyThumb = flag("legacy-thumb", "");

const desc = String(seo.long?.description || seo.description || "");
const game = String(seo.game || seo.query || "").trim();
const clipCount = Number(seo.clipCount) || Number((desc.match(/Clips:\s*(\d+)/i) || [])[1]) || 0;
const viewers = Number(seo.viewers) || Number((desc.match(/([\d,]+)\s+viewers on Twitch/i) || [])[1]?.replace(/,/g, "")) || 0;
const steamMatch = desc.match(/Steam rank\s+(\d+)\s+this week\s+\((\d+)\s+last week\)/i);
const steam = seo.steam || (steamMatch ? { rank: Number(steamMatch[1]), last_week_rank: Number(steamMatch[2]) } : null);
const checkedAt = seo.trend?.checked_at || seo.metadata?.trends?.checked_at || `${day}T00:00:00.000Z`;
const creators = Array.isArray(seo.streamers) ? seo.streamers : [];

const metadata = buildPlatformMetadata({
  root: process.cwd(),
  day,
  game,
  clipCount,
  viewers,
  steam,
  checkedAt,
  creators,
});
const metaCheck = validateAllPlatformMeta(metadata);

mkdirSync(outDir, { recursive: true });
const firstFrames = {};
if (existsSync(shortFile)) {
  try {
    firstFrames.short = assertFirstFrameBright(shortFile, "short").measured;
  } catch (err) {
    firstFrames.short = { error: String(err.message || err) };
  }
}
if (existsSync(longFile)) {
  try {
    firstFrames.long = assertFirstFrameBright(longFile, "long").measured;
  } catch (err) {
    firstFrames.long = { error: String(err.message || err) };
  }
}

let thumbs = null;
let thumbError = null;
try {
  thumbs = generateThumbnails({ episodeDir: outDir, shortFile, longFile, prefix: "proof" });
} catch (err) {
  thumbError = String(err?.message || err);
}

const legacy = legacyThumb && existsSync(legacyThumb) ? checkThumbnailFile(legacyThumb) : null;
const lines = [];
lines.push(`DRY RUN (no upload) — ${seo.slug} — game: ${game}`);
lines.push(`facts: clips=${clipCount} viewers=${viewers} steam=${steam ? `rank ${steam.rank}` : "none"} checked=${checkedAt}`);
lines.push(`metadata gate: ${metaCheck.ok ? "PASS" : `FAIL: ${metaCheck.failures.join("; ")}`}`);
lines.push(`trend sources: ${metadata.trends.sources.join(" | ")}`);
lines.push(`trend terms: game=[${metadata.trends.terms.game.join(", ")}] tiktok=[${metadata.trends.terms.tiktok.join(", ")}] youtube=[${metadata.trends.terms.youtube.join(", ")}]`);
lines.push("");
lines.push("FIRST FRAME (platform poster frame at t=0):");
for (const kind of ["short", "long"]) {
  const f = firstFrames[kind];
  lines.push(`  ${kind}: ${f ? (f.error ? `FAIL ${f.error}` : `PASS meanLuma=${f.meanLuma} yLow=${f.yLow} yHigh=${f.yHigh}`) : "no video given"}`);
}
lines.push("");
lines.push("THUMBNAIL PROOF:");
if (thumbError) {
  lines.push(`  FAIL ${thumbError}`);
} else {
  lines.push(`  ${thumbnailSummary(thumbs)}`);
  for (const kind of ["short", "long"]) {
    const t = thumbs[kind];
    if (!t) continue;
    lines.push(`  ${kind}: ${t.path} ${t.width}x${t.height} frameAt=${t.frame_at}s score=${t.score} meanLuma=${t.stats.meanLuma} yLow=${t.stats.yLow} yHigh=${t.stats.yHigh} range=${t.stats.range} satAvg=${t.stats.satAvg}`);
    lines.push(`    platform copies: ${Object.values(t.platforms || {}).join(", ")}`);
  }
}
if (legacy) {
  lines.push(`  legacy thumb: ${legacy.ok ? "PASS" : `FAIL (${legacy.failures.join("; ")})`} measured=${JSON.stringify(legacy.measured)}`);
}
lines.push("");
for (const platform of ["tiktok", "youtube", "rumble", "dailymotion", "odysee"]) {
  for (const kind of ["short", "long"]) {
    const m = metadata.platforms[platform][kind];
    lines.push(`=== ${platform.toUpperCase()} ${kind.toUpperCase()} ===`);
    lines.push(`title (${m.title.length}): ${m.title}`);
    lines.push(`description (${m.description.length}):\n${m.description}`);
    lines.push(`hashtags (${m.hashtags.length}): ${m.hashtags.join(" ") || "(none)"}`);
    lines.push(`tags (${m.tags.length}): ${m.tags.join(", ") || "(none)"}`);
    lines.push(`language: ${m.language}`);
    lines.push("");
  }
}
const text = lines.join("\n");
console.log(text);
if (jsonPath) writeFileSync(resolve(jsonPath), `${JSON.stringify({ metadata, meta_check: metaCheck, first_frames: firstFrames, thumbnails: thumbs, thumbnail_error: thumbError, legacy_thumbnail: legacy }, null, 2)}\n`);
process.exit(metaCheck.ok && !thumbError ? 0 : 1);
