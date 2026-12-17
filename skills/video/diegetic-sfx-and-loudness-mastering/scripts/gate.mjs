#!/usr/bin/env node
/**
 * Skill 6 — diegetic-sfx-and-loudness-mastering.
 * Integrated loudness -14.0 LUFS +/- 1.0 LU, true peak <= -1.0 dBTP,
 * 0 clipped samples, not silent. Original synthesized score/SFX only; no TTS,
 * narration, voice-over or third-party music.
 */
import { existsSync } from "node:fs";
import { fail, loadEpisode, result, runGate } from "../../lib/gate.mjs";
import { measureAudio } from "../../lib/media.mjs";

const SKILL = "diegetic-sfx-and-loudness-mastering";
const TARGET = { lufs: -14, tolerance: 1.0, truePeakMax: -1.0 };

runGate(SKILL, (args) => {
  const ep = loadEpisode(args.episode);
  const errors = [];
  const evidence = {};
  for (const kind of ["short", "long"]) {
    const cut = kind === "short" ? ep.cutShort : ep.cutLong;
    if (!cut) {
      errors.push(fail("CUT_MISSING", `${kind}: cut JSON is missing`));
      continue;
    }
    const a = cut.audio || {};
    const generated = Array.isArray(a.generated) ? a.generated : [];
    if (!generated.length || generated.some((g) => !/^original_/.test(String(g)))) {
      errors.push(fail("ORIGINAL_SFX_LAYERS_MISSING", `${kind}: generated layers must be original_synth_score/original_sfx only`, { generated }));
    }
    const MODEL_LAYERS = ["raw_game_diegetic", "sub_pulse_bass", "perc_clock_grid", "synth_tension_pad", "cut_accent_sfx"];
    const layers = Array.isArray(a.sound_design?.layers) ? a.sound_design.layers : [];
    if (!a.sound_design || a.sound_design.original !== true || layers.length < 5 || MODEL_LAYERS.some((l) => !layers.includes(l))) {
      errors.push(fail("SOUND_DESIGN_LAYERS_MISSING", `${kind}: original sound design needs the 5 model layers ${MODEL_LAYERS.join(", ")}`, { layers }));
    }
    if (a.sound_design?.mastering && !/2\.5/.test(String(a.sound_design.mastering.glue || ""))) {
      errors.push(fail("MASTERING_CHAIN_MISMATCH", `${kind}: glue compressor must be 2.5:1 / 10 ms / 80 ms`));
    }
    if (a.sound_design?.mastering && !/linear=true/.test(String(a.sound_design.mastering.loudnorm || ""))) {
      errors.push(fail("MASTERING_CHAIN_MISMATCH", `${kind}: loudnorm must be two-pass linear=true I=-14.0 TP=-1.0 LRA=7.0`));
    }
    if (a.sound_design?.mastering && !/alimiter=limit=(0\.891|0\.78):attack=1:release=50(:level=false)?/.test(String(a.sound_design.mastering.limiter || ""))) {
      errors.push(fail("MASTERING_CHAIN_MISMATCH", `${kind}: limiter must be alimiter=limit=0.78:attack=1:release=50:level=false`));
    }
    for (const flag of ["tts", "narration", "voiceover", "voice", "music"]) {
      if (a[flag] === true) errors.push(fail("FORBIDDEN_AUDIO_FLAG", `${kind}: audio.${flag}=true`));
    }
    const file = ep.media[kind];
    if (!file || !existsSync(file)) {
      errors.push(fail("MEDIA_MISSING", `${kind}: delivered file is missing`));
      continue;
    }
    let m;
    try {
      m = measureAudio(file, { lullMinSeconds: 1.2 });
    } catch (err) {
      errors.push(fail("MEASUREMENT_FAILED", `${kind}: ${String(err?.message || err).slice(0, 200)}`));
      continue;
    }
    if (m.integratedLufs === null || Math.abs(m.integratedLufs - TARGET.lufs) > TARGET.tolerance) {
      errors.push(fail("LOUDNESS_OUT_OF_RANGE", `${kind}: integrated ${m.integratedLufs} LUFS, need -14.0 +/- 1.0 LU`, { integrated_lufs: m.integratedLufs }));
    }
    if (m.truePeakDbfs === null || m.truePeakDbfs > TARGET.truePeakMax) {
      errors.push(fail("TRUE_PEAK_TOO_HIGH", `${kind}: true peak ${m.truePeakDbfs} dBTP, need <= -1.0 dBTP`, { true_peak_dbtp: m.truePeakDbfs }));
    }
    if (m.clippedSamples > 0) errors.push(fail("CLIPPED_SAMPLES", `${kind}: ${m.clippedSamples} clipped sample(s) at 0 dBFS`, { clipped_samples: m.clippedSamples }));
    if (m.silent || m.rmsDbfs < -60) errors.push(fail("SILENT_AUDIO", `${kind}: RMS ${m.rmsDbfs} dBFS is below -60 dBFS`));
    evidence[kind] = {
      integrated_lufs: m.integratedLufs,
      true_peak_dbtp: m.truePeakDbfs,
      lra: m.lra,
      clipped_samples: m.clippedSamples,
      rms_dbfs: m.rmsDbfs,
      layers: a.sound_design?.layers || [],
    };
  }
  return result(SKILL, errors, { target: TARGET, ...evidence });
});
