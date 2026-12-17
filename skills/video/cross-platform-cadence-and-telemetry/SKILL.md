---
name: cross-platform-cadence-and-telemetry
description: Cross-Platform Cadence and Telemetry for the video pipeline. Use when rendering, auditing or changing cuts, captions, audio, metadata or thumbnails under VIDEO-STUDIO-LAW 2026-12-17.
---

# Cross-Platform Cadence and Telemetry

## Purpose
Own the quality bar for **cross-platform cadence and telemetry** and stop the episode before upload when the bar is missed. Original code, rewritten for this pipeline; no downloaded skill is installed.

## State machine
1. **S0 Load** — read episode folder (cut-short.json, cut-long.json, seo.json, record.json, media, thumbs). Missing evidence is an error, not a warning.
2. **S1 Validate** — apply the bars in `references/bar.md`.
3. **S2 Measure** — decode/measure real files or metadata; never trust a prose claim.
4. **S3 Decide** — emit one JSON result: `{ok:true,evidence}` or `{ok:false,errors:[...]}`.
5. **S4 Persist** — print JSON to stdout; write `cross-platform-cadence-and-telemetry-gate.json` unless `--no-write`.
6. **S5 Block** — exit code 1 on any error; the pipeline refuses the episode and does not upload.

## Quality bars
- Same-channel upload spacing >= 4 h at publish time; schedule <= 6 runs/day and min gap >= 240 min (current: 5 runs/day, 240 min).
- 48 h telemetry hold: Short/TikTok 3 s hold >= 70%, Long AVD >= 45%, YouTube CTR >= 5%.
- 10 consecutive misses per format trigger an automatic rule update; historical gaps are flagged in --audit-history mode.

## Gate command
```bash
node skills/video/cross-platform-cadence-and-telemetry/scripts/gate.mjs --episode stream/episodes/<slug> --no-write
```
Exit 0 = pass; exit 1 = fail closed. Error codes include: CADENCE_SPACING_UNDER_4H, SCHEDULE_TOO_MANY_RUNS, SCHEDULE_MIN_GAP_UNDER_4H, TELEMETRY_MISSING, RETENTION_BELOW_HOLD, RULE_UPDATE_REQUIRED, plus `GATE_CRASHED` if the gate itself throws.

## Evidence written by the pipeline
loop/cadence-schedule.mjs generates 5 random runs/day with 240 min minimum gap; stream/edit.mjs and stream/verify.mjs run all 10 gates; loop/auto.mjs publishes only after the gates pass; --audit-history gives the PUBG audit report.

## Provenance (reverse-engineered, not copied)
- Virlo-AI/openshortform — cadence and analytics loops
- coreyhaines31/marketingskills — measurement and review frameworks
- Graphify-Labs/graphify — state/telemetry graph ideas

## References and evals
- `references/bar.md` — full thresholds, failure codes and provenance notes.
- `evals/adversarial.test.mjs` — poisoned/incomplete fixture must fail closed with machine-readable JSON, never pass open or crash silently.
