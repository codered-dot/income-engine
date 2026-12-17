/**
 * Pure math for the zero-spend weekly self-learning loop.
 *
 * Source of every formula and threshold:
 *   plans/AI-STUDIO-VIRALITY-BRIEFING-2026-12-17.md sections 2.1-2.6, 5.2, 5.3.
 *
 * No network calls and no invented metrics live here. When a required real
 * metric is missing, a score returns null instead of a guessed number.
 */

export const SOURCE_KEYS = Object.freeze(["twitch", "social", "search", "alt"]);
export const SOURCE_FLOOR = 0.05;
export const SOURCE_CEILING = 0.55;
export const WEEKLY_MIN_AGE_HOURS = 72;
export const WEEKLY_MAX_AGE_DAYS = 21;
export const WEEKLY_TAU = 0.15;
export const WEEKLY_EXPLORATION_FLOOR = 0.10;
export const ARCHETYPE_DIMENSIONS = Object.freeze([
  "narrative_angle",
  "short_archetype",
  "long_archetype",
  "lut_id",
  "caption_palette_id",
  "target_duration_bucket",
]);

// Q9 canonical Long duration and weekly bandit stretch arm.
export const CANONICAL_LONG_DURATION_S = 576.0;
export const LONG_DURATION_TOLERANCE_S = 2.0;
export const LONG_DURATION_ACCEPTED_RANGE_S = Object.freeze([574.0, 578.0]);
export const AVD_STRETCH_618_ARM = "avd_stretch_618s";
export const AVD_STRETCH_618_DURATION_S = 618.0;
export const AVD_STRETCH_618_ACCEPTED_RANGE_S = Object.freeze([616.0, 620.0]);
export const AVD_STRETCH_618_ENABLED_ONLY_IF = Object.freeze({
  youtube_long_7d_avd_min: 0.52,
  youtube_long_channel_view_share_min: 0.50,
});

export const YOUTUBE_LONG_WEIGHT_KEYS = Object.freeze([
  "ctr",
  "avd",
  "satisfaction",
  "originality",
  "relevance",
]);

export function clip01(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(1, Math.max(0, n));
}

/** Accept a fraction (0.55) or a percentage (55) and return a fraction. */
export function asFraction(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return n > 1 ? n / 100 : n;
}

function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function nonNegative(value) {
  const n = finite(value);
  return n === null ? null : Math.max(0, n);
}

function safeRatio(numerator, denominator) {
  const n = finite(numerator);
  const d = Number(denominator);
  if (n === null || !Number.isFinite(d) || d <= 0) return null;
  return clip01(n / d);
}

function logRatio(value, cap) {
  const n = nonNegative(value);
  if (n === null) return null;
  return Math.log1p(n) / Math.log1p(cap);
}

/**
 * Episode Success Score E in [0,1] (briefing section 5.2).
 * platform: youtube|tiktok|rumble|odysee. kind: short|long.
 * Returns null when a required metric is absent.
 */
export function episodeSuccessScore({ platform, kind, metrics } = {}) {
  const p = String(platform || "").toLowerCase();
  const k = String(kind || "").toLowerCase();
  const m = metrics || {};
  if (p === "youtube" && k === "long") {
    // These formulas take fractions exactly as written: CTR 0.08, AVP 0.55, hold_30s 0.75.
    const ctr = finite(m.CTR ?? m.ctr);
    const avp = finite(m.AVP ?? m.averageViewPercentage ?? m.avp);
    const hold30 = finite(m.hold_30s ?? m.hold30s ?? m.hold_30s_pct);
    const engaged = nonNegative(m.engagedViews ?? m.engaged_views);
    const parts = [
      safeRatio(ctr, 0.08),
      safeRatio(avp, 0.55),
      safeRatio(hold30, 0.75),
      logRatio(engaged, 10000),
    ];
    if (parts.some((v) => v === null)) return null;
    return Number((0.30 * clip01(parts[0]) + 0.35 * clip01(parts[1]) + 0.20 * clip01(parts[2]) + 0.15 * clip01(parts[3])).toFixed(6));
  }
  if (p === "youtube" && k === "short") {
    // These formulas take fractions exactly as written: hold_3s 0.80, AVP 1.05.
    const hold3 = finite(m.hold_3s ?? m.hold3s ?? m.hold_3s_pct);
    const avp = finite(m.AVP ?? m.averageViewPercentage ?? m.avp);
    const engaged = nonNegative(m.engagedViews ?? m.engaged_views);
    const parts = [
      safeRatio(hold3, 0.80),
      safeRatio(avp, 1.05),
      logRatio(engaged, 25000),
    ];
    if (parts.some((v) => v === null)) return null;
    return Number((0.35 * clip01(parts[0]) + 0.35 * clip01(parts[1]) + 0.30 * clip01(parts[2])).toFixed(6));
  }
  if (["tiktok", "rumble", "odysee"].includes(p)) {
    const views7d = nonNegative(m.views_7d ?? m.views7d);
    const shares = nonNegative(m.shares ?? 0);
    const saves = nonNegative(m.saves ?? 0);
    const comments = nonNegative(m.comments ?? 0);
    if (views7d === null) return null;
    const reach = logRatio(views7d, 10000);
    const engagement = (shares + 2 * saves + comments) / (Math.max(views7d, 1) * 0.04);
    return Number((0.50 * clip01(reach) + 0.50 * clip01(engagement)).toFixed(6));
  }
  return null;
}

/** True when published_at is aged 72h..21d at `now`. */
export function isEligibleForWeeklyEvaluation(publishedAt, now = Date.now()) {
  const published = typeof publishedAt === "number" ? publishedAt : Date.parse(publishedAt || "");
  const nowMs = typeof now === "number" ? now : Date.parse(now);
  if (!Number.isFinite(published) || !Number.isFinite(nowMs)) return false;
  const ageHours = (nowMs - published) / 3_600_000;
  return ageHours >= WEEKLY_MIN_AGE_HOURS && ageHours <= WEEKLY_MAX_AGE_DAYS * 24;
}

/** Pearson correlation over aligned pairs; 0 when undefined (n<2 or zero variance). */
export function pearsonCorrelation(xs, ys) {
  const pairs = [];
  const length = Math.min(Array.isArray(xs) ? xs.length : 0, Array.isArray(ys) ? ys.length : 0);
  for (let i = 0; i < length; i += 1) {
    const x = finite(xs[i]);
    const y = finite(ys[i]);
    if (x !== null && y !== null) pairs.push([x, y]);
  }
  if (pairs.length < 2) return 0;
  const meanX = pairs.reduce((sum, [x]) => sum + x, 0) / pairs.length;
  const meanY = pairs.reduce((sum, [, y]) => sum + y, 0) / pairs.length;
  let cov = 0;
  let varX = 0;
  let varY = 0;
  for (const [x, y] of pairs) {
    const dx = x - meanX;
    const dy = y - meanY;
    cov += dx * dy;
    varX += dx * dx;
    varY += dy * dy;
  }
  if (varX <= 0 || varY <= 0) return 0;
  return cov / Math.sqrt(varX * varY);
}

/**
 * w_k(t+1) = clip(w_k * exp(0.25*r_k), 0.05, 0.55) / sum_j clip(...).
 * Missing source weights fall back to the briefing defaults.
 */
export function updateSourceWeights({ current = {}, correlations = {} } = {}) {
  const defaults = { twitch: 0.35, social: 0.30, search: 0.25, alt: 0.10 };
  const raw = {};
  let sum = 0;
  for (const key of SOURCE_KEYS) {
    const base = finite(current[key]) ?? defaults[key];
    const r = finite(correlations[key]) ?? 0;
    const bounded = Math.min(SOURCE_CEILING, Math.max(SOURCE_FLOOR, base * Math.exp(0.25 * r)));
    raw[key] = bounded;
    sum += bounded;
  }
  return Object.fromEntries(SOURCE_KEYS.map((key) => [key, raw[key] / sum]));
}

/**
 * Boltzmann softmax P(a)=exp(E(a)/tau)/sum_b exp(E(b)/tau), tau=0.15,
 * with at least a 10% exploration floor for every active arm (capped at
 * 1/n when the active set itself makes 10% each impossible).
 */
export function softmaxProbabilities(arms, { tau = WEEKLY_TAU, minExploration = WEEKLY_EXPLORATION_FLOOR } = {}) {
  const rows = (Array.isArray(arms) ? arms : Object.entries(arms || {}).map(([id, value]) => ({ id, ...(typeof value === "object" ? value : { mean: value }) })))
    .filter((arm) => arm && arm.active !== false && arm.id !== undefined);
  if (!rows.length) return {};
  const n = rows.length;
  const floor = Math.min(minExploration, 1 / n);
  const maxMean = Math.max(...rows.map((arm) => finite(arm.mean) ?? 0));
  const weights = rows.map((arm) => Math.exp(((finite(arm.mean) ?? 0) - maxMean) / tau));
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  let probs = weights.map((w) => w / total);
  // Raise any arm below the floor, then take the extra proportionally from arms above it.
  const fixed = new Map();
  for (let guard = 0; guard < n + 2; guard += 1) {
    let changed = false;
    const free = [];
    let freeWeight = 0;
    for (let i = 0; i < n; i += 1) {
      if (fixed.has(i)) continue;
      if (probs[i] < floor - 1e-12) {
        fixed.set(i, floor);
        changed = true;
      } else {
        free.push(i);
        freeWeight += probs[i];
      }
    }
    if (!changed) break;
    const remaining = Math.max(0, 1 - fixed.size * floor);
    if (!free.length) break;
    for (const i of free) probs[i] = freeWeight > 0 ? (probs[i] / freeWeight) * remaining : remaining / free.length;
    for (const [i, value] of fixed) probs[i] = value;
  }
  return Object.fromEntries(rows.map((arm, i) => [String(arm.id), probs[i]]));
}

/** Add one trial to one arm and store running mean success E. */
export function updateArm(arm, successScore) {
  const score = clip01(successScore);
  if (score === null) return arm;
  const prev = arm && Number.isFinite(Number(arm.mean)) ? Number(arm.mean) : 0;
  const prevTrials = arm && Number.isFinite(Number(arm.trials)) ? Number(arm.trials) : 0;
  const trials = prevTrials + 1;
  const mean = (prev * prevTrials + score) / trials;
  return { mean: Number(mean.toFixed(6)), trials, active: arm?.active !== false };
}

/** Update archetype/anti-template bandit arms from one real episode with its E score. */
export function updateArchetypeBandit({ bandit, episode, successScore } = {}) {
  const dimensions = ARCHETYPE_DIMENSIONS;
  const arms = {};
  const sourceArms = bandit?.arms || {};
  for (const dim of dimensions) {
    const next = { ...(sourceArms[dim] || {}) };
    const value = episode?.[dim];
    if (value !== undefined && value !== null && value !== "" && clip01(successScore) !== null) {
      next[String(value)] = updateArm(next[String(value)] || { mean: 0, trials: 0 }, successScore);
    }
    arms[dim] = next;
  }
  const probabilities = {};
  for (const dim of dimensions) {
    const entries = Object.entries(arms[dim]).map(([id, arm]) => ({ id, ...arm }));
    probabilities[dim] = entries.length ? softmaxProbabilities(entries) : {};
  }
  return {
    tau: finite(bandit?.tau) ?? WEEKLY_TAU,
    min_exploration: finite(bandit?.min_exploration) ?? WEEKLY_EXPLORATION_FLOOR,
    dimensions: [...dimensions],
    arms,
    probabilities,
  };
}

/**
 * YouTube Long weight shift: if r_AVD - r_CTR > 0.25, shift +0.03 from CTR
 * toward AVD, clamped ±0.10 from baseline. Sum stays 1.
 */
export function updateYouTubeLongWeights({ baseline, current, rCtr = 0, rAvd = 0 } = {}) {
  const base = { ctr: 0.30, avd: 0.30, satisfaction: 0.20, originality: 0.15, relevance: 0.05, ...(baseline || {}) };
  const cur = { ...base, ...(current || {}) };
  const trigger = Number(rAvd) - Number(rCtr);
  const early = {
    ctr: base.ctr - 0.03,
    avd: base.avd + 0.03,
    satisfaction: base.satisfaction,
    originality: base.originality,
    relevance: base.relevance,
  };
  const deprecated = Object.fromEntries(YOUTUBE_LONG_WEIGHT_KEYS.map((key) => [key, cur[key]]));
  if (!(trigger > 0.25)) {
    if (deprecated.ctr >= base.ctr - 0.10 - 1e-12 && deprecated.ctr <= base.ctr + 0.10 + 1e-12) {
      return { shifted: false, trigger, weights: deprecated, baseline: base };
    }
    // An earlier week's shift stays in place (still clamped); this week does not add another step.
    return { shifted: false, trigger, weights: deprecated, baseline: base };
  }
  const nextCtr = Math.min(base.ctr + 0.10, Math.max(base.ctr - 0.10, cur.ctr - 0.03));
  const nextAvd = Math.min(base.avd + 0.10, Math.max(base.avd - 0.10, cur.avd + 0.03));
  const moved = cur.ctr - nextCtr;
  return {
    shifted: true,
    trigger,
    delta_ctr: -moved,
    delta_avd: moved,
    weights: {
      ctr: Number(nextCtr.toFixed(6)),
      avd: Number(nextAvd.toFixed(6)),
      satisfaction: cur.satisfaction,
      originality: cur.originality,
      relevance: cur.relevance,
    },
    baseline: base,
  };
}

export function initialSourceWeights() {
  return { twitch: 0.35, social: 0.30, search: 0.25, alt: 0.10 };
}

/**
 * Initial state/algo-weights.json content. Every number is a briefing baseline;
 * no performance data is invented.
 */
/**
 * Q9 weekly bandit stretch arm. Enabled only when YouTube Long 7d AVD >= 0.52
 * AND YouTube Long represents >= 50% of channel views.
 */
export function avdStretch618Eligibility({ youtubeLong7dAvd = null, youtubeLongViewShare = null } = {}) {
  const avd = asFraction(youtubeLong7dAvd);
  const share = asFraction(youtubeLongViewShare);
  const avdOk = avd !== null && avd >= AVD_STRETCH_618_ENABLED_ONLY_IF.youtube_long_7d_avd_min;
  const shareOk = share !== null && share >= AVD_STRETCH_618_ENABLED_ONLY_IF.youtube_long_channel_view_share_min;
  return {
    enabled: avdOk && shareOk,
    arm: AVD_STRETCH_618_ARM,
    target_s: AVD_STRETCH_618_DURATION_S,
    accepted_range_s: [...AVD_STRETCH_618_ACCEPTED_RANGE_S],
    youtube_long_7d_avd: avd,
    youtube_long_view_share: share,
    reasons: [
      ...(avdOk ? [] : [`youtube_long_7d_avd ${avd} < ${AVD_STRETCH_618_ENABLED_ONLY_IF.youtube_long_7d_avd_min}`]),
      ...(shareOk ? [] : [`youtube_long_view_share ${share} < ${AVD_STRETCH_618_ENABLED_ONLY_IF.youtube_long_channel_view_share_min}`]),
    ],
  };
}

/** Pick the canonical 576 s Long master or the enabled 618 s bandit stretch. */
export function selectLongDurationArm({ youtubeLong7dAvd = null, youtubeLongViewShare = null } = {}) {
  const stretch = avdStretch618Eligibility({ youtubeLong7dAvd, youtubeLongViewShare });
  if (stretch.enabled) {
    return { arm: AVD_STRETCH_618_ARM, target_s: AVD_STRETCH_618_DURATION_S, accepted_range_s: [...AVD_STRETCH_618_ACCEPTED_RANGE_S], stretch };
  }
  return { arm: "canonical_576s", target_s: CANONICAL_LONG_DURATION_S, accepted_range_s: [...LONG_DURATION_ACCEPTED_RANGE_S], stretch };
}

export function initialAlgoWeights({ now = "2026-12-17T00:00:00.000Z" } = {}) {
  const ytLongBase = { ctr: 0.30, avd: 0.30, satisfaction: 0.20, originality: 0.15, relevance: 0.05 };
  const arms = Object.fromEntries(ARCHETYPE_DIMENSIONS.map((dim) => [dim, {}]));
  arms.target_duration_bucket = {
    canonical_576s: { mean: 0, trials: 0, active: true, target_s: CANONICAL_LONG_DURATION_S },
    [AVD_STRETCH_618_ARM]: {
      mean: 0,
      trials: 0,
      active: true,
      target_s: AVD_STRETCH_618_DURATION_S,
      enabled_only_if: { ...AVD_STRETCH_618_ENABLED_ONLY_IF },
    },
  };
  return {
    version: 1,
    schema: "algo-weights-v1",
    updated_at: now,
    week: null,
    note: "Initial weights from AI-STUDIO-VIRALITY-BRIEFING-2026-12-17.md sections 2 and 5 plus AI Studio Q9/Q3 answers. No performance observations yet.",
    source_weights: initialSourceWeights(),
    source_bounds: { floor: SOURCE_FLOOR, ceiling: SOURCE_CEILING },
    long_duration: {
      canonical_long_duration_s: CANONICAL_LONG_DURATION_S,
      tolerance_s: LONG_DURATION_TOLERANCE_S,
      accepted_range_s: [...LONG_DURATION_ACCEPTED_RANGE_S],
      per_platform_override_rule: "one canonical 576.0 s Long master across all Long platforms",
      weekly_bandit_stretch_duration_s: {
        arm: AVD_STRETCH_618_ARM,
        target_s: AVD_STRETCH_618_DURATION_S,
        enabled_only_if: { ...AVD_STRETCH_618_ENABLED_ONLY_IF },
      },
    },
    platform_playbooks: {
      youtube_long: {
        weights: ytLongBase,
        baseline: ytLongBase,
        retention_shift: { rule: "if r_AVD - r_CTR > 0.25 shift +0.03 CTR->AVD, clamp +/-0.10 from baseline", applied: false, last_trigger: null },
      },
      youtube_shorts: {
        weights: { hold_3s: 0.35, average_percentage_viewed: 0.30, originality: 0.20, engagement: 0.10, topic_search: 0.05 },
        baseline: { hold_3s: 0.35, average_percentage_viewed: 0.30, originality: 0.20, engagement: 0.10, topic_search: 0.05 },
      },
      tiktok: {
        weights: { completion_rewatch: 0.35, hold_3s_5s: 0.25, originality: 0.20, shares_saves_comments: 0.15, search_seo: 0.05 },
        baseline: { completion_rewatch: 0.35, hold_3s_5s: 0.25, originality: 0.20, shares_saves_comments: 0.15, search_seo: 0.05 },
      },
      rumble: {
        weights: { early_watch_velocity_duration: 0.35, title_category_keyword: 0.25, likes_comments: 0.20, subscriber_feed_ctr: 0.10, freshness: 0.10 },
        baseline: { early_watch_velocity_duration: 0.35, title_category_keyword: 0.25, likes_comments: 0.20, subscriber_feed_ctr: 0.10, freshness: 0.10 },
      },
      odysee: {
        weights: { exact_match_title_tags: 0.35, upload_freshness: 0.25, lbc_effective_amount: 0.20, view_velocity_fire_comment: 0.15, channel_authority: 0.05 },
        baseline: { exact_match_title_tags: 0.35, upload_freshness: 0.25, lbc_effective_amount: 0.20, view_velocity_fire_comment: 0.15, channel_authority: 0.05 },
      },
      dailymotion: {
        weights: { search_tag_category_seo: 0.30, views_last_hour_day_completion: 0.30, publisher_trust_partner_originality: 0.20, hd_metadata: 0.15, playlist_embed_retention: 0.05 },
        baseline: { search_tag_category_seo: 0.30, views_last_hour_day_completion: 0.30, publisher_trust_partner_originality: 0.20, hd_metadata: 0.15, playlist_embed_retention: 0.05 },
        upload_enabled: false,
        paused: true,
      },
    },
    archetype_bandit: {
      tau: WEEKLY_TAU,
      min_exploration: WEEKLY_EXPLORATION_FLOOR,
      dimensions: [...ARCHETYPE_DIMENSIONS],
      arms,
      probabilities: arms,
    },
    history: [],
  };
}

export function initialChannelHealth({ now = "2026-12-17T00:00:00.000Z" } = {}) {
  const healthy = () => ({
    upload_enabled: true,
    pipeline_mode: "normal",
    remediation: {},
    streaks: {},
    near_zero_remediated_streak: 0,
    paused_until_utc: null,
    diagnostic_test: null,
    reused_or_inauthentic_warnings: 0,
    history: [],
  });
  return {
    version: 1,
    schema: "channel-health-v1",
    updated_at: now,
    note: "Initial healthy state; no performance observations yet.",
    pipeline_mode: "normal",
    platforms: {
      youtube_shorts: healthy(),
      youtube_long: healthy(),
      tiktok: healthy(),
      rumble: healthy(),
      odysee: healthy(),
      dailymotion: {
        upload_enabled: false,
        pipeline_mode: "normal",
        paused: true,
        reason: "Dailymotion stays paused until the three unpause gates in the briefing pass.",
        remediation: {},
        streaks: {},
        near_zero_remediated_streak: 0,
        paused_until_utc: null,
        diagnostic_test: null,
        history: [],
      },
    },
  };
}

export function initialEpisodeHistory({ now = "2026-12-17T00:00:00.000Z" } = {}) {
  return {
    version: 1,
    schema: "episode-history-v1",
    updated_at: now,
    note: "No episodes recorded yet; fill only from real published episode observations. Record format follows AI Studio Q3 episode_history_record_format.",
    episodes: [],
  };
}

const FORMAT_BY_PLATFORM = {
  youtube: (kind) => (String(kind).toLowerCase() === "short" ? "youtube_shorts" : "youtube_long"),
  tiktok: () => "tiktok",
  rumble: () => "rumble",
  odysee: () => "odysee",
  dailymotion: () => "dailymotion",
};

export function healthKey(platform, kind) {
  const fn = FORMAT_BY_PLATFORM[String(platform || "").toLowerCase()];
  return fn ? fn(kind) : String(platform || "").toLowerCase();
}

function ensureHealthPlatform(state, key) {
  state.platforms = state.platforms && typeof state.platforms === "object" ? state.platforms : {};
  if (!state.platforms[key]) {
    state.platforms[key] = {
      upload_enabled: true,
      pipeline_mode: "normal",
      remediation: {},
      streaks: {},
      near_zero_remediated_streak: 0,
      paused_until_utc: null,
      diagnostic_test: null,
      history: [],
    };
  }
  const rec = state.platforms[key];
  rec.streaks = rec.streaks || {};
  rec.remediation = rec.remediation || {};
  rec.history = Array.isArray(rec.history) ? rec.history : [];
  if (typeof rec.upload_enabled !== "boolean") rec.upload_enabled = !rec.paused;
  return rec;
}

function bumpStreak(rec, id, condition) {
  const prev = Number(rec.streaks[id] || 0);
  rec.streaks[id] = condition ? prev + 1 : 0;
  return rec.streaks[id];
}

/**
 * Deterministic section 5.3 state machine.
 * observations: [{platform, kind, episode, published_at, metrics, remediated?, diagnostic_test?}]
 * Returns a new channel-health state. Never deletes or replaces videos.
 */
export function advanceChannelHealth({ state, observations = [], now = Date.now() } = {}) {
  const next = JSON.parse(JSON.stringify(state || initialChannelHealth()));
  next.platforms = next.platforms && typeof next.platforms === "object" ? next.platforms : {};
  const nowMs = typeof now === "number" ? now : Date.parse(now);
  const nowIso = new Date(nowMs).toISOString();
  const sorted = [...observations].sort((a, b) => (Date.parse(a.published_at || 0) || 0) - (Date.parse(b.published_at || 0) || 0));

  for (const obs of sorted) {
    const platform = String(obs.platform || "").toLowerCase();
    const kind = String(obs.kind || "").toLowerCase();
    if (!platform) continue;
    const key = obs.health_key || healthKey(platform, kind);
    const rec = ensureHealthPlatform(next, key);
    const m = obs.metrics || {};
    const engaged = finite(m.engagedViews ?? m.engaged_views);
    const hold3 = asFraction(m.hold_3s ?? m.hold3s);
    const hold30 = asFraction(m.hold_30s ?? m.hold30s);
    const views = finite(m.views ?? m.views_7d);
    const views48 = finite(m.views_48h ?? m.views_48h_count);
    const views72 = finite(m.views_72h);
    const impressions = finite(m.impressions);
    const ctr = asFraction(m.CTR ?? m.ctr);
    const avd = asFraction(m.AVD ?? m.avd ?? m.averageViewPercentage);
    const decision = { at: nowIso, episode: obs.episode || null, platform, kind, triggers: [] };

    // Circuit-breaker diagnostic test result after the 7-day pause.
    if (obs.diagnostic_test === true && rec.paused && rec.paused_until_utc) {
      const eligibleAt = Date.parse(rec.paused_until_utc);
      if (nowMs >= eligibleAt && views72 !== null) {
        if (views72 >= 300) {
          rec.upload_enabled = true;
          rec.paused = false;
          rec.paused_until_utc = null;
          rec.pipeline_mode = "normal";
          rec.remediation = {};
          rec.streaks = {};
          rec.near_zero_remediated_streak = 0;
          rec.diagnostic_test = { ...(rec.diagnostic_test || {}), status: "passed", result: "unpaused", evaluated_at: nowIso, views_72h: views72 };
          decision.triggers.push("diagnostic_test_passed");
        } else {
          rec.upload_enabled = false;
          rec.paused = true;
          rec.diagnostic_test = {
            ...(rec.diagnostic_test || {}),
            status: "failed_keep_paused",
            result: "keep_paused",
            evaluated_at: nowIso,
            views_72h: views72,
            focus_on_healthy_platforms: true,
            healthy_platform_min_E: 0.45,
          };
          rec.permanent_focus_on_healthy_platforms = true;
          decision.triggers.push("diagnostic_test_failed_keep_paused");
        }
        rec.history.push(decision);
        continue;
      }
    }

    if (key === "youtube_shorts") {
      const failedHook = engaged !== null && hold3 !== null && engaged < 150 && hold3 < 0.60;
      const streak = bumpStreak(rec, "hook_swipe_away", failedHook);
      if (streak === 3) {
        next.pipeline_mode = "recovery_remediate";
        rec.pipeline_mode = "recovery_remediate";
        rec.remediation = {
          ...rec.remediation,
          hook_cut_pattern_id: "climax_first_3cut",
          hook_cut_seconds: 0.65,
          hook_micro_cuts_inside_2_6s: 4,
          hook_caption_size_multiplier: 1.2,
          start_pure_peak_action: true,
          fade_in: false,
        };
        decision.triggers.push("yt_shorts_hook_swipe_away");
      }
      const suppression = engaged !== null && hold3 !== null && engaged < 100 && hold3 >= 0.70;
      const supStreak = bumpStreak(rec, "classifier_suppression", suppression);
      if (supStreak === 3) {
        next.pipeline_mode = "recovery_remediate";
        rec.pipeline_mode = "recovery_remediate";
        rec.remediation = {
          ...rec.remediation,
          strict_anti_aggregator_escalation: true,
          full_bleed_zoom_min: 1.22,
          max_clips_per_short: 2,
          forensic_slowmo_breakdown: true,
          slowmo_factor: 0.45,
          slowmo_min_runtime_share: 0.40,
          telemetry_box: true,
          comparative_split_screen: true,
          rotate_synth_timbre: true,
          rotate_caption_palette: true,
          short_cadence_hours: 48,
          short_cadence_days: 7,
        };
        decision.triggers.push("yt_shorts_classifier_suppression");
      }
    }

    if (key === "tiktok" && kind === "short") {
      const suppression = views48 !== null && views48 < 250;
      const supStreak = bumpStreak(rec, "classifier_suppression", suppression);
      if (supStreak === 3) {
        next.pipeline_mode = "recovery_remediate";
        rec.pipeline_mode = "recovery_remediate";
        rec.remediation = {
          ...rec.remediation,
          strict_anti_aggregator_escalation: true,
          full_bleed_zoom_min: 1.22,
          max_clips_per_short: 2,
          forensic_slowmo_breakdown: true,
          slowmo_factor: 0.45,
          slowmo_min_runtime_share: 0.40,
          telemetry_box: true,
          comparative_split_screen: true,
          rotate_synth_timbre: true,
          rotate_caption_palette: true,
          short_cadence_hours: 48,
          short_cadence_days: 7,
        };
        decision.triggers.push("tiktok_classifier_suppression");
      }
    }

    if (key === "youtube_long") {
      const packaging = impressions !== null && ctr !== null && impressions < 500 && ctr < 0.035;
      const packStreak = bumpStreak(rec, "packaging_rejection", packaging);
      if (packStreak === 3) {
        next.pipeline_mode = "recovery_remediate";
        rec.pipeline_mode = "recovery_remediate";
        rec.remediation = {
          ...rec.remediation,
          thumbnail_spec: {
            ban_dark_busy_screenshots: true,
            require_split_compare: true,
            brightness_boost_pct: 15,
            badge_max_words: 2,
          },
          narrative_angle_constraint: {
            pure_curiosity_gap_question_titles: true,
            max_title_chars: 48,
          },
        };
        decision.triggers.push("yt_long_packaging_rejection");
      }
      const retention = ctr !== null && avd !== null && ctr >= 0.05 && avd < 0.32;
      const retStreak = bumpStreak(rec, "retention_collapse", retention);
      if (retStreak === 3) {
        next.pipeline_mode = "recovery_remediate";
        rec.pipeline_mode = "recovery_remediate";
        rec.remediation = {
          ...rec.remediation,
          long_target_duration: { min_seconds: 555, max_seconds: 595, min_label: "9m15s", max_label: "9m55s" },
          chapter_reset_seconds: 95,
          pattern_reset_seconds: 14,
          shift_synth_energy_progression: true,
        };
        decision.triggers.push("yt_long_retention_collapse");
      }
      // Hold-30s failures do not have a separate threshold in section 5.3; keep raw streak unset.
      void hold30;
    }

    // N=5 near-zero across 5 consecutive remediated runs: circuit breaker.
    const remediated = obs.remediated === true || rec.pipeline_mode === "recovery_remediate";
    const nearZero = views !== null ? views < 100 : (views48 !== null ? views48 < 100 : null);
    if (remediated && nearZero !== null) {
      if (nearZero) rec.near_zero_remediated_streak = Number(rec.near_zero_remediated_streak || 0) + 1;
      else rec.near_zero_remediated_streak = 0;
      if (rec.near_zero_remediated_streak >= 5 && rec.upload_enabled !== false) {
        rec.upload_enabled = false;
        rec.paused = true;
        rec.paused_until_utc = new Date(nowMs + 7 * 24 * 60 * 60 * 1000).toISOString();
        rec.diagnostic_test = {
          required: true,
          status: "scheduled",
          eligible_at_utc: rec.paused_until_utc,
          max_clip_age_hours: 18,
          dual_frame_split_screen: true,
          views_threshold_72h: 300,
          keep_paused_if_below: 300,
        };
        rec.pipeline_mode = "recovery_remediate";
        rec.near_zero_remediated_streak = 0;
        decision.triggers.push("near_zero_circuit_breaker_7d_pause");
      }
    }

    if (decision.triggers.length) rec.history.push(decision);
  }

  next.updated_at = nowIso;
  return next;
}

/**
 * Check if the 7-day circuit-breaker diagnostic episode may run now. The
 * diagnostic must use clips <= 18h old and a dual-frame split-screen edit.
 */
export function diagnosticTestEligibility({ health, platform, kind, now = Date.now(), clipAgeHours = null } = {}) {
  const key = healthKey(platform, kind);
  const rec = health?.platforms?.[key];
  if (!rec || !rec.paused || rec.upload_enabled !== false) return { allowed: false, reason: "not_paused" };
  const nowMs = typeof now === "number" ? now : Date.parse(now);
  const eligibleMs = Date.parse(rec.paused_until_utc || rec.diagnostic_test?.eligible_at_utc || "");
  if (!Number.isFinite(eligibleMs) || nowMs < eligibleMs) {
    return { allowed: false, reason: "cooldown_active", paused_until_utc: rec.paused_until_utc || null };
  }
  if (clipAgeHours === null || !Number.isFinite(Number(clipAgeHours))) {
    return { allowed: false, reason: "max_clip_age_hours_required" };
  }
  if (Number(clipAgeHours) > 18) return { allowed: false, reason: "clips_older_than_18h" };
  return {
    allowed: true,
    diagnostic_test: true,
    max_clip_age_hours: 18,
    dual_frame_split_screen: true,
    test_views_threshold_72h: 300,
  };
}

/**
 * Weekly optimizer helper: update source weights, archetype bandit, and the
 * YouTube Long CTR/AVD weights from real weekly samples. Only episodes aged
 * 72h..21d are eligible. With fewer than two eligible samples nothing is
 * changed and reason "insufficient_data" is returned.
 */
export function weeklyWeightUpdate({ weights, samples = [], now = Date.now() } = {}) {
  const base = weights ? JSON.parse(JSON.stringify(weights)) : initialAlgoWeights();
  const nowMs = typeof now === "number" ? now : Date.parse(now);
  const nowIso = new Date(nowMs).toISOString();
  const eligible = samples.filter((sample) => isEligibleForWeeklyEvaluation(sample.published_at, nowMs));
  if (eligible.length < 2) {
    return {
      weights: base,
      changed: false,
      reason: "insufficient_data",
      eligible: eligible.length,
      evaluated: samples.length,
    };
  }
  const sourceScores = {};
  for (const key of SOURCE_KEYS) {
    const xs = [];
    const ys = [];
    for (const sample of eligible) {
      const s = finite(sample.source_scores?.[key]);
      const e = finite(sample.weekly_mean_E);
      if (s !== null && e !== null) {
        xs.push(s);
        ys.push(e);
      }
    }
    sourceScores[key] = pearsonCorrelation(xs, ys);
  }
  const nextSource = updateSourceWeights({ current: base.source_weights, correlations: sourceScores });
  const next = { ...base, source_weights: nextSource };

  // Archetype and anti-template bandit.
  let bandit = next.archetype_bandit || initialAlgoWeights().archetype_bandit;
  for (const sample of eligible) {
    if (!sample.attributes || finite(sample.E) === null) continue;
    bandit = updateArchetypeBandit({ bandit, episode: sample.attributes, successScore: sample.E });
  }
  next.archetype_bandit = bandit;

  // YouTube Long CTR/AVD shift.
  const ytLong = eligible.filter((sample) => String(sample.platform || "").toLowerCase() === "youtube" && String(sample.kind || "").toLowerCase() === "long" && finite(sample.metrics?.views) !== null);
  let shift = { shifted: false, trigger: 0 };
  if (ytLong.length >= 2) {
    const views = ytLong.map((s) => finite(s.metrics.views));
    const ctrs = ytLong.map((s) => asFraction(s.metrics.CTR ?? s.metrics.ctr));
    const avds = ytLong.map((s) => asFraction(s.metrics.AVD ?? s.metrics.avd ?? s.metrics.averageViewPercentage));
    const rCtr = pearsonCorrelation(ctrs, views);
    const rAvd = pearsonCorrelation(avds, views);
    const baseWeights = next.platform_playbooks?.youtube_long?.baseline || initialAlgoWeights().platform_playbooks.youtube_long.baseline;
    const currentWeights = next.platform_playbooks?.youtube_long?.weights || baseWeights;
    shift = updateYouTubeLongWeights({ baseline: baseWeights, current: currentWeights, rCtr, rAvd });
    next.platform_playbooks = next.platform_playbooks || {};
    next.platform_playbooks.youtube_long = {
      ...(next.platform_playbooks.youtube_long || {}),
      weights: shift.weights,
      baseline: baseWeights,
      retention_shift: {
        rule: "if r_AVD - r_CTR > 0.25 shift +0.03 CTR->AVD, clamp +/-0.10 from baseline",
        applied: shift.shifted,
        last_trigger: Number((Number(rAvd) - Number(rCtr)).toFixed(6)),
        last_r_ctr: Number(rCtr.toFixed(6)),
        last_r_avd: Number(rAvd.toFixed(6)),
      },
    };
  }
  next.updated_at = nowIso;
  next.week = isoWeekKey(nowMs);
  next.history = [...(Array.isArray(base.history) ? base.history : []), {
    at: nowIso,
    week: next.week,
    eligible_samples: eligible.length,
    correlations: sourceScores,
    source_weights: nextSource,
    youtube_long_shift: shift.shifted ? { delta_ctr: shift.delta_ctr, delta_avd: shift.delta_avd, trigger: shift.trigger } : { applied: false, trigger: shift.trigger ?? 0 },
  }].slice(-104);
  return {
    weights: next,
    changed: true,
    reason: "updated",
    eligible: eligible.length,
    evaluated: samples.length,
    correlations: sourceScores,
    source_weights: nextSource,
    youtube_long_shift: shift,
  };
}

/** True only on Sunday 02:00 UTC (the weekly slot) unless forced. */
export function isWeeklyRunTime(now = Date.now(), { force = false } = {}) {
  if (force) return true;
  const d = new Date(now);
  return d.getUTCDay() === 0 && d.getUTCHours() === 2;
}

/** ISO week key (Monday start) used to avoid running the weekly update twice. */
export function isoWeekKey(now = Date.now()) {
  const d = new Date(now);
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((date - yearStart) / 86_400_000) + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}
