import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { verifySameDayTrendsGate } from '../scripts/gates/verify-same-day-trends.mjs';
import {
  resolvePlatformBriefingSubjectsWithHarvest,
  resolvePlatformBriefingSubjectsSettled,
  writePlatformStatusMap,
  deriveTrendSubject,
  deriveGameTitleEntitiesForTrend,
  normalizeTrendRecord,
  isValidSubjectSlug,
  proxyTrendSourcesEnabled,
  MIN_MATCHING_CANDIDATES,
  MIN_DISTINCT_CREATORS,
  ALLOW_SAME_DAY_PROXY_TRENDS_ENV,
  BLOCKED_SOURCE_STATUS
} from '../scripts/trends/live-trend-subject-resolver.mjs';
import { populateLivePlatformBriefings } from '../scripts/trends/populate-live-platform-briefings.mjs';

function makeEvidence(platform, slug, dateStr, rank = 1) {
  return {
    platform, rank, region: 'US', captured_date: dateStr, captured_at_utc: `${dateStr}T08:00:00.000Z`,
    subject_slug: slug, subject_name: slug.replace(/-/g, ' '), normalized_keywords: slug.split('-'),
    evidence_url: `https://${platform}.example/trending`
  };
}

function makeResolverClips(kw, count, offset = 0, creators = 4) {
  return Array.from({ length: count }, (_, i) => ({
    clip_id: `${kw}_${i + offset}`, clip_key: `${kw}_${i + offset}`,
    broadcaster_id: `creator_${(i % creators) + 1}`, source_title: `${kw} raw clip ${i}`, title: `${kw} raw clip ${i}`,
    topic_tags: [kw], width: 1920, height: 1080, duration_s: 26, visual_audit_passed: true, speech_prob: 0,
    crop_area_ratio_9_16: 1, crop_area_ratio_16_9: 1
  }));
}

function baseAlloc(matches) {
  return {
    short_clips: matches.slice(0, 4),
    long_clips: matches.slice(4, 12),
    all_clips: matches.slice(0, 12),
    distinct_broadcasters: new Set(matches.slice(0, 12).map((c) => c.broadcaster_id)).size
  };
}

async function withEnvUnset(name, fn) {
  const prev = process.env[name];
  delete process.env[name];
  try { return await fn(); } finally {
    if (prev !== undefined) process.env[name] = prev;
  }
}

test('G13 passes when all 4 platforms carry same-day platform-owned trend records', () => {
  const now = new Date('2026-12-19T12:00:00.000Z');
  const plans = {
    youtube: { topic: { topic_slug: 'starship-flight-16' }, platform_evidence: [makeEvidence('youtube', 'starship-flight-16', '2026-12-19')] },
    tiktok: { topic: { topic_slug: 'geminid-meteor-shower' }, platform_evidence: [makeEvidence('tiktok', 'geminid-meteor-shower', '2026-12-19')] },
    rumble: { topic: { topic_slug: 'volcano-lava-eruption' }, platform_evidence: [makeEvidence('rumble', 'volcano-lava-eruption', '2026-12-19')] },
    odysee: { topic: { topic_slug: 'solar-flare-aurora' }, platform_evidence: [makeEvidence('odysee', 'solar-flare-aurora', '2026-12-19')] }
  };
  const res = verifySameDayTrendsGate({ platformPlans: plans, skipped: {}, now });
  assert.equal(res.ok, true);
});

test('G13 fails closed on stale trend; skipped platform with reason is allowed; all skipped fails closed', () => {
  const now = new Date('2026-12-19T12:00:00.000Z');
  const stale = verifySameDayTrendsGate({
    platformPlans: {
      youtube: { topic: { topic_slug: 'starship-flight-16' }, platform_evidence: [makeEvidence('youtube', 'starship-flight-16', '2026-12-18')] },
      rumble: { topic: { topic_slug: 'volcano-lava-eruption' }, platform_evidence: [makeEvidence('rumble', 'volcano-lava-eruption', '2026-12-19')] },
      odysee: { topic: { topic_slug: 'solar-flare-aurora' }, platform_evidence: [makeEvidence('odysee', 'solar-flare-aurora', '2026-12-19')] }
    },
    skipped: { tiktok: { reason: 'blocked_source_unreachable_without_login_or_payment', errorCode: 'ERR_NO_HARVESTABLE_LIVE_TREND_TIKTOK' } },
    now
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.errors.some((e) => e.includes('ERR_NO_SAME_DAY_LIVE_TREND_YOUTUBE')), true);
  assert.equal(stale.errors.some((e) => e.includes('ERR_NO_SAME_DAY_LIVE_TREND_TIKTOK')), false);
  assert.equal(stale.errors.some((e) => e.includes('skipped_platforms_forbidden')), false);
  const none = verifySameDayTrendsGate({
    platformPlans: {},
    skipped: Object.fromEntries(['youtube', 'tiktok', 'rumble', 'odysee'].map((p) => [p, { reason: `blocked_${p}` }])),
    now
  });
  assert.equal(none.ok, false);
  assert.equal(none.errors.some((e) => e.includes('ERR_NO_SAME_DAY_LIVE_TREND_PLATFORMS')), true);
});

test('clickbait HURRY is stripped: Plate Circle Heroes HURRY becomes plate-circle-heroes, never the raw headline', () => {
  const d = deriveTrendSubject('Plate Circle Heroes HURRY');
  assert.equal(d.valid, true);
  assert.equal(d.subject_slug, 'plate-circle-heroes');
  assert.equal(d.subject_name, 'Plate Circle Heroes');
  assert.equal(d.subject_slug.includes('hurry'), false);
  assert.equal(normalizeTrendRecord({ platform: 'odysee', rank: 1, rawTitle: 'Plate Circle Heroes HURRY', evidenceUrl: 'https://odysee.example/trending' }).subject_slug, 'plate-circle-heroes');
});

test('generic tags and clickbait filler are rejected as subjects, and a fixed slug is never a fallback', () => {
  assert.equal(deriveTrendSubject('#shorts #fyp #viral #trending #funny #gaming').valid, false);
  assert.equal(deriveTrendSubject('funny gaming moments #shorts').valid, false);
  assert.equal(normalizeTrendRecord({ platform: 'youtube', rank: 1, rawTitle: '#shorts #fyp #viral', evidenceUrl: 'https://youtube.example/trending' }), null);
  assert.equal(isValidSubjectSlug('youtube-trend-1'), false);
  assert.equal(normalizeTrendRecord({ platform: 'youtube', rank: 1, rawTitle: '#shorts', subject_slug: 'youtube-trend-1', evidenceUrl: 'https://youtube.example/trending' }), null);
  const valid = deriveTrendSubject('Minecraft Speedrun Finale #shorts');
  assert.equal(valid.valid, true);
  assert.equal(valid.subject_slug, 'minecraft-speedrun-finale');
});

test('answer 7c floor 12 (4 short + 8 long) with 4 distinct creators is enforced', async () => {
  assert.equal(MIN_MATCHING_CANDIDATES, 12);
  assert.equal(MIN_DISTINCT_CREATORS, 4);
  const makeRoot = async (youtubeCount) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trend-floor-'));
    const poolFile = path.join(tmp, 'pool.json');
    fs.writeFileSync(poolFile, JSON.stringify({ clips: [
      ...makeResolverClips('youwin', youtubeCount, 0, youtubeCount >= 4 ? 4 : youtubeCount),
      ...makeResolverClips('odywin', 12)
    ] }));
    return { tmp, poolFile };
  };
  const loader = async ({ platform }) => [makeEvidence(platform, platform === 'youtube' ? 'youwin' : 'odywin', '2026-12-19')];
  await withEnvUnset(ALLOW_SAME_DAY_PROXY_TRENDS_ENV, async () => {
    const low = await makeRoot(11);
    const lowRes = await resolvePlatformBriefingSubjectsSettled({ poolPath: low.poolFile, rootDir: low.tmp, todayUtc: '2026-12-19', trendLoader: loader, allocateFn: baseAlloc });
    assert.equal(lowRes.resolved.youtube, undefined);
    assert.equal(lowRes.platforms.youtube.status, 'error');
    assert.equal(lowRes.platforms.youtube.matches, 11);
    assert.equal(lowRes.platforms.youtube.errorCode, 'ERR_NO_HARVESTABLE_LIVE_TREND_YOUTUBE');
    assert.equal(lowRes.platforms.odysee.status, 'resolved');
    fs.rmSync(low.tmp, { recursive: true, force: true });

    const ok = await makeRoot(12);
    const okRes = await resolvePlatformBriefingSubjectsSettled({ poolPath: ok.poolFile, rootDir: ok.tmp, todayUtc: '2026-12-19', trendLoader: loader, allocateFn: baseAlloc });
    assert.equal(okRes.platforms.youtube.status, 'resolved');
    assert.equal(okRes.platforms.youtube.matches, 12);
    assert.equal(okRes.platforms.youtube.creators, 4);
    fs.rmSync(ok.tmp, { recursive: true, force: true });
  });
});

test('servability ranking picks a servable lower-ranked trend over an unservable rank 1', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trend-rank-'));
  const poolFile = path.join(tmp, 'pool.json');
  fs.writeFileSync(poolFile, JSON.stringify({ clips: [
    ...makeResolverClips('rankone', 8),
    ...makeResolverClips('ranktwo', 12),
    ...makeResolverClips('odywin', 12)
  ] }));
  await withEnvUnset(ALLOW_SAME_DAY_PROXY_TRENDS_ENV, async () => {
    const res = await resolvePlatformBriefingSubjectsSettled({
      poolPath: poolFile, rootDir: tmp, todayUtc: '2026-12-19',
      trendLoader: async ({ platform }) => {
        if (platform === 'youtube') return [makeEvidence('youtube', 'rankone', '2026-12-19', 1), makeEvidence('youtube', 'ranktwo', '2026-12-19', 2)];
        return [makeEvidence(platform, 'odywin', '2026-12-19')];
      },
      allocateFn: baseAlloc
    });
    assert.equal(res.resolved.youtube.trend.subject_slug, 'ranktwo');
    assert.equal(res.platforms.youtube.rank, 2);
    assert.equal(res.platforms.youtube.matches, 12);
  });
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('inverted harvest order: cache is tried first and no harvest runs when cache already clears the floor', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trend-cache-'));
  const poolFile = path.join(tmp, 'pool.json');
  fs.writeFileSync(poolFile, JSON.stringify({ clips: [...makeResolverClips('youwin', 12), ...makeResolverClips('odywin', 12)] }));
  const harvestCalls = [];
  await withEnvUnset(ALLOW_SAME_DAY_PROXY_TRENDS_ENV, async () => {
    const res = await resolvePlatformBriefingSubjectsSettled({
      poolPath: poolFile, rootDir: tmp, todayUtc: '2026-12-19',
      trendLoader: async ({ platform }) => [makeEvidence(platform, platform === 'youtube' ? 'youwin' : 'odywin', '2026-12-19')],
      harvestFn: async (req) => { harvestCalls.push(req); },
      allocateFn: baseAlloc
    });
    assert.equal(res.platforms.youtube.status, 'resolved');
    assert.equal(res.platforms.youtube.cache_clips, 12);
    assert.equal(res.platforms.youtube.harvested_clips, 0);
    assert.equal(res.platforms.youtube.cc_check, 'not_run_cache_met_floor');
    assert.equal(harvestCalls.length, 0);
  });
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('inverted harvest order: short cache triggers entity harvest for candidate k and records cache + harvested counts and CC check', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trend-harvest-order-'));
  const poolFile = path.join(tmp, 'pool.json');
  fs.writeFileSync(poolFile, JSON.stringify({ clips: [...makeResolverClips('entityalpha', 5, 0, 5), ...makeResolverClips('odywin', 12)] }));
  const harvestCalls = [];
  await withEnvUnset(ALLOW_SAME_DAY_PROXY_TRENDS_ENV, async () => {
    const res = await resolvePlatformBriefingSubjectsSettled({
      poolPath: poolFile, rootDir: tmp, todayUtc: '2026-12-19',
      trendLoader: async ({ platform }) => [makeEvidence(platform, platform === 'youtube' ? 'entityalpha' : 'odywin', '2026-12-19')],
      harvestFn: async (req) => {
        harvestCalls.push(req);
        if (req.platform === 'youtube') {
          const cur = JSON.parse(fs.readFileSync(poolFile, 'utf8'));
          cur.clips.push(...makeResolverClips('entityalpha', 7, 5, 4));
          fs.writeFileSync(poolFile, JSON.stringify(cur));
          return { newly_added: 7, cc_checks_used: ['youtube_videos_list_status.license_contentDetails.licensedContent', 'odysee_claim_search_value.license_cc'], bot_block_aborted: false, download_attempts: 7, bot_block_attempts: 0 };
        }
        return { newly_added: 0, cc_checks_used: [], bot_block_aborted: false };
      },
      allocateFn: baseAlloc
    });
    assert.equal(harvestCalls.filter((c) => c.platform === 'youtube').length, 1);
    assert.equal(harvestCalls.find((c) => c.platform === 'youtube').topicSlug, 'entityalpha');
    assert.deepEqual(harvestCalls.find((c) => c.platform === 'youtube').entityTokens, ['entityalpha']);
    assert.equal(res.platforms.youtube.status, 'resolved');
    assert.equal(res.platforms.youtube.cache_clips, 5);
    assert.equal(res.platforms.youtube.harvested_clips, 7);
    assert.equal(res.platforms.youtube.matches, 12);
    assert.match(res.platforms.youtube.cc_check, /youtube_videos_list_status\.license_contentDetails\.licensedContent/);
    assert.match(res.platforms.youtube.cc_check, /odysee_claim_search_value\.license_cc/);
  });
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('inverted harvest order: shortfall on candidate k moves to candidate k+1', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trend-advance-'));
  const poolFile = path.join(tmp, 'pool.json');
  fs.writeFileSync(poolFile, JSON.stringify({ clips: [...makeResolverClips('firstentity', 3, 0, 3), ...makeResolverClips('secondentity', 12), ...makeResolverClips('odywin', 12)] }));
  const harvested = [];
  await withEnvUnset(ALLOW_SAME_DAY_PROXY_TRENDS_ENV, async () => {
    const res = await resolvePlatformBriefingSubjectsSettled({
      poolPath: poolFile, rootDir: tmp, todayUtc: '2026-12-19',
      trendLoader: async ({ platform }) => platform === 'youtube'
        ? [makeEvidence('youtube', 'firstentity', '2026-12-19', 1), makeEvidence('youtube', 'secondentity', '2026-12-19', 2)]
        : [makeEvidence(platform, 'odywin', '2026-12-19')],
      harvestFn: async (req) => {
        harvested.push(`${req.platform}:${req.topicSlug}`);
        return { newly_added: 0, cc_checks_used: ['cc_check_for_shortfall'], bot_block_aborted: false, download_attempts: 1, bot_block_attempts: 0 };
      },
      allocateFn: baseAlloc
    });
    assert.equal(harvested.includes('youtube:firstentity'), true);
    assert.equal(harvested.includes('youtube:secondentity'), false);
    assert.equal(res.platforms.youtube.subject_slug, 'secondentity');
    assert.equal(res.platforms.youtube.rank, 2);
    assert.equal(res.platforms.youtube.cache_clips, 12);
    assert.equal(res.platforms.youtube.harvested_clips, 0);
  });
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('bot-block error rate over 30% aborts that platform to HOLD while the other active platform still resolves', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trend-bot-'));
  const poolFile = path.join(tmp, 'pool.json');
  fs.writeFileSync(poolFile, JSON.stringify({ clips: [...makeResolverClips('odywin', 12)] }));
  await withEnvUnset(ALLOW_SAME_DAY_PROXY_TRENDS_ENV, async () => {
    const res = await resolvePlatformBriefingSubjectsSettled({
      poolPath: poolFile, rootDir: tmp, todayUtc: '2026-12-19',
      trendLoader: async ({ platform }) => [makeEvidence(platform, platform === 'youtube' ? 'botcandidate' : 'odywin', '2026-12-19')],
      harvestFn: async (req) => req.platform === 'youtube'
        ? { newly_added: 0, cc_checks_used: ['yt_dlp_search_sp_EgIwAQ_info.license_creativecommons'], bot_block_aborted: true, abort_reason: 'bot_block_rate_exceeded', download_attempts: 10, bot_block_attempts: 4, bot_block_rate: 0.4 }
        : { newly_added: 0, bot_block_aborted: false },
      allocateFn: baseAlloc
    });
    assert.equal(res.platforms.youtube.status, 'error');
    assert.equal(res.platforms.youtube.errorCode, 'ERR_BOT_THROTTLE_YOUTUBE');
    assert.equal(res.platforms.youtube.ownerErrorCode, 'ERR_NO_HARVESTABLE_LIVE_TREND_YOUTUBE');
    assert.match(res.platforms.youtube.status_detail, /bot_block_rate_exceeded_30_percent/);
    assert.equal(res.platforms.odysee.status, 'resolved');
    const savedFile = writePlatformStatusMap({ rootDir: tmp, todayUtc: '2026-12-19', platforms: res.platforms, checkedAt: '2026-12-19T10:00:00.000Z' });
    const saved = JSON.parse(fs.readFileSync(savedFile, 'utf8'));
    assert.equal(saved.platforms.youtube.errorCode, 'ERR_BOT_THROTTLE_YOUTUBE');
    assert.equal(saved.platforms.youtube.ownerErrorCode, 'ERR_NO_HARVESTABLE_LIVE_TREND_YOUTUBE');
  });
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('TikTok and Rumble are blocked without login/payment; proxy switch stays off and nothing silently substitutes another platform', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trend-blocked-'));
  const poolFile = path.join(tmp, 'pool.json');
  fs.writeFileSync(poolFile, JSON.stringify({ clips: [...makeResolverClips('youwin', 12), ...makeResolverClips('odywin', 12)] }));
  assert.equal(proxyTrendSourcesEnabled({}), false);
  assert.equal(proxyTrendSourcesEnabled({ [ALLOW_SAME_DAY_PROXY_TRENDS_ENV]: 'false' }), false);
  assert.equal(proxyTrendSourcesEnabled({ [ALLOW_SAME_DAY_PROXY_TRENDS_ENV]: 'true' }), true);
  const loadedPlatforms = [];
  await withEnvUnset(ALLOW_SAME_DAY_PROXY_TRENDS_ENV, async () => {
    const res = await resolvePlatformBriefingSubjectsSettled({
      poolPath: poolFile, rootDir: tmp, todayUtc: '2026-12-19',
      trendLoader: async ({ platform }) => {
        loadedPlatforms.push(platform);
        return [makeEvidence(platform, platform === 'youtube' ? 'youwin' : 'odywin', '2026-12-19')];
      },
      proxyTrendLoader: async ({ platform }) => {
        throw new Error(`proxy loader must not run while switch is off: ${platform}`);
      },
      allocateFn: baseAlloc
    });
    assert.deepEqual(loadedPlatforms.sort(), ['odysee', 'youtube']);
    for (const [platform, option] of [['tiktok', 'Google Trends US RSS + YouTube mostPopular'], ['rumble', 'Google Trends US RSS + Odysee trending']]) {
      const m = res.platforms[platform];
      assert.equal(m.status, BLOCKED_SOURCE_STATUS);
      assert.equal(m.status_detail, 'source_not_reachable_without_login_or_payment');
      assert.equal(m.errorCode, `ERR_NO_HARVESTABLE_LIVE_TREND_${platform.toUpperCase()}`);
      assert.equal(m.subject, null);
      assert.equal(m.source, null);
      assert.equal(m.matches, 0);
      assert.match(m.proxy_option, new RegExp(option.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      assert.match(m.proxy_option, /ALLOW_SAME_DAY_PROXY_TRENDS=true/);
      assert.equal(m.proxy_switch, ALLOW_SAME_DAY_PROXY_TRENDS_ENV);
      assert.equal(m.proxy_switch_state, 'off');
    }
    assert.equal(res.platforms.youtube.status, 'resolved');
    assert.equal(res.platforms.odysee.status, 'resolved');
  });
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('proxy-source option works only when the switch is explicitly on', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trend-proxy-on-'));
  const poolFile = path.join(tmp, 'pool.json');
  fs.writeFileSync(poolFile, JSON.stringify({ clips: [
    ...makeResolverClips('youwin', 12), ...makeResolverClips('odywin', 12),
    ...makeResolverClips('tikproxywin', 12), ...makeResolverClips('rumproxywin', 12)
  ] }));
  const res = await resolvePlatformBriefingSubjectsSettled({
    poolPath: poolFile, rootDir: tmp, todayUtc: '2026-12-19', allowProxyTrends: true,
    trendLoader: async ({ platform }) => [makeEvidence(platform, platform === 'youtube' ? 'youwin' : 'odywin', '2026-12-19')],
    proxyTrendLoader: async ({ platform }) => [makeEvidence(platform, platform === 'tiktok' ? 'tikproxywin' : 'rumproxywin', '2026-12-19')],
    allocateFn: baseAlloc
  });
  assert.equal(res.platforms.tiktok.status, 'resolved');
  assert.equal(res.platforms.tiktok.source_kind, 'same_day_proxy_switch_on');
  assert.equal(res.platforms.tiktok.proxy_switch_state, 'on');
  assert.equal(res.platforms.rumble.status, 'resolved');
  assert.equal(res.platforms.rumble.source_kind, 'same_day_proxy_switch_on');
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('one platform error is recorded in the platforms map and day file while the other active platform resolves and blocked platforms stay explicit', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trend-map-'));
  const today = '2026-12-19';
  const poolFile = path.join(tmp, 'pool.json');
  fs.writeFileSync(poolFile, JSON.stringify({ clips: [...makeResolverClips('rankwin', 12)] }));
  fs.mkdirSync(path.join(tmp, 'stream/trends'), { recursive: true });
  const rec = (title, url) => [{ rank: 1, raw_title: title, evidence_url: url, captured_at_utc: `${today}T08:00:00.000Z` }];
  // odysee deliberately has no same-day record, so it errors while YouTube resolves.
  fs.writeFileSync(path.join(tmp, 'stream/trends', `platform-${today}.json`), JSON.stringify({
    version: 1, checked_at: `${today}T08:00:00.000Z`, sources: [],
    platforms: {
      youtube: { checked_at: `${today}T08:00:00.000Z`, evidenceUrl: 'https://youtube.example/trending', records: rec('Rankwin', 'https://youtube.example/trending') }
    }
  }));
  const briefing = {};
  const fetchImpl = async () => ({ ok: false, status: 404, text: async () => '' });
  await withEnvUnset(ALLOW_SAME_DAY_PROXY_TRENDS_ENV, async () => {
    await populateLivePlatformBriefings({ briefing, poolPath: poolFile, rootDir: tmp, todayUtc: today, fetchImpl });
  });

  assert.equal(briefing.platforms.youtube.status, 'resolved');
  assert.equal(briefing.platforms.youtube.matches, 12);
  assert.equal(briefing.platforms.youtube.creators, 4);
  assert.equal(briefing.platforms.youtube.cache_clips, 12);
  assert.equal(briefing.platforms.youtube.harvested_clips, 0);
  assert.equal(briefing.platforms.odysee.status, 'error');
  assert.equal(briefing.platforms.odysee.errorCode, 'ERR_NO_SAME_DAY_LIVE_TREND_ODYSEE');
  assert.equal(briefing.platforms.tiktok.status, BLOCKED_SOURCE_STATUS);
  assert.equal(briefing.platforms.rumble.status, BLOCKED_SOURCE_STATUS);
  assert.equal(briefing.platform_briefings.tiktok.upload_enabled, false);
  assert.equal(briefing.platform_briefings.tiktok.selected_subject, null);

  const saved = JSON.parse(fs.readFileSync(path.join(tmp, 'stream/trends', `platform-${today}.json`), 'utf8'));
  for (const p of ['youtube', 'tiktok', 'rumble', 'odysee']) {
    assert.ok(saved.platforms[p], `saved platforms map has ${p}`);
    for (const key of ['status', 'subject', 'source', 'rank', 'matches', 'creators', 'errorCode', 'ownerErrorCode', 'cache_clips', 'harvested_clips', 'clean_matches', 'cc_check']) {
      assert.ok(key in saved.platforms[p], `saved platform ${p} has ${key}`);
    }
  }
  assert.equal(saved.platforms.youtube.status, 'resolved');
  assert.equal(saved.platforms.odysee.status, 'error');
  assert.equal(saved.platforms.tiktok.status, BLOCKED_SOURCE_STATUS);
  assert.equal(saved.platforms.tiktok.errorCode, 'ERR_NO_HARVESTABLE_LIVE_TREND_TIKTOK');
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('brief 36 ranks trend entities by candidate supply and records per-entity candidate counts', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trend-score-'));
  const poolFile = path.join(tmp, 'pool.json');
  fs.writeFileSync(poolFile, JSON.stringify({ clips: [] }));
  const scoreCalls = [];
  const harvestCalls = [];
  const res = await resolvePlatformBriefingSubjectsSettled({
    poolPath: poolFile, rootDir: tmp, todayUtc: '2026-12-19',
    trendLoader: async ({ platform }) => [
      makeEvidence(platform, 'poorentity', '2026-12-19', 1),
      makeEvidence(platform, 'richentity', '2026-12-19', 2)
    ],
    candidateScoreFn: async ({ subject_slug }) => {
      scoreCalls.push(subject_slug);
      if (subject_slug === 'richentity') return { total: 12, by_source: { internet_archive: 6, peertube: 6 } };
      return { total: 2, by_source: { internet_archive: 2 } };
    },
    harvestFn: async (req) => {
      harvestCalls.push(req.topicSlug);
      const cur = JSON.parse(fs.readFileSync(poolFile, 'utf8'));
      cur.clips.push(...makeResolverClips('richentity', 12));
      fs.writeFileSync(poolFile, JSON.stringify(cur));
      return {
        newly_added: 12, cc_checks_used: ['archive_org_licenseurl_creative_commons_or_public_domain'],
        download_strategy_stats: { yt_dlp: { attempts: 0, successes: 0, failures: 0 }, invidious: { attempts: 1, successes: 1, failures: 0 }, piped: { attempts: 0, successes: 0, failures: 0 } },
        download_routes: [{ source_id: 'ia_x', strategy: 'direct_http', instance: null }]
      };
    },
    allocateFn: baseAlloc
  });
  assert.equal(res.platforms.youtube.status, 'resolved');
  assert.equal(res.platforms.youtube.subject_slug, 'richentity');
  assert.equal(harvestCalls[0], 'richentity', `harvestCalls=${JSON.stringify(harvestCalls)}`);
  assert.deepEqual(scoreCalls.slice(0, 2), ['poorentity', 'richentity'], `scoreCalls=${JSON.stringify(scoreCalls)}`);
  const counts = res.platforms.youtube.candidate_counts;
  assert.equal(Array.isArray(counts), true);
  assert.equal(counts.length, 2);
  assert.equal(counts.find((c) => c.subject_slug === 'richentity').total_candidates, 12);
  assert.equal(counts.find((c) => c.subject_slug === 'poorentity').total_candidates, 2);
  assert.equal(counts[0].subject_slug, 'richentity');
  assert.deepEqual(res.platforms.youtube.download_strategy_stats.invidious, { attempts: 1, successes: 1, failures: 0 });
  assert.equal(res.platforms.youtube.download_routes[0].strategy, 'direct_http');
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('resolvePlatformBriefingSubjectsWithHarvest fails closed when no candidate clears the floor', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trend-empty-'));
  const poolFile = path.join(tmp, 'pool.json');
  fs.writeFileSync(poolFile, JSON.stringify({ clips: [...makeResolverClips('odywin', 12)] }));
  await withEnvUnset(ALLOW_SAME_DAY_PROXY_TRENDS_ENV, async () => {
    await assert.rejects(() => resolvePlatformBriefingSubjectsWithHarvest({
      poolPath: poolFile, rootDir: tmp, todayUtc: '2026-12-19',
      trendLoader: async ({ platform }) => [makeEvidence(platform, platform === 'youtube' ? 'emptycandidate' : 'odywin', '2026-12-19')],
      harvestFn: async () => ({ newly_added: 0, cc_checks_used: ['cc_check_shortfall'], bot_block_aborted: false, download_attempts: 1, bot_block_attempts: 0 }),
      allocateFn: baseAlloc
    }), /ERR_NO_HARVESTABLE_LIVE_TREND_YOUTUBE/);
  });
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('brief 38 derives game-title entities only from same-day Odysee trend titles/tags', () => {
  const trend = normalizeTrendRecord({
    platform: 'odysee', rank: 2, rawTitle: 'Minecraft hardcore survival episode',
    extraTerms: ['gaming', 'minecraft', 'survival'], evidenceUrl: 'https://odysee.example/trending',
    capturedAt: new Date('2026-12-19T08:00:00.000Z')
  });
  assert.equal(Array.isArray(trend.source_tags), true);
  const derived = deriveGameTitleEntitiesForTrend(trend);
  assert.equal(derived.length, 1);
  assert.equal(derived[0].subject_slug, 'minecraft');
  assert.equal(derived[0].entity_kind, 'game');
  assert.equal(derived[0].rank, 2);
  assert.equal(derived[0].captured_date, '2026-12-19');
  assert.equal(derived[0].derived_from_trend.rank, 2);
  assert.equal(derived[0].derived_from_trend.subject_slug, trend.subject_slug);
  assert.equal(derived[0].evidence_url, 'https://odysee.example/trending');
  // No game alias in title/tags means no game entity is invented.
  const plain = normalizeTrendRecord({ platform: 'odysee', rank: 1, rawTitle: 'Resist the political news panel', extraTerms: ['news', 'politics'], evidenceUrl: 'https://odysee.example/trending', capturedAt: new Date('2026-12-19T08:00:00.000Z') });
  assert.deepEqual(deriveGameTitleEntitiesForTrend(plain), []);
  // Other platforms never get game-title derivation.
  assert.deepEqual(deriveGameTitleEntitiesForTrend({ ...trend, platform: 'youtube', source_platform: 'youtube' }), []);
});

test('brief 38 Odysee pre-check skips thin talking-head entity and falls back to same-day game trend entity', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trend-game-fallback-'));
  const poolFile = path.join(tmp, 'pool.json');
  fs.writeFileSync(poolFile, JSON.stringify({ clips: [] }));
  const harvestCalls = [];
  const res = await resolvePlatformBriefingSubjectsSettled({
    poolPath: poolFile, rootDir: tmp, todayUtc: '2026-12-19',
    trendLoader: async ({ platform }) => {
      if (platform === 'youtube') return [makeEvidence('youtube', 'big', '2026-12-19', 1)];
      if (platform === 'odysee') return [
        { ...makeEvidence('odysee', 'resist', '2026-12-19', 1), raw_title: 'Resist the news panel', source_tags: ['gaming', 'news', 'politics'] },
        { ...makeEvidence('odysee', 'minecraft-hardcore-survival', '2026-12-19', 2), raw_title: 'Minecraft hardcore survival', source_tags: ['gaming', 'minecraft', 'survival'] }
      ];
      return [];
    },
    candidateScoreFn: async ({ platform, subject_slug }) => {
      if (platform === 'youtube') return { total: 12, by_source: { wikimedia: 12 } };
      if (platform === 'odysee' && subject_slug === 'resist') return { total: 11, by_source: { internet_archive: 11 }, expected_clean_candidates: 0, visual_supply: { expected_clean_candidates: 0, expected_clean_creators: 0, talking_head_or_slide_shaped: 11 } };
      if (platform === 'odysee' && subject_slug === 'minecraft') return { total: 9, by_source: { internet_archive: 6, wikimedia: 3 }, expected_clean_candidates: 9, visual_supply: { expected_clean_candidates: 9, expected_clean_creators: 6, talking_head_or_slide_shaped: 0 } };
      return { total: 0, by_source: {} };
    },
    harvestFn: async (req) => {
      harvestCalls.push(req.topicSlug);
      const cur = JSON.parse(fs.readFileSync(poolFile, 'utf8'));
      if (req.topicSlug === 'big') cur.clips.push(...makeResolverClips('big', 12));
      if (req.topicSlug === 'minecraft') cur.clips.push(...makeResolverClips('minecraft', 12, 0, 5));
      fs.writeFileSync(poolFile, JSON.stringify(cur));
      return {
        newly_added: req.topicSlug === 'big' || req.topicSlug === 'minecraft' ? 12 : 0,
        cc_checks_used: ['archive_org_licenseurl_creative_commons_or_public_domain'],
        rejection_stats: { visual_face: 1 },
        download_attempts: 3,
        download_strategy_stats: { direct_http: { attempts: 2, successes: 2, failures: 0 }, direct_ffmpeg_partial: { attempts: 1, successes: 1, failures: 0 }, yt_dlp: { attempts: 0, successes: 0, failures: 0 }, invidious: { attempts: 0, successes: 0, failures: 0 }, piped: { attempts: 0, successes: 0, failures: 0 } },
        download_routes: [{ source_id: 'ia_x', strategy: 'direct_http', instance: null }]
      };
    },
    allocateFn: baseAlloc
  });
  assert.equal(res.platforms.youtube.status, 'resolved');
  assert.equal(res.platforms.odysee.status, 'resolved');
  assert.equal(res.platforms.odysee.subject_slug, 'minecraft');
  assert.equal(res.platforms.odysee.chosen_entity, 'Minecraft');
  assert.match(res.platforms.odysee.chosen_entity_why, /fallback/);
  assert.match(res.platforms.odysee.chosen_entity_why, /resist/);
  assert.equal(res.platforms.odysee.entity_selection.fallback_used, true);
  assert.equal(res.platforms.odysee.entity_selection.chosen.entity_kind, 'game');
  assert.equal(res.platforms.odysee.entity_selection.chosen.derived_from_trend.rank, 2);
  const skipped = res.platforms.odysee.entity_selection.precheck_skipped;
  assert.equal(skipped.some((s) => s.subject_slug === 'resist' && s.expected_clean_candidates === 0 && /precheck/.test(s.reason)), true);
  assert.equal(harvestCalls.includes('resist'), false, `resist must be skipped before download: ${JSON.stringify(harvestCalls)}`);
  assert.equal(harvestCalls.includes('minecraft'), true);
  assert.equal(res.platforms.odysee.rejection_stats.visual_face, 1);
  assert.equal(res.platforms.odysee.download_attempts, 3);
  writePlatformStatusMap({ rootDir: tmp, todayUtc: '2026-12-19', platforms: res.platforms });
  const saved = JSON.parse(fs.readFileSync(path.join(tmp, 'stream/trends/platform-2026-12-19.json'), 'utf8'));
  assert.equal(saved.platforms.odysee.chosen_entity, 'Minecraft');
  assert.equal(saved.platforms.odysee.entity_selection.chosen.subject_slug, 'minecraft');
  assert.equal(saved.platforms.odysee.rejection_stats.visual_face, 1);
  // Same-day law: the fallback evidence is still the same-day Odysee trend record.
  assert.equal(res.resolved.odysee.trend.platform, 'odysee');
  assert.equal(res.resolved.odysee.trend.captured_date, '2026-12-19');
  assert.equal(res.resolved.odysee.trend.evidence_url, 'https://odysee.example/trending');
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('writePlatformStatusMap keeps new map fields', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trend-write-'));
  const file = writePlatformStatusMap({
    rootDir: tmp, todayUtc: '2026-12-19', checkedAt: '2026-12-19T10:00:00.000Z',
    platforms: {
      youtube: { status: 'resolved', subject: 'GTA', subject_slug: 'gta', source: 'https://youtube.example/t', rank: 1, matches: 12, creators: 4, cache_clips: 5, harvested_clips: 7, cc_check: 'youtube_videos_list_status.license_contentDetails.licensedContent' },
      tiktok: { status: BLOCKED_SOURCE_STATUS, errorCode: 'ERR_NO_HARVESTABLE_LIVE_TREND_TIKTOK', proxy_option: 'Google Trends US RSS + YouTube mostPopular', proxy_switch: ALLOW_SAME_DAY_PROXY_TRENDS_ENV, proxy_switch_state: 'off' }
    }
  });
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(saved.platforms.youtube.cache_clips, 5);
  assert.equal(saved.platforms.youtube.harvested_clips, 7);
  assert.match(saved.platforms.youtube.cc_check, /licensedContent/);
  assert.equal(saved.platforms.tiktok.status, BLOCKED_SOURCE_STATUS);
  assert.equal(saved.platforms.tiktok.proxy_switch_state, 'off');
  fs.rmSync(tmp, { recursive: true, force: true });
});
