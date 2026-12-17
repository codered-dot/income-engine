/**
 * Own caption engine: beat grid, hook words, sanitising, ASS output, no claim
 * words, no sidecar files.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCaptionCues, cuesOnBeat, captionStats, buildAss, hookWordsFor, sanitizeCaptionText, splitCaptionChunks, CAPTION_BPM } from "../stream/captions.mjs";
import { buildPlan } from "../stream/plan.mjs";

function pool() {
  return {
    subject: { name: "Synthetic Test Game", id: "1" },
    category: "gaming",
    gate: { ok: true, duplicates: [] },
    clips: Array.from({ length: 24 }, (_, i) => ({
      key: `twitch-${1000 + i}`, title: `clip ${i} — crazy moment`, creator: `creator${i}`, page: `https://clips.twitch.tv/synth-${i}`, views: 1000 - i, posted_at: "2026-12-17T09:00:00Z", seconds: 50, width: 1920, height: 1080,
    })),
  };
}

test("caption text is printable single-line uppercase ASCII and drops claim words", () => {
  assert.equal(sanitizeCaptionText("  Hello,   world!  "), "HELLO WORLD!");
  assert.ok(!/captions|narration|voice|tts|views/i.test(sanitizeCaptionText("captions 1.2M views narration voice-over tts")));
  assert.deepEqual(splitCaptionChunks("one two three four five", 2), ["one two", "three four", "five"]);
  for (const cat of ["gaming", "news", "tech", "sports", "entertainment", "seasonal", "viral"]) {
    assert.equal(hookWordsFor(cat).length, 3);
  }
});

test("Short captions: 3 one-word hook cues at 0-3 s and body cues split on whole beats", () => {
  const plan = buildPlan({ pool: pool(), trend: {}, day: "2026-12-17" });
  const cues = buildCaptionCues({ kind: "short", hookSegments: plan.short.hook, segments: plan.short.body, clips: plan.record.clips, name: "Synthetic", category: "gaming" });
  assert.equal(cuesOnBeat(cues, CAPTION_BPM), true);
  const stats = captionStats(cues, CAPTION_BPM);
  assert.equal(stats.hook_cues, 3);
  assert.equal(stats.all_on_beat, true);
  assert.deepEqual(cues.slice(0, 3).map((c) => [c.start, c.end, c.text]), [[0, 1, "WAIT"], [1, 2, "FOR"], [2, 3, "IT"]]);
  assert.equal(cues[cues.length - 1].end, 39);
  assert.ok(cues.every((c) => c.end > c.start));
});

test("Long captions: 3 hook cues plus a chapter caption at each chapter cut", () => {
  const plan = buildPlan({ pool: pool(), trend: {}, day: "2026-12-17" });
  const cues = buildCaptionCues({ kind: "long", hookSegments: plan.long.hook, segments: plan.long.segments, clips: plan.record.clips, name: "Synthetic", category: "gaming" });
  assert.equal(cuesOnBeat(cues, CAPTION_BPM), true);
  const stats = captionStats(cues, CAPTION_BPM);
  assert.equal(stats.hook_cues, 3);
  assert.equal(stats.chapter_cues, plan.long.segments.length);
  assert.equal(cuesOnBeat([{ start: 0, end: 0.7 }]), false);
});

test("ASS script is plain text with one Dialogue line per cue and Hook/Body styles", () => {
  const cues = [
    { start: 0, end: 1, text: "WAIT", style: "Hook" },
    { start: 1, end: 2, text: "FOR", style: "Hook" },
    { start: 2, end: 3, text: "IT", style: "Hook" },
    { start: 3, end: 5.5, text: "CLIP TITLE", style: "Body" },
  ];
  const ass = buildAss({ cues, width: 1080, height: 1920 });
  assert.match(ass, /^\[Script Info\]/);
  assert.match(ass, /Style: Hook,DejaVu Sans,/);
  assert.match(ass, /Style: Body,DejaVu Sans,/);
  assert.equal((ass.match(/^Dialogue: /gm) || []).length, 4);
  assert.match(ass, /Dialogue: 0,0:00:00\.00,0:00:01\.00,Hook,,0,0,0,,WAIT/);
  assert.match(ass, /PlayResX: 1080/);
});
