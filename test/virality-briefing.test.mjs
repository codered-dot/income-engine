/**
 * Virality briefing Q1/Q2/Q7/Q10 contracts (AI Studio answer 2026-12-17):
 * exact Q7 log S_alt equations, Q1 2026.12.2 per-platform schema, Q10 hybrid
 * dispatch floors, keyless collectors, fail-closed freshness and parsers.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  ALT_PLATFORM_FLOORS,
  CATEGORIES,
  DEFAULT_SOURCE_WEIGHTS,
  OPERATING_MODEL,
  PLATFORM_FLOORS,
  PRIMARY_PLATFORM_FLOORS,
  altScore,
  broadcasterEntropy,
  cooldownPenalty,
  evaluateAcceptance,
  freshnessProblems,
  loadSourceWeights,
  platformDispatch,
  saturationPenalty,
  searchScore,
  socialScore,
  totalHeat,
  twitchScore,
  wikiZ,
} from "../scripts/briefing/heat.mjs";
import {
  BRIEFING_SCHEMA_VERSION,
  PLATFORM_PLAYBOOK,
  PLATFORMS,
  Q10_RULE,
  SOURCE_URLS,
  assembleBriefing,
  buildClipAllocationPlan,
  buildPlatformPicks,
  collectBriefing,
  parseGoogleTrendsRss,
  parseHackerNews,
  parseRumbleHtml,
  parseTikTokTag,
  parseVirloHtml,
  parseWikipediaPageviews,
  parseYouTubeSearch,
  parseYouTubeSuggest,
  validateBriefing,
} from "../scripts/briefing/collect-briefing.mjs";

const NOW = Date.parse("2026-12-17T20:00:00.000Z");
const HOUR = 3_600_000;
const iso = (ms) => new Date(ms).toISOString();

function response(status, body, { json = undefined } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
    ...(json !== undefined ? { json: () => json } : {}),
  };
}

function q3Fingerprint() {
  return {
    lut_id: "high_contrast_cobalt",
    caption_palette_id: "white_cyan_impact",
    synth_key: "F_minor",
    synth_bpm: 132,
    hook_cut_pattern_id: "countdown_flash_3cut",
    recent_5_hashes: [],
  };
}

function ccBySaPool(count = 132, broadcasters = 12, slug = "valorant") {
  return Array.from({ length: count }, (_, i) => ({
    key: `clip-${i}`,
    game_slug: slug,
    game: slug === "valorant" ? "VALORANT" : slug,
    width: 1920,
    height: 1080,
    source_license: "CC-BY-SA 4.0",
    broadcaster_id: `broadcaster-${String(i % broadcasters).padStart(2, "0")}`,
    age_hours: 6 + (i % 30),
  }));
}

function scoringCandidate(overrides = {}) {
  const at = iso(NOW - 10 * 60_000);
  return {
    topic: "VALORANT",
    slug: "valorant",
    category: "games",
    gaming: true,
    heat_score: 70,
    components: { S_twitch: 80, S_social: 75, S_search: 50, S_alt: 50, P_sat: 0, P_cool: 0 },
    evidence: [
      { source: "virlo", evidence_url: "https://virlo.ai/trending", checked_at_utc: at, http_status: 200, score: 75, metrics: { views_per_hour: 52000 } },
      { source: "google_trends", evidence_url: "https://trends.google.com/trending/rss?geo=US", checked_at_utc: at, http_status: 200, score: 35, metrics: { approx_traffic: 50000 } },
      { source: "twitch", evidence_url: "https://clips.twitch.tv/", checked_at_utc: at, http_status: 200, score: 80, metrics: { fresh_48h_1080p: 60 } },
      { source: "youtube", evidence_url: "https://www.youtube.com/results?search_query=valorant", checked_at_utc: at, http_status: 200, score: 20, metrics: { videos: 10 } },
      { source: "rumble", evidence_url: "https://rumble.com/browse/gaming", checked_at_utc: at, http_status: 200, score: 25, metrics: { items: 5 } },
      { source: "odysee", evidence_url: "https://lighthouse.odysee.tv/search?s=valorant", checked_at_utc: at, http_status: 200, score: 25, metrics: { result_count_today: 2 } },
      { source: "dailymotion", evidence_url: "https://api.dailymotion.com/videos?search=valorant", checked_at_utc: at, http_status: 200, score: 25, metrics: { videos: 10 } },
    ],
    narrative_angle: "patch_meta_forensics",
    short_archetype: "patch_bug_expose",
    long_archetype: "4_act_meta_evolution",
    twitch_game: { id: "516575", name: "VALORANT" },
    ...overrides,
  };
}

function sourceRecords(at) {
  return {
    google_trends_US: { source: "google_trends", url: SOURCE_URLS.google_trends[0], evidence_url: SOURCE_URLS.google_trends[0], http_status: 200, checked_at_utc: at, ok: true, reason: null, raw: { items: 1 }, evidence: [{ score: 35 }] },
    virlo_0: { source: "virlo", url: SOURCE_URLS.virlo[0], evidence_url: SOURCE_URLS.virlo[0], http_status: 200, checked_at_utc: at, ok: true, reason: null, raw: { topics: 1 }, evidence: [{ score: 75 }] },
    hacker_news: { source: "hacker_news", url: "https://hn.algolia.com/api/v1/search_by_date", evidence_url: "https://hn.algolia.com/api/v1/search_by_date", http_status: 200, checked_at_utc: at, ok: true, reason: null, raw: { stories: 1 }, evidence: [{ score: 20 }] },
    twitch_games: { source: "twitch_games", url: SOURCE_URLS.twitch_gql, evidence_url: SOURCE_URLS.twitch_gql, http_status: 200, checked_at_utc: at, ok: true, reason: null, raw: { games: 1 }, evidence: [{ score: 80 }] },
  };
}

function validBriefing(at = iso(NOW - 600_000), options = {}) {
  const cand = scoringCandidate({
    evidence: scoringCandidate().evidence.map((e) => ({ ...e, checked_at_utc: at })),
  });
  return assembleBriefing({
    now: Date.parse(at) + 10 * 60_000,
    weights: { ...DEFAULT_SOURCE_WEIGHTS },
    sources: sourceRecords(at),
    scored: [cand],
    options: { episodeId: "ep_20261217_2000_valorant", clipPool: ccBySaPool(), antiTemplateFingerprint: q3Fingerprint(), ...options },
  });
}

test("Q7 S_alt exact logarithmic formulas", () => {
  const max = altScore({
    rumble_topic_views_24h: 25000, rumble_matches_24h: 5,
    dm_vph_sum_top10: 150, dm_views_24h_sum_top10: 5000,
    s_twitch: 100, s_search: 100, odysee_today_count: 0, odysee_top_views_24h: 1500,
  });
  assert.equal(max.s_rumble, 40);
  assert.equal(max.s_dailymotion, 30);
  assert.equal(max.s_odysee_gap, 30);
  assert.equal(max.s_alt_total, 100);
  assert.equal(max.demand, 1);
  assert.equal(max.odysee_demand_bonus, 1);
  assert.equal(max.supply_saturation, 0);

  const half = altScore({ rumble_topic_views_24h: 0, rumble_matches_24h: 0, dm_vph_sum_top10: 0, dm_views_24h_sum_top10: 0, s_twitch: 50, s_search: 50, odysee_today_count: 4, odysee_top_views_24h: 0 });
  // demand=0.5; bonus=0.7*0.5=0.35; supply_saturation=0.5; 30*0.35*(1-0.4)=6.3
  assert.equal(half.odysee_demand_bonus, 0.35);
  assert.equal(half.supply_saturation, 0.5);
  assert.equal(half.s_odysee_gap, 6.3);

  const rumbleLog = altScore({ rumble_topic_views_24h: 1024, rumble_matches_24h: 1 });
  const expectedRumble = Math.min(40, 28 * Math.min(1, Math.log1p(1024) / Math.log1p(25000)) + 12 * Math.min(1, 1 / 5));
  assert.ok(Math.abs(rumbleLog.s_rumble - expectedRumble) < 0.0002);
  const dmLog = altScore({ dm_vph_sum_top10: 75, dm_views_24h_sum_top10: 1000 });
  const expectedDm = Math.min(30, 18 * Math.min(1, Math.log1p(75) / Math.log1p(150)) + 12 * Math.min(1, Math.log1p(1000) / Math.log1p(5000)));
  assert.ok(Math.abs(dmLog.s_dailymotion - expectedDm) < 0.0002);
});

test("heat formulas match briefing section 1.2 exactly", () => {
  const social = socialScore({
    virlo_views_per_hour: 25000, momentum_label: "rising",
    tiktok: { views: 1000, shares: 10 },
  });
  assert.equal(social.M_virlo, 45);
  assert.equal(social.M_tt, 25);
  assert.equal(social.S_social, 70);
  assert.equal(socialScore({ virlo_views_per_hour: 999999, momentum_label: "rising", tiktok: { views: 1, shares: 1 } }).S_social, 100);

  assert.equal(searchScore({ google_trends_hit: true, wiki_z: 4, yt_suggest_velocity_hits: 8, hn_points_48h: 250 }).S_search, 100);
  assert.equal(searchScore({ google_trends_hit: true }).S_search, 35);
  assert.equal(wikiZ({ views_last_24h: 600, baseline_7d_mean: 200, baseline_7d_std: 50 }), 4);

  const heat = totalHeat({ S_twitch: 80, S_social: 60, S_search: 40, S_alt: 20, P_sat: 7, P_cool: 0 });
  assert.equal(heat.raw, 51);
  assert.equal(heat.heat_score, 51);
  assert.equal(totalHeat({ S_twitch: 10, S_social: 10, S_search: 10, S_alt: 10, P_sat: 35 }).heat_score, 0);
  assert.equal(saturationPenalty(2), 14);
  assert.equal(saturationPenalty(9), 35);
  assert.equal(cooldownPenalty({ publishedAt: iso(NOW - 24 * HOUR), now: NOW }), 100);
  assert.equal(cooldownPenalty({ publishedAt: iso(NOW - 72 * HOUR), now: NOW }), 25);
  assert.equal(cooldownPenalty({ publishedAt: iso(NOW - 6 * 24 * HOUR), now: NOW }), 0);
});

test("S_twitch uses N48, Vp75 and broadcaster entropy; entropy is normalised", () => {
  const clips = Array.from({ length: 60 }, (_, i) => ({
    id: `c${i}`,
    broadcaster_id: `b${i % 10}`,
    views: 1000,
    duration: 30,
    width: 1920,
    height: 1080,
    created_at: iso(NOW - 10 * HOUR),
  }));
  const result = twitchScore({ clips, now: NOW });
  const expected = Math.min(100, 35 * 1 + 45 * Math.min(1, Math.log(101) / Math.log(5001)) + 20 * 1);
  assert.equal(result.N48, 60);
  assert.equal(result.Vp75, 100);
  assert.equal(result.H_b, 1);
  assert.ok(Math.abs(result.S_twitch - expected) < 0.001);
  assert.equal(broadcasterEntropy([{ broadcaster_id: "a" }, { broadcaster_id: "a" }, { broadcaster_id: "a" }, { broadcaster_id: "b" }]), 0.811278);
  assert.equal(broadcasterEntropy([{ broadcaster_id: "a" }]), 0);
  const stale = twitchScore({ clips: [{ ...clips[0], created_at: iso(NOW - 49 * HOUR) }], now: NOW });
  assert.equal(stale.N48, 0, "clips older than 48 h are excluded");
  const lowRes = twitchScore({ clips: [{ ...clips[0], width: 1280, height: 720 }], now: NOW });
  assert.equal(lowRes.N48, 0, "below 1080p is excluded");
});

test("weights load from state/algo-weights.json and fall back to defaults", () => {
  const root = mkdtempSync(join(tmpdir(), "heat-weights-"));
  assert.deepEqual(loadSourceWeights(root), DEFAULT_SOURCE_WEIGHTS);
  mkdirSync(join(root, "state"), { recursive: true });
  writeFileSync(join(root, "state/algo-weights.json"), JSON.stringify({ source_weights: { twitch: 0.4, social: 0.3, search: 0.2, alt: 0.1 } }));
  assert.deepEqual(loadSourceWeights(root), { twitch: 0.4, social: 0.3, search: 0.2, alt: 0.1 });
  const heat = totalHeat({ S_twitch: 100, S_social: 0, S_search: 0, S_alt: 0, weights: loadSourceWeights(root) });
  assert.equal(heat.heat_score, 40);
  writeFileSync(join(root, "state/algo-weights.json"), JSON.stringify({ source_weights: { twitch: 9, social: 0, search: 0, alt: 0 } }));
  assert.deepEqual(loadSourceWeights(root), DEFAULT_SOURCE_WEIGHTS, "invalid sum falls back");
});

test("minimum evidence gate fails closed on stale or weak evidence", () => {
  const fresh = { source: "virlo", evidence_url: "https://virlo.ai/trending", checked_at_utc: iso(NOW - HOUR), http_status: 200, score: 30 };
  const fresh2 = { source: "youtube", evidence_url: "https://www.youtube.com/results", checked_at_utc: iso(NOW - HOUR), http_status: 200, score: 25 };
  assert.equal(evaluateAcceptance({ heat_score: 62, P_sat: 0, non_twitch_sources: [fresh, fresh2], now: NOW }).accepted, true);
  assert.equal(evaluateAcceptance({ heat_score: 51.9, P_sat: 0, non_twitch_sources: [fresh, fresh2], now: NOW }).accepted, false);
  assert.equal(evaluateAcceptance({ heat_score: 52, P_sat: 7, non_twitch_sources: [fresh, fresh2], now: NOW }).accepted, true, "fallback 52 allowed at P_sat <= 7");
  assert.equal(evaluateAcceptance({ heat_score: 52, P_sat: 14, non_twitch_sources: [fresh, fresh2], now: NOW }).accepted, false);
  const stale = { ...fresh, checked_at_utc: iso(NOW - 7 * HOUR) };
  assert.equal(evaluateAcceptance({ heat_score: 65, P_sat: 0, non_twitch_sources: [stale, fresh2], now: NOW }).accepted, false);
  const non200 = { ...fresh, http_status: 403 };
  assert.equal(evaluateAcceptance({ heat_score: 65, P_sat: 0, non_twitch_sources: [non200, fresh2], now: NOW }).accepted, false);
  const lowScore = { ...fresh, score: 24 };
  assert.equal(evaluateAcceptance({ heat_score: 65, P_sat: 0, non_twitch_sources: [lowScore, fresh2], now: NOW }).accepted, false);
  const twitchOnly = [{ ...fresh, source: "twitch" }, fresh2];
  assert.equal(evaluateAcceptance({ heat_score: 65, P_sat: 0, non_twitch_sources: twitchOnly, now: NOW }).accepted, false);
  assert.match(freshnessProblems([stale], NOW)[0], /stale/);
});

test("Q1 schema file is the exact 2026.12.2 per-platform schema", () => {
  const schema = JSON.parse(readFileSync(new URL("../schemas/virality-briefing.schema.json", import.meta.url), "utf8"));
  assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema");
  assert.equal(schema.title, "CoderedPerPlatformViralityBriefing");
  assert.equal(schema.properties.schema_version.const, "2026.12.2");
  assert.deepEqual(Object.keys(schema.properties), [
    "schema_version", "run_meta", "weights", "global_evidence_sources",
    "platform_briefings", "master_broadcast_decision", "clip_allocation_plan",
    "anti_template_fingerprint", "pre_publish_gates",
  ]);
  assert.equal(schema.properties.run_meta.properties.operating_model.const, "hybrid_platform_gated_master");
  assert.equal(schema.properties.global_evidence_sources.minItems, 4);
  assert.deepEqual(Object.keys(schema.properties.platform_briefings.properties), [...PLATFORMS]);
  const th = schema.properties.pre_publish_gates.properties.required_thresholds.properties;
  assert.equal(th.long_min_bitrate_bps.const, 8000000);
  assert.equal(th.short_min_bitrate_bps.const, 6000000);
  assert.equal(th.long_max_release_bytes.const, 1610612736);
  assert.equal(th.short_caption_y_min.const, 1080);
  assert.equal(th.short_caption_y_max.const, 1320);
  assert.equal(th.long_caption_y_min.const, 860);
  assert.equal(th.long_caption_y_max.const, 960);
  assert.equal(th.min_dhash_hamming.const, 8);
  assert.equal(th.min_crop_area_ratio.const, 0.65);
  assert.equal(schema.properties.clip_allocation_plan.properties.short_clip_ids.minItems, 22);
  assert.equal(schema.properties.clip_allocation_plan.properties.long_clip_ids.minItems, 54);
  assert.equal(schema.properties.clip_allocation_plan.properties.distinct_broadcasters.minimum, 12);
});

test("Q2 prompt-pack request and render-plan response schemas match the answer", () => {
  const req = JSON.parse(readFileSync(new URL("../schemas/prompt-pack-request.schema.json", import.meta.url), "utf8"));
  const res = JSON.parse(readFileSync(new URL("../schemas/render-plan-response.schema.json", import.meta.url), "utf8"));
  assert.equal(req.title, "PromptPackRequest");
  assert.equal(req.properties.protocol_version.const, "2026.12.2");
  assert.equal(req.properties.clip_pool.minItems, 76);
  assert.equal(req.properties.constraints.properties.long_duration_s.const, 576.0);
  assert.equal(req.properties.constraints.properties.hook_cuts_in_3s.const, 3);
  assert.equal(res.title, "RenderPlanResponse");
  assert.equal(res.properties.short_plan.properties.body_segments.minItems, 19);
  assert.equal(res.properties.long_plan.properties.chapters.minItems, 5);
  assert.equal(res.properties.long_plan.properties.target_duration_s.minimum, 540.0);
  assert.equal(res.properties.long_plan.properties.target_duration_s.maximum, 765.0);
  const q2 = req.properties.clip_pool.items.required;
  for (const field of ["astats", "scenedetect", "signalstats", "edge_crop_heuristics", "motion_peak_sec", "audio_peak_sec", "safe_crop_rect_16_9", "safe_crop_rect_9_16", "facecam_mask_rect", "crop_area_ratio_16_9", "crop_area_ratio_9_16", "keyframe_dhash_hex"]) {
    assert.ok(q2.includes(field), `Q2 clip_pool requires ${field}`);
  }
});

test("Q10 hybrid dispatch floors and SKIP_NO_PLATFORM_TREND", () => {
  assert.equal(OPERATING_MODEL, "hybrid_platform_gated_master");
  assert.deepEqual(PRIMARY_PLATFORM_FLOORS, { youtube_shorts: 52.0, youtube_long: 52.0, tiktok: 52.0 });
  assert.deepEqual(ALT_PLATFORM_FLOORS, { rumble: 35.0, odysee: 32.0, dailymotion: 35.0 });
  assert.deepEqual(PLATFORM_FLOORS, { youtube_shorts: 52.0, youtube_long: 52.0, tiktok: 52.0, rumble: 35.0, odysee: 32.0, dailymotion: 35.0 });
  assert.equal(Q10_RULE.min_platforms_to_run_episode, 1);
  assert.equal(Q10_RULE.episodes_per_day.default, 1);
  assert.equal(Q10_RULE.episodes_per_day.max_burst, 2);
  assert.equal(Q10_RULE.skip_reason, "SKIP_NO_PLATFORM_TREND");
  assert.equal(platformDispatch({ platform: "youtube_shorts", heat_score: 52.0, upload_enabled: true }).publish, true);
  assert.equal(platformDispatch({ platform: "youtube_shorts", heat_score: 51.99, upload_enabled: true }).skip_publish, true);
  assert.equal(platformDispatch({ platform: "rumble", heat_score: 35.0, upload_enabled: true }).publish, true);
  assert.equal(platformDispatch({ platform: "odysee", heat_score: 32.0, upload_enabled: true }).publish, true);
  assert.equal(platformDispatch({ platform: "odysee", heat_score: 31.99, upload_enabled: true }).reason, "SKIP_NO_PLATFORM_TREND");
  assert.equal(platformDispatch({ platform: "tiktok", heat_score: 90.0, upload_enabled: false }).skip_publish, true);
});

test("assembleBriefing emits a schema-valid Q1 briefing and fails closed on stale or bad input", () => {
  const briefing = validBriefing();
  assert.equal(Object.keys(briefing).length, 9, "no extra enumerable keys outside the strict schema");
  assert.equal(briefing.schema_version, BRIEFING_SCHEMA_VERSION);
  assert.equal(briefing.run_meta.operating_model, "hybrid_platform_gated_master");
  assert.equal(briefing.run_meta.episode_id, "ep_20261217_2000_valorant");
  assert.equal(briefing.run_meta.max_evidence_age_hours, 6);
  assert.equal(briefing.validation.ok, true, briefing.validation.errors.map((e) => e.detail).join("; "));
  assert.equal(briefing.ok, true);
  assert.ok(briefing.global_evidence_sources.length >= 4);
  assert.equal(briefing.master_broadcast_decision.pass_evidence_gate, true);
  assert.equal(briefing.master_broadcast_decision.game_slug, "valorant");
  assert.ok(briefing.master_broadcast_decision.enabled_target_platforms.includes("youtube_shorts"));
  assert.ok(briefing.master_broadcast_decision.enabled_target_platforms.includes("tiktok"));
  assert.ok(!briefing.master_broadcast_decision.enabled_target_platforms.includes("dailymotion"), "Dailymotion stays paused without proof");
  assert.ok(briefing.master_broadcast_decision.skipped_platforms.some((s) => s.platform === "dailymotion" && s.reason === "SKIP_NO_PLATFORM_TREND"));
  assert.equal(briefing.clip_allocation_plan.pool_size, 132);
  assert.equal(briefing.clip_allocation_plan.distinct_broadcasters, 12);
  assert.equal(briefing.clip_allocation_plan.short_clip_ids.length, 22);
  assert.equal(briefing.clip_allocation_plan.long_clip_ids.length, 54);
  assert.equal(briefing.clip_allocation_plan.disjoint_verified, true);
  assert.equal(briefing.clip_allocation_plan.cc_by_sa_verified, true);
  assert.ok(briefing.clip_allocation_plan.max_clips_per_broadcaster <= 11);
  const fp = briefing.anti_template_fingerprint;
  assert.equal(fp.tuple_hash.length, 64);
  assert.equal(fp.lut_id, "high_contrast_cobalt");
  assert.ok(briefing.platform_briefings.youtube_shorts.playbook.loops.seamless_loop_enabled);
  assert.equal(briefing.platform_briefings.youtube_long.playbook.loops.seamless_loop_enabled, false);
  assert.equal(briefing.platform_briefings.tiktok.playbook.loops.loop_bridge_window_s, 0.55);
  assert.equal(briefing.platform_briefings.dailymotion.upload_enabled, false);
  assert.deepEqual(PLATFORM_PLAYBOOK.youtube_shorts.banned_tags, ["#fyp", "#foryou", "#viral"]);

  const stale = validBriefing(iso(NOW - 7 * HOUR - 10 * 60_000));
  const staleCheck = validateBriefing(stale, { now: NOW, requireFresh: true });
  assert.equal(staleCheck.ok, false);
  assert.ok(staleCheck.errors.some((e) => e.code === "STALE_SIGNAL" && /briefing is 7/.test(e.detail)));

  const bad = JSON.parse(JSON.stringify(briefing));
  bad.platform_briefings.youtube_shorts = null;
  bad.extra_key = true;
  bad.master_broadcast_decision.heat_score = 150;
  const badCheck = validateBriefing(bad, { now: NOW, requireFresh: true });
  assert.equal(badCheck.ok, false);
  assert.ok(badCheck.errors.some((e) => /additional property extra_key/.test(e.detail)));
  assert.ok(badCheck.errors.some((e) => /platform_briefings\.youtube_shorts/.test(e.detail)));
  assert.ok(badCheck.errors.some((e) => /heat_score/.test(e.detail)));
});

test("buildClipAllocationPlan enforces Q14 caps, CC-BY-SA and disjoint 22/54", () => {
  const plan = buildClipAllocationPlan(ccBySaPool(132, 12, "valorant"), { slug: "valorant", topic: "VALORANT" }, NOW);
  assert.equal(plan.short_clip_ids.length, 22);
  assert.equal(plan.long_clip_ids.length, 54);
  assert.equal(plan.disjoint_verified, true);
  assert.equal(plan.cc_by_sa_verified, true);
  assert.ok(plan.max_clips_per_broadcaster <= 11);
  assert.ok(plan.distinct_broadcasters >= 12);

  const twitch = ccBySaPool(88, 36, "rob-run").map((c) => ({ ...c, source_license: "Twitch highlight clip — creator keeps the rights; credited highlight" }));
  const twitchPlan = buildClipAllocationPlan(twitch, { slug: "rob-run", topic: "ROB RUN" }, NOW);
  assert.equal(twitchPlan.cc_by_sa_verified, false, "Twitch credited highlights are not CC-BY-SA");
  assert.equal(twitchPlan.disjoint_verified, false);

  const small = buildClipAllocationPlan(ccBySaPool(50, 12, "valorant"), { slug: "valorant", topic: "VALORANT" }, NOW);
  assert.equal(small.short_clip_ids.length < 22 || small.long_clip_ids.length < 54, true);
  assert.equal(small.cc_by_sa_verified, false);
});

test("buildPlatformPicks enforces per-platform floors and upload_enabled", () => {
  const at = iso(NOW - 600_000);
  const ev = (source, url) => ({ source, evidence_url: url, checked_at_utc: at, http_status: 200, score: 60 });
  const cand = (topic, components, evidence) => ({
    topic, slug: topic.toLowerCase().replace(/[^a-z0-9]+/g, "-"), category: "games", gaming: true, accepted: true,
    heat_score: 70, components: { S_twitch: 0, S_social: 0, S_search: 0, S_alt: 0, P_sat: 0, P_cool: 0, ...components }, evidence,
  });
  const picks = buildPlatformPicks([
    cand("VALORANT", { S_twitch: 100, S_social: 100, S_search: 100, S_alt: 100 }, [
      ev("virlo", "https://virlo.ai/trending"), ev("youtube", "https://www.youtube.com/results?search_query=x"),
      ev("rumble", "https://rumble.com/browse/gaming"), ev("odysee", "https://lighthouse.odysee.tv/search"),
      ev("dailymotion", "https://api.dailymotion.com/videos?search=x"), ev("google_trends", "https://trends.google.com/x"),
    ]),
  ], { now: NOW, uploadEnabled: { dailymotion: false } });
  assert.equal(picks.youtube_shorts.selected.topic, "VALORANT");
  assert.equal(picks.tiktok.selected.topic, "VALORANT");
  assert.equal(picks.rumble.selected.topic, "VALORANT");
  assert.equal(picks.dailymotion.selected, null, "Dailymotion paused");
  assert.equal(picks.dailymotion.reason, "SKIP_NO_PLATFORM_TREND");
  const low = buildPlatformPicks([
    cand("LOW", { S_twitch: 10, S_social: 10, S_search: 10, S_alt: 10 }, [ev("google_trends", "https://trends.google.com/x"), ev("youtube", "https://www.youtube.com/results")]),
  ], { now: NOW });
  assert.equal(low.youtube_shorts.selected, null);
  assert.equal(low.youtube_shorts.reason, "SKIP_NO_PLATFORM_TREND");
});

test("parsers keep real values and record blocked pages without inventing numbers", () => {
  const rss = `<rss><channel><item><title>Chiefs vs Bills</title><ht:approx_traffic>20,000+</ht:approx_traffic><pubDate>Wed, 17 Dec 2026 18:00:00 GMT</pubDate><ht:news_item_url>https://news.example/chiefs</ht:news_item_url></item></channel></rss>`;
  const gt = parseGoogleTrendsRss(rss, "US");
  assert.equal(gt.length, 1);
  assert.equal(gt[0].topic, "Chiefs vs Bills");
  assert.equal(gt[0].approx_traffic, 20000);
  assert.equal(gt[0].evidence_url, "https://news.example/chiefs");
  assert.equal(gt[0].pub_date_utc, "2026-12-17T18:00:00.000Z");

  const hns = parseHackerNews({ hits: [{ objectID: "42", title: "Open source AI", url: "https://example.com/ai", points: 125, num_comments: 80, created_at_i: Math.floor((NOW - 2 * HOUR) / 1000) }] }, { now: NOW });
  assert.equal(hns.length, 1);
  assert.equal(hns[0].points, 125);
  assert.equal(hns[0].points_per_hour, 62.5);
  assert.equal(parseHackerNews({ hits: [{ objectID: "x", title: "old", points: 999, created_at_i: Math.floor((NOW - 72 * HOUR) / 1000) }] }, { now: NOW }).length, 0);

  const suggest = parseYouTubeSuggest('window.google.ac(["val", [["val clips", 0], ["val update", 0]]])');
  assert.deepEqual(suggest, ["val clips", "val update"]);
  const ytHtml = `<html><script>var ytInitialData = {"contents":[{"videoRenderer":{"videoId":"abc","title":{"runs":[{"text":"Val clips"}]},"viewCountText":{"simpleText":"12,500 views"},"publishedTimeText":{"simpleText":"2 hours ago"},"lengthText":{"simpleText":"0:42"}}}]};</script></html>`;
  const yt = parseYouTubeSearch(ytHtml, { now: NOW, query: "val" });
  assert.equal(yt.ok, true);
  assert.equal(yt.items[0].video_id, "abc");
  assert.equal(yt.items[0].views, 12500);
  assert.equal(yt.items[0].is_shorts, true);

  const ttBlocked = parseTikTokTag("<html>Log in to TikTok</html>", "https://www.tiktok.com/tag/x", iso(NOW));
  assert.equal(ttBlocked.ok, false);
  assert.equal(ttBlocked.tag_view_count, null);
  assert.equal(ttBlocked.recent_video_play_counts.length, 0);
  const ttGood = parseTikTokTag('<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">{"x":{"stats":{"playCount":1000,"diggCount":10,"commentCount":5,"shareCount":10,"collectCount":2},"video":{"duration":30},"challengeInfo":{"stats":{"viewCount":50000}}}}</script>', "https://www.tiktok.com/tag/x", iso(NOW));
  assert.equal(ttGood.ok, true);
  assert.equal(ttGood.tag_view_count, 50000);
  assert.equal(ttGood.share_to_view_ratio, 0.01);
  assert.equal(ttGood.median_duration_sec, 30);

  const rumbleBlocked = parseRumbleHtml("<html><title>Just a moment...</title></html>", "https://rumble.com/browse/gaming", iso(NOW));
  assert.equal(rumbleBlocked.ok, false);
  assert.equal(rumbleBlocked.top_gaming_views_24h, null);

  const virlo = parseVirloHtml('<script id="__NEXT_DATA__" type="application/json">{"props":{"topics":[{"topic_name":"VALORANT","category":"Gaming","views_per_hour":52000,"momentum_label":"rising"}]}}</script>', "https://virlo.ai/trending", iso(NOW));
  assert.equal(virlo.length, 1);
  assert.equal(virlo[0].views_per_hour, 52000);

  const wiki = parseWikipediaPageviews({ items: [
    { timestamp: "20261209", views: 100 }, { timestamp: "20261210", views: 110 },
    { timestamp: "20261211", views: 90 }, { timestamp: "20261212", views: 105 },
    { timestamp: "20261213", views: 95 }, { timestamp: "20261214", views: 100 },
    { timestamp: "20261215", views: 100 }, { timestamp: "20261216", views: 800 },
  ] }, { now: Date.parse("2026-12-16T12:00:00Z") });
  assert.equal(wiki.ok, true);
  assert.equal(wiki.views_last_24h, 800);
  assert.ok(wiki.wiki_z > 0);
});

test("collector fails closed honestly when every source is blocked", async () => {
  const root = mkdtempSync(join(tmpdir(), "briefing-blocked-"));
  const fetchImpl = async () => response(403, "blocked / Cloudflare challenge / Log in");
  const briefing = await collectBriefing({ root, now: NOW, fetchImpl, write: false, timeoutMs: 500 });
  assert.equal(briefing.ok, false);
  assert.equal(briefing.validation.ok, false, "blocked briefing cannot satisfy the strict Q1 schema");
  assert.equal(briefing.accepted_candidates, 0);
  assert.equal(briefing.candidates.length, 0);
  assert.equal(briefing.global_evidence_sources.length, 0);
  assert.equal(briefing.master_broadcast_decision.pass_evidence_gate, false);
  assert.ok(briefing.master_broadcast_decision.rejection_reasons.length >= 1);
  assert.equal(briefing.platform_briefings.youtube_shorts.selected_subject, null);
  assert.equal(briefing.platform_briefings.dailymotion.upload_enabled, false);
  const gt = briefing.sources.google_trends_US;
  assert.equal(gt.ok, false);
  assert.equal(gt.http_status, 403);
  assert.equal(gt.raw.items, 0);
  assert.equal(gt.raw.approx_traffic_total, 0);
  assert.match(gt.reason, /HTTP 403/);
  for (const src of Object.values(briefing.sources)) {
    if (src.ok) continue;
    assert.ok(typeof src.reason === "string" && src.reason.length > 0, "failed source records a reason");
  }
  assert.ok(briefing.failures.some((f) => f.source === "google_trends" && f.http_status === 403));
});

test("collector covers all categories, filters to gaming pool >=76 and emits Q1 schema", async () => {
  const root = mkdtempSync(join(tmpdir(), "briefing-full-"));
  const rss = `<?xml version="1.0"?><rss><channel>
    <item><title>VALORANT</title><ht:approx_traffic>20000+</ht:approx_traffic><pubDate>Wed, 17 Dec 2026 18:00:00 GMT</pubDate><ht:news_item_url>https://news.example/valorant</ht:news_item_url></item>
    <item><title>Chiefs vs Bills</title><ht:approx_traffic>20000+</ht:approx_traffic><pubDate>Wed, 17 Dec 2026 18:00:00 GMT</pubDate><ht:news_item_url>https://news.example/chiefs</ht:news_item_url></item>
    <item><title>Breaking news Senate election</title><ht:approx_traffic>10000+</ht:approx_traffic><pubDate>Wed, 17 Dec 2026 18:00:00 GMT</pubDate><ht:news_item_url>https://news.example/senate</ht:news_item_url></item>
    <item><title>Box office movie film</title><ht:approx_traffic>5000+</ht:approx_traffic><pubDate>Wed, 17 Dec 2026 18:00:00 GMT</pubDate><ht:news_item_url>https://news.example/movie</ht:news_item_url></item>
    <item><title>Billboard album song chart</title><ht:approx_traffic>5000+</ht:approx_traffic><pubDate>Wed, 17 Dec 2026 18:00:00 GMT</pubDate><ht:news_item_url>https://news.example/music</ht:news_item_url></item>
  </channel></rss>`;
  const virlo = '<script id="__NEXT_DATA__" type="application/json">{"props":{"topics":[{"topic_name":"VALORANT","category":"Gaming","views_per_hour":52000,"momentum_label":"rising"}]}}</script>';
  const hn = { hits: [{ objectID: "1", title: "Open source AI chip released", url: "https://example.com/ai", points: 300, num_comments: 100, created_at_i: Math.floor((NOW - 2 * HOUR) / 1000) }] };
  const twitchGames = { data: { games: { edges: [{ node: { id: "516575", name: "VALORANT", viewersCount: 120000 } }] } } };
  const twitchClips = {
    data: {
      game: {
        clips: {
          edges: Array.from({ length: 60 }, (_, i) => ({
            node: {
              id: `tw-${i}`, url: `https://clips.twitch.tv/tw-${i}`, title: `VALORANT clutch ${i}`,
              viewCount: 50000, duration: 30, createdAt: iso(NOW - 2 * HOUR),
              broadcaster: { id: `b${i % 10}`, login: `b${i % 10}`, displayName: `B${i % 10}` },
              videoWidth: 1920, videoHeight: 1080,
            },
          })),
        },
      },
    },
  };
  const fetchImpl = async (url, opts = {}) => {
    if (url.startsWith("https://trends.google.com/")) return response(200, rss);
    if (url.startsWith("https://virlo.ai/")) return response(200, virlo);
    if (url.startsWith("https://hn.algolia.com/")) return response(200, hn);
    if (url.startsWith("https://gql.twitch.tv/")) {
      const body = String(opts.body || "");
      if (body.includes("clips(first")) return response(200, JSON.stringify(twitchClips));
      return response(200, JSON.stringify(twitchGames));
    }
    return response(404, "not found");
  };
  const briefing = await collectBriefing({
    root, now: NOW, fetchImpl, write: false, timeoutMs: 1000,
    clipPool: ccBySaPool(132, 12, "valorant"),
    antiTemplateFingerprint: q3Fingerprint(),
    episodeId: "ep_20261217_2000_valorant",
  });
  const rawCats = new Set(briefing.candidates.map((c) => c.category));
  for (const cat of ["sports", "news", "movies_tv", "music", "games", "tech"]) {
    assert.equal(rawCats.has(cat), true, `missing parsed category ${cat}`);
  }
  assert.ok(briefing.sources.virlo_0.ok, "Virlo SSR payload parsed");
  assert.equal(briefing.sources.hacker_news.ok, true);
  assert.ok(briefing.requests.length <= 45, "request count is bounded");
  assert.equal(briefing.validation.ok, true, briefing.validation.errors.map((e) => e.detail).slice(0, 6).join("; "));
  assert.equal(briefing.ok, true);
  assert.equal(briefing.master_broadcast_decision.game_slug, "valorant");
  assert.equal(briefing.master_broadcast_decision.game_name, "VALORANT");
  assert.equal(briefing.master_broadcast_decision.pass_evidence_gate, true);
  assert.ok(briefing.master_broadcast_decision.heat_score >= 52);
  assert.ok(briefing.master_broadcast_decision.enabled_target_platforms.length >= 1);
  assert.equal(briefing.clip_allocation_plan.short_clip_ids.length, 22);
  assert.equal(briefing.clip_allocation_plan.long_clip_ids.length, 54);
  assert.equal(briefing.clip_allocation_plan.cc_by_sa_verified, true);
  assert.ok(briefing.platform_briefings.youtube_shorts.heat_score >= 52);
  assert.equal(briefing.platform_briefings.youtube_shorts.selected_subject.subject_name, "VALORANT");
  assert.equal(briefing.platform_briefings.dailymotion.upload_enabled, false);
  assert.match(SOURCE_URLS.google_trends[0], /trends\.google\.com/);
  assert.deepEqual(CATEGORIES.length, 13);
});
