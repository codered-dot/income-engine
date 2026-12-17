#!/usr/bin/env node
/**
 * The output guard for the render path.
 *
 *   node stream/guard.mjs --episode stream/episodes/<slug>
 *
 * Mirrors the publisher's refusal rules on the render machine under
 * VIDEO-STUDIO-LAW 2026-12-17:
 *   - no TTS, narration, voice-over or unlicensed audio; original score/SFX
 *     layers (names start with original_) are allowed and required in new law;
 *   - every title is plain ASCII;
 *   - no sidecar caption file or subtitle track; burned captions are required
 *     in a law-v2 render and must be declared on beat;
 *   - a law-v2 render must declare unique source moments, a 3 s hook, varied
 *     speed/motion and grade.
 * Legacy (pre-law) verify objects from already-built episodes keep the older
 * checks so a scheduled old episode is not broken by the new law.
 *
 * Exit 0 when clean, exit 4 when refused. It writes nothing.
 */

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const LAW_VERSION = 2;
const LAW_TAG = "VIDEO-STUDIO-LAW-2026-12-17";
const NON_ASCII = /[^\x00-\x7F]/;
const SPEECH_KEY = /(tts|narration|narrated|narrator|voice[-_ ]?over|voiceover|voice|piper|speech|text[-_ ]?to[-_ ]?speech)/i;
const LEGACY_AUDIO_KEY = /(generated|tts|narration|voice|music|soundeffect|sound_effect|piper|speech)/i;
const LEGACY_CAPTION_KEY = /(caption|subtitle|srt|vtt|transcript|track)/i;
const LEGACY_BURN_KEY = /(burn|titlecard|title_card|onscreen|on_screen|overlay|textoverlay|text_overlay|watermark)/i;
const CLEAN_WORDS = /^(false|no|none|off|0|game|gameaudio|game_audio|silence|silent|original|source|raw|clip)$/i;
const CAPTION_FILE = /\.(srt|vtt|ass|ssa|sbv|ttml)$/i;
const ORIGINAL_LAYER = /^original_(synth_score|sfx|score|music)$/;

const readJson = (path) => {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
};

function flatten(value, prefix = "", out = {}) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [key, inner] of Object.entries(value)) flatten(inner, prefix ? `${prefix}.${key}` : key, out);
  } else {
    out[prefix] = value;
  }
  return out;
}

function saysYes(value) {
  if (value === true) return true;
  if (typeof value === "number") return value > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return false;
    return !CLEAN_WORDS.test(text);
  }
  return false;
}

function allFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    let info;
    try {
      info = statSync(full);
    } catch {
      continue;
    }
    if (info.isDirectory()) allFiles(full, out);
    else out.push(full);
  }
  return out;
}

function collectTitles(value, prefix, out) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [key, inner] of Object.entries(value)) {
      const at = prefix ? `${prefix}.${key}` : key;
      if (/title$/i.test(key) && typeof inner === "string") out.push({ path: at, title: inner });
      else collectTitles(inner, at, out);
    }
  }
  return out;
}

function checkModern(label, verify, add) {
  const flat = flatten(verify);
  for (const [key, value] of Object.entries(flat)) {
    if (!saysYes(value)) continue;
    if (SPEECH_KEY.test(key)) {
      add("GENERATED_AUDIO", `${label} says ${key}=${JSON.stringify(value).slice(0, 60)}: no TTS, narration or voice-over is allowed`);
    }
  }
  const kindBlocks = ["short", "long"];
  for (const kind of kindBlocks) {
    const block = verify?.[kind] || {};
    const audio = block.audio;
    if (audio && typeof audio === "object") {
      const generated = Array.isArray(audio.generated) ? audio.generated : [];
      const bad = generated.filter((g) => !ORIGINAL_LAYER.test(String(g)));
      if (bad.length) add("GENERATED_AUDIO", `${label} ${kind} declares non-original audio layer(s): ${bad.join(", ")}`);
      if (audio.external === true || audio.licensed_third_party === true) add("UNLICENSED_AUDIO", `${label} ${kind} declares external or third-party audio`);
    }
    const textBlock = block.text;
    if (textBlock && Array.isArray(textBlock.captionFiles) && textBlock.captionFiles.length) {
      add("CAPTION_FILE", `${label} ${kind} has sidecar caption file(s): ${textBlock.captionFiles.join(", ")}`);
    }
  }
  const edit = verify?.edit;
  const capsOk = Number(edit?.captions_burned || 0) > 0 && edit?.captions_all_on_beat === true;
  const editOk = edit?.law === LAW_TAG && edit?.unique_moments === true && Number(edit?.hook_seconds) >= 3 && Number(edit?.hook_cuts) >= 3
    && Number(edit?.speeds_distinct) >= 2 && Number(edit?.motions_distinct) >= 2 && Boolean(edit?.grade);
  if (!capsOk) add("CAPTION_REQUIRED", `${label} does not declare burned captions on the beat`);
  if (!editOk) add("EDIT_LAW", `${label} does not declare the full edit law evidence (unique moments, hook, cuts, motion, grade)`);
}

function checkLegacy(label, verify, add) {
  for (const [key, value] of Object.entries(flatten(verify))) {
    if (!saysYes(value)) continue;
    const shown = `${key}=${JSON.stringify(value).slice(0, 80)}`;
    if (LEGACY_AUDIO_KEY.test(key)) add("GENERATED_AUDIO", `${label} says ${shown}: generated speech or unlicensed audio is not allowed`);
    else if (LEGACY_CAPTION_KEY.test(key)) add("CAPTION_FILE", `${label} says ${shown}: no caption track is allowed in a legacy render`);
    else if (LEGACY_BURN_KEY.test(key)) add("BURNED_TEXT", `${label} says ${shown}: legacy render must not carry burned text`);
  }
}

function checkVerifyObject(label, verify, add) {
  if (!verify || typeof verify !== "object") return;
  const modern = Number(verify.law_version) >= LAW_VERSION && verify.law_tag === LAW_TAG;
  if (modern) checkModern(label, verify, add);
  else checkLegacy(label, verify, add);
  for (const kind of ["short", "long"]) {
    const streams = verify?.[kind]?.streams;
    if (Array.isArray(streams) && streams.some((s) => /subtitle/i.test(String(s?.type ?? s?.codec_type ?? "")))) {
      add("CAPTION_FILE", `${label} says ${kind} has a subtitle stream`);
    }
  }
  const titles = [];
  collectTitles(verify, label, titles);
  for (const row of titles) {
    if (NON_ASCII.test(row.title)) add("TITLE_NON_ASCII", `${row.path} holds non-ASCII characters: the title must be plain ASCII`);
  }
}

function checkCut(label, cut, add) {
  if (!cut || typeof cut !== "object") return;
  const modern = Number(cut.law_version) >= LAW_VERSION && cut.law === LAW_TAG;
  const audio = cut.audio;
  if (audio && typeof audio === "object") {
    for (const key of ["tts", "narration", "voiceover", "voice", "speech"]) {
      if (audio[key] === true) add("GENERATED_AUDIO", `${label} cut says audio.${key}=true: no TTS, narration or voice-over is allowed`);
    }
    if (modern) {
      const generated = Array.isArray(audio.generated) ? audio.generated : [];
      const bad = generated.filter((g) => !ORIGINAL_LAYER.test(String(g)));
      if (bad.length) add("GENERATED_AUDIO", `${label} cut declares non-original audio layer(s): ${bad.join(", ")}`);
      if (audio.original !== true || audio.mixed !== true) add("UNLICENSED_AUDIO", `${label} cut does not declare original mixed sound design`);
      if (audio.external === true || audio.licensed_third_party === true) add("UNLICENSED_AUDIO", `${label} cut declares external or third-party audio`);
    } else {
      const generated = audio.generated;
      if (Array.isArray(generated) ? generated.length > 0 : saysYes(generated)) add("GENERATED_AUDIO", `${label} legacy cut declares generated audio`);
      if (typeof audio.source === "string" && !CLEAN_WORDS.test(audio.source.trim())) add("GENERATED_AUDIO", `${label} legacy cut says audio.source=${JSON.stringify(audio.source)}`);
      if (audio.mixed !== undefined && audio.mixed !== false) add("GENERATED_AUDIO", `${label} legacy cut says audio.mixed=${JSON.stringify(audio.mixed)}`);
    }
  }
  const text = cut.text;
  if (text && typeof text === "object") {
    if (modern) {
      const burned = Array.isArray(text.burned_in) ? text.burned_in : [];
      if (!burned.length || !text.captions || text.captions.all_on_beat !== true || Number(text.captions.count || 0) < 1) {
        add("CAPTION_REQUIRED", `${label} cut does not declare burned captions on the beat`);
      }
      if (text.subtitles) add("CAPTION_FILE", `${label} cut declares a subtitle track`);
    } else {
      const burned = text.burned_in;
      if (Array.isArray(burned) ? burned.length > 0 : saysYes(burned)) add("BURNED_TEXT", `${label} legacy cut declares burned-in text`);
      for (const key of ["captions", "subtitles"]) {
        const value = text[key];
        if (value === null || value === undefined || value === false) continue;
        if (typeof value === "string" && CLEAN_WORDS.test(value.trim())) continue;
        add("CAPTION_FILE", `${label} legacy cut says ${key}=${JSON.stringify(value).slice(0, 80)}: no caption track is allowed in a legacy render`);
      }
    }
  }
  if (modern) {
    const edit = cut.edit;
    if (cut.law_version !== LAW_VERSION || !edit || edit.unique_moments !== true || edit.moments_unique_across_episode !== true) {
      add("EDIT_LAW", `${label} cut does not prove unique source moments`);
    }
  }
}

/** Check one episode folder. Returns every problem at once. */
export function checkOutputGuard(episodeDir, options = {}) {
  const dir = resolve(episodeDir);
  const failures = [];
  const seen = new Set();
  const add = (code, detail) => {
    const key = `${code}|${detail}`;
    if (seen.has(key)) return;
    seen.add(key);
    failures.push({ code, detail });
  };

  const requireVerify = options.requireVerify !== false;
  let verifyList;
  if (options.verify !== undefined) verifyList = Array.isArray(options.verify) ? options.verify : [options.verify];
  else verifyList = [readJson(join(dir, "verify.json"))];
  const present = verifyList.filter((v) => v && typeof v === "object");
  if (requireVerify && present.length === 0) add("VERIFY_MISSING", "verify.json is missing: nothing proves the render is clean");
  for (const verify of present) checkVerifyObject("verify.json", verify, add);

  const seo = options.seo !== undefined ? options.seo : readJson(join(dir, "seo.json"));
  if (!seo) add("SEO_MISSING", "seo.json is missing: the title cannot be checked");
  else {
    const titles = [];
    collectTitles(seo, "seo", titles);
    if (!titles.length) add("TITLE_MISSING", "seo.json has no title");
    for (const row of titles) {
      if (NON_ASCII.test(row.title)) {
        const bad = [...row.title].filter((char) => NON_ASCII.test(char)).slice(0, 8).join("");
        add("TITLE_NON_ASCII", `${row.path} holds non-ASCII characters (${bad}): the title must be plain ASCII`);
      }
    }
  }

  const cutShort = options.cutShort !== undefined ? options.cutShort : readJson(join(dir, "cut-short.json"));
  const cutLong = options.cutLong !== undefined ? options.cutLong : readJson(join(dir, "cut-long.json"));
  checkCut("short", cutShort, add);
  checkCut("long", cutLong, add);

  // Sidecar caption files are never allowed in the episode folder; burned
  // captions live inside the mp4 and their ASS script is removed with work/.
  for (const file of allFiles(dir)) {
    const rel = relative(dir, file) || file;
    if (CAPTION_FILE.test(file)) add("CAPTION_FILE", `${rel} sits in the episode folder: burned captions only, no sidecar caption file`);
  }
  return { ok: failures.length === 0, failures };
}

export function guardSummary(result) {
  if (result.ok) return "OUTPUT_GUARD_PASS";
  return `OUTPUT_GUARD_REFUSED ${result.failures.map((f) => `${f.code}: ${f.detail}`).join(" | ")}`;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  const argv = process.argv.slice(2);
  const at = argv.indexOf("--episode");
  if (at < 0 || !argv[at + 1]) {
    console.error("usage: node stream/guard.mjs --episode stream/episodes/<slug>");
    process.exit(1);
  }
  const result = checkOutputGuard(resolve(argv[at + 1]));
  if (result.ok) {
    console.log("OUTPUT_GUARD_PASS: no TTS/voice, plain ASCII title, original sound design, burned beat-timed captions, unique moments");
    process.exit(0);
  }
  console.error(guardSummary(result));
  for (const f of result.failures) console.error(`  FAIL ${f.code} ${f.detail}`);
  process.exit(4);
}
