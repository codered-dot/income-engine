import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { harvestAndVerify80Clips } from '../scripts/provenance/collect-cc-clips.mjs';

function buildDistinctPatternDrawboxes(sourceIdx, segCount = 6, segDur = 2) {
  const boxes = [];
  const xs = [0, 213, 427, 640, 853, 1067, 1280, 1493, 1707, 1920];
  for (let s = 0; s < segCount; s += 1) {
    const k = sourceIdx * segCount + s;
    const digest = crypto.createHash('sha256').update(`codered_dhash_grid_${k}`).digest();
    const t0 = s * segDur;
    const t1 = t0 + segDur;
    for (let row = 0; row < 8; row += 1) {
      let p = 128;
      const vals = [p];
      for (let col = 0; col < 8; col += 1) {
        const bit = (digest[row] >> col) & 1;
        p += bit ? -8 : 8;
        vals.push(p);
      }
      for (let col = 0; col < 9; col += 1) {
        const hex = vals[col].toString(16).padStart(2, '0');
        boxes.push(`drawbox=x=${xs[col]}:y=${row * 135}:w=${xs[col + 1] - xs[col]}:h=135:color=0x${hex}${hex}${hex}:t=fill:enable='between(t,${t0},${t1 - 0.05})'`);
      }
    }
  }
  return boxes.join(',');
}

test('harvestAndVerify80Clips downloads, verifies 1080p, sha256, speech_prob<0.05, dHash>=8, >=12 creators via stub transport fast', async () => {
  const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'codered-cc-'));
  const mediaFiles = [];
  // 14 creators x 6 distinct 2s segments = 84 unique 1080p CC segments in ~10s
  for (let i = 0; i < 14; i += 1) {
    const mp4 = path.join(tmp, `src_${i}.mp4`);
    const vf = `color=c=gray:s=1920x1080:r=5:d=12,${buildDistinctPatternDrawboxes(i, 6, 2)},format=yuv420p`;
    execFileSync('ffmpeg', [
      '-y', '-v', 'error',
      '-f', 'lavfi', '-i', vf,
      '-f', 'lavfi', '-i', 'anoisesrc=color=pink:amplitude=0.015:sample_rate=48000:d=12',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '5', '-crf', '28',
      '-c:a', 'aac', '-b:a', '128k', '-shortest', mp4
    ]);
    mediaFiles.push(mp4);
  }

  const server = http.createServer(async (req, res) => {
    if (req.url.startsWith('/ia-search')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({
        response: {
          docs: mediaFiles.map((_, idx) => ({
            identifier: `game_${idx}`,
            title: `CC Gameplay ${idx}`,
            creator: `Creator_${idx}`,
            licenseurl: 'https://creativecommons.org/licenses/by-sa/4.0/'
          }))
        }
      }));
    }
    if (req.url.startsWith('/ia-meta/')) {
      const idx = Number(req.url.split('game_')[1]);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ files: [{ name: `src_${idx}.mp4`, width: 1920, height: 1080 }] }));
    }
    if (req.url.startsWith('/dl/')) {
      const idx = Number(req.url.split('src_')[1].replace('.mp4', ''));
      const buf = await fsp.readFile(mediaFiles[idx]);
      res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': String(buf.length) });
      return res.end(buf);
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ query: { pages: {} }, data: [] }));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));

  const stubFetch = (url, opts) => {
    const base = `http://127.0.0.1:${server.address().port}`;
    if (url.includes('archive.org/advancedsearch')) return fetch(`${base}/ia-search`, opts);
    if (url.includes('archive.org/metadata/')) return fetch(`${base}/ia-meta/${url.split('/metadata/')[1]}`, opts);
    if (url.includes('archive.org/download/')) return fetch(`${base}/dl/src_${url.split('game_')[1].split('/')[0]}.mp4`, opts);
    return fetch(`${base}/empty`, opts);
  };

  try {
    const regPath = path.join(tmp, 'PROVENANCE_REGISTRY.jsonl');
    const poolOut = path.join(tmp, 'cc-pool.json');
    const res = await harvestAndVerify80Clips({
      gameQuery: 'xonotic',
      targetCount: 80,
      segmentDurationSec: 2,
      segmentStepSec: 2,
      downloadDir: path.join(tmp, 'segs'),
      registryPath: regPath,
      outPoolPath: poolOut,
      fetchImpl: stubFetch,
      videoMetricsRunner: () => 0.01
    });
    assert.equal(res.registered, 80);
    assert.ok(res.distinct_creators >= 12);
    const lines = (await fsp.readFile(regPath, 'utf8')).trim().split('\n');
    assert.equal(lines.length, 80);
    const first = JSON.parse(lines[0]);
    assert.match(first.capture_sha256, /^[a-f0-9]{64}$/);
    assert.equal(first.license_basis, 'CC-BY-SA');
  } finally {
    server.close();
    await fsp.rm(tmp, { recursive: true, force: true });
  }
});
