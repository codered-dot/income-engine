/**
 * Burned beat-timed captions for the disjoint-pool cut schema.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildAss, buildSpecCaptionCues, cuesOnBeat, captionStats, hookWordsFor, sanitizeCaptionText, splitCaptionChunks, CAPTION_BPM,
} from "../stream/captions.mjs";
import { allocateAndBuildEpisode } from "../stream/lib/allocate.mjs";

function pool(count = 40) {
  return {
    clips: Array.from({ length: count }, (_, i) => ({
      key: `twitch-${1000 + i}`,
      title: `clip ${i} — crazy moment`,
      creator: `creator${i}`,
      page: `https://clips.twitch.tv/synth-${i}`,
      views: 1000 - i,
      posted_at: "2026-12-17T09:00:00Z",
      seconds: 50,
      width: 1920,
      height: 1080,
    })),
  };
}

function withBeats(segments, totalSeconds) {
  const beat = 60 / CAPTION_BPM;
  let acc = 0;
  let prev = 0;
  return segments.map((seg, i) => {
    acc += Number(seg.durationSec ?? 0);
    let end = i === segments.length - 1 ? Math.round(totalSeconds / beat) : Math.round(acc / beat);
    if (end <= prev) end = prev + 1;
    const row = { ...seg, clip: seg.left?.clipKey ?? seg.clip, beat_start: prev, beat_end: end };
    prev = end;
    return row;
  });
}

test("caption text is printable single-line uppercase ASCII and drops claim words", () => {
  assert.equal(sanitizeCaptionText("  Hello,   world!  "), "HELLO WORLD!");
  assert.ok(!/captions|narration|voice|tts|views/i.test(sanitizeCaptionText("captions 1.2M views narration voice-over tts")));
  assert.deepEqual(splitCaptionChunks("one two three four five", 2), ["one two", "three four", "five"]);
  for (const cat of ["gaming", "news", "tech", "sports", "entertainment", "seasonal", "viral"]) {
    assert.equal(hookWordsFor(cat).length, 3);
  }
});

test("Short captions: 3 one-word hook cues at 0-3 s, one card per body segment, progress per cut", () => {
  const rawPool = pool(40);
  const plan = allocateAndBuildEpisode({ episodeId: "cap", rawPool, historyIndex: { byClipKey: new Map(), byHash: new Map(), byVod: new Map() } });
  const total = Number(plan.cutShort.segments.reduce((s, x) => s + x.durationSec, 0).toFixed(3));
  const segments = withBeats(plan.cutShort.segments, total);
  const cues = buildSpecCaptionCues({ kind: "short", segments, clips: rawPool.clips, name: "Synthetic", category: "gaming" });
  assert.equal(cuesOnBeat(cues, CAPTION_BPM), true);
  const stats = captionStats(cues, CAPTION_BPM);
  assert.equal(stats.hook_cues, 3);
  assert.equal(stats.progress_cues, 12);
  assert.equal(stats.all_on_beat, true);
  assert.deepEqual(cues.slice(0, 3).map((c) => [c.start, c.end, c.text]), [[0, 1, "WAIT"], [1, 2, "FOR"], [2, 3, "IT"]]);
  assert.equal(cues[cues.length - 1].end, 39);
  assert.ok(cues.every((c) => c.end > c.start));
});

test("Long captions: 3 hook cues, one chapter caption per dual-pane cut, progress per cut", () => {
  const rawPool = pool(40);
  const plan = allocateAndBuildEpisode({ episodeId: "cap-long", rawPool, historyIndex: { byClipKey: new Map(), byHash: new Map(), byVod: new Map() } });
  const total = Number(plan.cutLong.segments.reduce((s, x) => s + x.durationSec, 0).toFixed(3));
  const segments = withBeats(plan.cutLong.segments, total);
  const cues = buildSpecCaptionCues({ kind: "long", segments, clips: rawPool.clips, name: "Synthetic", category: "gaming" });
  assert.equal(cuesOnBeat(cues, CAPTION_BPM), true);
  const stats = captionStats(cues, CAPTION_BPM);
  assert.equal(stats.hook_cues, 3);
  assert.equal(stats.chapter_cues, 14);
  assert.equal(stats.progress_cues, 14);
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
