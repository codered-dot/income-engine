import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { parseCliArgs } from '../os/core/cli-args.mjs';
import { TOPIC_CATALOG, classifyTextTopic, containsEntity, passesTopicTextPolicy, normalizeText } from './gates/topic-coherence.mjs';
import {
  assertSameDayPlatformTrend,
  matchPoolClipsToTrend,
  MIN_MATCHING_CANDIDATES,
  BLOCKED_SOURCE_STATUS
} from './trends/live-trend-subject-resolver.mjs';

export const CLIP_PROFILE = process.env.CODERED_CLIP_PROFILE === 'legacy_76' ? 'legacy_76' : 'viral_12';
export const SHORT_CLIP_COUNT = CLIP_PROFILE === 'legacy_76' ? 22 : 4;
export const LONG_CLIP_COUNT = CLIP_PROFILE === 'legacy_76' ? 54 : 8;
export const TOTAL_EPISODE_CLIPS = SHORT_CLIP_COUNT + LONG_CLIP_COUNT;
export const MIN_DHASH_HAMMING = 8;
export const TIEBREAK_DHASH_HAMMING = 10;
export const VOD_GAP_MIN_SEC = 2.0;
export const MAX_BROADCASTER_SHARE = 0.25;
export const MAX_CLIPS_PER_BROADCASTER = CLIP_PROFILE === 'legacy_76' ? 11 : 4;
export const MIN_DISTINCT_BROADCASTER_EPISODE = CLIP_PROFILE === 'legacy_76' ? 12 : 4;
export const MIN_CROP_AREA_RATIO = 0.65;
export const REQUIRED_READINESS_PLATFORMS = ['youtube', 'tiktok', 'rumble', 'odysee'];

export function hammingDistanceHex(hexA, hexB) {
  if (!hexA || !hexB || hexA.length !== 16 || hexB.length !== 16) return 0;
  const a = BigInt('0x' + hexA);
  const b = BigInt('0x' + hexB);
  let x = a ^ b;
  let count = 0;
  while (x > 0n) { count += Number(x & 1n); x >>= 1n; }
  return count;
}

export function computeDHash64FromGray9x8(pixels72) {
  if (!pixels72 || pixels72.length < 72) throw new Error('ERR_DHASH_NEED_9X8_GRAY_PIXELS');
  let bits = 0n;
  for (let row = 0; row < 8; row += 1) {
    const base = row * 9;
    for (let col = 0; col < 8; col += 1) bits = (bits << 1n) | (pixels72[base + col] > pixels72[base + col + 1] ? 1n : 0n);
  }
  return bits.toString(16).padStart(16, '0');
}

export function extractDHashAtTime(filePath, sec, cropExpr) {
  const vfParts = [];
  if (cropExpr) vfParts.push(cropExpr);
  vfParts.push('scale=9:8:flags=area,format=gray');
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(Math.max(0, sec)), '-i', filePath, '-frames:v', '1', '-vf', vfParts.join(','), '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1'], { maxBuffer: 1024 * 1024 });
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
      crop169 = { x: facecamRect.x > width / 2 ? 0 : Math.max(0, width - trimW), y: facecamRect.y > height / 2 ? 0 : Math.max(0, height - trimH), w: trimW, h: trimH };
    }
  }
  const crop916 = { x: safe916X, y: 0, w: maxW916, h: height };
  return {
    safe_crop_rect_16_9: crop169,
    safe_crop_rect_9_16: crop916,
    crop_area_ratio_16_9: Number(((crop169.w * crop169.h) / (width * height)).toFixed(4)),
    crop_area_ratio_9_16: Number(((crop916.w * crop916.h) / (maxW916 * height)).toFixed(4))
  };
}

function hasValidTriHashes(c) {
  return Boolean(c?.entry_dhash_hex?.length === 16 && c?.mid_dhash_hex?.length === 16 && c?.exit_dhash_hex?.length === 16);
}

// Missing entry/mid/exit tri-hashes are unknown (null), never distance 0.
// Callers must not invent a conflict or a pass from an absent hash.
export function triHashMeanDistance(a, b) {
  if (!hasValidTriHashes(a) || !hasValidTriHashes(b)) return null;
  return (hammingDistanceHex(a.entry_dhash_hex, b.entry_dhash_hex) + hammingDistanceHex(a.mid_dhash_hex, b.mid_dhash_hex) + hammingDistanceHex(a.exit_dhash_hex, b.exit_dhash_hex)) / 3;
}

export function clipsConflict(a, b) {
  if (a.clip_id === b.clip_id) return true;
  if (a.vod_id && b.vod_id && a.vod_id === b.vod_id) {
    const a0 = Number(a.vod_offset_s || 0), a1 = a0 + Number(a.duration_s || 10);
    const b0 = Number(b.vod_offset_s || 0), b1 = b0 + Number(b.duration_s || 10);
    if (Math.max(a0, b0) < Math.min(a1, b1) + VOD_GAP_MIN_SEC) return true;
  }
  if (a.keyframe_dhash_hex && b.keyframe_dhash_hex) {
    const d = hammingDistanceHex(a.keyframe_dhash_hex, b.keyframe_dhash_hex);
    if (d < MIN_DHASH_HAMMING) return true;
    if (d < TIEBREAK_DHASH_HAMMING) {
      if (a.vod_id && b.vod_id && a.vod_id === b.vod_id && Math.abs(Number(a.vod_offset_s || 0) - Number(b.vod_offset_s || 0)) < 15.0) return true;
      const m = triHashMeanDistance(a, b);
      if (m !== null && m < TIEBREAK_DHASH_HAMMING) return true;
    }
  }
  return false;
}

export function allocateDisjoint76(candidates, {
  retiredClipKeys = new Set(),
  shortCount = SHORT_CLIP_COUNT,
  longCount = LONG_CLIP_COUNT,
  maxPerBroadcaster = MAX_CLIPS_PER_BROADCASTER,
  minBroadcasters = MIN_DISTINCT_BROADCASTER_EPISODE
} = {}) {
  const totalRequired = shortCount + longCount;
  const clean = candidates.filter((c) => {
    const key = c.clip_key || c.clip_id;
    if (retiredClipKeys.has(key)) return false;
    if ((c.width || 0) < 1920 || (c.height || 0) < 1080) return false;
    if ((c.crop_area_ratio_16_9 ?? 1) < MIN_CROP_AREA_RATIO || (c.crop_area_ratio_9_16 ?? 1) < MIN_CROP_AREA_RATIO) return false;
    return true;
  });
  if (clean.length < totalRequired) throw new Error(`ERR_POOL_TOO_SMALL: ${clean.length} < ${totalRequired}`);

  const n = clean.length;
  const conflictSets = Array.from({ length: n }, () => new Set());
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      if (clipsConflict(clean[i], clean[j])) { conflictSets[i].add(j); conflictSets[j].add(i); }
    }
  }
  const broadcasterOf = (c) => String(c.broadcaster_id || c.creator || 'unknown');
  const byBroadcaster = new Map();
  for (let i = 0; i < n; i += 1) {
    const b = broadcasterOf(clean[i]);
    if (!byBroadcaster.has(b)) byBroadcaster.set(b, []);
    byBroadcaster.get(b).push(i);
  }
  for (const list of byBroadcaster.values()) list.sort((a, b) => conflictSets[a].size - conflictSets[b].size);
  const buckets = Array.from(byBroadcaster.values()).sort((a, b) => b.length - a.length);

  const selectedIdx = [];
  const selectedSet = new Set();
  const usedBroadcasters = new Map();
  const canPickIdx = (idx) => {
    if (selectedSet.has(idx)) return false;
    const b = broadcasterOf(clean[idx]);
    if ((usedBroadcasters.get(b) || 0) >= maxPerBroadcaster) return false;
    for (const sIdx of selectedIdx) if (conflictSets[idx].has(sIdx)) return false;
    return true;
  };

  let progress = true;
  const cursorByBucket = buckets.map(() => 0);
  while (selectedIdx.length < totalRequired && progress) {
    progress = false;
    for (let bi = 0; bi < buckets.length; bi += 1) {
      if (selectedIdx.length >= totalRequired) break;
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

  if (selectedIdx.length < totalRequired) {
    const blockedByExactlyOne = [];
    for (let i = 0; i < n; i += 1) {
      if (selectedSet.has(i)) continue;
      const b = broadcasterOf(clean[i]);
      if ((usedBroadcasters.get(b) || 0) >= maxPerBroadcaster) continue;
      const blockers = selectedIdx.filter((sIdx) => conflictSets[i].has(sIdx));
      if (blockers.length === 1) blockedByExactlyOne.push({ candIdx: i, blockerIdx: blockers[0] });
    }
    for (const { candIdx, blockerIdx } of blockedByExactlyOne) {
      if (selectedIdx.length >= totalRequired) break;
      const bOld = broadcasterOf(clean[blockerIdx]);
      const pos = selectedIdx.indexOf(blockerIdx);
      if (pos === -1) continue;
      selectedIdx.splice(pos, 1); selectedSet.delete(blockerIdx); usedBroadcasters.set(bOld, usedBroadcasters.get(bOld) - 1);
      const added = [];
      if (canPickIdx(candIdx)) {
        const b1 = broadcasterOf(clean[candIdx]);
        selectedIdx.push(candIdx); selectedSet.add(candIdx); usedBroadcasters.set(b1, (usedBroadcasters.get(b1) || 0) + 1); added.push(candIdx);
        for (let j = 0; j < n && selectedIdx.length < totalRequired; j += 1) {
          if (canPickIdx(j)) {
            const b2 = broadcasterOf(clean[j]);
            selectedIdx.push(j); selectedSet.add(j); usedBroadcasters.set(b2, (usedBroadcasters.get(b2) || 0) + 1); added.push(j);
            if (added.length >= 2) break;
          }
        }
      }
      if (added.length < 2) {
        for (const aIdx of added) {
          const ba = broadcasterOf(clean[aIdx]);
          selectedIdx.splice(selectedIdx.indexOf(aIdx), 1); selectedSet.delete(aIdx); usedBroadcasters.set(ba, usedBroadcasters.get(ba) - 1);
        }
        selectedIdx.splice(pos, 0, blockerIdx); selectedSet.add(blockerIdx); usedBroadcasters.set(bOld, (usedBroadcasters.get(bOld) || 0) + 1);
      }
    }
  }

  if (selectedIdx.length < totalRequired) throw new Error(`ERR_POOL_TOO_SMALL: ${selectedIdx.length} < ${totalRequired}`);
  const activeBroadcasters = Array.from(usedBroadcasters.values()).filter((v) => v > 0).length;
  if (activeBroadcasters < minBroadcasters) throw new Error(`ERR_BROADCASTER_DIVERSITY_LOW: ${activeBroadcasters} < ${minBroadcasters}`);
  const selected = selectedIdx.map((i) => clean[i]);
  return { short_clips: selected.slice(0, shortCount), long_clips: selected.slice(shortCount, totalRequired), all_clips: selected, distinct_broadcasters: activeBroadcasters };
}

export function clipPassesTopicCoherence(clip, subjOrSlug) {
  const subj = typeof subjOrSlug === 'string'
    ? { subject_slug: subjOrSlug, topic_entities: [subjOrSlug] }
    : (subjOrSlug || {});
  const text = [clip.source_title, clip.title, clip.attribution_text, ...(clip.topic_tags || [])].join(' ');
  const cat = TOPIC_CATALOG.find((t) => t.topic_slug === subj.subject_slug);
  if (cat && (cat.exclude_terms || []).some((ex) => containsEntity(text, ex))) return false;
  if (/\b(interview|podcast|lecture|keynote|panel|webinar|sermon|guitar|singing|song|music video|telomerase|biology|medical|foreign policy|trailer|teaser|promo|pegi|gcam|esrb|age rating|slideshow|presentation|chess\.js|pygame|tutorial|facecam|vlog)\b/i.test(text)) {
    return false;
  }
  const entities = subj.topic_entities?.length ? subj.topic_entities : (cat?.topic_entities || [subj.subject_name || subj.subject_slug]);
  const hits = entities.filter((e) => containsEntity(text, e));
  return hits.length >= 1;
}

function resolvePlatformTopicMaster({ briefing, platform, pb, todayUtc }) {
  const map = briefing?.platforms;
  const hasMapEntry = map && typeof map === 'object' && Object.prototype.hasOwnProperty.call(map, platform);
  if (hasMapEntry) {
    const entry = map[platform];
    const subjectName = typeof entry?.subject === 'string' ? entry.subject.trim() : '';
    const subjectSlug = typeof entry?.subject_slug === 'string' ? entry.subject_slug.trim() : '';
    if (!subjectName || !subjectSlug) {
      throw new Error(`ERR_NO_SAME_DAY_LIVE_TREND_${platform.toUpperCase()}: missing briefing or selected_subject`);
    }
    const pbSub = pb?.selected_subject || null;
    const pbMatches = Boolean(pbSub && pbSub.subject_slug === subjectSlug);
    const slugTokens = subjectSlug.toLowerCase().split('-').filter(Boolean);
    const entities = pbMatches && Array.isArray(pbSub.topic_entities) && pbSub.topic_entities.length
      ? pbSub.topic_entities
      : [...new Set([...slugTokens, subjectName.toLowerCase()])].filter(Boolean);
    const subj = {
      subject_id: (pbMatches && pbSub.subject_id) || `live:${platform}:${subjectSlug}`,
      subject_slug: subjectSlug,
      subject_name: subjectName,
      topic_entities: entities,
      normalized_keywords: (pbMatches && Array.isArray(pbSub.normalized_keywords) && pbSub.normalized_keywords.length) ? pbSub.normalized_keywords : entities,
      platform_angle: (pbMatches && pbSub.platform_angle) || `${subjectName} Raw Breakdown`,
      heat_score: (pbMatches && pbSub.heat_score) || Math.max(50, 100 - (Number(entry?.rank || 1) * 3))
    };
    let evidence = pbMatches && Array.isArray(pb?.evidence) ? pb.evidence.filter(Boolean) : [];
    if (!evidence.length) {
      const capturedAt = String(entry?.checked_at || entry?.captured_at_utc || briefing?.checked_at || briefing?.run_meta?.checked_at_utc || `${todayUtc}T00:00:00.000Z`);
      const urls = [entry?.evidence_url, entry?.source, ...(Array.isArray(pb?.evidence) ? pb.evidence.map((e) => e?.evidence_url) : [])]
        .filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u));
      if (urls.length) {
        evidence = [{
          platform, source_platform: platform,
          rank: Number(entry?.rank || 1),
          captured_date: capturedAt.slice(0, 10),
          captured_at_utc: capturedAt,
          subject_slug: subjectSlug, subject_name: subjectName,
          normalized_keywords: entities, evidence_url: urls[0]
        }];
      }
    }
    return { subj, evidence, pb, fromMap: true };
  }
  if (!pb || pb.upload_enabled === false || !pb.selected_subject) {
    throw new Error(`ERR_NO_SAME_DAY_LIVE_TREND_${platform.toUpperCase()}: missing briefing or selected_subject`);
  }
  return { subj: pb.selected_subject, evidence: pb.evidence || [], pb, fromMap: false };
}

function platformSkipInfo({ briefing, platform, pb }) {
  const map = briefing?.platforms;
  const hasMapEntry = map && typeof map === 'object' && Object.prototype.hasOwnProperty.call(map, platform);
  if (hasMapEntry) {
    const entry = map[platform] || {};
    const status = String(entry.status || '');
    const hasSubject = typeof entry.subject === 'string' && entry.subject.trim() && typeof entry.subject_slug === 'string' && entry.subject_slug.trim();
    if (status === BLOCKED_SOURCE_STATUS) {
      return {
        status,
        reason: entry.errorCode || entry.status_detail || `ERR_NO_HARVESTABLE_LIVE_TREND_${platform.toUpperCase()}`,
        errorCode: entry.errorCode || null,
        detail: entry.status_detail || null
      };
    }
    if (!hasSubject) {
      return {
        status: status || 'error',
        reason: entry.errorCode || `ERR_NO_SAME_DAY_LIVE_TREND_${platform.toUpperCase()}`,
        errorCode: entry.errorCode || null,
        detail: entry.status_detail || null
      };
    }
    return null;
  }
  if (!pb || pb.upload_enabled === false || !pb.selected_subject) {
    return {
      status: 'skipped',
      reason: pb?.errorCode || `ERR_NO_SAME_DAY_LIVE_TREND_${platform.toUpperCase()}`,
      errorCode: pb?.errorCode || null,
      detail: null
    };
  }
  return null;
}

export function allocatePerPlatformTopics({
  briefing,
  normalizedPool,
  retired = new Set(),
  dryRun = false,
  shortCount = SHORT_CLIP_COUNT,
  longCount = LONG_CLIP_COUNT,
  failClosed = true
}) {
  const usedGlobal = new Set(retired);
  const platformSpecs = [
    ['youtube', briefing?.platform_briefings?.youtube_long || briefing?.platform_briefings?.youtube_shorts],
    ['tiktok', briefing?.platform_briefings?.tiktok],
    ['rumble', briefing?.platform_briefings?.rumble],
    ['odysee', briefing?.platform_briefings?.odysee]
  ];
  const allocations = {};
  const skipped = {};
  const failures = [];
  const todayUtc = new Date().toISOString().slice(0, 10);

  for (const [platform, pb] of platformSpecs) {
    const skipInfo = platformSkipInfo({ briefing, platform, pb });
    if (skipInfo) {
      skipped[platform] = skipInfo;
      continue;
    }
    try {
    const master = resolvePlatformTopicMaster({ briefing, platform, pb, todayUtc });
    const subj = master.subj;
    const evidence = master.evidence;
    assertSameDayPlatformTrend(platform, { evidence, selected_subject: subj }, todayUtc);
    const topicSlug = subj.subject_slug;
    const entities = subj.topic_entities?.length
      ? subj.topic_entities
      : (subj.normalized_keywords?.length ? subj.normalized_keywords : [subj.subject_name]);

    let topicCandidates = matchPoolClipsToTrend(
      normalizedPool,
      { subject_slug: topicSlug, subject_name: subj.subject_name, normalized_keywords: entities },
      usedGlobal
    ).filter((c) => clipPassesTopicCoherence(c, subj));

    const need = shortCount + longCount;
    if (dryRun && topicCandidates.length < need) {
      topicCandidates = Array.from({ length: MIN_MATCHING_CANDIDATES }, (_, idx) => {
        const cid = `dry_${platform}_${topicSlug}_${String(idx + 1).padStart(3, '0')}`;
        const creatorIdx = (idx % 8) + 1;
        const crops = deriveSafeCropGeometry({ width: 1920, height: 1080 });
        return {
          clip_id: cid, clip_key: cid, broadcaster_id: `cc_${platform}_${creatorIdx}`, broadcaster_name: `CC ${subj.subject_name} Creator ${creatorIdx}`,
          vod_id: `vod_${platform}_${creatorIdx}`, vod_offset_s: idx * 30,
          topic_slug: topicSlug, topic_name: subj.subject_name, topic_tags: entities,
          title: `${subj.subject_name} Moment #${idx + 1}`, source_title: `${subj.subject_name} Raw 1080p #${idx + 1}`,
          duration_s: 26.0, width: 1920, height: 1080, fps: 60, view_count: 500 + idx, age_hours: 4.0,
          visual_audit_passed: true, speech_prob: 0,
          source_license: 'CC-BY-SA', attribution_text: `CC ${subj.subject_name} Creator ${creatorIdx} (https://archive.org/details/${cid}) - CC BY-SA 4.0`,
          motion_peak_sec: 8.2, audio_peak_sec: 8.0, ...crops,
          keyframe_dhash_hex: crypto.createHash('sha256').update(`dhash_${platform}_${topicSlug}_${idx}`).digest('hex').slice(0, 16)
        };
      });
    }

    if (!dryRun && topicCandidates.length < MIN_MATCHING_CANDIDATES) {
      throw new Error(`ERR_INSUFFICIENT_MATCHING_CLIPS_${platform.toUpperCase()}: ${topicCandidates.length} < ${MIN_MATCHING_CANDIDATES} for ${topicSlug}`);
    }

    const alloc = allocateDisjoint76(topicCandidates, {
      retiredClipKeys: usedGlobal,
      shortCount,
      longCount,
      minBroadcasters: MIN_DISTINCT_BROADCASTER_EPISODE,
      maxPerBroadcaster: MAX_CLIPS_PER_BROADCASTER
    });
    for (const c of alloc.all_clips) usedGlobal.add(c.clip_key || c.clip_id);
    allocations[platform] = {
      platform,
      topic: {
        topic_id: subj.subject_id || `live:${platform}:${topicSlug}`,
        topic_slug: topicSlug,
        topic_name: subj.subject_name,
        topic_entities: entities,
        platform_angle: subj.platform_angle || `${subj.subject_name} Raw Breakdown`,
        heat_score: subj.heat_score
      },
      platform_evidence: evidence,
      short_clips: alloc.short_clips,
      long_clips: alloc.long_clips,
      all_clips: alloc.all_clips,
      distinct_broadcasters: alloc.distinct_broadcasters
    };
    } catch (error) {
      if (!failClosed) throw error;
      const msg = String(error?.message || error);
      const code = (msg.match(/ERR_[A-Z0-9_]+/) || [`ERR_ALLOCATION_FAILED_${platform.toUpperCase()}`])[0];
      const failure = { platform, code, message: msg };
      failures.push(failure);
      skipped[platform] = {
        status: 'failed_underfloor',
        reason: code,
        errorCode: code,
        detail: msg
      };
    }
  }

  if (failures.length) {
    const err = new Error(failures[0].message);
    err.code = failures[0].code;
    err.failures = failures;
    err.allocations = allocations;
    err.skipped = skipped;
    throw err;
  }
  if (failClosed) {
    assertAllocationReadiness({ allocations, skipped, shortCount, longCount, todayUtc });
  }
  return { allocations, skipped, failures };
}

export function assertAllocationReadiness({
  allocations = {},
  skipped = {},
  shortCount = SHORT_CLIP_COUNT,
  longCount = LONG_CLIP_COUNT,
  todayUtc = new Date().toISOString().slice(0, 10)
}) {
  const required = ['youtube', 'tiktok', 'rumble', 'odysee'];
  let evaluated = 0;
  for (const [platform, info] of Object.entries(skipped || {})) {
    const reason = typeof info === 'string' ? info : (info?.reason || info?.errorCode || '');
    if (!String(reason || '').trim()) throw new Error(`ERR_SKIPPED_PLATFORM_REASON_MISSING_${platform.toUpperCase()}`);
  }
  for (const platform of required) {
    if (Object.prototype.hasOwnProperty.call(skipped || {}, platform)) continue;
    const alloc = allocations[platform];
    if (!alloc) throw new Error(`ERR_MISSING_PLATFORM_ALLOCATION_${platform.toUpperCase()}`);
    evaluated += 1;
    const shortClips = Array.isArray(alloc.short_clips) ? alloc.short_clips : [];
    const longClips = Array.isArray(alloc.long_clips) ? alloc.long_clips : [];
    const idOf = (c) => c?.clip_id || c?.clip_key || null;
    const shortIds = new Set(shortClips.map(idOf).filter(Boolean));
    const longIds = new Set(longClips.map(idOf).filter(Boolean));
    const uniqueTotal = new Set([...shortIds, ...longIds]);
    if (shortClips.length !== shortCount || shortIds.size !== shortCount || longClips.length !== longCount || longIds.size !== longCount || uniqueTotal.size !== shortCount + longCount) {
      throw new Error(`ERR_CLIP_COUNT_${platform.toUpperCase()}: short=${shortClips.length} unique_short=${shortIds.size} long=${longClips.length} unique_long=${longIds.size} unique_total=${uniqueTotal.size}`);
    }
    if (Number(alloc.distinct_broadcasters || 0) < MIN_DISTINCT_BROADCASTER_EPISODE) {
      throw new Error(`ERR_BROADCASTER_DIVERSITY_LOW_${platform.toUpperCase()}: ${alloc.distinct_broadcasters}`);
    }
    assertSameDayPlatformTrend(platform, { evidence: alloc.platform_evidence, selected_subject: { subject_slug: alloc.topic?.topic_slug } }, todayUtc);
  }
  if (evaluated === 0) {
    throw new Error('ERR_NO_SAME_DAY_LIVE_TREND_PLATFORMS: no platform resolved a same-day live trend');
  }
  return true;
}

export function normalizePoolClips(rawPool, provEntries = [], { filterByProvenance = false } = {}) {
  const clips = Array.isArray(rawPool) ? rawPool : (rawPool?.clips || []);
  const provMap = new Map((provEntries || []).map((r) => [r.clip_key, r]));
  return clips
    .filter((c) => !filterByProvenance || provMap.has(c.clip_key || c.clip_id))
    .map((c) => {
      const prov = provMap.get(c.clip_key || c.clip_id);
      const crops = (c.safe_crop_rect_16_9 && c.safe_crop_rect_9_16) ? {} : deriveSafeCropGeometry({ width: c.width || 1920, height: c.height || 1080, facecamRect: c.detected_facecam_rect });
      const rawText = [c.source_title, c.title, prov?.source_url, c.vod_id, prov?.attribution, c.attribution_text].join(' ');
      const inferred = (!c.topic_slug || c.topic_slug === 'unclassified') ? classifyTextTopic(rawText) : { topic_slug: c.topic_slug, topic_name: c.topic_name, hits: c.topic_tags || [] };
      return {
        clip_id: c.clip_id || c.clip_key,
        clip_key: c.clip_key || c.clip_id,
        broadcaster_id: c.broadcaster_id || prov?.creator || 'cc_creator',
        broadcaster_name: c.broadcaster_name || prov?.creator || 'CC Creator',
        vod_id: c.vod_id || prov?.source_url || '',
        vod_offset_s: Number(c.vod_offset_s || 0),
        local_path: c.local_path || null,
        topic_slug: inferred.topic_slug,
        topic_name: inferred.topic_name || c.topic_name || '',
        topic_tags: c.topic_tags || inferred.hits || [],
        source_title: c.source_title || c.title || prov?.attribution || c.clip_id,
        title: c.title || c.source_title || 'Verified Footage',
        duration_s: Number(c.duration_s || 12),
        visual_audit_passed: c.visual_audit_passed === true,
        speech_prob: Number(c.speech_prob ?? 0),
        width: Number(c.width || 1920),
        height: Number(c.height || 1080),
        fps: Number(c.fps || 60),
        source_license: prov?.license_basis || c.source_license || 'CC-BY-SA',
        attribution_text: prov?.attribution || c.attribution_text || 'CC BY-SA Footage',
        motion_peak_sec: Number(c.motion_peak_sec || 4.8),
        audio_peak_sec: Number(c.audio_peak_sec || 4.5),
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

  const buildRequest = ({ allocations = {}, skipped = {}, failures = [], status = 'ok', error = null }) => {
    const firstAlloc = Object.values(allocations)[0] || null;
    const perPlatformMap = briefing?.platforms || {};
    const rejectionStats = {};
    for (const [platform, entry] of Object.entries(perPlatformMap)) {
      rejectionStats[platform] = {
        status: entry?.status ?? null,
        errorCode: entry?.errorCode ?? null,
        subject: entry?.subject ?? null,
        subject_slug: entry?.subject_slug ?? null,
        chosen_entity: entry?.chosen_entity ?? null,
        chosen_entity_why: entry?.chosen_entity_why ?? null,
        rejection_stats: entry?.rejection_stats ?? null,
        download_attempts: entry?.download_attempts ?? null,
        candidates_found: entry?.candidates_found ?? null,
        candidate_counts_by_source: entry?.candidate_counts_by_source ?? null,
        download_strategy_stats: entry?.download_strategy_stats ?? null,
        entity_selection: entry?.entity_selection ?? null
      };
    }
    const errorMessage = error ? String(error?.message || error) : null;
    const errorCode = errorMessage ? ((errorMessage.match(/ERR_[A-Z0-9_]+/) || [null])[0]) : null;
    return {
      protocol_version: '2026.12.4',
      clip_profile: CLIP_PROFILE,
      briefing_summary: {
        episode_id: briefing?.run_meta?.episode_id || 'ep_dry_run',
        required_anti_template: briefing?.anti_template_fingerprint || { lut_id: 'high_contrast_cobalt', caption_palette_id: 'white_cyan_impact', synth_key: 'F_minor', synth_bpm: 132, hook_cut_pattern_id: 'countdown_flash_3cut' },
        status,
        error_code: errorCode,
        error_message: errorMessage,
        enabled_platforms: Object.keys(allocations),
        skipped_platforms: skipped,
        failed_platforms: failures,
        per_platform_map: perPlatformMap,
        rejection_stats: rejectionStats
      },
      constraints: {
        no_voice_over: true, no_narration: true, no_licensed_music: true, raw_gameplay_only: true,
        short_duration_s: 40.0, short_clip_count: SHORT_CLIP_COUNT, short_min_window_s: 0.95,
        long_duration_s: 576.0, long_clip_count: LONG_CLIP_COUNT, long_min_window_s: 1.6, long_chapter_count: 5,
        disjoint_clips_enforced: true, topic_coherence_required: true
      },
      platform_allocations: allocations,
      clip_pool: firstAlloc?.all_clips || [],
      dry_run_fixture_mode: Boolean(dryRun && firstAlloc?.all_clips?.[0]?.clip_id?.startsWith('dry_'))
    };
  };
  const writeRequest = async (req) => {
    if (!outPath) return;
    await fsp.mkdir(path.dirname(outPath), { recursive: true });
    await fsp.writeFile(outPath, JSON.stringify(req, null, 2) + '\n', 'utf8');
  };
  const fallbackSkipped = () => {
    const out = {};
    for (const platform of ['youtube', 'tiktok', 'rumble', 'odysee']) {
      const pb = platform === 'youtube'
        ? (briefing?.platform_briefings?.youtube_long || briefing?.platform_briefings?.youtube_shorts)
        : briefing?.platform_briefings?.[platform];
      const info = platformSkipInfo({ briefing, platform, pb });
      if (info) out[platform] = info;
    }
    return out;
  };

  try {
    if (!dryRun && provEntries.length < TOTAL_EPISODE_CLIPS) {
      throw new Error(`ERR_PROVENANCE_UNVERIFIED_POOL_TOO_SMALL: ${provEntries.length} < ${TOTAL_EPISODE_CLIPS}`);
    }

    const normalizedPool = normalizePoolClips(rawPool, provEntries, { filterByProvenance: !dryRun });

    const { allocations, skipped, failures = [] } = allocatePerPlatformTopics({ briefing, normalizedPool, retired, dryRun, failClosed: !dryRun });
    const req = buildRequest({ allocations, skipped, failures, status: 'ok', error: null });
    await writeRequest(req);
    return req;
  } catch (error) {
    const allocations = error?.allocations || {};
    const skipped = error?.skipped || fallbackSkipped();
    const failures = Array.isArray(error?.failures) && error.failures.length
      ? error.failures
      : [{ platform: null, code: ((String(error?.message || error).match(/ERR_[A-Z0-9_]+/) || [null])[0]), message: String(error?.message || error) }];
    const req = buildRequest({ allocations, skipped, failures, status: 'aborted', error });
    await writeRequest(req);
    throw error;
  }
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
  console.log(JSON.stringify({ ok: true, clip_profile: out.clip_profile, dry_run_fixture_mode: out.dry_run_fixture_mode, enabled_platforms: Object.keys(out.platform_allocations), skipped_platforms: out.briefing_summary.skipped_platforms }, null, 2));
}
