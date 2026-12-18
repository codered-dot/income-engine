import fsp from 'node:fs/promises';
import path from 'node:path';
import { getChannelEntry } from '../../config/channel-registry.mjs';
import { runChunkLoop, loadCheckpoint, saveCheckpoint, RETRYABLE_HTTP, sha256File } from '../chunked-uploader.mjs';

const DM_CHUNK_BYTES = 16 * 1024 * 1024;

export async function assertDailymotionUnpaused({ proofPath = 'state/dailymotion-unpause-proof.json' } = {}) {
  const raw = JSON.parse(await fsp.readFile(proofPath, 'utf8'));
  if (!raw || raw.unpause_approved !== true) throw new Error('ERR_DM_PAUSED_BY_POLICY');
  const ageHours = (Date.now() - Date.parse(raw.verified_at_utc)) / 3600000;
  if (!Number.isFinite(ageHours) || ageHours > 24.0) throw new Error('ERR_DM_UNPAUSE_PROOF_EXPIRED');
  return raw;
}

export async function uploadDailymotionChunked({ filePath, metadata, accessToken, checkpointPath, apiBase, fetchImpl = fetch, skipUnpauseGuard = false }) {
  if (!skipUnpauseGuard) await assertDailymotionUnpaused();
  const ch = getChannelEntry('dailymotion');
  const sessV2 = apiBase ? `${apiBase}/v2/files/upload_sessions` : ch.upload_target.upload_session_v2_url;
  const sessLegacy = apiBase ? `${apiBase}/file/upload` : ch.upload_target.upload_session_legacy_url;
  const createUrl = apiBase ? `${apiBase}/user/${encodeURIComponent(ch.partner_id)}/videos` : ch.upload_target.video_create_url;
  const { sha256, size } = await sha256File(filePath);
  if (size > ch.max_asset_bytes) throw new Error(`ERR_DM_ASSET_EXCEEDS_MAX: ${size}`);

  let ck = checkpointPath ? await loadCheckpoint(checkpointPath) : null;
  let uploadUrl = ck && ck.sha256 === sha256 ? ck.upload_url : null;
  let progressUrl = ck && ck.sha256 === sha256 ? ck.progress_url : null;
  let dmFileUrl = ck && ck.sha256 === sha256 ? ck.dm_file_url : null;

  if (!dmFileUrl) {
    if (!uploadUrl) {
      const sessRes = await fetchImpl(sessV2, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` } });
      const fallbackRes = sessRes.ok ? sessRes : await fetchImpl(sessLegacy, { headers: { Authorization: `Bearer ${accessToken}` } });
      if (!fallbackRes.ok) throw new Error(`ERR_DM_SESSION_${fallbackRes.status}: ${await fallbackRes.text()}`);
      const sJson = await fallbackRes.json();
      uploadUrl = sJson.upload_url;
      progressUrl = sJson.progress_url;
      if (checkpointPath) await saveCheckpoint(checkpointPath, { platform: 'dailymotion', partner_id: ch.partner_id, sha256, total_bytes: size, upload_url: uploadUrl, progress_url: progressUrl, confirmed_offset: 0, status: 'SESSION_OPEN' });
    }
    const startOffset = ck && ck.sha256 === sha256 && typeof ck.confirmed_offset === 'number' ? ck.confirmed_offset : 0;
    const res = await runChunkLoop({
      filePath, totalSize: size, chunkSize: DM_CHUNK_BYTES, startOffset, checkpointPath,
      checkpointSeed: { platform: 'dailymotion', partner_id: ch.partner_id, sha256, upload_url: uploadUrl, progress_url: progressUrl },
      sendChunk: async ({ offset, end, totalSize, slice }) => {
        const r = await fetchImpl(uploadUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${path.basename(filePath)}"`, 'Content-Length': String(slice.length), 'Content-Range': `bytes ${offset}-${end}/${totalSize}` },
          body: slice
        });
        if (r.ok) {
          const text = await r.text();
          let parsed = null;
          try { parsed = text ? JSON.parse(text) : null; } catch { parsed = { raw: text }; }
          if (parsed && parsed.url) return { completed: true, nextOffset: totalSize, body: parsed };
          return { completed: end + 1 >= totalSize, nextOffset: end + 1, body: parsed };
        }
        if (RETRYABLE_HTTP.has(r.status)) return { retry: true, error: `ERR_DM_CHUNK_${r.status}` };
        const e = new Error(`ERR_DM_CHUNK_FATAL_${r.status}: ${await r.text()}`);
        e.fatal = true;
        throw e;
      }
    });
    dmFileUrl = res.response && res.response.url;
    if (!dmFileUrl) throw new Error('ERR_DM_NO_FILE_URL');
    if (checkpointPath) await saveCheckpoint(checkpointPath, { platform: 'dailymotion', partner_id: ch.partner_id, sha256, total_bytes: size, upload_url: uploadUrl, progress_url: progressUrl, dm_file_url: dmFileUrl, confirmed_offset: size, status: 'FILE_UPLOADED' });
  }

  const form = new URLSearchParams({ url: dmFileUrl, title: metadata.title, description: metadata.description, tags: (metadata.tags || []).join(','), channel: 'videogames', language: 'en', published: 'true' });
  if (metadata.thumbnail_url) form.set('thumbnail_url', metadata.thumbnail_url);
  const createRes = await fetchImpl(createUrl, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: form });
  if (!createRes.ok) throw new Error(`ERR_DM_CREATE_VIDEO_${createRes.status}: ${await createRes.text()}`);
  const video = await createRes.json();
  return { video_id: video.id, sha256, size, progress_url: progressUrl, video };
}

export async function verifyDailymotionReadback({ videoId, accessToken, apiBase, fetchImpl = fetch }) {
  const ch = getChannelEntry('dailymotion');
  const readUrl = apiBase ? `${apiBase}/video/${encodeURIComponent(videoId)}?fields=id,status,encoding_progress,publishing_progress,url,views_total` : ch.readback_endpoint.replace('{video_id}', encodeURIComponent(videoId));
  for (let i = 0; i < 36; i += 1) {
    const r = await fetchImpl(readUrl, { headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {} });
    if (!r.ok) throw new Error(`ERR_DM_READBACK_${r.status}`);
    const v = await r.json();
    if (v.status === 'rejected' || v.status === 'encoding_error') throw new Error(`ERR_DM_REJECTED_${v.status}`);
    if (v.status === 'published' && Number(v.encoding_progress) >= 100) return { video_id: v.id, url: v.url || ch.video_url_template.replace('{video_id}', v.id), readback: v };
    await new Promise((res) => setTimeout(res, 10000));
  }
  throw new Error(`ERR_DM_READBACK_TIMEOUT_${videoId}`);
}
