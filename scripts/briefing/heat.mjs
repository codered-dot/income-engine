/**
 * Deterministic trend heat scoring for the pre-run virality briefing.
 *
 * Every formula here is copied from
 * plans/AI-STUDIO-VIRALITY-BRIEFING-2026-12-17.md section 1.2 and 1.4.
 * No external metrics are invented: a missing number scores as zero and is
 * listed in the caller's evidence record.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const CATEGORIES = Object.freeze([
  "games",
  "news",
  "sports",
  "entertainment",
  "tech",
  "viral_moments",
  "seasonal",
  "movies_tv",
  "music",
  "lifestyle",
  "weird_funny",
  "science",
  "animals",
]);

export const DEFAULT_SOURCE_WEIGHTS = Object.freeze({
  twitch: 0.35,
  social: 0.3,
  search: 0.25,
  alt: 0.1,
});

export const STALE_AFTER_HOURS = 6;
export const MIN_HEAT = 62;
export const FALLBACK_MIN_HEAT = 52;
export const MIN_NON_TWITCH_SOURCES = 2;
export const MIN_SOURCE_SCORE = 25;
export const MIN_FRESH_CLIPS = 48;
export const MIN_DISJOINT_POOL = 40;

const CATEGORY_KEYWORDS = {
  games: [
    "game", "gaming", "gamer", "esports", "twitch", "steam", "playstation", "xbox", "nintendo",
    "valorant", "fortnite", "minecraft", "roblox", "league of legends", "dota", "gta", "call of duty",
    "counter-strike", "cs2", "apex legends", "overwatch", "pubg", "world of warcraft", "elden ring",
    "speedrun", "patch notes", "nerf", "buff", "hitbox", "clips", "highlights", "gameplay",
  ],
  sports: [
    "nfl", "nba", "mlb", "nhl", "soccer", "football", "basketball", "baseball", "tennis", "golf",
    "cricket", "rugby", "boxing", "ufc", "mma", "formula 1", "f1", "premier league", "champions league",
    "world cup", "olympics", "playoffs", "super bowl", "world series", "match", "vs", "score", "coach",
    "quarterback", "touchdown", "goal", "referee",
  ],
  news: [
    "breaking", "news", "election", "president", "senate", "congress", "court", "supreme court",
    "police", "storm", "hurricane", "earthquake", "wildfire", "economy", "inflation", "tariff",
    "government", "minister", "parliament", "war", "ceasefire", "protest", "weather", "traffic",
  ],
  tech: [
    "ai", "artificial intelligence", "openai", "google", "apple", "microsoft", "meta", "nvidia",
    "iphone", "android", "windows", "linux", "software", "hardware", "chip", "semiconductor",
    "cybersecurity", "hack", "startup", "engine", "api", "robot", "open source", "programming",
    "gadget", "app", "cloud", "quantum",
  ],
  entertainment: [
    "celebrity", "actor", "actress", "singer", "concert", "awards", "oscars", "grammy", "emmy",
    "reality", "tv show", "series", "netflix", "disney", "marvel", "trailer", "premiere", "red carpet",
    "influencer", "podcast", "streamer", "celebrity news",
  ],
  viral_moments: [
    "viral", "caught on camera", "goes viral", "moment", "reaction", "challenge", "trend", "fyp",
    "tiktok", "shorts", "clip", "unexpected", "shocking", "insane", "must see", "watch",
  ],
  seasonal: [
    "christmas", "xmas", "hanukkah", "new year", "new year's", "holiday", "thanksgiving", "halloween",
    "summer", "winter", "spring", "autumn", "black friday", "cyber monday", "valentine", "easter",
    "mother's day", "father's day", "back to school", "snow", "heatwave",
  ],
  movies_tv: [
    "movie", "film", "box office", "cinema", "tv", "episode", "season", "finale", "season finale",
    "sitcom", "drama", "thriller", "horror", "animation", "anime", "documentary", "cast", "director",
    "streaming", "hulu", "hbo", "prime video", "paramount",
  ],
  music: [
    "song", "album", "single", "artist", "band", "rapper", "tour", "tour dates", "chart", "billboard",
    "spotify", "playlist", "lyrics", "remix", "concert", "festival", "grammys", "music video", "hit",
  ],
  lifestyle: [
    "recipe", "food", "cooking", "travel", "fashion", "beauty", "fitness", "workout", "wellness",
    "home", "garden", "diy", "parenting", "relationship", "dating", "career", "money", "saving",
    "budget", "minimalism", "coffee", "restaurant",
  ],
  weird_funny: [
    "funny", "hilarious", "prank", "fail", "fails", "weird", "bizarre", "odd", "cats", "dog",
    "meme", "comedy", "stand-up", "joke", "awkward", "unbelievable", "cringe", "blooper",
  ],
  science: [
    "science", "nasa", "space", "spacex", "rocket", "moon", "mars", "telescope", "study", "research",
    "discovery", "fossil", "dinosaur", "physics", "chemistry", "biology", "climate", "ocean",
    "experiment", "asteroid", "scientist", "university",
  ],
  animals: [
    "animal", "animals", "dog", "puppy", "cat", "kitten", "bird", "whale", "shark", "lion", "tiger",
    "bear", "panda", "elephant", "zoo", "wildlife", "pet", "aquarium", "reptile", "horse", "cow",
  ],
};

/** Classify a free-text trending term into one of the briefing categories. */
export function classifyCategory(text, hint = null) {
  const value = String(text ?? "").toLowerCase();
  if (hint) {
    const key = String(hint).toLowerCase().replace(/[^a-z]+/g, "_").replace(/^_|_$/g, "");
    const aliases = {
      games: "games", gaming: "games", esports: "games", sports: "sports", news: "news",
      tech: "tech", technology: "tech", entertainment: "entertainment",
      viral_moments: "viral_moments", viral: "viral_moments", seasonal: "seasonal",
      movies_tv: "movies_tv", movies: "movies_tv", tv: "movies_tv", music: "music",
      lifestyle: "lifestyle", weird_funny: "weird_funny", funny: "weird_funny",
      science: "science", animals: "animals",
    };
    if (aliases[key]) return aliases[key];
  }
  let best = null;
  let bestScore = 0;
  for (const category of CATEGORIES) {
    for (const token of CATEGORY_KEYWORDS[category]) {
      if (!value.includes(token)) continue;
      const score = token.length + (value.startsWith(token) ? 4 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = category;
      }
    }
  }
  return best || "news";
}

export function slugifyTopic(value) {
  return String(value ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function round(value, digits = 4) {
  if (!Number.isFinite(value)) return 0;
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

export function percentile(values, p) {
  const list = (Array.isArray(values) ? values : []).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  if (!list.length) return 0;
  const idx = (list.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return list[lo];
  return list[lo] + (list[hi] - list[lo]) * (idx - lo);
}

/** Normalised Shannon entropy H_b = -sum(p ln p) / ln(B). */
export function broadcasterEntropy(items) {
  const counts = new Map();
  for (const item of items || []) {
    const key = String(item?.broadcaster_id ?? item?.broadcaster_name ?? item?.broadcaster ?? item?.creator ?? "").trim();
    if (!key) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const total = [...counts.values()].reduce((sum, n) => sum + n, 0);
  const B = counts.size;
  if (!total || B <= 1) return 0;
  let entropy = 0;
  for (const n of counts.values()) {
    const p = n / total;
    entropy -= p * Math.log(p);
  }
  return round(entropy / Math.log(B), 6);
}

function clipDimensions(clip) {
  const width = Number(clip?.width ?? clip?.video_width ?? clip?.resolution_width ?? 0);
  const height = Number(clip?.height ?? clip?.video_height ?? clip?.resolution_height ?? 0);
  if (width >= 1920 && height >= 1080) return { width, height };
  if (width >= 1080 && height >= 1080) return { width, height };
  const label = String(clip?.resolution ?? clip?.quality ?? "");
  const m = /(\d{3,4})\s*[x×]\s*(\d{3,4})/.exec(label);
  if (m) return { width: Number(m[1]), height: Number(m[2]) };
  if (Number(label) >= 1080) return { width: 1920, height: Number(label) };
  return { width: 0, height: 0 };
}

/** S_twitch from section 1.2. Only real clip numbers enter. */
export function twitchScore({ clips = [], now = Date.now() } = {}) {
  const fresh = [];
  for (const clip of clips) {
    const created = Date.parse(clip?.created_at ?? clip?.createdAt ?? "");
    const duration = Number(clip?.duration ?? clip?.seconds ?? 0);
    if (!Number.isFinite(created)) continue;
    const ageHours = (now - created) / 3_600_000;
    const dims = clipDimensions(clip);
    const resolutionOk = (dims.width >= 1920 && dims.height >= 1080) || (dims.width >= 1080 && dims.height >= 1080);
    if (ageHours < 0 || ageHours > 48) continue;
    if (!(duration >= 8 && duration <= 60)) continue;
    if (!resolutionOk) continue;
    const views = Number(clip?.views ?? clip?.view_count ?? clip?.viewCount ?? 0);
    if (!Number.isFinite(views) || views < 0) continue;
    fresh.push({ ...clip, ageHours, views, vph: views / Math.max(ageHours, 1) });
  }
  const N48 = fresh.length;
  const Vp75 = percentile(fresh.map((c) => c.vph), 0.75);
  const top40 = fresh
    .slice()
    .sort((a, b) => b.views - a.views)
    .slice(0, 40);
  const H_b = broadcasterEntropy(top40);
  const S_twitch = Math.min(
    100,
    35 * Math.min(1, N48 / 60)
      + 45 * Math.min(1, Math.log(1 + Vp75) / Math.log(1 + 5000))
      + 20 * H_b,
  );
  return {
    score: round(S_twitch, 4),
    S_twitch: round(S_twitch, 4),
    N48,
    Vp75: round(Vp75, 4),
    H_b,
    fresh_clip_ids: fresh.map((c) => String(c.id ?? c.clip_id ?? c.clipId ?? "")).filter(Boolean),
  };
}

/** S_social from section 1.2. */
export function socialScore({ virlo_views_per_hour = 0, momentum_label = null, tiktok = null } = {}) {
  const vph = Math.max(0, Number(virlo_views_per_hour) || 0);
  const M_virlo = Math.max(0, Math.min(1, vph / 50000) * 60 + (String(momentum_label || "").toLowerCase() === "rising" ? 15 : 0));
  const views = Number(tiktok?.views ?? tiktok?.tag_view_count ?? 0) || 0;
  const shares = Number(tiktok?.shares ?? tiktok?.share_count ?? 0) || 0;
  const shareToView = views > 0 ? shares / Math.max(views, 1) : 0;
  const M_tt = Number.isFinite(shareToView) ? Math.min(25, shareToView * 2500) : 0;
  const S_social = Math.min(100, M_virlo + M_tt);
  return {
    score: round(S_social, 4),
    S_social: round(S_social, 4),
    M_virlo: round(M_virlo, 4),
    M_tt: round(M_tt, 4),
    virlo_views_per_hour: vph,
    momentum_label: momentum_label || null,
    tiktok_views: views,
    tiktok_shares: shares,
    tiktok_share_to_view: round(shareToView, 6),
  };
}

export function wikiZ({ views_last_24h = 0, baseline_7d_mean = 0, baseline_7d_std = 0 } = {}) {
  const v = Number(views_last_24h) || 0;
  const mean = Number(baseline_7d_mean) || 0;
  const std = Number(baseline_7d_std) || 0;
  return (v - mean) / Math.max(std, 100);
}

/** S_search from section 1.2. */
export function searchScore({
  google_trends_hit = false,
  wiki_z = 0,
  yt_suggest_velocity_hits = 0,
  hn_points_48h = 0,
} = {}) {
  const gt = google_trends_hit ? 35 : 0;
  const wiki = 25 * Math.min(1, Math.max(0, Number(wiki_z) || 0) / 4);
  const yt = 20 * Math.min(1, Math.max(0, Number(yt_suggest_velocity_hits) || 0) / 8);
  const hn = 20 * Math.min(1, Math.max(0, Number(hn_points_48h) || 0) / 250);
  const S_search = Math.min(100, gt + wiki + yt + hn);
  return {
    score: round(S_search, 4),
    S_search: round(S_search, 4),
    google_trends_component: gt,
    wiki_component: round(wiki, 4),
    youtube_component: round(yt, 4),
    hacker_news_component: round(hn, 4),
  };
}

const clampNonNeg = (value) => Math.max(0, Number(value) || 0);
const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

/**
 * Q7 exact deterministic S_alt equations (AI Studio answer 2026-12-17).
 * Bands: S_rumble 0..40, S_dailymotion 0..30, S_odysee_gap 0..30, total 0..100.
 */
export function altScore({
  rumble_topic_views_24h = 0,
  rumble_matches_24h = 0,
  dm_vph_sum_top10 = 0,
  dm_views_24h_sum_top10 = 0,
  s_twitch = 0,
  s_search = 0,
  odysee_today_count = 0,
  odysee_top_views_24h = 0,
} = {}) {
  const rv = clampNonNeg(rumble_topic_views_24h);
  const rm = clampNonNeg(rumble_matches_24h);
  const s_rumble = Math.min(40, 28 * Math.min(1, Math.log1p(rv) / Math.log1p(25000)) + 12 * Math.min(1, rm / 5));

  const dv = clampNonNeg(dm_vph_sum_top10);
  const d24 = clampNonNeg(dm_views_24h_sum_top10);
  const s_dailymotion = Math.min(30, 18 * Math.min(1, Math.log1p(dv) / Math.log1p(150)) + 12 * Math.min(1, Math.log1p(d24) / Math.log1p(5000)));

  const demand = (Number(s_twitch) + Number(s_search)) / 200;
  const odysee_demand_bonus = 0.7 * demand + 0.3 * Math.min(1, Math.log1p(clampNonNeg(odysee_top_views_24h)) / Math.log1p(1500));
  const supply_saturation = Math.min(1, clampNonNeg(odysee_today_count) / 8);
  const s_odysee_gap = Math.min(30, round2(30 * odysee_demand_bonus * (1 - 0.80 * supply_saturation)));

  const s_alt_total = Math.min(100, s_rumble + s_dailymotion + s_odysee_gap);
  return {
    score: round(s_alt_total, 4),
    S_alt: round(s_alt_total, 4),
    s_alt_total: round(s_alt_total, 4),
    s_rumble: round(s_rumble, 4),
    s_dailymotion: round(s_dailymotion, 4),
    s_odysee_gap,
    demand: round(demand, 6),
    odysee_demand_bonus: round(odysee_demand_bonus, 6),
    supply_saturation: round(supply_saturation, 6),
    rumble_component: round(s_rumble, 4),
    dailymotion_component: round(s_dailymotion, 4),
    odysee_component: s_odysee_gap,
  };
}

// ---------------------------------------------------------------------------
// Q10 hybrid_platform_gated_master dispatch model (exact AI Studio answer).
// ---------------------------------------------------------------------------
export const OPERATING_MODEL = "hybrid_platform_gated_master";
export const MIN_CLEAN_POOL = 76;
export const MIN_PLATFORMS_TO_RUN_EPISODE = 1;
export const PLATFORM_FLOORS = Object.freeze({
  youtube_shorts: 52.0,
  youtube_long: 52.0,
  tiktok: 52.0,
  rumble: 35.0,
  odysee: 32.0,
  dailymotion: 35.0,
});
export const PRIMARY_PLATFORM_FLOORS = Object.freeze({ youtube_shorts: 52.0, youtube_long: 52.0, tiktok: 52.0 });
export const ALT_PLATFORM_FLOORS = Object.freeze({ rumble: 35.0, odysee: 32.0, dailymotion: 35.0 });
export const EPISODES_PER_DAY = Object.freeze({ default: 1, max_burst: 2, burst_min_gap_hours: 8, burst_candidate_heat_min: 70.0, burst_requires_second_disjoint_pool: true });

export function platformDispatch({ platform, heat_score = 0, upload_enabled = false } = {}) {
  const floor = PLATFORM_FLOORS[platform];
  if (floor === undefined) return { platform, publish: false, skip_publish: true, reason: "SKIP_NO_PLATFORM_TREND", floor: null };
  const publish = upload_enabled === true && Number(heat_score) >= floor;
  return {
    platform,
    publish,
    skip_publish: !publish,
    reason: publish ? null : "SKIP_NO_PLATFORM_TREND",
    floor,
    heat_score: Number(heat_score),
  };
}

export function saturationPenalty(count) {
  return Math.min(35, 7 * Math.max(0, Number(count) || 0));
}

export function cooldownPenalty({ publishedAt = null, now = Date.now() } = {}) {
  if (!publishedAt) return 0;
  const ms = Date.parse(publishedAt);
  if (!Number.isFinite(ms)) return 0;
  const ageHours = (now - ms) / 3_600_000;
  if (ageHours < 0) return 0;
  if (ageHours <= 48) return 100;
  if (ageHours <= 5 * 24) return 25;
  return 0;
}

export function cooldownPenaltyForTopic(topic, { history = [], now = Date.now() } = {}) {
  const key = slugifyTopic(topic);
  const records = Array.isArray(history)
    ? history
    : Array.isArray(history?.episodes)
      ? history.episodes
      : Object.values(history?.episodes || {});
  let worst = 0;
  for (const record of records || []) {
    const name = slugifyTopic(record?.game ?? record?.topic ?? record?.name ?? record?.subject ?? "");
    if (!name || (name !== key && !name.includes(key) && !key.includes(name))) continue;
    const when = record?.published_at ?? record?.publishedAt ?? record?.at ?? record?.date ?? record?.rendered_at;
    const penalty = cooldownPenalty({ publishedAt: when, now });
    if (penalty > worst) worst = penalty;
  }
  return worst;
}

export function loadSourceWeights(root, fallback = DEFAULT_SOURCE_WEIGHTS) {
  const file = root ? join(root, "state/algo-weights.json") : null;
  let data = null;
  try {
    if (file && existsSync(file)) data = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    data = null;
  }
  const candidates = [
    data?.source_weights,
    data?.briefing_source_weights,
    data?.weights?.source,
    data?.coefficients,
    data,
  ];
  for (const raw of candidates) {
    if (!raw || typeof raw !== "object") continue;
    const w = {
      twitch: Number(raw.twitch ?? raw.S_twitch ?? NaN),
      social: Number(raw.social ?? raw.S_social ?? NaN),
      search: Number(raw.search ?? raw.S_search ?? NaN),
      alt: Number(raw.alt ?? raw.S_alt ?? NaN),
    };
    if (Object.values(w).every((v) => Number.isFinite(v) && v >= 0)) {
      const sum = w.twitch + w.social + w.search + w.alt;
      if (sum > 0 && Math.abs(sum - 1) <= 0.02) {
        return {
          twitch: Math.round((w.twitch / sum) * 1e6) / 1e6,
          social: Math.round((w.social / sum) * 1e6) / 1e6,
          search: Math.round((w.search / sum) * 1e6) / 1e6,
          alt: Math.round((w.alt / sum) * 1e6) / 1e6,
        };
      }
    }
  }
  return { ...fallback };
}

export function totalHeat({
  S_twitch = 0,
  S_social = 0,
  S_search = 0,
  S_alt = 0,
  P_sat = 0,
  P_cool = 0,
  weights = DEFAULT_SOURCE_WEIGHTS,
} = {}) {
  const w = { ...DEFAULT_SOURCE_WEIGHTS, ...weights };
  const raw = w.twitch * S_twitch + w.social * S_social + w.search * S_search + w.alt * S_alt - P_sat - P_cool;
  const H_total = Math.max(0, raw);
  return {
    heat_score: round(H_total, 4),
    raw: round(raw, 4),
    weights: { twitch: round(w.twitch, 4), social: round(w.social, 4), search: round(w.search, 4), alt: round(w.alt, 4) },
  };
}

/** Section 1.4 evidence gate. Each check is returned so no failure is hidden. */
export function evaluateAcceptance({
  heat_score = 0,
  P_sat = 0,
  non_twitch_sources = [],
  now = Date.now(),
} = {}) {
  const reasons = [];
  const heat = Number(heat_score) || 0;
  const sat = Number(P_sat) || 0;
  const freshValid = (non_twitch_sources || []).filter((s) => {
    if (!s || s.source === "twitch") return false;
    if (!["virlo", "google_trends", "wikipedia", "hacker_news", "youtube", "tiktok"].includes(s.source)) return false;
    if (Number(s.http_status) !== 200) return false;
    if (!/^https?:\/\//.test(String(s.evidence_url || ""))) return false;
    const at = Date.parse(s.checked_at_utc || "");
    if (!Number.isFinite(at)) return false;
    const ageHours = (now - at) / 3_600_000;
    if (ageHours < 0 || ageHours > STALE_AFTER_HOURS) return false;
    return Number(s.score) >= MIN_SOURCE_SCORE;
  });
  const heatPass = heat >= MIN_HEAT;
  const fallbackPass = heat >= FALLBACK_MIN_HEAT && sat <= 7;
  if (!heatPass && !fallbackPass) {
    reasons.push(heat >= FALLBACK_MIN_HEAT
      ? `heat_score ${round(heat, 2)} is in fallback range but P_sat ${round(sat, 2)} > 7`
      : `heat_score ${round(heat, 2)} < ${FALLBACK_MIN_HEAT}`);
  }
  if (freshValid.length < MIN_NON_TWITCH_SOURCES) {
    reasons.push(`only ${freshValid.length} fresh non-Twitch source(s) >= ${MIN_SOURCE_SCORE}; need ${MIN_NON_TWITCH_SOURCES}`);
  }
  return {
    accepted: reasons.length === 0,
    reasons,
    heat_pass: heatPass,
    fallback_pass: fallbackPass,
    non_twitch_valid_sources: freshValid.map((s) => s.source),
    non_twitch_valid_count: freshValid.length,
  };
}

export function freshnessProblems(items, now = Date.now(), label = "signal") {
  const problems = [];
  for (const item of items || []) {
    const at = Date.parse(item?.checked_at_utc ?? item?.checked_at ?? "");
    if (!Number.isFinite(at)) {
      problems.push(`${label} has no valid checked_at_utc`);
      continue;
    }
    const ageHours = (now - at) / 3_600_000;
    if (ageHours < 0) problems.push(`${label} checked_at_utc is in the future`);
    else if (ageHours > STALE_AFTER_HOURS) {
      problems.push(`${label} is stale: ${round(ageHours, 2)}h old (max ${STALE_AFTER_HOURS}h)`);
    }
  }
  return problems;
}
