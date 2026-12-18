import fsp from 'node:fs/promises';
import { getChannelEntry } from '../../config/channel-registry.mjs';
import { loadCheckpoint, saveCheckpoint, runChunkLoop, RETRYABLE_HTTP, sha256File } from '../chunked-uploader.mjs';

const ODYSEE_TUS_CHUNK_BYTES = 8 * 1024 * 1024;
const HUMAN_QUEUE_TTL_MS = 48 * 3600000;

export async function stageOdyseeHumanUpload({ queuePath = 'os/state/human-publish-queue.json', item }) {
  let list = [];
  try { list = JSON.parse(await fsp.readFile(queuePath, 'utf8')); } catch { list = []; }
  const filtered = list.filter((x) => x.queue_id !== item.queue_id);
  filtered.push(item);
  await fsp.mkdir('os/state', { recursive: true });
  await fsp.writeFile(queuePath, JSON.stringify(filtered, null, 2) + '\n', 'utf8');
  return item;
}

export async function uploadOdyseeResumableOrStage({ filePath, metadata, authToken, tusEndpoint, rpcEndpoint, releaseAsset, queuePath = 'os/state/human-publish-queue.json', checkpointPath, fetchImpl = fetch }) {
  const ch = getChannelEntry('odysee');
  const rpc = rpcEndpoint || ch.upload_target.rpc_endpoint;
  const { sha256, size } = await sha256File(filePath);
  if (size > ch.max_asset_bytes) throw new Error(`ERR_ODYSEE_ASSET_EXCEEDS_MAX: ${size}`);

  const buildStaged = (triggerReason) => ({
    schema_version: '2026.12.1',
    queue_id: `hpq_${metadata.episode_date}_${metadata.episode_id}_odysee_${metadata.format}`,
    episode_id: metadata.episode_id,
    platform: 'odysee',
    format: metadata.format,
    fallback_mode: 'ODYSEE_STAGED_HUMAN_UPLOAD',
    trigger_reason: triggerReason,
    status: 'PENDING_HUMAN',
    created_at_utc: new Date().toISOString(),
    expires_at_utc: new Date(Date.now() + HUMAN_QUEUE_TTL_MS).toISOString(),
    one_tap_upload_url: ch.upload_target.studio_upload_url,
    bundle_assets: releaseAsset,
    copy_paste_metadata: metadata,
    post_window_utc: '14:00-20:00',
    human_completion_receipt: null
  });

  if (!authToken || !tusEndpoint) {
    const staged = await stageOdyseeHumanUpload({ queuePath, item: buildStaged('api_upload_lock') });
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
        headers: { 'Tus-Resumable': '1.0.0', 'Upload-Length': String(size), 'X-Lbry-Auth-Token': authToken, 'Upload-Metadata': `filename ${Buffer.from((metadata.claim_slug || metadata.episode_id) + '.mp4').toString('base64')}` }
      });
      if ([403, 429, 503].includes(createRes.status)) throw Object.assign(new Error(`CLOUDFLARE_OR_RATE_GUARD_${createRes.status}`), { stageHuman: true });
      if (!createRes.ok) throw new Error(`ERR_ODYSEE_TUS_CREATE_${createRes.status}`);
      tusResourceUrl = createRes.headers.get('location');
      if (checkpointPath) await saveCheckpoint(checkpointPath, { platform: 'odysee', handle: ch.handle, sha256, total_bytes: size, tus_url: tusResourceUrl, confirmed_offset: 0, status: 'TUS_OPEN' });
    }
    await runChunkLoop({
      filePath, totalSize: size, chunkSize: ODYSEE_TUS_CHUNK_BYTES, startOffset, checkpointPath,
      checkpointSeed: { platform: 'odysee', handle: ch.handle, sha256, tus_url: tusResourceUrl },
      probeOffset: async () => {
        const h = await fetchImpl(tusResourceUrl, { method: 'HEAD', headers: { 'Tus-Resumable': '1.0.0', 'X-Lbry-Auth-Token': authToken } });
        return h.ok ? Number(h.headers.get('upload-offset') || 0) : startOffset;
      },
      sendChunk: async ({ offset, end, totalSize, slice }) => {
        const r = await fetchImpl(tusResourceUrl, {
          method: 'PATCH',
          headers: { 'Tus-Resumable': '1.0.0', 'Upload-Offset': String(offset), 'Content-Type': 'application/offset+octet-stream', 'Content-Length': String(slice.length), 'X-Lbry-Auth-Token': authToken },
          body: slice
        });
        if (r.status === 204 || r.status === 200) {
          const newOff = Number(r.headers.get('upload-offset') || (end + 1));
          return { completed: newOff >= totalSize, nextOffset: newOff };
        }
        if ([403, 429].includes(r.status)) throw Object.assign(new Error(`CLOUDFLARE_OR_RATE_GUARD_${r.status}`), { stageHuman: true, fatal: true });
        if (RETRYABLE_HTTP.has(r.status)) return { retry: true, error: `ERR_ODYSEE_TUS_${r.status}` };
        throw Object.assign(new Error(`ERR_ODYSEE_TUS_FATAL_${r.status}`), { fatal: true });
      }
    });
    return { mode: 'ODYSEE_TUS_PUBLISHED', tus_url: tusResourceUrl, rpc_endpoint: rpc, channel_claim_id: ch.channel_id, sha256, size };
  } catch (err) {
    if (err.stageHuman || /ENOTFOUND|EAI_AGAIN|ECONNREFUSED|CLOUDFLARE/i.test(String(err.message))) {
      const staged = await stageOdyseeHumanUpload({ queuePath, item: buildStaged(/ENOTFOUND|EAI_AGAIN/.test(String(err.message)) ? 'persistent_dns_failure' : 'cloudflare_challenge') });
      return { mode: 'ODYSEE_STAGED_HUMAN_UPLOAD', staged, sha256, size };
    }
    throw err;
  }
}

export async function verifyOdyseeReadback({ claimSlug, rpcEndpoint, fetchImpl = fetch }) {
  const ch = getChannelEntry('odysee');
  const rpc = rpcEndpoint || ch.readback_endpoint;
  const fullClaim = `${ch.canonical_uri}/${claimSlug}`;
  const res = await fetchImpl(rpc, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'resolve', params: { urls: [fullClaim] } }) });
  if (!res.ok) throw new Error(`ERR_ODYSEE_RESOLVE_${res.status}`);
  const claim = (await res.json()).result?.[fullClaim];
  if (!claim || claim.error) throw new Error(`ERR_ODYSEE_CLAIM_NOT_FOUND: ${fullClaim}`);
  return { claim_id: claim.claim_id, url: ch.video_url_template.replace('{claim_slug}', claimSlug).replace('{claim_id}', claim.claim_id), readback: claim };
}
