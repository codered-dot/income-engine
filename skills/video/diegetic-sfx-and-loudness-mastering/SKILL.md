---
name: diegetic-sfx-and-loudness-mastering
description: Diegetic SFX and Loudness Mastering for the video pipeline. Use when rendering, auditing or changing cuts, captions, audio, metadata or thumbnails under VIDEO-STUDIO-LAW 2026-12-17.
---

# Diegetic SFX and Loudness Mastering

## Purpose
Own the quality bar for **diegetic sfx and loudness mastering** and stop the episode before upload when the bar is missed. Original code, rewritten for this pipeline; no downloaded skill is installed.

## State machine
1. **S0 Load** — read episode folder (cut-short.json, cut-long.json, seo.json, record.json, media, thumbs). Missing evidence is an error, not a warning.
2. **S1 Validate** — apply the bars in `references/bar.md`.
3. **S2 Measure** — decode/measure real files or metadata; never trust a prose claim.
4. **S3 Decide** — emit one JSON result: `{ok:true,evidence}` or `{ok:false,errors:[...]}`.
5. **S4 Persist** — print JSON to stdout; write `diegetic-sfx-and-loudness-mastering-gate.json` unless `--no-write`.
6. **S5 Block** — exit code 1 on any error; the pipeline refuses the episode and does not upload.

## Quality bars
- Integrated loudness -14.0 LUFS +/- 1.0 LU.
- True peak <= -1.0 dBTP; zero clipped samples; audio not silent.
- Original synthesized score/SFX with >= 4 layers; no TTS, narration, voice-over or third-party music.

## Gate command
```bash
node skills/video/diegetic-sfx-and-loudness-mastering/scripts/gate.mjs --episode stream/episodes/<slug> --no-write
```
Exit 0 = pass; exit 1 = fail closed. Error codes include: LOUDNESS_OUT_OF_RANGE, TRUE_PEAK_TOO_HIGH, CLIPPED_SAMPLES, SOUND_DESIGN_LAYERS_MISSING, ORIGINAL_SFX_LAYERS_MISSING, plus `GATE_CRASHED` if the gate itself throws.

## Evidence written by the pipeline
stream/sound-design.mjs synthesizes the original score/SFX; stream/edit.mjs final loudnorm + limiter; gate measures the delivered audio stream.

## Provenance (reverse-engineered, not copied)
- EditAtlas/skills — sound-design and mixing checklists
- video-db/skills — audio analysis and loudness practice
- Melvynx/video-agent-skills — beat-synced SFX cues

## References and evals
- `references/bar.md` — full thresholds, failure codes and provenance notes.
- `evals/adversarial.test.mjs` — poisoned/incomplete fixture must fail closed with machine-readable JSON, never pass open or crash silently.
