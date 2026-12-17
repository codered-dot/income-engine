// Shared VIDEO-STUDIO-LAW constants and the 2026-12-17 model-answer recipe.
// Source: plans/AI-STUDIO-VIDEO-QUALITY-ANSWER-2026-12-17.md
// Standing laws remain: raw gameplay only; no voice-over/narration/TTS/music;
// unique source moments; Short and Long share zero clip keys and zero moments;
// every clip key repeats zero times in a video under the strict studio law.
export const LAW_VERSION = 2;
export const LAW_TAG = "VIDEO-STUDIO-LAW-2026-12-17";
export const BEAT_BPM = 120;
export const BEAT_SECONDS = 60 / BEAT_BPM;
// Q3 teal_amber_crisp default grade; stream/edit.mjs rotates across the exact
// Q3 allowed_values.lut_id ffmpeg filter strings.
export const GRADE =
  "eq=contrast=1.08:saturation=1.14:brightness=0.01,colorbalance=rs=0.03:gs=0.0:bs=-0.03:rh=0.04:gh=0.01:bh=-0.02,unsharp=5:5:0.60";
// Q3 allowed_values.lut_id: the only five legal grade filters for a run.
export const Q3_LUT_FILTERS = Object.freeze([
  "eq=contrast=1.08:saturation=1.14:brightness=0.01,colorbalance=rs=0.03:gs=0.0:bs=-0.03:rh=0.04:gh=0.01:bh=-0.02,unsharp=5:5:0.60",
  "eq=contrast=1.10:saturation=1.12:gamma=0.98,colorbalance=rs=-0.03:gs=0.01:bs=0.04:rh=0.00:gh=0.02:bh=0.04,unsharp=5:5:0.70",
  "eq=contrast=1.12:saturation=1.16:brightness=-0.01,colorbalance=rs=-0.02:gs=0.00:bs=0.05:rh=0.02:gh=0.02:bh=0.03,unsharp=5:5:0.75",
  "eq=contrast=1.07:saturation=1.18:gamma=1.02,colorbalance=rs=0.04:gs=0.02:bs=-0.04:rh=0.05:gh=0.02:bh=-0.03,unsharp=5:5:0.55",
  "eq=contrast=1.06:saturation=1.08:gamma=1.00,colorbalance=rs=0.00:gs=0.00:bs=0.00,unsharp=5:5:0.80",
]);
export const Q5_ENCODING = Object.freeze({
  long_video_target_bps: 8500000,
  long_video_minrate_bps: 7500000,
  long_video_maxrate_bps: 11500000,
  long_video_bufsize_bps: 17000000,
  audio_aac_bps: 192000,
  long_total_target_bps: 8692000,
  short_video_target_bps: 6500000,
  short_total_target_bps: 6692000,
  long_expected_size_576s_mib: 597,
  long_release_asset_max_bytes: 1610612736,
  long_release_asset_max_mib: 1536,
  short_release_asset_max_mib: 64,
});
export const Q9_LONG_DURATION = Object.freeze({
  canonical_long_duration_s: 576.0,
  tolerance_s: 2.0,
  accepted_range_s: Object.freeze([574.0, 578.0]),
  weekly_bandit_stretch_target_s: 618.0,
  weekly_bandit_enabled_only_if: "YouTube Long 7d AVD >= 0.52 and YT Long represents >= 50% of channel views",
});
export const Q12_LONG_ZOOM = Object.freeze({
  start_zoom: 1.0,
  end_zoom: 1.12,
  shake_amplitude_px: 0,
  odysee_zoom_delta_multiplier: 0.6,
  odysee_effective_zoom_range: Object.freeze([1.0, 1.072]),
  odysee_shake_amplitude_px: 0,
});

export const SHORT_HOOK_SECONDS = 3;
export const SHORT_HOOK_CUTS = 3;
export const LONG_HOOK_SECONDS = 3;
export const LONG_HOOK_CUTS = 3;
// Exact model answer cue tables carry two hook caption cards (0-1.5, 1.5-3.0).
export const HOOK_CAPTION_CUES = 2;
// Legacy alias used by older imports; the model answer has two hook cards.
export const SHORT_HOOK_CUES = HOOK_CAPTION_CUES;

// Strict zero-repeat standing law: 22 Short clips + 54 Long clips = 76 clean
// clips. Long uses >= 22 distinct sources (54 distinct sources here, one cut per
// source, <= 8 cuts/source). The model's 19-23 clip fallback is not applied
// because it would reuse clip keys inside a video, which the standing zero-clip
// law forbids; pool < 76 fails closed.
export const ALLOCATOR = "disjoint-76-22-54";
export const MIN_CLEAN_POOL = 76;
export const SHORT_CLIP_COUNT = 22;
export const SHORT_CUT_COUNT = SHORT_CLIP_COUNT;
export const LONG_CUT_COUNT = 54;
export const SHORT_TARGET_SECONDS = 40.0;
export const SHORT_MIN_SECONDS = 36.0;
export const SHORT_MAX_SECONDS = 45.0;
export const LONG_TARGET_SECONDS = 576.0;
export const LONG_MIN_SECONDS = 574.0;
export const LONG_MAX_SECONDS = 578.0;
export const LONG_MIN_CUTS = 47;
export const LONG_MAX_CUTS = 54;
export const LONG_MAX_CUT_SECONDS = 12.0;
export const SHORT_MAX_CUT_SECONDS = 3.5;
export const LONG_MIN_DISTINCT_SOURCES = 22;
export const LONG_MAX_CUTS_PER_SOURCE = 8;
export const SHORT_MIN_UNIQUE_RATIO = 0.85;
export const LONG_MIN_UNIQUE_RATIO = 0.4;

export const HOOKS = Object.freeze({
  pick: "A",
  options: Object.freeze([
    Object.freeze({ id: "A", text: "ZERO MARGIN LEFT", words: 3, chars: 16, selected: true }),
    Object.freeze({ id: "B", text: "HOLD THE LINE", words: 3, chars: 13, selected: false }),
    Object.freeze({ id: "C", text: "ONE SECOND LATE", words: 3, chars: 15, selected: false }),
  ]),
});
export const HOOK_PICK = "ZERO MARGIN LEFT";
export const HOOK_ALTERNATIVES = Object.freeze(["HOLD THE LINE", "ONE SECOND LATE"]);
export const THUMBNAIL_HOOK = "ZERO MARGIN";
export const THUMBNAIL_VARIANTS = Object.freeze({
  A: Object.freeze({ id: "A", text: "ZERO MARGIN", color: "#FFFFFF", frame: "peak", zoom: 1.0, stripe: "#FF2E2E" }),
  B: Object.freeze({ id: "B", text: "FINAL SECOND", color: "#FFE600", frame: "peak-0.4", zoom: 1.0, stripe: "#FF2E2E" }),
  C: Object.freeze({ id: "C", text: "NO WAY OUT", color: "#FFFFFF", frame: "peak", zoom: 1.35, stripe: "#FF2E2E" }),
});

const STATE_SPEED = Object.freeze({ A: 1.0, B: 1.12, C: 0.94, D: 1.06 });
const STATE_MOTION = Object.freeze({
  A: "slow_push_in",
  B: "lateral_pan_8pct",
  C: "micro_settle",
  D: "focal_lock_1.02",
});

// Short 40.0 s beat map (22 cuts, 22 distinct clips).
const SHORT_CUT_SPECS = [
  [1.0, "A", "hook", "Peak climax near-miss/elimination"],
  [1.0, "B", "hook", "Immediate threat entry"],
  [1.0, "D", "hook", "High-speed dodge/counter"],
  [2.0, "A", "context", "Opening context"],
  [2.0, "B", "context", "Opening context"],
  [2.0, "D", "context", "Opening context"],
  [2.0, "A", "context", "Opening context"],
  [1.5, "B", "escalation", "Pressure rises"],
  [2.5, "C", "escalation", "Pressure rises"],
  [1.5, "D", "escalation", "Pressure rises"],
  [2.5, "A", "escalation", "Pressure rises"],
  [1.5, "B", "escalation", "Pressure rises"],
  [2.5, "C", "escalation", "Pressure rises"],
  [2.0, "D", "escalation", "Pressure rises"],
  [1.5, "A", "climax", "Climax escalation"],
  [2.0, "B", "climax", "Climax escalation"],
  [1.5, "D", "climax", "Climax escalation"],
  [2.0, "C", "climax", "Climax escalation"],
  [2.0, "B", "climax", "Climax escalation"],
  [2.0, "A", "climax", "Climax escalation"],
  [2.5, "C", "payoff", "Decisive payoff"],
  [1.5, "B", "loop", "Motion-matched exit loop"],
];

// Long 576.0 s / 54 cut beat map. Hook 3x1 s; Act I 9x12; Act II 15x12 + 4x9;
// Act III 10x12 + 6x10.5 + 1x9; Act IV 3x10 + 3x9.
const LONG_ACT_PATTERNS = {
  hook: [1, 1, 1],
  act1: [12, 12, 12, 12, 12, 12, 12, 12, 12],
  act2: [12, 12, 12, 12, 9, 12, 12, 12, 12, 9, 12, 12, 12, 12, 9, 12, 12, 12, 9],
  act3: [12, 12, 12, 10.5, 10.5, 10.5, 12, 12, 12, 10.5, 10.5, 10.5, 12, 12, 12, 12, 9],
  act4: [10, 10, 10, 9, 9, 9],
};
const ACT_LABEL = {
  hook: "Hook - Three-Clip Cold Open",
  act1: "Act I - Context & Opening Pressure",
  act2: "Act II - Escalation",
  act3: "Act III - Peak Intensity",
  act4: "Act IV - Payoff & Clean Exit",
};

function buildLongSpecs() {
  const specs = [];
  let global = 0;
  for (const act of ["hook", "act1", "act2", "act3", "act4"]) {
    for (const durationSec of LONG_ACT_PATTERNS[act]) {
      const state = act === "hook" ? ["A", "B", "D"][global % 3] : ["A", "B", "D"][global % 3];
      specs.push({
        index: global + 1,
        durationSec,
        state,
        speed: STATE_SPEED[state],
        motion: STATE_MOTION[state],
        section: act === "hook" ? "hook" : act,
        act: ACT_LABEL[act],
      });
      global += 1;
    }
  }
  return specs;
}

export const SHORT_CUT_RECIPE = Object.freeze(
  SHORT_CUT_SPECS.map(([durationSec, state, section, beat], i) => Object.freeze({
    index: i + 1,
    durationSec,
    state,
    speed: STATE_SPEED[state],
    motion: STATE_MOTION[state],
    section,
    beat,
    progress: `[${String(i + 1).padStart(2, "0")}/22]`,
    outStart: SHORT_CUT_SPECS.slice(0, i).reduce((sum, row) => sum + row[0], 0),
  }))
);

export const LONG_CUT_RECIPE = Object.freeze(
  buildLongSpecs().map((spec) => Object.freeze({
    ...spec,
    progress: `[${String(spec.index).padStart(2, "0")}/54]`,
    outStart: buildLongSpecs().slice(0, spec.index - 1).reduce((sum, row) => sum + row.durationSec, 0),
  }))
);

export const LONG_ACTS = Object.freeze([
  Object.freeze({ id: "hook", start: 0, end: 3, label: ACT_LABEL.hook }),
  Object.freeze({ id: "act1", start: 3, end: 111, label: ACT_LABEL.act1 }),
  Object.freeze({ id: "act2", start: 111, end: 327, label: ACT_LABEL.act2 }),
  Object.freeze({ id: "act3", start: 327, end: 519, label: ACT_LABEL.act3 }),
  Object.freeze({ id: "act4", start: 519, end: 576, label: ACT_LABEL.act4 }),
]);

export const LONG_CHAPTERS = Object.freeze([
  Object.freeze({ start: 0, title: "Three-Clip Cold Open" }),
  Object.freeze({ start: 3, title: "Opening Drop Pressure" }),
  Object.freeze({ start: 111, title: "Mid-Match Escalation" }),
  Object.freeze({ start: 327, title: "Peak Clash Chains" }),
  Object.freeze({ start: 519, title: "Final Payoff Sequence" }),
]);

export const SHORT_CUE_TABLE = Object.freeze([
  Object.freeze({ start: 0.0, end: 1.5, text: "ZERO MARGIN LEFT" }),
  Object.freeze({ start: 1.5, end: 3.0, text: "NO WAY OUT" }),
  Object.freeze({ start: 3.0, end: 6.0, text: "THE SETUP" }),
  Object.freeze({ start: 7.0, end: 10.5, text: "PRESSURE BUILDS" }),
  Object.freeze({ start: 11.0, end: 14.5, text: "CLOSING IN FAST" }),
  Object.freeze({ start: 16.5, end: 20.0, text: "WATCH THIS ANGLE" }),
  Object.freeze({ start: 21.5, end: 24.5, text: "NO ROOM FOR ERROR" }),
  Object.freeze({ start: 25.0, end: 28.5, text: "SECOND WAVE HITS" }),
  Object.freeze({ start: 30.0, end: 33.5, text: "LOCKED ON TARGET" }),
  Object.freeze({ start: 34.0, end: 35.8, text: "FINAL STAND" }),
  Object.freeze({ start: 36.0, end: 38.5, text: "CLEAN FINISH" }),
  Object.freeze({ start: 38.5, end: 40.0, text: "RUN IT BACK" }),
]);

export const LONG_CUE_TABLE = Object.freeze([
  Object.freeze({ start: 0.0, end: 1.5, text: "ZERO MARGIN LEFT" }),
  Object.freeze({ start: 1.5, end: 3.0, text: "FIFTY FOUR CUTS" }),
  Object.freeze({ start: 3.0, end: 6.5, text: "ACT ONE BEGINS" }),
  Object.freeze({ start: 51.0, end: 54.5, text: "FIRST CONTACT" }),
  Object.freeze({ start: 111.0, end: 114.5, text: "PRESSURE CLIMBS" }),
  Object.freeze({ start: 219.0, end: 222.5, text: "NO SAFE COVER" }),
  Object.freeze({ start: 327.0, end: 330.5, text: "PEAK INTENSITY" }),
  Object.freeze({ start: 423.0, end: 426.5, text: "RAZOR THIN EDGE" }),
  Object.freeze({ start: 519.0, end: 522.5, text: "FINAL ACT" }),
  Object.freeze({ start: 564.0, end: 568.5, text: "DECISIVE PAYOFF" }),
  Object.freeze({ start: 572.0, end: 575.5, text: "LOCKED IN" }),
]);

// Q6 conflict resolution: Short caption box x 90..880, y 1120..1280,
// ASS Alignment 2 / MarginL 90 / MarginR 200 / MarginV 640 / FontSize 70 /
// MaxLines 2; Long caption box x 180..1740, y 860..960, ASS Alignment 2 /
// MarginL 180 / MarginR 180 / MarginV 120 / FontSize 60 / MaxLines 2.
export const CAPTION_SAFE_ZONES = Object.freeze({
  short: Object.freeze({
    width: 1080,
    height: 1920,
    safe_zone: Object.freeze({ xMin: 70, xMax: 880, yMin: 240, yMax: 1350 }),
    tiktok_column: Object.freeze({ xMin: 880, xMax: 1080, yMin: 0, yMax: 1920 }),
    excluded_ui_zones: Object.freeze({ top_bar_y_lt: 240, right_rail_x_gt: 880, bottom_overlay_y_gt: 1350, left_edge_x_lt: 70 }),
    progress_box: Object.freeze({ x: 90, y: 250, w: 790, h: 80, fontPx: 40, alpha: 0.8, color: "#FFFFFF", background: "#000000" }),
    caption_box: Object.freeze({ x: 90, y: 1120, w: 790, h: 160, fontPx: 70, outlinePx: 3, alpha: 0.85, color: "#FFFFFF", background: "#000000", maxLines: 2, alignment: 2, margins: Object.freeze({ MarginL: 90, MarginR: 200, MarginV: 640 }) }),
    top_telemetry_badge_px: Object.freeze({ x_min: 90, x_max: 880, y_min: 250, y_max: 330 }),
    g9_allowed_band: Object.freeze({ x: Object.freeze([70, 890]), y: Object.freeze([1080, 1320]) }),
    progressFormat: "[01/22]",
  }),
  long: Object.freeze({
    width: 1920,
    height: 1080,
    safe_zone: Object.freeze({ xMin: 160, xMax: 1760, yMin: 840, yMax: 975 }),
    tiktok_column: null,
    progress_box: Object.freeze({ x: 96, y: 56, w: 544, h: 64, fontPx: 40, alpha: 0.8, color: "#FFFFFF", background: "#000000" }),
    caption_box: Object.freeze({ x: 180, y: 860, w: 1560, h: 100, fontPx: 60, outlinePx: 3, alpha: 0.85, color: "#FFFFFF", background: "#000000", maxLines: 2, alignment: 2, margins: Object.freeze({ MarginL: 180, MarginR: 180, MarginV: 120 }) }),
    top_telemetry_badge_px: Object.freeze({ x_min: 96, x_max: 640, y_min: 56, y_max: 120 }),
    g9_allowed_band: Object.freeze({ x: Object.freeze([160, 1760]), y: Object.freeze([840, 975]) }),
    progressFormat: "[01/54]",
  }),
});

export const QUALITY_GATES = Object.freeze({
  active_pixels: Object.freeze({ short: 0.9, long: 0.88 }),
  static_span_seconds: Object.freeze({ short: 1.2, long: 2.0 }),
  lull_seconds: 2.5,
  short_cut_max_seconds: 3.5,
  long_cut_max_seconds: 12.0,
  short_min_unique_ratio: SHORT_MIN_UNIQUE_RATIO,
  long_min_unique_ratio: LONG_MIN_UNIQUE_RATIO,
  phash_hamming_min: 12,
  upload_spacing_minutes: 240,
  telemetry: Object.freeze({
    min_impressions: 1000,
    normal: Object.freeze({ short_3s_hold: 0.70, long_avd: 0.45, youtube_ctr: 0.05 }),
    early_stop: Object.freeze({ short_3s_hold: 0.65, long_avd: 0.35, youtube_ctr: 0.04 }),
  }),
  audio: Object.freeze({
    lufs: -14.0,
    lufs_tolerance: 1.0,
    true_peak_max_dbtp: -1.0,
    clipped_samples_max: 0,
    lra: 7.0,
    glue_compressor: "ratio=2.5:attack=10ms:release=80ms",
    loudnorm: "I=-14.0:TP=-1.0:LRA=7.0:linear=true",
    limiter: "alimiter=limit=0.78:attack=1:release=50:level=false",
  }),
});

export const AUDIO_LAYERS = Object.freeze([
  Object.freeze({ id: "raw_game_diegetic", target_lufs: -16, treatment: "highpass=f=80, sidechain-ducked -4 dB on cut impacts" }),
  Object.freeze({ id: "sub_pulse_bass", target_lufs: -22, treatment: "55 Hz / 110 Hz muted saw/sine eighth-note pulse, 0.25 s interval" }),
  Object.freeze({ id: "perc_clock_grid", target_lufs: -24, treatment: "filtered-noise tick every 0.5 s beat + soft sub kick on beats 1 & 3" }),
  Object.freeze({ id: "synth_tension_pad", target_lufs: -25, treatment: "bandpass-swept harmonic drone 160 Hz - 1.1 kHz, rising cutoff per act" }),
  Object.freeze({ id: "cut_accent_sfx", target_lufs: null, treatment: "200 ms reverse-noise riser + 60->30 Hz sub punch (-9 dBFS transient) at hook, every Short cut, every 10-12 s / act transition in Long" }),
]);

export const PLATFORM_PLACEHOLDERS = Object.freeze([
  "{GAME}",
  "{GAME_TAG}",
  "{CLIP_COUNT}",
  "{HOOK}",
  "{CREATOR}",
  "{ENTRY_PAGE_LINE}",
]);

export const THUMBNAIL_HOOKS = Object.freeze(["ZERO MARGIN", "FINAL SECOND", "NO WAY OUT"]);
export const THUMBNAIL_TEXT_FLOOR_PX = Object.freeze({ short: 156, long: 136 });
export const THUMBNAIL_CONTRAST_MIN = 7.0;
export const THUMBNAIL_BADGE_HEIGHT_RATIO_MIN = 0.22;
export const YOUTUBE_THUMBNAIL_PERMISSION_REQUIRED = true;
export const DAILYMOTION_PAUSED_DEFAULT = true;
