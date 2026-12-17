---
name: dead-air-and-pacing-control
description: Dead Air and Pacing Control for the video pipeline. Use when rendering, auditing or changing cuts, captions, audio, metadata or thumbnails under VIDEO-STUDIO-LAW 2026-12-17.
---

# Dead Air and Pacing Control

## Purpose
Own the quality bar for **dead air and pacing control** and stop the episode before upload when the bar is missed. Original code, rewritten for this pipeline; no downloaded skill is installed.

## State machine
1. **S0 Load** — read episode folder (cut-short.json, cut-long.json, seo.json, record.json, media, thumbs). Missing evidence is an error, not a warning.
2. **S1 Validate** — apply the bars in `references/bar.md`.
3. **S2 Measure** — decode/measure real files or metadata; never trust a prose claim.
4. **S3 Decide** — emit one JSON result: `{ok:true,evidence}` or `{ok:false,errors:[...]}`.
5. **S4 Persist** — print JSON to stdout; write `dead-air-and-pacing-control-gate.json` unless `--no-write`.
6. **S5 Block** — exit code 1 on any error; the pipeline refuses the episode and does not upload.

## Quality bars
- Short: pattern interrupt <= 3.5 s, no static video span > 1.2 s, no audio lull > 1.2 s at -35 dBFS.
- Long: pattern interrupt <= 12 s (chapter cap), no static span > 2.5 s, no audio lull > 2.5 s.
- Measured on the delivered masters, not on prose.

## Gate command
```bash
node skills/video/dead-air-and-pacing-control/scripts/gate.mjs --episode stream/episodes/<slug> --no-write
```
Exit 0 = pass; exit 1 = fail closed. Error codes include: PATTERN_INTERRUPT_TOO_SLOW, STATIC_SPAN_TOO_LONG, AUDIO_LULL_TOO_LONG, SILENT_AUDIO, MEASUREMENT_FAILED, plus `GATE_CRASHED` if the gate itself throws.

## Evidence written by the pipeline
stream/plan.mjs caps Long chapters at 12 s; stream/edit.mjs cuts on 120 BPM beats; gate measures delivered files with ffmpeg/ffprobe.

## Provenance (reverse-engineered, not copied)
- haidrrrry/claude-remotion-skill — beat timing and transition pacing
- remotion-dev/skills — frame-accurate timing patterns
- op7418/Youtube-clipper-skill — silence and dead-air trimming

## References and evals
- `references/bar.md` — full thresholds, failure codes and provenance notes.
- `evals/adversarial.test.mjs` — poisoned/incomplete fixture must fail closed with machine-readable JSON, never pass open or crash silently.
