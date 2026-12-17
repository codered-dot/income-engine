/**
 * Burned beat-timed captions for the model answer 2026-12-17 (exact cue
 * tables, [nn/NN] progress counter, exact safe-zone boxes and font sizes).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildAss, buildSpecCaptionCues, cuesOnBeat, captionStats, captionLayout, hookWordsFor, sanitizeCaptionText, splitCaptionChunks, CAPTION_BPM,
} from "../stream/captions.mjs";
import { allocateAndBuildEpisode } from "../stream/lib/allocate.mjs";
import { SHORT_CUE_TABLE, LONG_CUE_TABLE, CAPTION_SAFE_ZONES } from "../stream/lib/law.mjs";

function pool(count = 84) {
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

test("caption text is printable single-line uppercase ASCII and drops claim words", () => {
  assert.equal(sanitizeCaptionText("  Hello,   world!  "), "HELLO WORLD!");
  assert.ok(!/captions|narration|voice|tts|views/i.test(sanitizeCaptionText("captions 1.2M views narration voice-over tts")));
  assert.deepEqual(splitCaptionChunks("one two three four five", 2), ["one two", "three four", "five"]);
  for (const cat of ["gaming", "news", "tech", "sports", "entertainment", "seasonal", "viral"]) {
    assert.equal(hookWordsFor(cat).length, 3);
  }
});

test("Short captions: exact 12-row model cue table + 2 hook cues + 22 progress counters, all on beat", () => {
  const rawPool = pool(84);
  const plan = allocateAndBuildEpisode({ episodeId: "cap", rawPool, historyIndex: { byClipKey: new Map(), byHash: new Map(), byVod: new Map() } });
  const segments = plan.cutShort.segments.map((s, i) => ({ ...s, index: i + 1, out_start: plan.cutShort.segments.slice(0, i).reduce((a, x) => a + x.durationSec, 0) }));
  const cues = buildSpecCaptionCues({ kind: "short", segments });
  assert.equal(cuesOnBeat(cues, CAPTION_BPM), true);
  const stats = captionStats(cues, CAPTION_BPM);
  assert.equal(stats.hook_cues, 2);
  assert.equal(stats.body_cues, 10);
  assert.equal(stats.progress_cues, 22);
  assert.equal(stats.count, 34);
  assert.equal(stats.all_on_beat, true);
  assert.equal(stats.max_words_per_card <= 4, true);
  assert.deepEqual(cues.slice(0, 2).map((c) => [c.start, c.end, c.text]), [[0, 1.5, "ZERO MARGIN LEFT"], [1.5, 3, "NO WAY OUT"]]);
  assert.deepEqual(cues.slice(0, 12).map((c) => c.text), SHORT_CUE_TABLE.map((r) => r.text));
  const finalStand = cues.find((c) => c.text === "FINAL STAND");
  assert.ok(finalStand && finalStand.start === 34 && finalStand.end === 35.8, "exact 34.0-35.8 s FINAL STAND cue survives beat tolerance");
  assert.equal(cues[33].text, "[22/22]");
  assert.equal(cues[33].end, 40);
  assert.ok(cues.every((c) => c.end > c.start));
});

test("Long captions: exact 11-row model cue table + 2 hook cues + 54 progress counters", () => {
  const rawPool = pool(84);
  const plan = allocateAndBuildEpisode({ episodeId: "cap-long", rawPool, historyIndex: { byClipKey: new Map(), byHash: new Map(), byVod: new Map() } });
  const segments = plan.cutLong.segments.map((s, i) => ({ ...s, index: i + 1, out_start: plan.cutLong.segments.slice(0, i).reduce((a, x) => a + x.durationSec, 0) }));
  const cues = buildSpecCaptionCues({ kind: "long", segments });
  assert.equal(cuesOnBeat(cues, CAPTION_BPM), true);
  const stats = captionStats(cues, CAPTION_BPM);
  assert.equal(stats.hook_cues, 2);
  assert.equal(stats.body_cues, 9);
  assert.equal(stats.progress_cues, 54);
  assert.equal(stats.count, 65);
  assert.deepEqual(cues.slice(0, 11).map((c) => c.text), LONG_CUE_TABLE.map((r) => r.text));
  assert.equal(cues[64].text, "[54/54]");
  assert.equal(cues[64].end, 576);
  assert.equal(cuesOnBeat([{ start: 0, end: 0 }]), false);
});

test("ASS script uses exact model fonts, boxes, styles, and one Dialogue line per cue", () => {
  const cues = buildSpecCaptionCues({ kind: "short", segments: Array.from({ length: 22 }, (_, i) => ({ out_start: i * (40 / 22), seconds: 40 / 22 })) });
  const ass = buildAss({ cues, width: 1080, height: 1920, kind: "short" });
  assert.match(ass, /^\[Script Info\]/);
  assert.match(ass, /PlayResX: 1080/);
  assert.match(ass, /Style: Hook,DejaVu Sans,70,/);
  assert.match(ass, /Style: Body,DejaVu Sans,70,/);
  assert.match(ass, /Style: Progress,DejaVu Sans,40,/);
  assert.match(ass, /Style: Hook,DejaVu Sans,70,[^\n]*,2,90,200,640,1/);
  assert.match(ass, /MaxLines: 2/);
  assert.equal((ass.match(/^Dialogue: /gm) || []).length, cues.length);
  assert.match(ass, /Dialogue: 0,0:00:00\.00,0:00:01\.50,Hook,,0,0,0,,\{\\an5\\pos\(485,1200\)\}ZERO MARGIN LEFT/);
  assert.match(ass, /Dialogue: 0,0:00:00\.00,.*Progress,,0,0,0,,\{\\an5\\pos\(485,290\)\}\[01\/22\]/);
  const longAss = buildAss({ cues: buildSpecCaptionCues({ kind: "long", segments: Array.from({ length: 54 }, (_, i) => ({ out_start: i * (576 / 54), seconds: 576 / 54 })) }), width: 1920, height: 1080, kind: "long" });
  assert.match(longAss, /Style: Hook,DejaVu Sans,60,/);
  assert.match(longAss, /Style: Progress,DejaVu Sans,40,/);
  assert.match(longAss, /Style: Hook,DejaVu Sans,60,[^\n]*,2,180,180,120,1/);
  assert.match(longAss, /\{\\an5\\pos\(960,910\)\}ZERO MARGIN LEFT/);
  assert.match(longAss, /\{\\an5\\pos\(368,88\)\}\[01\/54\]/);
});

test("captionLayout carries the exact Q6 safe zones and boxes", () => {
  const s = captionLayout("short", 1080, 1920);
  assert.deepEqual(s.safe_zone, { xMin: 70, xMax: 880, yMin: 240, yMax: 1350 });
  assert.deepEqual(s.tiktok_column, { xMin: 880, xMax: 1080, yMin: 0, yMax: 1920 });
  assert.deepEqual(s.excluded_ui_zones, { top_bar_y_lt: 240, right_rail_x_gt: 880, bottom_overlay_y_gt: 1350, left_edge_x_lt: 70 });
  assert.equal(s.caption_box.fontPx, 70);
  assert.equal(s.caption_box.x, 90);
  assert.equal(s.caption_box.y, 1120);
  assert.equal(s.caption_box.w, 790);
  assert.equal(s.caption_box.h, 160);
  assert.deepEqual(s.caption_box.margins, { MarginL: 90, MarginR: 200, MarginV: 640 });
  assert.equal(s.caption_box.alignment, 2);
  assert.equal(s.caption_box.maxLines, 2);
  assert.equal(s.progress_box.x, 90);
  assert.equal(s.progress_box.y, 250);
  assert.deepEqual(s.top_telemetry_badge_px, { x_min: 90, x_max: 880, y_min: 250, y_max: 330 });
  assert.equal(s.progress_format, "[01/22]");
  const l = captionLayout("long", 1920, 1080);
  assert.deepEqual(l.safe_zone, { xMin: 160, xMax: 1760, yMin: 840, yMax: 975 });
  assert.equal(l.caption_box.fontPx, 60);
  assert.equal(l.caption_box.x, 180);
  assert.equal(l.caption_box.y, 860);
  assert.equal(l.caption_box.w, 1560);
  assert.equal(l.caption_box.h, 100);
  assert.deepEqual(l.caption_box.margins, { MarginL: 180, MarginR: 180, MarginV: 120 });
  assert.equal(l.progress_box.x, 96);
  assert.equal(l.progress_box.y, 56);
  assert.deepEqual(l.top_telemetry_badge_px, { x_min: 96, x_max: 640, y_min: 56, y_max: 120 });
  assert.equal(l.progress_format, "[01/54]");
  assert.deepEqual(CAPTION_SAFE_ZONES.short.safe_zone, s.safe_zone);
});
