import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { verifySameDayTrendsGate } from '../scripts/gates/verify-same-day-trends.mjs';
import { resolvePlatformBriefingSubjectsWithHarvest } from '../scripts/trends/live-trend-subject-resolver.mjs';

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

test('resolver triggers on-demand harvest at <42 clips, advances to rank 2, else throws ERR_NO_HARVESTABLE_LIVE_TREND_<PLATFORM>', async () => {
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
