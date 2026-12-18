import fsp from 'node:fs/promises';
import { getChannelEntry } from '../../config/channel-registry.mjs';
import { sha256File } from '../chunked-uploader.mjs';

const HUMAN_QUEUE_TTL_MS = 48 * 3600000;

export async function stageRumbleStudioDropBundle({ filePath, metadata, releaseAsset, queuePath = 'os/state/human-publish-queue.json' }) {
  const ch = getChannelEntry('rumble');
  const { sha256, size } = await sha256File(filePath);
  if (size > ch.max_asset_bytes) throw new Error(`ERR_RUMBLE_ASSET_EXCEEDS_MAX: ${size}`);
  let list = [];
  try { list = JSON.parse(await fsp.readFile(queuePath, 'utf8')); } catch { list = []; }
  const item = {
    schema_version: '2026.12.1',
    queue_id: `hpq_${metadata.episode_date}_${metadata.episode_id}_rumble_${metadata.format}`,
    episode_id: metadata.episode_id,
    platform: 'rumble',
    format: metadata.format,
    fallback_mode: 'RUMBLE_STUDIO_DROP_BUNDLE',
    trigger_reason: 'api_upload_lock',
    status: 'PENDING_HUMAN',
    created_at_utc: new Date().toISOString(),
    expires_at_utc: new Date(Date.now() + HUMAN_QUEUE_TTL_MS).toISOString(),
    one_tap_upload_url: ch.upload_target.studio_upload_url,
    bundle_assets: releaseAsset,
    copy_paste_metadata: metadata,
    post_window_utc: '18:00-23:00',
    human_completion_receipt: null
  };
  const filtered = list.filter((x) => x.queue_id !== item.queue_id);
  filtered.push(item);
  await fsp.mkdir('os/state', { recursive: true });
  await fsp.writeFile(queuePath, JSON.stringify(filtered, null, 2) + '\n', 'utf8');
  return { mode: 'RUMBLE_STUDIO_DROP_BUNDLE', staged: item, sha256, size };
}

export async function verifyRumbleChannelReadback({ expectedTitle, channelUrl, fetchImpl = fetch }) {
  const ch = getChannelEntry('rumble');
  const targetUrl = channelUrl || ch.readback_endpoint;
  const origin = new URL(ch.channel_url).origin;
  const res = await fetchImpl(targetUrl, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; codered-readback/2.0)' } });
  if (!res.ok) throw new Error(`ERR_RUMBLE_READBACK_${res.status}`);
  const html = await res.text();
  if (!html.toLowerCase().includes(expectedTitle.trim().toLowerCase())) throw new Error(`ERR_RUMBLE_TITLE_NOT_LIVE_YET: ${expectedTitle}`);
  const hrefMatch = /href="(\/v[a-z0-9]+-[^"]+\.html)"/i.exec(html);
  return { verified: true, url: hrefMatch ? `${origin}${hrefMatch[1]}` : targetUrl };
}
