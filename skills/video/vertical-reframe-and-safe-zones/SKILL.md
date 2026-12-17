---
name: vertical-reframe-and-safe-zones
description: Vertical Reframe and Safe Zones for the video pipeline. Use when rendering, auditing or changing cuts, captions, audio, metadata or thumbnails under VIDEO-STUDIO-LAW 2026-12-17.
---

# Vertical Reframe and Safe Zones

## Purpose
Own the quality bar for **vertical reframe and safe zones** and stop the episode before upload when the bar is missed. Original code, rewritten for this pipeline; no downloaded skill is installed.

## State machine
1. **S0 Load** — read episode folder (cut-short.json, cut-long.json, seo.json, record.json, media, thumbs). Missing evidence is an error, not a warning.
2. **S1 Validate** — apply the bars in `references/bar.md`.
3. **S2 Measure** — decode/measure real files or metadata; never trust a prose claim.
4. **S3 Decide** — emit one JSON result: `{ok:true,evidence}` or `{ok:false,errors:[...]}`.
5. **S4 Persist** — print JSON to stdout; write `vertical-reframe-and-safe-zones-gate.json` unless `--no-write`.
6. **S5 Block** — exit code 1 on any error; the pipeline refuses the episode and does not upload.

## Quality bars
- Short 1080x1920 full-bleed; Long 1920x1080; active pixels >= 95% (no black bars).
- All text boxes stay inside the universal safe box: top 14% and bottom 20% clear.
- Short text avoids TikTok right-side button column x 780-960, y 840-1260.

## Gate command
```bash
node skills/video/vertical-reframe-and-safe-zones/scripts/gate.mjs --episode stream/episodes/<slug> --no-write
```
Exit 0 = pass; exit 1 = fail closed. Error codes include: WRONG_FRAME_SIZE, ACTIVE_PIXELS_BELOW_95PCT, SAFE_ZONE_MISMATCH, TEXT_BOXES_MISSING, TIKTOK_COLUMN_NOT_AVOIDED, plus `GATE_CRASHED` if the gate itself throws.

## Evidence written by the pipeline
stream/edit.mjs motionGraph() pans/crops the 16:9 source to 9:16; stream/captions.mjs captionLayout() emits safe-zone boxes into ASS and cut JSON.

## Provenance (reverse-engineered, not copied)
- op7418/Youtube-clipper-skill — 9:16 reframing methods
- Virlo-AI/openshortform — Shorts/TikTok safe-zone practice
- mrpaidsocial video-editor-agent — vertical layout rules

## References and evals
- `references/bar.md` — full thresholds, failure codes and provenance notes.
- `evals/adversarial.test.mjs` — poisoned/incomplete fixture must fail closed with machine-readable JSON, never pass open or crash silently.
