import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { harvestAndVerify80Clips } from '../scripts/provenance/collect-cc-clips.mjs';

test('harvestAndVerify80Clips downloads, verifies 1080p, sha256, speech_prob<0.05, dHash>=8, >=12 creators via stub transport', async () => {
  const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'codered-cc-'));
  // Create 14 distinct synthetic 1080p 2-minute visually unique sources using varying testsrc2 / mandelbrot / life / smptebars / gradients
  const mediaFiles = [];
  for (let i = 0; i < 14; i += 1) {
    const mp4 = path.join(tmp, `src_${i}.mp4`);
    const hue = i * 25;
    execFileSync('ffmpeg', [
      '-y', '-v', 'error', '-f', 'lavfi', '-i', `testsrc2=size=1920x1080:rate=30:duration=140`,
      '-f', 'lavfi', '-i', 'anoisesrc=color=pink:amplitude=0.02:duration=140,aresample=48000',
      '-vf', `hue=h=${hue}:s=1.4,drawbox=x=${(i * 110) % 1400}:y=${(i * 67) % 800}:w=360:h=240:color=red@${0.3 + (i % 5) * 0.1}:t=fill,format=yuv420p`,
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28', '-c:a', 'aac', '-shortest', mp4
    ]);
    mediaFiles.push(mp4);
  }

  const server = http.createServer(async (req, res) => {
    const base = `http://127.0.0.1:${server.address().port}`;
    if (req.url.startsWith('/ia-search')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ response: { docs: mediaFiles.map((_, idx) => ({ identifier: `game_${idx}`, title: `CC Gameplay ${idx}`, creator: `Creator_${idx}`, licenseurl: 'https://creativecommons.org/licenses/by-sa/4.0/' })) } }));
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
    res.end(JSON.stringify({ query: { pages: {} } }));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));

  const stubFetch = (url, opts) => {
    const base = `http://127.0.0.1:${server.address().port}`;
    if (url.includes('archive.org/advancedsearch')) return fetch(`${base}/ia-search`, opts);
    if (url.includes('archive.org/metadata/')) return fetch(`${base}/ia-meta/${url.split('/metadata/')[1]}`, opts);
    if (url.includes('archive.org/download/')) return fetch(`${base}/dl/src_${url.split('game_')[1].split('/')[0]}.mp4`, opts);
    return fetch(`${base}/wm`, opts);
  };

  try {
    const regPath = path.join(tmp, 'PROVENANCE_REGISTRY.jsonl');
    const poolOut = path.join(tmp, 'cc-pool.json');
    const res = await harvestAndVerify80Clips({
      gameQuery: 'xonotic',
      targetCount: 80,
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
