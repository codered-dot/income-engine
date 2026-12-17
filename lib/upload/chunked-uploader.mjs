import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

export const RETRYABLE_HTTP = new Set([408, 429, 500, 502, 503, 504]);

export async function sha256File(filePath) {
  const fh = await fsp.open(filePath, 'r');
  const hash = crypto.createHash('sha256');
  const buf = Buffer.allocUnsafe(4 * 1024 * 1024);
  let total = 0;
  try {
    while (true) {
      const { bytesRead } = await fh.read(buf, 0, buf.length, total);
      if (bytesRead <= 0) break;
      hash.update(buf.subarray(0, bytesRead));
      total += bytesRead;
    }
  } finally {
    await fh.close();
  }
  return { sha256: hash.digest('hex'), size: total };
}

export async function loadCheckpoint(checkpointPath) {
  try {
    return JSON.parse(await fsp.readFile(checkpointPath, 'utf8'));
  } catch {
    return null;
  }
}

export async function saveCheckpoint(checkpointPath, state) {
  await fsp.mkdir(path.dirname(checkpointPath), { recursive: true });
  const tmp = `${checkpointPath}.tmp.${process.pid}`;
  const payload = { ...state, updated_at_utc: new Date().toISOString() };
  await fsp.writeFile(tmp, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  await fsp.rename(tmp, checkpointPath);
}

export async function readFileSlice(filePath, offset, length, reusableBuffer) {
  const fh = await fsp.open(filePath, 'r');
  try {
    const buf = reusableBuffer && reusableBuffer.length >= length ? reusableBuffer : Buffer.allocUnsafe(length);
    let filled = 0;
    while (filled < length) {
      const { bytesRead } = await fh.read(buf, filled, length - filled, offset + filled);
      if (bytesRead === 0) break;
      filled += bytesRead;
    }
    return buf.subarray(0, filled);
  } finally {
    await fh.close();
  }
}

export async function withBackoff(fn, { maxRetries = 6, baseMs = 1000, maxMs = 60000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await fn(attempt);
    } catch (err) {
      lastErr = err;
      if (err && err.fatal) throw err;
      if (attempt === maxRetries) break;
      const jitter = Math.floor(Math.random() * 500);
      const waitMs = Math.min(maxMs, baseMs * (2 ** attempt)) + jitter;
      await sleep(waitMs);
    }
  }
  throw lastErr;
}

export async function runChunkLoop({ filePath, totalSize, chunkSize, startOffset = 0, checkpointPath, checkpointSeed = {}, sendChunk, probeOffset, onProgress }) {
  let offset = startOffset;
  let reusable = Buffer.allocUnsafe(Math.min(chunkSize, Math.max(1, totalSize)));
  let chunkIndex = Math.floor(offset / chunkSize);
  while (offset < totalSize) {
    const end = Math.min(totalSize, offset + chunkSize);
    const len = end - offset;
    const slice = await readFileSlice(filePath, offset, len, reusable);
    const res = await withBackoff(async () => {
      const out = await sendChunk({ offset, end: offset + slice.length - 1, totalSize, chunkIndex, slice });
      if (out.retry && probeOffset) {
        const confirmed = await probeOffset();
        if (typeof confirmed === 'number' && confirmed > offset) return { nextOffset: confirmed, completed: out.completed, body: out.body };
        const e = new Error(out.error || 'ERR_CHUNK_RETRY');
        throw e;
      }
      if (out.retry) throw new Error(out.error || 'ERR_CHUNK_RETRY');
      return out;
    });
    offset = typeof res.nextOffset === 'number' ? res.nextOffset : offset + slice.length;
    chunkIndex += 1;
    if (checkpointPath) {
      await saveCheckpoint(checkpointPath, { ...checkpointSeed, total_bytes: totalSize, chunk_size: chunkSize, confirmed_offset: offset, status: res.completed ? 'UPLOADED' : 'IN_PROGRESS' });
    }
    if (onProgress) onProgress({ offset, totalSize, pct: Number(((offset / totalSize) * 100).toFixed(2)) });
    if (res.completed) return { finalOffset: offset, response: res.body };
  }
  return { finalOffset: offset, response: null };
}
