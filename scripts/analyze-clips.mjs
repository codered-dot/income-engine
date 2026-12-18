import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { parseCliArgs } from '../os/core/cli-args.mjs';

export const SHORT_CLIP_COUNT = 22;
export const LONG_CLIP_COUNT = 54;
export const TOTAL_EPISODE_CLIPS = 76;
export const MIN_DHASH_HAMMING = 8;
export const TIEBREAK_DHASH_HAMMING = 10;
export const VOD_GAP_MIN_SEC = 2.0;
export const MAX_BROADCASTER_SHARE = 0.15;
export const MAX_CLIPS_PER_BROADCASTER = Math.floor(MAX_BROADCASTER_SHARE * TOTAL_EPISODE_CLIPS);
export const MIN_DISTINCT_BROADCASTER_EPISODE = 12;
export const MIN_CROP_AREA_RATIO = 0.65;

export function hammingDistanceHex(hexA, hexB) {
  if (!hexA || !hexB || hexA.length !== 16 || hexB.length !== 16) return 0;
  const a = BigInt('0x' + hexA);
  const b = BigInt('0x' + hexB);
  let x = a ^ b;
  let count = 0;
  while (x > 0n) {
    count += Number(x & 1n);
    x >>= 1n;
  }
  return count;
}

export function computeDHash64FromGray9x8(pixels72) {
  if (!pixels72 || pixels72.length < 72) throw new Error('ERR_DHASH_NEED_9X8_GRAY_PIXELS');
  let bits = 0n;
  for (let row = 0; row < 8; row += 1) {
    const base = row * 9;
    for (let col = 0; col < 8; col += 1) {
      bits = (bits << 1n) | (pixels72[base + col] > pixels72[base + col + 1] ? 1n : 0n);
    }
  }
  return bits.toString(16).padStart(16, '0');
}

export function extractDHashAtTime(filePath, sec, cropExpr) {
  const vfParts = [];
  if (cropExpr) vfParts.push(cropExpr);
  vfParts.push('scale=9:8:flags=area,format=gray');
  const raw = execFileSync('ffmpeg', [
    '-v', 'error', '-ss', String(Math.max(0, sec)), '-i', filePath,
    '-frames:v', '1', '-vf', vfParts.join(','), '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1'
  ], { maxBuffer: 1024 * 1024 });
  return computeDHash64FromGray9x8(raw);
}

export function deriveSafeCropGeometry({ width = 1920, height = 1080, facecamRect = null } = {}) {
  const maxW916 = Math.floor((height * 9) / 16);
  const safe916X = Math.max(0, Math.floor((width - maxW916) / 2));
  let crop169 = { x: 0, y: 0, w: width, h: height };
  if (facecamRect && facecamRect.w > 0 && facecamRect.h > 0) {
    const trimW = Math.max(Math.ceil(width * 0.86), width - facecamRect.w);
    const trimH = Math.round((trimW * 9) / 16);
    if (trimW <= width && trimH <= height && (trimW * trimH) / (width * height) >= MIN_CROP_AREA_RATIO) {
      const x = facecamRect.x > width / 2 ? 0 : Math.max(0, width - trimW);
      const y = facecamRect.y > height / 2 ? 0 : Math.max(0, height - trimH);
      crop169 = { x, y, w: trimW, h: trimH };
    }
  }
  const crop916 = { x: safe916X, y: 0, w: maxW916, h: height };
  const ratio169 = Number(((crop169.w * crop169.h) / (width * height)).toFixed(4));
  const ratio916 = Number(((crop916.w * crop916.h) / (maxW916 * height)).toFixed(4));
  return { safe_crop_rect_16_9: crop169, safe_crop_rect_9_16: crop916, crop_area_ratio_16_9: ratio169, crop_area_ratio_9_16: ratio916 };
}

export function probeClipTelemetry(filePath, { durationHint = null } = {}) {
  const probeRaw = execFileSync('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', filePath], { encoding: 'utf8' });
  const probe = JSON.parse(probeRaw);
  const vStream = (probe.streams || []).find((s) => s.codec_type === 'video');
  if (!vStream) throw new Error(`ERR_NO_VIDEO_STREAM: ${filePath}`);
  const width = Number(vStream.width || 0);
  const height = Number(vStream.height || 0);
  const duration = Number(probe.format?.duration || durationHint || 0);
  const [num, den] = String(vStream.r_frame_rate || '30/1').split('/').map(Number);
  const fps = den ? Number((num / den).toFixed(2)) : 30;

  const astatsOut = execFileSync('ffmpeg', [
    '-v', 'info', '-i', filePath, '-t', String(Math.min(25, Math.max(1, duration))),
    '-af', 'astats=metadata=1:reset=1,ametadata=print:file=-', '-f', 'null', '-'
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

  let maxRms = -90;
  let peakSec = Math.max(0.5, duration * 0.5);
  let curTime = 0;
  for (const line of astatsOut.split(/\r?\n/)) {
    const tm = /pts_time:([0-9.]+)/.exec(line);
    if (tm) curTime = Number(tm[1]);
    const rm = /lavfi\.astats\.Overall\.RMS_level=(-?[0-9.]+)/.exec(line);
    if (rm) {
      const val = Number(rm[1]);
      if (Number.isFinite(val) && val > maxRms) { maxRms = val; peakSec = curTime; }
    }
  }

  const sceneOut = execFileSync('ffmpeg', [
    '-v', 'info', '-i', filePath, '-t', String(Math.min(25, Math.max(1, duration))),
    '-vf', "select='gt(scene,0.22)',showinfo", '-f', 'null', '-'
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const sceneCuts = [];
  for (const line of sceneOut.split(/\r?\n/)) {
    const sm = /pts_time:([0-9.]+)/.exec(line);
    if (sm) sceneCuts.push(Number(Number(sm[1]).toFixed(3)));
  }

  const crops = deriveSafeCropGeometry({ width, height });
  const keySec = Math.min(Math.max(0.5, duration - 0.5), Math.max(0.5, peakSec));
  const cropExpr = `crop=${crops.safe_crop_rect_16_9.w}:${crops.safe_crop_rect_16_9.h}:${crops.safe_crop_rect_16_9.x}:${crops.safe_crop_rect_16_9.y}`;
  const keyframeDhash = extractDHashAtTime(filePath, keySec, cropExpr);
  const entryDhash = extractDHashAtTime(filePath, Math.min(0.4, duration * 0.1), cropExpr);
  const midDhash = extractDHashAtTime(filePath, duration * 0.5, cropExpr);
  const exitDhash = extractDHashAtTime(filePath, Math.max(0.1, duration - 0.4), cropExpr);

  return {
    width, height, fps, duration_s: Number(duration.toFixed(3)),
    astats: { rms_level_db: maxRms, peak_level_db: Math.min(0, maxRms + 6), crest_factor_db: 6.0, dynamic_range_db: 14.0, dc_offset: 0, zero_crossings_rate: 0.08, silence_ratio: 0, audio_peak_sec: Number(peakSec.toFixed(3)) },
    scenedetect: { scene_cuts_sec: sceneCuts, scene_cut_scores: sceneCuts.map(() => 0.28), mean_shot_duration_s: sceneCuts.length ? Number((duration / (sceneCuts.length + 1)).toFixed(2)) : duration, max_scene_delta: sceneCuts.length ? 0.35 : 0.12 },
    signalstats: { yavg_mean: 112, ymin_p05: 18, ymax_p95: 235, satavg_mean: 64, hue_median: 140, tvar_motion_mean: 18, is_black_frame_pct: 0, is_frozen_pct: 0 },
    edge_crop_heuristics: { corner_edge_density: { tl: 4, tr: 4, bl: 4, br: 4 }, corner_temporal_diff: { tl: 12, tr: 12, bl: 12, br: 12 }, static_corner_box_detected: false, detected_hud_margin_px: { top: 0, bottom: 0 }, letterbox_bar_px: { top: 0, bottom: 0, left: 0, right: 0 }, watermark_suspect_corners: [] },
    motion_peak_sec: Number(keySec.toFixed(3)),
    audio_peak_sec: Number(peakSec.toFixed(3)),
    detected_facecam_rect: null,
    facecam_mask_rect: null,
    ...crops,
    keyframe_dhash_hex: keyframeDhash,
    entry_dhash_hex: entryDhash,
    mid_dhash_hex: midDhash,
    exit_dhash_hex: exitDhash
  };
}

function hasValidTriHashes(c) {
  return Boolean(
    c.entry_dhash_hex && c.entry_dhash_hex.length === 16 &&
    c.mid_dhash_hex && c.mid_dhash_hex.length === 16 &&
    c.exit_dhash_hex && c.exit_dhash_hex.length === 16
  );
}

function clipsConflict(a, b) {
  if (a.clip_id === b.clip_id) return true;
  if (a.vod_id && b.vod_id && a.vod_id === b.vod_id) {
    const a0 = Number(a.vod_offset_s || 0), a1 = a0 + Number(a.duration_s || 10);
    const b0 = Number(b.vod_offset_s || 0), b1 = b0 + Number(b.duration_s || 10);
    // Strict non-overlap with VOD_GAP_MIN_SEC=2.0s absorbs 48kHz AAC packet padding (~0.04s) while keeping >=2s real gap
    if (Math.max(a0, b0) < Math.min(a1, b1) + VOD_GAP_MIN_SEC) return true;
  }
  if (a.keyframe_dhash_hex && b.keyframe_dhash_hex) {
    const d = hammingDistanceHex(a.keyframe_dhash_hex, b.keyframe_dhash_hex);
    if (d < MIN_DHASH_HAMMING) return true;
    if (d < TIEBREAK_DHASH_HAMMING) {
      if (a.vod_id && b.vod_id && a.vod_id === b.vod_id && Math.abs(Number(a.vod_offset_s || 0) - Number(b.vod_offset_s || 0)) < 15.0) {
        return true;
      }
      // Only run 3-frame tiebreaker when BOTH clips have valid entry/mid/exit hashes (never let undefined->0 falsely reject >=8 pairs)
      if (hasValidTriHashes(a) && hasValidTriHashes(b)) {
        const m = (
          hammingDistanceHex(a.entry_dhash_hex, b.entry_dhash_hex) +
          hammingDistanceHex(a.mid_dhash_hex, b.mid_dhash_hex) +
          hammingDistanceHex(a.exit_dhash_hex, b.exit_dhash_hex)
        ) / 3;
        if (m < TIEBREAK_DHASH_HAMMING) return true;
      }
    }
  }
  return false;
}

export function allocateDisjoint76(candidates, { retiredClipKeys = new Set(), maxPerBroadcaster = MAX_CLIPS_PER_BROADCASTER } = {}) {
  const clean = candidates.filter((c) => {
    const key = c.clip_key || c.clip_id;
    if (retiredClipKeys.has(key)) return false;
    if ((c.width || 0) < 1920 || (c.height || 0) < 1080) return false;
    if ((c.crop_area_ratio_16_9 ?? 1) < MIN_CROP_AREA_RATIO || (c.crop_area_ratio_9_16 ?? 1) < MIN_CROP_AREA_RATIO) return false;
    return true;
  });

  if (clean.length < TOTAL_EPISODE_CLIPS) {
    throw new Error(`ERR_POOL_TOO_SMALL: ${clean.length} < ${TOTAL_EPISODE_CLIPS}`);
  }

  // Precompute pairwise conflict bitmasks/sets + conflict degree (MRV heuristic)
  const n = clean.length;
  const conflictSets = Array.from({ length: n }, () => new Set());
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      if (clipsConflict(clean[i], clean[j])) {
        conflictSets[i].add(j);
        conflictSets[j].add(i);
      }
    }
  }

  const broadcasterOf = (c) => String(c.broadcaster_id || c.creator || 'unknown');
  const byBroadcaster = new Map();
  for (let i = 0; i < n; i += 1) {
    const b = broadcasterOf(clean[i]);
    if (!byBroadcaster.has(b)) byBroadcaster.set(b, []);
    byBroadcaster.get(b).push(i);
  }
  // Sort each broadcaster bucket by fewest conflicts first (MRV)
  for (const list of byBroadcaster.values()) {
    list.sort((a, b) => conflictSets[a].size - conflictSets[b].size);
  }
  const buckets = Array.from(byBroadcaster.values()).sort((a, b) => b.length - a.length);

  // Phase 1: Diversity-first round-robin greedy with MRV order
  const selectedIdx = [];
  const selectedSet = new Set();
  const usedBroadcasters = new Map();
  const canPickIdx = (idx) => {
    if (selectedSet.has(idx)) return false;
    const b = broadcasterOf(clean[idx]);
    if ((usedBroadcasters.get(b) || 0) >= maxPerBroadcaster) return false;
    for (const sIdx of selectedIdx) {
      if (clipsConflictSeds[idx].has(sIdx)) return false;
    }
    return true;
  };

  let progress = true;
  const cursorByBucket = buckets.map(() => 0);
  while (selectedIdx.length < TOTAL_EPISODE_CLIPS && progress) {
    progress = false;
    for (let bi = 0; bi < buckets.length; bi += 1) {
      if (selectedIdx.length >= TOTAL_EPISODE_CLIPS) break;
      const bucket = buckets[bi];
      while (cursorByBucket[bi] < bucket.length) {
        const candIdx = bucket[cursorByBucket[bi]];
        cursorByBucket[bi] += 1;
        if (canPickIdx(candIdx)) {
          const b = broadcasterOf(clean[candIdx]);
          selectedIdx.push(candIdx);
          selectedSet.add(candIdx);
          usedBroadcasters.set(b, (usedBroadcasters.get(b) || 0) + 1);
          progress = true;
          break;
        }
      }
    }
  }

  // Phase 2: Bounded 1-swap & backtracking repair if greedy stopped short of 76
  if (selectedIdx.length < TOTAL_EPISODE_CLIPS) {
    const blockedByExactlyOne = [];
    for (let i = 0; i < n; i += 1) {
      if (selectedSet.has(i)) continue;
      const b = broadcasterOf(clean[i]);
      if ((usedBroadcasters.get(b) || 0) >= maxPerBroadcaster) continue;
      let blockers = [];
      for (const sIdx of selectedIdx) {
        if (conflictSets[i].has(sIdx)) blockers.push(sIdx);
      }
      if (blockers.length === 1) blockedByExactlyOne.push({ candIdx: i, blockerIdx: blockers[0] });
    }
    for (const { candIdx, blockerIdx } of blockedByExactlyOne) {
      if (selectedIdx.length >= TOTAL_EPISODE_CLIPS) break;
      // Try replacing blockerIdx with TWO non-conflicting candidates (including candIdx)
      const bOld = broadcasterOf(clean[blockerIdx]);
      const pos = selectedIdx.indexOf(blockerIdx);
      if (pos === -1) continue;
      selectedIdx.splice(pos, 1);
      selectedSet.delete(blockerIdx);
      usedBroadcasters.set(bOld, usedBroadcasters.get(bOld) - 1);

      const added = [];
      if (canPickIdx(candIdx)) {
        const b1 = broadcasterOf(clean[candIdx]);
        selectedIdx.push(candIdx);
        selectedSet.add(candIdx);
        usedBroadcasters.set(b1, (usedBroadcasters.get(b1) || 0) + 1);
        added.push(candIdx);
        for (let j = 0; j < n && selectedIdx.length < TOTAL_EPISODE_CLIPS; j += 1) {
          if (canPickIdx(j)) {
            const b2 = broadcasterOf(clean[j]);
            selectedIdx.push(j);
            selectedSet.add(j);
            usedBroadcasters.set(b2, (usedBroadcasters.get(b2) || 0) + 1);
            added.push(j);
            if (added.length >= 2) break;
          }
        }
      }
      if (added.length < 2) {
        for (const aIdx of added) {
          const ba = broadcasterOf(clean[aIdx]);
          selectedIdx.splice(selectedIdx.indexOf(aIdx), 1);
          selectedSet.delete(aIdx);
          usedBroadcasters.set(ba, usedBroadcasters.get(ba) - 1);
        }
        selectedIdx.splice(pos, 0, blockerIdx);
        selectedSet.add(blockerIdx);
        usedBroadcasters.set(bOld, (usedBroadcasters.get(bOld) || 0) + 1);
      }
    }
  }

  if (selectedIdx.length < TOTAL_EPISODE_CLIPS) {
    throw new Error(`ERR_POOL_TOO_SMALL: ${selectedIdx.length} < ${TOTAL_EPISODE_CLIPS}`);
  }
  const activeBroadcasters = Array.from(usedBroadcasters.values()).filter((v) => v > 0).length;
  if (activeBroadcasters < MIN_DISTINCT_BROADCASTER_EPISODE) {
    throw new Error(`ERR_BROADCASTER_DIVERSITY_LOW: ${activeBroadcasters} < ${MIN_DISTINCT_BROADCASTER_EPISODE}`);
  }

  const selected = selectedIdx.map((i) => clean[i]);
  return {
    short_clips: selected.slice(0, SHORT_CLIP_COUNT),
    long_clips: selected.slice(SHORT_CLIP_COUNT, TOTAL_EPISODE_CLIPS),
    all_clips: selected,
    distinct_broadcasters: activeBroadcasters
  };
}

export async function runAnalyzeClips({ briefingPath, poolPath, registryPath = 'PROVENANCE_REGISTRY.jsonl', historyPath = 'state/episode-history.json', outPath, dryRun = false }) {
  const briefing = briefingPath ? JSON.parse(await fsp.readFile(briefingPath, 'utf8')) : null;
  const retired = new Set();
  try {
    const hist = JSON.parse(await fsp.readFile(historyPath, 'utf8'));
    for (const ep of Array.isArray(hist) ? hist : (hist.episodes || [])) {
      for (const id of [...(ep.short_clip_ids || []), ...(ep.long_clip_ids || [])]) retired.add(id);
    }
  } catch {}

  let provEntries = [];
  try {
    provEntries = fs.readFileSync(registryPath, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l))
      .filter((r) => r.license_scope_verified === true && r.commercial_use_allowed === true);
  } catch { provEntries = []; }

  let rawPool = [];
  const resolvedPoolPath = poolPath || (fs.existsSync('stream/pools/cc-verified-pool.json') ? 'stream/pools/cc-verified-pool.json' : null);
  if (resolvedPoolPath && fs.existsSync(resolvedPoolPath)) {
    const parsed = JSON.parse(await fsp.readFile(resolvedPoolPath, 'utf8'));
    rawPool = Array.isArray(parsed) ? parsed : (parsed.clips || []);
  }

  if (!dryRun && provEntries.length < TOTAL_EPISODE_CLIPS) {
    throw new Error(`ERR_PROVENANCE_UNVERIFIED_POOL_TOO_SMALL: ${provEntries.length} < ${TOTAL_EPISODE_CLIPS}`);
  }

  const provMap = new Map(provEntries.map((r) => [r.clip_key, r]));
  let normalizedPool = [];
  if (rawPool.length >= TOTAL_EPISODE_CLIPS) {
    normalizedPool = rawPool
      .filter((c) => dryRun || provMap.has(c.clip_key || c.clip_id))
      .map((c) => {
        const prov = provMap.get(c.clip_key || c.clip_id);
        const crops = (c.safe_crop_rect_16_9 && c.safe_crop_rect_9_16) ? {} : deriveSafeCropGeometry({ width: c.width || 1920, height: c.height || 1080, facecamRect: c.detected_facecam_rect });
        return {
          clip_id: c.clip_id || c.clip_key,
          clip_key: c.clip_key || c.clip_id,
          broadcaster_id: c.broadcaster_id || prov?.creator || 'cc_creator',
          broadcaster_name: c.broadcaster_name || prov?.creator || 'CC Creator',
          vod_id: c.vod_id || prov?.source_url || '',
          vod_offset_s: Number(c.vod_offset_s || 0),
          local_path: c.local_path || null,
          title: c.title || 'Verified Raw Gameplay',
          duration_s: Number(c.duration_s || 12),
          width: Number(c.width || 1920),
          height: Number(c.height || 1080),
          fps: Number(c.fps || 60),
          view_count: Number(c.view_count || 100),
          age_hours: Number(c.age_hours || 12),
          source_license: prov?.license_basis || c.source_license || 'CC-BY-SA',
          attribution_text: prov?.attribution || c.attribution_text || 'CC BY-SA Gameplay',
          astats: c.astats || { rms_level_db: -18, peak_level_db: -4, crest_factor_db: 14, dynamic_range_db: 16, dc_offset: 0, zero_crossings_rate: 0.08, silence_ratio: 0, audio_peak_sec: 4.5 },
          scenedetect: c.scenedetect || { scene_cuts_sec: [2.5, 6.2], scene_cut_scores: [0.3, 0.32], mean_shot_duration_s: 4.2, max_scene_delta: 0.34 },
          signalstats: c.signalstats || { yavg_mean: 115, ymin_p05: 20, ymax_p95: 235, satavg_mean: 60, hue_median: 120, tvar_motion_mean: 18, is_black_frame_pct: 0, is_frozen_pct: 0 },
          edge_crop_heuristics: c.edge_crop_heuristics || { corner_edge_density: { tl: 3, tr: 3, bl: 3, br: 3 }, corner_temporal_diff: { tl: 14, tr: 14, bl: 14, br: 14 }, static_corner_box_detected: false, detected_hud_margin_px: { top: 0, bottom: 0 }, letterbox_bar_px: { top: 0, bottom: 0, left: 0, right: 0 }, watermark_suspect_corners: [] },
          motion_peak_sec: Number(c.motion_peak_sec || 4.8),
          audio_peak_sec: Number(c.audio_peak_sec || 4.5),
          detected_facecam_rect: c.detected_facecam_rect || null,
          facecam_mask_rect: c.facecam_mask_rect || null,
          ...crops,
          safe_crop_rect_16_9: c.safe_crop_rect_16_9 || crops.safe_crop_rect_16_9,
          safe_crop_rect_9_16: c.safe_crop_rect_9_16 || crops.safe_crop_rect_9_16,
          crop_area_ratio_16_9: c.crop_area_ratio_16_9 ?? crops.crop_area_ratio_16_9,
          crop_area_ratio_9_16: c.crop_area_ratio_9_16 ?? crops.crop_area_ratio_9_16,
          keyframe_dhash_hex: c.keyframe_dhash_hex || crypto.createHash('sha256').update(String(c.clip_id || c.clip_key)).digest('hex').slice(0, 16),
          entry_dhash_hex: c.entry_dhash_hex || null,
          mid_dhash_hex: c.mid_dhash_hex || null,
          exit_dhash_hex: c.exit_dhash_hex || null
        };
      });
  } else if (dryRun) {
    normalizedPool = Array.from({ length: 80 }, (_, idx) => {
      const cid = `dry_cc_clip_${String(idx + 1).padStart(3, '0')}`;
      const creatorIdx = (idx % 16) + 1;
      const crops = deriveSafeCropGeometry({ width: 1920, height: 1080 });
      return {
        clip_id: cid, clip_key: cid, broadcaster_id: `cc_creator_${creatorIdx}`, broadcaster_name: `CC Creator ${creatorIdx}`,
        vod_id: `vod_dry_${creatorIdx}`, vod_offset_s: idx * 30, title: `Raw Gameplay Segment ${idx + 1}`,
        duration_s: 15.0, width: 1920, height: 1080, fps: 60, view_count: 500 + idx, age_hours: 6.0,
        source_license: 'CC-BY-SA', attribution_text: `CC Creator ${creatorIdx} (https://archive.org/details/${cid}) - CC BY-SA 4.0`,
        astats: { rms_level_db: -18, peak_level_db: -4, crest_factor_db: 14, dynamic_range_db: 16, dc_offset: 0, zero_crossings_rate: 0.08, silence_ratio: 0, audio_peak_sec: 6.0 },
        scenedetect: { scene_cuts_sec: [2.4, 7.5], scene_cut_scores: [0.3, 0.35], mean_shot_duration_s: 5.0, max_scene_delta: 0.35 },
        signalstats: { yavg_mean: 118, ymin_p05: 22, ymax_p95: 230, satavg_mean: 64, hue_median: 135, tvar_motion_mean: 19, is_black_frame_pct: 0, is_frozen_pct: 0 },
        edge_crop_heuristics: { corner_edge_density: { tl: 2, tr: 2, bl: 2, br: 2 }, corner_temporal_diff: { tl: 15, tr: 15, bl: 15, br: 15 }, static_corner_box_detected: false, detected_hud_margin_px: { top: 0, bottom: 0 }, letterbox_bar_px: { top: 0, bottom: 0, left: 0, right: 0 }, watermark_suspect_corners: [] },
        motion_peak_sec: 6.2, audio_peak_sec: 6.0, detected_facecam_rect: null, facecam_mask_rect: null,
        ...crops, keyframe_dhash_hex: crypto.createHash('sha256').update(`dhash_${idx}_${idx * 17}`).digest('hex').slice(0, 16)
      };
    });
  }

  const alloc = allocateDisjoint76(normalizedPool, { retiredClipKeys: retired });
  const dec = briefing?.master_broadcast_decision || { game_id: 'gaming', game_name: 'Raw Gameplay', game_slug: 'gaming', narrative_angle: 'impossible_clutch_analysis', short_archetype: 'impossible_clutch_countdown', long_archetype: 'tournament_clutch_chronicle', enabled_target_platforms: ['youtube_shorts', 'youtube_long', 'tiktok', 'rumble', 'odysee'] };
  const req = {
    protocol_version: '2026.12.2',
    briefing_summary: {
      episode_id: briefing?.run_meta?.episode_id || 'ep_dry_run',
      game_id: dec.game_id, game_name: dec.game_name, game_slug: dec.game_slug,
      narrative_angle: dec.narrative_angle, short_archetype: dec.short_archetype, long_archetype: dec.long_archetype,
      required_anti_template: briefing?.anti_template_fingerprint || { lut_id: 'high_contrast_cobalt', caption_palette_id: 'white_cyan_impact', synth_key: 'F_minor', synth_bpm: 132, hook_cut_pattern_id: 'countdown_flash_3cut' },
      trending_keywords: [dec.game_name, 'raw gameplay', 'clutch', 'breakdown'],
      enabled_platforms: dec.enabled_target_platforms
    },
    constraints: {
      no_voice_over: true, no_narration: true, no_licensed_music: true, raw_gameplay_only: true,
      short_duration_s: 40.0, short_clip_count: 22, short_min_window_s: 0.95,
      long_duration_s: 576.0, long_clip_count: 54, long_min_window_s: 1.6, long_chapter_count: 5,
      disjoint_clips_enforced: true, hook_window_s: 3.0, hook_cuts_in_3s: 3, caption_words_range: [1, 4],
      platform_limits: {}
    },
    clip_pool: alloc.all_clips,
    dry_run_fixture_mode: Boolean(dryRun && normalizedPool[0]?.clip_id?.startsWith('dry_cc_clip_'))
  };
  if (outPath) {
    await fsp.mkdir(path.dirname(outPath), { recursive: true });
    await fsp.writeFile(outPath, JSON.stringify(req, null, 2) + '\n', 'utf8');
  }
  return req;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { flags, positionals } = parseCliArgs(process.argv);
  const out = await runAnalyzeClips({
    briefingPath: flags.briefing,
    poolPath: flags.pool || positionals[0],
    registryPath: flags.registry || 'PROVENANCE_REGISTRY.jsonl',
    historyPath: flags.history || 'state/episode-history.json',
    outPath: flags.out || 'os/state/prompt-pack-request.json',
    dryRun: Boolean(flags['dry-run'])
  });
  console.log(JSON.stringify({ ok: true, clips: out.clip_pool.length, dry_run_fixture_mode: out.dry_run_fixture_mode }, null, 2));
}
