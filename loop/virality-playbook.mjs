/**
 * Per-platform virality playbook from
 * plans/AI-STUDIO-VIRALITY-BRIEFING-2026-12-17.md sections 1.3-1.4, 2.1-2.6,
 * updated word-for-word from bridge/out/2026-12-17-virality-open-questions-answer.md
 * Q3, Q4, Q5, Q6, Q9, Q10, Q12.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_ROOT = fileURLToPath(new URL("..", import.meta.url));
export const PLAYBOOK_FILE = "loop/virality-playbooks-2026.json";
export const PLATFORM_KEYS = ["youtube_shorts", "youtube_long", "tiktok", "rumble", "odysee", "dailymotion"];
export const ENABLED_WITHOUT_DAILYMOTION = ["youtube_shorts", "youtube_long", "tiktok", "rumble", "odysee"];
export const ANTI_TEMPLATE_ATTRIBUTES = ["lut_id", "caption_palette_id", "synth_key", "hook_cut_pattern_id"];
export const Q3_ROTATION = Object.freeze({
  vs_t_minus_1_min_diff: 3,
  vs_t_minus_1_min_bpm_diff: 6,
  vs_t_minus_2_to_5_min_diff: 2,
  tuple_cooldown_episodes: 10,
});
export const PLATFORM_HEAT_FLOORS_FALLBACK = Object.freeze({
  youtube_shorts: 52.0,
  youtube_long: 52.0,
  tiktok: 52.0,
  rumble: 35.0,
  odysee: 32.0,
  dailymotion: 35.0,
});

export function antiTemplateConfig(playbooks = null) {
  const data = playbooks || loadViralityPlaybooks();
  const cfg = data?.anti_template;
  if (!cfg?.allowed_values) throw new Error("ANTI_TEMPLATE_CONFIG_MISSING");
  return cfg;
}

/** sha256(lut_id|caption_palette_id|synth_key|hook_cut_pattern_id) */
export function antiTemplateTupleHash(fp) {
  if (!fp || typeof fp !== "object") throw new Error("ANTI_TEMPLATE_FINGERPRINT_MISSING");
  const payload = `${fp.lut_id}|${fp.caption_palette_id}|${fp.synth_key}|${fp.hook_cut_pattern_id}`;
  return createHash("sha256").update(payload).digest("hex");
}

function fingerprintOf(record) {
  if (!record || typeof record !== "object") return null;
  const nested = record.anti_template_fingerprint || record.anti_template || null;
  const src = nested && typeof nested === "object" ? nested : record;
  const fp = {
    lut_id: src.lut_id ?? null,
    caption_palette_id: src.caption_palette_id ?? null,
    synth_key: src.synth_key ?? null,
    synth_bpm: Number(src.synth_bpm),
    hook_cut_pattern_id: src.hook_cut_pattern_id ?? null,
  };
  if (!fp.lut_id || !fp.caption_palette_id || !fp.synth_key || !fp.hook_cut_pattern_id) return null;
  fp.tuple_hash = typeof src.tuple_hash === "string" && /^[a-f0-9]{64}$/.test(src.tuple_hash)
    ? src.tuple_hash
    : antiTemplateTupleHash(fp);
  return fp;
}

function orderedHistory(history) {
  const rows = Array.isArray(history) ? history.slice() : [];
  const withDate = rows.filter((row) => Number.isFinite(Date.parse(row?.published_at_utc || row?.published_at || row?.at || "")));
  if (withDate.length === rows.length && rows.length > 1) {
    return rows.sort((a, b) => Date.parse(b.published_at_utc || b.published_at || b.at) - Date.parse(a.published_at_utc || a.published_at || a.at));
  }
  return rows;
}

/** Q3 rotation rule: t-1 >=3/4 attrs and |bpm diff|>=6; t-2..5 >=2/4; exact tuple cooldown 10. */
export function validateAntiTemplateRotation(current, history = [], playbooks = null) {
  const cfg = antiTemplateConfig(playbooks);
  const allowed = cfg.allowed_values;
  const failures = [];
  const fp = fingerprintOf(current);
  if (!fp) return { ok: false, failures: ["current anti-template fingerprint is missing required attributes"], tuple_hash: null };
  if (!(fp.lut_id in allowed.lut_id)) failures.push(`unknown lut_id ${fp.lut_id}`);
  if (!(fp.caption_palette_id in allowed.caption_palette_id)) failures.push(`unknown caption_palette_id ${fp.caption_palette_id}`);
  if (!(fp.synth_key in allowed.synth_key)) failures.push(`unknown synth_key ${fp.synth_key}`);
  if (!(fp.hook_cut_pattern_id in allowed.hook_cut_pattern_id)) failures.push(`unknown hook_cut_pattern_id ${fp.hook_cut_pattern_id}`);
  if (!allowed.synth_bpm_allowed.includes(fp.synth_bpm)) failures.push(`synth_bpm ${fp.synth_bpm} not in ${allowed.synth_bpm_allowed.join(",")}`);
  const computed = antiTemplateTupleHash(fp);
  if (fp.tuple_hash && fp.tuple_hash !== computed) failures.push("tuple_hash does not match sha256(lut_id|caption_palette_id|synth_key|hook_cut_pattern_id)");
  const prior = orderedHistory(history).map(fingerprintOf).filter(Boolean);
  const last10 = prior.slice(0, Q3_ROTATION.tuple_cooldown_episodes);
  if (last10.some((p) => p.tuple_hash === computed)) failures.push(`exact tuple ${computed.slice(0, 12)}… appeared in the last ${Q3_ROTATION.tuple_cooldown_episodes} episodes`);
  const diffCount = (a, b) => ANTI_TEMPLATE_ATTRIBUTES.filter((k) => a[k] !== b[k]).length;
  let diffLast = null;
  if (prior.length) {
    const p1 = prior[0];
    diffLast = diffCount(fp, p1);
    const bpmDiff = Math.abs(fp.synth_bpm - p1.synth_bpm);
    if (diffLast < Q3_ROTATION.vs_t_minus_1_min_diff) failures.push(`differs in ${diffLast}/4 attributes from t-1 (need >=${Q3_ROTATION.vs_t_minus_1_min_diff})`);
    if (!(bpmDiff >= Q3_ROTATION.vs_t_minus_1_min_bpm_diff)) failures.push(`|synth_bpm_t - synth_bpm_t-1| = ${bpmDiff} < ${Q3_ROTATION.vs_t_minus_1_min_bpm_diff}`);
    const window = prior.slice(1, 5).map((p, i) => {
      const d = diffCount(fp, p);
      if (d < Q3_ROTATION.vs_t_minus_2_to_5_min_diff) failures.push(`differs in ${d}/4 attributes from t-${i + 2} (need >=${Q3_ROTATION.vs_t_minus_2_to_5_min_diff})`);
      return d;
    });
    return { ok: failures.length === 0, failures, tuple_hash: computed, diff_last: diffLast, diff_window: window, history_checked: prior.length };
  }
  return { ok: failures.length === 0, failures, tuple_hash: computed, diff_last: diffLast, diff_window: [], history_checked: prior.length };
}

/** Deterministically pick the next Q3-valid tuple for a run seed. */
export function selectAntiTemplateFingerprint(history = [], { seed = "run", playbooks = null } = {}) {
  const cfg = antiTemplateConfig(playbooks);
  const allowed = cfg.allowed_values;
  const luts = Object.keys(allowed.lut_id);
  const palettes = Object.keys(allowed.caption_palette_id);
  const keys = Object.keys(allowed.synth_key);
  const bpms = [...allowed.synth_bpm_allowed];
  const patterns = Object.keys(allowed.hook_cut_pattern_id);
  const combos = [];
  for (const lut_id of luts) for (const caption_palette_id of palettes) for (const synth_key of keys) for (const synth_bpm of bpms) for (const hook_cut_pattern_id of patterns) {
    combos.push({ lut_id, caption_palette_id, synth_key, synth_bpm, hook_cut_pattern_id });
  }
  const start = createHash("sha256").update(String(seed ?? "run")).digest().readUInt32BE(0) % combos.length;
  for (let i = 0; i < combos.length; i += 1) {
    const fp = { ...combos[(start + i) % combos.length] };
    fp.tuple_hash = antiTemplateTupleHash(fp);
    const check = validateAntiTemplateRotation(fp, history, playbooks);
    if (!check.ok) continue;
    return {
      ...fp,
      tuple_hash: fp.tuple_hash,
      lut_filter: allowed.lut_id[fp.lut_id],
      palette: allowed.caption_palette_id[fp.caption_palette_id],
      synth_key_spec: allowed.synth_key[fp.synth_key],
      hook_pattern: allowed.hook_cut_pattern_id[fp.hook_cut_pattern_id],
      rotation: { diff_last: check.diff_last, diff_window: check.diff_window, history_checked: check.history_checked },
    };
  }
  throw new Error("ANTI_TEMPLATE_ROTATION_NO_VALID_TUPLE");
}

export function platformHeatFloors(playbooks = null) {
  const data = playbooks || loadViralityPlaybooks();
  const gating = data?.global?.operating_model?.per_platform_subject_gating || {};
  const floors = { ...PLATFORM_HEAT_FLOORS_FALLBACK };
  for (const [k, v] of Object.entries(gating.primary_platforms_floor || {})) if (Number.isFinite(Number(v))) floors[k] = Number(v);
  for (const [k, v] of Object.entries(gating.alt_platforms_floor || {})) if (Number.isFinite(Number(v))) floors[k] = Number(v);
  return floors;
}

const normToken = (value) => String(value ?? "").toLowerCase().replace(/^#+/, "").trim();

export function loadViralityPlaybooks(root = DEFAULT_ROOT) {
  const file = join(root || DEFAULT_ROOT, PLAYBOOK_FILE);
  if (!existsSync(file)) throw new Error(`VIRALITY_PLAYBOOK_MISSING ${file}`);
  return JSON.parse(readFileSync(file, "utf8"));
}

export function sweetSpot(platform, kind, playbooks = null) {
  const data = playbooks || loadViralityPlaybooks();
  const found = data?.platforms?.[platform]?.length_sweet_spot?.[kind];
  return found ? { min_seconds: found.min_seconds, max_seconds: found.max_seconds } : null;
}

function wordsOf(text) {
  return String(text ?? "").trim().split(/\s+/).filter(Boolean);
}

function titleOf(copy) {
  return String(copy?.title ?? copy?.caption_hook ?? copy?.caption ?? "").trim();
}

function hashtagTokens(list) {
  if (!Array.isArray(list)) return [];
  return list.map((tag) => String(tag ?? "").trim()).filter(Boolean);
}

function jaccard(a, b) {
  const setA = new Set(normToken(a).split(/[^a-z0-9]+/).filter(Boolean));
  const setB = new Set(normToken(b).split(/[^a-z0-9]+/).filter(Boolean));
  if (!setA.size && !setB.size) return 1;
  let inter = 0;
  for (const token of setA) if (setB.has(token)) inter += 1;
  const union = setA.size + setB.size - inter;
  return union ? inter / union : 0;
}

function platformKeyOf(platform) {
  const key = String(platform || "").toLowerCase();
  if (key === "youtube_short" || key === "youtube-shorts" || key === "youtube_shorts") return "youtube_shorts";
  if (key === "youtube_long" || key === "youtube-long") return "youtube_long";
  return key;
}

function thumbnailOf(copy, meta) {
  const t = copy?.thumbnail ?? meta?.thumbnail ?? null;
  if (!t) return null;
  if (typeof t === "number") return { bytes: t };
  return t;
}

function checkCaptionCues(copy, platformPlaybook, failures) {
  const cues = Array.isArray(copy?.cues) ? copy.cues : null;
  if (!cues) return;
  const words = platformPlaybook?.captions?.words || { min: 1, max: 4 };
  let lastEnd = -Infinity;
  for (const [i, cue] of cues.entries()) {
    const text = typeof cue === "string" ? cue : cue?.text ?? "";
    const count = wordsOf(text).length;
    if (count < words.min || count > words.max) failures.push(`cue ${i + 1}: ${count} words outside ${words.min}-${words.max}`);
    const start = Number(cue?.start ?? cue?.start_s);
    const end = Number(cue?.end ?? cue?.end_s);
    if (Number.isFinite(start) && Number.isFinite(end)) {
      if (end <= start) failures.push(`cue ${i + 1}: end ${end} <= start ${start}`);
      if (start < lastEnd) failures.push(`cue ${i + 1}: overlaps previous cue at ${start} < ${lastEnd}`);
      lastEnd = end;
    }
    const y = Number(cue?.y ?? cue?.y_px);
    const band = platformPlaybook?.captions?.y_px;
    if (band && Number.isFinite(y) && (y < band.min || y > band.max)) {
      failures.push(`cue ${i + 1}: y=${y} outside ${band.min}-${band.max}`);
    }
  }
}

/**
 * Deterministic check of one platform copy against the explicit briefing limits.
 * `copy` fields: title, caption/caption_hook, description, hashtags[], tags[],
 * thumbnail{bytes,width,height,badge_text/badge_words}, cues[{text,start,end,y}].
 * `meta` may include: comparisonTitles {platform: copy or title}, uploadEnabled,
 * language, category/channel, durationSeconds. Returns {ok, failures[]}.
 */
function validatePlatformCopyLegacy(platform, kind, copy = {}, meta = {}, playbooks = null) {
  const data = playbooks || loadViralityPlaybooks();
  const failures = [];
  const key = platformKeyOf(platform);
  const spec = data?.platforms?.[key];
  if (!spec) return { ok: false, failures: [`unknown platform ${platform}`] };
  const k = kind === "short" ? "short" : kind === "long" ? "long" : null;
  if (!k) return { ok: false, failures: [`unknown kind ${kind}`] };
  if (key === "youtube_shorts" && k !== "short") failures.push("youtube_shorts accepts only short copy");
  if (key === "youtube_long" && k !== "long") failures.push("youtube_long accepts only long copy");

  const metadata = spec.metadata || {};
  const title = String(copy?.title ?? "").trim();
  const description = String(copy?.description ?? copy?.caption ?? "").trim();
  const caption = String(copy?.caption ?? "");
  const captionHook = String(copy?.caption_hook ?? "");
  const hashtags = hashtagTokens(copy?.hashtags);
  const tags = Array.isArray(copy?.tags) ? copy.tags.map((t) => String(t ?? "").trim()).filter(Boolean) : [];
  const allHashtags = [
    ...hashtags,
    ...tags.filter((t) => /^#/.test(t)),
    ...(String(copy?.title ?? "").match(/#[A-Za-z0-9_]+/g) || []),
    ...(description.match(/#[A-Za-z0-9_]+/g) || []),
  ];
  const banned = new Set((data?.global?.banned_tags || []).map(normToken));
  for (const tag of allHashtags) {
    if (banned.has(normToken(tag))) failures.push(`banned tag ${tag}`);
  }

  if (key === "youtube_shorts") {
    if (!title) failures.push("title is required");
    if (title.length > metadata.title_max_chars) failures.push(`title ${title.length} chars > ${metadata.title_max_chars}`);
    const titleTags = title.match(/#[A-Za-z0-9_]+/g) || [];
    if (titleTags.length > metadata.title_hashtags_max) failures.push(`title has ${titleTags.length} hashtags > ${metadata.title_hashtags_max}`);
    if (hashtags.length !== metadata.description_hashtags) failures.push(`description hashtags ${hashtags.length}, need ${metadata.description_hashtags}`);
  }

  if (key === "youtube_long") {
    if (!title) failures.push("title is required");
    if (title.length < metadata.title_min_chars || title.length > metadata.title_max_chars) {
      failures.push(`title ${title.length} chars outside ${metadata.title_min_chars}-${metadata.title_max_chars}`);
    }
    if (description) {
      const lines = description.split(/\r?\n/);
      const firstTwo = lines.slice(0, 2).join(" ").trim();
      if (firstTwo.length > metadata.description_first_two_lines_max_chars) {
        failures.push(`description first two lines ${firstTwo.length} chars > ${metadata.description_first_two_lines_max_chars}`);
      }
      if (metadata.description_require_exact_chapter_timestamps) {
        const stamps = description.match(/^\s*\d{1,2}:\d{2}\b/gm) || [];
        if (stamps.length < 4) failures.push(`description has ${stamps.length} chapter timestamps, need >=4`);
      }
      const descTags = description.match(/#[A-Za-z0-9_]+/g) || [];
      if (descTags.length < metadata.description_hashtags_min || descTags.length > metadata.description_hashtags_max) {
        failures.push(`description hashtags ${descTags.length} outside ${metadata.description_hashtags_min}-${metadata.description_hashtags_max}`);
      }
    }
    if (tags.length) {
      const chars = tags.join(",").length;
      if (chars < metadata.tags_chars_min || chars > metadata.tags_chars_max) {
        failures.push(`tags chars ${chars} outside ${metadata.tags_chars_min}-${metadata.tags_chars_max}`);
      }
    }
  }

  if (key === "tiktok") {
    const text = captionHook || caption || title;
    if (text.length < metadata.caption_chars.min || text.length > metadata.caption_chars.max) {
      failures.push(`caption ${text.length} chars outside ${metadata.caption_chars.min}-${metadata.caption_chars.max}`);
    }
    if (hashtags.length < metadata.hashtags.min || hashtags.length > metadata.hashtags.max) {
      failures.push(`hashtags ${hashtags.length} outside ${metadata.hashtags.min}-${metadata.hashtags.max}`);
    }
  }

  if (key === "rumble") {
    if (!title) failures.push("title is required");
    if (title.length > metadata.title_max_chars) failures.push(`title ${title.length} chars > ${metadata.title_max_chars}`);
    if (tags.length < metadata.tags_min || tags.length > metadata.tags_max) failures.push(`tags ${tags.length} outside ${metadata.tags_min}-${metadata.tags_max}`);
    for (const tag of tags) if (String(tag).includes("#")) failures.push(`Rumble tag must not contain #: ${tag}`);
    if (hashtags.length) failures.push("Rumble uses tags[], not hashtags[]");
  }

  if (key === "odysee") {
    if (!title) failures.push("title is required");
    if (tags.length > metadata.tags_max) failures.push(`tags ${tags.length} > ${metadata.tags_max}`);
    for (const tag of tags) if (String(tag).includes("#")) failures.push(`Odysee tag must not contain #: ${tag}`);
    if (tags.length && tags.length !== 5) failures.push(`Odysee tags ${tags.length}, need the 5 required tag slots`);
    if (tags.length) {
      const lower = new Set(tags.map((t) => t.toLowerCase()));
      for (const req of ["gaming", "gameplay"]) if (!lower.has(req)) failures.push(`Odysee tags missing required ${req}`);
    }
    if (hashtags.length) failures.push("Odysee uses tags[], not hashtags[]");
  }

  if (key === "dailymotion") {
    if (!title) failures.push("title is required");
    if (title.length > metadata.title_max_chars) failures.push(`title ${title.length} chars > ${metadata.title_max_chars}`);
    if (tags.length < metadata.tags_min || tags.length > metadata.tags_max) failures.push(`tags ${tags.length} outside ${metadata.tags_min}-${metadata.tags_max}`);
    for (const tag of tags) if (String(tag).includes("#")) failures.push(`Dailymotion tag must not contain #: ${tag}`);
    const lang = String(meta.language ?? copy?.language ?? "").toLowerCase();
    if (!lang) failures.push("language=en is required");
    else if (lang !== "en") failures.push(`language ${lang}, need en`);
    const channel = String(meta.category ?? meta.channel ?? copy?.category ?? copy?.channel ?? "").toLowerCase();
    if (channel && !["games", "gaming", "videogames"].includes(channel)) failures.push(`category ${channel}, need games (videogames)`);
    if (meta.uploadEnabled === true) failures.push("Dailymotion is paused; upload_enabled must be false unless unpause criteria verified");
  }

  const thumb = thumbnailOf(copy, meta);
  if (thumb) {
    const limit = spec.thumbnail?.max_bytes ?? data?.global?.thumbnail_max_bytes_gate_g10;
    if (Number.isFinite(Number(thumb.bytes)) && Number(limit) && Number(thumb.bytes) > Number(limit)) {
      failures.push(`thumbnail ${thumb.bytes} bytes > ${limit}`);
    }
    if (spec.thumbnail?.width && thumb.width !== undefined && Number(thumb.width) !== spec.thumbnail.width) {
      failures.push(`thumbnail width ${thumb.width} != ${spec.thumbnail.width}`);
    }
    if (spec.thumbnail?.height && thumb.height !== undefined && Number(thumb.height) !== spec.thumbnail.height) {
      failures.push(`thumbnail height ${thumb.height} != ${spec.thumbnail.height}`);
    }
    const badgeText = thumb.badge_text ?? thumb.badge;
    const thumbWords = badgeText !== undefined ? wordsOf(badgeText).length : null;
    if (thumbWords !== null) {
      if (key === "youtube_shorts" && (thumbWords < 2 || thumbWords > 3)) failures.push(`thumbnail badge ${thumbWords} words outside 2-3`);
      if (key === "youtube_long" && (thumbWords < 2 || thumbWords > 4)) failures.push(`thumbnail badge ${thumbWords} words outside 2-4`);
      if (key === "tiktok" && thumbWords !== 3) failures.push(`thumbnail cover text ${thumbWords} words, need 3`);
      if (key === "rumble" && (thumbWords < 2 || thumbWords > 3)) failures.push(`thumbnail badge ${thumbWords} words outside 2-3`);
      if (key === "dailymotion" && thumbWords > 2) failures.push(`thumbnail badge ${thumbWords} words > 2`);
    }
    const corner = spec.thumbnail?.clean_corner;
    if (corner && thumb.focal_in_corner === true) failures.push("thumbnail focal text is inside the protected bottom-right corner");
  }

  if (meta.captionY !== undefined && spec.captions?.y_px) {
    const y = Number(meta.captionY);
    const band = spec.captions.y_px;
    if (!Number.isFinite(y) || y < band.min || y > band.max) failures.push(`caption y=${meta.captionY} outside ${band.min}-${band.max}`);
  }
  checkCaptionCues(copy, spec, failures);

  const comparisons = meta.comparisonTitles || null;
  if (comparisons && title) {
    const rows = Array.isArray(comparisons)
      ? comparisons.map((row) => ({ platform: row.platform, title: row.title ?? row.copy?.title }))
      : Object.entries(comparisons).map(([p, value]) => ({ platform: p, title: typeof value === "string" ? value : value?.title }));
    for (const row of rows) {
      if (!row.title) continue;
      const otherKey = platformKeyOf(row.platform);
      if (otherKey === key) continue;
      if (["youtube", "youtube_shorts", "youtube_long", "tiktok", "rumble", "odysee"].includes(otherKey)) {
        const sim = jaccard(title, row.title);
        if (sim >= data.global.title_jaccard_max_exclusive) failures.push(`title Jaccard ${sim.toFixed(3)} with ${row.platform} >= ${data.global.title_jaccard_max_exclusive}`);
      }
    }
  }

  return { ok: failures.length === 0, failures };
}

/**
 * Q4 unified metadata limits and Q6 caption bounds.
 * Returns {ok, failures[]}.
 */
export function validatePlatformCopy(platform, kind, copy = {}, meta = {}, playbooks = null) {
  const data = playbooks || loadViralityPlaybooks();
  const failures = [];
  const key = platformKeyOf(platform);
  const spec = data?.platforms?.[key];
  if (!spec) return { ok: false, failures: [`unknown platform ${platform}`] };
  const k = kind === "short" ? "short" : kind === "long" ? "long" : null;
  if (!k) return { ok: false, failures: [`unknown kind ${kind}`] };
  if (key === "youtube_shorts" && k !== "short") failures.push("youtube_shorts accepts only short copy");
  if (key === "youtube_long" && k !== "long") failures.push("youtube_long accepts only long copy");
  if (key === "dailymotion" && k !== "long") failures.push("dailymotion accepts only long copy");

  const metadata = spec.metadata || {};
  const title = String(copy?.title ?? "").trim();
  const description = String(copy?.description ?? copy?.caption ?? "").trim();
  const caption = String(copy?.caption ?? "");
  const captionHook = String(copy?.caption_hook ?? "");
  const hashtags = hashtagTokens(copy?.hashtags);
  const tags = Array.isArray(copy?.tags) ? copy.tags.map((t) => String(t ?? "").trim()).filter(Boolean) : [];
  const titleTags = title.match(/#[A-Za-z0-9_]+/g) || [];
  const descTags = description.match(/#[A-Za-z0-9_]+/g) || [];
  const allHashtags = [
    ...hashtags,
    ...tags.filter((t) => /^#/.test(t)),
    ...titleTags,
    ...descTags,
  ];
  const banned = new Set([
    ...(data?.global?.banned_tags || []),
    ...(metadata.banned_tags || []),
    ...(metadata.hashtags?.banned || []),
  ].map(normToken));
  for (const tag of allHashtags) {
    if (banned.has(normToken(tag))) failures.push(`banned tag ${tag}`);
  }

  if (key === "youtube_shorts") {
    if (!title) failures.push("title is required");
    const tmin = Number(metadata.title_min_chars ?? 28);
    const tmax = Number(metadata.title_max_chars ?? 50);
    if (title.length < tmin || title.length > tmax) failures.push(`title ${title.length} chars outside ${tmin}-${tmax}`);
    const maxTitleTags = Number(metadata.title_hashtags_max ?? 1);
    if (titleTags.length > maxTitleTags) failures.push(`title has ${titleTags.length} hashtags > ${maxTitleTags}`);
    if (titleTags.length === 1) {
      const atEnd = /#Shorts$/i.test(title);
      if (!atEnd || normToken(titleTags[0]) !== "shorts") failures.push("title hashtag is only allowed as optional #Shorts at the very end");
    } else if (titleTags.length > 1) {
      failures.push("title may carry zero hashtags except one optional #Shorts at the end");
    }
    const descMax = Number(metadata.desc_max_chars ?? 1200);
    if (description.length > descMax) failures.push(`description ${description.length} chars > ${descMax}`);
    const hmin = Number(metadata.description_hashtag_min ?? 3);
    const hmax = Number(metadata.description_hashtag_max ?? 4);
    if (hashtags.length < hmin || hashtags.length > hmax) failures.push(`description hashtags ${hashtags.length} outside ${hmin}-${hmax}`);
    const tagMin = Number(metadata.tag_min ?? 5);
    const tagMax = Number(metadata.tag_max ?? 10);
    if (tags.length < tagMin || tags.length > tagMax) failures.push(`tags ${tags.length} outside ${tagMin}-${tagMax}`);
  }

  if (key === "youtube_long") {
    if (!title) failures.push("title is required");
    const tmin = Number(metadata.title_min_chars ?? 48);
    const tmax = Number(metadata.title_max_chars ?? 58);
    if (title.length < tmin || title.length > tmax) failures.push(`title ${title.length} chars outside ${tmin}-${tmax}`);
    const maxTitleTags = Number(metadata.title_hashtags_max ?? 0);
    if (titleTags.length > maxTitleTags) failures.push(`title has ${titleTags.length} hashtags > ${maxTitleTags}`);
    const descMax = Number(metadata.desc_max_chars ?? 4800);
    if (description.length > descMax) failures.push(`description ${description.length} chars > ${descMax}`);
    if (description) {
      const lines = description.split(/\r?\n/);
      const firstTwo = lines.slice(0, 2).join(" ").trim();
      const firstMax = Number(metadata.description_first_two_lines_max_chars ?? 150);
      if (firstTwo.length > firstMax) failures.push(`description first two lines ${firstTwo.length} chars > ${firstMax}`);
      if (metadata.description_require_exact_chapter_timestamps) {
        const stamps = description.match(/^\s*\d{1,2}:\d{2}\b/gm) || [];
        const needed = Number(metadata.description_chapters_required ?? 5);
        if (stamps.length < needed) failures.push(`description has ${stamps.length} chapter timestamps, need >=${needed}`);
        if (stamps.length && !/^\s*00:00\b/.test(stamps[0])) failures.push("description chapter timestamps must start at 00:00");
      }
      const descHashtags = description.match(/#[A-Za-z0-9_]+/g) || [];
      const hmin = Number(metadata.description_hashtags_min ?? 0);
      const hmax = Number(metadata.description_hashtags_max ?? 2);
      const footerCount = copy?.hashtags !== undefined ? hashtags.length : descHashtags.length;
      if (footerCount < hmin || footerCount > hmax) failures.push(`description hashtags ${footerCount} outside ${hmin}-${hmax}`);
      if (metadata.description_requires_cc_by_sa_attribution) {
        if (!/CC[- ]BY[- ]SA\s*4\.0/i.test(description)) failures.push("description needs a CC BY-SA 4.0 clip attribution list");
      }
    }
    const tagMin = Number(metadata.tags_min ?? 10);
    const tagMax = Number(metadata.tags_max ?? 16);
    if (tags.length < tagMin || tags.length > tagMax) failures.push(`tags ${tags.length} outside ${tagMin}-${tagMax}`);
    if (tags.length) {
      const chars = tags.join(",").length;
      const cmin = Number(metadata.tags_chars_min ?? 350);
      const cmax = Number(metadata.tags_chars_max ?? 450);
      if (chars < cmin || chars > cmax) failures.push(`tags chars ${chars} outside ${cmin}-${cmax}`);
    }
  }

  if (key === "tiktok") {
    const text = captionHook || caption || title;
    const min = Number(metadata.title_min_chars ?? metadata.caption_chars?.min ?? 40);
    const max = Number(metadata.title_max_chars ?? metadata.caption_chars?.max ?? 120);
    if (text.length < min || text.length > max) failures.push(`caption ${text.length} chars outside ${min}-${max}`);
    const descMax = Number(metadata.desc_max_chars ?? 2200);
    if (description.length > descMax) failures.push(`description ${description.length} chars > ${descMax}`);
    if (hashtags.length < 4 || hashtags.length > 5) failures.push(`hashtags ${hashtags.length} outside 4-5`);
  }

  if (key === "rumble") {
    if (!title) failures.push("title is required");
    const tmin = Number(metadata.title_min_chars ?? 30);
    const tmax = Number(metadata.title_max_chars ?? 65);
    if (title.length < tmin || title.length > tmax) failures.push(`title ${title.length} chars outside ${tmin}-${tmax}`);
    const descMax = Number(metadata.desc_max_chars ?? 2500);
    if (description.length > descMax) failures.push(`description ${description.length} chars > ${descMax}`);
    const tminTags = Number(metadata.tags_min ?? 4);
    const tmaxTags = Number(metadata.tags_max ?? 5);
    if (tags.length < tminTags || tags.length > tmaxTags) failures.push(`tags ${tags.length} outside ${tminTags}-${tmaxTags}`);
    for (const tag of tags) if (String(tag).includes("#")) failures.push(`Rumble tag must not contain #: ${tag}`);
    if (hashtags.length) failures.push("Rumble uses tags[], not hashtags[]");
    const cat = String(copy?.category ?? meta.category ?? meta.channel ?? "").trim();
    if (cat && cat.toLowerCase() !== "gaming") failures.push(`category ${cat}, need Gaming`);
    const lic = String(copy?.licensing ?? meta.licensing ?? "").trim();
    if (lic && lic.toLowerCase() !== "non_exclusive") failures.push(`licensing ${lic}, need non_exclusive`);
  }

  if (key === "odysee") {
    if (!title) failures.push("title is required");
    const tmin = Number(metadata.title_min_chars ?? 36);
    const tmax = Number(metadata.title_max_chars ?? 75);
    if (title.length < tmin || title.length > tmax) failures.push(`title ${title.length} chars outside ${tmin}-${tmax}`);
    const descMax = Number(metadata.desc_max_chars ?? 3000);
    if (description.length > descMax) failures.push(`description ${description.length} chars > ${descMax}`);
    const tminTags = Number(metadata.tags_min ?? 5);
    const tmaxTags = Number(metadata.tags_max ?? 5);
    if (tags.length < tminTags || tags.length > tmaxTags) failures.push(`tags ${tags.length} outside ${tminTags}-${tmaxTags}`);
    for (const tag of tags) if (String(tag).includes("#")) failures.push(`Odysee tag must not contain #: ${tag}`);
    if (tags.length) {
      const lower = tags.map((t) => t.toLowerCase());
      if (!lower.includes("gaming")) failures.push("Odysee tags missing required gaming");
      if (!lower.includes("gameplay")) failures.push("Odysee tags missing required gameplay");
      if (tags.length !== 5) failures.push(`Odysee tags ${tags.length}, need the 5 required tag slots`);
    }
    if (hashtags.length) failures.push("Odysee uses tags[], not hashtags[]");
    const slug = copy?.claim_slug ?? meta.claim_slug ?? null;
    if (slug !== null && slug !== undefined && String(slug) !== "") {
      const s = String(slug);
      if (s.length > 60 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)) failures.push(`claim_slug ${s} must be kebab-case max 60 chars`);
    }
  }

  if (key === "dailymotion") {
    if (!title) failures.push("title is required");
    const tmin = Number(metadata.title_min_chars ?? 42);
    const tmax = Number(metadata.title_max_chars ?? 60);
    if (title.length < tmin || title.length > tmax) failures.push(`title ${title.length} chars outside ${tmin}-${tmax}`);
    const descMax = Number(metadata.desc_max_chars ?? 2500);
    if (description.length > descMax) failures.push(`description ${description.length} chars > ${descMax}`);
    if (tags.length !== 6) failures.push(`Dailymotion tags ${tags.length}, need exactly 6`);
    for (const tag of tags) if (String(tag).includes("#")) failures.push(`Dailymotion tag must not contain #: ${tag}`);
    if (copy?.hashtags !== undefined && (hashtags.length < 6 || hashtags.length > 8)) failures.push(`hashtags ${hashtags.length} outside 6-8`);
    const lang = String(meta.language ?? copy?.language ?? "").toLowerCase();
    if (!lang) failures.push("language=en is required");
    else if (lang !== "en") failures.push(`language ${lang}, need en`);
    const channel = String(meta.channel ?? meta.category ?? copy?.channel ?? copy?.category ?? "").toLowerCase();
    if (!channel) failures.push("channel=videogames is required");
    else if (channel !== "videogames") failures.push(`channel ${channel}, need videogames`);
    if (meta.uploadEnabled === true) failures.push("Dailymotion is paused; upload_enabled must be false unless unpause criteria verified");
  }

  const thumb = thumbnailOf(copy, meta);
  if (thumb) {
    const limit = spec.thumbnail?.max_bytes ?? data?.global?.thumbnail_max_bytes_gate_g10;
    if (Number.isFinite(Number(thumb.bytes)) && Number(limit) && Number(thumb.bytes) > Number(limit)) {
      failures.push(`thumbnail ${thumb.bytes} bytes > ${limit}`);
    }
    if (spec.thumbnail?.width && thumb.width !== undefined && Number(thumb.width) !== spec.thumbnail.width) {
      failures.push(`thumbnail width ${thumb.width} != ${spec.thumbnail.width}`);
    }
    if (spec.thumbnail?.height && thumb.height !== undefined && Number(thumb.height) !== spec.thumbnail.height) {
      failures.push(`thumbnail height ${thumb.height} != ${spec.thumbnail.height}`);
    }
    const badgeText = thumb.badge_text ?? thumb.badge;
    const thumbWords = badgeText !== undefined ? wordsOf(badgeText).length : null;
    if (thumbWords !== null) {
      if (key === "youtube_shorts" && (thumbWords < 2 || thumbWords > 3)) failures.push(`thumbnail badge ${thumbWords} words outside 2-3`);
      if (key === "youtube_long" && (thumbWords < 2 || thumbWords > 4)) failures.push(`thumbnail badge ${thumbWords} words outside 2-4`);
      if (key === "tiktok" && thumbWords !== 3) failures.push(`thumbnail cover text ${thumbWords} words, need 3`);
      if (key === "rumble" && (thumbWords < 2 || thumbWords > 3)) failures.push(`thumbnail badge ${thumbWords} words outside 2-3`);
      if (key === "dailymotion" && thumbWords > 2) failures.push(`thumbnail badge ${thumbWords} words > 2`);
    }
    const corner = spec.thumbnail?.clean_corner;
    if (corner && thumb.focal_in_corner === true) failures.push("thumbnail focal text is inside the protected bottom-right corner");
  }

  if (meta.captionY !== undefined && spec.captions?.y_px) {
    const y = Number(meta.captionY);
    const band = spec.captions.y_px;
    if (!Number.isFinite(y) || y < band.min || y > band.max) failures.push(`caption y=${meta.captionY} outside ${band.min}-${band.max}`);
  }
  if (meta.captionBox) {
    const box = meta.captionBox;
    const q6 = data?.global?.caption_safe_zones_q6;
    const band = k === "short" ? q6?.short_9_16?.caption_box_px : q6?.long_16_9?.caption_box_px;
    if (band) {
      if (!(Number(box.x_min) >= band.x_min && Number(box.x_max) <= band.x_max && Number(box.y_min) >= band.y_min && Number(box.y_max) <= band.y_max)) {
        failures.push(`caption box ${JSON.stringify(box)} outside Q6 ${k} bounds`);
      }
    }
  }
  checkCaptionCues(copy, spec, failures);

  const comparisons = meta.comparisonTitles || null;
  if (comparisons && title) {
    const rows = Array.isArray(comparisons)
      ? comparisons.map((row) => ({ platform: row.platform, title: row.title ?? row.copy?.title }))
      : Object.entries(comparisons).map(([p, value]) => ({ platform: p, title: typeof value === "string" ? value : value?.title }));
    for (const row of rows) {
      if (!row.title) continue;
      const otherKey = platformKeyOf(row.platform);
      if (otherKey === key) continue;
      if (["youtube", "youtube_shorts", "youtube_long", "tiktok", "rumble", "odysee"].includes(otherKey)) {
        const sim = jaccard(title, row.title);
        if (sim >= data.global.title_jaccard_max_exclusive) failures.push(`title Jaccard ${sim.toFixed(3)} with ${row.platform} >= ${data.global.title_jaccard_max_exclusive}`);
      }
    }
  }

  return { ok: failures.length === 0, failures };
}

function candidateListFor(briefing, platform) {
  const node = briefing?.platforms?.[platform] ?? briefing?.[platform];
  if (Array.isArray(node)) return node;
  if (Array.isArray(node?.candidates)) return node.candidates;
  if (Array.isArray(node?.topics)) return node.topics;
  return [];
}

function candidateTopic(candidate) {
  return String(candidate?.subject_name ?? candidate?.subject_slug ?? candidate?.topic ?? candidate?.name ?? candidate?.game ?? candidate?.title ?? "").trim();
}

function isGaming(candidate) {
  const value = candidate?.category ?? candidate?.topic_category;
  if (typeof candidate?.is_gaming === "boolean") return candidate.is_gaming;
  if (typeof candidate?.gaming === "boolean") return candidate.gaming;
  return /game|gaming|esport/i.test(String(value ?? ""));
}

function candidateEligible(candidate, playbooks) {
  const heatRules = playbooks.global.heat;
  if (!candidate || candidate.eligible === false || candidate.rejected === true) return false;
  const heat = Number(candidate.heat_score ?? candidate.heatScore);
  if (candidate.eligible === true) {
    if (Number.isFinite(heat)) {
      const sat = Number(candidate.p_saturation ?? candidate.components?.p_saturation ?? 0);
      if (heat >= heatRules.accept_heat_min) return true;
      if (heat >= heatRules.fallback_heat_min && sat <= heatRules.fallback_requires_saturation_max) return true;
      return candidate.heat_override === true;
    }
    return true;
  }
  if (!Number.isFinite(heat)) return candidate.eligible !== false;
  const sat = Number(candidate.p_saturation ?? candidate.components?.p_saturation ?? 0);
  if (heat >= heatRules.accept_heat_min) return true;
  if (heat >= heatRules.fallback_heat_min && sat <= heatRules.fallback_requires_saturation_max) return true;
  return false;
}

/**
 * Pick ONE topic per platform from that platform's own candidate list.
 * Expected briefing shape (tolerant):
 *   { platforms: { [platform]: { candidates: [{
 *       topic, category|is_gaming, source, evidence_url, checked_at_utc,
 *       heat_score, p_saturation?, eligible?, rejected?
 *   }] } } }
 * Gaming wins only when its own heat is highest; ties prefer non-gaming.
 * Dailymotion is recorded but upload_enabled stays false.
 */
function selectPlatformTopicsLegacy(briefing, playbooks = null) {
  const data = playbooks || loadViralityPlaybooks();
  const picks = {};
  const failures = [];
  const uploadEnabled = {};
  for (const platform of PLATFORM_KEYS) {
    const list = candidateListFor(briefing, platform);
    const eligible = list
      .map((candidate, index) => ({ candidate, index, topic: candidateTopic(candidate), gaming: isGaming(candidate), heat: Number(candidate.heat_score ?? candidate.heatScore ?? 0) }))
      .filter((row) => row.topic && candidateEligible(row.candidate, data));
    if (!eligible.length) {
      failures.push({ platform, reason: "NO_ELIGIBLE_CANDIDATE" });
      uploadEnabled[platform] = platform === "dailymotion" ? false : true;
      continue;
    }
    eligible.sort((a, b) => {
      const hA = Number.isFinite(a.heat) ? a.heat : -Infinity;
      const hB = Number.isFinite(b.heat) ? b.heat : -Infinity;
      if (hB !== hA) return hB - hA;
      if (a.gaming !== b.gaming) return a.gaming ? 1 : -1;
      return a.index - b.index;
    });
    const best = eligible[0];
    picks[platform] = {
      topic: best.topic,
      category: best.candidate.category ?? (best.gaming ? "gaming" : "non-gaming"),
      is_gaming: best.gaming,
      source: best.candidate.source ?? null,
      evidence_url: best.candidate.evidence_url ?? best.candidate.evidenceUrl ?? null,
      checked_at_utc: best.candidate.checked_at_utc ?? best.candidate.checkedAtUtc ?? null,
      heat_score: Number.isFinite(best.heat) ? best.heat : null,
      upload_enabled: platform === "dailymotion" ? false : true,
    };
    uploadEnabled[platform] = platform === "dailymotion" ? false : true;
  }
  return {
    ok: failures.length === 0,
    picks,
    upload_enabled: uploadEnabled,
    failures,
    ...(failures.length ? { reason: "NO_ELIGIBLE_CANDIDATE" } : {}),
  };
}

/**
 * Q10 hybrid_platform_gated_master dispatch: publish only to platforms whose
 * own briefing heat_score >= floor and upload_enabled; all other platforms get
 * skip_publish[p] = true with SKIP_NO_PLATFORM_TREND. At least 1 platform must run.
 */
export function dispatchPlatforms(platformBriefings = {}, uploadEnabled = {}, playbooks = null) {
  const data = playbooks || loadViralityPlaybooks();
  const floors = platformHeatFloors(data);
  const publish = {};
  const skip = {};
  for (const platform of PLATFORM_KEYS) {
    const row = platformBriefings?.[platform] || {};
    const heat = Number(row.heat_score ?? row.heatScore ?? 0);
    const canUpload = uploadEnabled[platform] !== undefined
      ? uploadEnabled[platform] === true
      : row.upload_enabled === true && platform !== "dailymotion";
    if (Number.isFinite(heat) && heat >= floors[platform] && canUpload) {
      publish[platform] = { publish: true, heat_score: heat, floor: floors[platform] };
    } else {
      skip[platform] = { skip_publish: true, reason: "SKIP_NO_PLATFORM_TREND", heat_score: Number.isFinite(heat) ? heat : null, floor: floors[platform], upload_enabled: canUpload };
    }
  }
  const minPlatforms = Math.max(1, Number(data?.global?.operating_model?.per_platform_subject_gating?.min_platforms_to_run_episode ?? 1));
  const enabled = Object.keys(publish);
  return { ok: enabled.length >= minPlatforms, publish, skip_publish: skip, enabled_target_platforms: enabled, min_platforms_to_run_episode: minPlatforms, floors };
}

/** Q10 hybrid per-platform subject selection (skipped platforms do not fail the run). */
export function selectPlatformTopics(briefing, playbooks = null) {
  const data = playbooks || loadViralityPlaybooks();
  const floors = platformHeatFloors(data);
  const picks = {};
  const failures = [];
  const uploadEnabled = {};
  const skipPublish = {};
  const nodeFor = (platform) => briefing?.platforms?.[platform] ?? briefing?.platform_briefings?.[platform] ?? null;
  for (const platform of PLATFORM_KEYS) {
    const node = nodeFor(platform);
    const list = candidateListFor(briefing, platform);
    const canUpload = typeof node?.upload_enabled === "boolean"
      ? node.upload_enabled
      : typeof briefing?.platform_briefings?.[platform]?.upload_enabled === "boolean"
        ? briefing.platform_briefings[platform].upload_enabled
        : platform !== "dailymotion";
    const eligible = list
      .map((candidate, index) => ({
        candidate,
        index,
        topic: candidateTopic(candidate),
        gaming: isGaming(candidate),
        heat: Number(candidate?.heat_score ?? candidate?.heatScore ?? 0),
      }))
      .filter((row) => row.topic && row.candidate?.accepted !== false && row.candidate?.rejected !== true && row.candidate?.eligible !== false && Number.isFinite(row.heat) && row.heat >= floors[platform]);
    if (!eligible.length) {
      failures.push({ platform, reason: "NO_ELIGIBLE_CANDIDATE" });
      uploadEnabled[platform] = canUpload;
      skipPublish[platform] = { skip_publish: true, reason: "SKIP_NO_PLATFORM_TREND", floor: floors[platform], upload_enabled: canUpload };
      continue;
    }
    eligible.sort((a, b) => {
      if (b.heat !== a.heat) return b.heat - a.heat;
      if (a.gaming !== b.gaming) return a.gaming ? 1 : -1;
      return a.index - b.index;
    });
    const best = eligible[0];
    picks[platform] = {
      topic: best.topic,
      category: best.candidate.category ?? (best.gaming ? "gaming" : "non-gaming"),
      is_gaming: best.gaming,
      source: best.candidate.source ?? null,
      evidence_url: best.candidate.evidence_url ?? best.candidate.evidenceUrl ?? null,
      checked_at_utc: best.candidate.checked_at_utc ?? best.candidate.checkedAtUtc ?? null,
      heat_score: Number.isFinite(best.heat) ? best.heat : null,
      upload_enabled: canUpload,
      publish: canUpload,
    };
    uploadEnabled[platform] = canUpload;
    if (!canUpload) skipPublish[platform] = { skip_publish: true, reason: "SKIP_NO_PLATFORM_TREND", floor: floors[platform], upload_enabled: false };
  }
  const publishPlatforms = Object.keys(picks).filter((platform) => uploadEnabled[platform] === true);
  const minPlatforms = Math.max(1, Number(data?.global?.operating_model?.per_platform_subject_gating?.min_platforms_to_run_episode ?? 1));
  const ok = publishPlatforms.length >= minPlatforms;
  return {
    ok,
    picks,
    upload_enabled: uploadEnabled,
    skip_publish: skipPublish,
    publish_platforms: publishPlatforms,
    min_platforms_to_run_episode: minPlatforms,
    failures,
    ...(ok ? {} : { reason: "NO_ELIGIBLE_CANDIDATE" }),
  };
}

function platformCopyMap(seo) {
  const map = [];
  for (const [platform, kinds] of Object.entries(seo?.platforms || {})) {
    if (!kinds || typeof kinds !== "object") continue;
    for (const kind of ["short", "long"]) {
      if (kinds[kind]) map.push({ key: platformKeyOf(platform === "youtube" ? `youtube_${kind}` : platform), platform, kind, copy: kinds[kind] });
    }
  }
  return map;
}

/**
 * Validate an episode seo.json platform block against the explicit playbook
 * limits. Does not fail because the stripped schema/open_questions are missing.
 * Returns {ok, failures[]}; thumbnail bytes are checked when present.
 */
export function checkEpisodePlaybook(episodeDir, playbooks = null) {
  const data = playbooks || loadViralityPlaybooks();
  const file = join(episodeDir, "seo.json");
  if (!existsSync(file)) return { ok: false, failures: [`seo.json missing in ${episodeDir}`] };
  let seo;
  try {
    seo = JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    return { ok: false, failures: [`seo.json unreadable: ${err.message}`] };
  }
  const rows = platformCopyMap(seo);
  if (!rows.length) return { ok: false, failures: ["seo.json has no platform copies"] };
  const enabledTitles = rows
    .filter((row) => row.copy?.title && row.key !== "dailymotion")
    .map((row) => ({ platform: row.key, title: row.copy.title }));
  const failures = [];
  for (const row of rows) {
    const spec = data.platforms[row.key];
    if (!spec) continue;
    const meta = {
      comparisonTitles: enabledTitles.filter((other) => other.platform !== row.key),
      language: row.copy?.language,
      category: row.copy?.category,
      uploadEnabled: row.key === "dailymotion" ? (seo.upload_enabled?.dailymotion === true || row.copy?.upload_enabled === true) : undefined,
    };
    const thumbInfo = seo.thumbnails?.[row.platform]?.[row.kind] ?? seo.thumbnails?.[row.kind] ?? null;
    if (thumbInfo && typeof thumbInfo === "object" && Number.isFinite(Number(thumbInfo.bytes))) {
      meta.thumbnail = { ...thumbInfo, bytes: Number(thumbInfo.bytes) };
    }
    const result = validatePlatformCopy(row.key, row.kind, row.copy || {}, meta, data);
    for (const failure of result.failures) failures.push(`${row.platform}/${row.kind}: ${failure}`);
  }
  return { ok: failures.length === 0, failures };
}
