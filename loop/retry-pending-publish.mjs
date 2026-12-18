/**
 * Retry only the staged_human browser slots for one episode (TikTok, Rumble,
 * Odysee). It never touches YouTube, never changes the published ledger, and
 * never uploads a slot that is already verified_live. A failed slot stays in
 * the human queue as PENDING_HUMAN; a successful slot is moved to verified_live
 * in 07-publish-receipts.json and its one-tap queue item is removed.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { tryBrowserUpload } from '../lib/upload/browser-bridge.mjs';
import { sha256File } from '../lib/upload/chunked-uploader.mjs';

const BROWSER_PLATFORMS = ['tiktok', 'rumble', 'odysee'];
const QUEUE_PATH = 'os/state/human-publish-queue.json';

function claimSlugFor(episodeId, format) {
  return `ep-${String(episodeId).replace(/^ep_?/i, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${format}`.slice(0, 60);
}

function loadKnownLedgerIds(ledgerPath = 'published_ledger.jsonl') {
  try {
    return fs
      .readFileSync(ledgerPath, 'utf8')
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line).external_video_id)
      .filter(Boolean);
  } catch {
    return [];
  }
}

async function downloadTo(url, dest) {
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  const headers = { 'user-agent': 'codered-engine-retry/1.0' };
  if (process.env.GH_TOKEN) headers.authorization = `Bearer ${process.env.GH_TOKEN}`;
  const res = await fetch(url, { headers, redirect: 'follow' });
  if (!res.ok || !res.body) throw new Error(`DOWNLOAD_FAILED ${res.status} ${url}`);
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(dest));
  const stat = await fsp.stat(dest);
  return stat.size;
}

export async function retryPendingPublish({ episodeId, platforms = BROWSER_PLATFORMS, runDir = `os/state/runs/${episodeId}`, mediaDir = `tmp/${episodeId}`, queuePath = QUEUE_PATH }) {
  if (!episodeId) throw new Error('ERR_MISSING_EPISODE_ID');
  const wantedPlatforms = new Set(platforms);
  const plan = JSON.parse(await fsp.readFile(`${runDir}/render-plan.json`, 'utf8'));
  const release = JSON.parse(await fsp.readFile(`${runDir}/06-release-assets.json`, 'utf8'));
  const receiptsPath = `${runDir}/07-publish-receipts.json`;
  const receipts = JSON.parse(await fsp.readFile(receiptsPath, 'utf8'));
  const knownIds = loadKnownLedgerIds();

  let queue = [];
  try {
    const parsed = JSON.parse(await fsp.readFile(queuePath, 'utf8'));
    if (Array.isArray(parsed)) queue = parsed;
  } catch {
    queue = [];
  }

  const changedQueueIds = [];
  const results = [];
  for (const slot of receipts.slots || []) {
    if (!BROWSER_PLATFORMS.includes(slot.platform) || !wantedPlatforms.has(slot.platform)) continue;
    if (slot.status !== 'staged_human') continue;
    const format = slot.format;
    const platform = slot.platform;
    const t0 = Date.now();

    const filePath = path.join(mediaDir, `${format}.mp4`);
    const thumbPath = path.join(mediaDir, `thumb-${platform}.jpg`);
    try {
      if (!fs.existsSync(filePath)) {
        const url = release[format]?.browser_download_url;
        if (!url) throw new Error(`MISSING_MEDIA_URL ${format}`);
        await downloadTo(url, filePath);
      }
      if (!fs.existsSync(thumbPath)) {
        const url = release.thumbnails?.[platform]?.browser_download_url || release.thumbnails?.youtube_shorts?.browser_download_url;
        if (!url) throw new Error(`MISSING_THUMBNAIL_URL ${platform}`);
        await downloadTo(url, thumbPath);
      }
      const videoHash = (await sha256File(filePath)).sha256;
      if (slot.video_sha256 && videoHash !== slot.video_sha256) {
        throw new Error(`VIDEO_SHA_MISMATCH expected=${slot.video_sha256} got=${videoHash}`);
      }
      const thumbHash = (await sha256File(thumbPath)).sha256;
      if (slot.thumbnail_sha256 && thumbHash !== slot.thumbnail_sha256) {
        throw new Error(`THUMBNAIL_SHA_MISMATCH expected=${slot.thumbnail_sha256} got=${thumbHash}`);
      }

      const meta = {
        ...(plan.platform_metadata?.[platform] || {}),
        episode_id: episodeId,
        episode_date: new Date().toISOString().slice(0, 10).replace(/-/g, ''),
        format,
        thumbnail: thumbPath,
      };
      const claimName = meta.claim_slug || claimSlugFor(episodeId, format);
      const br = await tryBrowserUpload({
        platform,
        filePath,
        thumbnailPath: thumbPath,
        metadata: meta,
        knownIds,
        kind: format,
        claimName,
      });

      if (br.ok && br.result?.id && br.result?.url) {
        const queueId = slot.queue_id;
        slot.status = 'verified_live';
        slot.publish_mode = 'browser_studio';
        slot.external_video_id = br.result.id;
        slot.external_url = br.result.url;
        slot.video_sha256 = videoHash;
        slot.thumbnail_sha256 = thumbHash;
        slot.bytes = (await fsp.stat(filePath)).size;
        slot.duration_ms = Date.now() - t0;
        slot.title = meta.title || slot.title;
        slot.evidence = br.result.evidence;
        slot.published_at_utc = new Date().toISOString();
        delete slot.fallback_reason;
        delete slot.fallback_detail;
        delete slot.fallback_evidence;
        delete slot.queue_id;
        delete slot.one_tap_upload_url;
        if (queueId) {
          queue = queue.filter((item) => item.queue_id !== queueId);
          changedQueueIds.push(queueId);
        }
        results.push({ platform, format, ok: true, id: br.result.id, url: br.result.url });
      } else {
        slot.fallback_reason = br.error || 'BROWSER_PUBLISH_FAILED';
        if (br.detail) slot.fallback_detail = String(br.detail).slice(0, 4000);
        if (br.evidence) slot.fallback_evidence = br.evidence;
        slot.duration_ms = Date.now() - t0;
        results.push({ platform, format, ok: false, reason: slot.fallback_reason, evidence: br.evidence || null });
      }
    } catch (err) {
      const reason = String(err?.message || err);
      slot.fallback_reason = reason.split(/\s+/)[0] || 'RETRY_FAILED';
      slot.fallback_detail = reason.slice(0, 4000);
      slot.duration_ms = Date.now() - t0;
      results.push({ platform, format, ok: false, reason: slot.fallback_reason, detail: reason });
    }
  }

  receipts.generated_at_utc = new Date().toISOString();
  await fsp.mkdir(runDir, { recursive: true });
  const tmpReceipts = `${receiptsPath}.tmp.${process.pid}`;
  await fsp.writeFile(tmpReceipts, JSON.stringify(receipts, null, 2) + '\n', 'utf8');
  await fsp.rename(tmpReceipts, receiptsPath);

  await fsp.mkdir(path.dirname(queuePath), { recursive: true });
  const tmpQueue = `${queuePath}.tmp.${process.pid}`;
  await fsp.writeFile(tmpQueue, JSON.stringify(queue, null, 2) + '\n', 'utf8');
  await fsp.rename(tmpQueue, queuePath);

  return { episode_id: episodeId, results, removed_queue_ids: changedQueueIds, queue_items: queue.length };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const args = Object.fromEntries(
    process.argv
      .slice(2)
      .filter((a) => a.startsWith('--'))
      .map((a) => {
        const [k, ...v] = a.slice(2).split('=');
        return [k, v.length ? v.join('=') : true];
      }),
  );
  const episodeId = String(args.episode || args['episode-id'] || '');
  if (!episodeId) {
    console.error('Usage: node loop/retry-pending-publish.mjs --episode=<EP_ID> [--platforms=tiktok,rumble,odysee]');
    process.exit(1);
  }
  const platforms = String(args.platforms || BROWSER_PLATFORMS.join(','))
    .split(',')
    .map((p) => p.trim())
    .filter((p) => BROWSER_PLATFORMS.includes(p));
  const res = await retryPendingPublish({ episodeId, platforms });
  console.log(JSON.stringify(res, null, 2));
}
