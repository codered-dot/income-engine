#!/usr/bin/env node
/**
 * Read-only diagnostics for brief 31.
 *
 * This script observes the same-day trend path, the pool matcher and the
 * YouTube rank-1 on-demand harvest. It writes only:
 *   stream/trends/diagnose-<day>.json
 *   stream/trends/REPORT-diagnose-<day>.md
 * It never writes the pool, the provenance registry, the reject cache or state.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkPlatformTrend, savedPlatformTerms } from '../../loop/platform-trend.mjs';
import {
  loadSameDayRankedTrends,
  matchPoolClipsToTrend,
  normalizeTrendRecord,
  MIN_MATCHING_CANDIDATES
} from './live-trend-subject-resolver.mjs';
import { clipPassesTopicCoherence, normalizePoolClips } from '../analyze-clips.mjs';
import { discoverCcSources } from '../provenance/collect-cc-clips.mjs';
import {
  downloadFileStream,
  cutSegment1080p,
  probeSourceStreams,
  verifyAndMeasureSegment,
  DEFAULT_MAX_SOURCE_BYTES
} from '../provenance/download-and-verify.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DEFAULT = path.resolve(HERE, '../..');
const PLATFORMS = ['youtube', 'tiktok', 'rumble', 'odysee'];
const KINDS = ['short', 'long'];
const USER_AGENT = 'CoderedVideoEngine/2.0 (https://github.com/codered-dot/income-engine; cc-harvester)';
const MAX_PER_CREATOR = 8;
const MAX_SEGMENTS_PER_SOURCE = 3;

function readJsonSafe(filePath, fallback = null) {
  try {
    return fs.existsSync(filePath) ? JSON.parse(fs.readFileSync(filePath, 'utf8')) : fallback;
  } catch {
    return fallback;
  }
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    out[key] = next && !next.startsWith('--') ? (i += 1, next) : true;
  }
  return out;
}

function deriveTerm(platform, rank, term, evidenceUrl, capturedAt) {
  const rec = normalizeTrendRecord({
    platform,
    rank,
    rawTitle: String(term || ''),
    evidenceUrl: evidenceUrl || null,
    capturedAt: capturedAt || new Date()
  });
  if (!rec) {
    return {
      rank,
      term: String(term || ''),
      normalized_keywords: [],
      subject_slug: null,
      subject_rejected: true,
      captured_at_utc: capturedAt instanceof Date ? capturedAt.toISOString() : String(capturedAt || ''),
      evidence_url: evidenceUrl || null
    };
  }
  return {
    rank,
    term: rec.raw_title,
    normalized_keywords: rec.normalized_keywords,
    subject_slug: rec.subject_slug,
    captured_at_utc: rec.captured_at_utc,
    evidence_url: rec.evidence_url
  };
}

function classifyRejectReason(errMsg) {
  const m = String(errMsg || '');
  if (m.includes('TALKING_HEAD_OR_FACE_DETECTED')) return 'visual_face';
  if (m.includes('STATIC_SLIDE_OR_TEXT_CARD')) return 'visual_static_slide';
  if (m.includes('UNIFORM_RATING_OR_SOLID_CARD')) return 'visual_solid_card';
  if (m.includes('DARK_OR_BLOWN_FRAME')) return 'visual_dark_or_blown';
  if (m.includes('STATIC_CORNER_LOGO_OR_LOWER_THIRD')) return 'visual_logo_or_ticker';
  if (m.includes('SPEECH_PROB_HIGH')) return 'audio_speech';
  if (m.includes('BELOW_1080P')) return 'below_1080p';
  if (m.includes('TOO_SHORT')) return 'too_short';
  if (m.includes('DHASH_COLLISION')) return 'dhash_dup';
  if (m.includes('EXCEEDS_SIZE_CAP')) return 'size_cap';
  return 'download_or_other';
}

function bump(obj, key, by = 1) {
  obj[key] = (obj[key] || 0) + by;
}

function readTodaySavedRecord(root, platform, day) {
  const filePath = path.join(root, 'stream/trends', `platform-${day}.json`);
  const data = readJsonSafe(filePath, null);
  const fileStamp = String(data?.checked_at || data?.captured_at_utc || data?.date || '').slice(0, 10);
  const pObj = data?.platforms?.[platform] || data?.[platform] || null;
  const pStamp = String(pObj?.checked_at || data?.checked_at || '').slice(0, 10);
  const exists = Boolean(data && fileStamp === day && pObj && pStamp === day);
  return {
    exists,
    path: path.relative(root, filePath),
    file_exists: Boolean(data),
    file_checked_at: data?.checked_at || null,
    file_stamp: fileStamp || null,
    captured_at: exists ? (pObj?.checked_at || data?.checked_at || null) : null,
    stale_or_other_day: Boolean(data && !exists),
    kinds: pObj?.kinds || null,
    terms: Array.isArray(pObj?.terms) ? pObj.terms : null,
    evidenceUrl: pObj?.evidenceUrl || null
  };
}

function readTodayChecks(root, platform, day) {
  const data = readJsonSafe(path.join(root, 'stream/trends/platform-checks.json'), null);
  const checks = Object.values(data?.checks || {})
    .filter((c) => c?.platform === platform && String(c?.checked_at || '').slice(0, 10) === day)
    .map((c) => ({
      kind: c.kind || null,
      checked_at: c.checked_at || null,
      ok: Boolean(c.ok),
      blocked: c.blocked || null,
      source: c.source || null,
      query: c.query || null,
      evidenceUrl: c.evidenceUrl || null,
      top: c.metrics?.top || null,
      terms: Array.isArray(c.terms) ? c.terms.slice(0, 20) : []
    }));
  return { path: 'stream/trends/platform-checks.json', today_count: checks.length, checks };
}

function termsFromSavedRecord(root, platform, day, saved) {
  const out = [];
  if (!saved.exists) return out;
  for (const kind of KINDS) {
    const k = saved.kinds?.[kind];
    const list = Array.isArray(k?.terms) ? k.terms : [];
    list.forEach((term, idx) => {
      out.push({
        kind,
        ...deriveTerm(platform, idx + 1, term, k?.evidenceUrl || saved.evidenceUrl, k?.checked_at || saved.captured_at)
      });
    });
  }
  if (!out.length && Array.isArray(saved.terms)) {
    saved.terms.forEach((term, idx) => {
      out.push({
        kind: 'platform',
        ...deriveTerm(platform, idx + 1, term, saved.evidenceUrl, saved.captured_at)
      });
    });
  }
  return out;
}

async function producerSnapshot(root, platform, day) {
  const kinds = {};
  const errors = [];
  for (const kind of KINDS) {
    const check = await checkPlatformTrend({
      platform,
      kind,
      game: 'trending',
      root,
      now: Date.now(),
      save: false
    });
    const saved = savedPlatformTerms(root, platform, kind, day);
    const topTerm = check?.metrics?.top?.title || null;
    kinds[kind] = {
      ok: Boolean(check.ok),
      blocked: check.blocked || null,
      source: check.source || null,
      query: check.query || null,
      checked_at: check.checked_at || null,
      evidenceUrl: check.evidenceUrl || null,
      liveUrl: check.liveUrl || null,
      top: check.metrics?.top || null,
      metrics: check.metrics
        ? {
            items: check.metrics.items,
            relevant: check.metrics.relevant,
            views: check.metrics.views,
            recent_24h: check.metrics.recent_24h
          }
        : null,
      fallback: Boolean(check.fallback),
      fallback_sources: check.fallback_sources || [],
      termHits: check.termHits,
      score: check.score,
      saved_terms: saved.terms,
      saved_terms_normalized: saved.terms.slice(0, 10).map((term) => deriveTerm(platform, 1, term, check.evidenceUrl, check.checked_at)),
      live_top_term: topTerm ? deriveTerm(platform, 1, topTerm, check.metrics?.top?.url || check.evidenceUrl, check.checked_at) : null
    };
    if (!check.ok) {
      errors.push({
        kind,
        stage: 'checkPlatformTrend/readLiveTrend',
        source: check.source || null,
        query: check.query || null,
        url: check.liveUrl || check.evidenceUrl || null,
        error: check.blocked || 'live reader returned ok=false'
      });
    }
  }
  return { kinds, errors };
}

async function diagnosePlatform({ root, platform, day, normalizedPool, rawPool }) {
  const saved = readTodaySavedRecord(root, platform, day);
  const checks = readTodayChecks(root, platform, day);
  const producer = await producerSnapshot(root, platform, day);

  let ranked = [];
  let resolverError = null;
  try {
    ranked = await loadSameDayRankedTrends({ platform, rootDir: root, todayUtc: day });
  } catch (error) {
    resolverError = String(error?.message || error);
  }

  const savedTerms = termsFromSavedRecord(root, platform, day, saved);
  const trendRows = ranked.slice(0, 10).map((trend) => {
    const matches = matchPoolClipsToTrend(normalizedPool, trend, new Set());
    const coherentMatches = matches.filter((clip) => clipPassesTopicCoherence(clip, trend));
    const creators = new Set(matches.map((clip) => clip.broadcaster_id || clip.broadcaster_name || clip.attribution_text || clip.clip_id));
    const topMatches = matches.slice(0, 5).map((clip) => ({
      clip_id: clip.clip_id || clip.clip_key || null,
      source_title: clip.source_title || clip.title || null,
      historical_topic_slug: clip.topic_slug || null
    }));
    let verdict;
    if (resolverError) verdict = `no same-day trend (${resolverError})`;
    else if (matches.length === 0) verdict = 'zero pool matches';
    else if (coherentMatches.length < MIN_MATCHING_CANDIDATES) verdict = `coherent ${coherentMatches.length} < ${MIN_MATCHING_CANDIDATES}`;
    else verdict = `coherent >= ${MIN_MATCHING_CANDIDATES}; allocation not tested`;
    return {
      rank: trend.rank,
      term: trend.raw_title,
      subject_slug: trend.subject_slug,
      captured_at_utc: trend.captured_at_utc,
      evidence_url: trend.evidence_url,
      normalized_keywords: trend.normalized_keywords,
      matched: matches.length,
      distinct_creators: creators.size,
      coherent: coherentMatches.length,
      top_matches: topMatches,
      verdict
    };
  });

  return {
    platform,
    today_record: saved,
    today_checks: checks,
    producer,
    saved_record_terms: savedTerms.slice(0, 10),
    resolver: {
      error: resolverError,
      ranked_count: ranked.length,
      ranked_trends: ranked.slice(0, 10).map((t) => ({
        rank: t.rank,
        term: t.raw_title,
        subject_slug: t.subject_slug,
        subject_name: t.subject_name,
        captured_at_utc: t.captured_at_utc,
        evidence_url: t.evidence_url,
        normalized_keywords: t.normalized_keywords
      }))
    },
    trend_rows: trendRows,
    pool_context: {
      pool_clips: rawPool?.clips?.length || 0,
      normalized_clips: normalizedPool.length,
      note: 'matched clips include historical topic_slug values; matching uses today trend keywords/entities'
    }
  };
}

async function dryHarvestYoutubeRank1({ root, trend, matchedCount, normalizedPool }) {
  const gameQuery = trend.normalized_keywords.slice(0, 4).join('|');
  const cliQueries = String(gameQuery).split(/[|;]/).map((s) => s.trim()).filter(Boolean);
  const budgetSec = Number(process.env.DIAGNOSE_HARVEST_BUDGET_SEC || 1200);
  const startedMs = Date.now();
  const budgetMs = budgetSec * 1000;
  const targetCount = 46;
  const segmentDurationSec = 26;
  const segmentStepSec = 42;
  const introSkipSec = 8;
  const outroMarginSec = 6;
  const minSegmentSec = 24.5;
  const maxSourceBytes = DEFAULT_MAX_SOURCE_BYTES;
  const maxTotalDownloadBytes = 2147483648;

  const rawPool = readJsonSafe(path.join(root, 'stream/pools/cc-verified-pool.json'), { clips: [] });
  const rawClips = Array.isArray(rawPool) ? rawPool : (rawPool.clips || []);
  const existingForTopic = rawClips.filter((c) => c.topic_slug === trend.subject_slug);
  const existingKeys = new Set();
  try {
    for (const line of fs.readFileSync(path.join(root, 'PROVENANCE_REGISTRY.jsonl'), 'utf8').split(/\r?\n/).filter(Boolean)) {
      existingKeys.add(JSON.parse(line).clip_key);
    }
  } catch {}
  const rejectCache = readJsonSafe(path.join(root, 'stream/pools/rejected-urls-cache.json'), {}) || {};
  const dhashes = existingForTopic.map((c) => c.keyframe_dhash_hex).filter(Boolean);
  const creatorCounts = new Map();
  for (const c of existingForTopic) creatorCounts.set(c.broadcaster_id || c.broadcaster_name, (creatorCounts.get(c.broadcaster_id || c.broadcaster_name) || 0) + 1);

  const tempDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'brief31-dry-harvest-'));
  const downloadDir = path.join(tempDir, 'downloads');
  await fsp.mkdir(downloadDir, { recursive: true });

  const seenSourceIds = new Set();
  const queryResults = [];
  const cleanClipIds = [];
  const totalRejections = {};
  const rejectExamples = [];
  let totalDownloadedBytes = 0;
  let cleanCount = 0;

  try {
    for (const query of cliQueries) {
      const qResult = {
        query,
        discovered_sources: 0,
        unique_new_sources: 0,
        duplicate_sources: 0,
        origin_platforms: {},
        new_clean_candidates: 0,
        clean_clip_ids: [],
        rejection_stats: {},
        reject_examples: [],
        stopped_by: null
      };
      if (cleanCount >= targetCount) {
        qResult.stopped_by = 'target_count_reached';
        queryResults.push(qResult);
        continue;
      }
      if ((Date.now() - startedMs) >= budgetMs) {
        qResult.stopped_by = 'time_budget';
        queryResults.push(qResult);
        continue;
      }

      let sources = [];
      try {
        sources = await discoverCcSources({
          gameQuery: query,
          topicSlug: trend.subject_slug,
          topicTerms: trend.normalized_keywords,
          targetVideos: 260,
          maxSourceBytes,
          enableYtDlp: false
        });
      } catch (error) {
        qResult.discovery_error = String(error?.message || error).slice(0, 300);
      }
      qResult.discovered_sources = sources.length;
      const uniqueSources = [];
      for (const src of sources) {
        if (seenSourceIds.has(src.source_id)) {
          qResult.duplicate_sources += 1;
          continue;
        }
        seenSourceIds.add(src.source_id);
        uniqueSources.push(src);
        bump(qResult.origin_platforms, src.origin_platform || 'unknown');
      }
      qResult.unique_new_sources = uniqueSources.length;

      for (const src of uniqueSources) {
        if (cleanCount >= targetCount) { qResult.stopped_by = 'target_count_reached'; break; }
        if (totalDownloadedBytes >= maxTotalDownloadBytes) { qResult.stopped_by = 'max_total_download_bytes'; break; }
        if ((Date.now() - startedMs) >= budgetMs) { qResult.stopped_by = 'time_budget'; break; }
        if ((creatorCounts.get(src.creator) || 0) >= MAX_PER_CREATOR) {
          bump(qResult.rejection_stats, 'creator_cap');
          bump(totalRejections, 'creator_cap');
          continue;
        }
        if (rejectCache[src.source_id]) {
          const reason = `reject_cache:${rejectCache[src.source_id].reason || 'cached'}`;
          bump(qResult.rejection_stats, reason);
          bump(totalRejections, reason);
          continue;
        }
        if (src.known_bytes && src.known_bytes > maxSourceBytes && !src.partial_download) {
          bump(qResult.rejection_stats, 'size_cap');
          bump(totalRejections, 'size_cap');
          continue;
        }

        const ext = src.media_url.toLowerCase().includes('.webm') ? '.webm' : '.mp4';
        const rawPath = path.join(downloadDir, `${src.source_id}_src${ext}`);
        try {
          if (src.partial_download) {
            const capSec = Math.min(Math.max(Number(src.duration_hint || 0), introSkipSec + segmentDurationSec + outroMarginSec), 180);
            execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-user_agent', USER_AGENT, '-t', String(capSec), '-i', src.media_url, '-c', 'copy', rawPath], { stdio: 'ignore', timeout: 180000 });
            totalDownloadedBytes += (await fsp.stat(rawPath)).size;
          } else {
            const dl = await downloadFileStream({ url: src.media_url, destPath: rawPath, maxBytes: maxSourceBytes });
            totalDownloadedBytes += dl.bytes;
          }

          const srcMeta = probeSourceStreams(rawPath);
          const dur = Number(srcMeta.duration_s || 0);
          if (srcMeta.width < 1920 || srcMeta.height < 1080 || dur < minSegmentSec) {
            const rKey = srcMeta.width < 1920 || srcMeta.height < 1080 ? 'below_1080p' : 'too_short';
            bump(qResult.rejection_stats, rKey);
            bump(totalRejections, rKey);
            continue;
          }

          let effectiveOutro = outroMarginSec;
          let effectiveIntro = introSkipSec;
          let effectiveSegDur = segmentDurationSec;
          if (dur < introSkipSec + segmentDurationSec + outroMarginSec) {
            effectiveOutro = dur >= 30 ? 1.5 : 0.3;
            effectiveIntro = Math.max(0, Math.min(introSkipSec, Number((dur - segmentDurationSec - effectiveOutro).toFixed(2))));
            effectiveSegDur = Math.min(segmentDurationSec, Number((dur - effectiveIntro - effectiveOutro).toFixed(2)));
          }
          const usableEnd = dur - effectiveOutro;
          if (usableEnd - effectiveIntro < minSegmentSec || effectiveSegDur < minSegmentSec) {
            bump(qResult.rejection_stats, 'too_short');
            bump(totalRejections, 'too_short');
            continue;
          }

          const maxSlices = Math.min(
            MAX_SEGMENTS_PER_SOURCE,
            MAX_PER_CREATOR,
            Math.floor((usableEnd - effectiveIntro - effectiveSegDur) / segmentStepSec) + 1
          );
          let passedFromThisSource = 0;
          for (let s = 0; s < Math.max(1, maxSlices) && cleanCount < targetCount; s += 1) {
            if ((creatorCounts.get(src.creator) || 0) >= MAX_PER_CREATOR) break;
            const clipKey = `${src.source_id}_seg${String(s + 1).padStart(2, '0')}`.replace(/[^A-Za-z0-9_.:-]/g, '_');
            if (existingKeys.has(clipKey)) continue;
            const startSec = Number((effectiveIntro + (s * segmentStepSec)).toFixed(2));
            const segPath = path.join(downloadDir, `${clipKey}.mp4`);
            try {
              cutSegment1080p({ srcPath: rawPath, outPath: segPath, startSec, durationSec: effectiveSegDur });
              const metrics = await verifyAndMeasureSegment({
                segPath,
                existingDHashes: dhashes,
                minDurationSec: minSegmentSec
              });
              cleanCount += 1;
              passedFromThisSource += 1;
              existingKeys.add(clipKey);
              dhashes.push(metrics.keyframe_dhash_hex);
              creatorCounts.set(src.creator, (creatorCounts.get(src.creator) || 0) + 1);
              cleanClipIds.push(clipKey);
              qResult.clean_clip_ids.push(clipKey);
              qResult.new_clean_candidates += 1;
            } catch (error) {
              const rKey = classifyRejectReason(error.message);
              bump(qResult.rejection_stats, rKey);
              bump(totalRejections, rKey);
              if (rejectExamples.length < 15) {
                rejectExamples.push({
                  clip_key: clipKey,
                  source_id: src.source_id,
                  reason: rKey,
                  error: String(error.message || '').slice(0, 180)
                });
              }
              if (qResult.reject_examples.length < 5) {
                qResult.reject_examples.push({
                  clip_key: clipKey,
                  reason: rKey,
                  error: String(error.message || '').slice(0, 180)
                });
              }
              if (s === 0 && passedFromThisSource === 0) break;
            } finally {
              await fsp.rm(segPath, { force: true }).catch(() => {});
            }
          }
        } catch (error) {
          const rKey = classifyRejectReason(error.message);
          bump(qResult.rejection_stats, rKey);
          bump(totalRejections, rKey);
          if (rejectExamples.length < 15) {
            rejectExamples.push({
              source_id: src.source_id,
              reason: rKey,
              error: String(error.message || '').slice(0, 180)
            });
          }
        } finally {
          await fsp.rm(rawPath, { force: true }).catch(() => {});
        }
      }
      queryResults.push(qResult);
      process.stderr.write(`[diagnose] harvest query "${query}": discovered=${qResult.discovered_sources}, unique=${qResult.unique_new_sources}, clean=${qResult.new_clean_candidates}, elapsed=${Math.round((Date.now() - startedMs) / 1000)}s\n`);
    }
  } finally {
    await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }

  return {
    method: 'dry run of the on-demand harvest path: discoverCcSources + download/cut/verifyAndMeasureSegment; temp files only; no pool, registry or reject-cache writes',
    platform: 'youtube',
    rank: 1,
    term: trend.raw_title,
    subject_slug: trend.subject_slug,
    subject_name: trend.subject_name,
    normalized_keywords: trend.normalized_keywords,
    game_query: gameQuery,
    queries: cliQueries,
    topic_slug: trend.subject_slug,
    topic_name: trend.subject_name,
    topic_terms: trend.normalized_keywords,
    target_count: targetCount,
    strict_target: false,
    segment_duration_sec: segmentDurationSec,
    segment_step_sec: segmentStepSec,
    intro_skip_sec: introSkipSec,
    outro_margin_sec: outroMarginSec,
    min_segment_sec: minSegmentSec,
    time_budget_sec: budgetSec,
    elapsed_sec: Number(((Date.now() - startedMs) / 1000).toFixed(1)),
    pool_written: false,
    registry_written: false,
    reject_cache_written: false,
    existing_pool_clips_matching_trend_by_keywords: matchedCount,
    existing_pool_clips_with_same_topic_slug: existingForTopic.length,
    total_new_clean_candidates: cleanCount,
    clean_clip_ids: cleanClipIds,
    total_rejection_stats: totalRejections,
    reject_examples: rejectExamples,
    per_query: queryResults
  };
}

function escapeMd(value) {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function renderReport(result) {
  const lines = [];
  lines.push(`# Live trend diagnostic — ${result.day}`);
  lines.push('');
  lines.push('Read-only report generated by `scripts/trends/diagnose-live-trends.mjs`. No gate, threshold or allocation logic was changed. Nothing was published.');
  lines.push('');
  lines.push(`Pool read: ${result.pool.clips} clips (${result.pool.normalized} normalized).`);
  lines.push('');
  for (const platform of PLATFORMS) {
    const p = result.platforms[platform];
    lines.push(`## ${platform}`);
    lines.push('');
    if (p.today_record.exists) {
      lines.push(`Today's record exists: \`${p.today_record.path}\`, captured_at \`${p.today_record.captured_at || 'unknown'}\`.`);
    } else {
      lines.push(`No record for today exists at \`${p.today_record.path}\`.`);
      if (p.today_record.file_exists) lines.push(`The file on disk is from another day (checked_at \`${p.today_record.file_checked_at || 'unknown'}\`).`);
    }
    const sourceErrors = [...p.producer.errors, ...(p.today_checks.checks.filter((c) => !c.ok).map((c) => ({ kind: c.kind, source: c.source, query: c.query, url: c.evidenceUrl, error: c.blocked })))];
    if (sourceErrors.length) {
      lines.push('');
      lines.push('Source fetch failures:');
      for (const e of sourceErrors) {
        lines.push(`- ${e.kind || 'check'}: ${e.source || 'unknown source'} — ${e.error || 'failed'}${e.query ? ` (query: \`${e.query}\`)` : ''}`);
      }
    }
    if (p.resolver.error) {
      lines.push('');
      lines.push(`Resolver error: \`${p.resolver.error}\`.`);
    }
    lines.push('');
    lines.push('| Rank | Term | Matched | Creators | Coherent | Verdict |');
    lines.push('|---:|---|---:|---:|---:|---|');
    if (!p.trend_rows.length) {
      lines.push(`| — | (no same-day trend term) | 0 | 0 | 0 | ${escapeMd(p.resolver.error || 'no trend')} |`);
    } else {
      for (const r of p.trend_rows) {
        lines.push(`| ${r.rank} | ${escapeMd(r.term)} | ${r.matched} | ${r.distinct_creators} | ${r.coherent} | ${escapeMd(r.verdict)} |`);
      }
    }
    lines.push('');
  }
  lines.push('## YouTube rank-1 dry harvest');
  lines.push('');
  const h = result.harvest_youtube_rank1;
  if (!h) {
    lines.push('Not run: no YouTube rank-1 trend.');
  } else {
    lines.push(`Term: **${escapeMd(h.term)}** (\`${h.subject_slug}\`).`);
    lines.push(`Harvest query: \`${h.game_query}\`. Budget: ${h.time_budget_sec}s; elapsed: ${h.elapsed_sec}s.`);
    lines.push(`New clean candidates: **${h.total_new_clean_candidates}**; existing pool clips with same topic_slug: ${h.existing_pool_clips_with_same_topic_slug}; pool matches by keywords: ${h.existing_pool_clips_matching_trend_by_keywords}.`);
    lines.push('');
    lines.push('| Query | Discovered sources | Unique new sources | New clean | Rejections | Stopped by |');
    lines.push('|---|---:|---:|---:|---|---|');
    for (const q of h.per_query) {
      const rej = Object.entries(q.rejection_stats || {}).map(([k, v]) => `${k}=${v}`).join(', ') || 'none';
      lines.push(`| ${escapeMd(q.query)} | ${q.discovered_sources} | ${q.unique_new_sources} | ${q.new_clean_candidates} | ${escapeMd(rej)} | ${escapeMd(q.stopped_by || 'sources exhausted')} |`);
    }
    lines.push('');
    lines.push('Total rejection reasons: ' + (Object.entries(h.total_rejection_stats || {}).map(([k, v]) => `${k}=${v}`).join(', ') || 'none') + '.');
    lines.push('Writes: dry mode only; pool, registry and reject cache were not written.');
  }
  lines.push('');
  return lines.join('\n');
}

async function main() {
  const flags = parseArgs(process.argv.slice(2));
  const root = path.resolve(String(flags.root || ROOT_DEFAULT));
  const day = String(flags.date || new Date().toISOString().slice(0, 10));
  const rawPool = readJsonSafe(path.join(root, 'stream/pools/cc-verified-pool.json'), { clips: [] });
  const normalizedPool = normalizePoolClips(rawPool);

  const platforms = {};
  for (const platform of PLATFORMS) {
    process.stderr.write(`[diagnose] platform ${platform}\n`);
    platforms[platform] = await diagnosePlatform({ root, platform, day, normalizedPool, rawPool });
  }

  let harvest = null;
  const yt = platforms.youtube;
  const ytTop = yt.trend_rows[0] || null;
  const ytRanked = yt.resolver.ranked_trends?.[0] || null;
  if (ytTop && ytRanked) {
    const trend = {
      ...ytRanked,
      raw_title: ytRanked.term,
      subject_name: ytRanked.subject_name || ytTop.term,
      normalized_keywords: ytRanked.normalized_keywords
    };
    harvest = await dryHarvestYoutubeRank1({ root, trend, matchedCount: ytTop.matched, normalizedPool });
  }

  const result = {
    generated_at_utc: new Date().toISOString(),
    day,
    read_only: true,
    publish_allowed: false,
    pool: { clips: rawPool?.clips?.length || 0, normalized: normalizedPool.length },
    platforms,
    harvest_youtube_rank1: harvest
  };

  const outDir = path.join(root, 'stream/trends');
  await fsp.mkdir(outDir, { recursive: true });
  const jsonPath = path.join(outDir, `diagnose-${day}.json`);
  const mdPath = path.join(outDir, `REPORT-diagnose-${day}.md`);
  await fsp.writeFile(jsonPath, JSON.stringify(result, null, 2) + '\n', 'utf8');
  await fsp.writeFile(mdPath, renderReport(result), 'utf8');
  process.stdout.write(JSON.stringify({ ok: true, json: path.relative(root, jsonPath), report: path.relative(root, mdPath) }) + '\n');
}

main().catch((error) => {
  process.stderr.write(String(error?.stack || error) + '\n');
  process.exitCode = 1;
});
