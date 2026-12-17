# Bar — Vertical Reframe and Safe Zones

## Thresholds
1. Short 1080x1920 full-bleed; Long 1920x1080; active pixels >= 95% (no black bars).
2. All text boxes stay inside the universal safe box: top 14% and bottom 20% clear.
3. Short text avoids TikTok right-side button column x 780-960, y 840-1260.

## Failure codes
- `WRONG_FRAME_SIZE`
- `ACTIVE_PIXELS_BELOW_95PCT`
- `SAFE_ZONE_MISMATCH`
- `TEXT_BOXES_MISSING`
- `TIKTOK_COLUMN_NOT_AVOIDED`

## Pipeline wiring
stream/edit.mjs motionGraph() pans/crops the 16:9 source to 9:16; stream/captions.mjs captionLayout() emits safe-zone boxes into ASS and cut JSON.

## Provenance
- op7418/Youtube-clipper-skill — 9:16 reframing methods
- Virlo-AI/openshortform — Shorts/TikTok safe-zone practice
- mrpaidsocial video-editor-agent — vertical layout rules

Learned patterns: explicit evidence blocks, fail-closed gates, fixed numeric thresholds, adversarial fixtures. Our implementation is original and lives in `scripts/gate.mjs` plus `skills/video/lib/`.
