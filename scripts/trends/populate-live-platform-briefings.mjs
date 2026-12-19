import { resolvePlatformBriefingSubjectsSettled, writePlatformStatusMap } from './live-trend-subject-resolver.mjs';
import { harvestAndVerify80Clips, discoverLiveTrendCcSources } from '../provenance/collect-cc-clips.mjs';
import { allocateDisjoint76, normalizePoolClips } from '../analyze-clips.mjs';

export async function populateLivePlatformBriefings({
  briefing,
  poolPath = 'stream/pools/cc-verified-pool.json',
  retired = new Set(),
  rootDir = process.cwd(),
  dryRun = false,
  todayUtc = new Date().toISOString().slice(0, 10),
  fetchImpl
}) {
  const { resolved, platforms } = await resolvePlatformBriefingSubjectsSettled({
    poolPath,
    retired,
    rootDir,
    dryRun,
    todayUtc,
    fetchImpl,
    normalizeFn: normalizePoolClips,
    allocateFn: allocateDisjoint76,
    // Brief 36: rank trend entities by how many title-matching CC candidates the free sources can supply.
    candidateScoreFn: async ({ platform, entity_kind, subject_name, subject_slug, entity_tokens, normalized_keywords }) => {
      const d = await discoverLiveTrendCcSources({
        entityName: subject_name || subject_slug,
        entityTokens: entity_tokens || normalized_keywords || String(subject_slug).split('-'),
        entityKind: entity_kind || 'primary',
        fetchImpl,
        youtubeApiKey: process.env.YOUTUBE_API_KEY || process.env.YT_API_KEY || process.env.YOUTUBE_DATA_API_KEY || '',
        platform
      });
      return {
        total: (d.sources || []).length,
        by_source: d.candidate_counts_by_source,
        rejected: d.rejected,
        errors: d.errors,
        expected_clean_candidates: d.visual_supply?.expected_clean_candidates ?? null,
        visual_supply: d.visual_supply || null
      };
    },
    harvestFn: async ({ platform, entityKind, gameQuery, entityName, entityTokens, topicSlug, topicName, topicTerms, targetCount, timeBudgetSec }) =>
      harvestAndVerify80Clips({
        platform,
        entityKind: entityKind || 'primary',
        gameQuery: entityName || gameQuery,
        entityName: entityName || gameQuery,
        entityTokens: entityTokens || topicTerms || [],
        topicSlug,
        topicName,
        topicTerms,
        targetCount,
        strictTarget: false,
        harvestLiveTrend: true,
        enableYtDlp: true,
        // Free routes: yt-dlp -> Invidious -> Piped, plus archive.org/Wikimedia/PeerTube CC sources.
        downloadPaceMs: Number(process.env.TREND_DOWNLOAD_PACE_MS || 1500),
        segmentDurationSec: 26,
        segmentStepSec: 42,
        introSkipSec: 8,
        minSegmentSec: 24.5,
        outPoolPath: poolPath,
        timeBudgetSec: Number(timeBudgetSec || process.env.TREND_HARVEST_TIME_BUDGET_SEC || 1200)
      })
  });

  writePlatformStatusMap({ rootDir, todayUtc, platforms });
  briefing.platforms = platforms;

  briefing.platform_briefings = briefing.platform_briefings || {};
  for (const platform of ['youtube', 'tiktok', 'rumble', 'odysee']) {
    const r = resolved[platform];
    const status = platforms[platform];
    const pbPayload = r
      ? {
          upload_enabled: true,
          selected_subject: {
            subject_id: r.trend.trend_id,
            subject_slug: r.trend.subject_slug,
            subject_name: r.trend.subject_name,
            topic_entities: r.trend.normalized_keywords,
            platform_angle: `${r.trend.subject_name} Raw Breakdown`,
            heat_score: Math.max(50, 100 - (r.trend.rank * 3))
          },
          evidence: [r.trend],
          platform_status: status
        }
      : {
          upload_enabled: false,
          selected_subject: null,
          evidence: [],
          errorCode: status?.errorCode || `ERR_NO_SAME_DAY_LIVE_TREND_${platform.toUpperCase()}`,
          platform_status: status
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
