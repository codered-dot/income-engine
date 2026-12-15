#!/usr/bin/env node
/**
 * The output guard for the render path.
 *
 *   node stream/guard.mjs --episode stream/episodes/<slug>
 *
 * It mirrors the publisher's refusal rules on the render machine, so a bad
 * episode fails the build before it can reach the repository:
 *   - verify.json must not report generated speech or generated audio on a track
 *     (for example short.speechSeconds or long.speechSeconds above zero);
 *   - every title must be plain ASCII;
 *   - no caption file, subtitle track, burned caption or text layer may exist.
 *
 * Exit 0 when clean, exit 4 when refused. It writes nothing.
 */

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const NON_ASCII = /[^\x00-\x7F]/;
const AUDIO_KEY = /(generated|tts|narration|voice|music|soundeffect|sound_effect|piper|speech)/i;
const CAPTION_KEY = /(caption|subtitle|srt|vtt|transcript|track)/i;
const BURN_KEY = /(burn|titlecard|title_card|onscreen|on_screen|overlay|textoverlay|text_overlay|watermark)/i;
const CLEAN_WORDS = /^(false|no|none|off|0|game|gameaudio|game_audio|silence|silent|original|source|raw|clip)$/i;
const CAPTION_FILE = /\.(srt|vtt|ass|ssa|sbv|ttml)$/i;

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

function checkVerifyObject(label, verify, add) {
  if (!verify || typeof verify !== "object") return;
  for (const [key, value] of Object.entries(flatten(verify))) {
    if (!saysYes(value)) continue;
    const shown = `${key}=${JSON.stringify(value).slice(0, 80)}`;
    if (AUDIO_KEY.test(key)) add("GENERATED_AUDIO", `${label} says ${shown}: generated speech or generated audio is not allowed`);
    else if (CAPTION_KEY.test(key)) add("CAPTION_FILE", `${label} says ${shown}: no caption track is allowed`);
    else if (BURN_KEY.test(key)) add("BURNED_TEXT", `${label} says ${shown}: no burned text, title card or on-screen word is allowed`);
  }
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
  const audio = cut.audio;
  if (audio && typeof audio === "object") {
    const generated = audio.generated;
    if (Array.isArray(generated) ? generated.length > 0 : saysYes(generated)) {
      add("GENERATED_AUDIO", `${label} cut declares generated audio: generated speech or generated audio is not allowed`);
    }
    if (typeof audio.source === "string" && !CLEAN_WORDS.test(audio.source.trim())) {
      add("GENERATED_AUDIO", `${label} cut says audio.source=${JSON.stringify(audio.source)}: only the clip's own track or silence is allowed`);
    }
    if (audio.mixed !== undefined && audio.mixed !== false) {
      add("GENERATED_AUDIO", `${label} cut says audio.mixed=${JSON.stringify(audio.mixed)}: nothing may be mixed over the game's track`);
    }
  }
  const text = cut.text;
  if (text && typeof text === "object") {
    const burned = text.burned_in;
    if (Array.isArray(burned) ? burned.length > 0 : saysYes(burned)) {
      add("BURNED_TEXT", `${label} cut declares burned-in text: no burned caption or text layer is allowed`);
    }
    for (const key of ["captions", "subtitles"]) {
      const value = text[key];
      if (value === null || value === undefined || value === false) continue;
      if (typeof value === "string" && CLEAN_WORDS.test(value.trim())) continue;
      add("CAPTION_FILE", `${label} cut says ${key}=${JSON.stringify(value).slice(0, 80)}: no caption or subtitle track is allowed`);
    }
  }
}

/**
 * Check one episode folder. Returns every problem at once.
 * `verify` may be an object or an array of objects; when omitted, verify.json
 * is read from disk.
 */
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
  if (requireVerify && present.length === 0) {
    add("VERIFY_MISSING", "verify.json is missing: nothing proves the render is clean");
  }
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

  for (const file of allFiles(dir)) {
    const rel = relative(dir, file) || file;
    if (CAPTION_FILE.test(file)) add("CAPTION_FILE", `${rel} sits in the episode folder: no caption file is allowed`);
  }

  return { ok: failures.length === 0, failures };
}

/** One line for logs and reports. */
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
    console.log("OUTPUT_GUARD_PASS: no generated speech, plain ASCII title, no burned caption or text layer");
    process.exit(0);
  }
  console.error(guardSummary(result));
  for (const f of result.failures) console.error(`  FAIL ${f.code} ${f.detail}`);
  process.exit(4);
}
