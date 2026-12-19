import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { harvestAndVerify80Clips } from '../scripts/provenance/collect-cc-clips.mjs';

function buildDistinct9x8Pattern(sourceIdx, segCount = 6, segDur = 2) {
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

test('harvestAndVerify80Clips skips >maxSourceBytes sources at 0 bytes, normalizes silent streams, and verifies 80 clips', async () => {
  const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'codered-cc-'));
  const mediaFiles = [];
  for (let i = 0; i < 27; i += 1) {
    const mp4 = path.join(tmp, `src_${i}.mp4`);
    const vf = `color=c=gray:s=1920x1080:r=5:d=12,${buildDistinct9x8Pattern(i, 6, 2)},format=yuv420p`;
    // Even-indexed creators emit silent video-only streams (testing silent Wikimedia .webm handling)
    const cmd = ['-y', '-v', 'error', '-f', 'lavfi', '-i', vf];
    if (i % 2 === 1) cmd.push('-f', 'lavfi', '-i', 'anoisesrc=color=pink:amplitude=0.015:sample_rate=48000:d=12');
    cmd.push('-c:v', 'libx264', '-preset', 'ultrafast', '-g', '5', '-crf', '28');
    if (i % 2 === 1) cmd.push('-c:a', 'aac', '-b:a', '128k');
    cmd.push('-shortest', mp4);
    execFileSync('ffmpeg', cmd);
    mediaFiles.push(mp4);
  }

  let hugeDownloadAttempted = false;
  const server = http.createServer(async (req, res) => {
    if (req.url.startsWith('/ia-search')) {
      const docs = [{ identifier: 'huge_8gb_trap', title: '8GB Trap', creator: 'HugeCreator', licenseurl: 'https://creativecommons.org/licenses/by-sa/4.0/' }]
        .concat(mediaFiles.map((_, idx) => ({ identifier: `game_${idx}`, title: `CC Gameplay ${idx}`, creator: `Creator_${idx}`, licenseurl: 'https://creativecommons.org/licenses/by-sa/4.0/' })));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ response: { docs } }));
    }
    if (req.url.includes('huge_8gb_trap') && req.url.startsWith('/ia-meta/')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ files: [{ name: 'huge.mp4', width: 1920, size: String(8.22 * 1024 * 1024 * 1024) }] }));
    }
    if (req.url.includes('huge.mp4')) { hugeDownloadAttempted = true; res.writeHead(500); return res.end(); }
    if (req.url.startsWith('/ia-meta/')) {
      const idx = Number(req.url.split('game_')[1]);
      const st = await fsp.stat(mediaFiles[idx]);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ files: [{ name: `src_${idx}.mp4`, width: 1920, size: String(st.size) }] }));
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
    if (url.includes('archive.org/download/')) return fetch(`${base}/dl/${url.split('/').pop()}`, opts);
    return fetch(`${base}/empty`, opts);
  };

  try {
    const regPath = path.join(tmp, 'PROVENANCE_REGISTRY.jsonl');
    const res = await harvestAndVerify80Clips({
      gameQuery: 'xonotic', targetCount: 80, segmentDurationSec: 2, segmentStepSec: 2, minSegmentSec: 1.6,
      introSkipSec: 0, outroMarginSec: 0,
      maxSourceBytes: 180 * 1024 * 1024, downloadDir: path.join(tmp, 'segs'), registryPath: regPath,
      outPoolPath: path.join(tmp, 'cc-pool.json'), fetchImpl: stubFetch, videoMetricsRunner: () => 0.01,
      visualAuditRunner: () => ({ ok: true, reasons: [] })
    });
    assert.equal(hugeDownloadAttempted, false);
    assert.equal(res.registered, 80);
    assert.ok(res.distinct_creators >= 12);
  } finally { server.close(); await fsp.rm(tmp, { recursive: true, force: true }); }
});
