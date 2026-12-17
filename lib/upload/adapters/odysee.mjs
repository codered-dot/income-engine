import fsp from 'node:fs/promises';
import { loadCheckpoint, saveCheckpoint, runChunkLoop, RETRYABLE_HTTP, sha256File } from '../chunked-uploader.mjs';

const ODYSEE_TUS_CHUNK_BYTES = 8 * 1024 * 1024;

export async function stageOdyseeHumanUpload({ queuePath = 'os/state/human-publish-queue.json', item }) {
  let list = [];
  try { list = JSON.parse(await fsp.readFile(queuePath, 'utf8')); } catch { list = []; }
  const filtered = list.filter((x) => x.queue_id !== item.queue_id);
  filtered.push(item);
  await fsp.mkdir('os/state', { recursive: true });
  await fsp.writeFile(queuePath, JSON.stringify(filtered, null, 2) + '\n', 'utf8');
  return item;
}

export async function uploadOdyseeResumableOrStage({ filePath, metadata, channelClaimId, authToken, tusEndpoint, rpcEndpoint = 'https://api.na-backend.odysee.com/api/v1/proxy', releaseAsset, queuePath = 'os/state/human-publish-queue.json', checkpointPath, fetchImpl = fetch }) {
  const { sha256, size } = await sha256File(filePath);
  if (!authToken || !tusEndpoint) {
    const staged = await stageOdyseeHumanUpload({
      queuePath,
      item: {
        schema_version: '2026.12.1',
        queue_id: `hpq_${metadata.episode_date}_${metadata.episode_id}_odysee_${metadata.format}`,
        episode_id: metadata.episode_id,
        platform: 'odysee',
        format: metadata.format,
        fallback_mode: 'ODYSEE_STAGED_HUMAN_UPLOAD',
        trigger_reason: 'api_upload_lock',
        status: 'PENDING_HUMAN',
        created_at_utc: new Date().toISOString(),
        expires_at_utc: new Date(Date.now() + 48 * 3600000).toISOString(),
        one_tap_upload_url: 'https://odysee.com/$/upload',
        bundle_assets: releaseAsset,
        copy_paste_metadata: metadata,
        post_window_utc: '14:00-20:00',
        human_completion_receipt: null
      }
    });
    return { mode: 'ODYSEE_STAGED_HUMAN_UPLOAD', staged, sha256, size };
  }

  let ck = checkpointPath ? await loadCheckpoint(checkpointPath) : null;
  let tusResourceUrl = ck && ck.sha256 === sha256 ? ck.tus_url : null;
  let startOffset = 0;

  try {
    if (tusResourceUrl) {
      const head = await fetchImpl(tusResourceUrl, { method: 'HEAD', headers: { 'Tus-Resumable': '1.0.0', 'X-Lbry-Auth-Token': authToken } });
      if (head.ok) startOffset = Number(head.headers.get('upload-offset') || 0);
      else tusResourceUrl = null;
    }
    if (!tusResourceUrl) {
      const createRes = await fetchImpl(tusEndpoint, {
        method: 'POST',
        headers: {
          'Tus-Resumable': '1.0.0',
          'Upload-Length': String(size),
          'X-Lbry-Auth-Token': authToken,
          'Upload-Metadata': `filename ${Buffer.from(metadata.claim_slug + '.mp4').toString('base64')}`
        }
      });
      if (createRes.status === 403 || createRes.status === 429 || createRes.status === 503) {
        throw Object.assign(new Error(`CLOUDFLARE_OR_RATE_GUARD_${createRes.status}`), { stageHuman: true });
      }
      if (!createRes.ok) throw new Error(`ERR_ODYSEE_TUS_CREATE_${createRes.status}`);
      tusResourceUrl = createRes.headers.get('location');
      if (checkpointPath) await saveCheckpoint(checkpointPath, { platform: 'odysee', sha256, total_bytes: size, tus_url: tusResourceUrl, confirmed_offset: 0, status: 'TUS_OPEN' });
    }
    await runChunkLoop({
      filePath,
      totalSize: size,
      chunkSize: ODYSEE_TUS_CHUNK_BYTES,
      startOffset,
      checkpointPath,
      checkpointSeed: { platform: 'odysee', sha256, tus_url: tusResourceUrl },
      probeOffset: async () => {
        const h = await fetchImpl(tusResourceUrl, { method: 'HEAD', headers: { 'Tus-Resumable': '1.0.0', 'X-Lbry-Auth-Token': authToken } });
        return h.ok ? Number(h.headers.get('upload-offset') || 0) : startOffset;
      },
      sendChunk: async ({ offset, end, totalSize, slice }) => {
        const r = await fetchImpl(tusResourceUrl, {
          method: 'PATCH',
          headers: {
            'Tus-Resumable': '1.0.0',
            'Upload-Offset': String(offset),
            'Content-Type': 'application/offset+octet-stream',
            'Content-Length': String(slice.length),
            'X-Lbry-Auth-Token': authToken
          },
          body: slice
        });
        if (r.status === 204 || r.status === 200) {
          const newOff = Number(r.headers.get('upload-offset') || (end + 1));
          return { completed: newOff >= totalSize, nextOffset: newOff };
        }
        if (r.status === 403 || r.status === 429) throw Object.assign(new Error(`CLOUDFLARE_OR_RATE_GUARD_${r.status}`), { stageHuman: true, fatal: true });
        if (RETRYABLE_HTTP.has(r.status)) return { retry: true, error: `ERR_ODYSEE_TUS_${r.status}` };
        throw Object.assign(new Error(`ERR_ODYSEE_TUS_FATAL_${r.status}`), { fatal: true });
      }
    });
    return { mode: 'ODYSEE_TUS_PUBLISHED', tus_url: tusResourceUrl, rpc_endpoint: rpcEndpoint, channel_claim_id: channelClaimId, sha256, size };
  } catch (err) {
    if (err.stageHuman || /ENOTFOUND|EAI_AGAIN|ECONNREFUSED|CLOUDFLARE/i.test(String(err.message))) {
      const staged = await stageOdyseeHumanUpload({
        queuePath,
        item: {
          schema_version: '2026.12.1',
          queue_id: `hpq_${metadata.episode_date}_${metadata.episode_id}_odysee_${metadata.format}`,
          episode_id: metadata.episode_id,
          platform: 'odysee',
          format: metadata.format,
          fallback_mode: 'ODYSEE_STAGED_HUMAN_UPLOAD',
          trigger_reason: /ENOTFOUND|EAI_AGAIN/.test(String(err.message)) ? 'persistent_dns_failure' : 'cloudflare_challenge',
          status: 'PENDING_HUMAN',
          created_at_utc: new Date().toISOString(),
          expires_at_utc: new Date(Date.now() + 48 * 3600000).toISOString(),
          one_tap_upload_url: 'https://odysee.com/$/upload',
          bundle_assets: releaseAsset,
          copy_paste_metadata: metadata,
          post_window_utc: '14:00-20:00',
          human_completion_receipt: null
        }
      });
      return { mode: 'ODYSEE_STAGED_HUMAN_UPLOAD', staged, sha256, size };
    }
    throw err;
  }
}

export async function verifyOdyseeReadback({ claimUrl = 'lbry://@coderedengine:9', claimSlug, rpcEndpoint = 'https://api.na-backend.odysee.com/api/v1/proxy', fetchImpl = fetch }) {
  const fullClaim = `${claimUrl}/${claimSlug}`;
  const res = await fetchImpl(rpcEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'resolve', params: { urls: [fullClaim] } })
  });
  if (!res.ok) throw new Error(`ERR_ODYSEE_RESOLVE_${res.status}`);
  const data = await res.json();
  const claim = data.result && data.result[fullClaim];
  if (!claim || claim.error) throw new Error(`ERR_ODYSEE_CLAIM_NOT_FOUND: ${fullClaim}`);
  return { claim_id: claim.claim_id, url: `https://odysee.com/@coderedengine:9/${claimSlug}:${claim.claim_id}`, readback: claim };
}
