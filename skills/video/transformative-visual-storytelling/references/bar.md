# Bar — Transformative Visual Storytelling

## Thresholds
1. Short >= 2 visual elements; Long >= 5 from burned captions, progress counter, zoom/pan, speed ramp, colour grade, contextual action labels.
2. Caption cards are 1-4 words; progress counter evidence required.
3. A muted viewer must still follow hook, escalation and payoff.

## Failure codes
- `CAPTIONS_MISSING`
- `ZOOM_PAN_MISSING`
- `VISUAL_ELEMENTS_BELOW_BAR`
- `PROGRESS_COUNTER_MISSING`
- `CAPTION_CARD_TOO_LONG`

## Pipeline wiring
stream/captions.mjs builds ASS hook/body/progress cues; stream/edit.mjs burns them and records text/edit blocks in cut JSON.

## Provenance
- anthropics/skills — scripts with explicit evidence and fail-closed checks
- Nutlope/hallmark — visual hierarchy and readability criteria
- coreyhaines31/marketingskills — hook and narrative structure

Learned patterns: explicit evidence blocks, fail-closed gates, fixed numeric thresholds, adversarial fixtures. Our implementation is original and lives in `scripts/gate.mjs` plus `skills/video/lib/`.
