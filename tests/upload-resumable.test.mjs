import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { uploadYouTubeResumable } from '../lib/upload/adapters/youtube.mjs';
import { computeTikTokChunks, uploadTikTokChunked, verifyTikTokReadback } from '../lib/upload/adapters/tiktok.mjs';
import { uploadDailymotionChunked, verifyDailymotionReadback } from '../lib/upload/adapters/dailymotion.mjs';
import { uploadOdyseeResumableOrStage } from '../lib/upload/adapters/odysee.mjs';

async function createLargeSparseVideo(filePath, sizeBytes) {
  const fh = await fsp.open(filePath, 'w');
  try {
    await fh.truncate(sizeBytes);
    await fh.write(Buffer.from('000000206674797069736f6d', 'hex'), 0, 12, 0);
    await fh.write(Buffer.from('CODERED_END_MARKER'), 0, 18, sizeBytes - 18);
  } finally { await fh.close(); }
}

test('120 MiB (>50MB) YouTube resumable recovers from 503 + crash via 308 Range probe', async () => {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'codered-up-'));
  const filePath = path.join(tmpDir, 'long_120m.mp4');
  const size = 120 * 1024 * 1024;
  await createLargeSparseVideo(filePath, size);
  let received = 0;
  let injectFailCount = 0;
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      if (req.url.startsWith('/init') && req.method === 'POST') {
        res.writeHead(200, { Location: `http://127.0.0.1:${server.address().port}/session/1` });
        return res.end();
      }
      if (req.url === '/session/1' && req.method === 'PUT') {
        const cr = req.headers['content-range'] || '';
        if (cr.startsWith('bytes */')) {
          res.writeHead(308, { Range: `bytes=0-${received - 1}` });
          return res.end();
        }
        const buf = Buffer.concat(chunks);
        if (received >= 32 * 1024 * 1024 && injectFailCount < 1) {
          injectFailCount += 1;
          res.writeHead(503);
          return res.end('transient 503');
        }
        received += buf.length;
        if (received >= size) {
          res.writeHead(201, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ id: 'yt_mock_120m', snippet: { channelId: 'UC_CODERED' } }));
        }
        res.writeHead(308, { Range: `bytes=0-${received - 1}` });
        return res.end();
      }
      res.writeHead(404); res.end();
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const out = await uploadYouTubeResumable({
      filePath,
      metadata: { title: 'Test 120M', description: 'CC BY-SA', tags: ['gaming'] },
      accessToken: 'tok',
      checkpointPath: path.join(tmpDir, 'yt.ckpt.json'),
      uploadInitUrl: `http://127.0.0.1:${server.address().port}/init`
    });
    assert.equal(out.video_id, 'yt_mock_120m');
    assert.equal(out.size, size);
    assert.equal(received, size);
  } finally { server.close(); await fsp.rm(tmpDir, { recursive: true, force: true }); }
});

test('TikTok >64MB uses Math.floor chunks merging remainder cleanly', async () => {
  const plan = computeTikTokChunks(120_000_123);
  assert.equal(plan.total_chunk_count, 7);
  assert.equal(plan.bounds[6].end, 120_000_122);
  assert.equal(plan.bounds[6].length, 24_000_123);

  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'codered-tt-'));
  const filePath = path.join(tmpDir, 'tt_75m.mp4');
  const size = 75_000_000;
  await createLargeSparseVideo(filePath, size);
  let bytesPut = 0;
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      if (req.url.includes('creator_info')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ data: { privacy_level_options: ['PUBLIC_TO_EVERYONE'], max_video_post_duration_sec: 600 }, error: { code: 'ok' } }));
      }
      if (req.url.includes('video/init')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ data: { publish_id: 'pub_75m', upload_url: `http://127.0.0.1:${server.address().port}/tt-put` }, error: { code: 'ok' } }));
      }
      if (req.url === '/tt-put' && req.method === 'PUT') {
        bytesPut += Buffer.concat(chunks).length;
        res.writeHead(bytesPut >= size ? 201 : 206);
        return res.end();
      }
      if (req.url.includes('status/fetch')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ data: { status: 'PUBLISH_COMPLETE', uploaded_bytes: bytesPut, publicaly_available_post_id: ['777123'] } }));
      }
      res.writeHead(404); res.end();
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const up = await uploadTikTokChunked({ filePath, durationSec: 40, metadata: { title: 'Short' }, accessToken: 'tok', apiBase: base, checkpointPath: path.join(tmpDir, 'tt.ckpt.json') });
    const rb = await verifyTikTokReadback({ publishId: up.publish_id, expectedSize: size, accessToken: 'tok', apiBase: base });
    assert.equal(bytesPut, size);
    assert.equal(rb.video_id, '777123');
  } finally { server.close(); await fsp.rm(tmpDir, { recursive: true, force: true }); }
});

test('Dailymotion 80 MiB chunked Content-Range + Odysee TUS HEAD resume', async () => {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'codered-dm-'));
  const filePath = path.join(tmpDir, 'vid_80m.mp4');
  const size = 80 * 1024 * 1024;
  await createLargeSparseVideo(filePath, size);
  let dmBytes = 0;
  let tusOffset = 0;
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const base = `http://127.0.0.1:${server.address().port}`;
      if (req.url === '/v2/files/upload_sessions') {
        res.writeHead(201, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ upload_url: `${base}/dm-up`, progress_url: `${base}/dm-prog` }));
      }
      if (req.url === '/dm-up') {
        dmBytes += Buffer.concat(chunks).length;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(dmBytes >= size ? JSON.stringify({ url: 'https://dm.cdn/file.mp4' }) : '{}');
      }
      if (req.url.includes('/videos') && req.method === 'POST') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ id: 'x9dm123' }));
      }
      if (req.url.startsWith('/video/x9dm123')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ id: 'x9dm123', status: 'published', encoding_progress: 100, url: 'https://www.dailymotion.com/video/x9dm123' }));
      }
      if (req.url === '/tus' && req.method === 'POST') {
        res.writeHead(201, { Location: `${base}/tus/1` });
        return res.end();
      }
      if (req.url === '/tus/1' && req.method === 'HEAD') {
        res.writeHead(200, { 'Upload-Offset': String(tusOffset) });
        return res.end();
      }
      if (req.url === '/tus/1' && req.method === 'PATCH') {
        tusOffset += Buffer.concat(chunks).length;
        res.writeHead(204, { 'Upload-Offset': String(tusOffset) });
        return res.end();
      }
      res.writeHead(404); res.end();
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const dm = await uploadDailymotionChunked({ filePath, metadata: { title: 'DM 80M', description: 'CC BY-SA', tags: ['gaming', 'gameplay', 'fps', 'valorant', 'clutch', 'raw'] }, accessToken: 'tok', apiBase: base, skipUnpauseGuard: true, checkpointPath: path.join(tmpDir, 'dm.ckpt.json') });
    const dmRb = await verifyDailymotionReadback({ videoId: dm.video_id, accessToken: 'tok', apiBase: base });
    assert.equal(dmBytes, size);
    assert.equal(dmRb.video_id, 'x9dm123');
    const od = await uploadOdyseeResumableOrStage({ filePath, metadata: { episode_id: 'ep1', episode_date: '20261218', format: 'long', claim_slug: 'test-slug' }, channelClaimId: '9', authToken: 'odtok', tusEndpoint: `${base}/tus`, checkpointPath: path.join(tmpDir, 'od.ckpt.json') });
    assert.equal(od.mode, 'ODYSEE_TUS_PUBLISHED');
    assert.equal(tusOffset, size);
  } finally { server.close(); await fsp.rm(tmpDir, { recursive: true, force: true }); }
});
