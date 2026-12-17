#!/usr/bin/env node
/**
 * Skill 7 — platform-native-title-and-hook-copy.
 * Five distinct payloads per kind: YouTube Long 42-58 chars, YouTube Shorts
 * < 48 chars, TikTok conversational hook 60-120 chars + 3-5 hashtags,
 * Rumble/Odysee/Dailymotion 55-75 char titles + 150-300 word structured
 * descriptions (Long descriptions carry chapter timestamps). No clickbait
 * punctuation (!!??), no banned slop, no speech claims, no view counts.
 */
import { fail, loadEpisode, result, runGate } from "../../lib/gate.mjs";
import { hasBannedSlop, hasClickbaitPunctuation, wordCount } from "../../lib/evidence.mjs";
import { validateAllPlatformMeta } from "../../../../loop/platform-meta.mjs";

const SKILL = "platform-native-title-and-hook-copy";
const PLATFORMS = ["youtube", "tiktok", "rumble", "odysee", "dailymotion"];
const KINDS = ["short", "long"];
const SPEECH = /\b(narration|narrated|narrator|voice[- ]?overs?|voiceovers?|tts|text[- ]?to[- ]?speech)\b/i;
const stripNegatedSpeech = (s) => String(s || "").replace(/\b(zero|no|without)\s+(narration|voice[- ]?overs?|voiceovers?|tts|text[- ]?to[- ]?speech)\b/gi, " ");
const VIEWS = /\b\d[\d.,]*\s*[kKmM]?\s*views?\b/i;

function payloadTitle(m, kind) {
  if (m.platform === "tiktok") return String(m.caption_hook || String(m.caption || "").split(/\r?\n/)[0] || "").trim();
  return String(m.title || "").trim();
}

runGate(SKILL, (args) => {
  const ep = loadEpisode(args.episode);
  const errors = [];
  const seo = ep.seo;
  if (!seo?.platforms) {
    return result(SKILL, [fail("PLATFORM_METADATA_MISSING", "seo.json has no platforms block")]);
  }
  const gate = validateAllPlatformMeta({ platforms: seo.platforms });
  for (const f of gate.failures || []) errors.push(fail("METADATA_VALIDATOR_FAILED", f));
  const evidence = {};
  for (const kind of KINDS) {
    const rows = {};
    for (const p of PLATFORMS) {
      const m = seo.platforms?.[p]?.[kind];
      if (!m) {
        errors.push(fail("PLATFORM_PAYLOAD_MISSING", `${p}:${kind} is missing`));
        continue;
      }
      rows[p] = m;
      const title = payloadTitle(m, kind);
      const desc = String(m.description || "");
      const hashtags = Array.isArray(m.hashtags) ? m.hashtags : [];
      const tags = Array.isArray(m.tags) ? m.tags : [];
      const len = title.length;
      const words = wordCount(desc);
      const stamps = (desc.match(/^\s*\d{1,2}:\d{2}\b/gm) || []).length;
      if (p === "youtube" && kind === "long" && (len < 42 || len > 58)) errors.push(fail("YT_LONG_TITLE_RANGE", `youtube:long title ${len} chars, need 42-58`, { title }));
      if (p === "youtube" && kind === "short" && len >= 48) errors.push(fail("YT_SHORT_TITLE_RANGE", `youtube:short title ${len} chars, need <48`, { title }));
      if (p === "tiktok") {
        const hook = String(m.caption_hook || "").trim() || String(m.caption || "").split(/\r?\n/)[0].trim();
        if (hook.length < 60 || hook.length > 120) errors.push(fail("TIKTOK_HOOK_RANGE", `tiktok:${kind} hook ${hook.length} chars, need 60-120`, { hook }));
        if (hashtags.length < 3 || hashtags.length > 5) errors.push(fail("TIKTOK_HASHTAG_COUNT", `tiktok:${kind} has ${hashtags.length} hashtags, need 3-5`));
      }
      if (["rumble", "odysee", "dailymotion"].includes(p)) {
        if (len < 55 || len > 75) errors.push(fail("TITLE_RANGE_55_75", `${p}:${kind} title ${len} chars, need 55-75`, { title }));
        if (words < 120 || words > 300) errors.push(fail("DESCRIPTION_WORD_RANGE", `${p}:${kind} description ${words} words, need 120-300 (exact model template)`));
        if (kind === "long" && stamps < 3) errors.push(fail("CHAPTER_TIMESTAMPS_MISSING", `${p}:long description has ${stamps} timestamp line(s), need >=3`));
      }
      if (p === "youtube" && kind === "short" && (hashtags.length < 3 || hashtags.length > 5)) errors.push(fail("YT_SHORT_HASHTAG_COUNT", `youtube:short has ${hashtags.length} hashtags, need 3-5`));
      if (p === "youtube" && kind === "long" && (hashtags.length < 5 || hashtags.length > 8)) errors.push(fail("YT_LONG_HASHTAG_COUNT", `youtube:long has ${hashtags.length} hashtags, need 5-8`));
      if (p === "dailymotion" && (hashtags.length < 5 || hashtags.length > 8)) errors.push(fail("DM_HASHTAG_COUNT", `dailymotion:${kind} has ${hashtags.length} hashtags, need 5-8`));
      if (["rumble", "odysee"].includes(p) && hashtags.length !== 0) errors.push(fail("HASHTAGS_NOT_USED_ON_PLATFORM", `${p}:${kind} must use tags, not hashtags`));
      const modelTags = kind === "short" ? 6 : 4;
      if (p === "rumble" && tags.length !== modelTags) errors.push(fail("RUMBLE_TAG_COUNT", `rumble:${kind} has ${tags.length} tags, need ${modelTags} (exact model matrix)`));
      if (p === "odysee" && tags.length !== modelTags) errors.push(fail("ODYSEE_TAG_COUNT", `odysee:${kind} has ${tags.length} tags, need ${modelTags} (exact model matrix)`));
      if (hasClickbaitPunctuation(title) || hasClickbaitPunctuation(desc.split(/\r?\n/)[0] || "")) errors.push(fail("CLICKBAIT_PUNCTUATION", `${p}:${kind} uses !! or ?? punctuation`));
      const slop = [...new Set([...hasBannedSlop(title), ...hasBannedSlop(desc)])];
      if (slop.length) errors.push(fail("BANNED_SLOP_TOKEN", `${p}:${kind} contains banned slop: ${slop.join(", ")}`));
      if (SPEECH.test(stripNegatedSpeech(`${title}\n${desc}`))) errors.push(fail("SPEECH_CLAIM", `${p}:${kind} claims narration/voice-over/TTS`));
      if (VIEWS.test(title) || VIEWS.test(desc)) errors.push(fail("VIEW_COUNT_IN_COPY", `${p}:${kind} states a view count`));
    }
    const present = PLATFORMS.filter((p) => rows[p]);
    const titles = present.map((p) => payloadTitle(rows[p], kind).toLowerCase());
    const descs = present.map((p) => String(rows[p].description || "").trim().toLowerCase());
    if (new Set(titles).size < 5) errors.push(fail("TITLES_NOT_DISTINCT", `${kind}: only ${new Set(titles).size} distinct title payload(s) across 5 platforms`));
    if (new Set(descs).size < 5) errors.push(fail("DESCRIPTIONS_NOT_DISTINCT", `${kind}: only ${new Set(descs).size} distinct description payload(s) across 5 platforms`));
    evidence[kind] = Object.fromEntries(present.map((p) => [p, {
      title: payloadTitle(rows[p], kind), title_chars: payloadTitle(rows[p], kind).length,
      description_words: wordCount(rows[p].description), timestamps: (String(rows[p].description || "").match(/^\s*\d{1,2}:\d{2}\b/gm) || []).length,
      hashtags: (rows[p].hashtags || []).length, tags: (rows[p].tags || []).length,
    }]));
  }
  return result(SKILL, errors, { payloads: evidence });
});
