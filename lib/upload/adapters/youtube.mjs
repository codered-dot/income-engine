import fsp from 'node:fs/promises';
import { getChannelEntry } from '../../config/channel-registry.mjs';
import { loadCheckpoint, saveCheckpoint, runChunkLoop, RETRYABLE_HTTP, sha256File } from '../chunked-uploader.mjs';

const YT_CHUNK_BYTES = 16 * 1024 * 1024;
const MAX_THUMB_BYTES = 2000000;

export function parseRangeHeader(rangeHeader) {
  if (!rangeHeader) return 0;
  const m = /bytes=0-([0-9]+)/i.exec(rangeHeader);
  return m ? Number(m[1]) + 1 : 0;
}

export async function refreshYouTubeToken({ clientId, clientSecret, refreshToken, tokenUrl }) {
  const ch = getChannelEntry('youtube');
  const targetUrl = tokenUrl || ch.upload_target.oauth_token_url;
  const body = new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: 'refresh_token' });
  const res = await fetch(targetUrl, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  if (!res.ok) throw new Error(`ERR_YT_OAUTH_REFRESH_${res.status}: ${await res.text()}`);
  return res.json();
}

export async function probeYouTubeResumableOffset({ sessionUri, totalSize, fetchImpl = fetch }) {
  const res = await fetchImpl(sessionUri, { method: 'PUT', headers: { 'Content-Length': '0', 'Content-Range': `bytes */${totalSize}` } });
  if (res.status === 200 || res.status === 201) return { done: true, offset: totalSize, body: await res.json() };
  if (res.status === 308) return { done: false, offset: parseRangeHeader(res.headers.get('range')) };
  if (res.status === 404 || res.status === 410) return { expired: true, offset: 0 };
  throw new Error(`ERR_YT_PROBE_${res.status}`);
}

export async function uploadYouTubeResumable({ filePath, metadata, accessToken, channelConfig, checkpointPath, fetchImpl = fetch, uploadInitUrl }) {
  const ch = getChannelEntry('youtube');
  const initUrl = uploadInitUrl || ch.upload_target.resumable_init_url;
  const { sha256, size } = await sha256File(filePath);
  if (size <= 0 || size > ch.max_asset_bytes) throw new Error(`ERR_YT_FILE_SIZE_OUT_OF_BOUNDS: ${size}`);
  let ck = checkpointPath ? await loadCheckpoint(checkpointPath) : null;
  let sessionUri = ck && ck.sha256 === sha256 && ck.session_uri ? ck.session_uri : null;
  let startOffset = 0;

  if (sessionUri) {
    const probed = await probeYouTubeResumableOffset({ sessionUri, totalSize: size, fetchImpl });
    if (probed.done) return { video_id: probed.body.id, sha256, size, resource: probed.body };
    if (probed.expired) sessionUri = null;
    else startOffset = probed.offset;
  }
  if (!sessionUri) {
    const initRes = await fetchImpl(initUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Length': String(size), 'X-Upload-Content-Type': 'video/mp4' },
      body: JSON.stringify({
        snippet: { title: metadata.title, description: metadata.description, tags: metadata.tags || [], categoryId: metadata.categoryId || '20', defaultLanguage: 'en' },
        status: { privacyStatus: 'private', selfDeclaredMadeForKids: false, embeddable: true, license: metadata.license || 'youtube', containsSyntheticMedia: false }
      })
    });
    if (!initRes.ok) throw new Error(`ERR_YT_SESSION_INIT_${initRes.status}: ${await initRes.text()}`);
    sessionUri = initRes.headers.get('location');
    if (!sessionUri) throw new Error('ERR_YT_MISSING_LOCATION_HEADER');
    if (checkpointPath) await saveCheckpoint(checkpointPath, { platform: 'youtube', handle: ch.handle, sha256, total_bytes: size, session_uri: sessionUri, confirmed_offset: 0, status: 'SESSION_OPEN' });
  }
  const result = await runChunkLoop({
    filePath, totalSize: size, chunkSize: YT_CHUNK_BYTES, startOffset, checkpointPath,
    checkpointSeed: { platform: 'youtube', handle: ch.handle, sha256, session_uri: sessionUri },
    probeOffset: async () => {
      const p = await probeYouTubeResumableOffset({ sessionUri, totalSize: size, fetchImpl });
      if (p.expired) { const err = new Error('ERR_YT_SESSION_EXPIRED'); err.fatal = true; throw err; }
      return p.offset;
    },
    sendChunk: async ({ offset, end, totalSize, slice }) => {
      const res = await fetchImpl(sessionUri, {
        method: 'PUT',
        headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(slice.length), 'Content-Range': `bytes ${offset}-${end}/${totalSize}` },
        body: slice
      });
      if (res.status === 200 || res.status === 201) return { completed: true, nextOffset: totalSize, body: await res.json() };
      if (res.status === 308) return { completed: false, nextOffset: parseRangeHeader(res.headers.get('range')) || (end + 1) };
      if (RETRYABLE_HTTP.has(res.status)) return { retry: true, error: `ERR_YT_HTTP_${res.status}` };
      const err = new Error(`ERR_YT_CHUNK_FATAL_${res.status}: ${await res.text()}`);
      err.fatal = true;
      throw err;
    }
  });
  const resource = result.response;
  if (!resource || !resource.id) throw new Error('ERR_YT_NO_VIDEO_ID_RETURNED');
  if (channelConfig?.expected_channel_id && resource.snippet?.channelId && resource.snippet.channelId !== channelConfig.expected_channel_id) {
    throw new Error(`ERR_YT_CHANNEL_MISMATCH: ${resource.snippet.channelId}`);
  }
  return { video_id: resource.id, sha256, size, resource };
}

export async function verifyYouTubeReadbackAndPublish({ videoId, thumbnailPath, metadata, accessToken, makePublic = true, apiBase, fetchImpl = fetch }) {
  const ch = getChannelEntry('youtube');
  const thumbSetUrl = apiBase ? `${apiBase}/upload/youtube/v3/thumbnails/set` : ch.upload_target.thumbnail_set_url;
  const readBase = apiBase ? `${apiBase}/youtube/v3/videos?part=status,processingDetails,snippet,fileDetails` : ch.readback_endpoint;
  const updateUrl = apiBase ? `${apiBase}/youtube/v3/videos?part=snippet,status` : ch.upload_target.metadata_update_url;

  if (thumbnailPath) {
    const tBytes = await fsp.readFile(thumbnailPath);
    if (tBytes.length < 10240 || tBytes.length >= MAX_THUMB_BYTES) throw new Error(`ERR_YT_THUMB_SIZE_OUT_OF_RANGE: ${tBytes.length}`);
    const tRes = await fetchImpl(`${thumbSetUrl}?videoId=${encodeURIComponent(videoId)}`, {
      method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'image/jpeg', 'Content-Length': String(tBytes.length) }, body: tBytes
    });
    if (!tRes.ok) throw new Error(`ERR_YT_THUMB_SET_${tRes.status}: ${await tRes.text()}`);
  }
  let item = null;
  for (let i = 0; i < 36; i += 1) {
    const r = await fetchImpl(`${readBase}&id=${encodeURIComponent(videoId)}`, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!r.ok) throw new Error(`ERR_YT_READBACK_${r.status}`);
    const data = await r.json();
    item = data.items && data.items[0];
    if (!item) throw new Error(`ERR_YT_READBACK_MISSING_${videoId}`);
    if (item.status?.uploadStatus === 'rejected' || item.status?.uploadStatus === 'failed') {
      throw new Error(`ERR_YT_REJECTED: ${item.status.rejectionReason || item.status.failureReason}`);
    }
    if (item.processingDetails?.processingStatus === 'succeeded' || item.status?.uploadStatus === 'processed') break;
    await new Promise((res) => setTimeout(res, 10000));
  }
  if (!item || (item.status?.uploadStatus !== 'processed' && item.processingDetails?.processingStatus !== 'succeeded')) {
    throw new Error(`ERR_YT_PROCESSING_TIMEOUT_${videoId}`);
  }
  if (makePublic) {
    const uRes = await fetchImpl(updateUrl, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: videoId,
        snippet: { title: metadata.title, description: metadata.description, tags: metadata.tags || [], categoryId: metadata.categoryId || item.snippet?.categoryId || '20' },
        status: { privacyStatus: 'public', selfDeclaredMadeForKids: false, embeddable: true }
      })
    });
    if (!uRes.ok) throw new Error(`ERR_YT_PUBLISH_PUBLIC_${uRes.status}: ${await uRes.text()}`);
    item = await uRes.json();
  }
  return { video_id: videoId, url: ch.video_url_template.replace('{video_id}', videoId), readback: item };
}
