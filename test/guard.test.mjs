/**
 * Render-path output guard under VIDEO-STUDIO-LAW 2026-12-17 and the legacy
 * grandfathering path.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkOutputGuard, guardSummary } from "../stream/guard.mjs";

const LAW = "VIDEO-STUDIO-LAW-2026-12-17";

function modernVerify() {
  return {
    law_version: 2,
    law_tag: LAW,
    edit: {
      law: LAW, unique_moments: true, hook_seconds: 3, hook_cuts: 3, speeds_distinct: 5, motions_distinct: 6,
      grade: "eq=contrast=1.08", captions_burned: 52, captions_all_on_beat: true, sound_design: ["original_synth_score", "original_sfx"],
    },
    short: { audio: { source: "clip + original score", generated: ["original_synth_score", "original_sfx"] }, text: { burned_in: ["beat-timed captions"], captionFiles: [], captions: { count: 19, hook_cues: 3, all_on_beat: true, bpm: 120 } } },
    long: { audio: { source: "clip + original score", generated: ["original_synth_score", "original_sfx"] }, text: { burned_in: ["beat-timed captions"], captionFiles: [], captions: { count: 33, hook_cues: 3, all_on_beat: true, bpm: 120 } } },
  };
}

function modernCut() {
  return {
    law_version: 2,
    law: LAW,
    audio: { source: "clip + original score", generated: ["original_synth_score", "original_sfx"], original: true, mixed: true, tts: false, narration: false },
    text: { burned_in: ["beat-timed captions"], captions: { count: 19, hook_cues: 3, all_on_beat: true, bpm: 120 }, subtitles: null },
    edit: { unique_moments: true, moments_unique_across_episode: true },
  };
}

function folder(extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), "guard-"));
  writeFileSync(join(dir, "verify.json"), JSON.stringify(extra.verify ?? modernVerify()));
  writeFileSync(join(dir, "seo.json"), JSON.stringify(extra.seo ?? { title: "Synthetic Test Game: 19 Clips Worth Watching Today", description: "ok", tags: ["a", "b", "c", "d", "e"] }));
  writeFileSync(join(dir, "cut-short.json"), JSON.stringify(extra.cutShort ?? modernCut()));
  writeFileSync(join(dir, "cut-long.json"), JSON.stringify(extra.cutLong ?? modernCut()));
  for (const [name, body] of Object.entries(extra.files || {})) writeFileSync(join(dir, name), body);
  return dir;
}

const codes = (r) => r.failures.map((f) => f.code);

test("a clean law-v2 episode passes the output guard", () => {
  const r = checkOutputGuard(folder());
  assert.equal(r.ok, true, JSON.stringify(r.failures));
  assert.equal(guardSummary(r), "OUTPUT_GUARD_PASS");
});

test("law-v2 guard refuses missing caption proof, wrong audio layers, speech, non-ASCII title and sidecar caption files", () => {
  const noCaps = modernVerify();
  noCaps.edit.captions_burned = 0;
  assert.ok(codes(checkOutputGuard(folder({ verify: noCaps }))).includes("CAPTION_REQUIRED"));
  const badAudio = modernVerify();
  badAudio.short.audio.generated = ["downloaded_music"];
  assert.ok(codes(checkOutputGuard(folder({ verify: badAudio }))).includes("GENERATED_AUDIO"));
  const speech = modernVerify();
  speech.long.tts = true;
  assert.ok(codes(checkOutputGuard(folder({ verify: speech }))).includes("GENERATED_AUDIO"));
  const title = folder({ seo: { title: "Bad | らいじん", description: "ok", tags: ["a", "b", "c", "d", "e"] } });
  assert.ok(codes(checkOutputGuard(title)).includes("TITLE_NON_ASCII"));
  const sidecar = folder({ files: { "captions.ass": "[Script Info]" } });
  assert.ok(codes(checkOutputGuard(sidecar)).includes("CAPTION_FILE"));
  const subtitles = modernVerify();
  subtitles.short.streams = [{ type: "subtitle", codec: "mov_text" }];
  assert.ok(codes(checkOutputGuard(folder({ verify: subtitles }))).includes("CAPTION_FILE"));
});

test("legacy verify objects keep the old refusals and still allow a clean old episode", () => {
  const legacyClean = { audio: { source: "game", generated: false }, captions: false, burnedText: false, width: 1080, height: 1920 };
  const legacyCut = { audio: { source: "game", generated: [], mixed: false }, text: { burned_in: [], captions: false, subtitles: null } };
  const ok = checkOutputGuard(folder({ verify: legacyClean, cutShort: legacyCut, cutLong: legacyCut }));
  assert.equal(ok.ok, true, JSON.stringify(ok.failures));
  const bad = { audio: { source: "tts", generated: true }, captions: true, burnedText: true };
  const dir = folder({ verify: legacyClean, cutShort: legacyCut, cutLong: legacyCut });
  writeFileSync(join(dir, "verify.json"), JSON.stringify(bad));
  const r = checkOutputGuard(dir);
  for (const code of ["GENERATED_AUDIO", "CAPTION_FILE", "BURNED_TEXT"]) assert.ok(codes(r).includes(code), `${code} in ${codes(r)}`);
});

test("missing verify.json is refused unless the caller explicitly supplies verify", () => {
  const dir = mkdtempSync(join(tmpdir(), "guard-missing-"));
  assert.ok(codes(checkOutputGuard(dir)).includes("VERIFY_MISSING"));
  assert.ok(!codes(checkOutputGuard(dir, { verify: modernVerify(), seo: { title: "A", description: "ok", tags: [] } })).includes("VERIFY_MISSING"));
});

test("edit audio evidence declares original sound design for the verifier", () => {
  const src = readFileSync(new URL("../stream/edit.mjs", import.meta.url), "utf8");
  const start = src.indexOf("const audioBlock");
  const end = src.indexOf("const textBlock", start);
  assert.ok(start > 0 && end > start, "audioBlock found");
  const block = src.slice(start, end);
  assert.match(block, /sound_design:\s*\{[\s\S]*original:\s*true/);
});
