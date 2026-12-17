#!/usr/bin/env node
/**
 * Skill 1 — rights-and-audio-hygiene.
 * Every source clip needs a creator, page, licence or permission note, and a
 * licence URL. The audio block must declare original-only generated layers,
 * no TTS/narration/voice-over/music, and its fingerprint must match the file.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { fail, loadEpisode, result, runGate } from "../../lib/gate.mjs";
import { decodePcm } from "../../lib/media.mjs";

const SKILL = "rights-and-audio-hygiene";
const FORBIDDEN_AUDIO = ["tts", "narration", "voiceover", "voice", "music", "third_party_music"];
const SPEECH_CLAIM = /\b(narration|narrated|narrator|voice[- ]?overs?|voiceovers?|tts|text[- ]?to[- ]?speech)\b/i;

function rightsBasis(clip) {
  const licence = String(clip?.licence || "");
  const note = String(clip?.permission_note || "");
  if (/cc[- ]?by|creative commons|public domain|cc0/i.test(licence)) return "cc_or_public_domain";
  if (/written permission|direct licence|direct license|licensed by/i.test(note)) return "direct_permission";
  if (/twitch|credited highlight/i.test(licence) && note) return "platform_credited_highlight";
  return "unknown";
}

function fingerprint(file) {
  const pcm = decodePcm(file, 16000);
  return createHash("sha256").update(pcm).digest("hex");
}

runGate(SKILL, (args) => {
  const ep = loadEpisode(args.episode);
  const errors = [];
  const record = ep.record;
  const clips = Array.isArray(record?.clips) ? record.clips : [];
  if (!clips.length) errors.push(fail("RIGHTS_NO_CLIPS", "record.json has no clips: source clearance cannot be checked"));
  const bases = {};
  for (const clip of clips) {
    const key = clip.key || clip.page || "unknown";
    const basis = rightsBasis(clip);
    bases[basis] = (bases[basis] || 0) + 1;
    if (!clip.creator) errors.push(fail("RIGHTS_CREATOR_MISSING", `${key}: creator is missing`));
    if (!clip.page) errors.push(fail("RIGHTS_PAGE_MISSING", `${key}: source page is missing`));
    if (!clip.licence && !clip.permission_note) errors.push(fail("RIGHTS_LICENCE_MISSING", `${key}: no licence or permission note`));
    if (!clip.licence_url && !clip.page) errors.push(fail("RIGHTS_LICENCE_URL_MISSING", `${key}: no licence URL or source page`));
    if (basis === "unknown") errors.push(fail("RIGHTS_BASIS_UNKNOWN", `${key}: licence/permission note is not a recognised basis`));
  }
  if (ep.credits) {
    for (const clip of clips) {
      if (clip.page && !ep.credits.includes(clip.page)) errors.push(fail("RIGHTS_CREDIT_PAGE_MISSING", `${clip.key}: page not in credits.txt`));
      if (clip.creator && !ep.credits.includes(clip.creator)) errors.push(fail("RIGHTS_CREDIT_CREATOR_MISSING", `${clip.key}: creator not in credits.txt`));
    }
  } else if (clips.length) {
    errors.push(fail("RIGHTS_CREDITS_MISSING", "credits.txt is missing"));
  }

  const audioEvidence = {};
  for (const [kind, cut] of [["short", ep.cutShort], ["long", ep.cutLong]]) {
    if (!cut) {
      errors.push(fail("AUDIO_CUT_MISSING", `${kind}: cut JSON is missing`));
      continue;
    }
    const a = cut.audio || {};
    const generated = Array.isArray(a.generated) ? a.generated : [];
    const badLayers = generated.filter((g) => !/^original_/.test(String(g)));
    if (badLayers.length) errors.push(fail("AUDIO_NON_ORIGINAL_LAYER", `${kind}: generated layers include ${badLayers.join(", ")}`));
    if (generated.length < 2) errors.push(fail("AUDIO_ORIGINAL_LAYERS_MISSING", `${kind}: needs original_synth_score and original_sfx layers`));
    for (const flag of FORBIDDEN_AUDIO) {
      if (a[flag] === true) errors.push(fail("AUDIO_FORBIDDEN_FLAG", `${kind}: audio.${flag}=true`));
    }
    if (a.tts !== false || a.narration !== false || a.voiceover !== false) {
      errors.push(fail("AUDIO_SPEECH_FLAGS_NOT_FALSE", `${kind}: tts, narration and voiceover must be explicitly false`));
    }
    if (a.original !== true || a.mixed !== true) errors.push(fail("AUDIO_ORIGINAL_MIX_MISSING", `${kind}: audio.original and audio.mixed must be true`));
    if (a.external === true || a.licensed_third_party === true) errors.push(fail("AUDIO_EXTERNAL_DECLARED", `${kind}: external or third-party audio is declared`));
    if (!String(a.source || "").includes("clip") || !/original/i.test(String(a.source || ""))) {
      errors.push(fail("AUDIO_SOURCE_NOT_CLIP_PLUS_ORIGINAL", `${kind}: audio.source must name clip + original score`));
    }
    if (!a.sound_design || a.sound_design.original !== true) errors.push(fail("AUDIO_SOUND_DESIGN_MISSING", `${kind}: original sound design block is missing`));
    const file = ep.media[kind];
    if (!file || !existsSync(file)) {
      errors.push(fail("AUDIO_FILE_MISSING", `${kind}: delivered file is missing`));
      continue;
    }
    try {
      const measured = fingerprint(file);
      const same = measured === a.fingerprint;
      audioEvidence[kind] = { fingerprint: measured.slice(0, 16), declared: String(a.fingerprint || "").slice(0, 16), matches: same };
      if (!a.fingerprint) errors.push(fail("AUDIO_FINGERPRINT_MISSING", `${kind}: audio.fingerprint is missing`));
      else if (!same) errors.push(fail("AUDIO_FINGERPRINT_MISMATCH", `${kind}: decoded PCM hash does not match the cut`));
    } catch (err) {
      errors.push(fail("AUDIO_MEASUREMENT_FAILED", `${kind}: ${String(err?.message || err).slice(0, 200)}`));
    }
  }

  const metaText = JSON.stringify(ep.seo?.platforms || {}).replace(/\b(zero|no|without)\s+(narration|voice[- ]?overs?|voiceovers?|tts|text[- ]?to[- ]?speech)\b/gi, " ");
  if (SPEECH_CLAIM.test(metaText)) errors.push(fail("METADATA_SPEECH_CLAIM", "platform metadata claims narration, voice-over or TTS"));
  const twitchCount = bases.platform_credited_highlight || 0;
  return result(SKILL, errors, {
    clips: clips.length,
    rights_bases: bases,
    monetization_clearance: twitchCount ? "platform_credited_highlight (not CC; creator keeps rights)" : "licence_or_permission",
    audio: audioEvidence,
  });
});
