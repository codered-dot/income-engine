import { loadCheckpoint, saveCheckpoint, runChunkLoop, RETRYABLE_HTTP, sha256File } from '../chunked-uploader.mjs';

const TIKTOK_SINGLE_MAX_BYTES = 64 * 1000 * 1000;
const TIKTOK_CHUNK_BYTES = 16 * 1000 * 1000;

export function computeTikTokChunks(videoSize) {
  if (videoSize <= 0) throw new Error('ERR_EMPTY_VIDEO_FILE');
  if (videoSize <= TIKTOK_SINGLE_MAX_BYTES) {
    return { chunk_size: videoSize, total_chunk_count: 1, bounds: [{ start: 0, end: videoSize - 1, length: videoSize }] };
  }
  const totalChunkCount = Math.floor(videoSize / TIKTOK_CHUNK_BYTES);
  const bounds = [];
  for (let i = 0; i < totalChunkCount; i += 1) {
    const start = i * TIKTOK_CHUNK_BYTES;
    const end = i === totalChunkCount - 1 ? videoSize - 1 : ((i + 1) * TIKTOK_CHUNK_BYTES) - 1;
    bounds.push({ start, end, length: (end - start) + 1 });
  }
  return { chunk_size: TIKTOK_CHUNK_BYTES, total_chunk_count: totalChunkCount, bounds };
}

export async function queryTikTokCreatorInfo({ accessToken, durationSec, apiBase = 'https://open.tiktokapis.com', fetchImpl = fetch }) {
  const res = await fetchImpl(`${apiBase}/v2/post/publish/creator_info/query/`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json; charset=UTF-8' },
    body: '{}'
  });
  if (!res.ok) throw new Error(`ERR_TT_CREATOR_INFO_${res.status}: ${await res.text()}`);
  const json = await res.json();
  if (json.error && json.error.code && json.error.code !== 'ok') {
    throw new Error(`ERR_TT_CREATOR_GATE: ${json.error.code} ${json.error.message || ''}`);
  }
  const d = json.data || {};
  if (typeof d.max_video_post_duration_sec === 'number' && durationSec > d.max_video_post_duration_sec) {
    throw new Error(`ERR_TT_DURATION_EXCEEDS_ACCOUNT_MAX: ${durationSec}s > ${d.max_video_post_duration_sec}s`);
  }
  return d;
}

export async function uploadTikTokChunked({ filePath, durationSec, metadata, accessToken, checkpointPath, apiBase = 'https://open.tiktokapis.com', fetchImpl = fetch }) {
  const creator = await queryTikTokCreatorInfo({ accessToken, durationSec, apiBase, fetchImpl });
  const privacy = (creator.privacy_level_options || []).includes('PUBLIC_TO_EVERYONE') ? 'PUBLIC_TO_EVERYONE' : (creator.privacy_level_options || ['SELF_ONLY'])[0];
  const { sha256, size } = await sha256File(filePath);
  const plan = computeTikTokChunks(size);
  let ck = checkpointPath ? await loadCheckpoint(checkpointPath) : null;
  let publishId = ck && ck.sha256 === sha256 ? ck.publish_id : null;
  let uploadUrl = ck && ck.sha256 === sha256 ? ck.upload_url : null;

  if (!publishId || !uploadUrl) {
    const initRes = await fetchImpl(`${apiBase}/v2/post/publish/video/init/`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({
        post_info: {
          title: metadata.description || metadata.title,
          privacy_level: privacy,
          disable_duet: false,
          disable_comment: false,
          disable_stitch: false,
          video_cover_timestamp_ms: metadata.cover_timestamp_ms || 1200,
          brand_content_toggle: false,
          brand_organic_toggle: false,
          is_aigc: false
        },
        source_info: {
          source: 'FILE_UPLOAD',
          video_size: size,
          chunk_size: plan.chunk_size,
          total_chunk_count: plan.total_chunk_count
        }
      })
    });
    if (!initRes.ok) throw new Error(`ERR_TT_INIT_${initRes.status}: ${await initRes.text()}`);
    const initJson = await initRes.json();
    if (initJson.error && initJson.error.code && initJson.error.code !== 'ok') throw new Error(`ERR_TT_INIT_ERR: ${initJson.error.code}`);
    publishId = initJson.data.publish_id;
    uploadUrl = initJson.data.upload_url;
    if (checkpointPath) await saveCheckpoint(checkpointPath, { platform: 'tiktok', sha256, total_bytes: size, publish_id: publishId, upload_url: uploadUrl, confirmed_offset: 0, status: 'SESSION_OPEN' });
  }

  let offset = ck && ck.sha256 === sha256 && typeof ck.confirmed_offset === 'number' ? ck.confirmed_offset : 0;
  for (let idx = 0; idx < plan.bounds.length; idx += 1) {
    const b = plan.bounds[idx];
    if (b.end < offset) continue;
    const { readFileSlice, withBackoff } = await import('../chunked-uploader.mjs');
    const slice = await readFileSlice(filePath, b.start, b.length);
    await withBackoff(async () => {
      const res = await fetchImpl(uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': 'video/mp4',
          'Content-Length': String(slice.length),
          'Content-Range': `bytes ${b.start}-${b.end}/${size}`
        },
        body: slice
      });
      if (res.status === 201 || res.status === 206 || res.status === 200) return true;
      if (RETRYABLE_HTTP.has(res.status)) throw new Error(`ERR_TT_CHUNK_${res.status}`);
      const err = new Error(`ERR_TT_CHUNK_FATAL_${res.status}: ${await res.text()}`);
      err.fatal = true;
      throw err;
    });
    offset = b.end + 1;
    if (checkpointPath) await saveCheckpoint(checkpointPath, { platform: 'tiktok', sha256, total_bytes: size, publish_id: publishId, upload_url: uploadUrl, confirmed_offset: offset, status: offset >= size ? 'UPLOADED' : 'IN_PROGRESS' });
  }
  return { publish_id: publishId, sha256, size, privacy };
}

export async function verifyTikTokReadback({ publishId, expectedSize, accessToken, handle = 'coderedengine', apiBase = 'https://open.tiktokapis.com', fetchImpl = fetch }) {
  for (let i = 0; i < 36; i += 1) {
    const res = await fetchImpl(`${apiBase}/v2/post/publish/status/fetch/`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({ publish_id: publishId })
    });
    if (!res.ok) throw new Error(`ERR_TT_STATUS_${res.status}`);
    const json = await res.json();
    const d = json.data || {};
    if (d.status === 'FAILED') throw new Error(`ERR_TT_MODERATION_OR_UPLOAD_FAILED: ${d.fail_reason || 'unknown'}`);
    if (d.status === 'PUBLISH_COMPLETE' || d.status === 'SEND_TO_USER_INBOX') {
      if (typeof d.uploaded_bytes === 'number' && expectedSize && d.uploaded_bytes !== expectedSize) {
        throw new Error(`ERR_TT_BYTE_READBACK_MISMATCH: ${d.uploaded_bytes} !== ${expectedSize}`);
      }
      const postId = Array.isArray(d.publicaly_available_post_id) && d.publicaly_available_post_id[0] ? String(d.publicaly_available_post_id[0]) : publishId;
      const url = Array.isArray(d.publicaly_available_post_id) && d.publicaly_available_post_id[0] ? `https://www.tiktok.com/@${handle}/video/${postId}` : null;
      return { video_id: postId, url, status: d.status, readback: d };
    }
    await new Promise((r) => setTimeout(r, 10000));
  }
  throw new Error(`ERR_TT_READBACK_TIMEOUT_${publishId}`);
}
