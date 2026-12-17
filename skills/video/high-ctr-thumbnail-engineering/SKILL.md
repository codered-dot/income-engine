---
name: high-ctr-thumbnail-engineering
description: High-CTR Thumbnail Engineering for the video pipeline. Use when rendering, auditing or changing cuts, captions, audio, metadata or thumbnails under VIDEO-STUDIO-LAW 2026-12-17.
---

# High-CTR Thumbnail Engineering

## Purpose
Own the quality bar for **high-ctr thumbnail engineering** and stop the episode before upload when the bar is missed. Original code, rewritten for this pipeline; no downloaded skill is installed.

## State machine
1. **S0 Load** — read episode folder (cut-short.json, cut-long.json, seo.json, record.json, media, thumbs). Missing evidence is an error, not a warning.
2. **S1 Validate** — apply the bars in `references/bar.md`.
3. **S2 Measure** — decode/measure real files or metadata; never trust a prose claim.
4. **S3 Decide** — emit one JSON result: `{ok:true,evidence}` or `{ok:false,errors:[...]}`.
5. **S4 Persist** — print JSON to stdout; write `high-ctr-thumbnail-engineering-gate.json` unless `--no-write`.
6. **S5 Block** — exit code 1 on any error; the pipeline refuses the episode and does not upload.

## Quality bars
- Long 1280x720 JPEG < 2 MB; Short 1080x1920 JPEG < 2 MB; all five platform copies exist.
- Text 1-3 ASCII words, font >= 90 pt, contrast >= 7:1.
- 1-3 focal elements (pipeline targets 2); sharp frame; readable when resized to 168x94.

## Gate command
```bash
node skills/video/high-ctr-thumbnail-engineering/scripts/gate.mjs --episode stream/episodes/<slug> --no-write
```
Exit 0 = pass; exit 1 = fail closed. Error codes include: LONG_THUMBNAIL_SIZE, SHORT_THUMBNAIL_SIZE, THUMBNAIL_OVER_2MB, THUMBNAIL_FONT_TOO_SMALL, THUMBNAIL_CONTRAST_LOW, THUMBNAIL_FOCAL_ELEMENTS, THUMBNAIL_TEXT_WORD_COUNT, THUMBNAIL_BLURRY, plus `GATE_CRASHED` if the gate itself throws.

## Evidence written by the pipeline
loop/thumbnails.mjs generates hooked covers with ffmpeg drawtext, variants and platform copies; stream/edit.mjs fails closed if generation throws; gate verifies dimensions, text evidence, focal count and 168x94 legibility.

## Provenance (reverse-engineered, not copied)
- Nutlope/hallmark — thumbnail composition and contrast criteria
- mrpaidsocial video-editor-agent — thumbnail variant workflows
- coreyhaines31/marketingskills — CTR copy and testing

## References and evals
- `references/bar.md` — full thresholds, failure codes and provenance notes.
- `evals/adversarial.test.mjs` — poisoned/incomplete fixture must fail closed with machine-readable JSON, never pass open or crash silently.
