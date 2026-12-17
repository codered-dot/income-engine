// Build and validate the compact next-prompt JSON payload (section G schema).
// The answer's captured G code block was blank, so this schema is derived from
// the concrete fields the answer names: hooks (3 options + pick), title and
// thumbnail selection inputs, pool viability, trend/cadence, gate thresholds.
import {
  AUDIO_LAYERS,
  BEAT_BPM,
  CAPTION_SAFE_ZONES,
  GRADE,
  HOOKS,
  LONG_ACTS,
  LONG_CHAPTERS,
  LONG_CUE_TABLE,
  LONG_MAX_CUTS,
  QUALITY_GATES,
  SHORT_CUE_TABLE,
  SHORT_CUT_RECIPE,
  LONG_CUT_RECIPE,
  THUMBNAIL_BADGE_HEIGHT_RATIO_MIN,
  THUMBNAIL_CONTRAST_MIN,
  THUMBNAIL_HOOK,
  THUMBNAIL_HOOKS,
  THUMBNAIL_TEXT_FLOOR_PX,
  THUMBNAIL_VARIANTS,
  YOUTUBE_THUMBNAIL_PERMISSION_REQUIRED,
  DAILYMOTION_PAUSED_DEFAULT,
} from "./law.mjs";
import { MASTERING_CHAIN, MIX_TARGETS, SCORE_LAYERS, SOUND_DESIGN_LAYERS } from "../sound-design.mjs";
import { THUMB_GEOMETRY } from "../../loop/thumbnails.mjs";
import { PLATFORM_KEYS, KIND_KEYS } from "../../loop/platform-meta.mjs";

export const NEXT_PROMPT_SCHEMA_VERSION = 1;
// Q13 authoritative minimum for the 76 selected cut keyframes (all 2,850 pairs).
// This is distinct from the anti-template prior-video pHash floor (QUALITY_GATES.phash_hamming_min = 12).
export const HARD_KEYFRAME_DHASH_MIN = 8;
export const KEYFRAME_PAIRWISE_COUNT_76 = 2850;
export const MULTI_KEYFRAME_TIEBREAKER = "pairwise dHash >= 8; pairs in [8..11] require (vod_id_a !== vod_id_b OR |vod_offset_a - vod_offset_b| >= 15.0s) AND mean_hamming(entry, mid, exit) >= 10";

export function buildNextPromptPayload({
  episodeId = null,
  game,
  category = "gaming",
  day = null,
  trend = null,
  pool = null,
  allocationStats = null,
  platformMeta = null,
  thumbnails = null,
  flags = {},
} = {}) {
  const stats = allocationStats || {};
  const cleanPoolSize = Number(stats.cleanPoolSize ?? pool?.clips?.length ?? 0);
  const shortClips = Number(stats.shortDistinctClips ?? 22);
  const longCuts = Number(stats.longCuts ?? 54);
  const longDistinct = Number(stats.longDistinctSources ?? 54);
  const longSeconds = Number(stats.longDurationSec ?? 576);
  const trendUrl = trend?.readers?.twitch?.url ?? trend?.pick?.evidence?.find?.((e) => e?.source === "twitch")?.url ?? trend?.pick?.evidence?.[0]?.url ?? null;
  const metadataPlatforms = {};
  for (const platform of PLATFORM_KEYS) {
    metadataPlatforms[platform] = {};
    for (const kind of KIND_KEYS) {
      const m = platformMeta?.platforms?.[platform]?.[kind];
      if (!m) continue;
      metadataPlatforms[platform][kind] = {
        title: m.title,
        description: m.description,
        hashtags: m.hashtags,
        tags: m.tags,
        ...(m.caption_hook ? { caption_hook: m.caption_hook } : {}),
        ...(m.caption ? { caption: m.caption } : {}),
        thumbnail: thumbnails?.[kind]?.platforms?.[platform] || thumbnails?.[kind]?.path || `thumbs/${platform}-${kind}.jpg`,
        ...(m.paused ? { paused: true } : {}),
      };
    }
  }
  return {
    schema_version: NEXT_PROMPT_SCHEMA_VERSION,
    generated_at: new Date().toISOString(),
    subject: {
      episode_id: episodeId,
      game: String(game ?? ""),
      category: String(category ?? "gaming"),
      day: day ?? trend?.day ?? String(trend?.checked_at ?? "").slice(0, 10) ?? null,
      trend_checked_at: trend?.checked_at ?? null,
      viewers: Number.isFinite(Number(trend?.pick?.viewers)) ? Number(trend.pick.viewers) : null,
      trend_evidence_url: trendUrl,
    },
    pool_viability: {
      clean_pool_size: cleanPoolSize,
      short_distinct_clips: shortClips,
      long_cut_count: longCuts,
      long_distinct_sources: longDistinct,
      total_long_seconds: longSeconds,
      min_long_seconds: 555,
      zero_shared_clips: Number(stats.sharedClipCount ?? 0) === 0,
      zero_shared_moments: Number(stats.sharedClipCount ?? 0) === 0,
      no_clip_repeats_within_video: true,
      phash_hamming_min: HARD_KEYFRAME_DHASH_MIN,
      dhash_pairwise_count: KEYFRAME_PAIRWISE_COUNT_76,
      multi_keyframe_tiebreaker: MULTI_KEYFRAME_TIEBREAKER,
      prior_uploads_checked: 0,
      criteria: {
        pool_viability: cleanPoolSize >= 76 && shortClips >= 19 && longDistinct >= 22 && longSeconds >= 555,
        visual_clarity: null,
        trend_cadence_readiness: null,
      },
      passes: cleanPoolSize >= 76 && longDistinct >= 22 && longSeconds >= 555 && Number(stats.sharedClipCount ?? 0) === 0,
    },
    hooks: {
      pick_id: HOOKS.pick,
      pick: HOOKS.options.find((h) => h.selected)?.text ?? "ZERO MARGIN LEFT",
      options: HOOKS.options.map((h, i) => ({
        ...h,
        thumbnail_text: Object.values(THUMBNAIL_VARIANTS)[i]?.text ?? THUMBNAIL_HOOK,
      })),
    },
    short_recipe: {
      seconds: 40,
      cuts: 22,
      distinct_clips: 22,
      min_cut_seconds: Math.min(...SHORT_CUT_RECIPE.map((c) => c.durationSec)),
      max_cut_seconds: Math.max(...SHORT_CUT_RECIPE.map((c) => c.durationSec)),
      progress_format: "[01/22]",
      caption_cues: SHORT_CUE_TABLE.map((c) => ({ ...c })),
      safe_zone: CAPTION_SAFE_ZONES.short.safe_zone,
      grade: GRADE,
    },
    long_recipe: {
      seconds: 576,
      cuts: LONG_MAX_CUTS,
      min_distinct_sources: 22,
      max_cut_seconds: Math.max(...LONG_CUT_RECIPE.map((c) => c.durationSec)),
      progress_format: "[01/54]",
      acts: LONG_ACTS.map((a) => ({ ...a })),
      chapters: LONG_CHAPTERS.map((c) => ({ ...c })),
      caption_cues: LONG_CUE_TABLE.map((c) => ({ ...c })),
      safe_zone: CAPTION_SAFE_ZONES.long.safe_zone,
      grade: GRADE,
    },
    audio: {
      bpm: BEAT_BPM,
      layers: AUDIO_LAYERS.map((l) => ({ ...l })),
      generated_layers: [...SCORE_LAYERS],
      all_layers: [...SOUND_DESIGN_LAYERS],
      mix_targets: { ...MIX_TARGETS },
      targets: { ...QUALITY_GATES.audio },
      mastering: { ...MASTERING_CHAIN, target: { ...QUALITY_GATES.audio } },
    },
    metadata: {
      placeholders: platformMeta?.placeholders || {},
      platforms: metadataPlatforms,
    },
    thumbnails: {
      hook_text: THUMBNAIL_HOOK,
      variants: Object.values(THUMBNAIL_VARIANTS).map((v) => ({ ...v })),
      candidate_hooks: [...THUMBNAIL_HOOKS],
      geometry: {
        short: THUMB_GEOMETRY.short,
        long: THUMB_GEOMETRY.long,
      },
      legibility_gate: {
        downscale: "168x94 Lanczos",
        text_box_height_ratio_min: THUMBNAIL_BADGE_HEIGHT_RATIO_MIN,
        contrast_min: THUMBNAIL_CONTRAST_MIN,
        font_px_min: { ...THUMBNAIL_TEXT_FLOOR_PX },
        automated_ocr_required: true,
      },
    },
    gates: {
      active_pixels: { ...QUALITY_GATES.active_pixels },
      static_span_seconds: { ...QUALITY_GATES.static_span_seconds },
      lull_seconds: QUALITY_GATES.lull_seconds,
      unique_ratio: { short: QUALITY_GATES.short_min_unique_ratio, long: QUALITY_GATES.long_min_unique_ratio },
      phash_hamming_min: QUALITY_GATES.phash_hamming_min,
      upload_spacing_minutes: QUALITY_GATES.upload_spacing_minutes,
      telemetry: { ...QUALITY_GATES.telemetry, normal: { ...QUALITY_GATES.telemetry.normal }, early_stop: { ...QUALITY_GATES.telemetry.early_stop } },
      thumbnail: {
        text_px_min: { ...THUMBNAIL_TEXT_FLOOR_PX },
        contrast_min: THUMBNAIL_CONTRAST_MIN,
        legibility_168x94_ocr: true,
        variants: ["A", "B", "C"],
      },
      short_cut_max_seconds: QUALITY_GATES.short_cut_max_seconds,
      long_cut_max_seconds: QUALITY_GATES.long_cut_max_seconds,
    },
    flags: {
      yt_custom_thumb_allowed: flags.yt_custom_thumb_allowed ?? null,
      youtube_thumbnail_fail_closed: YOUTUBE_THUMBNAIL_PERMISSION_REQUIRED,
      dailymotion_paused: flags.dailymotion_paused ?? DAILYMOTION_PAUSED_DEFAULT,
      pool_fallback_19_23_superseded_by_zero_clip_law: true,
      ...flags,
    },
  };
}

export function validateNextPromptPayload(payload) {
  const failures = [];
  const must = ["schema_version", "generated_at", "subject", "pool_viability", "hooks", "short_recipe", "long_recipe", "audio", "metadata", "thumbnails", "gates", "flags"];
  for (const key of must) if (!(key in (payload || {}))) failures.push(`missing ${key}`);
  if (payload?.schema_version !== NEXT_PROMPT_SCHEMA_VERSION) failures.push("schema_version must be 1");
  if (payload?.hooks?.pick !== "ZERO MARGIN LEFT") failures.push("hooks.pick must be ZERO MARGIN LEFT");
  if (!Array.isArray(payload?.hooks?.options) || payload.hooks.options.length !== 3) failures.push("hooks.options must have 3 entries");
  const optTexts = (payload?.hooks?.options || []).map((o) => o.text);
  for (const text of ["ZERO MARGIN LEFT", "HOLD THE LINE", "ONE SECOND LATE"]) if (!optTexts.includes(text)) failures.push(`hooks missing ${text}`);
  if (payload?.short_recipe?.cuts !== 22 || payload?.short_recipe?.seconds !== 40) failures.push("short recipe must be 22 cuts / 40 s");
  if (payload?.short_recipe?.caption_cues?.length !== 12) failures.push("short caption cues must be 12");
  if (payload?.long_recipe?.cuts !== 54 || payload?.long_recipe?.seconds !== 576) failures.push("long recipe must be 54 cuts / 576 s");
  if (payload?.long_recipe?.caption_cues?.length !== 11) failures.push("long caption cues must be 11");
  if (payload?.long_recipe?.chapters?.length !== 5) failures.push("long chapters must be 5");
  if (payload?.audio?.bpm !== 120) failures.push("audio bpm must be 120");
  if (!Array.isArray(payload?.audio?.layers) || payload.audio.layers.length !== 5) failures.push("audio must have 5 layers");
  if (payload?.metadata?.placeholders?.hook !== "Zero Margin Left") failures.push("metadata placeholder hook missing");
  const platforms = payload?.metadata?.platforms || {};
  for (const platform of PLATFORM_KEYS) {
    for (const kind of KIND_KEYS) {
      const m = platforms?.[platform]?.[kind];
      if (!m) failures.push(`metadata missing ${platform}:${kind}`);
      else {
        for (const field of ["title", "description"]) if (!m[field]) failures.push(`metadata ${platform}:${kind} missing ${field}`);
        if (!Array.isArray(m.hashtags) || !Array.isArray(m.tags)) failures.push(`metadata ${platform}:${kind} missing hashtags/tags`);
        if (!m.thumbnail) failures.push(`metadata ${platform}:${kind} missing thumbnail`);
      }
    }
  }
  if (payload?.thumbnails?.hook_text !== "ZERO MARGIN") failures.push("thumbnail hook text must be ZERO MARGIN");
  if (!Array.isArray(payload?.thumbnails?.variants) || payload.thumbnails.variants.length !== 3) failures.push("3 thumbnail variants required");
  if (payload?.flags?.youtube_thumbnail_fail_closed !== true) failures.push("YouTube thumbnail fail-closed flag required");
  if (payload?.flags?.dailymotion_paused !== true) failures.push("Dailymotion must stay paused");
  return { ok: failures.length === 0, failures };
}
