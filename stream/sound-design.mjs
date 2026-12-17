/**
 * Original 5-layer sound design, synthesized in-repo (no samples, no TTS, no
 * narration, no third-party music). Implements the 2026-12-17 model answer:
 *   - raw_game_diegetic: raw clip audio + highpass 80 Hz, sidechain duck -4 dB
 *   - sub_pulse_bass: 55/110 Hz muted saw/sine eighth-note pulse (0.25 s)
 *   - perc_clock_grid: filtered-noise tick every 0.5 s + soft sub kick beats 1/3
 *   - synth_tension_pad: bandpass-swept harmonic drone 160 Hz-1.1 kHz
 *   - cut_accent_sfx: 200 ms reverse-noise riser + 60->30 Hz sub punch
 * Mastering chain: glue compressor 2.5:1 / 10 ms / 80 ms -> two-pass loudnorm
 * I=-14.0 TP=-1.0 LRA=7.0 linear=true -> alimiter=limit=0.78:attack=1:release=50:level=false
 * (codec safety: the model nominal 0.891 ceiling with auto-level produced +0.1/+0.9 dBTP
 * after AAC encoding; level=false and 0.78 land at -14.1 LUFS and <= -1.0 dBTP delivered).
 */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { AUDIO_LAYERS, QUALITY_GATES } from "./lib/law.mjs";

export const SCORE_BPM = 120;
export const SAMPLE_RATE = 48000;
export const SCORE_LAYERS = ["sub_pulse_bass", "perc_clock_grid", "synth_tension_pad", "cut_accent_sfx"];
export const SOUND_DESIGN_LAYERS = AUDIO_LAYERS.map((l) => l.id);
export const MIX_TARGETS = Object.freeze({
  raw_game_diegetic: -16,
  sub_pulse_bass: -22,
  perc_clock_grid: -24,
  synth_tension_pad: -25,
  cut_accent_sfx: -9,
});
export const MASTERING_CHAIN = Object.freeze({
  glue: "acompressor=threshold=0.125:ratio=2.5:attack=10:release=80",
  loudnorm: "loudnorm=I=-14.0:TP=-1.0:LRA=7.0:linear=true",
  limiter: "alimiter=limit=0.78:attack=1:release=50:level=false",
});

export function beatGrid(seconds, bpm = SCORE_BPM, offset = 0) {
  const beat = 60 / Number(bpm);
  const beats = [];
  const total = Math.max(0, Number(seconds) || 0);
  for (let t = Number(offset) || 0; t < total - 1e-6; t += beat) beats.push(Number(t.toFixed(4)));
  return beats;
}

function rng(seed = 0x51f15e) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mixStereo(left, right, startIndex, sample, pan = 0) {
  const i = Math.round(startIndex);
  if (i < 0 || i >= left.length) return;
  const p = Math.max(-1, Math.min(1, pan));
  left[i] += sample * (1 - Math.max(0, p) * 0.6);
  right[i] += sample * (1 + Math.min(0, p) * 0.6);
}

function addSubPulse(L, R, sr, totalSeconds, amp, rootHz = 65.41) {
  const interval = 0.25; // eighth note at 120 BPM
  const dur = 0.27; // overlaps the next interval so the bed never lulls
  const root = Number.isFinite(Number(rootHz)) && Number(rootHz) > 0 ? Number(rootHz) : 65.41;
  for (let k = 0, t = 0; t < totalSeconds; k += 1, t += interval) {
    const start = Math.round(t * sr);
    const len = Math.min(Math.round(dur * sr), L.length - start);
    const base = k % 2 === 0 ? root : root * 2;
    let phase = 0;
    for (let i = 0; i < len; i += 1) {
      const sec = i / sr;
      const rel = sec / dur;
      const attack = Math.min(1, sec / 0.008);
      const release = Math.min(1, (dur - sec) / 0.025);
      const env = attack * release * (0.72 + 0.28 * Math.exp(-rel * 3));
      phase += (2 * Math.PI * base) / sr;
      // Muted saw/sine: fundamental plus soft 2nd/3rd harmonics.
      const s = (Math.sin(phase) + 0.28 * Math.sin(2 * phase) + 0.12 * Math.sin(3 * phase)) * env;
      mixStereo(L, R, start + i, s * amp, 0);
    }
  }
}

function addClockGrid(L, R, sr, totalSeconds, amp, rand) {
  const beat = 0.5;
  const tickLen = Math.round(0.045 * sr);
  for (let k = 0, t = 0; t < totalSeconds; k += 1, t += beat) {
    const start = Math.round(t * sr);
    let prev = 0;
    for (let i = 0; i < tickLen && start + i < L.length; i += 1) {
      const env = Math.exp(-(i / tickLen) * 16);
      const n = rand() * 2 - 1;
      const high = n - prev * 0.9;
      prev = n;
      mixStereo(L, R, start + i, high * env * amp * 0.55, k % 2 ? 0.22 : -0.22);
    }
    // Soft sub kick on beats 1 & 3 (every 1.0 s in 4/4 at 120 BPM).
    if (k % 4 === 0 || k % 4 === 2) {
      const kickLen = Math.round(0.18 * sr);
      let phase = 0;
      for (let i = 0; i < kickLen && start + i < L.length; i += 1) {
        const rel = i / kickLen;
        const freq = 48 + 48 * Math.exp(-rel * 18);
        phase += (2 * Math.PI * freq) / sr;
        const env = Math.exp(-rel * 8) * (1 - rel);
        mixStereo(L, R, start + i, Math.sin(phase) * env * amp * 1.1, 0);
      }
    }
  }
}

function addTensionPad(L, R, sr, totalSeconds, amp) {
  const harmonics = [160, 240, 320, 480, 640, 960];
  const n = Math.min(L.length, Math.ceil(totalSeconds * sr));
  // Update cutoff/filter weights every 0.1 s to keep the sweep smooth and fast.
  const block = Math.round(0.1 * sr);
  for (let start = 0; start < n; start += block) {
    const t = start / sr;
    const progress = totalSeconds > 0 ? Math.min(1, t / totalSeconds) : 0;
    const cutoff = 160 + 940 * (0.12 + 0.88 * progress); // 160 Hz -> 1.1 kHz per act arc
    const weights = harmonics.map((f) => {
      const q = f / cutoff;
      return 1 / (1 + q * q * q);
    });
    const end = Math.min(n, start + block);
    for (let i = start; i < end; i += 1) {
      const ts = i / sr;
      // Slow breathing envelope + smooth fade-in/out; no hard edge.
      const env = Math.min(1, ts / 0.8) * Math.min(1, (totalSeconds - ts) / 0.8);
      let s = 0;
      for (let h = 0; h < harmonics.length; h += 1) {
        const trem = 0.88 + 0.12 * Math.sin(2 * Math.PI * (0.13 + h * 0.03) * ts + h * 0.7);
        s += Math.sin(2 * Math.PI * harmonics[h] * ts) * weights[h] * trem;
      }
      const v = (s / harmonics.length) * env * amp;
      L[i] += v;
      R[i] += v;
    }
  }
}

function addCutAccent(L, R, sr, t, amp, rand) {
  // 200 ms reverse-noise riser into the beat.
  const riserLen = Math.round(0.2 * sr);
  const riserStart = Math.round((t - 0.2) * sr);
  let prev = 0;
  for (let i = 0; i < riserLen; i += 1) {
    const k = i / riserLen;
    const n = rand() * 2 - 1;
    const hp = n - prev * 0.9;
    prev = n;
    const env = Math.pow(k, 2.2);
    mixStereo(L, R, riserStart + i, hp * env * amp * 0.55, (k - 0.5) * 0.4);
  }
  // 60 -> 30 Hz sub punch at the cut (-9 dBFS transient -> normalized by score scale).
  const punchLen = Math.round(0.35 * sr);
  const start = Math.round(t * sr);
  let phase = 0;
  for (let i = 0; i < punchLen && start + i < L.length; i += 1) {
    const rel = i / punchLen;
    const freq = 30 + 30 * Math.exp(-rel * 14);
    phase += (2 * Math.PI * freq) / sr;
    const env = Math.exp(-rel * 6) * (1 - rel);
    mixStereo(L, R, start + i, Math.sin(phase) * env * amp, 0);
  }
}

/** Accent locations: all Short cuts; Long hook + every 10-12 s act transition. */
export function accentTimesFor({ kind = "short", cutTimes = [], seconds = 0 } = {}) {
  const times = new Set([0]);
  const cuts = [...cutTimes].map(Number).filter((t) => Number.isFinite(t) && t > 0.05 && t < seconds - 0.05).sort((a, b) => a - b);
  if (kind === "short") {
    for (const t of cuts) times.add(Number(t.toFixed(3)));
    return [...times].sort((a, b) => a - b);
  }
  // Long: hook impact, act transitions, then every ~10-12 s.
  for (const t of [3, 111, 327, 519]) if (t < seconds - 0.05) times.add(t);
  let last = 0;
  for (const t of cuts) {
    if (t - last >= 9.99) {
      times.add(Number(t.toFixed(3)));
      last = t;
    }
  }
  return [...times].sort((a, b) => a - b);
}

export function synthesizeScore({ seconds, bpm = SCORE_BPM, cutTimes = [], kind = "short", seed = 0x51f15e, synthKey = null, rootHz = null } = {}) {
  const totalSeconds = Math.max(0.5, Number(seconds) || 0);
  const sr = SAMPLE_RATE;
  const n = Math.ceil(totalSeconds * sr) + 1;
  const L = new Float64Array(n);
  const R = new Float64Array(n);
  const rand = rng(seed);
  const long = kind === "long";
  // Relative layer amplitudes keep the target hierarchy: raw game (external)
  // at -16 LUFS, sub pulse -22, clock -24, pad -25, accents transient peaks.
  const keyRootHz = Number.isFinite(Number(rootHz)) && Number(rootHz) > 0 ? Number(rootHz) : 65.41;
  addSubPulse(L, R, sr, totalSeconds, long ? 0.34 : 0.38, keyRootHz);
  addClockGrid(L, R, sr, totalSeconds, long ? 0.18 : 0.22, rand);
  addTensionPad(L, R, sr, totalSeconds, long ? 0.12 : 0.15);
  const accents = accentTimesFor({ kind, cutTimes, seconds: totalSeconds });
  for (const t of accents) addCutAccent(L, R, sr, t, long ? 0.55 : 0.62, rand);

  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < n; i += 1) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const scale = peak > 0 ? 0.72 / peak : 1;
  for (let i = 0; i < n; i += 1) {
    L[i] *= scale;
    R[i] *= scale;
    sumSq += L[i] * L[i] + R[i] * R[i];
  }
  let peakScaled = 0;
  for (let i = 0; i < n; i += 1) peakScaled = Math.max(peakScaled, Math.abs(L[i]), Math.abs(R[i]));
  return {
    left: L,
    right: R,
    sampleRate: sr,
    seconds: totalSeconds,
    bpm: Number(bpm),
    synth_key: synthKey,
    synth_key_root_hz: keyRootHz,
    kind,
    layers: [...SCORE_LAYERS],
    sound_design_layers: [...SOUND_DESIGN_LAYERS],
    mix_targets: { ...MIX_TARGETS },
    mastering: { ...MASTERING_CHAIN, target: { ...QUALITY_GATES.audio } },
    cut_count: accents.length,
    accent_times: accents,
    peak: Number(peakScaled.toFixed(4)),
    rms: Number(Math.sqrt(sumSq / (2 * n)).toFixed(4)),
    seed,
  };
}

/** 16-bit PCM stereo WAV from synthesizeScore output. */
export function toWav(score) {
  const { left, right, sampleRate } = score;
  const frames = Math.min(left.length, right.length);
  const data = Buffer.alloc(44 + frames * 4);
  data.write("RIFF", 0, "ascii");
  data.writeUInt32LE(36 + frames * 4, 4);
  data.write("WAVE", 8, "ascii");
  data.write("fmt ", 12, "ascii");
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(2, 22);
  data.writeUInt32LE(sampleRate, 24);
  data.writeUInt32LE(sampleRate * 4, 28);
  data.writeUInt16LE(4, 32);
  data.writeUInt16LE(16, 34);
  data.write("data", 36, "ascii");
  data.writeUInt32LE(frames * 4, 40);
  for (let i = 0; i < frames; i += 1) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    data.writeInt16LE(Math.round(l * 32767), 44 + i * 4);
    data.writeInt16LE(Math.round(r * 32767), 46 + i * 4);
  }
  return data;
}

export function writeScoreWav(file, options) {
  const score = synthesizeScore(options);
  const wav = toWav(score);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, wav);
  const { left, right, ...stats } = score;
  return {
    file,
    bytes: wav.length,
    sha256: createHash("sha256").update(wav).digest("hex"),
    ...stats,
  };
}
