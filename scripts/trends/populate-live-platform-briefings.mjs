import { resolvePlatformBriefingSubjectsWithHarvest } from './live-trend-subject-resolver.mjs';
import { harvestAndVerify80Clips } from '../provenance/collect-cc-clips.mjs';
import { allocateDisjoint76, normalizePoolClips } from '../analyze-clips.mjs';

export async function populateLivePlatformBriefings({
  briefing,
  poolPath = 'stream/pools/cc-verified-pool.json',
  retired = new Set(),
  rootDir = process.cwd(),
  dryRun = false
}) {
  const resolved = await resolvePlatformBriefingSubjectsWithHarvest({
    poolPath,
    retired,
    rootDir,
    dryRun,
    normalizeFn: normalizePoolClips,
    allocateFn: allocateDisjoint76,
    harvestFn: async ({ gameQuery, topicSlug, topicName, topicTerms, targetCount }) =>
      harvestAndVerify80Clips({
        gameQuery,
        topicSlug,
        topicName,
        topicTerms,
        targetCount,
        strictTarget: false,
        segmentDurationSec: 26,
        segmentStepSec: 42,
        introSkipSec: 8,
        minSegmentSec: 24.5,
        outPoolPath: poolPath
      })
  });

  briefing.platform_briefings = briefing.platform_briefings || {};
  for (const platform of ['youtube', 'tiktok', 'rumble', 'odysee']) {
    const r = resolved[platform];
    const pbPayload = {
      upload_enabled: true,
      selected_subject: {
        subject_id: r.trend.trend_id,
        subject_slug: r.trend.subject_slug,
        subject_name: r.trend.subject_name,
        topic_entities: r.trend.normalized_keywords,
        platform_angle: `${r.trend.subject_name} Raw Breakdown`,
        heat_score: Math.max(50, 100 - (r.trend.rank * 3))
      },
      evidence: [r.trend]
    };
    if (platform === 'youtube') {
      briefing.platform_briefings.youtube_long = pbPayload;
      briefing.platform_briefings.youtube_shorts = pbPayload;
    } else {
      briefing.platform_briefings[platform] = pbPayload;
    }
  }
  return briefing;
}
