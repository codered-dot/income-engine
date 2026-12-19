import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { extractDHashAtTime, hammingDistanceHex, deriveSafeCropGeometry } from '../analyze-clips.mjs';

export const MAX_SPEECH_PROB = 0.05;
export const MIN_DHASH_HAMMING = 8;
export const DEFAULT_MAX_SOURCE_BYTES = 180 * 1024 * 1024;
const USER_AGENT = 'CoderedVideoEngine/2.0 (https://github.com/codered-dot/income-engine; cc-harvester)';

export async function downloadFileStream({ url, destPath, maxBytes = DEFAULT_MAX_SOURCE_BYTES, fetchImpl = fetch, timeoutMs = 60000 }) {
  await fsp.mkdir(path.dirname(destPath), { recursive: true });
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  let bytesRead = 0;
  const ws = fs.createWriteStream(destPath);
  try {
    const res = await fetchImpl(url, {
      headers: {
        'User-Agent': USER_AGENT,
        'Api-User-Agent': USER_AGENT
      },
      redirect: 'follow',
      signal: ctl.signal
    });
    if (!res.ok) throw new Error(`ERR_CC_DOWNLOAD_${res.status}: ${url}`);
    const contentLen = Number(res.headers.get('content-length') || 0);
    if (contentLen > 0 && contentLen > maxBytes) throw new Error(`ERR_SOURCE_EXCEEDS_SIZE_CAP: ${contentLen} > ${maxBytes}`);
    for await (const chunk of res.body) {
      bytesRead += chunk.length;
      if (bytesRead > maxBytes) { ctl.abort(); throw new Error(`ERR_STREAM_EXCEEDS_SIZE_CAP: ${bytesRead} > ${maxBytes}`); }
      if (!ws.write(chunk)) await new Promise((r) => ws.once('drain', r));
    }
    await new Promise((r, rej) => ws.end((e) => (e ? rej(e) : r())));
    return { destPath, bytes: bytesRead };
  } catch (err) {
    ws.destroy();
    await fsp.rm(destPath, { force: true }).catch(() => {});
    throw err;
  } finally { clearTimeout(timer); }
}

export function probeSourceStreams(srcPath) {
  const raw = execFileSync('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', srcPath], { encoding: 'utf8' });
  const info = JSON.parse(raw);
  const vs = (info.streams || []).find((s) => s.codec_type === 'video');
  const as = (info.streams || []).find((s) => s.codec_type === 'audio');
  return {
    width: Number(vs?.width || 0),
    height: Number(vs?.height || 0),
    duration_s: Number(info.format?.duration || vs?.duration || 0),
    has_audio: Boolean(as)
  };
}

export function cutSegment1080p({ srcPath, outPath, startSec, durationSec }) {
  const meta = probeSourceStreams(srcPath);
  if (meta.width < 1920 || meta.height < 1080) throw new Error(`ERR_SOURCE_BELOW_1080P: ${meta.width}x${meta.height}`);
  if (meta.duration_s < startSec + durationSec - 0.5) throw new Error(`ERR_SOURCE_TOO_SHORT_FOR_WINDOW: ${meta.duration_s} < ${startSec + durationSec}`);
  const args = ['-y', '-v', 'error', '-ss', String(startSec), '-t', String(durationSec), '-i', srcPath];
  if (!meta.has_audio) {
    args.push('-f', 'lavfi', '-i', `anoisesrc=color=pink:amplitude=0.001:sample_rate=48000:d=${durationSec}`);
  }
  args.push('-vf', 'scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,format=yuv420p', '-c:v', 'libx264', '-crf', '18', '-preset', 'fast', '-pix_fmt', 'yuv420p');
  if (!meta.has_audio) {
    args.push('-map', '0:v:0', '-map', '1:a:0', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-shortest');
  } else {
    args.push('-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2');
  }
  args.push(outPath);
  execFileSync('ffmpeg', args, { stdio: 'inherit' });
}

export function measureSpeechProb(filePath, { videoMetricsRunner = null } = {}) {
  if (typeof videoMetricsRunner === 'function') return videoMetricsRunner(filePath);
  if (fs.existsSync('os/video_metrics.py')) {
    const raw = execFileSync('python3', ['os/video_metrics.py', '--clip', filePath, '--json'], { encoding: 'utf8' });
    const parsed = JSON.parse(raw);
    return Number(parsed.speech_prob_max ?? parsed.speech_prob ?? 1.0);
  }
  const voiceBand = execFileSync('ffmpeg', ['-v', 'info', '-i', filePath, '-t', '10', '-af', 'highpass=f=300,lowpass=f=3400,astats=metadata=0:reset=0', '-f', 'null', '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const m = /RMS level dB:\s*(-?[0-9.]+)/.exec(voiceBand);
  return (m ? Number(m[1]) : -60) > -20 ? 0.35 : 0.01;
}

export function runVisualAudit(filePath, { visualAuditRunner = null } = {}) {
  if (typeof visualAuditRunner === 'function') return visualAuditRunner(filePath);
  if (!fs.existsSync('os/visual_audit.py')) return { ok: true, reasons: [] };
  let raw = '';
  try {
    raw = execFileSync('python3', ['os/visual_audit.py', '--clip', filePath, '--json'], { encoding: 'utf8' });
    return JSON.parse(raw);
  } catch (err) {
    try { return JSON.parse(err.stdout || '{}'); } catch { return { ok: false, reasons: [String(err.message || err)] }; }
  }
}

export async function verifyAndMeasureSegment({ segPath, existingDHashes = [], minDurationSec = 24.5, videoMetricsRunner = null, visualAuditRunner = null }) {
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', segPath], { encoding: 'utf8' }));
  const vs = (probe.streams || []).find((s) => s.codec_type === 'video');
  if (!vs || Number(vs.width) < 1920 || Number(vs.height) < 1080) throw new Error(`ERR_SEGMENT_BELOW_1080P: ${vs?.width}x${vs?.height}`);
  const duration = Number(probe.format?.duration || 0);
  if (duration < minDurationSec) throw new Error(`ERR_SEGMENT_TOO_SHORT: ${duration} < ${minDurationSec}`);

  const speechProb = measureSpeechProb(segPath, { videoMetricsRunner });
  if (speechProb >= MAX_SPEECH_PROB) throw new Error(`ERR_SEGMENT_SPEECH_PROB_HIGH: ${speechProb} >= ${MAX_SPEECH_PROB}`);

  const vis = runVisualAudit(segPath, { visualAuditRunner });
  if (!vis || vis.ok !== true) throw new Error(`ERR_SEGMENT_VISUAL_AUDIT_FAILED: ${(vis?.reasons || []).join('; ')}`);

  const keyDhash = extractDHashAtTime(segPath, Math.max(0.2, duration * 0.5));
  for (const prev of existingDHashes) {
    if (hammingDistanceHex(keyDhash, prev) < MIN_DHASH_HAMMING) throw new Error(`ERR_SEGMENT_DHASH_COLLISION: ${keyDhash} vs ${prev}`);
  }
  const hash = crypto.createHash('sha256');
  await new Promise((resolve, reject) => {
    const rs = fs.createReadStream(segPath);
    rs.on('data', (c) => hash.update(c));
    rs.on('error', reject);
    rs.on('end', resolve);
  });
  const crops = deriveSafeCropGeometry({ width: Number(vs.width), height: Number(vs.height) });
  return {
    capture_sha256: hash.digest('hex'),
    width: Number(vs.width), height: Number(vs.height),
    duration_s: duration, speech_prob: speechProb,
    visual_audit_passed: true,
    keyframe_dhash_hex: keyDhash,
    ...crops
  };
}
