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
import { stageHumanPublishItem } from '../lib/upload/human-queue.mjs';
import { tryBrowserUpload } from '../lib/upload/browser-bridge.mjs';
import { sha256File } from '../lib/upload/chunked-uploader.mjs';

async function resolveYouTubeToken() {
  if (process.env.YT_ACCESS_TOKEN) return process.env.YT_ACCESS_TOKEN;
  const clientId = process.env.YT_CLIENT_ID || process.env.YOUTUBE_CLIENT_ID;
  const clientSecret = process.env.YT_CLIENT_SECRET || process.env.YOUTUBE_CLIENT_SECRET;
  let refreshToken = process.env.YT_REFRESH_TOKEN || process.env.YOUTUBE_REFRESH_TOKEN;
  if (!refreshToken && fs.existsSync('secrets/youtube-refresh.txt')) refreshToken = fs.readFileSync('secrets/youtube-refresh.txt', 'utf8').trim();
  if (!clientId || !clientSecret || !refreshToken) throw new Error('ERR_MISSING_YT_OAUTH_CREDENTIALS');
  const tok = await refreshYouTubeToken({ clientId, clientSecret, refreshToken });
  return tok.access_token;
}

function loadKnownLedgerIds(ledgerPath = 'published_ledger.jsonl') {
  try {
    return fs.readFileSync(ledgerPath, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l).external_video_id).filter(Boolean);
  } catch { return []; }
}

export async function publishEpisodeAllPlatforms({ episodeId, execute = false, runDir = `os/state/runs/${episodeId}`, mediaDir = `tmp/${episodeId}` }) {
  if (execute && String(process.env.ALLOW_LIVE_PUBLISH || '').toLowerCase() !== 'true') {
    throw new Error('ERR_PUBLISHING_ON_HOLD_OWNER_APPROVAL_REQUIRED');
  }
  const reg = loadChannelRegistry();
  const briefing = JSON.parse(await fsp.readFile(`${runDir}/virality-briefing.json`, 'utf8'));
  const plan = JSON.parse(await fsp.readFile(`${runDir}/render-plan.json`, 'utf8'));
  const release = JSON.parse(await fsp.readFile(`${runDir}/06-release-assets.json`, 'utf8'));
  const req = JSON.parse(await fsp.readFile(`${runDir}/prompt-pack-request.json`, 'utf8').catch(() => '{"clip_pool":[]}'));
  const knownIds = loadKnownLedgerIds();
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
    const base = platformKey.replace(/_(shorts|long)$/, '');
    const platformPlan = plan.platform_plans?.[base];
    if (!platformPlan) throw new Error(`ERR_MISSING_PLATFORM_TOPIC_PLAN: ${base}`);
    const pb = briefing.platform_briefings?.[platformKey];
    const meta = { ...(platformPlan?.[`${format}_plan`]?.metadata || {}), episode_id: episodeId, episode_date: epDate, format };
    assertIdentityAndNoOwnerName({ text: `${meta.title || ''} ${meta.description || ''}` });
    const attributionText = (req.platform_allocations?.[base]?.[`${format}_clips`] || []).slice(0, 12).map((c) => c.attribution_text).filter(Boolean).join(' | ').slice(0, 1400) || 'CC BY-SA 4.0 raw gameplay';

    const filePath = path.join(mediaDir, `${base}_${format}.mp4`);
    const thumbPath = path.join(mediaDir, `thumb-${base}-${format}.jpg`);
    const ckPath = `os/state/upload-checkpoints/${episodeId}_${platformKey}_${format}.json`;
    const relVideo = release.platforms?.[base]?.[format];
    const relThumb = release.platforms?.[base]?.[`thumb_${format}`];
    const videoDigest = relVideo?.sha256 || (fs.existsSync(filePath) ? (await sha256File(filePath)).sha256 : '0'.repeat(64));
    const thumbDigest = relThumb?.sha256 || (fs.existsSync(thumbPath) ? (await sha256File(thumbPath)).sha256 : videoDigest);
    const relAsset = {
      release_tag: release.release_tag || `media-${episodeId}`,
      video_download_url: relVideo?.browser_download_url || '',
      video_local_path: filePath,
      video_sha256: videoDigest,
      thumbnail_download_url: relThumb?.browser_download_url || '',
      thumbnail_local_path: thumbPath,
      thumbnail_sha256: thumbDigest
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
        const expectedCh = process.env.YT_CHANNEL_ID || process.env.YOUTUBE_CHANNEL_ID || undefined;
        const up = await uploadYouTubeResumable({ filePath, metadata: meta, accessToken: ytToken, channelConfig: { expected_channel_id: expectedCh }, checkpointPath: ckPath });
        const rb = await verifyYouTubeReadbackAndPublish({ videoId: up.video_id, thumbnailPath: fs.existsSync(thumbPath) ? thumbPath : null, metadata: meta, accessToken: ytToken, makePublic: true });
        slots.push({ platform: platformKey, format, status: 'verified_live', publish_mode: 'api_published', external_video_id: rb.video_id, external_url: format === 'short' ? ch.shorts_url_template.replace('{video_id}', rb.video_id) : rb.url, video_sha256: up.sha256, thumbnail_sha256: thumbDigest, bytes: up.size, duration_ms: Date.now() - t0, title: meta.title });
      } else if (platformKey === 'tiktok') {
        const ttToken = process.env.TIKTOK_ACCESS_TOKEN;
        const dur = format === 'short' ? 40 : 576;
        if (ttToken) {
          try {
            const up = await uploadTikTokChunked({ filePath, durationSec: dur, metadata: meta, accessToken: ttToken, checkpointPath: ckPath });
            const rb = await verifyTikTokReadback({ publishId: up.publish_id, expectedSize: up.size, accessToken: ttToken });
            slots.push({ platform: 'tiktok', format, status: 'verified_live', publish_mode: 'api_published', external_video_id: rb.video_id, external_url: rb.url || getChannelEntry('tiktok').channel_url, video_sha256: up.sha256, thumbnail_sha256: thumbDigest, bytes: up.size, duration_ms: Date.now() - t0, title: meta.title });
            continue;
          } catch (apiErr) {
            if (!/ERR_TT_DURATION_EXCEEDS_ACCOUNT_MAX/.test(String(apiErr.message))) throw apiErr;
          }
        }
        const br = await tryBrowserUpload({ platform: 'tiktok', filePath, thumbnailPath: thumbPath, metadata: meta, knownIds, kind: format, claimName: meta.claim_slug || `ep-${episodeId.replace(/^ep_?/i, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${format}`.slice(0, 60) });
        if (br.ok && br.result?.id) {
          slots.push({ platform: 'tiktok', format, status: 'verified_live', publish_mode: 'browser_studio', external_video_id: br.result.id, external_url: br.result.url, video_sha256: videoDigest, thumbnail_sha256: thumbDigest, bytes: (await fsp.stat(filePath)).size, duration_ms: Date.now() - t0, title: meta.title, evidence: br.result.evidence });
        } else {
          const staged = await stageHumanPublishItem({ episodeId, episodeDate: epDate, platform: 'tiktok', format, triggerReason: br.triggerReason || 'api_upload_lock', releaseAsset: relAsset, metadata: meta, attributionText });
          slots.push({ platform: 'tiktok', format, status: 'staged_human', publish_mode: 'tiktok_staged_human_upload', queue_id: staged.queue_id, one_tap_upload_url: staged.one_tap_upload_url, video_sha256: videoDigest, thumbnail_sha256: thumbDigest, bytes: (await fsp.stat(filePath)).size, duration_ms: Date.now() - t0, title: meta.title, fallback_reason: br.error });
        }
      } else if (platformKey === 'dailymotion') {
        const dmToken = process.env.DM_ACCESS_TOKEN;
        if (!dmToken) throw new Error('ERR_MISSING_DM_ACCESS_TOKEN');
        const up = await uploadDailymotionChunked({ filePath, metadata: meta, accessToken: dmToken, checkpointPath: ckPath });
        const rb = await verifyDailymotionReadback({ videoId: up.video_id, accessToken: dmToken });
        slots.push({ platform: 'dailymotion', format, status: 'verified_live', publish_mode: 'api_published', external_video_id: rb.video_id, external_url: rb.url, video_sha256: up.sha256, thumbnail_sha256: thumbDigest, bytes: up.size, duration_ms: Date.now() - t0, title: meta.title });
      } else if (platformKey === 'odysee') {
        const tusEp = process.env.ODYSEE_TUS_ENDPOINT;
        const authTok = process.env.ODYSEE_AUTH_TOKEN;
        if (authTok && tusEp) {
          const od = await uploadOdyseeResumableOrStage({ filePath, metadata: { ...meta, claim_slug: meta.claim_slug || `${episodeId}-${format}` }, authToken: authTok, tusEndpoint: tusEp, releaseAsset: relAsset, checkpointPath: ckPath });
          if (od.mode === 'ODYSEE_TUS_PUBLISHED') {
            const rb = await verifyOdyseeReadback({ claimSlug: meta.claim_slug });
            slots.push({ platform: 'odysee', format, status: 'verified_live', publish_mode: 'api_published', external_video_id: rb.claim_id, external_url: rb.url, video_sha256: od.sha256, thumbnail_sha256: thumbDigest, bytes: od.size, duration_ms: Date.now() - t0, title: meta.title });
            continue;
          }
        }
        const br = await tryBrowserUpload({ platform: 'odysee', filePath, thumbnailPath: thumbPath, metadata: meta, knownIds, kind: format, claimName: meta.claim_slug || `ep-${episodeId.replace(/^ep_?/i, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${format}`.slice(0, 60) });
        if (br.ok && br.result?.id) {
          slots.push({ platform: 'odysee', format, status: 'verified_live', publish_mode: 'browser_studio', external_video_id: br.result.id, external_url: br.result.url, video_sha256: videoDigest, thumbnail_sha256: thumbDigest, bytes: (await fsp.stat(filePath)).size, duration_ms: Date.now() - t0, title: meta.title });
        } else {
          const staged = await stageHumanPublishItem({ episodeId, episodeDate: epDate, platform: 'odysee', format, triggerReason: br.triggerReason || 'api_upload_lock', releaseAsset: relAsset, metadata: meta, attributionText });
          slots.push({ platform: 'odysee', format, status: 'staged_human', publish_mode: 'odysee_staged_human_upload', queue_id: staged.queue_id, one_tap_upload_url: staged.one_tap_upload_url, video_sha256: videoDigest, thumbnail_sha256: thumbDigest, bytes: (await fsp.stat(filePath)).size, duration_ms: Date.now() - t0, title: meta.title, fallback_reason: br.error });
        }
      } else if (platformKey === 'rumble') {
        const br = await tryBrowserUpload({ platform: 'rumble', filePath, thumbnailPath: thumbPath, metadata: meta, knownIds, kind: format, claimName: meta.claim_slug || `ep-${episodeId.replace(/^ep_?/i, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${format}`.slice(0, 60) });
        if (br.ok && br.result?.id) {
          slots.push({ platform: 'rumble', format, status: 'verified_live', publish_mode: 'browser_studio', external_video_id: br.result.id, external_url: br.result.url, video_sha256: videoDigest, thumbnail_sha256: thumbDigest, bytes: (await fsp.stat(filePath)).size, duration_ms: Date.now() - t0, title: meta.title });
        } else {
          const staged = await stageHumanPublishItem({ episodeId, episodeDate: epDate, platform: 'rumble', format, triggerReason: br.triggerReason || 'api_upload_lock', releaseAsset: relAsset, metadata: meta, attributionText });
          slots.push({ platform: 'rumble', format, status: 'staged_human', publish_mode: 'rumble_studio_drop_bundle', queue_id: staged.queue_id, one_tap_upload_url: staged.one_tap_upload_url, video_sha256: videoDigest, thumbnail_sha256: thumbDigest, bytes: (await fsp.stat(filePath)).size, duration_ms: Date.now() - t0, title: meta.title, fallback_reason: br.error });
        }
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
