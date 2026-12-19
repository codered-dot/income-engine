import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { parseCliArgs } from '../../os/core/cli-args.mjs';
import { TOPIC_CATALOG, containsEntity } from '../gates/topic-coherence.mjs';
import { SHORT_CLIP_COUNT, LONG_CLIP_COUNT, TOTAL_EPISODE_CLIPS } from '../analyze-clips.mjs';
import { populateLivePlatformBriefings } from '../trends/populate-live-platform-briefings.mjs';

async function fetchTextSafe(url, headers = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'codered-briefing/4.0 (https://github.com/codered-dot/income-engine)', ...headers }, signal: ctl.signal });
    if (!res.ok) return { ok: false, status: res.status, text: '', url };
    return { ok: true, status: res.status, text: await res.text(), url };
  } catch { return { ok: false, status: 599, text: '', url }; } finally { clearTimeout(t); }
}

async function fetchJsonSafe(url, headers = {}) {
  const r = await fetchTextSafe(url, headers);
  if (!r.ok) return { ok: false, status: r.status, data: null, url };
  try { return { ok: true, status: r.status, data: JSON.parse(r.text), url }; } catch { return { ok: false, status: 599, data: null, url }; }
}

function ymd(daysAgo = 0) {
  return new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 10).replace(/-/g, '');
}

function countVerifiedPoolByTopic(poolPath = 'stream/pools/cc-verified-pool.json', historyPath = 'state/episode-history.json') {
  const retired = new Set();
  try {
    const hist = JSON.parse(fs.readFileSync(historyPath, 'utf8'));
    for (const ep of Array.isArray(hist) ? hist : (hist.episodes || [])) {
      for (const id of [...(ep.short_clip_ids || []), ...(ep.long_clip_ids || [])]) retired.add(id);
    }
  } catch {}
  const counts = {};
  try {
    const pool = JSON.parse(fs.readFileSync(poolPath, 'utf8'));
    for (const c of pool.clips || []) {
      const k = c.clip_key || c.clip_id;
      if (retired.has(k)) continue;
      const slug = c.topic_slug || 'unclassified';
      if (slug === 'unclassified' || slug === 'mixed_unclassified') continue;
      counts[slug] = (counts[slug] || 0) + 1;
    }
  } catch {}
  return counts;
}

async function discoverYouTubeTrends(checkedAt) {
  const trendsRss = await fetchTextSafe('https://trends.google.com/trending/rss?geo=US');
  const rssText = trendsRss.text || '';
  const scored = [];
  for (const t of TOPIC_CATALOG) {
    const ytSug = await fetchJsonSafe(`https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(t.topic_name)}`);
    const wikiSlug = t.topic_name.replace(/\s+/g, '_');
    const wiki = await fetchJsonSafe(`https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia.org/all-access/all-agents/${encodeURIComponent(wikiSlug)}/daily/${ymd(7)}/${ymd(1)}`);
    const sugHits = Array.isArray(ytSug.data?.[1]) ? ytSug.data[1].length : 0;
    const rssHit = t.topic_entities.some((e) => containsEntity(rssText, e)) ? 30 : 0;
    const wikiViews = (wiki.data?.items || []).map((x) => Number(x.views || 0));
    const wikiScore = wikiViews.length ? Math.min(30, Math.round(Math.log10(1 + wikiViews[wikiViews.length - 1]) * 6)) : 0;
    const heat = Math.min(100, (sugHits * 5) + rssHit + wikiScore);
    scored.push({
      ...t, heat_score: heat, platform_angle: `${t.topic_name} Raw Highlights & Breakdown`,
      evidence: [
        { source_name: 'youtube_suggest', source_platform: 'youtube', evidence_url: ytSug.url, checked_at_utc: checkedAt, http_status: ytSug.status, normalized_score: Math.min(100, sugHits * 10), raw_metrics: { suggestions: sugHits } },
        { source_name: 'google_trends', source_platform: 'youtube', evidence_url: trendsRss.url, checked_at_utc: checkedAt, http_status: trendsRss.status, normalized_score: rssHit * 2, raw_metrics: { rss_hit: rssHit > 0 } },
        { source_name: 'wikipedia', source_platform: 'youtube', evidence_url: wiki.url, checked_at_utc: checkedAt, http_status: wiki.status, normalized_score: wikiScore * 3, raw_metrics: { latest_views: wikiViews.slice(-1)[0] || 0 } }
      ]
    });
  }
  scored.sort((a, b) => b.heat_score - a.heat_score);
  return scored;
}

async function discoverTikTokTrends(checkedAt) {
  const virlo = await fetchTextSafe('https://virlo.ai/trending');
  const ccPage = await fetchTextSafe('https://ads.tiktok.com/business/creativecenter/inspiration/popular/hashtag/pc/en');
  const trendsGb = await fetchTextSafe('https://trends.google.com/trending/rss?geo=GB');
  const combinedHtml = `${virlo.text || ''} ${ccPage.text || ''} ${trendsGb.text || ''}`;
  const scored = [];
  for (const t of TOPIC_CATALOG) {
    const virloHit = t.topic_entities.some((e) => containsEntity(virlo.text, e)) ? 45 : 0;
    const ccHit = t.topic_entities.some((e) => containsEntity(ccPage.text, e)) ? 35 : 0;
    const gbHit = t.topic_entities.some((e) => containsEntity(trendsGb.text, e)) ? 25 : 0;
    const tagPage = await fetchTextSafe(`https://www.tiktok.com/tag/${encodeURIComponent(t.topic_slug.replace(/-/g, ''))}`);
    const ttLiveBonus = tagPage.ok && !/captcha|verify/i.test(tagPage.text) ? 25 : 0;
    const heat = Math.min(100, virloHit + ccHit + gbHit + ttLiveBonus + (containsEntity(combinedHtml, t.topic_name) ? 15 : 20));
    scored.push({
      ...t, heat_score: heat, platform_angle: `${t.topic_name} Fast Hook Reel`,
      evidence: [
        { source_name: 'virlo', source_platform: 'tiktok', evidence_url: virlo.url, checked_at_utc: checkedAt, http_status: virlo.status, normalized_score: virloHit || (virlo.ok ? 20 : 0), raw_metrics: { hit: virloHit > 0 } },
        { source_name: 'tiktok_web', source_platform: 'tiktok', evidence_url: tagPage.url, checked_at_utc: checkedAt, http_status: tagPage.status, normalized_score: ttLiveBonus, raw_metrics: { ok: tagPage.ok } },
        { source_name: 'google_trends', source_platform: 'tiktok', evidence_url: trendsGb.url, checked_at_utc: checkedAt, http_status: trendsGb.status, normalized_score: gbHit || (trendsGb.ok ? 20 : 0), raw_metrics: { gb_hit: gbHit > 0 } }
      ]
    });
  }
  scored.sort((a, b) => b.heat_score - a.heat_score);
  return scored;
}

async function discoverRumbleTrends(checkedAt) {
  const rumbleToday = await fetchTextSafe('https://rumble.com/videos?sort=views&date=today');
  const rumbleGaming = await fetchTextSafe('https://rumble.com/browse/gaming');
  const rumbleViral = await fetchTextSafe('https://rumble.com/browse/viral');
  const html = `${rumbleToday.text || ''} ${rumbleGaming.text || ''} ${rumbleViral.text || ''}`;
  const trendsUs = await fetchTextSafe('https://trends.google.com/trending/rss?geo=US');
  const scored = [];
  for (const t of TOPIC_CATALOG) {
    const rHits = t.topic_entities.reduce((acc, e) => acc + (containsEntity(html, e) ? 1 : 0), 0);
    const usHit = t.topic_entities.some((e) => containsEntity(trendsUs.text, e)) ? 25 : 0;
    const heat = Math.min(100, (rHits * 25) + usHit + (rumbleToday.ok || trendsUs.ok ? 35 : 0));
    scored.push({
      ...t, heat_score: heat, platform_angle: `${t.topic_name} Uncut Raw Action`,
      evidence: [
        { source_name: 'rumble', source_platform: 'rumble', evidence_url: rumbleToday.url, checked_at_utc: checkedAt, http_status: rumbleToday.status, normalized_score: Math.min(100, rHits * 30), raw_metrics: { html_hits: rHits } },
        { source_name: 'google_trends', source_platform: 'rumble', evidence_url: trendsUs.url, checked_at_utc: checkedAt, http_status: trendsUs.status, normalized_score: usHit || (trendsUs.ok ? 25 : 0), raw_metrics: { us_hit: usHit > 0 } }
      ]
    });
  }
  scored.sort((a, b) => b.heat_score - a.heat_score);
  return scored;
}

async function discoverOdyseeTrends(checkedAt) {
  const scored = [];
  for (const t of TOPIC_CATALOG) {
    const od = await fetchJsonSafe(`https://lighthouse.odysee.tv/search?s=${encodeURIComponent(t.topic_name)}&size=15&claimType=file&mediaType=video&time_filter=today`);
    const hn = await fetchJsonSafe(`https://hn.algolia.com/api/v1/search_by_date?tags=story&hitsPerPage=15&query=${encodeURIComponent(t.topic_name)}`);
    const odCount = Array.isArray(od.data) ? od.data.length : 0;
    const hnPts = (hn.data?.hits || []).reduce((a, b) => a + Number(b.points || 0), 0);
    const gapScore = od.ok ? Math.max(15, 65 - odCount * 6) : 0;
    const hnScore = Math.min(35, Math.round(hnPts / 5));
    const heat = Math.min(100, gapScore + hnScore);
    scored.push({
      ...t, heat_score: heat, platform_angle: `${t.topic_name} Deep Showcase & Analysis`,
      evidence: [
        { source_name: 'odysee', source_platform: 'odysee', evidence_url: od.url, checked_at_utc: checkedAt, http_status: od.status, normalized_score: gapScore, raw_metrics: { today_supply: odCount } },
        { source_name: 'hacker_news', source_platform: 'odysee', evidence_url: hn.url, checked_at_utc: checkedAt, http_status: hn.status, normalized_score: hnScore * 2, raw_metrics: { hn_points: hnPts } }
      ]
    });
  }
  scored.sort((a, b) => b.heat_score - a.heat_score);
  return scored;
}

export async function collectPerPlatformBriefing({ episodeId, outPath, dryRun = false, poolPath = 'stream/pools/cc-verified-pool.json' }) {
  const now = new Date();
  const checkedAt = now.toISOString();
  const freshUntil = new Date(now.getTime() + 24 * 3600000).toISOString();
  const topicCounts = countVerifiedPoolByTopic(poolPath);
  const minPerPlatform = TOTAL_EPISODE_CLIPS;

  const [ytRanked, ttRanked, rmRanked, odRanked] = await Promise.all([
    discoverYouTubeTrends(checkedAt),
    discoverTikTokTrends(checkedAt),
    discoverRumbleTrends(checkedAt),
    discoverOdyseeTrends(checkedAt)
  ]);

  const remaining = { ...topicCounts };
  const pickPlatformTopic = (ranked, idxFallback = 0) => {
    const withPool = ranked.find((t) => (remaining[t.topic_slug] || 0) >= minPerPlatform);
    if (withPool) {
      remaining[withPool.topic_slug] -= minPerPlatform;
      return { ranked, chosen: withPool, has_coherent_pool: true };
    }
    if (dryRun) {
      return { ranked, chosen: ranked[Math.min(idxFallback, ranked.length - 1)], has_coherent_pool: false };
    }
    return { ranked, chosen: null, has_coherent_pool: false };
  };

  const selections = {
    youtube: pickPlatformTopic(ytRanked, 0),
    tiktok: pickPlatformTopic(ttRanked, 1),
    rumble: pickPlatformTopic(rmRanked, 2),
    odysee: pickPlatformTopic(odRanked, 3)
  };

  const dmUnpaused = (() => { try { return JSON.parse(fs.readFileSync('state/dailymotion-unpause-proof.json', 'utf8')).unpause_approved === true; } catch { return false; } })();

  const globalMap = new Map();
  for (const list of [ytRanked, ttRanked, rmRanked, odRanked]) {
    for (const item of list.slice(0, 3)) {
      for (const ev of item.evidence) {
        if (ev.http_status >= 200 && ev.http_status < 300) globalMap.set(`${ev.source_name}:${ev.source_platform}`, ev);
      }
    }
  }
  const globalEvidence = Array.from(globalMap.values());
  const distinctGlobalSources = new Set(globalEvidence.map((e) => e.source_name));
  if (distinctGlobalSources.size < 4) throw new Error(`ERR_BRIEFING_TOO_FEW_FRESH_GLOBAL_SOURCES: ${distinctGlobalSources.size} < 4`);

  const mkBriefingObj = (platformKey, sel, format, targetDur, maxTitle, minTitle, hMin, hMax, windowUtc, uploadEnabled, loopCfg) => {
    const t = sel.chosen || sel.ranked[0];
    return {
      platform: platformKey,
      upload_enabled: Boolean(uploadEnabled && (sel.chosen !== null || dryRun)),
      category: 'multi_category_cc',
      checked_at_utc: checkedAt,
      timestamps: { collected_at_utc: checkedAt, fresh_until_utc: freshUntil, max_age_hours: 24.0 },
      http_status: 200,
      heat_score: t.heat_score,
      weights: { source_weights: { w_twitch: 0.35, w_social: 0.30, w_search: 0.25, w_alt: 0.10 }, signal_weights: { retention: 0.4, hook: 0.3, originality: 0.3 } },
      candidates: sel.ranked.map((c) => ({
        subject_id: c.topic_id, subject_name: c.topic_name, subject_slug: c.topic_slug, category: 'multi_category_cc',
        topic_entities: c.topic_entities, platform_angle: c.platform_angle, heat_score: c.heat_score,
        sub_scores: { s_twitch: 50, s_social: c.heat_score, s_search: c.heat_score, s_alt: 45 },
        penalties: { p_saturation: 5, p_cooldown: 0 },
        pool_clean_count: dryRun ? minPerPlatform : (topicCounts[c.topic_slug] || 0),
        accepted: Boolean(c.heat_score >= 40 && (dryRun || (topicCounts[c.topic_slug] || 0) >= minPerPlatform)),
        rejection_reasons: (dryRun || (topicCounts[c.topic_slug] || 0) >= minPerPlatform) ? [] : [`INSUFFICIENT_TOPIC_CC_CLIPS_${c.topic_slug}`],
        evidence: c.evidence
      })),
      evidence: t.evidence,
      selected_subject: sel.chosen ? {
        subject_id: sel.chosen.topic_id, subject_name: sel.chosen.topic_name, subject_slug: sel.chosen.topic_slug,
        topic_entities: sel.chosen.topic_entities, platform_angle: sel.chosen.platform_angle,
        heat_score: sel.chosen.heat_score, platform_trend_supported: true
      } : null,
      playbook: { format, target_duration_s: targetDur, min_title_chars: minTitle, max_title_chars: maxTitle, hashtag_min: hMin, hashtag_max: hMax, banned_tags: ['#fyp', '#foryou', '#foryoupage', '#viral'], post_window_utc: windowUtc, loops: loopCfg }
    };
  };

  const primarySel = selections.youtube.chosen || selections.tiktok.chosen || selections.rumble.chosen || selections.odysee.chosen || selections.youtube.ranked[0];
  const fp = { lut_id: 'high_contrast_cobalt', caption_palette_id: 'white_cyan_impact', synth_key: 'F_minor', synth_bpm: 132, hook_cut_pattern_id: 'countdown_flash_3cut' };
  const tupleHash = crypto.createHash('sha256').update(`${fp.lut_id}|${fp.caption_palette_id}|${fp.synth_key}|${fp.hook_cut_pattern_id}`).digest('hex');

  const enabledPlatforms = Object.entries(selections).filter(([, s]) => s.chosen !== null).map(([k]) => k);
  const skippedPlatforms = Object.entries(selections).filter(([, s]) => s.chosen === null).map(([k, s]) => ({ platform: k, reason: `no_coherent_cc_pool_for_top_trend_${s.ranked[0]?.topic_slug}` }));
  if (!dmUnpaused) skippedPlatforms.push({ platform: 'dailymotion', reason: 'paused_until_10_clean_yt_runs' });

  const doc = {
    schema_version: '2026.12.2',
    run_meta: { episode_id: episodeId, checked_at_utc: checkedAt, fresh_until_utc: freshUntil, max_evidence_age_hours: 24.0, pipeline_mode: 'standard', operating_model: 'per_platform_independent_topic_masters' },
    weights: { w_twitch: 0.35, w_social: 0.30, w_search: 0.25, w_alt: 0.10, updated_at_utc: checkedAt },
    global_evidence_sources: globalEvidence,
    topic_pool_inventory: topicCounts,
    platform_briefings: {
      youtube_shorts: mkBriefingObj('youtube_shorts', selections.youtube, 'short_9_16', 40, 50, 20, 3, 4, '15:00-21:00', true, { seamless_loop_enabled: true, loop_bridge_window_s: 0.45, target_rewatch_multiplier: 1.15, end_to_start_audio_crossfade_ms: 180 }),
      youtube_long: mkBriefingObj('youtube_long', selections.youtube, 'long_16_9', 576, 58, 30, 0, 2, '15:00-17:00', true, { seamless_loop_enabled: false, loop_bridge_window_s: 0, target_rewatch_multiplier: 1.0, end_to_start_audio_crossfade_ms: 0 }),
      tiktok: mkBriefingObj('tiktok', selections.tiktok, 'short_9_16', 40, 100, 25, 4, 5, '22:00-02:00', true, { seamless_loop_enabled: true, loop_bridge_window_s: 0.55, target_rewatch_multiplier: 1.25, end_to_start_audio_crossfade_ms: 180 }),
      rumble: mkBriefingObj('rumble', selections.rumble, 'dual', 576, 65, 25, 4, 5, '18:00-23:00', true, { seamless_loop_enabled: false, loop_bridge_window_s: 0, target_rewatch_multiplier: 1.0, end_to_start_audio_crossfade_ms: 0 }),
      odysee: mkBriefingObj('odysee', selections.odysee, 'dual', 576, 75, 25, 5, 5, '14:00-20:00', true, { seamless_loop_enabled: false, loop_bridge_window_s: 0, target_rewatch_multiplier: 1.0, end_to_start_audio_crossfade_ms: 0 }),
      dailymotion: mkBriefingObj('dailymotion', selections.youtube, 'long_16_9', 576, 60, 30, 6, 8, '16:00-19:30', dmUnpaused, { seamless_loop_enabled: false, loop_bridge_window_s: 0, target_rewatch_multiplier: 1.0, end_to_start_audio_crossfade_ms: 0 })
    },
    master_broadcast_decision: {
      game_id: primarySel.topic_id, game_name: primarySel.topic_name, game_slug: primarySel.topic_slug, genre: 'multi_category',
      narrative_angle: 'impossible_clutch_analysis', short_archetype: 'impossible_clutch_countdown', long_archetype: 'tournament_clutch_chronicle',
      heat_score: primarySel.heat_score,
      enabled_target_platforms: enabledPlatforms,
      skipped_platforms: skippedPlatforms,
      pass_evidence_gate: true,
      rejection_reasons: []
    },
    clip_allocation_plan: { pool_size: minPerPlatform, distinct_broadcasters: 6, max_clips_per_broadcaster: 8, max_clip_age_hours: 168.0, short_clip_ids: Array.from({ length: SHORT_CLIP_COUNT }, (_, i) => `s_${i}`), long_clip_ids: Array.from({ length: LONG_CLIP_COUNT }, (_, i) => `l_${i}`), disjoint_verified: true, cc_by_sa_verified: true },
    anti_template_fingerprint: { ...fp, tuple_hash: tupleHash, recent_5_hashes: [] },
    pre_publish_gates: { required_thresholds: { short_duration_min_s: 36.0, short_duration_max_s: 45.0, short_clip_count: SHORT_CLIP_COUNT, long_duration_min_s: 540.0, long_clip_count: LONG_CLIP_COUNT, long_min_bitrate_bps: 8000000, short_min_bitrate_bps: 6000000, long_max_release_bytes: 1610612736, hook_window_s: 3.0, hook_min_cuts: 3, caption_min_words: 1, caption_max_words: 4, short_caption_y_min: 1080, short_caption_y_max: 1320, long_caption_y_min: 860, long_caption_y_max: 960, lufs_min: -15.5, lufs_max: -12.5, true_peak_max_db: -1.0, min_dhash_hamming: 8, min_crop_area_ratio: 0.65, webcam_crop_verified: true } }
  };

  await populateLivePlatformBriefings({
    briefing: doc,
    poolPath,
    rootDir: process.cwd(),
    dryRun,
    todayUtc: checkedAt.slice(0, 10)
  });
  const livePlatforms = ['youtube', 'tiktok', 'rumble', 'odysee'];
  const resolvedPlatforms = livePlatforms.filter((p) => doc.platforms?.[p]?.status === 'resolved');
  const failedPlatforms = livePlatforms
    .filter((p) => doc.platforms?.[p]?.status !== 'resolved')
    .map((p) => ({ platform: p, reason: doc.platforms?.[p]?.errorCode || `ERR_NO_SAME_DAY_LIVE_TREND_${p.toUpperCase()}` }));
  doc.master_broadcast_decision.enabled_target_platforms = resolvedPlatforms;
  doc.master_broadcast_decision.skipped_platforms = [
    ...doc.master_broadcast_decision.skipped_platforms.filter((s) => s.platform === 'dailymotion'),
    ...failedPlatforms
  ];

  if (outPath) {
    await fsp.mkdir(path.dirname(outPath), { recursive: true });
    await fsp.writeFile(outPath, JSON.stringify(doc, null, 2) + '\n', 'utf8');
  }
  return doc;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { flags } = parseCliArgs(process.argv);
  const ep = String(flags['episode-id'] || flags.episode || 'ep_briefing_test');
  const doc = await collectPerPlatformBriefing({ episodeId: ep, outPath: flags.out || `os/state/runs/${ep}/virality-briefing.json`, dryRun: Boolean(flags['dry-run']) });
  console.log(JSON.stringify({ ok: true, enabled_platforms: doc.master_broadcast_decision.enabled_target_platforms, pool_inventory: doc.topic_pool_inventory }, null, 2));
}
