---
name: action-spike-segmentation
description: Action Spike Segmentation for the video pipeline. Use when rendering, auditing or changing cuts, captions, audio, metadata or thumbnails under VIDEO-STUDIO-LAW 2026-12-17.
---

# Action Spike Segmentation

## Purpose
Own the quality bar for **action spike segmentation** and stop the episode before upload when the bar is missed. Original code, rewritten for this pipeline; no downloaded skill is installed.

## State machine
1. **S0 Load** — read episode folder (cut-short.json, cut-long.json, seo.json, record.json, media, thumbs). Missing evidence is an error, not a warning.
2. **S1 Validate** — apply the bars in `references/bar.md`.
3. **S2 Measure** — decode/measure real files or metadata; never trust a prose claim.
4. **S3 Decide** — emit one JSON result: `{ok:true,evidence}` or `{ok:false,errors:[...]}`.
5. **S4 Persist** — print JSON to stdout; write `action-spike-segmentation-gate.json` unless `--no-write`.
6. **S5 Block** — exit code 1 on any error; the pipeline refuses the episode and does not upload.

## Quality bars
- Every cut starts within 0.4 s of a measured loud/action anchor (action.anchor_used true).
- Every cut declares a visible state_change; menus, loading screens, idle walking are refused.
- The 3 s hook has one anchor per cut and no repeated clip.

## Gate command
```bash
node skills/video/action-spike-segmentation/scripts/gate.mjs --episode stream/episodes/<slug> --no-write
```
Exit 0 = pass; exit 1 = fail closed. Error codes include: SEGMENTS_MISSING, ACTION_ANCHOR_NOT_USED, ACTION_LEAD_TOO_LONG, STATE_CHANGE_MISSING, HOOK_DEAD_OPENING, plus `GATE_CRASHED` if the gate itself throws.

## Evidence written by the pipeline
stream/edit.mjs loudAnchors() measures PCM energy; stream/plan.mjs places every cut on an anchor; gate checks actionFor() evidence in cut JSON.

## Provenance (reverse-engineered, not copied)
- Melvynx/video-agent-skills — highlight-selection prompt patterns
- op7418/Youtube-clipper-skill — clip window selection and dead-opening rejection
- Virlo-AI/openshortform — viral moment scoring ideas

## References and evals
- `references/bar.md` — full thresholds, failure codes and provenance notes.
- `evals/adversarial.test.mjs` — poisoned/incomplete fixture must fail closed with machine-readable JSON, never pass open or crash silently.
