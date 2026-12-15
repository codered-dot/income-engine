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
 * Before any upload the render gate in loop/rules.mjs checks the whole episode:
 * no generated audio, no caption file, no burned text, a plain ASCII title, no
 * view count and no CHAPTERS block in the description, a Long of 8 minutes or
 * more, and 1080p or larger for every file. One problem refuses the WHOLE
 * episode on every platform, and the report names every problem at once.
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
import { checkEpisode, gateLine } from "./rules.mjs";
import { IMAGE_EXT, latestEpisode, mp4Duration, pickVideos, readSeo, sha256, walk } from "./episode.mjs";
import { alreadyPublished, appendCreatedRecord, sanitizeLedger } from "./ledger-guard.mjs";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const LEDGER = join(ROOT, "loop/ledger.json");
const PUBLISH_LOG = join(ROOT, "loop/publish-log.jsonl");
const REPORTS = join(ROOT, "loop/reports");
const THUMB_LOG = join(ROOT, "loop/youtube-thumb-refusal.json");

function parseArgs(argv) {
  const out = { episode: "", latest: false, platforms: "all", kinds: "", dryRun: false, allowLongUnder8: false, allowMissingVerify: false, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => argv[++i];
    if (arg === "--episode" || arg === "-e") out.episode = next() || "";
    else if (arg.startsWith("--episode=")) out.episode = arg.slice(10);
    else if (arg === "--platforms" || arg === "-p") out.platforms = next() || "all";
    else if (arg.startsWith("--platforms=")) out.platforms = arg.slice(12);
    else if (arg === "--kinds") out.kinds = next() || "";
    else if (arg.startsWith("--kinds=")) out.kinds = arg.slice(8);
    else if (arg === "--latest") out.latest = true;
    else if (arg === "--dry-run") out.dryRun = true;
    else if (arg === "--allow-long-under-8") out.allowLongUnder8 = true;
    else if (arg === "--allow-missing-verify") out.allowMissingVerify = true;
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
  const rawLedger = await readJson(LEDGER, { records: [] });
  const cleaned = sanitizeLedger(rawLedger);
  const ledger = cleaned.ledger;
  ledger.records = ledger.records || [];
  const ledgerNotes = [];
  if (cleaned.dropped.length) {
    ledger.updatedAt = new Date().toISOString();
    await writeFile(LEDGER, `${JSON.stringify(ledger, null, 2)}\n`);
    ledgerNotes.push(
      `LEDGER_PRUNED ${cleaned.dropped.length} untrusted row(s): ${cleaned.dropped
        .map((row) => `${row.platform || "?"} ${row.id || "(no id)"} ${String(row.sha256 || "(no hash)").slice(0, 12)}`)
        .join(", ")}`,
    );
  }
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

  let videos = [];
  for (const [kind, path] of [["short", short], ["long", long]]) {
    if (!path) continue;
    const buf = await readFile(path);
    videos.push({
      kind, path, name: basename(path), bytes: buf.length, sha256: sha256(buf),
      seconds: mp4Duration(buf) || Number(seo[kind].duration) || 0,
      title: seo[kind].title, meta: seo[kind],
    });
  }

  const warnings = [...ledgerNotes];

  // The render gate. It runs before any platform is touched, and one problem
  // refuses the whole episode everywhere.
  const verify = await readJson(join(dir, "verify.json"), null);
  const gate = await checkEpisode({ dir, files, videos, verify, allowMissingVerify: args.allowMissingVerify });
  if (args.allowLongUnder8) warnings.push("ALLOW_LONG_UNDER_8 was given, but the render gate no longer lifts the 8 minute rule");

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

  // A refusal that has already happened stays in every report, and is never retried.
  const thumbRefusal = await readJson(THUMB_LOG, null);
  if (thumbRefusal) {
    warnings.push(
      `YOUTUBE_THUMBNAIL_${thumbRefusal.status || "REFUSED"} (${thumbRefusal.at || "logged"}): ${String(thumbRefusal.detail || "").slice(0, 160)}. The channel needs verification for custom thumbnails. Not retried.`,
    );
  }

  console.log(`BROADCAST ${episodeId}`);
  for (const video of videos) {
    console.log(`  ${video.kind}: ${video.name} ${(video.bytes / 1048576).toFixed(1)} MB ${video.seconds.toFixed(1)} s ${video.sha256.slice(0, 12)}`);
  }
  console.log(`  thumbnail: ${thumbnail ? basename(thumbnail) : "none"}`);
  console.log(`  platforms: ${platforms.join(", ")}${args.dryRun ? " (dry run)" : ""}`);
  console.log(`  gate: ${gateLine(gate)}`);
  for (const warning of warnings) console.log(`  warning: ${warning}`);

  if (!gate.ok) {
    // Loud, and before anything is uploaded. Every platform gets a refused row
    // that names every problem, so the report cannot be read as a partial run.
    const summary = gate.problems.map((problem) => `${problem.code}: ${problem.detail}`).join(" | ");
    const rows = [];
    for (const platform of platforms) {
      for (const video of videos) {
        rows.push({ platform, kind: video.kind, ok: false, reason: "EPISODE_REFUSED", detail: summary, refused: true });
      }
    }
    const report = {
      episode: episodeId, at: new Date().toISOString(), dir, dryRun: args.dryRun,
      files: videos.map((video) => ({ kind: video.kind, name: video.name, sha256: video.sha256, seconds: Number(video.seconds.toFixed(2)), bytes: video.bytes })),
      thumbnail: thumbnail ? basename(thumbnail) : null,
      titled: { short: seo.short.title, long: seo.long.title },
      gate: { ok: false, problems: gate.problems, notes: gate.notes, rules: gate.rules },
      warnings,
      links: [],
      rows,
    };
    const jsonPath = await writeReport({ reportsDir: REPORTS, root: ROOT, report });
    console.error("");
    console.error("EPISODE_REFUSED: nothing was uploaded to any platform.");
    for (const problem of gate.problems) console.error(`  ${problem.code}: ${problem.detail}`);
    printReport(report, rows, jsonPath);
    if (args.json) console.log(JSON.stringify(report, null, 2));
    process.exit(3);
  }

  if (args.kinds) {
    const wanted = new Set(args.kinds.split(",").map((kind) => kind.trim().toLowerCase()).filter(Boolean));
    const bad = [...wanted].filter((kind) => kind !== "short" && kind !== "long");
    if (bad.length) {
      console.error(`KINDS_BAD ${args.kinds}: use short, long or short,long. Nothing was uploaded.`);
      process.exit(2);
    }
    videos = videos.filter((video) => wanted.has(video.kind));
    if (!videos.length) {
      console.error(`KINDS_EMPTY ${args.kinds}: this episode has no such file. Nothing was uploaded.`);
      process.exit(2);
    }
  }

  const results = [];
  const saveLedger = async () => {
    ledger.updatedAt = new Date().toISOString();
    await writeFile(LEDGER, `${JSON.stringify(ledger, null, 2)}\n`);
  };

  const runPlatform = async (platform) => {
    const mod = PLATFORMS[platform];
    const rows = [];
    const knownIdsFor = () => (ledger.records || [])
      .filter((row) => row.platform === platform && row.ok)
      .map((row) => row.id)
      .filter(Boolean);
    const bare = (value) => {
      const text = String(value || "").trim();
      if (!text) return "";
      try {
        const url = new URL(text);
        url.search = "";
        url.hash = "";
        return url.href.replace(/\/$/, "").toLowerCase();
      } catch {
        return text.split("?")[0].replace(/\/$/, "").toLowerCase();
      }
    };
    for (const video of videos) {
      const prior = alreadyPublished(ledger, video.sha256, platform);
      if (prior) {
        rows.push({
          platform, kind: video.kind, ok: true, skipped: "ALREADY_PUBLISHED", url: prior.url, id: prior.id,
          detail: `ledger hash match: ${prior.id} was read back on an earlier run`,
        });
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
          ? await mod.upload({ video: { path: video.path, kind: video.kind, seconds: video.seconds, bytes: video.bytes }, meta, knownIds: knownIdsFor() })
          : await withPlatform(platform, (page, ctx) => mod.upload({ page, video: { path: video.path, kind: video.kind, seconds: video.seconds, bytes: video.bytes }, meta, box: ctx.box, knownIds: knownIdsFor(), net: ctx.net, attempt: ctx.attempt }), { box: {} });
        if (!out?.url) throw new Stop("NO_URL", `${platform} returned no address`);
        if (!String(out?.id || "").trim()) throw new Stop("NO_NEW_ID", `${platform} returned an address but no id; nothing was written to the ledger`);
        if (out.readBack !== true) throw new Stop("NO_READBACK", `${platform} returned a link without a same-run read-back; nothing was written to the ledger`);
        // An id the ledger already holds is NEVER a new link.
        const returnedId = bare(out.id);
        const returnedUrl = bare(out.url);
        const priorSame = ledger.records.find((row) => row.platform === platform && row.ok && (
          (returnedId && bare(row.id) === returnedId) || (returnedUrl && bare(row.url) === returnedUrl)
        ));
        if (priorSame) {
          rows.push({
            platform, kind: video.kind, ok: true, skipped: "ALREADY_PUBLISHED",
            url: priorSame.url, id: priorSame.id,
            detail: `upload returned an id the ledger already holds (${priorSame.id || priorSame.url}); not recorded as a new link`,
            seconds: Math.round((Date.now() - started) / 1000), evidence: out.evidence || null,
          });
          continue;
        }
        if (out.thumb && out.thumb.state === "refused") {
          warnings.push(`YOUTUBE_THUMBNAIL_${out.thumb.status || "REFUSED"}: ${String(out.thumb.detail || "").slice(0, 200)}. Not retried.`);
        }
        const at = new Date().toISOString();
        const row = {
          sha256: video.sha256, platform, item: `${episodeId}-${video.kind}`, kind: video.kind,
          id: out.id, url: out.url, at, ok: true, dryRun: false, readBack: true,
          duration: Number(video.seconds.toFixed(2)),
        };
        try {
          appendCreatedRecord(ledger, row);
        } catch (err) {
          throw new Stop("LEDGER_REFUSED", String(err?.message || err));
        }
        await saveLedger();
        await appendReceipt(PUBLISH_LOG, {
          at, platform, kind: video.kind, item: row.item, url: out.url, id: out.id, title: video.title,
          duration: row.duration, sha256: video.sha256, bytes: video.bytes, state: out.state || "published",
          evidence: out.evidence || null, episode: episodeId,
        }).catch(() => {});
        rows.push({
          platform, kind: video.kind, ok: true, url: out.url, id: out.id, state: out.state || "published",
          seconds: Math.round((Date.now() - started) / 1000), evidence: out.evidence || null,
          attempts: out.attempts || 1, thumb: out.thumb || null, readBack: true,
        });
      } catch (err) {
        const picture = err?.scene || null;
        const network = err?.network || picture?.network || null;
        rows.push({
          platform, kind: video.kind, ok: false,
          reason: err?.name === "Stop" || err?.reason ? err.reason : err?.name || "ERROR",
          detail: String(err?.detail || err?.message || err).slice(0, 2600),
          refused: err?.name === "Stop" || undefined,
          seconds: Math.round((Date.now() - started) / 1000),
          shot: picture?.shot || null,
          pageDump: picture?.dump || null,
          pageUrl: picture?.url || null,
          pageText: picture?.text ? picture.text.slice(0, 800) : null,
          fields: picture?.controls?.fields || null,
          buttons: picture?.controls?.buttons || null,
          failureDetails: err?.failureDetails || null,
          fileFacts: err?.fileFacts || null,
          attachment: err?.attachment || null,
          failureEvidence: err?.failureEvidence ? { shot: err.failureEvidence.shot || null, dump: err.failureEvidence.dump || null } : null,
          network,
          console: network?.console?.length ? network.console : null,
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
    gate: { ok: true, problems: [], notes: gate.notes, rules: gate.rules },
    warnings,
    links: ok.filter((row) => row.id && row.url && !row.skipped).map((row) => ({ platform: row.platform, kind: row.kind, url: row.url, state: row.state })),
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
