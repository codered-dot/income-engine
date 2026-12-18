import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const HUMAN_QUEUE_TTL_MS = 48 * 3600000;

const ONE_TAP_URLS = {
  rumble: 'https://rumble.com/upload.php',
  odysee: 'https://odysee.com/$/upload',
  tiktok: 'https://www.tiktok.com/tiktokstudio/upload'
};

const FALLBACK_MODES = {
  rumble: 'RUMBLE_STUDIO_DROP_BUNDLE',
  odysee: 'ODYSEE_STAGED_HUMAN_UPLOAD',
  tiktok: 'TIKTOK_STAGED_HUMAN_UPLOAD'
};

const POST_WINDOWS = {
  rumble: '18:00-23:00',
  odysee: '14:00-20:00',
  tiktok: '22:00-02:00'
};

let _validator = null;
function getHumanItemValidator(schemaPath = 'os/schemas/human_publish_queue_item.schema.json') {
  if (_validator) return _validator;
  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  const ajv = new Ajv2020({ allErrors: true });
  addFormats(ajv);
  _validator = ajv.compile(schema);
  return _validator;
}

export function sanitizeQueueId({ episodeDate, episodeId, platform, format }) {
  const raw = `${episodeId}_${platform}_${format}`.toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
  return `hpq_${episodeDate}_${raw}`;
}

export async function stageHumanPublishItem({
  episodeId,
  episodeDate = new Date().toISOString().slice(0, 10).replace(/-/g, ''),
  platform,
  format,
  triggerReason = 'api_upload_lock',
  releaseAsset,
  metadata = {},
  attributionText = '',
  queuePath = 'os/state/human-publish-queue.json',
  schemaPath = 'os/schemas/human_publish_queue_item.schema.json'
}) {
  if (!ONE_TAP_URLS[platform]) throw new Error(`ERR_HUMAN_QUEUE_UNSUPPORTED_PLATFORM: ${platform}`);
  const now = new Date();
  const validUri = (u, fallback) => (typeof u === 'string' && /^https?:\/\//i.test(u) ? u : fallback);
  const fallbackPage = ONE_TAP_URLS[platform];

  const item = {
    schema_version: '2026.12.1',
    queue_id: sanitizeQueueId({ episodeDate, episodeId, platform, format }),
    episode_id: episodeId,
    platform,
    format,
    fallback_mode: FALLBACK_MODES[platform],
    trigger_reason: triggerReason,
    status: 'PENDING_HUMAN',
    created_at_utc: now.toISOString(),
    expires_at_utc: new Date(now.getTime() + HUMAN_QUEUE_TTL_MS).toISOString(),
    one_tap_upload_url: fallbackPage,
    bundle_assets: {
      release_tag: String(releaseAsset?.release_tag || `media-${episodeId}`),
      video_download_url: validUri(releaseAsset?.video_download_url, fallbackPage),
      video_local_path: String(releaseAsset?.video_local_path || `tmp/${episodeId}/${format}.mp4`),
      video_sha256: String(releaseAsset?.video_sha256 || '0'.repeat(64)),
      thumbnail_download_url: validUri(releaseAsset?.thumbnail_download_url, validUri(releaseAsset?.video_download_url, fallbackPage)),
      thumbnail_local_path: String(releaseAsset?.thumbnail_local_path || `tmp/${episodeId}/thumb-${platform}.jpg`),
      thumbnail_sha256: String(releaseAsset?.thumbnail_sha256 || releaseAsset?.video_sha256 || '0'.repeat(64))
    },
    copy_paste_metadata: {
      title: String(metadata.title || `${episodeId} ${format}`).slice(0, 120),
      description: String(metadata.description || attributionText || 'CC BY-SA raw gameplay').slice(0, 4800),
      tags: Array.isArray(metadata.tags) ? metadata.tags.map(String) : ['gaming', 'gameplay'],
      hashtags: Array.isArray(metadata.hashtags) ? metadata.hashtags.map(String) : ['#gaming', '#rawgameplay'],
      category: String(metadata.category || 'Gaming'),
      licensing: String(metadata.licensing || 'non_exclusive'),
      claim_slug: metadata.claim_slug ? String(metadata.claim_slug) : null,
      attribution_text: String(attributionText || metadata.attribution_text || 'CC BY-SA verified gameplay').slice(0, 1500)
    },
    post_window_utc: POST_WINDOWS[platform] || '15:00-23:00',
    human_completion_receipt: null
  };

  const validate = getHumanItemValidator(schemaPath);
  if (!validate(item)) {
    throw new Error(`ERR_HUMAN_QUEUE_SCHEMA_INVALID_${platform}: ${JSON.stringify(validate.errors)}`);
  }

  let list = [];
  try {
    const existing = JSON.parse(await fsp.readFile(queuePath, 'utf8'));
    if (Array.isArray(existing)) list = existing;
  } catch { list = []; }
  const updated = list.filter((x) => x.queue_id !== item.queue_id);
  updated.push(item);
  await fsp.mkdir(path.dirname(queuePath), { recursive: true });
  const tmp = `${queuePath}.tmp.${process.pid}`;
  await fsp.writeFile(tmp, JSON.stringify(updated, null, 2) + '\n', 'utf8');
  await fsp.rename(tmp, queuePath);
  return item;
}
