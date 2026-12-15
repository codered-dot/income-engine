/**
 * One command, one episode, ten links.
 *
 *   node loop/broadcast.mjs --episode stream/episodes/<id>
 *
 * It reads the episode folder, sends the Short and the Long to all five
 * platforms (YouTube, Rumble, Dailymotion, TikTok, Odysee), reads back the live
 * address of every upload, appends the hash of each file to loop/ledger.json so
 * the same bytes never go twice, and writes the links into a run report.
 *
 * A captcha, an expired cookie or a refused account stops that one platform.
 * The other four keep going. Nothing is ever deleted, replaced or re-uploaded.
 * A refused row carries its evidence: the page address, the picture, the text
 * the page showed and the fields it really has.
 */
import { existsSync } from "node:fs";
import { readFile, stat, writeFile } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";
import { PLATFORMS, platformsFrom } from "./browser/index.mjs";
import { withPlatform, Stop } from "./browser/session.mjs";
import { appendReceipt, titleProblem } from "./receipt.mjs";
import { printReport, writeReport } from "./report.mjs";
import { IMAGE_EXT, alreadyThere, latestEpisode, mp4Duration, pickVideos, readSeo, sha256, walk } from "./episode.mjs";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const LEDGER = join(ROOT, "loop/ledger.json");
const PUBLISH_LOG = join(ROOT, "loop/publish-log.jsonl");
const REPORTS = join(ROOT, "loop/reports");
const THUMB_LOG = join(ROOT, "loop/youtube-thumb-refusal.json");

function parseArgs(argv) {
  const out = { episode: "", latest: false, platforms: "all", dryRun: false, allowLongUnder8: false, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => argv[++i];
    if (arg === "--episode" || arg === "-e") out.episode = next() || "";
    else if (arg.startsWith("--episode=")) out.episode = arg.slice(10);
    else if (arg === "--platforms" || arg === "-p") out.platforms = next() || "all";
    else if (arg.startsWith("--platforms=")) out.platforms = arg.slice(12);
    else if (arg === "--latest") out.latest = true;
    else if (arg === "--dry-run") out.dryRun = true;
    else if (arg === "--allow-long-under-8") out.allowLongUnder8 = true;
    else if (arg === "--json") out.json = true;
  }
  return out;
}

const readJson = async (path, fallback) => {
  if (!existsSync(path)) return fallback;
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return fallback;
  }
};

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const ledger = await readJson(LEDGER, { records: [] });
  ledger.records = ledger.records || [];
  const platforms = platformsFrom(args.platforms);

  if (args.latest && !args.episode) {
    const found = await latestEpisode(ROOT, ledger, platforms);
    if (!found) {
      console.error("NO_EPISODE stream/episodes holds no folder that is not fully published. Nothing was uploaded.");
      process.exit(2);
    }
    args.episode = found;
  }
  if (!args.episode) {
    console.error("usage: node loop/broadcast.mjs --episode stream/episodes/<id> [--latest] [--platforms all] [--dry-run]");
    process.exit(2);
  }
  const dir = resolve(args.episode);
  if (!existsSync(dir) || !(await stat(dir)).isDirectory()) {
    console.error(`EPISODE_NOT_FOUND ${dir}: the folder is not in the checkout. Nothing was uploaded.`);
    process.exit(2);
  }

  const episodeId = basename(dir);
  const files = await walk(dir);
  const { short, long } = await pickVideos(files);
  if (!short) {
    console.error(`EPISODE_INCOMPLETE ${dir}: no Short file (.mp4). Nothing was uploaded.`);
    process.exit(2);
  }
  const seo = readSeo(await readJson(join(dir, "seo.json"), {}), episodeId);

  const videos = [];
  for (const [kind, path] of [["short", short], ["long", long]]) {
    if (!path) continue;
    const buf = await readFile(path);
    videos.push({
      kind, path, name: basename(path), bytes: buf.length, sha256: sha256(buf),
      seconds: mp4Duration(buf) || Number(seo[kind].duration) || 0,
      title: seo[kind].title, meta: seo[kind],
    });
  }

  // The Long is 8 minutes or more from the next episode on. The flag is for the
  // handover episode only, and the report says so.
  const warnings = [];
  const longVideo = videos.find((video) => video.kind === "long");
  if (longVideo && longVideo.seconds > 0 && longVideo.seconds < 480) {
    if (args.allowLongUnder8) warnings.push(`LONG_UNDER_8_MIN ${longVideo.seconds.toFixed(1)} s: allowed for this handover episode only`);
    else longVideo.skip = `LONG_UNDER_8_MIN ${longVideo.seconds.toFixed(1)} s: the Long must be 8 minutes or more`;
  }
  if (!longVideo) warnings.push("NO_LONG_FILE: the folder holds no Long, so only five links can come out of it");

  // A refusal that has already happened stays in every report, and is never retried.
  const thumbRefusal = await readJson(THUMB_LOG, null);
  if (thumbRefusal) {
    warnings.push(
      `YOUTUBE_THUMBNAIL_${thumbRefusal.status || "REFUSED"} (${thumbRefusal.at || "logged"}): ${String(thumbRefusal.detail || "").slice(0, 160)}. The channel needs verification for custom thumbnails. Not retried.`,
    );
  }

  const images = files.filter((file) => IMAGE_EXT.has(extname(file).toLowerCase()));
  const thumbnail = images.find((file) => /thumb|cover|poster/i.test(basename(file))) || images[0] || null;

  // The title rule is the law: lead with the phrase people search. A title that
  // breaks it is reported, never rewritten by a machine.
  for (const video of videos) {
    const problem = titleProblem(video.title, video.meta.query || video.title.split(/[:—–|-]/)[0].trim());
    if (problem) warnings.push(`${video.kind.toUpperCase()}_TITLE ${problem}`);
    if (!/https?:\/\//i.test(String(video.meta.description || ""))) {
      warnings.push(`${video.kind.toUpperCase()}_DESCRIPTION has no credit link: every clip and creator must be named`);
    }
  }

  console.log(`BROADCAST ${episodeId}`);
  for (const video of videos) {
    console.log(`  ${video.kind}: ${video.name} ${(video.bytes / 1048576).toFixed(1)} MB ${video.seconds.toFixed(1)} s ${video.sha256.slice(0, 12)}`);
  }
  console.log(`  thumbnail: ${thumbnail ? basename(thumbnail) : "none"}`);
  console.log(`  platforms: ${platforms.join(", ")}${args.dryRun ? " (dry run)" : ""}`);
  for (const warning of warnings) console.log(`  warning: ${warning}`);

  const results = [];
  const saveLedger = async () => {
    ledger.updatedAt = new Date().toISOString();
    await writeFile(LEDGER, `${JSON.stringify(ledger, null, 2)}\n`);
  };

  const runPlatform = async (platform) => {
    const mod = PLATFORMS[platform];
    const rows = [];
    for (const video of videos) {
      if (video.skip) {
        rows.push({ platform, kind: video.kind, ok: false, skipped: video.skip });
        continue;
      }
      if (alreadyThere(ledger, video.sha256, platform)) {
        const prior = ledger.records.find((row) => row.sha256 === video.sha256 && row.platform === platform && row.ok);
        rows.push({ platform, kind: video.kind, ok: true, skipped: "ALREADY_PUBLISHED", url: prior?.url, id: prior?.id });
        continue;
      }
      if (args.dryRun) {
        rows.push({ platform, kind: video.kind, ok: true, skipped: "DRY_RUN" });
        continue;
      }
      const meta = { ...video.meta, thumbnail: thumbnail || video.meta.thumbnail };
      const started = Date.now();
      try {
        const out = mod.transport === "api"
          ? await mod.upload({ video: { path: video.path, kind: video.kind, seconds: video.seconds }, meta })
          : await withPlatform(platform, (page, ctx) => mod.upload({ page, video: { path: video.path, kind: video.kind, seconds: video.seconds }, meta, box: ctx.box }), { box: {} });
        if (!out?.url) throw new Stop("NO_URL", `${platform} returned no address`);
        if (out.thumb && out.thumb.state === "refused") {
          warnings.push(`YOUTUBE_THUMBNAIL_${out.thumb.status || "REFUSED"}: ${String(out.thumb.detail || "").slice(0, 200)}. Not retried.`);
        }
        const at = new Date().toISOString();
        const row = {
          sha256: video.sha256, platform, item: `${episodeId}-${video.kind}`, kind: video.kind,
          id: out.id || null, url: out.url, at, ok: true, dryRun: false, duration: Number(video.seconds.toFixed(2)),
        };
        ledger.records.push(row);
        await saveLedger();
        await appendReceipt(PUBLISH_LOG, {
          at, platform, kind: video.kind, item: row.item, url: out.url, id: out.id, title: video.title,
          duration: row.duration, sha256: video.sha256, bytes: video.bytes, state: out.state || "published",
          evidence: out.evidence || null, episode: episodeId,
        }).catch(() => {});
        rows.push({
          platform, kind: video.kind, ok: true, url: out.url, id: out.id, state: out.state || "published",
          seconds: Math.round((Date.now() - started) / 1000), evidence: out.evidence || null,
          attempts: out.attempts || 1, thumb: out.thumb || null,
        });
      } catch (err) {
        const picture = err?.scene || null;
        rows.push({
          platform, kind: video.kind, ok: false,
          reason: err?.name === "Stop" || err?.reason ? err.reason : err?.name || "ERROR",
          detail: String(err?.detail || err?.message || err).slice(0, 400),
          refused: err?.name === "Stop" || undefined,
          seconds: Math.round((Date.now() - started) / 1000),
          shot: picture?.shot || null,
          pageDump: picture?.dump || null,
          pageUrl: picture?.url || null,
          pageText: picture?.text ? picture.text.slice(0, 800) : null,
          fields: picture?.controls?.fields || null,
          buttons: picture?.controls?.buttons || null,
        });
      }
    }
    return rows;
  };

  const groups = await Promise.all(platforms.map((platform) =>
    runPlatform(platform).catch((err) => [{ platform, kind: "?", ok: false, reason: "RUN_FAILED", detail: String(err?.message || err) }]),
  ));
  for (const group of groups) results.push(...group);

  const ok = results.filter((row) => row.ok);
  const broken = results.filter((row) => !row.ok);
  const report = {
    episode: episodeId, at: new Date().toISOString(), dir, dryRun: args.dryRun,
    files: videos.map((video) => ({ kind: video.kind, name: video.name, sha256: video.sha256, seconds: Number(video.seconds.toFixed(2)), bytes: video.bytes })),
    thumbnail: thumbnail ? basename(thumbnail) : null,
    titled: { short: seo.short.title, long: seo.long.title },
    warnings,
    links: ok.filter((row) => row.url).map((row) => ({ platform: row.platform, kind: row.kind, url: row.url, state: row.state })),
    rows: results,
  };

  const jsonPath = await writeReport({ reportsDir: REPORTS, root: ROOT, report });
  printReport(report, results, jsonPath);
  if (args.json) console.log(JSON.stringify(report, null, 2));

  if (broken.length) process.exit(1);
  if (!report.links.length) process.exit(2);
  process.exit(0);
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (isMain) {
  main().catch((err) => {
    console.error(`BROADCAST_FAILED ${err?.stack || err}`);
    process.exit(2);
  });
}

export { main };
