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
import { preflightYouTubeThumbnailScope } from "./youtube-thumbnail-preflight.mjs";
import { existsSync } from "node:fs";
import { readFile, stat, unlink, writeFile } from "node:fs/promises";
import { basename, extname, join, relative, resolve } from "node:path";
import { PLATFORMS, platformsFrom } from "./browser/index.mjs";
import { claimProblemForVideo } from "./browser/odysee.mjs";
import { withPlatform, Stop } from "./browser/session.mjs";
import { appendReceipt, titleProblem } from "./receipt.mjs";
import { printReport, writeReport } from "./report.mjs";
import { checkEpisode, gateLine } from "./rules.mjs";
import { assertValidEpisode } from "../stream/guard.mjs";
import { IMAGE_EXT, latestEpisode, mp4Duration, pickVideos, readSeo, sha256, walk } from "./episode.mjs";
import { ensureEpisodeMedia } from "../stream/fetch-media.mjs";
import { alreadyPublished, appendCreatedRecord, sanitizeLedger } from "./ledger-guard.mjs";
import { berlinTime, chooseDailymotionVideo, dailymotionUploadState } from "./auto-policy.mjs";
import { buildPlatformMetadata, collectTrendTerms, validateAllPlatformMeta } from "./platform-meta.mjs";
import { checkThumbnailFile, firstBrightFrameMs, generateThumbnails, resolveThumbnail, thumbnailSummary } from "./thumbnails.mjs";
import { markEpisodeStart, CADENCE_LIMIT } from "./episode-window.mjs";
import { platformCapacity } from "./cadence.mjs";
import { checkPlatformTrend, recordPlatformTrendChecks } from "./platform-trend.mjs";
import { readBackPublished } from "./publish-readback.mjs";
import {
  THUMBNAIL_FAILED,
  THUMBNAIL_PERMISSION_DENIED,
  THUMBNAIL_TRANSIENT_ERROR,
  THUMBNAIL_UNAVAILABLE,
  classifyThumbnailOutcome,
} from "./thumbnail-errors.mjs";
import {
  FAILED_QUEUE_REASONS,
  applyPlatformLimit,
  claimQueueItem,
  ensureEpisodeQueue,
  failQueueItem,
  finishQueueItem,
  getQueueItem,
  nextLoopRunUtc,
  planDailymotionOrder,
  planQueue,
  queueKey,
  readDailymotionPause,
  readUploadQueue,
  setThumbnailState,
  syncQueueWithLimits,
  writeUploadQueue,
} from "./upload-queue.mjs";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const LEDGER = join(ROOT, "loop/ledger.json");
const PUBLISH_LOG = join(ROOT, "loop/publish-log.jsonl");
const REPORTS = join(ROOT, "loop/reports");
const THUMB_LOG = join(ROOT, "loop/youtube-thumb-refusal.json");
const YOUTUBE_LIMIT = join(ROOT, "loop/youtube-upload-limit.json");
const PUBLISHED_META = join(ROOT, "loop/published-meta.json");

const YOUTUBE_LIMIT_WINDOW_MS = 24 * 60 * 60 * 1000;
const YOUTUBE_THUMBNAIL_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Turn Dailymotion's quota answer into a known-limit object. The exact text read
 * from "See details" and the failed API call are both checked; no match means
 * this is an ordinary failure and stays one.
 */
export function dailymotionQuotaLimit(err, network) {
  const requests = Array.isArray(network?.requests) ? network.requests : [];
  const text = [
    String(err?.reason || ""),
    String(err?.detail || ""),
    String(err?.failureDetails?.details || ""),
    ...requests.map((req) => String(req.body || "")),
  ].join(" ");
  if (!/you have reached your upload (?:file|hour) limit for the day|you reached your upload rate limit|upload_limit_exceeded/i.test(text)) return null;
  const hourLimit = /upload hour limit|upload_hour_limit/i.test(text);
  const failedCall = requests.find((req) => req.failure || Number(req.status) >= 400) || null;
  return {
    code: hourLimit ? "DAILYMOTION_UPLOAD_HOUR_LIMIT" : "DAILYMOTION_DAILY_UPLOAD_LIMIT",
    text: String(err?.failureDetails?.details || "").trim() || "You reached your upload rate limit (upload_limit_exceeded)",
    at: new Date().toISOString(),
    source: "Dailymotion upload UI + failed API response",
    failedCall: failedCall
      ? {
          method: failedCall.method,
          url: failedCall.url,
          status: failedCall.status,
          statusText: failedCall.statusText,
          failure: failedCall.failure || null,
          body: failedCall.body || null,
        }
      : null,
  };
}

/**
 * Turn YouTube's uploadLimitExceeded answer into a known-limit object. Only the
 * daily channel upload limit matches; a generic quota answer stays a failure.
 * YouTube says the limit clears by waiting 24 hours, so nextAllowedUtc is 24
 * hours after this attempt time.
 */
export function youtubeUploadLimit(err, now = Date.now()) {
  let parsed = err?.youtubeError && typeof err.youtubeError === "object" ? err.youtubeError : null;
  if (!parsed && err?.body) {
    try {
      parsed = typeof err.body === "string" ? JSON.parse(err.body) : err.body;
    } catch {
      parsed = null;
    }
  }
  const apiError = parsed?.error && typeof parsed.error === "object" ? parsed.error : parsed;
  const apiReason = String(err?.apiReason || apiError?.errors?.find?.((item) => item?.reason)?.reason || "");
  const apiMessage = String(apiError?.message || "");
  const text = [
    String(err?.reason || ""),
    String(err?.detail || ""),
    String(err?.message || ""),
    apiReason,
    apiMessage,
  ].join(" ");
  const exactReason = apiReason === "uploadLimitExceeded" || /\buploadLimitExceeded\b/.test(text);
  const exactMessage = /exceeded the number of videos they may upload|daily upload limit/i.test(apiMessage) || /exceeded the number of videos they may upload/i.test(text);
  if (!exactReason && !exactMessage) return null;
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const atMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const nextMs = atMs + YOUTUBE_LIMIT_WINDOW_MS;
  const bodyText = err?.body
    ? typeof err.body === "string"
      ? err.body
      : JSON.stringify(err.body)
    : parsed
      ? JSON.stringify(parsed)
      : null;
  return {
    code: "YOUTUBE_DAILY_UPLOAD_LIMIT",
    text: apiMessage || "The user has exceeded the number of videos they may upload.",
    at: new Date(atMs).toISOString(),
    source: "YouTube Data API uploadLimitExceeded (daily channel upload limit; official help says try again in 24 hours)",
    failedCall: {
      method: "POST",
      url: err?.failedCall?.url || "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
      status: err?.status ?? err?.failedCall?.status ?? 400,
      statusText: err?.statusText ?? err?.failedCall?.statusText ?? null,
      body: bodyText ? bodyText.slice(0, 1200) : null,
    },
    apiReason: apiReason || "uploadLimitExceeded",
    nextAllowedUtc: new Date(nextMs).toISOString(),
    nextAllowedBerlin: berlinTime(nextMs),
  };
}

/**
 * Turn YouTube's 403 custom-thumbnail refusal into a known-limit entry. The
 * channel needs verification; the review usually takes 24 hours. The video is
 * still uploaded and YouTube uses its bright first frame in the meantime.
 */
export function youtubeThumbnailLimitFromRefusal(thumb, { item = null, now = Date.now(), detail = null } = {}) {
  if (!(thumb && thumb.state === "refused" && Number(thumb.status) === 403)) return null;
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const atMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const nextMs = atMs + YOUTUBE_THUMBNAIL_WINDOW_MS;
  return {
    code: "YOUTUBE_THUMBNAIL_403",
    text: detail || thumb.detail || "The authenticated user doesn't have permissions to upload and set custom video thumbnails.",
    at: new Date(atMs).toISOString(),
    item,
    status: 403,
    knownLimit: true,
    source: "YouTube Data API thumbnails.set (channel verification is required for custom thumbnails)",
    nextAllowedUtc: new Date(nextMs).toISOString(),
    nextAllowedBerlin: berlinTime(nextMs),
  };
}

/** Return the saved custom-thumbnail limit while its wait (usually 24 h) is open. */
export function youtubeThumbnailLimitActive(saved, now = Date.now()) {
  if (!saved || typeof saved !== "object") return null;
  if (saved.code && saved.code !== "YOUTUBE_THUMBNAIL_403") return null;
  if (saved.status != null && Number(saved.status) !== 403) return null;
  const savedNext = Date.parse(saved.nextAllowedUtc || "");
  const savedAt = Date.parse(saved.at || "");
  const nextMs = Number.isFinite(savedNext) ? savedNext : Number.isFinite(savedAt) ? savedAt + YOUTUBE_THUMBNAIL_WINDOW_MS : NaN;
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  if (!Number.isFinite(nextMs) || !Number.isFinite(nowMs) || nowMs >= nextMs) return null;
  return {
    ...saved,
    code: "YOUTUBE_THUMBNAIL_403",
    status: 403,
    knownLimit: true,
    nextAllowedUtc: new Date(nextMs).toISOString(),
    nextAllowedBerlin: saved.nextAllowedBerlin || berlinTime(nextMs),
  };
}

/**
 * Report row for a custom thumbnail that was not verified. A permission error is
 * a typed unavailable skip (video stays successful, never verified, no retry
 * loop). Any other failure is fatal for the run so a real error is visible.
 */
export function thumbnailOutcomeRow(video, outcome, platform = "youtube") {
  const kind = video?.kind || "short";
  if (outcome?.kind === "permission") {
    return {
      platform,
      kind,
      scope: "thumbnail",
      ok: false,
      skipped: THUMBNAIL_UNAVAILABLE,
      state: "unavailable",
      reason: THUMBNAIL_PERMISSION_DENIED,
      status: outcome.status ?? null,
      requiredScope: outcome.requiredScope || null,
      failedCall: outcome.failedCall || null,
      errorClass: "permission",
      unavailable: true,
      fatal: false,
      detail: `custom thumbnail was not verified: ${String(outcome.message || "provider permission error").slice(0, 300)}; the video is uploaded and public; no retry while the permission is missing${outcome.requiredScope ? `; required scope ${outcome.requiredScope}` : ""}`,
      nextAction: outcome.requiredScope
        ? `grant ${outcome.requiredScope}, then retry the custom thumbnail; the bright first frame covers the video meanwhile`
        : "fix the provider permission, then retry the custom thumbnail; the bright first frame covers the video meanwhile",
    };
  }
  const transient = outcome?.kind === "transient";
  return {
    platform,
    kind,
    scope: "thumbnail",
    ok: false,
    state: "failed",
    reason: transient ? THUMBNAIL_TRANSIENT_ERROR : THUMBNAIL_FAILED,
    errorClass: outcome?.kind || "other",
    fatal: true,
    status: outcome?.status ?? null,
    failedCall: outcome?.failedCall || null,
    ...(outcome?.requiredScope ? { requiredScope: outcome.requiredScope } : {}),
    detail: `custom thumbnail failed: ${String(outcome?.message || "provider error").slice(0, 300)}; the video is uploaded; the run fails so the error is visible`,
    nextAction: transient ? "transient provider error; retry the custom thumbnail on the next run" : "inspect the thumbnail failure; the video upload is unaffected",
  };
}

/** Return the saved YouTube limit when its 24-hour wait has not passed yet. */
export function youtubeLimitActive(saved, now = Date.now()) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const list = Array.isArray(saved?.limits)
    ? saved.limits
    : saved?.limits && typeof saved.limits === "object"
      ? Object.values(saved.limits)
      : saved && typeof saved === "object"
        ? [saved]
        : [];
  let active = null;
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const nextMs = Date.parse(entry.nextAllowedUtc || "");
    if (!Number.isFinite(nextMs) || !Number.isFinite(nowMs) || nowMs >= nextMs) continue;
    if (!active || nextMs > Date.parse(active.nextAllowedUtc)) active = { ...entry };
  }
  return active;
}

function parseArgs(argv) {
  const out = { episode: "", latest: false, platforms: "all", kinds: "", skip: "", dryRun: false, allowLongUnder8: false, allowMissingVerify: false, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => argv[++i];
    if (arg === "--episode" || arg === "-e") out.episode = next() || "";
    else if (arg.startsWith("--episode=")) out.episode = arg.slice(10);
    else if (arg === "--platforms" || arg === "-p") out.platforms = next() || "all";
    else if (arg.startsWith("--platforms=")) out.platforms = arg.slice(12);
    else if (arg === "--kinds") out.kinds = next() || "";
    else if (arg.startsWith("--kinds=")) out.kinds = arg.slice(8);
    else if (arg === "--skip") out.skip = next() || "";
    else if (arg.startsWith("--skip=")) out.skip = arg.slice(7);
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
  let ytState = await readJson(YOUTUBE_LIMIT, { updatedAt: null, limits: {} });
  if (!ytState || typeof ytState !== "object") ytState = { updatedAt: null, limits: {} };
  let ytThumbState = await readJson(THUMB_LOG, null);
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
  const skip = new Set(String(args.skip || "").split(",").map((item) => item.trim().toLowerCase()).filter(Boolean));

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
  // mp4 files live in GitHub Releases; fetch any that are not in this checkout.
  const media = await ensureEpisodeMedia(dir, { root: ROOT, log: (line) => console.log(line) });
  if (!media.ok) {
    console.error(`EPISODE_MEDIA_MISSING ${episodeId}: ${media.failed.map((f) => `${f.path} (${f.error})`).join("; ")}. Nothing was uploaded.`);
    process.exit(2);
  }

  // Last-line anti-duplication gate: refuse before any platform is touched.
  // Exit 2 = cut invariant violation, exit 3 = bad input/schema, exit 4 = stale
  // or missing render manifest. Fail closed; nothing is uploaded.
  try {
    assertValidEpisode({ episode: episodeId, mode: "publish" });
  } catch (err) {
    const report = err.report || null;
    console.error(`EPISODE_DUPLICATE_GATE_REFUSED ${episodeId}: ${report ? `${report.status} (${report.violations.length} violation(s))` : err.message}`);
    if (report?.violations?.length) {
      for (const v of report.violations.slice(0, 12)) console.error(`  ${v.code}: ${v.message}`);
    } else {
      console.error(`  ${err.message}`);
    }
    console.error(`  Nothing was uploaded. Re-plan with stream/plan.mjs, re-render, then retry.`);
    process.exit(report?.exitCode || err.exitCode || 2);
  }
  const files = await walk(dir);
  const { short, long } = await pickVideos(files);
  if (!short) {
    console.error(`EPISODE_INCOMPLETE ${dir}: no Short file (.mp4). Nothing was uploaded.`);
    process.exit(2);
  }
  const rawSeo = await readJson(join(dir, "seo.json"), {});
  const seo = readSeo(rawSeo, episodeId);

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

  // Cadence rule: the old one-episode-per-24h hard stop is gone. Each platform
  // is now checked against its own rolling 24-hour limit in loop/cadence.mjs
  // before any upload; a platform at its cap waits, the others continue.

  // The render gate. It runs before any platform is touched, and one problem
  // refuses the whole episode everywhere.
  const verify = await readJson(join(dir, "verify.json"), null);
  const gate = await checkEpisode({ dir, files, videos, verify, allowMissingVerify: args.allowMissingVerify });
  if (args.allowLongUnder8) warnings.push("ALLOW_LONG_UNDER_8 was given, but the render gate no longer lifts the 8 minute rule");

  // Fresh per-platform metadata on every run. Never one copy pasted to all five.
  // Existing test clips with no game fall back to their old seo block.
  const gameName = String(seo.game || seo.query || "").trim();
  const descText = String(seo.long?.description || seo.short?.description || "");
  const clipCount = Number(rawSeo.clipCount) || Number((descText.match(/Clips:\s*(\d+)/i) || [])[1]) || videos.length;
  const viewers = Number(rawSeo.viewers) || Number((descText.match(/([\d,]+)\s+viewers on Twitch/i) || [])[1]?.replace(/,/g, "")) || 0;
  const steamMatch = descText.match(/Steam rank\s+(\d+)\s+this week\s+\((\d+)\s+last week\)/i);
  const steam = rawSeo.steam || (steamMatch ? { rank: Number(steamMatch[1]), last_week_rank: Number(steamMatch[2]) } : null);
  const checkedAt = rawSeo.trend?.checked_at || rawSeo.metadata?.trends?.checked_at || new Date().toISOString();
  const creators = Array.isArray(rawSeo.streamers) ? rawSeo.streamers.map(String) : [];
  let chapters = Array.isArray(rawSeo.chapters) ? rawSeo.chapters : [];
  if (!chapters.length) {
    try {
      const cutLong = JSON.parse(await readFile(join(dir, "cut-long.json"), "utf8"));
      chapters = (cutLong.segments || [])
        .filter((s) => s.chapter && Number.isFinite(Number(s.chapter.start)) && s.chapter.title)
        .map((s) => ({ start: Number(s.chapter.start), title: s.chapter.title }));
    } catch {
      chapters = [];
    }
  }
  // Per-platform trend check: runs before metadata and before every upload.
  // Each platform is read separately from its own free public source, and the
  // evidence is saved to stream/trends/platform-checks.json. A blocked page is
  // recorded as blocked and falls back to the dated platform terms.
  const trendChecks = [];
  if (gameName) {
    for (const platform of platforms) {
      for (const video of videos) {
        trendChecks.push(await checkPlatformTrend({
          platform,
          kind: video.kind,
          game: gameName,
          episode: episodeId,
          root: ROOT,
          now: Date.now(),
          save: false,
        }));
      }
    }
    if (!args.dryRun) await recordPlatformTrendChecks({ root: ROOT, checks: trendChecks, picks: [], now: Date.now() });
  }
  let platformMeta = null;
  if (gameName) {
    const baseTerms = collectTrendTerms(ROOT, new Date().toISOString().slice(0, 10), gameName);
    const mergedTerms = {
      ...baseTerms,
      general: [...(baseTerms.general || [])],
      tiktok: [...(baseTerms.tiktok || [])],
      youtube: [...(baseTerms.youtube || [])],
      game: [...(baseTerms.game || [])],
      sources: [...(baseTerms.sources || [])],
    };
    for (const check of trendChecks) {
      for (const term of check.terms || []) {
        if (!mergedTerms.general.includes(term)) mergedTerms.general.push(term);
        if (check.platform === "tiktok" && !mergedTerms.tiktok.includes(term)) mergedTerms.tiktok.push(term);
        if (check.platform === "youtube" && !mergedTerms.youtube.includes(term)) mergedTerms.youtube.push(term);
      }
      if (check.evidenceUrl) mergedTerms.sources.push(check.evidenceUrl);
    }
    mergedTerms.sources = [...new Set(mergedTerms.sources)];
    platformMeta = buildPlatformMetadata({
      root: ROOT,
      day: new Date().toISOString().slice(0, 10),
      game: gameName,
      clipCount,
      viewers,
      steam,
      checkedAt,
      creators,
      terms: mergedTerms,
      category: rawSeo.category || "gaming",
      chapters,
    });
    const metaCheck = validateAllPlatformMeta(platformMeta);
    if (!metaCheck.ok) {
      gate.ok = false;
      gate.problems.push({ code: "PLATFORM_METADATA_INVALID", detail: metaCheck.failures.join("; ") });
    }
  }

  // Real per-kind thumbnails (1080x1920 Short, 1280x720 Long). For an episode
  // rendered before this engine existed, generate them now from its own videos.
  // A dark/black result refuses the whole episode instead of uploading black.
  let thumbs = seo.thumbnails || null;
  if (gameName && (!thumbs?.short || !thumbs?.long)) {
    try {
      thumbs = generateThumbnails({ episodeDir: dir, shortFile: short, longFile: long, prefix: "auto" });
      warnings.push(`THUMBNAILS_GENERATED ${thumbnailSummary(thumbs)}`);
    } catch (err) {
      warnings.push(`THUMBNAIL_GENERATION_FAILED ${String(err?.message || err).slice(0, 300)}`);
      gate.ok = false;
      gate.problems.push({ code: "THUMBNAIL_INVALID", detail: String(err?.message || err).slice(0, 500) });
    }
  }
  if (thumbs) {
    for (const kind of ["short", "long"]) {
      if (!thumbs[kind]) continue;
      const variantFiles = Object.values(thumbs[kind].variants || {}).map((variant) => variant?.path).filter(Boolean);
      const filesForKind = [...new Set([...Object.values(thumbs[kind].platforms || {}), ...variantFiles, ...(thumbs[kind].path ? [thumbs[kind].path] : [])])];
      for (const rel of [...new Set(filesForKind)]) {
        const full = join(dir, rel);
        const check = checkThumbnailFile(full);
        if (!check.ok) {
          gate.ok = false;
          gate.problems.push({ code: "THUMBNAIL_INVALID", detail: `${kind} ${rel}: ${check.failures.join("; ")}` });
        }
      }
    }
  } else if (gameName) {
    gate.ok = false;
    gate.problems.push({ code: "THUMBNAIL_MISSING", detail: "no per-kind thumbnail block and none could be generated" });
  }

  const thumbnail = thumbs ? thumbnailSummary(thumbs) : (() => {
    const images = files.filter((file) => IMAGE_EXT.has(extname(file).toLowerCase()));
    const found = images.find((file) => /thumb|cover|poster/i.test(basename(file))) || images[0] || null;
    return found ? basename(found) : null;
  })();

  // The title rule is the law: lead with the phrase people search. A title that
  // breaks it is reported, never rewritten by a machine.
  for (const video of videos) {
    const problem = titleProblem(video.title, video.meta.query || video.title.split(/[:—–|-]/)[0].trim());
    if (problem) warnings.push(`${video.kind.toUpperCase()}_TITLE ${problem}`);
    if (!/https?:\/\//i.test(String(video.meta.description || ""))) {
      warnings.push(`${video.kind.toUpperCase()}_DESCRIPTION has no credit link: every clip and creator must be named`);
    }
  }

  // A refusal that has already happened is a known limit: no API call until
  // the review window ends; the bright first frame covers the video meanwhile.
  const activeThumbLimit = youtubeThumbnailLimitActive(ytThumbState, Date.now());
  if (activeThumbLimit) {
    warnings.push(
      `YOUTUBE_THUMBNAIL_403 active until ${activeThumbLimit.nextAllowedUtc} (${activeThumbLimit.nextAllowedBerlin} Berlin): custom thumbnails are not attempted until then; the bright first frame is used meanwhile. Verification review.`,
    );
  }

  console.log(`BROADCAST ${episodeId}`);
  for (const video of videos) {
    console.log(`  ${video.kind}: ${video.name} ${(video.bytes / 1048576).toFixed(1)} MB ${video.seconds.toFixed(1)} s ${video.sha256.slice(0, 12)}`);
  }
  console.log(`  thumbnail: ${thumbnail || "none"}`);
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
      thumbnail: thumbnail || null,
      thumbnails: thumbs || null,
      titled: { short: seo.short.title, long: seo.long.title },
      platform_metadata: platformMeta ? { generated_at: platformMeta.generated_at, trends: platformMeta.trends, platforms: platformMeta.platforms } : null,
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

  // Durable upload queue: every publish attempt reads this first. A platform
  // limit is withheld with the wake-up time the platform gave us, never a
  // refusal and never a lost link.
  const queueNow = Date.now();
  const dmPause = await readDailymotionPause(ROOT);
  const uploadQueue = await readUploadQueue(ROOT);
  ensureEpisodeQueue(uploadQueue, {
    episode: episodeId,
    platforms,
    videos: videos.map((video) => ({ kind: video.kind, sha256: video.sha256 })),
    thumbnails: true,
  });
  syncQueueWithLimits(uploadQueue, {
    now: queueNow,
    ytLimit: youtubeLimitActive(ytState, queueNow),
    thumbLimit: youtubeThumbnailLimitActive(ytThumbState, queueNow),
    ledger,
    dmPause,
  });
  if (args.dryRun) planDailymotionOrder(uploadQueue, [episodeId]);
  else await writeUploadQueue(ROOT, uploadQueue);

  // Publish timing now comes from the platform cadence slots and the queue
  // wake-up times, not a single daily playbook band.
  const publishedMeta = await readJson(PUBLISHED_META, { version: 1, items: {} });
  publishedMeta.items = publishedMeta.items && typeof publishedMeta.items === "object" ? publishedMeta.items : {};
  let publishedMetaWrite = Promise.resolve();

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
      .flatMap((row) => (platform === "odysee" ? [row.id, row.url] : [row.id]))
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
    const limitRow = (video, limit, detail) => ({
      platform, kind: video.kind, ok: false, skipped: "PLATFORM_LIMIT", state: "PLATFORM_LIMIT",
      reason: limit.code || "PLATFORM_LIMIT", detail,
      platformLimit: limit,
      nextAction: limit.nextAllowedUtc ? `retry after ${limit.nextAllowedUtc}` : "retry on the next run",
    });
    const dailymotionLimitRow = (video, code, detail, extra = {}) => limitRow(
      video,
      { code, text: detail, at: new Date().toISOString(), ...extra },
      detail,
    );
    let dmState = null;
    let dmChoice = null;
    let dmChosen = null;
    const cadenceStart = platformCapacity({ platform, ledger, now: Date.now() });
    if (!cadenceStart.allowed) {
      for (const video of videos) {
        rows.push({
          ...limitRow(video, {
            code: CADENCE_LIMIT,
            text: `PLATFORM_DAILY_CADENCE_LIMIT: ${platform} has ${cadenceStart.used}/${cadenceStart.cap} uploads in the last 24 hours; next slot opens at ${cadenceStart.nextAllowedUtc}`,
            at: new Date().toISOString(),
            source: cadenceStart.source,
            nextAllowedUtc: cadenceStart.nextAllowedUtc,
            nextAllowedBerlin: cadenceStart.nextAllowedBerlin,
          }, `PLATFORM_DAILY_CADENCE_LIMIT: ${platform} has ${cadenceStart.used}/${cadenceStart.cap} uploads in the rolling 24 hours; ${episodeId} waits until ${cadenceStart.nextAllowedUtc}. No upload was attempted.`),
          pending: true,
          nextAction: `wait until ${cadenceStart.nextAllowedUtc} before uploading to ${platform}`,
        });
      }
      return rows;
    }
    let ytLimit = platform === "youtube" ? youtubeLimitActive(ytState, Date.now()) : null;
    let ytThumbLimit = platform === "youtube" ? youtubeThumbnailLimitActive(ytThumbState, Date.now()) : null;
    const thumbnailLimitRow = (video, limit) => ({
      platform: "youtube",
      kind: video.kind,
      scope: "thumbnail",
      ok: false,
      skipped: "PLATFORM_LIMIT",
      state: "PLATFORM_LIMIT",
      reason: "YOUTUBE_THUMBNAIL_403",
      detail: `custom thumbnail was not set: YouTube needs channel verification for custom thumbnails (review usually 24 h). The bright first frame covers the video meanwhile. No retry until ${limit.nextAllowedBerlin || limit.nextAllowedUtc} Berlin (${limit.nextAllowedUtc} UTC).`,
      platformLimit: limit,
      nextAction: `retry the custom thumbnail from the next run after ${limit.nextAllowedUtc}; the bright first frame covers the video until then`,
    });
    if (ytLimit) {
      warnings.push(
        `YOUTUBE_DAILY_UPLOAD_LIMIT active until ${ytLimit.nextAllowedBerlin || ytLimit.nextAllowedUtc} Berlin (${ytLimit.nextAllowedUtc} UTC): YouTube files are skipped without an API call until then.`,
      );
    }
    if (platform === "dailymotion") {
      const dmVideos = videos.filter((video) => !skip.has(`dailymotion:${video.kind}`));
      dmChoice = chooseDailymotionVideo(dmVideos, ledger, Date.now());
      dmState = dmChoice.state;
      dmChosen = dmChoice.chosen;
      if (dmChoice.preferred) warnings.push(`DAILYMOTION_ALTERNATION ${dmChoice.reason}`);
    }
    for (const video of videos) {
      const prior = alreadyPublished(ledger, video.sha256, platform);
      if (prior) {
        rows.push({
          platform, kind: video.kind, ok: true, skipped: "ALREADY_PUBLISHED", url: prior.url, id: prior.id,
          detail: `ledger hash match: ${prior.id} was read back on an earlier run`,
        });
        continue;
      }
      // A re-render changes the sha256, so the hash cannot be the only guard:
      // one episode and kind goes to a platform exactly once, whatever the file hash.
      const itemKey = `${episodeId}-${video.kind}`;
      const priorItem = (ledger.records || []).find(
        (row) => row.platform === platform && row.ok !== false && String(row.item || "").trim() === itemKey && (row.id || row.url),
      );
      if (priorItem) {
        rows.push({
          platform, kind: video.kind, ok: true, skipped: "ALREADY_PUBLISHED", url: priorItem.url || null, id: priorItem.id || null,
          detail: `ledger already holds ${priorItem.id || priorItem.url} for ${itemKey}; no second upload`,
        });
        continue;
      }
      // Every publish attempt reads the durable queue first.
      const qKey = queueKey(episodeId, platform, video.kind);
      const q = args.dryRun ? uploadQueue.items[qKey] : await getQueueItem(ROOT, qKey);
      if (q) {
        if (q.state === "uploaded") {
          rows.push({
            platform, kind: video.kind, ok: true, skipped: "ALREADY_PUBLISHED",
            url: q.url || null, id: q.id || null,
            detail: `queue item is uploaded${q.uploadedAt ? ` at ${q.uploadedAt}` : ""}; no second upload`,
          });
          continue;
        }
        if (q.state === "uploading") {
          rows.push({
            platform, kind: video.kind, ok: false, skipped: "PLATFORM_LIMIT", state: "PLATFORM_LIMIT",
            reason: "QUEUE_UPLOADING",
            detail: `another run claimed this queue item${q.lastAttemptAt ? ` at ${q.lastAttemptAt}` : ""}; this run will not touch it`,
            nextAction: "wait for that run; inspect loop/upload-queue.json if it stays uploading",
          });
          continue;
        }
        if (q.state === "failed") {
          rows.push({
            platform, kind: video.kind, ok: false, skipped: "FAILED", state: "failed",
            reason: q.reason || "FAILED", detail: q.detail || "queue item failed; no link was printed",
            nextAction: q.nextAction || "needs a person: inspect the failed read-back; no automatic retry",
          });
          continue;
        }
        if (q.neverReupload || q.reason === "DAILYMOTION_REMOVED_NEVER_REUPLOAD") {
          rows.push({
            platform, kind: video.kind, ok: false, skipped: "NEVER_REUPLOAD", state: "withheld",
            reason: "DAILYMOTION_REMOVED_NEVER_REUPLOAD",
            detail: q.detail || "the removed Dailymotion video is never re-uploaded; the appeal is pending",
            nextAction: q.nextAction || "do not re-upload; wait for the Dailymotion appeal answer",
          });
          continue;
        }
        if (q.needsHuman) {
          rows.push({
            platform, kind: video.kind, ok: false, skipped: "RETRY_CAP", state: "RETRY_CAP",
            reason: q.reason || "RETRY_CAP", detail: q.detail || "queue item needs a person",
            nextAction: q.nextAction || "needs a person",
          });
          continue;
        }
        if (q.state === "withheld") {
          const earliest = Date.parse(q.earliestAllowedUtc || "");
          if (!Number.isFinite(earliest) || earliest > Date.now()) {
            const limit = {
              code: q.reason || "PLATFORM_LIMIT",
              text: q.detail || "",
              at: q.lastAttemptAt || null,
              ...(q.earliestAllowedUtc ? {
                nextAllowedUtc: q.earliestAllowedUtc,
                nextAllowedBerlin: q.earliestAllowedBerlin || berlinTime(earliest),
              } : {}),
              source: "loop/upload-queue.json",
            };
            rows.push({
              ...limitRow(video, limit, q.detail || "withheld by the upload queue"),
              nextAction: q.nextAction || (q.earliestAllowedUtc ? `retry after ${q.earliestAllowedUtc}` : "wait for the queue dependency"),
            });
            continue;
          }
        }
      }
      const cadenceNow = platformCapacity({ platform, ledger, now: Date.now() });
      if (!cadenceNow.allowed) {
        rows.push({
          ...limitRow(video, {
            code: CADENCE_LIMIT,
            text: `PLATFORM_DAILY_CADENCE_LIMIT: ${platform} has ${cadenceNow.used}/${cadenceNow.cap} uploads in the last 24 hours; next slot opens at ${cadenceNow.nextAllowedUtc}`,
            at: new Date().toISOString(),
            source: cadenceNow.source,
            nextAllowedUtc: cadenceNow.nextAllowedUtc,
            nextAllowedBerlin: cadenceNow.nextAllowedBerlin,
          }, `PLATFORM_DAILY_CADENCE_LIMIT: ${platform} has ${cadenceNow.used}/${cadenceNow.cap} uploads in the rolling 24 hours; ${episodeId} waits until ${cadenceNow.nextAllowedUtc}. No upload was attempted.`),
          pending: true,
          nextAction: `wait until ${cadenceNow.nextAllowedUtc} before uploading ${episodeId} to ${platform}`,
        });
        continue;
      }
      if (skip.has(`${platform}:${video.kind}`)) {
        rows.push({
          platform, kind: video.kind, ok: false, skipped: "RETRY_CAP", state: "RETRY_CAP",
          reason: "RETRY_CAP",
          detail: "two runs already failed for this file on this platform; no third upload was made",
          nextAction: "needs a person: inspect the last report and fix the platform page",
        });
        continue;
      }
      if (platform === "dailymotion") {
        if (dmState?.blocked) {
          rows.push({
            ...dailymotionLimitRow(
              video,
              "DAILYMOTION_DAILY_UPLOAD_LIMIT",
              `Dailymotion allows one upload per 24 hours; last upload ${dmState.last.id || dmState.last.kind || "unknown"} at ${dmState.last.at}; next allowed ${dmState.nextAllowedBerlin} Berlin (${dmState.nextAllowedUtc} UTC). This file was not attempted and no link is claimed.`,
              {
                source: "ledger successful upload + official 24-hour rule",
                lastUpload: dmState.last,
                nextAllowedUtc: dmState.nextAllowedUtc,
                nextAllowedBerlin: dmState.nextAllowedBerlin,
              },
            ),
            pending: true,
            nextAction: `retry after ${dmState.nextAllowedBerlin} Berlin (${dmState.nextAllowedUtc} UTC)`,
          });
          continue;
        }
        if (dmChosen && video.sha256 !== dmChosen.sha256) {
          rows.push({
            ...dailymotionLimitRow(
              video,
              "DAILYMOTION_ONE_FILE_PER_DAY",
              `Dailymotion takes ONE file per day; ${dmChoice?.reason || "the other kind goes first"}; ${dmChosen.kind} ${dmChosen.name} is the priority file for this run, so ${video.kind} ${video.name} waits for the next 24-hour window and was not attempted. No link is claimed.`,
              {
                source: "publisher alternation rule",
                chosen: { kind: dmChosen.kind, name: dmChosen.name, sha256: dmChosen.sha256 },
              },
            ),
            pending: true,
            nextAction: "next run after the chosen file's 24-hour window; the loop alternates Short and Long",
          });
          continue;
        }
      }
      if (platform === "youtube" && ytLimit) {
        rows.push(
          limitRow(
            video,
            ytLimit,
            `YouTube daily upload limit is active; next attempt allowed ${ytLimit.nextAllowedBerlin} Berlin (${ytLimit.nextAllowedUtc} UTC). YouTube clears by waiting 24 hours. This file was not attempted and no link is claimed.`,
          ),
        );
        continue;
      }
      const thumbBlocked = platform === "youtube" && Boolean(ytThumbLimit);
      if (args.dryRun) {
        const qPlan = uploadQueue.items[qKey];
        rows.push({
          platform, kind: video.kind, ok: true, skipped: "DRY_RUN",
          queueState: qPlan?.state || "pending",
          ...(qPlan?.reason ? { queueReason: qPlan.reason } : {}),
          ...(qPlan?.earliestAllowedUtc ? { queueEarliestUtc: qPlan.earliestAllowedUtc } : {}),
        });
        if (thumbBlocked) rows.push(thumbnailLimitRow(video, ytThumbLimit));
        continue;
      }
      const claim = await claimQueueItem(ROOT, qKey, { now: Date.now(), claimId: `${process.pid}-${qKey}-${Date.now()}` });
      if (!claim.ok) {
        if (claim.reason === "ALREADY_UPLOADED" || claim.item?.state === "uploaded") {
          rows.push({
            platform, kind: video.kind, ok: true, skipped: "ALREADY_PUBLISHED",
            url: claim.item?.url || null, id: claim.item?.id || null,
            detail: "queue item was uploaded by another run; no second upload",
          });
        } else if (claim.reason === "IN_FLIGHT") {
          rows.push({
            platform, kind: video.kind, ok: false, skipped: "PLATFORM_LIMIT", state: "PLATFORM_LIMIT",
            reason: "QUEUE_UPLOADING", detail: "another run claimed this queue item; no upload from this run",
          });
        } else if (claim.reason === "WITHHELD" || claim.reason === "WAITING_FOR") {
          rows.push({
            platform, kind: video.kind, ok: false, skipped: "PLATFORM_LIMIT", state: "PLATFORM_LIMIT",
            reason: claim.item?.reason || "PLATFORM_LIMIT",
            detail: claim.item?.detail || `queue item is not due (${claim.reason})`,
            nextAction: claim.item?.nextAction || "wait for the queue wake-up time",
          });
        } else if (claim.reason === "FAILED") {
          rows.push({
            platform, kind: video.kind, ok: false, skipped: "FAILED", state: "failed",
            reason: claim.item?.reason || "FAILED", detail: claim.item?.detail || "queue item failed; no link was printed",
            nextAction: claim.item?.nextAction || "needs a person: inspect the failed read-back; no automatic retry",
          });
        } else if (claim.reason === "NEVER_REUPLOAD") {
          rows.push({
            platform, kind: video.kind, ok: false, skipped: "NEVER_REUPLOAD", state: "withheld",
            reason: "DAILYMOTION_REMOVED_NEVER_REUPLOAD",
            detail: claim.item?.detail || "the removed Dailymotion video is never re-uploaded; the appeal is pending",
            nextAction: claim.item?.nextAction || "do not re-upload; wait for the Dailymotion appeal answer",
          });
        } else if (claim.reason === "NEEDS_HUMAN" || claim.item?.needsHuman) {
          rows.push({
            platform, kind: video.kind, ok: false, skipped: "RETRY_CAP", state: "RETRY_CAP",
            reason: claim.item?.reason || "RETRY_CAP", detail: claim.item?.detail || "queue item needs a person",
            nextAction: claim.item?.nextAction || "needs a person",
          });
        } else {
          rows.push({
            platform, kind: video.kind, ok: false, skipped: "PLATFORM_LIMIT", state: "PLATFORM_LIMIT",
            reason: claim.reason || "QUEUE_CLAIM_REFUSED", detail: "queue claim was refused; no upload was made",
          });
        }
        continue;
      }
      // Record the platform start for the report. The cadence gate above is
      // the authority; another episode published earlier the same day does not
      // refuse this one while the platform still has room.
      markEpisodeStart({ root: ROOT, episode: episodeId, now: Date.now(), platform });
      const pmeta = platformMeta?.platforms?.[platform]?.[video.kind] || null;
      const platformThumb = thumbs ? resolveThumbnail(dir, thumbs, platform, video.kind, pmeta?.thumbnail_variant || null) : null;
      const fallbackThumb = video.meta.thumbnail ? join(dir, video.meta.thumbnail) : null;
      const thumbPath = platformThumb || (fallbackThumb && existsSync(fallbackThumb) ? fallbackThumb : null);
      const thumbRel = thumbPath ? (thumbPath === dir || thumbPath.startsWith(`${dir}/`) ? relative(dir, thumbPath) : thumbPath) : null;
      let coverTimestampMs = thumbs?.[video.kind]?.cover_timestamp_ms;
      if (!Number.isFinite(Number(coverTimestampMs))) {
        try {
          coverTimestampMs = firstBrightFrameMs(video.path).ms;
        } catch {
          coverTimestampMs = null;
        }
      }
      const trendCheck = trendChecks.find((check) => check.platform === platform && check.kind === video.kind) || null;
      const meta = {
        ...video.meta,
        ...(pmeta || {}),
        query: video.meta.query || gameName || video.title,
        evidence: trendCheck?.evidenceUrl || video.meta.evidence || rawSeo.trend?.evidence_url || "https://www.twitch.tv/directory",
        category: video.meta.category || "Gaming",
        thumbnail: thumbBlocked ? null : thumbPath,
        ...(Number.isFinite(Number(coverTimestampMs)) ? { coverTimestampMs: Number(coverTimestampMs) } : {}),
      };
      const started = Date.now();
      let uploadedId = null;
      try {
        // Model answer gate F: verify thumbnails.set OAuth scope BEFORE any
        // YouTube upload; fail closed and do not fall back to an auto frame.
        if (platform === "youtube" && thumbPath && !thumbBlocked) {
          const scopeCheck = await preflightYouTubeThumbnailScope({ env: process.env });
          if (!scopeCheck.ok) {
            throw new Stop("YOUTUBE_THUMBNAIL_PERMISSION_MISSING", `YouTube upload refused before start: ${scopeCheck.detail} (${scopeCheck.reason})`);
          }
        }
        const out = mod.transport === "api"
          ? await mod.upload({ video: { path: video.path, kind: video.kind, seconds: video.seconds, bytes: video.bytes }, meta, knownIds: knownIdsFor(), episode: episodeId })
          : await withPlatform(platform, (page, ctx) => mod.upload({ page, video: { path: video.path, kind: video.kind, seconds: video.seconds, bytes: video.bytes }, meta, box: ctx.box, knownIds: knownIdsFor(), net: ctx.net, attempt: ctx.attempt, episode: episodeId }), { box: {} });
        if (!String(out?.id || "").trim()) {
          const pageWords = out?.pageText ? `page said "${String(out.pageText).slice(0, 700)}"` : "upload returned no id";
          throw new Stop("NO_VIDEO_ID_AFTER_UPLOAD", `${platform}: ${pageWords}; nothing was written to the ledger`);
        }
        const returnedId = String(out.id).trim();
        uploadedId = returnedId;
        // Read-back BEFORE any link, ledger row, uploaded state or report link.
        // A disagreement fails the item instead of printing a link.
        const verified = await readBackPublished(platform, {
          id: returnedId,
          url: out.url,
          claimName: out.claimName,
          claimId: out.claimId,
          publicCheck: out.publicCheck || (platform === "rumble" && out.readBack === true
            ? {
                ok: true,
                id: returnedId,
                url: out.url,
                title: out.title || null,
                state: out.state || "published",
                source: "rumble public page read in a fresh browser page (stranger view)",
              }
            : null),
          title: out.title || null,
          pageText: out.pageText || null,
        });
        if (String(verified?.id || "").trim() !== returnedId) {
          throw new Stop("READBACK_MISMATCH", `${platform}: public read-back id "${String(verified?.id || "").slice(0, 80)}" does not match returned id ${returnedId}`);
        }
        if (!String(verified?.url || "").trim()) {
          throw new Stop("NOT_A_PUBLIC_LINK", `${platform}: public read-back returned no public url for ${returnedId}`);
        }
        const publicUrl = String(verified.url).trim();
        const publicState = verified.state || out.state || "published";
        if (platform === "odysee") {
          const problem = claimProblemForVideo(video, { name: out.claimName, claimId: out.claimId, url: publicUrl });
          if (problem) throw new Stop("CLAIM_NAME_MISMATCH", `odysee: ${problem}; nothing was written to the ledger`);
        }
        // An id the ledger already holds is NEVER a new link.
        // Ids are exact and case sensitive. A URL is only compared whole: a YouTube id
        // lives in the query string, so stripping the query made every upload look like
        // the first video the ledger held.
        const returnedUrl = publicUrl.replace(/#.*$/, "");
        const priorSame = ledger.records.find((row) => row.platform === platform && row.ok && (
          (returnedId && String(row.id || "").trim() === returnedId) ||
          (returnedUrl && String(row.url || "").trim().replace(/#.*$/, "") === returnedUrl)
        ));
        if (priorSame) {
          throw new Stop(
            "DUPLICATE_UPLOAD_ID",
            `${platform}: upload returned id ${returnedId}, which the ledger already holds as ${priorSame.id || priorSame.url} for ${priorSame.item || "another item"}; no second link was recorded`,
          );
        }
        let thumbForRow = out.thumb || null;
        let thumbnailLimitForRow = null;
        let thumbnailOutcomeForRow = null;
        if (platform === "youtube") {
          const thumb = out.thumb && typeof out.thumb === "object" ? out.thumb : null;
          const outcome = thumb ? classifyThumbnailOutcome(thumb, { platform }) : null;
          if (thumb && thumb.state === "set" && thumb.verified === true) {
            if (ytThumbState) {
              ytThumbState = null;
              await unlink(THUMB_LOG).catch(() => {});
            }
            ytThumbLimit = null;
          } else if (outcome?.kind === "permission") {
            thumbForRow = {
              ...thumb,
              code: THUMBNAIL_PERMISSION_DENIED,
              errorClass: "permission",
              unavailable: true,
              requiredScope: outcome.requiredScope || null,
              failedCall: outcome.failedCall || null,
            };
            thumbnailOutcomeForRow = thumbnailOutcomeRow(video, outcome, platform);
            const scopeNote = outcome.requiredScope ? ` Required scope: ${outcome.requiredScope}.` : "";
            warnings.push(`YOUTUBE_THUMBNAIL_UNAVAILABLE: ${String(outcome.message || thumb.detail || "provider permission error").slice(0, 200)}.${scopeNote} Recorded unavailable, not verified, no retry loop. The video is public; the bright first frame covers it meanwhile.`);
          } else if (thumb && thumb.state === "refused" && Number(thumb.status) === 403 && outcome?.kind === "known_limit") {
            const limit = youtubeThumbnailLimitFromRefusal(thumb, { item: `${episodeId}-${video.kind}`, now: Date.now() });
            ytThumbLimit = limit;
            ytThumbState = limit;
            thumbnailLimitForRow = limit;
            try {
              await writeFile(THUMB_LOG, `${JSON.stringify(limit, null, 2)}\n`);
            } catch (writeErr) {
              warnings.push(`YOUTUBE_THUMBNAIL_LIMIT_STATE_NOT_SAVED: ${String(writeErr?.message || writeErr).slice(0, 200)}`);
            }
            thumbForRow = {
              ...thumb,
              code: "YOUTUBE_THUMBNAIL_403",
              knownLimit: true,
              nextAllowedUtc: limit.nextAllowedUtc,
              nextAllowedBerlin: limit.nextAllowedBerlin,
            };
            warnings.push(`YOUTUBE_THUMBNAIL_403: ${String(thumb.detail || "custom thumbnails need channel verification").slice(0, 200)}. Known limit; not retried until ${limit.nextAllowedUtc} after the verification review. The bright first frame is used meanwhile.`);
          } else if (thumbBlocked) {
            thumbnailLimitForRow = ytThumbLimit;
            thumbForRow = {
              state: "skipped",
              code: "YOUTUBE_THUMBNAIL_403",
              knownLimit: true,
              nextAllowedUtc: ytThumbLimit.nextAllowedUtc,
              nextAllowedBerlin: ytThumbLimit.nextAllowedBerlin,
            };
          } else if (thumb && (thumb.state === "set" || thumb.state === "refused" || thumb.state === "error")) {
            const fail = outcome || classifyThumbnailOutcome(thumb, { platform }) || { kind: "other", message: thumb.detail || "thumbnail failed", failedCall: null };
            thumbForRow = { ...thumb, errorClass: fail.kind, ...(fail.requiredScope ? { requiredScope: fail.requiredScope } : {}) };
            thumbnailOutcomeForRow = thumbnailOutcomeRow(video, fail, platform);
            warnings.push(`${fail.kind === "transient" ? "YOUTUBE_THUMBNAIL_TRANSIENT_ERROR" : "YOUTUBE_THUMBNAIL_FAILED"}: ${String(fail.message || thumb.detail || "thumbnail not verified").slice(0, 200)}. The video is uploaded; the run fails so the thumbnail error is visible.`);
          }
        }
        const at = new Date().toISOString();
        const publicEvidence = [out.evidence, `public read-back: ${verified.source || "passed"}`].filter(Boolean).join("; ");
        const row = {
          sha256: video.sha256, platform, item: `${episodeId}-${video.kind}`, kind: video.kind,
          id: returnedId, url: publicUrl, at, ok: true, dryRun: false, readBack: true,
          ...(out.title ? { title: out.title } : {}),
          duration: Number(video.seconds.toFixed(2)),
          ...(out.claimSource ? { claimSource: out.claimSource } : {}),
          ...(out.claimName ? { claimName: out.claimName } : {}),
          ...(out.claimQuery ? { claimQuery: out.claimQuery } : {}),
        };
        let ledgerSaved = true;
        try {
          appendCreatedRecord(ledger, row);
        } catch (err) {
          ledgerSaved = false;
          warnings.push(`LEDGER_REFUSED_AFTER_UPLOAD ${String(err?.message || err).slice(0, 300)}; the queue marks this item uploaded to prevent a duplicate, a person must repair the ledger`);
        }
        if (ledgerSaved) await saveLedger();
        publishedMeta.items[`${episodeId}|${platform}|${video.kind}`] = {
          episode: episodeId, platform, kind: video.kind, at, id: returnedId, url: publicUrl,
          title: meta.title || null, title_formula: pmeta?.title_formula || null,
          hashtags: Array.isArray(meta.hashtags) ? meta.hashtags : [], hashtag_variant: pmeta?.hashtag_variant || null,
          thumbnail_variant: pmeta?.thumbnail_variant || null, thumbnail_path: thumbRel || null,
          publish_hour: pmeta?.publish_hour || null, publish_hour_utc: pmeta?.publish_hour_utc ?? null,
        };
        publishedMeta.updated_at = at;
        const metaSnapshot = `${JSON.stringify(publishedMeta, null, 2)}\n`;
        publishedMetaWrite = publishedMetaWrite.then(() => writeFile(PUBLISHED_META, metaSnapshot)).catch(() => {});
        await publishedMetaWrite;
        const uploadedAtMs = Date.parse(at);
        await finishQueueItem(ROOT, qKey, {
          now: uploadedAtMs, id: returnedId, url: publicUrl, uploadedAt: at, readBack: true, verified: ledgerSaved,
          detail: ledgerSaved
            ? `uploaded and passed public read-back: ${verified.source || "public check"}; ${publicUrl}`
            : `uploaded and passed public read-back; ledger append was refused: ${verified.source || "public check"}; ${publicUrl}`,
        });
        if (platform === "dailymotion") {
          const nextQueue = await readUploadQueue(ROOT);
          const nextMs = uploadedAtMs + 24 * 60 * 60 * 1000;
          for (const [k, it] of Object.entries(nextQueue.items)) {
            if (it.platform !== "dailymotion" || it.scope !== "video" || k === qKey) continue;
            if (it.state === "uploaded" || it.state === "uploading" || it.state === "failed" || it.needsHuman || it.neverReupload) continue;
            it.state = "withheld";
            it.reason = "DAILYMOTION_ONE_FILE_PER_DAY";
            it.detail = `Dailymotion takes one file per day; waits 24 h after ${qKey} uploaded at ${at}`;
            it.waitingFor = qKey;
            it.earliestAllowedUtc = new Date(nextMs).toISOString();
            it.earliestAllowedBerlin = berlinTime(nextMs);
            it.updatedAt = at;
          }
          nextQueue.updated_at = at;
          await writeUploadQueue(ROOT, nextQueue);
        }
        if (platform === "youtube") {
          const thumbKey = queueKey(episodeId, "youtube", video.kind, "thumbnail");
          const thumb = out.thumb && typeof out.thumb === "object" ? out.thumb : null;
          if (thumb?.state === "set" && thumb.verified === true) {
            await finishQueueItem(ROOT, thumbKey, {
              now: uploadedAtMs, id: returnedId, url: publicUrl, uploadedAt: at, readBack: true, verified: true,
              detail: thumb.detail || "custom thumbnail set and verified by videos.list read-back",
            });
          } else if (thumbnailOutcomeForRow?.errorClass === "permission") {
            await setThumbnailState(ROOT, {
              episode: episodeId, kind: video.kind, videoId: returnedId, url: publicUrl, sha256: video.sha256,
              thumbPath: thumbRel, unavailable: true, reason: THUMBNAIL_PERMISSION_DENIED,
              requiredScope: thumbnailOutcomeForRow.requiredScope || null,
              failedCall: thumbnailOutcomeForRow.failedCall || null,
              providerStatus: thumbnailOutcomeForRow.status ?? thumb?.readBackStatus ?? thumb?.status ?? null,
              detail: thumbnailOutcomeForRow.detail, nextAction: thumbnailOutcomeForRow.nextAction, now: uploadedAtMs,
            });
          } else if (thumbnailLimitForRow) {
            await setThumbnailState(ROOT, {
              episode: episodeId, kind: video.kind, videoId: returnedId, url: publicUrl, sha256: video.sha256,
              thumbPath: thumbRel, limit: thumbnailLimitForRow,
              detail: `custom thumbnail withheld until ${thumbnailLimitForRow.nextAllowedUtc}; YouTube needs channel verification.`,
              now: uploadedAtMs,
            });
            const q2 = await readUploadQueue(ROOT);
            applyPlatformLimit(q2, {
              platform: "youtube", code: "YOUTUBE_THUMBNAIL_403",
              nextAllowedUtc: thumbnailLimitForRow.nextAllowedUtc,
              nextAllowedBerlin: thumbnailLimitForRow.nextAllowedBerlin,
              detail: "Custom thumbnails need channel verification; the bright first frame covers the video meanwhile.",
              scope: "thumbnail",
            });
            await writeUploadQueue(ROOT, q2);
          } else if (thumbnailOutcomeForRow?.fatal) {
            await setThumbnailState(ROOT, {
              episode: episodeId, kind: video.kind, videoId: returnedId, url: publicUrl, sha256: video.sha256,
              thumbPath: thumbRel, state: "pending", reason: thumbnailOutcomeForRow.reason || THUMBNAIL_TRANSIENT_ERROR,
              detail: thumbnailOutcomeForRow.detail || thumb?.detail || "custom thumbnail failed", now: uploadedAtMs,
            });
          } else if (thumb && thumb.state === "set") {
            await setThumbnailState(ROOT, {
              episode: episodeId, kind: video.kind, videoId: returnedId, url: publicUrl, sha256: video.sha256,
              thumbPath: thumbRel, state: "pending", reason: "THUMBNAIL_NOT_VERIFIED",
              detail: thumb.detail || "custom thumbnail was not verified by the videos.list read-back", now: uploadedAtMs,
            });
          } else if (thumb && thumb.state === "refused") {
            await setThumbnailState(ROOT, {
              episode: episodeId, kind: video.kind, videoId: returnedId, url: publicUrl, sha256: video.sha256,
              thumbPath: thumbRel, state: "pending", reason: `YOUTUBE_THUMBNAIL_${thumb.status || "REFUSED"}`,
              detail: thumb.detail || "custom thumbnail was refused", now: uploadedAtMs,
            });
          }
        }
        await appendReceipt(PUBLISH_LOG, {
          at, platform, kind: video.kind, item: row.item, url: publicUrl, id: returnedId, title: out.title || video.title,
          duration: row.duration, sha256: video.sha256, bytes: video.bytes, state: publicState,
          evidence: publicEvidence, episode: episodeId,
        }).catch(() => {});
        rows.push({
          platform, kind: video.kind, ok: true, url: publicUrl, id: returnedId, title: out.title || video.title, state: publicState,
          claimSource: out.claimSource || null, claimName: out.claimName || null, claimQuery: out.claimQuery || null,
          seconds: Math.round((Date.now() - started) / 1000), evidence: publicEvidence,
          attempts: out.attempts || 1, thumb: thumbForRow, readBack: true,
        });
        if (platform === "youtube") {
          if (thumbnailLimitForRow) rows.push(thumbnailLimitRow(video, thumbnailLimitForRow));
          if (thumbnailOutcomeForRow) rows.push(thumbnailOutcomeForRow);
        }
      } catch (err) {
        const picture = err?.scene || null;
        const network = err?.network || picture?.network || null;
        let limit = err?.platformLimit || (platform === "dailymotion" ? dailymotionQuotaLimit(err, network) : platform === "youtube" ? youtubeUploadLimit(err, Date.now()) : null);
        if (platform === "dailymotion" && limit && !limit.nextAllowedUtc) {
          const dmNow = Date.now();
          const hourLimit = /HOUR/.test(String(limit.code || ""));
          const dmStateNow = dailymotionUploadState(ledger, dmNow);
          const lastNextMs = dmStateNow.last ? Date.parse(dmStateNow.last.at) + 24 * 60 * 60 * 1000 : NaN;
          const nextMs = hourLimit
            ? dmNow + 60 * 60 * 1000
            : Number.isFinite(lastNextMs) && lastNextMs > dmNow
              ? lastNextMs
              : dmNow + 24 * 60 * 60 * 1000;
          limit = {
            ...limit,
            nextAllowedUtc: new Date(nextMs).toISOString(),
            nextAllowedBerlin: berlinTime(nextMs),
            source: `${limit.source || "Dailymotion upload answer"}; next allowed ${hourLimit ? "from the hourly rule" : dmStateNow.last ? "from the last successful upload + 24 h" : "from the platform 24 h rule"}`,
          };
        }
        if (limit && platform === "youtube") {
          ytLimit = limit;
          ytState = {
            updatedAt: new Date().toISOString(),
            limits: { ...(ytState?.limits && !Array.isArray(ytState.limits) ? ytState.limits : {}), youtube: limit },
          };
          try {
            await writeFile(YOUTUBE_LIMIT, `${JSON.stringify(ytState, null, 2)}\n`);
          } catch (writeErr) {
            warnings.push(`YOUTUBE_LIMIT_STATE_NOT_SAVED: ${String(writeErr?.message || writeErr).slice(0, 200)}`);
          }
        }
        if (limit) {
          await failQueueItem(ROOT, qKey, {
            now: Date.now(), limit, reason: limit.code || "PLATFORM_LIMIT",
            detail: limit.text || String(err?.detail || err?.message || err).slice(0, 600),
            nextAction: limit.nextAllowedUtc ? `retry after ${limit.nextAllowedUtc}` : "retry on the next run",
          });
          if (platform === "youtube" || platform === "dailymotion") {
            const q2 = await readUploadQueue(ROOT);
            applyPlatformLimit(q2, {
              platform,
              code: limit.code || "PLATFORM_LIMIT",
              nextAllowedUtc: limit.nextAllowedUtc,
              nextAllowedBerlin: limit.nextAllowedBerlin,
              detail: limit.text || String(err?.detail || err?.message || err).slice(0, 600),
              scope: "video",
            });
            await writeUploadQueue(ROOT, q2);
          }
          const detail = platform === "youtube"
            ? `YouTube daily upload limit reached: ${limit.text}. Next attempt allowed ${limit.nextAllowedBerlin} Berlin (${limit.nextAllowedUtc} UTC). YouTube clears by waiting 24 hours; no retry was made and no link is claimed.`
            : String(err?.detail || err?.message || err).slice(0, 2600);
          rows.push({
            ...limitRow(video, limit, detail),
            uploaded: Boolean(uploadedId),
            ...(uploadedId ? { uploadedId } : {}),
            seconds: Math.round((Date.now() - started) / 1000),
            shot: picture?.shot || null,
            pageDump: picture?.dump || null,
            pageUrl: picture?.url || null,
            failureDetails: err?.failureDetails || null,
            fileFacts: err?.fileFacts || null,
            failureEvidence: err?.failureEvidence ? { shot: err.failureEvidence.shot || null, dump: err.failureEvidence.dump || null } : null,
            network,
          });
          continue;
        }
        let failReason = err?.name === "Stop" || err?.reason ? err.reason : err?.name || "ERROR";
        if (failReason === "NO_NEW_ID") failReason = "NO_VIDEO_ID_AFTER_UPLOAD";
        else if (failReason === "NO_READBACK") failReason = "READBACK_FAILED";
        else if (failReason === "NO_URL") failReason = "NOT_A_PUBLIC_LINK";
        const failedState = FAILED_QUEUE_REASONS.has(failReason);
        const failDetail = String(err?.detail || err?.message || err).slice(0, 2600);
        const nextAction = failedState
          ? "needs a person: no link was printed; inspect the failed read-back before another attempt"
          : "retry on the next run unless the two-run cap is reached";
        await failQueueItem(ROOT, qKey, {
          now: Date.now(), reason: failReason, detail: failDetail,
          ...(failedState ? { state: "failed" } : {}),
          nextAction,
        });
        rows.push({
          platform, kind: video.kind, ok: false,
          reason: failReason,
          detail: failDetail,
          nextAction,
          uploaded: Boolean(uploadedId),
          ...(uploadedId ? { uploadedId } : {}),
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

  const queuePlan = args.dryRun
    ? planQueue(uploadQueue, { now: queueNow, runAt: nextLoopRunUtc(queueNow), episodes: [episodeId] })
    : null;
  if (!args.dryRun) {
    const qFinal = await readUploadQueue(ROOT);
    syncQueueWithLimits(qFinal, {
      now: Date.now(),
      ytLimit: youtubeLimitActive(ytState, Date.now()),
      thumbLimit: youtubeThumbnailLimitActive(ytThumbState, Date.now()),
      ledger,
      dmPause,
    });
    await writeUploadQueue(ROOT, qFinal);
  }

  const ok = results.filter((row) => row.ok);
  const report = {
    episode: episodeId, at: new Date().toISOString(), dir, dryRun: args.dryRun,
    files: videos.map((video) => ({ kind: video.kind, name: video.name, sha256: video.sha256, seconds: Number(video.seconds.toFixed(2)), bytes: video.bytes })),
    thumbnail: thumbnail || null,
    thumbnails: thumbs || null,
    titled: { short: seo.short.title, long: seo.long.title },
          platform_metadata: platformMeta ? { generated_at: platformMeta.generated_at, trends: platformMeta.trends, platforms: platformMeta.platforms, playbooks: platformMeta.playbooks } : null,
      gate: { ok: true, problems: [], notes: gate.notes, rules: gate.rules },
    warnings,
    upload_queue: args.dryRun ? {
      path: "loop/upload-queue.json",
      at: new Date(queueNow).toISOString(),
      nextRunAt: nextLoopRunUtc(queueNow),
      items: queuePlan,
    } : null,
    links: ok.filter((row) => row.id && row.url && !row.skipped).map((row) => ({ platform: row.platform, kind: row.kind, url: row.url, state: row.state })),
    rows: results,
  };

  const jsonPath = await writeReport({ reportsDir: REPORTS, root: ROOT, report });
  printReport(report, results, jsonPath);
  if (args.json) console.log(JSON.stringify(report, null, 2));

  const exitCode = broadcastExitCode(results, { dryRun: args.dryRun });
  const failedRows = results.filter((row) => !row.ok && row.skipped !== "PLATFORM_LIMIT" && row.skipped !== "RETRY_CAP");
  const verifiedRows = results.filter((row) => row.ok === true);
  if (exitCode === 0 && failedRows.length && verifiedRows.length) {
    console.log(`BROADCAST_PARTIAL_SUCCESS verified=${verifiedRows.length} failed=${failedRows.map((row) => `${row.platform}:${row.kind}:${row.reason || "FAILED"}`).join(",")}`);
  }
  process.exit(exitCode);
}

/**
 * Exit code for one broadcast run.
 *
 * A partial success is a pass when at least one row went out and every row
 * that returned an upload id passed its public read-back. Failed rows stay in
 * the report and in retry-state.json. A row that returned an id but failed its
 * read-back is never a pass. A run with no verified row is a failure as before.
 */
export function broadcastExitCode(results = [], { dryRun = false } = {}) {
  const rows = Array.isArray(results) ? results : [];
  if (dryRun) return 0;
  if (!rows.length) return 2;
  if (rows.some((row) => row && row.fatal === true)) return 1;
  const okRows = rows.filter((row) => row && row.ok === true);
  const unverifiedUploads = rows.filter((row) => row && row.ok !== true && row.uploaded === true);
  const failed = rows.filter((row) => row && row.ok !== true && row.skipped !== "PLATFORM_LIMIT" && row.skipped !== "RETRY_CAP");
  const limited = rows.some((row) => row && (row.skipped === "PLATFORM_LIMIT" || row.skipped === "RETRY_CAP"));
  const links = rows.filter((row) => row && row.ok === true && row.id && row.url && !row.skipped).length;
  if (unverifiedUploads.length) return 1;
  if (failed.length) return okRows.length ? 0 : 1;
  if (!links && !limited && !okRows.length) return 2;
  return 0;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (isMain) {
  main().catch((err) => {
    console.error(`BROADCAST_FAILED ${err?.stack || err}`);
    process.exit(2);
  });
}

export { main };
