/**
 * Original sound design, synthesized in-repo (Skills Law: no downloaded sound
 * pack or music skill; no third-party samples, no TTS, no voice).
 *
 * The score is built from sine/triangle oscillators and seeded noise:
 *   - 120 BPM kick on every beat, snare on beats 2 and 4, hat on the offbeat
 *   - a slow bass progression (Am-F-C-G) under the cut, kept low in the mix
 *   - riser into the 3 s hook and the final two seconds
 *   - impact on the first frame and at each hook/hard cut, whoosh before cuts
 *
 * The clip's own audio stays in the mix as the main sound; this score is a bed
 * and its SFX accents mark the edit. Everything is generated deterministically
 * from a seed so a render is reproducible.
 */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export const SCORE_BPM = 120;
export const SAMPLE_RATE = 48000;
export const SCORE_LAYERS = ["kick", "snare", "hat", "bass", "riser", "impact", "whoosh"];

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

function addKick(L, R, sr, t, amp) {
  const start = Math.round(t * sr);
  const len = Math.round(sr * 0.22);
  let phase = 0;
  for (let i = 0; i < len; i += 1) {
    const k = i / len;
    const freq = 46 + 95 * Math.exp(-k * 18);
    phase += (2 * Math.PI * freq) / sr;
    const env = Math.exp(-k * 7.5) * (1 - k);
    mixStereo(L, R, start + i, Math.sin(phase) * env * amp, 0);
  }
}

function addSnare(L, R, sr, t, amp, rand) {
  const start = Math.round(t * sr);
  const len = Math.round(sr * 0.16);
  for (let i = 0; i < len; i += 1) {
    const k = i / len;
    const env = Math.exp(-k * 11) * (1 - k);
    const tone = Math.sin((2 * Math.PI * 185 * i) / sr) * 0.35;
    const noise = (rand() * 2 - 1) * 0.65;
    mixStereo(L, R, start + i, (tone + noise) * env * amp, 0.05);
  }
}

function addHat(L, R, sr, t, amp, rand) {
  const start = Math.round(t * sr);
  const len = Math.round(sr * 0.045);
  let prev = 0;
  for (let i = 0; i < len; i += 1) {
    const k = i / len;
    const n = rand() * 2 - 1;
    const high = n - prev * 0.85;
    prev = n;
    mixStereo(L, R, start + i, high * Math.exp(-k * 22) * amp, i % 2 ? 0.3 : -0.3);
  }
}

function addBass(L, R, sr, t, seconds, freq, amp) {
  const start = Math.round(t * sr);
  const len = Math.round(seconds * sr);
  for (let i = 0; i < len; i += 1) {
    const k = i / len;
    const env = Math.min(1, k * 18) * Math.min(1, (1 - k) * 8) * 0.8;
    const s = (Math.sin((2 * Math.PI * freq * i) / sr) * 0.75 + Math.sin((4 * Math.PI * freq * i) / sr) * 0.12) * env * amp;
    mixStereo(L, R, start + i, s, 0);
  }
}

function addPad(L, R, sr, t, seconds, freqs, amp) {
  const start = Math.round(t * sr);
  const len = Math.round(seconds * sr);
  for (let i = 0; i < len; i += 1) {
    const k = i / len;
    const env = Math.min(1, k * 5) * Math.min(1, (1 - k) * 4) * 0.5;
    let s = 0;
    for (let n = 0; n < freqs.length; n += 1) {
      const trem = 0.75 + 0.25 * Math.sin((2 * Math.PI * (0.21 + n * 0.07) * i) / sr + n);
      s += Math.sin((2 * Math.PI * freqs[n] * i) / sr) * trem;
    }
    mixStereo(L, R, start + i, (s / freqs.length) * env * amp, 0);
  }
}

function addRiser(L, R, sr, startSec, endSec, amp, rand) {
  const start = Math.round(startSec * sr);
  const len = Math.max(1, Math.round((endSec - startSec) * sr));
  let prev = 0;
  for (let i = 0; i < len; i += 1) {
    const k = i / len;
    const n = rand() * 2 - 1;
    const hp = n - prev * 0.92;
    prev = n;
    const tone = Math.sin(2 * Math.PI * (300 + 950 * k * k) * (i / sr)) * 0.15;
    const env = Math.pow(k, 2.2) * (1 - Math.max(0, k - 0.94) / 0.06);
    mixStereo(L, R, start + i, (hp * 0.55 + tone) * env * amp, Math.sin(k * 9) * 0.35);
  }
}

function addImpact(L, R, sr, t, amp, rand) {
  const start = Math.round(t * sr);
  const len = Math.round(sr * 0.65);
  let phase = 0;
  let prev = 0;
  for (let i = 0; i < len; i += 1) {
    const k = i / len;
    const freq = 34 + 52 * Math.exp(-k * 12);
    phase += (2 * Math.PI * freq) / sr;
    const n = rand() * 2 - 1;
    const hp = n - prev * 0.7;
    prev = n;
    const env = Math.exp(-k * 5.5) * (1 - k);
    mixStereo(L, R, start + i, (Math.sin(phase) * 0.75 + hp * 0.28) * env * amp, 0);
  }
}

function addWhoosh(L, R, sr, t, amp, rand) {
  const start = Math.round(t * sr);
  const len = Math.round(sr * 0.28);
  let prev = 0;
  for (let i = 0; i < len; i += 1) {
    const k = i / len;
    const n = rand() * 2 - 1;
    const filtered = n - prev * 0.55;
    prev = n;
    const env = Math.sin(Math.PI * k) ** 1.6;
    mixStereo(L, R, start + i, filtered * env * amp, k * 0.8 - 0.4);
  }
}

/**
 * Synthesize a stereo score. `cutTimes` are episode seconds where a cut lands;
 * `hookSeconds` is 3 by law and shapes the intro riser/impact.
 */
export function synthesizeScore({ seconds, bpm = SCORE_BPM, hookSeconds = 3, cutTimes = [], kind = "short", seed = 0x51f15e } = {}) {
  const totalSeconds = Math.max(0.5, Number(seconds) || 0);
  const sr = SAMPLE_RATE;
  const n = Math.ceil(totalSeconds * sr) + 1;
  const L = new Float64Array(n);
  const R = new Float64Array(n);
  const rand = rng(seed);
  const beat = 60 / Number(bpm);
  const beats = beatGrid(totalSeconds, bpm);
  const long = kind === "long";
  const kickAmp = long ? 0.22 : 0.42;
  const snareAmp = long ? 0.15 : 0.3;
  const hatAmp = long ? 0.06 : 0.12;
  const bassAmp = long ? 0.12 : 0.2;
  const padAmp = long ? 0.055 : 0.07;

  const roots = [55, 43.65, 65.41, 49.0]; // A1, F1, C2, G1
  const chords = [
    [110, 164.81, 220, 261.63],
    [87.31, 130.81, 174.61, 220],
    [130.81, 196, 261.63, 329.63],
    [98, 146.83, 196, 246.94],
  ];
  const barLen = beat * 4;
  for (let bar = 0, t = 0; t < totalSeconds; bar += 1, t += barLen) {
    const idx = bar % 4;
    const dur = Math.min(barLen, totalSeconds - t);
    addBass(L, R, sr, t, dur, roots[idx], bassAmp);
    addPad(L, R, sr, t, dur, chords[idx], padAmp);
  }
  beats.forEach((t, i) => {
    const inBar = i % 4;
    addKick(L, R, sr, t, inBar === 0 ? kickAmp * 1.15 : kickAmp);
    if (inBar === 1 || inBar === 3) addSnare(L, R, sr, t, snareAmp, rand);
    if (t + beat / 2 < totalSeconds) addHat(L, R, sr, t + beat / 2, hatAmp, rand);
  });
  // Riser into the hook and into the end; impact at 0 and at each hook/hard cut.
  addRiser(L, R, sr, 0, Math.min(hookSeconds, totalSeconds * 0.35), long ? 0.22 : 0.32, rand);
  if (totalSeconds > hookSeconds + 2) {
    addRiser(L, R, sr, Math.max(hookSeconds, totalSeconds - 2.0), totalSeconds, long ? 0.12 : 0.2, rand);
  }
  addImpact(L, R, sr, 0, long ? 0.45 : 0.62, rand);
  for (const raw of cutTimes || []) {
    const t = Number(raw);
    if (!Number.isFinite(t) || t <= 0.05 || t >= totalSeconds - 0.05) continue;
    const hard = Math.abs((t / beat) - Math.round(t / beat)) < 0.01 && Math.round(t / beat) % 4 === 0;
    addWhoosh(L, R, sr, Math.max(0, t - 0.18), hard ? 0.26 : 0.16, rand);
    if (hard) addImpact(L, R, sr, t, long ? 0.22 : 0.34, rand);
  }

  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < n; i += 1) {
    peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  }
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
    kind,
    layers: [...SCORE_LAYERS],
    cut_count: (cutTimes || []).length,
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
