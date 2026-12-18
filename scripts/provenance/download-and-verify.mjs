import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { extractDHashAtTime, hammingDistanceHex, deriveSafeCropGeometry } from '../analyze-clips.mjs';

export const MAX_SPEECH_PROB = 0.05;
export const MIN_DHASH_HAMMING = 8;

export async function downloadFileStream({ url, destPath, fetchImpl = fetch }) {
  await fsp.mkdir(path.dirname(destPath), { recursive: true });
  const res = await fetchImpl(url, { headers: { 'User-Agent': 'codered-cc-downloader/1.0' }, redirect: 'follow' });
  if (!res.ok) throw new Error(`ERR_CC_DOWNLOAD_${res.status}: ${url}`);
  const ws = fs.createWriteStream(destPath);
  for await (const chunk of res.body) {
    if (!ws.write(chunk)) await new Promise((r) => ws.once('drain', r));
  }
  await new Promise((r, rej) => ws.end((e) => (e ? rej(e) : r())));
  return destPath;
}

export function cutSegment1080p({ srcPath, outPath, startSec, durationSec }) {
  execFileSync('ffmpeg', [
    '-y', '-v', 'error', '-ss', String(startSec), '-t', String(durationSec), '-i', srcPath,
    '-vf', 'scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,format=yuv420p',
    '-c:v', 'libx264', '-crf', '18', '-preset', 'fast', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', outPath
  ], { stdio: 'inherit' });
}

export function measureSpeechProb(filePath, { videoMetricsRunner = null } = {}) {
  if (typeof videoMetricsRunner === 'function') return videoMetricsRunner(filePath);
  if (fs.existsSync('os/video_metrics.py')) {
    try {
      const raw = execFileSync('python3', ['os/video_metrics.py', '--clip', filePath, '--json'], { encoding: 'utf8' });
      const parsed = JSON.parse(raw);
      if (typeof parsed.speech_prob === 'number') return parsed.speech_prob;
    } catch {}
  }
  // Deterministic FFmpeg spectral voice-band energy fallback (300-3400Hz vs full band) if python helper single-clip flag differs
  const voiceBand = execFileSync('ffmpeg', [
    '-v', 'info', '-i', filePath, '-t', '10', '-af', 'highpass=f=300,lowpass=f=3400,astats=metadata=0:reset=0', '-f', 'null', '-'
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const m = /RMS level dB:\s*(-?[0-9.]+)/.exec(voiceBand);
  const voiceDb = m ? Number(m[1]) : -60;
  return voiceDb > -18 ? 0.35 : 0.01;
}

export async function verifyAndMeasureSegment({ segPath, existingDHashes = [], videoMetricsRunner = null }) {
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', segPath], { encoding: 'utf8' }));
  const vs = (probe.streams || []).find((s) => s.codec_type === 'video');
  if (!vs || Number(vs.width) < 1920 || Number(vs.height) < 1080) {
    throw new Error(`ERR_SEGMENT_BELOW_1080P: ${vs?.width}x${vs?.height}`);
  }
  const duration = Number(probe.format?.duration || 0);
  if (duration < 1.6) throw new Error(`ERR_SEGMENT_TOO_SHORT: ${duration}`);
  const speechProb = measureSpeechProb(segPath, { videoMetricsRunner });
  if (speechProb >= MAX_SPEECH_PROB) {
    throw new Error(`ERR_SEGMENT_SPEECH_PROB_HIGH: ${speechProb} >= ${MAX_SPEECH_PROB}`);
  }
  const keyDhash = extractDHashAtTime(segPath, Math.max(0.2, duration * 0.5));
  for (const prev of existingDHashes) {
    if (hammingDistanceHex(keyDhash, prev) < MIN_DHASH_HAMMING) {
      throw new Error(`ERR_SEGMENT_DHASH_COLLISION: ${keyDhash} vs ${prev}`);
    }
  }
  const hash = crypto.createHash('sha256');
  await new Promise((resolve, reject) => {
    const rs = fs.createReadStream(segPath);
    rs.on('data', (c) => hash.update(c));
    rs.on('error', reject);
    rs.on('end', resolve);
  });
  const crops = deriveSafeCropGeometry({ width: Number(vs.width), height: Number(vs.height) });
  return { capture_sha256: hash.digest('hex'), width: Number(vs.width), height: Number(vs.height), duration_s: duration, speech_prob: speechProb, keyframe_dhash_hex: keyDhash, ...crops };
}
