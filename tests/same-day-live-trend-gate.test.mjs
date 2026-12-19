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
  normalizeTrendRecord,
  isValidSubjectSlug,
  MIN_MATCHING_CANDIDATES
} from '../scripts/trends/live-trend-subject-resolver.mjs';
import { populateLivePlatformBriefings } from '../scripts/trends/populate-live-platform-briefings.mjs';

function makeEvidence(platform, slug, dateStr) {
  return {
    platform, rank: 1, region: 'US', captured_date: dateStr, captured_at_utc: `${dateStr}T08:00:00.000Z`,
    subject_slug: slug, subject_name: slug.replace(/-/g, ' '), normalized_keywords: slug.split('-'),
    evidence_url: `https://${platform}.example/trending`
  };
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

test('G13 fails closed on stale trend, skipped platform, or cross-platform spoofed trend', () => {
  const now = new Date('2026-12-19T12:00:00.000Z');
  const stale = verifySameDayTrendsGate({
    platformPlans: {
      youtube: { topic: { topic_slug: 'starship-flight-16' }, platform_evidence: [makeEvidence('youtube', 'starship-flight-16', '2026-12-18')] },
      tiktok: { topic: { topic_slug: 'geminid-meteor-shower' }, platform_evidence: [makeEvidence('youtube', 'geminid-meteor-shower', '2026-12-19')] },
      rumble: { topic: { topic_slug: 'volcano-lava-eruption' }, platform_evidence: [makeEvidence('rumble', 'volcano-lava-eruption', '2026-12-19')] },
      odysee: { topic: { topic_slug: 'solar-flare-aurora' }, platform_evidence: [makeEvidence('odysee', 'solar-flare-aurora', '2026-12-19')] }
    },
    skipped: { tiktok: 'pool_too_small' },
    now
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.errors.some((e) => e.includes('ERR_NO_SAME_DAY_LIVE_TREND_YOUTUBE')), true);
  assert.equal(stale.errors.some((e) => e.includes('ERR_NO_SAME_DAY_LIVE_TREND_TIKTOK')), true);
  assert.equal(stale.errors.some((e) => e.includes('skipped_platforms_forbidden')), true);
});

test('resolver triggers on-demand harvest at <36 clips, advances to rank 2, else throws ERR_NO_HARVESTABLE_LIVE_TREND_<PLATFORM>', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trend-res-'));
  const poolFile = path.join(tmp, 'pool.json');
  const makeClips = (kw, count, offset = 0) => Array.from({ length: count }, (_, i) => ({
    clip_id: `${kw}_${i + offset}`, clip_key: `${kw}_${i + offset}`,
    broadcaster_id: `creator_${(i % 8) + 1}`, source_title: `${kw} raw clip ${i}`, title: `${kw} raw clip ${i}`,
    topic_tags: [kw], width: 1920, height: 1080, duration_s: 26, visual_audit_passed: true, speech_prob: 0,
    crop_area_ratio_9_16: 1, crop_area_ratio_16_9: 1
  }));
  fs.writeFileSync(poolFile, JSON.stringify({
    clips: [...makeClips('rank1fail', 5), ...makeClips('rank2win', 44), ...makeClips('tiktokwin', 44), ...makeClips('odyseewin', 44)]
  }));

  const harvestedFor = [];
  await assert.rejects(() => resolvePlatformBriefingSubjectsWithHarvest({
    poolPath: poolFile,
    rootDir: tmp,
    todayUtc: '2026-12-19',
    trendLoader: async ({ platform }) => {
      if (platform === 'youtube') return [makeEvidence('youtube', 'rank1fail', '2026-12-19'), makeEvidence('youtube', 'rank2win', '2026-12-19')];
      if (platform === 'tiktok') return [makeEvidence('tiktok', 'tiktokwin', '2026-12-19')];
      if (platform === 'odysee') return [makeEvidence('odysee', 'odyseewin', '2026-12-19')];
      return [makeEvidence('rumble', 'emptyonly', '2026-12-19')];
    },
    harvestFn: async ({ topicSlug }) => { harvestedFor.push(topicSlug); },
    allocateFn: (matches) => ({
      short_clips: matches.slice(0, 12), long_clips: matches.slice(12, 36), all_clips: matches.slice(0, 36), distinct_broadcasters: 8
    })
  }), /ERR_NO_HARVESTABLE_LIVE_TREND_RUMBLE/);

  assert.equal(harvestedFor.includes('rank1fail'), true);
  assert.equal(harvestedFor.includes('emptyonly'), true);
  fs.rmSync(tmp, { recursive: true, force: true });
});

function makeResolverClips(kw, count, offset = 0) {
  return Array.from({ length: count }, (_, i) => ({
    clip_id: `${kw}_${i + offset}`, clip_key: `${kw}_${i + offset}`,
    broadcaster_id: `creator_${(i % 8) + 1}`, source_title: `${kw} raw clip ${i}`, title: `${kw} raw clip ${i}`,
    topic_tags: [kw], width: 1920, height: 1080, duration_s: 26, visual_audit_passed: true, speech_prob: 0,
    crop_area_ratio_9_16: 1, crop_area_ratio_16_9: 1
  }));
}

function baseAlloc(matches) {
  return { short_clips: matches.slice(0, 12), long_clips: matches.slice(12, 36), all_clips: matches.slice(0, 36), distinct_broadcasters: new Set(matches.slice(0, 36).map((c) => c.broadcaster_id)).size };
}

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

test('floor 36 is enforced: 35 clean matches fail, 36 clean matches with 6 creators resolve', async () => {
  assert.equal(MIN_MATCHING_CANDIDATES, 36);
  const makeRoot = async (youtubeCount) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trend-floor-'));
    const poolFile = path.join(tmp, 'pool.json');
    fs.writeFileSync(poolFile, JSON.stringify({ clips: [
      ...makeResolverClips('youwin', youtubeCount),
      ...makeResolverClips('tikwin', 36),
      ...makeResolverClips('rumwin', 36),
      ...makeResolverClips('odywin', 36)
    ] }));
    return { tmp, poolFile };
  };
  const loader = async ({ platform }) => [makeEvidence(platform, { youtube: 'youwin', tiktok: 'tikwin', rumble: 'rumwin', odysee: 'odywin' }[platform], '2026-12-19')];

  const low = await makeRoot(35);
  const lowRes = await resolvePlatformBriefingSubjectsSettled({ poolPath: low.poolFile, rootDir: low.tmp, todayUtc: '2026-12-19', trendLoader: loader, allocateFn: baseAlloc });
  assert.equal(lowRes.resolved.youtube, undefined);
  assert.equal(lowRes.platforms.youtube.status, 'error');
  assert.equal(lowRes.platforms.youtube.matches, 35);
  assert.equal(lowRes.platforms.youtube.errorCode, 'ERR_NO_HARVESTABLE_LIVE_TREND_YOUTUBE');
  assert.equal(lowRes.platforms.tiktok.status, 'resolved');
  fs.rmSync(low.tmp, { recursive: true, force: true });

  const ok = await makeRoot(36);
  const okRes = await resolvePlatformBriefingSubjectsSettled({ poolPath: ok.poolFile, rootDir: ok.tmp, todayUtc: '2026-12-19', trendLoader: loader, allocateFn: baseAlloc });
  assert.equal(okRes.platforms.youtube.status, 'resolved');
  assert.equal(okRes.platforms.youtube.matches, 36);
  assert.equal(okRes.platforms.youtube.creators, 8);
  fs.rmSync(ok.tmp, { recursive: true, force: true });
});

test('servability ranking picks a servable lower-ranked trend over an unservable rank 1', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trend-rank-'));
  const poolFile = path.join(tmp, 'pool.json');
  fs.writeFileSync(poolFile, JSON.stringify({ clips: [
    ...makeResolverClips('rankone', 12),
    ...makeResolverClips('ranktwo', 36),
    ...makeResolverClips('tikwin', 36),
    ...makeResolverClips('rumwin', 36),
    ...makeResolverClips('odywin', 36)
  ] }));
  const res = await resolvePlatformBriefingSubjectsSettled({
    poolPath: poolFile, rootDir: tmp, todayUtc: '2026-12-19',
    trendLoader: async ({ platform }) => {
      if (platform === 'youtube') return [makeEvidence('youtube', 'rankone', '2026-12-19'), { ...makeEvidence('youtube', 'ranktwo', '2026-12-19'), rank: 2 }];
      return [makeEvidence(platform, { tiktok: 'tikwin', rumble: 'rumwin', odysee: 'odywin' }[platform], '2026-12-19')];
    },
    allocateFn: baseAlloc
  });
  assert.equal(res.resolved.youtube.trend.subject_slug, 'ranktwo');
  assert.equal(res.platforms.youtube.rank, 2);
  assert.equal(res.platforms.youtube.matches, 36);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('one platform error is recorded in the platforms map and day file while the other three resolve', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trend-map-'));
  const today = '2026-12-19';
  const poolFile = path.join(tmp, 'pool.json');
  fs.writeFileSync(poolFile, JSON.stringify({ clips: [
    ...makeResolverClips('rankwin', 36),
    ...makeResolverClips('rumblewin', 36),
    ...makeResolverClips('odyseewin', 36)
  ] }));
  fs.mkdirSync(path.join(tmp, 'stream/trends'), { recursive: true });
  const rec = (title, url) => [{ rank: 1, raw_title: title, evidence_url: url, captured_at_utc: `${today}T08:00:00.000Z` }];
  fs.writeFileSync(path.join(tmp, 'stream/trends', `platform-${today}.json`), JSON.stringify({
    version: 1, checked_at: `${today}T08:00:00.000Z`, sources: [],
    platforms: {
      youtube: { checked_at: `${today}T08:00:00.000Z`, evidenceUrl: 'https://youtube.example/trending', records: rec('Rankwin', 'https://youtube.example/trending') },
      rumble: { checked_at: `${today}T08:00:00.000Z`, evidenceUrl: 'https://rumble.example/trending', records: rec('Rumblewin', 'https://rumble.example/trending') },
      odysee: { checked_at: `${today}T08:00:00.000Z`, evidenceUrl: 'https://odysee.example/trending', records: rec('Odyseewin', 'https://odysee.example/trending') }
    }
  }));
  const briefing = {};
  const fetchImpl = async () => ({ ok: false, status: 404, text: async () => '' });
  await populateLivePlatformBriefings({ briefing, poolPath: poolFile, rootDir: tmp, todayUtc: today, fetchImpl });

  assert.equal(briefing.platforms.youtube.status, 'resolved');
  assert.equal(briefing.platforms.youtube.matches, 36);
  assert.equal(briefing.platforms.youtube.creators, 8);
  assert.equal(briefing.platforms.rumble.status, 'resolved');
  assert.equal(briefing.platforms.odysee.status, 'resolved');
  assert.equal(briefing.platforms.tiktok.status, 'error');
  assert.equal(briefing.platforms.tiktok.errorCode, 'ERR_NO_SAME_DAY_LIVE_TREND_TIKTOK');
  assert.equal(briefing.platform_briefings.tiktok.upload_enabled, false);
  assert.equal(briefing.platform_briefings.tiktok.selected_subject, null);

  const saved = JSON.parse(fs.readFileSync(path.join(tmp, 'stream/trends', `platform-${today}.json`), 'utf8'));
  for (const p of ['youtube', 'tiktok', 'rumble', 'odysee']) {
    assert.ok(saved.platforms[p], `saved platforms map has ${p}`);
    assert.ok('status' in saved.platforms[p] && 'subject' in saved.platforms[p] && 'source' in saved.platforms[p]);
    assert.ok('rank' in saved.platforms[p] && 'matches' in saved.platforms[p] && 'creators' in saved.platforms[p] && 'errorCode' in saved.platforms[p]);
  }
  assert.equal(saved.platforms.youtube.status, 'resolved');
  assert.equal(saved.platforms.tiktok.status, 'error');
  assert.equal(saved.platforms.tiktok.errorCode, 'ERR_NO_SAME_DAY_LIVE_TREND_TIKTOK');
  fs.rmSync(tmp, { recursive: true, force: true });
});
