---
name: transformative-visual-storytelling
description: Transformative Visual Storytelling for the video pipeline. Use when rendering, auditing or changing cuts, captions, audio, metadata or thumbnails under VIDEO-STUDIO-LAW 2026-12-17.
---

# Transformative Visual Storytelling

## Purpose
Own the quality bar for **transformative visual storytelling** and stop the episode before upload when the bar is missed. Original code, rewritten for this pipeline; no downloaded skill is installed.

## State machine
1. **S0 Load** — read episode folder (cut-short.json, cut-long.json, seo.json, record.json, media, thumbs). Missing evidence is an error, not a warning.
2. **S1 Validate** — apply the bars in `references/bar.md`.
3. **S2 Measure** — decode/measure real files or metadata; never trust a prose claim.
4. **S3 Decide** — emit one JSON result: `{ok:true,evidence}` or `{ok:false,errors:[...]}`.
5. **S4 Persist** — print JSON to stdout; write `transformative-visual-storytelling-gate.json` unless `--no-write`.
6. **S5 Block** — exit code 1 on any error; the pipeline refuses the episode and does not upload.

## Quality bars
- Short >= 2 visual elements; Long >= 5 from burned captions, progress counter, zoom/pan, speed ramp, colour grade, contextual action labels.
- Caption cards are 1-4 words; progress counter evidence required.
- A muted viewer must still follow hook, escalation and payoff.

## Gate command
```bash
node skills/video/transformative-visual-storytelling/scripts/gate.mjs --episode stream/episodes/<slug> --no-write
```
Exit 0 = pass; exit 1 = fail closed. Error codes include: CAPTIONS_MISSING, ZOOM_PAN_MISSING, VISUAL_ELEMENTS_BELOW_BAR, PROGRESS_COUNTER_MISSING, CAPTION_CARD_TOO_LONG, plus `GATE_CRASHED` if the gate itself throws.

## Evidence written by the pipeline
stream/captions.mjs builds ASS hook/body/progress cues; stream/edit.mjs burns them and records text/edit blocks in cut JSON.

## Provenance (reverse-engineered, not copied)
- anthropics/skills — scripts with explicit evidence and fail-closed checks
- Nutlope/hallmark — visual hierarchy and readability criteria
- coreyhaines31/marketingskills — hook and narrative structure

## References and evals
- `references/bar.md` — full thresholds, failure codes and provenance notes.
- `evals/adversarial.test.mjs` — poisoned/incomplete fixture must fail closed with machine-readable JSON, never pass open or crash silently.
