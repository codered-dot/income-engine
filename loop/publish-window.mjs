import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadChannelRegistry, getChannelEntry } from '../lib/config/channel-registry.mjs';
import { assertIdentityAndNoOwnerName, assertLegalPlatform } from '../os/core/guards.mjs';
import { uploadYouTubeResumable, verifyYouTubeReadbackAndPublish, refreshYouTubeToken } from '../lib/upload/adapters/youtube.mjs';
import { uploadTikTokChunked, verifyTikTokReadback } from '../lib/upload/adapters/tiktok.mjs';
import { uploadDailymotionChunked, verifyDailymotionReadback } from '../lib/upload/adapters/dailymotion.mjs';
import { uploadOdyseeResumableOrStage, verifyOdyseeReadback } from '../lib/upload/adapters/odysee.mjs';
import { stageRumbleStudioDropBundle } from '../lib/upload/adapters/rumble.mjs';

async function resolveYouTubeToken() {
  if (process.env.YT_ACCESS_TOKEN) return process.env.YT_ACCESS_TOKEN;
  const clientId = process.env.YT_CLIENT_ID;
  const clientSecret = process.env.YT_CLIENT_SECRET;
  let refreshToken = process.env.YT_REFRESH_TOKEN;
  if (!refreshToken && fs.existsSync('secrets/youtube-refresh.txt')) refreshToken = fs.readFileSync('secrets/youtube-refresh.txt', 'utf8').trim();
  if (!clientId || !clientSecret || !refreshToken) throw new Error('ERR_MISSING_YT_OAUTH_CREDENTIALS');
  const tok = await refreshYouTubeToken({ clientId, clientSecret, refreshToken });
  return tok.access_token;
}

export async function publishEpisodeAllPlatforms({ episodeId, execute = false, runDir = `os/state/runs/${episodeId}`, mediaDir = `tmp/${episodeId}` }) {
  const reg = loadChannelRegistry();
  const briefing = JSON.parse(await fsp.readFile(`${runDir}/virality-briefing.json`, 'utf8'));
  const plan = JSON.parse(await fsp.readFile(`${runDir}/render-plan.json`, 'utf8'));
  const release = JSON.parse(await fsp.readFile(`${runDir}/06-release-assets.json`, 'utf8'));
  const slots = [];
  const epDate = new Date().toISOString().slice(0, 10).replace(/-/g, '');

  const jobs = [
    ['youtube_shorts', 'short'],
    ['youtube_long', 'long'],
    ['tiktok', 'short'],
    ['tiktok', 'long'],
    ['rumble', 'short'],
    ['rumble', 'long'],
    ['odysee', 'short'],
    ['odysee', 'long'],
    ['dailymotion', 'short'],
    ['dailymotion', 'long']
  ];

  const ytToken = execute ? await resolveYouTubeToken() : null;

  for (const [platformKey, format] of jobs) {
    assertLegalPlatform(platformKey);
    const pb = briefing.platform_briefings?.[platformKey] || briefing.platform_briefings?.[platformKey.replace('youtube', format === 'short' ? 'youtube_shorts' : 'youtube_long')];
    const metaKey = platformKey === 'tiktok' || platformKey === 'rumble' || platformKey === 'odysee' || platformKey === 'dailymotion' ? platformKey : platformKey;
    const meta = { ...(plan.platform_metadata?.[metaKey] || {}), episode_id: episodeId, episode_date: epDate, format };
    assertIdentityAndNoOwnerName({ text: `${meta.title || ''} ${meta.description || ''}` });

    const filePath = path.join(mediaDir, `${format}.mp4`);
    const thumbPath = path.join(mediaDir, `thumb-${metaKey}.jpg`);
    const ckPath = `os/state/upload-checkpoints/${episodeId}_${platformKey}_${format}.json`;
    const relAsset = {
      release_tag: release.release_tag,
      video_download_url: release[format]?.browser_download_url || '',
      video_local_path: filePath,
      video_sha256: release[format]?.sha256 || '',
      thumbnail_download_url: release.thumbnails?.[metaKey]?.browser_download_url || release.thumbnails?.youtube_shorts?.browser_download_url || '',
      thumbnail_local_path: thumbPath,
      thumbnail_sha256: release.thumbnails?.[metaKey]?.sha256 || release[format]?.sha256 || ''
    };

    if (!execute) {
      slots.push({ platform: platformKey, format, status: 'dry_run_ready', title: meta.title });
      continue;
    }
    if (pb && pb.upload_enabled === false) {
      slots.push({ platform: platformKey, format, status: 'skipped_disabled', title: meta.title, reason: 'upload_enabled=false' });
      continue;
    }

    const t0 = Date.now();
    try {
      if (platformKey === 'youtube_shorts' || platformKey === 'youtube_long') {
        const ch = getChannelEntry('youtube');
        const up = await uploadYouTubeResumable({ filePath, metadata: meta, accessToken: ytToken, channelConfig: { expected_channel_id: process.env.YT_CHANNEL_ID || undefined }, checkpointPath: ckPath });
        const rb = await verifyYouTubeReadbackAndPublish({ videoId: up.video_id, thumbnailPath: fs.existsSync(thumbPath) ? thumbPath : null, metadata: meta, accessToken: ytToken, makePublic: true });
        slots.push({ platform: platformKey, format, status: 'verified_live', publish_mode: 'api_published', external_video_id: rb.video_id, external_url: format === 'short' ? ch.shorts_url_template.replace('{video_id}', rb.video_id) : rb.url, video_sha256: up.sha256, bytes: up.size, duration_ms: Date.now() - t0, title: meta.title });
      } else if (platformKey === 'tiktok') {
        const ttToken = process.env.TIKTOK_ACCESS_TOKEN;
        const dur = format === 'short' ? 40 : 576;
        if (!ttToken) throw new Error('ERR_MISSING_TIKTOK_ACCESS_TOKEN');
        const up = await uploadTikTokChunked({ filePath, durationSec: dur, metadata: meta, accessToken: ttToken, checkpointPath: ckPath });
        const rb = await verifyTikTokReadback({ publishId: up.publish_id, expectedSize: up.size, accessToken: ttToken });
        slots.push({ platform: 'tiktok', format, status: 'verified_live', publish_mode: 'api_published', external_video_id: rb.video_id, external_url: rb.url || getChannelEntry('tiktok').channel_url, video_sha256: up.sha256, bytes: up.size, duration_ms: Date.now() - t0, title: meta.title });
      } else if (platformKey === 'dailymotion') {
        const dmToken = process.env.DM_ACCESS_TOKEN;
        if (!dmToken) throw new Error('ERR_MISSING_DM_ACCESS_TOKEN');
        const up = await uploadDailymotionChunked({ filePath, metadata: meta, accessToken: dmToken, checkpointPath: ckPath });
        const rb = await verifyDailymotionReadback({ videoId: up.video_id, accessToken: dmToken });
        slots.push({ platform: 'dailymotion', format, status: 'verified_live', publish_mode: 'api_published', external_video_id: rb.video_id, external_url: rb.url, video_sha256: up.sha256, bytes: up.size, duration_ms: Date.now() - t0, title: meta.title });
      } else if (platformKey === 'odysee') {
        const od = await uploadOdyseeResumableOrStage({ filePath, metadata: { ...meta, claim_slug: meta.claim_slug || `${episodeId}-${format}` }, authToken: process.env.ODYSEE_AUTH_TOKEN, tusEndpoint: process.env.ODYSEE_TUS_ENDPOINT, releaseAsset: relAsset, checkpointPath: ckPath });
        if (od.mode === 'ODYSEE_STAGED_HUMAN_UPLOAD') {
          slots.push({ platform: 'odysee', format, status: 'staged_human', publish_mode: 'odysee_staged_human_upload', queue_id: od.staged.queue_id, one_tap_upload_url: od.staged.one_tap_upload_url, video_sha256: od.sha256, bytes: od.size, duration_ms: Date.now() - t0, title: meta.title });
        } else {
          const rb = await verifyOdyseeReadback({ claimSlug: meta.claim_slug });
          slots.push({ platform: 'odysee', format, status: 'verified_live', publish_mode: 'api_published', external_video_id: rb.claim_id, external_url: rb.url, video_sha256: od.sha256, bytes: od.size, duration_ms: Date.now() - t0, title: meta.title });
        }
      } else if (platformKey === 'rumble') {
        const rm = await stageRumbleStudioDropBundle({ filePath, metadata: meta, releaseAsset: relAsset });
        slots.push({ platform: 'rumble', format, status: 'staged_human', publish_mode: 'rumble_studio_drop_bundle', queue_id: rm.staged.queue_id, one_tap_upload_url: rm.staged.one_tap_upload_url, video_sha256: rm.sha256, bytes: rm.size, duration_ms: Date.now() - t0, title: meta.title });
      }
    } catch (err) {
      slots.push({ platform: platformKey, format, status: 'failed', error: String(err.message || err), duration_ms: Date.now() - t0, title: meta.title });
    }
  }
  const out = { episode_id: episodeId, generated_at_utc: new Date().toISOString(), channel_brand: reg.brand_identity, slots };
  await fsp.mkdir(runDir, { recursive: true });
  await fsp.writeFile(`${runDir}/07-publish-receipts.json`, JSON.stringify(out, null, 2) + '\n', 'utf8');
  return out;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const args = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k, v.length ? v.join('=') : true]; }));
  const ep = String(args.episode || args['episode-id'] || '');
  if (!ep) { console.error('Usage: node loop/publish-window.mjs --episode=<EP_ID> [--execute]'); process.exit(1); }
  const res = await publishEpisodeAllPlatforms({ episodeId: ep, execute: Boolean(args.execute) });
  console.log(JSON.stringify(res, null, 2));
}
