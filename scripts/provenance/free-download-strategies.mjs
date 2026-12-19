import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { downloadFileStream, DEFAULT_MAX_SOURCE_BYTES } from './download-and-verify.mjs';

const USER_AGENT = 'CoderedVideoEngine/2.0 (https://github.com/codered-dot/income-engine; cc-harvester)';

// Committed fallback instances. No paid, credentialed or login-only service is ever used.
export const DEFAULT_INVIDIOUS_INSTANCES = [
  'https://yewtu.be',
  'https://inv.nadeko.net',
  'https://invidious.nerdvpn.de',
  'https://invidious.privacyredirect.com',
  'https://invidious.jing.rocks',
  'https://iv.melmac.space',
  'https://invidious.f5.si',
  'https://inv.tux.pizza'
];

export const DEFAULT_PIPED_INSTANCES = [
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.adminforge.de',
  'https://api.piped.yt',
  'https://pipedapi.reallyaweso.me',
  'https://pipedapi.drgns.space',
  'https://pipedapi.ducks.party',
  'https://piped-api.privacy.com.de',
  'https://pipedapi.leptons.xyz'
];

export const INVIDIOUS_INSTANCES_URL = 'https://api.invidious.io/instances.json?sort_by=health';
export const PIPED_INSTANCES_URL = 'https://piped-instances.kavin.rocks/';

function normalizeBase(url) {
  const s = String(url || '').trim();
  if (!/^https?:\/\//i.test(s)) return null;
  try {
    const u = new URL(s);
    if (!/^https?:$/.test(u.protocol)) return null;
    return `${u.protocol}//${u.host}`.replace(/\/$/, '');
  } catch { return null; }
}

function mergeUnique(primary = [], fallback = []) {
  const out = [];
  const seen = new Set();
  for (const raw of [...primary, ...fallback]) {
    const base = normalizeBase(raw);
    if (!base || seen.has(base)) continue;
    seen.add(base);
    out.push(base);
  }
  return out;
}

export function parseInvidiousInstances(json = []) {
  const out = [];
  for (const row of Array.isArray(json) ? json : []) {
    const info = Array.isArray(row) ? row[1] : row;
    if (!info || typeof info !== 'object') continue;
    if (info.type && String(info.type).toLowerCase() !== 'https') continue;
    if (info.api === false) continue;
    const base = normalizeBase(info.uri || info.api_base || row?.[0]);
    if (base) out.push(base);
  }
  return out;
}

export function parsePipedInstances(json = []) {
  const out = [];
  for (const row of Array.isArray(json) ? json : []) {
    if (!row || typeof row !== 'object') continue;
    if (row.api_url) out.push(row.api_url);
    else if (row.url) out.push(row.url);
  }
  return out;
}

async function fetchJsonWithTimeout(fetchImpl, url, timeoutMs) {
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': USER_AGENT, accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/**
 * Fetch maintained live instance lists when reachable; always fall back to the committed list.
 * Never uses a paid, logged-in or credentialed service.
 */
export async function resolveFreeInstanceLists({
  fetchImpl = fetch,
  timeoutMs = 20000,
  invidiousFallback = DEFAULT_INVIDIOUS_INSTANCES,
  pipedFallback = DEFAULT_PIPED_INSTANCES
} = {}) {
  let invidiousLive = [];
  let pipedLive = [];
  let invidiousError = null;
  let pipedError = null;
  try {
    invidiousLive = parseInvidiousInstances(await fetchJsonWithTimeout(fetchImpl, INVIDIOUS_INSTANCES_URL, timeoutMs));
    if (!invidiousLive.length) invidiousError = 'live list empty';
  } catch (error) { invidiousError = String(error?.message || error).slice(0, 240); }
  try {
    pipedLive = parsePipedInstances(await fetchJsonWithTimeout(fetchImpl, PIPED_INSTANCES_URL, timeoutMs));
    if (!pipedLive.length) pipedError = 'live list empty';
  } catch (error) { pipedError = String(error?.message || error).slice(0, 240); }
  return {
    invidious: mergeUnique(invidiousLive, invidiousFallback),
    piped: mergeUnique(pipedLive, pipedFallback),
    sources: {
      invidious: { url: INVIDIOUS_INSTANCES_URL, live_count: invidiousLive.length, used: mergeUnique(invidiousLive, invidiousFallback).length, error: invidiousError },
      piped: { url: PIPED_INSTANCES_URL, live_count: pipedLive.length, used: mergeUnique(pipedLive, pipedFallback).length, error: pipedError }
    }
  };
}

/** Validate a downloaded file: exists, non-zero, real video stream, sane duration. */
export function validateDownloadedMediaFile(filePath, { minDurationSec = 1, maxDurationSec = 14400 } = {}) {
  if (!filePath || !fs.existsSync(filePath)) throw new Error(`ERR_MEDIA_MISSING: ${filePath}`);
  const bytes = fs.statSync(filePath).size;
  if (!Number.isFinite(bytes) || bytes <= 0) throw new Error(`ERR_MEDIA_EMPTY: ${filePath}`);
  let info;
  try {
    info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', filePath], { encoding: 'utf8', timeout: 15000 }));
  } catch (error) {
    throw new Error(`ERR_MEDIA_FFPROBE_FAILED: ${String(error?.message || error).slice(0, 240)}`);
  }
  const vs = (info.streams || []).find((s) => s.codec_type === 'video' && s.codec_name);
  if (!vs) throw new Error('ERR_MEDIA_NO_VIDEO_STREAM');
  const width = Number(vs.width || 0);
  const height = Number(vs.height || 0);
  if (!(width > 0) || !(height > 0)) throw new Error(`ERR_MEDIA_BAD_VIDEO_DIMENSIONS: ${vs.width}x${vs.height}`);
  const duration = Number(info.format?.duration || vs.duration || 0);
  if (!Number.isFinite(duration) || duration <= 0 || duration < minDurationSec) throw new Error(`ERR_MEDIA_BAD_DURATION: ${duration} < ${minDurationSec}`);
  if (duration > maxDurationSec) throw new Error(`ERR_MEDIA_DURATION_INSANE: ${duration} > ${maxDurationSec}`);
  const audio = (info.streams || []).find((s) => s.codec_type === 'audio' && s.codec_name);
  return { bytes, width, height, duration_s: duration, video_codec: vs.codec_name, has_audio: Boolean(audio) };
}

function rankFormatCandidates(list = [], { muxedFlag = null } = {}) {
  const items = [];
  for (const f of list) {
    const url = f?.url || f?.fileUrl || f?.fileDownloadUrl || null;
    if (!url || !/^https?:\/\//i.test(String(url))) continue;
    const height = Number(f.height || f.resolution?.id || 0);
    const muxed = muxedFlag ? muxedFlag(f) : true;
    const container = String(f.container || f.mimeType || f.type || '');
    const mp4 = /mp4/i.test(container) ? 0 : 1;
    items.push({ url: String(url), height, muxed: muxed ? 0 : 1, mp4 });
  }
  items.sort((a, b) => a.muxed - b.muxed || b.height - a.height || a.mp4 - b.mp4);
  return items;
}

async function getInvidiousVideoUrl(instance, videoId, fetchImpl, timeoutMs) {
  const res = await fetchImpl(`${instance}/api/v1/videos/${encodeURIComponent(videoId)}`, {
    headers: { 'User-Agent': USER_AGENT, accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) throw new Error(`invidious api HTTP ${res.status}`);
  const data = await res.json();
  const formats = Array.isArray(data.formatStreams) ? data.formatStreams : [];
  const adaptive = (Array.isArray(data.adaptiveFormats) ? data.adaptiveFormats : []).filter((f) => /video/i.test(String(f.type || '')) || Number(f.height || 0) > 0);
  const candidates = rankFormatCandidates([...formats, ...adaptive]);
  const hd = candidates.find((c) => c.height >= 1080) || candidates[0];
  if (!hd) throw new Error('invidious api returned no playable video format');
  return { url: hd.url, height: hd.height, title: data.title || null };
}

async function getPipedVideoUrl(instance, videoId, fetchImpl, timeoutMs) {
  const res = await fetchImpl(`${instance}/streams/${encodeURIComponent(videoId)}`, {
    headers: { 'User-Agent': USER_AGENT, accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) throw new Error(`piped api HTTP ${res.status}`);
  const data = await res.json();
  const streams = Array.isArray(data.videoStreams) ? data.videoStreams : [];
  const candidates = rankFormatCandidates(streams, { muxedFlag: (f) => f.videoOnly === false });
  const hd = candidates.find((c) => c.height >= 1080) || candidates[0];
  if (!hd) throw new Error('piped api returned no playable video stream');
  return { url: hd.url, height: hd.height, title: data.title || null };
}

export function emptyStrategyStats() {
  return {
    yt_dlp: { attempts: 0, successes: 0, failures: 0 },
    invidious: { attempts: 0, successes: 0, failures: 0 },
    piped: { attempts: 0, successes: 0, failures: 0 }
  };
}

/**
 * Ordered YouTube download layer:
 *   A: direct yt-dlp (caller supplies ytDlpRunner)
 *   B: free public Invidious instances
 *   C: free public Piped instances
 * Each attempt is validated with ffprobe. Failed validation is a failed attempt, never a clip.
 */
export async function downloadYoutubeVideoWithStrategies({
  videoId,
  destPath,
  fetchImpl = fetch,
  ytDlpRunner,
  invidiousInstances = DEFAULT_INVIDIOUS_INSTANCES,
  pipedInstances = DEFAULT_PIPED_INSTANCES,
  timeoutMs = 20000,
  mediaTimeoutMs = 90000,
  minDurationSec = 1,
  maxBytes = DEFAULT_MAX_SOURCE_BYTES,
  maxInstancesPerStrategy = 5,
  strategyStats = null
} = {}) {
  if (!videoId) throw new Error('ERR_DOWNLOAD_NO_VIDEO_ID');
  const stats = strategyStats || emptyStrategyStats();
  for (const key of ['yt_dlp', 'invidious', 'piped']) if (!stats[key]) stats[key] = { attempts: 0, successes: 0, failures: 0 };
  const attempts = [];
  const recordFail = (strategy, instance, error) => {
    stats[strategy].attempts += 1;
    stats[strategy].failures += 1;
    const stderr = error?.stderr === undefined || error?.stderr === null ? '' : String(error.stderr);
    const message = `${String(error?.message || error)}${stderr ? ` | stderr: ${stderr}` : ''}`.slice(0, 3000);
    attempts.push({ strategy, instance: instance || null, ok: false, error: message });
    return fsp.rm(destPath, { force: true }).catch(() => {});
  };
  const recordSuccess = (strategy, instance, media) => {
    stats[strategy].attempts += 1;
    stats[strategy].successes += 1;
    attempts.push({ strategy, instance: instance || null, ok: true, media });
    return { ok: true, route: strategy, strategy, instance: instance || null, destPath, media, attempts, strategyStats: stats };
  };

  // Strategy A: direct yt-dlp (same command as before, supplied by caller).
  if (typeof ytDlpRunner === 'function') {
    try {
      if (typeof ytDlpRunner.clearOutput === 'function') await fsp.rm(destPath, { force: true }).catch(() => {});
      await ytDlpRunner(destPath);
      const media = validateDownloadedMediaFile(destPath, { minDurationSec });
      return await recordSuccess('yt_dlp', null, media);
    } catch (error) {
      await recordFail('yt_dlp', null, error);
    }
  }

  // Strategy B: free Invidious API instances.
  for (const instance of (invidiousInstances || []).slice(0, maxInstancesPerStrategy)) {
    try {
      const picked = await getInvidiousVideoUrl(instance, videoId, fetchImpl, timeoutMs);
      const dl = await downloadFileStream({ url: picked.url, destPath, maxBytes, fetchImpl, timeoutMs: mediaTimeoutMs });
      const media = validateDownloadedMediaFile(destPath, { minDurationSec });
      media.bytes = dl.bytes;
      media.source_url = picked.url;
      media.title = picked.title;
      return await recordSuccess('invidious', instance, media);
    } catch (error) {
      await recordFail('invidious', instance, error);
    }
  }

  // Strategy C: free Piped API instances.
  for (const instance of (pipedInstances || []).slice(0, maxInstancesPerStrategy)) {
    try {
      const picked = await getPipedVideoUrl(instance, videoId, fetchImpl, timeoutMs);
      const dl = await downloadFileStream({ url: picked.url, destPath, maxBytes, fetchImpl, timeoutMs: mediaTimeoutMs });
      const media = validateDownloadedMediaFile(destPath, { minDurationSec });
      media.bytes = dl.bytes;
      media.source_url = picked.url;
      media.title = picked.title;
      return await recordSuccess('piped', instance, media);
    } catch (error) {
      await recordFail('piped', instance, error);
    }
  }

  const err = new Error(`ERR_FREE_DOWNLOAD_ALL_STRATEGIES_FAILED: ${videoId}; ${attempts.map((a) => `${a.strategy}${a.instance ? `@${a.instance}` : ''}: ${a.error}`).join(' | ')}`);
  err.attempts = attempts;
  err.strategyStats = stats;
  throw err;
}
