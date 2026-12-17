/**
 * Per-platform virality playbook from
 * plans/AI-STUDIO-VIRALITY-BRIEFING-2026-12-17.md sections 1.3-1.4, 2.1-2.6.
 *
 * Every threshold in the JSON is traceable to the briefing. The briefing
 * stripped the literal bodies of the JSON schemas in 3.1/4.1/4.3 and leaves
 * several parameters open; those are recorded in open_questions instead of
 * being invented here.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_ROOT = fileURLToPath(new URL("..", import.meta.url));
export const PLAYBOOK_FILE = "loop/virality-playbooks-2026.json";
export const PLATFORM_KEYS = ["youtube_shorts", "youtube_long", "tiktok", "rumble", "odysee", "dailymotion"];
export const ENABLED_WITHOUT_DAILYMOTION = ["youtube_shorts", "youtube_long", "tiktok", "rumble", "odysee"];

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

function candidateListFor(briefing, platform) {
  const node = briefing?.platforms?.[platform] ?? briefing?.[platform];
  if (Array.isArray(node)) return node;
  if (Array.isArray(node?.candidates)) return node.candidates;
  if (Array.isArray(node?.topics)) return node.topics;
  return [];
}

function candidateTopic(candidate) {
  return String(candidate?.topic ?? candidate?.name ?? candidate?.game ?? candidate?.title ?? "").trim();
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
export function selectPlatformTopics(briefing, playbooks = null) {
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
