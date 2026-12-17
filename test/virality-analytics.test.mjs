import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  AVD_STRETCH_618_ARM,
  CANONICAL_LONG_DURATION_S,
  advanceChannelHealth,
  asFraction,
  avdStretch618Eligibility,
  selectLongDurationArm,
  diagnosticTestEligibility,
  episodeSuccessScore,
  initialAlgoWeights,
  initialChannelHealth,
  isEligibleForWeeklyEvaluation,
  isWeeklyRunTime,
  isoWeekKey,
  pearsonCorrelation,
  softmaxProbabilities,
  updateSourceWeights,
  updateYouTubeLongWeights,
  weeklyWeightUpdate,
} from "../loop/virality-weights.mjs";
import { collectMetrics, readTikTokStudioImports, runSync, TIKTOK_STUDIO_HEADER_ALIASES } from "../scripts/analytics/sync-metrics.mjs";

const NOW = Date.parse("2026-12-20T12:00:00.000Z"); // Sunday
const HOUR = 3_600_000;

function tmpRoot() {
  return mkdtempSync(join(tmpdir(), "codered-virality-"));
}

function response(status, body) {
  return { ok: status >= 200 && status < 300, status, text: async () => (typeof body === "string" ? body : JSON.stringify(body)) };
}

test("Episode Success Score formulas match briefing section 5.2", () => {
  assert.equal(episodeSuccessScore({
    platform: "youtube", kind: "long",
    metrics: { CTR: 0.08, AVP: 0.55, hold_30s: 0.75, engagedViews: 10000 },
  }), 1);
  assert.equal(episodeSuccessScore({
    platform: "youtube", kind: "long",
    metrics: { CTR: 0.16, AVP: 1.1, hold_30s: 0.9, engagedViews: 999999 },
  }), 1);
  assert.equal(episodeSuccessScore({
    platform: "youtube", kind: "long",
    metrics: { CTR: 0.04, AVP: 0.275, hold_30s: 0.375, engagedViews: 99 },
  }), Number((0.30 * 0.5 + 0.35 * 0.5 + 0.20 * 0.5 + 0.15 * (Math.log(100) / Math.log(10001))).toFixed(6)));
  assert.equal(episodeSuccessScore({
    platform: "youtube", kind: "short",
    metrics: { hold_3s: 0.80, AVP: 1.05, engagedViews: 25000 },
  }), 1);
  assert.equal(episodeSuccessScore({
    platform: "youtube", kind: "short",
    metrics: { hold_3s: 0.4, AVP: 0.525, engagedViews: 249 },
  }), Number((0.35 * 0.5 + 0.35 * 0.5 + 0.30 * (Math.log(250) / Math.log(25001))).toFixed(6)));
  const other = episodeSuccessScore({
    platform: "tiktok", kind: "short",
    metrics: { views_7d: 10000, shares: 100, saves: 50, comments: 100 },
  });
  assert.equal(other, Number((0.50 * 1 + 0.50 * Math.min(1, (100 + 100 + 100) / (10000 * 0.04))).toFixed(6)));
  for (const platform of ["rumble", "odysee"]) {
    assert.equal(episodeSuccessScore({ platform, kind: "long", metrics: { views_7d: 10000, shares: 0, saves: 0, comments: 0 } }), 0.5);
  }
  assert.equal(episodeSuccessScore({ platform: "youtube", kind: "long", metrics: { CTR: 0.08, AVP: 0.55 } }), null);
  assert.equal(episodeSuccessScore({ platform: "tiktok", kind: "short", metrics: { shares: 1 } }), null);
  assert.equal(episodeSuccessScore({ platform: "dailymotion", kind: "long", metrics: { views_7d: 10 } }), null);
});

test("weekly eligibility accepts only episodes aged 72h..21d", () => {
  assert.equal(isEligibleForWeeklyEvaluation("2026-12-20T12:00:00.000Z", NOW), false);
  assert.equal(isEligibleForWeeklyEvaluation(new Date(NOW - 72 * HOUR).toISOString(), NOW), true);
  assert.equal(isEligibleForWeeklyEvaluation(new Date(NOW - 71.9 * HOUR).toISOString(), NOW), false);
  assert.equal(isEligibleForWeeklyEvaluation(new Date(NOW - 21 * 24 * HOUR).toISOString(), NOW), true);
  assert.equal(isEligibleForWeeklyEvaluation(new Date(NOW - 21 * 24 * HOUR - 1).toISOString(), NOW), false);
  assert.equal(isEligibleForWeeklyEvaluation("not a date", NOW), false);
});

test("Pearson and bounded source weight update", () => {
  assert.equal(pearsonCorrelation([1, 2, 3], [2, 4, 6]), 1);
  assert.equal(pearsonCorrelation([1, 2, 3], [3, 2, 1]), -1);
  assert.equal(pearsonCorrelation([1, 1, 1], [1, 2, 3]), 0);
  assert.equal(pearsonCorrelation([1], [1]), 0);
  const next = updateSourceWeights({
    current: { twitch: 0.35, social: 0.30, search: 0.25, alt: 0.10 },
    correlations: { twitch: 1, social: -1, search: 0.5, alt: 0 },
  });
  const sum = Object.values(next).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9);
  for (const value of Object.values(next)) {
    assert.ok(value >= 0.05 / 1.555 && value <= 0.55);
  }
  assert.ok(next.twitch > next.search && next.search > next.social && next.social > next.alt);
  // Extreme input stays inside floor and ceiling before normalisation.
  const bounded = updateSourceWeights({ current: { twitch: 0.9, social: 0.05, search: 0.03, alt: 0.02 }, correlations: { twitch: 50, social: -50, search: 0, alt: 0 } });
  assert.ok(Math.abs(Object.values(bounded).reduce((a, b) => a + b, 0) - 1) < 1e-9);
  assert.ok(bounded.social >= 0.05 / 1.2 - 1e-9);
});

test("Boltzmann softmax has tau 0.15 and a 10% floor per active arm", () => {
  const probs = softmaxProbabilities([
    { id: "a", mean: 1 },
    { id: "b", mean: 0.5 },
    { id: "c", mean: 0 },
    { id: "d", mean: 0 },
    { id: "e", mean: 0 },
    { id: "f", mean: 0 },
    { id: "g", mean: 0 },
    { id: "h", mean: 0 },
    { id: "i", mean: 0 },
    { id: "j", mean: 0 },
    { id: "k", mean: 0 },
  ]);
  assert.ok(Math.abs(Object.values(probs).reduce((a, b) => a + b, 0) - 1) < 1e-9);
  // 11 arms cap the floor at 1/11 so every arm gets at least that.
  for (const value of Object.values(probs)) assert.ok(value >= 1 / 11 - 1e-9);
  const three = softmaxProbabilities([{ id: "high", mean: 1 }, { id: "low", mean: 0 }, { id: "off", mean: 1, active: false }]);
  assert.equal(three.off, undefined);
  assert.ok(three.low >= 0.10 - 1e-9);
  assert.ok(three.high > three.low);
  const base = Math.exp(1 / 0.15) / (Math.exp(1 / 0.15) + 1);
  assert.ok(three.high <= base + 1e-9);
});

test("YouTube Long CTR to AVD weight shift triggers only above 0.25 and clamps at 0.10", () => {
  const baseline = initialAlgoWeights().platform_playbooks.youtube_long.baseline;
  const noShift = updateYouTubeLongWeights({ baseline, current: baseline, rCtr: -0.1, rAvd: 0.1 });
  assert.equal(noShift.shifted, false);
  assert.deepEqual(noShift.weights, baseline);
  const shifted = updateYouTubeLongWeights({ baseline, current: baseline, rCtr: -0.2, rAvd: 0.3 });
  assert.equal(shifted.shifted, true);
  assert.ok(Math.abs(shifted.weights.ctr - 0.27) < 1e-9);
  assert.ok(Math.abs(shifted.weights.avd - 0.33) < 1e-9);
  assert.ok(Math.abs(Object.values(shifted.weights).reduce((a, b) => a + b, 0) - 1) < 1e-9);
  // Four trigger weeks never move CTR more than 0.10 below its baseline.
  let current = baseline;
  for (let i = 0; i < 5; i += 1) {
    current = updateYouTubeLongWeights({ baseline, current, rCtr: -0.5, rAvd: 0.9 }).weights;
  }
  assert.ok(Math.abs(current.ctr - 0.20) < 1e-9);
  assert.ok(Math.abs(current.avd - 0.40) < 1e-9);
});

test("weeklyWeightUpdate combines source correlation, bandit arms and CTR/AVD shift", () => {
  const samples = [
    { episode: "ep1", published_at: new Date(NOW - 100 * HOUR).toISOString(), platform: "youtube", kind: "long",
      source_scores: { twitch: 0.9, social: 0.2, search: 0.5, alt: 0.1 }, weekly_mean_E: 0.8, E: 0.8,
      attributes: { narrative_angle: "forensic_meta", short_archetype: "patch_bug_expose", lut_id: "a" },
      metrics: { views: 9000, CTR: 0.02, AVD: 0.60 } },
    { episode: "ep2", published_at: new Date(NOW - 120 * HOUR).toISOString(), platform: "youtube", kind: "long",
      source_scores: { twitch: 0.8, social: 0.7, search: 0.4, alt: 0.2 }, weekly_mean_E: 0.6, E: 0.6,
      attributes: { narrative_angle: "forensic_meta", short_archetype: "tier3", lut_id: "b" },
      metrics: { views: 3000, CTR: 0.05, AVD: 0.40 } },
    { episode: "ep3", published_at: new Date(NOW - 130 * HOUR).toISOString(), platform: "youtube", kind: "long",
      source_scores: { twitch: 0.7, social: 0.9, search: 0.3, alt: 0.3 }, weekly_mean_E: 0.4, E: 0.4,
      attributes: { narrative_angle: "clutch", lut_id: "a" },
      metrics: { views: 1000, CTR: 0.07, AVD: 0.25 } },
    { episode: "young", published_at: new Date(NOW - 10 * HOUR).toISOString(), platform: "youtube", kind: "long",
      source_scores: { twitch: 0.0, social: 0.0, search: 0.0, alt: 0.0 }, weekly_mean_E: 0.0, E: 0.0,
      attributes: { narrative_angle: "forensic_meta" }, metrics: { views: 50000, CTR: 0.1, AVD: 0.9 } },
  ];
  const result = weeklyWeightUpdate({ weights: initialAlgoWeights(), samples, now: NOW });
  assert.equal(result.changed, true);
  assert.equal(result.eligible, 3);
  assert.ok(result.correlations.twitch > 0);
  assert.ok(result.correlations.social < 0);
  assert.ok(Math.abs(Object.values(result.weights.source_weights).reduce((a, b) => a + b, 0) - 1) < 1e-9);
  assert.ok(result.weights.source_weights.twitch > 0.35);
  assert.ok(result.weights.source_weights.social < 0.30);
  const arms = result.weights.archetype_bandit.arms.narrative_angle;
  assert.equal(arms.forensic_meta.trials, 2);
  const banditProbs = result.weights.archetype_bandit.probabilities.narrative_angle;
  assert.ok(banditProbs.clutch >= 0.10 - 1e-9);
  assert.ok(banditProbs.forensic_meta > banditProbs.clutch);
  assert.equal(result.youtube_long_shift.shifted, true);
  assert.ok(result.weights.platform_playbooks.youtube_long.weights.ctr < 0.30);
  assert.equal(result.weights.platform_playbooks.youtube_long.weights.avd > 0.30, true);
  // Insufficient real samples change nothing.
  const none = weeklyWeightUpdate({ weights: initialAlgoWeights(), samples: [samples[3]], now: NOW });
  assert.equal(none.changed, false);
  assert.equal(none.reason, "insufficient_data");
});

test("underperformance state machine triggers all five briefing remediations", () => {
  const t = Date.parse("2026-12-20T00:00:00.000Z");
  const short = (i, m) => ({ platform: "youtube", kind: "short", episode: `s${i}`, published_at: new Date(t + i * HOUR).toISOString(), metrics: m });

  const hook = advanceChannelHealth({
    state: initialChannelHealth(),
    observations: [0, 1, 2].map((i) => short(i, { engagedViews: 120, hold_3s: 0.5 })),
    now: t + 10 * HOUR,
  });
  assert.equal(hook.pipeline_mode, "recovery_remediate");
  assert.equal(hook.platforms.youtube_shorts.pipeline_mode, "recovery_remediate");
  assert.equal(hook.platforms.youtube_shorts.remediation.hook_cut_pattern_id, "climax_first_3cut");
  assert.equal(hook.platforms.youtube_shorts.remediation.hook_cut_seconds, 0.65);

  const suppressed = advanceChannelHealth({
    state: initialChannelHealth(),
    observations: [0, 1, 2].map((i) => short(i, { engagedViews: 80, hold_3s: 0.75 })),
    now: t + 10 * HOUR,
  });
  assert.equal(suppressed.platforms.youtube_shorts.remediation.strict_anti_aggregator_escalation, true);
  assert.ok(suppressed.platforms.youtube_shorts.remediation.full_bleed_zoom_min >= 1.22);
  assert.equal(suppressed.platforms.youtube_shorts.remediation.max_clips_per_short, 2);
  assert.equal(suppressed.platforms.youtube_shorts.remediation.short_cadence_hours, 48);
  assert.equal(suppressed.platforms.youtube_shorts.remediation.slowmo_min_runtime_share, 0.40);

  const tiktok = advanceChannelHealth({
    state: initialChannelHealth(),
    observations: [0, 1, 2].map((i) => ({ platform: "tiktok", kind: "short", episode: `t${i}`, published_at: new Date(t + i * HOUR).toISOString(), metrics: { views_48h: 200 } })),
    now: t + 10 * HOUR,
  });
  assert.equal(tiktok.platforms.tiktok.remediation.strict_anti_aggregator_escalation, true);

  const packaging = advanceChannelHealth({
    state: initialChannelHealth(),
    observations: [0, 1, 2].map((i) => ({ platform: "youtube", kind: "long", episode: `p${i}`, published_at: new Date(t + i * HOUR).toISOString(), metrics: { impressions: 400, CTR: 0.03 } })),
    now: t + 10 * HOUR,
  });
  assert.equal(packaging.platforms.youtube_long.remediation.thumbnail_spec.badge_max_words, 2);
  assert.equal(packaging.platforms.youtube_long.remediation.thumbnail_spec.require_split_compare, true);
  assert.equal(packaging.platforms.youtube_long.remediation.narrative_angle_constraint.max_title_chars, 48);

  const retention = advanceChannelHealth({
    state: initialChannelHealth(),
    observations: [0, 1, 2].map((i) => ({ platform: "youtube", kind: "long", episode: `r${i}`, published_at: new Date(t + i * HOUR).toISOString(), metrics: { CTR: 0.06, AVD: 0.25 } })),
    now: t + 10 * HOUR,
  });
  assert.deepEqual(retention.platforms.youtube_long.remediation.long_target_duration.min_label, "9m15s");
  assert.equal(retention.platforms.youtube_long.remediation.chapter_reset_seconds, 95);
  assert.equal(retention.platforms.youtube_long.remediation.pattern_reset_seconds, 14);
});

test("N=5 near-zero circuit breaker pauses 7 days and diagnostic test rules apply", () => {
  const t = Date.parse("2026-12-20T00:00:00.000Z");
  let state = initialChannelHealth();
  state.pipeline_mode = "recovery_remediate";
  state.platforms.rumble.pipeline_mode = "recovery_remediate";
  const observations = [0, 1, 2, 3, 4].map((i) => ({
    platform: "rumble", kind: "long", episode: `z${i}`,
    published_at: new Date(t + i * HOUR).toISOString(),
    remediated: true,
    metrics: { views: 50 },
  }));
  state = advanceChannelHealth({ state, observations, now: t + 10 * HOUR });
  const rec = state.platforms.rumble;
  assert.equal(rec.upload_enabled, false);
  assert.equal(rec.paused, true);
  assert.equal(Date.parse(rec.paused_until_utc) - (t + 10 * HOUR), 7 * 24 * HOUR);
  assert.equal(rec.diagnostic_test.max_clip_age_hours, 18);
  assert.equal(rec.diagnostic_test.dual_frame_split_screen, true);
  assert.equal(rec.diagnostic_test.views_threshold_72h, 300);

  assert.equal(diagnosticTestEligibility({ health: state, platform: "rumble", kind: "long", now: t + 2 * HOUR, clipAgeHours: 5 }).allowed, false);
  assert.equal(diagnosticTestEligibility({ health: state, platform: "rumble", kind: "long", now: t + 8 * 24 * HOUR, clipAgeHours: 19 }).allowed, false);
  const eligible = diagnosticTestEligibility({ health: state, platform: "rumble", kind: "long", now: t + 8 * 24 * HOUR, clipAgeHours: 12 });
  assert.equal(eligible.allowed, true);
  assert.equal(eligible.diagnostic_test, true);
  assert.equal(eligible.dual_frame_split_screen, true);

  const failed = advanceChannelHealth({
    state,
    observations: [{ platform: "rumble", kind: "long", episode: "diag-fail", published_at: new Date(t + 8 * 24 * HOUR).toISOString(), diagnostic_test: true, metrics: { views_72h: 100 } }],
    now: t + 11 * 24 * HOUR,
  });
  assert.equal(failed.platforms.rumble.upload_enabled, false);
  assert.equal(failed.platforms.rumble.diagnostic_test.result, "keep_paused");
  assert.equal(failed.platforms.rumble.permanent_focus_on_healthy_platforms, true);

  const passed = advanceChannelHealth({
    state,
    observations: [{ platform: "rumble", kind: "long", episode: "diag-pass", published_at: new Date(t + 8 * 24 * HOUR).toISOString(), diagnostic_test: true, metrics: { views_72h: 350 } }],
    now: t + 11 * 24 * HOUR,
  });
  assert.equal(passed.platforms.rumble.upload_enabled, true);
  assert.equal(passed.platforms.rumble.diagnostic_test.result, "unpaused");
});

test("collectors parse real public payloads and record source metadata", async () => {
  const root = tmpRoot();
  mkdirSync(join(root, "loop"), { recursive: true });
  const items = [
    { episode: "e1", platform: "youtube", kind: "short", id: "yt1", url: "https://www.youtube.com/watch?v=yt1", publishedAt: new Date(NOW - 90 * HOUR).toISOString() },
    { episode: "e2", platform: "tiktok", kind: "short", id: "tt1", url: "https://www.tiktok.com/@x/video/tt1", publishedAt: new Date(NOW - 90 * HOUR).toISOString() },
    { episode: "e3", platform: "rumble", kind: "long", id: "rm1", url: "https://rumble.com/v-rm1", publishedAt: new Date(NOW - 90 * HOUR).toISOString() },
    { episode: "e4", platform: "odysee", kind: "long", id: "abcdef0123456789abcdef0123456789abcdef01", url: "https://odysee.com/@x:1/e4", publishedAt: new Date(NOW - 90 * HOUR).toISOString() },
    { episode: "e5", platform: "dailymotion", kind: "long", id: "dm1", url: "https://www.dailymotion.com/video/dm1", publishedAt: new Date(NOW - 90 * HOUR).toISOString() },
  ];
  writeFileSync(join(root, "loop/published-meta.json"), JSON.stringify({ version: 1, items: Object.fromEntries(items.map((i, idx) => [`k${idx}`, i])) }));
  writeFileSync(join(root, "loop/perf.json"), JSON.stringify({ version: 1, items: {} }));
  const tiktokHtml = `<html><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify({ x: { stats: { playCount: 1200, diggCount: 30, commentCount: 4, shareCount: 6, collectCount: 2 } } })}</script></html>`;
  const fetchImpl = async (url) => {
    if (url.includes("youtube.com/watch")) return response(200, `...{"viewCount":"1234"}...`);
    if (url.includes("youtubeanalytics") || url.includes("youtubereporting")) return response(401, { error: "no token" });
    if (url.includes("tiktok.com")) return response(200, tiktokHtml);
    if (url.includes("rumble.com")) return response(200, `<div class="video-item--views">2.5K views</div><span class="rumbles-up">12</span><span class="comments-count">3</span>`);
    if (url.includes("odysee.com/file/view_count")) return response(200, { success: true, data: [{ views: 42 }] });
    if (url.includes("api.dailymotion.com")) return response(200, { views_total: 500, views_last_hour: 7, views_last_day: 70 });
    return response(404, "not found");
  };
  const snapshot = await collectMetrics({ root, now: NOW, fetchImpl, env: {} });
  assert.equal(snapshot.records.length, 5);
  const byEp = Object.fromEntries(snapshot.records.map((r) => [r.episode, r]));
  assert.equal(byEp.e1.status, "ok");
  assert.equal(byEp.e1.metrics.views, 1234);
  assert.equal(byEp.e1.source_url, "https://www.youtube.com/watch?v=yt1");
  assert.equal(byEp.e1.http_status, 200);
  assert.equal(byEp.e1.checked_at_utc, new Date(NOW).toISOString());
  assert.equal(byEp.e1.analytics.status, "unavailable");
  assert.equal(byEp.e2.metrics.views, 1200);
  assert.equal(byEp.e2.metrics.shares, 6);
  assert.equal(byEp.e2.metrics.saves, 2);
  assert.equal(byEp.e2.metrics["200_view_jail_flag"], null);
  assert.equal(byEp.e3.metrics.views, 2500);
  assert.equal(byEp.e3.metrics.likes, 12);
  assert.equal(byEp.e4.metrics.views, 42);
  assert.equal(byEp.e5.metrics.views, 500);
  assert.equal(byEp.e5.metrics.views_24h, 70);
  assert.equal(byEp.e5.metrics.views_last_hour, 7);
});

test("failed fetches record unavailable/error with null metrics (no invented numbers)", async () => {
  const root = tmpRoot();
  mkdirSync(join(root, "loop"), { recursive: true });
  writeFileSync(join(root, "loop/published-meta.json"), JSON.stringify({ version: 1, items: {
    a: { episode: "fail-yt", platform: "youtube", kind: "short", id: "bad", url: "https://www.youtube.com/watch?v=bad", publishedAt: new Date(NOW - 90 * HOUR).toISOString() },
    b: { episode: "fail-tt", platform: "tiktok", kind: "short", id: "bad2", url: "https://www.tiktok.com/@x/video/bad2", publishedAt: new Date(NOW - 90 * HOUR).toISOString() },
    c: { episode: "fail-ody", platform: "odysee", kind: "long", id: "bad3", url: "https://odysee.com/@x:1/bad3", publishedAt: new Date(NOW - 90 * HOUR).toISOString() },
  } }));
  writeFileSync(join(root, "loop/perf.json"), JSON.stringify({ version: 1, items: {} }));
  const fetchImpl = async (url) => {
    if (url.includes("youtube.com")) return response(503, "down");
    if (url.includes("tiktok.com")) return response(200, "<html>login wall</html>");
    throw new Error("network down");
  };
  const snapshot = await collectMetrics({ root, now: NOW, fetchImpl, env: {} });
  for (const rec of snapshot.records) {
    assert.notEqual(rec.status, "ok");
    assert.equal(rec.metrics.views, null);
    assert.ok(rec.reason || rec.status === "unavailable");
  }
  const yt = snapshot.records.find((r) => r.episode === "fail-yt");
  assert.equal(yt.status, "error");
  assert.equal(yt.http_status, 503);
  const tt = snapshot.records.find((r) => r.episode === "fail-tt");
  assert.equal(tt.status, "error");
  assert.match(tt.reason, /hydration/i);
  const ody = snapshot.records.find((r) => r.episode === "fail-ody");
  assert.equal(ody.status, "unavailable");
  assert.match(ody.reason, /network down/);
});

test("weekly slot is Sunday 02:00 UTC, dry-run writes nothing, weekly run updates weights", async () => {
  assert.equal(isWeeklyRunTime("2026-12-20T02:00:00.000Z"), true);
  assert.equal(isWeeklyRunTime("2026-12-20T03:00:00.000Z"), false);
  assert.equal(isWeeklyRunTime("2026-12-21T02:00:00.000Z"), false);
  assert.equal(isWeeklyRunTime("2026-12-20T03:00:00.000Z", { force: true }), true);
  assert.equal(isoWeekKey(Date.parse("2026-12-20T12:00:00.000Z")), "2026-W51");

  const root = tmpRoot();
  mkdirSync(join(root, "loop"), { recursive: true });
  mkdirSync(join(root, "state"), { recursive: true });
  mkdirSync(join(root, "analytics/imports"), { recursive: true });
  writeFileSync(join(root, "analytics/imports/tiktok-export.csv"), "video_id,hold_3s,completion_rate\ntt1,72,88\n");
  const now = Date.parse("2026-12-20T02:00:00.000Z");
  const old = new Date(now - 8 * 24 * HOUR).toISOString();
  writeFileSync(join(root, "loop/published-meta.json"), JSON.stringify({ version: 1, items: {
    a: { episode: "ep-a", platform: "tiktok", kind: "short", id: "tt1", url: "https://www.tiktok.com/@x/video/tt1", publishedAt: old },
    b: { episode: "ep-b", platform: "ru1", kind: "long", id: "r1", url: "https://rumble.com/v-r1", publishedAt: old },
    ru: { episode: "ep-c", platform: "rumble", kind: "long", id: "r2", url: "https://rumble.com/v-r2", publishedAt: old },
  } }));
  writeFileSync(join(root, "loop/perf.json"), JSON.stringify({ version: 1, items: {} }));
  writeFileSync(join(root, "state/episode-history.json"), JSON.stringify({
    version: 1,
    episodes: [
      { episode: "ep-a", platform: "tiktok", kind: "short", published_at: old, source_scores: { twitch: 0.9, social: 0.2, search: 0.5, alt: 0.1 }, attributes: { narrative_angle: "forensic_meta", lut_id: "a" } },
      { episode: "ep-c", platform: "rumble", kind: "long", published_at: old, source_scores: { twitch: 0.8, social: 0.7, search: 0.4, alt: 0.2 }, attributes: { narrative_angle: "clutch", lut_id: "b" } },
    ],
  }));
  const tiktokHtml = `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify({ stats: { playCount: 1000, diggCount: 10, commentCount: 2, shareCount: 20, collectCount: 5 } })}</script>`;
  const fetchImpl = async (url) => {
    if (url.includes("tiktok.com")) return response(200, tiktokHtml);
    if (url.includes("rumble.com")) return response(200, `<div class="video-item--views">1400 views</div><span class="rumbles-up">8</span><span class="comments-count">1</span>`);
    return response(404, "no");
  };

  const dry = await runSync({ root, now, weekly: true, dryRun: true, fetchImpl, env: {} });
  assert.equal(dry.dry_run, true);
  assert.equal(existsSync(join(root, "state/algo-weights.json")), false);
  assert.equal(existsSync(join(root, "analytics/metrics-latest.json")), false);

  const first = await runSync({ root, now, weekly: true, dryRun: false, fetchImpl, env: {} });
  assert.equal(first.snapshot.weekly.ran, true);
  assert.equal(first.snapshot.weekly.reason, "updated");
  assert.ok(existsSync(join(root, "analytics/metrics-latest.json")));
  const weights = JSON.parse(readFileSync(join(root, "state/algo-weights.json"), "utf8"));
  assert.equal(weights.week, "2026-W51");
  assert.ok(weights.source_weights.twitch > 0.35);
  assert.ok(Math.abs(Object.values(weights.source_weights).reduce((a, b) => a + b, 0) - 1) < 1e-9);
  assert.ok(weights.history.length >= 1);
  const csvRecord = first.snapshot.records.find((r) => r.episode === "ep-a");
  assert.equal(csvRecord.metrics.hold_3s, 0.72);
  assert.equal(csvRecord.metrics.completion_rate, 0.88);
  assert.equal(csvRecord.csv_import.file, "analytics/imports/tiktok-export.csv");

  // A daily run at a non-weekly time does not touch weights.
  const daily = await runSync({ root, now: Date.parse("2026-12-21T12:00:00.000Z"), weekly: false, dryRun: false, fetchImpl, env: {} });
  assert.equal(daily.weights.week, "2026-W51");
});

test("initial state files hold briefing baselines and no invented history", () => {
  const w = initialAlgoWeights();
  assert.deepEqual(w.source_weights, { twitch: 0.35, social: 0.30, search: 0.25, alt: 0.10 });
  assert.equal(w.platform_playbooks.youtube_long.weights.ctr, 0.30);
  assert.equal(w.platform_playbooks.youtube_long.weights.avd, 0.30);
  assert.equal(w.platform_playbooks.youtube_long.weights.satisfaction, 0.20);
  assert.equal(w.platform_playbooks.youtube_long.weights.originality, 0.15);
  assert.equal(w.platform_playbooks.youtube_long.weights.relevance, 0.05);
  assert.equal(w.platform_playbooks.dailymotion.upload_enabled, false);
  assert.deepEqual(w.history, []);
  assert.equal(w.long_duration.canonical_long_duration_s, 576);
  assert.equal(w.long_duration.accepted_range_s[0], 574);
  assert.equal(w.long_duration.accepted_range_s[1], 578);
  assert.equal(w.long_duration.weekly_bandit_stretch_duration_s.target_s, 618);
  assert.equal(w.archetype_bandit.arms.target_duration_bucket[AVD_STRETCH_618_ARM].target_s, 618);
  const h = initialChannelHealth();
  assert.equal(h.platforms.youtube_long.upload_enabled, true);
  assert.equal(h.platforms.youtube_long.reused_or_inauthentic_warnings, 0);
  assert.equal(h.platforms.dailymotion.upload_enabled, false);
  for (const rec of Object.values(h.platforms)) assert.deepEqual(rec.history, []);
  assert.equal(asFraction(0.035), 0.035);
  assert.equal(asFraction(3.5), 0.035);
});

test("Q9 weekly bandit arm avd_stretch_618s enables only at YT Long 7d AVD >= 0.52 and view share >= 50%", () => {
  assert.equal(CANONICAL_LONG_DURATION_S, 576);
  assert.equal(AVD_STRETCH_618_ARM, "avd_stretch_618s");
  const enabled = avdStretch618Eligibility({ youtubeLong7dAvd: 0.52, youtubeLongViewShare: 0.50 });
  assert.equal(enabled.enabled, true);
  assert.equal(enabled.target_s, 618);
  assert.equal(enabled.accepted_range_s[0], 616);
  assert.equal(enabled.accepted_range_s[1], 620);
  assert.equal(avdStretch618Eligibility({ youtubeLong7dAvd: 55, youtubeLongViewShare: 60 }).enabled, true, "percent input accepted");
  assert.equal(avdStretch618Eligibility({ youtubeLong7dAvd: 0.519, youtubeLongViewShare: 0.60 }).enabled, false);
  assert.equal(avdStretch618Eligibility({ youtubeLong7dAvd: 0.60, youtubeLongViewShare: 0.499 }).enabled, false);
  assert.equal(avdStretch618Eligibility({}).enabled, false, "missing metrics fail closed");
  assert.equal(selectLongDurationArm({ youtubeLong7dAvd: 0.60, youtubeLongViewShare: 0.60 }).arm, AVD_STRETCH_618_ARM);
  assert.equal(selectLongDurationArm({ youtubeLong7dAvd: 0.50, youtubeLongViewShare: 0.60 }).arm, "canonical_576s");
});

test("Q12 TikTok Studio CSV importer maps header aliases and canonical columns without inventing values", async () => {
  const root = tmpRoot();
  mkdirSync(join(root, "analytics/imports"), { recursive: true });
  mkdirSync(join(root, "loop"), { recursive: true });
  writeFileSync(join(root, "analytics/imports/tiktok-studio-posts-2026-12-17.csv"), [
    "Post title,Post link,Post time,Total views,Likes,Comments,Shares,Favorites,Average watch time,Watched full video (%),Total viewers,Traffic source: For You",
    '"One HP clutch, ranked",https://www.tiktok.com/@x/video/tt1,2026-12-17 10:00,1200,30,4,6,2,0:12,45.5,900,62.5',
  ].join("\n"));
  writeFileSync(join(root, "analytics/imports/tiktok-studio-overview-2026-12-16.csv"), [
    "Date,Video views,Profile views,Likes,Comments,Shares",
    "2026-12-16,5000,120,300,40,25",
  ].join("\n"));
  assert.equal(TIKTOK_STUDIO_HEADER_ALIASES.title.includes("Video title"), true);
  assert.equal(TIKTOK_STUDIO_HEADER_ALIASES.saves.includes("Favorites"), true);
  assert.equal(TIKTOK_STUDIO_HEADER_ALIASES.fyp_share_pct.includes("For You (%)"), true);
  const rows = readTikTokStudioImports(root);
  const post = rows.find((r) => r.kind === "post_level");
  assert.equal(post.title, "One HP clutch, ranked");
  assert.equal(post.id, "tt1");
  assert.equal(post.views, 1200);
  assert.equal(post.likes, 30);
  assert.equal(post.comments, 4);
  assert.equal(post.shares, 6);
  assert.equal(post.saves, 2);
  assert.equal(post.avg_watch_time_s, 12);
  assert.equal(post.completion_pct, 45.5);
  assert.equal(post.reached_audience, 900);
  assert.equal(post.fyp_share_pct, 62.5);
  const overview = rows.find((r) => r.kind === "overview_daily");
  assert.equal(overview.date, "2026-12-16");
  assert.equal(overview.views, 5000);
  assert.equal(overview.profile_views, 120);
  assert.equal(overview.likes, 300);
  assert.equal(overview.comments, 40);
  assert.equal(overview.shares, 25);

  writeFileSync(join(root, "loop/published-meta.json"), JSON.stringify({ version: 1, items: {
    a: { episode: "ep-tt", platform: "tiktok", kind: "short", id: "tt1", url: "https://www.tiktok.com/@x/video/tt1", publishedAt: new Date(NOW - 90 * HOUR).toISOString() },
  } }));
  writeFileSync(join(root, "loop/perf.json"), JSON.stringify({ version: 1, items: {} }));
  const tiktokHtml = `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify({ x: { stats: { playCount: 1000, diggCount: 10, commentCount: 1, shareCount: 2, collectCount: 1 } } })}</script>`;
  const fetchImpl = async () => response(200, tiktokHtml);
  const snapshot = await collectMetrics({ root, now: NOW, fetchImpl, env: {} });
  const rec = snapshot.records.find((r) => r.episode === "ep-tt");
  assert.equal(rec.metrics.avg_watch_time_s, 12);
  assert.equal(rec.metrics.completion_pct, 45.5);
  assert.equal(rec.metrics.completion_rate, 0.455);
  assert.equal(rec.metrics.reached_audience, 900);
  assert.equal(rec.metrics.fyp_share_pct, 62.5);
  assert.equal(rec.metrics.views, 1200);
  assert.equal(rec.metrics.saves, 2);
  assert.equal(rec.csv_import.file, "analytics/imports/tiktok-studio-posts-2026-12-17.csv");
  assert.equal(rec.csv_import.kind, "post_level");
});
