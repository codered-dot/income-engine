# Bar — Cross-Platform Cadence and Telemetry

## Thresholds
1. Same-channel upload spacing >= 4 h at publish time; schedule <= 6 runs/day and min gap >= 240 min (current: 5 runs/day, 240 min).
2. 48 h telemetry hold: Short/TikTok 3 s hold >= 70%, Long AVD >= 45%, YouTube CTR >= 5%.
3. 10 consecutive misses per format trigger an automatic rule update; historical gaps are flagged in --audit-history mode.

## Failure codes
- `CADENCE_SPACING_UNDER_4H`
- `SCHEDULE_TOO_MANY_RUNS`
- `SCHEDULE_MIN_GAP_UNDER_4H`
- `TELEMETRY_MISSING`
- `RETENTION_BELOW_HOLD`
- `RULE_UPDATE_REQUIRED`

## Pipeline wiring
loop/cadence-schedule.mjs generates 5 random runs/day with 240 min minimum gap; stream/edit.mjs and stream/verify.mjs run all 10 gates; loop/auto.mjs publishes only after the gates pass; --audit-history gives the PUBG audit report.

## Provenance
- Virlo-AI/openshortform — cadence and analytics loops
- coreyhaines31/marketingskills — measurement and review frameworks
- Graphify-Labs/graphify — state/telemetry graph ideas

Learned patterns: explicit evidence blocks, fail-closed gates, fixed numeric thresholds, adversarial fixtures. Our implementation is original and lives in `scripts/gate.mjs` plus `skills/video/lib/`.
