# Bar — High-CTR Thumbnail Engineering

## Thresholds
1. Long 1280x720 JPEG < 2 MB; Short 1080x1920 JPEG < 2 MB; all five platform copies exist.
2. Text 1-3 ASCII words, font >= 90 pt, contrast >= 7:1.
3. 1-3 focal elements (pipeline targets 2); sharp frame; readable when resized to 168x94.

## Failure codes
- `LONG_THUMBNAIL_SIZE`
- `SHORT_THUMBNAIL_SIZE`
- `THUMBNAIL_OVER_2MB`
- `THUMBNAIL_FONT_TOO_SMALL`
- `THUMBNAIL_CONTRAST_LOW`
- `THUMBNAIL_FOCAL_ELEMENTS`
- `THUMBNAIL_TEXT_WORD_COUNT`
- `THUMBNAIL_BLURRY`

## Pipeline wiring
loop/thumbnails.mjs generates hooked covers with ffmpeg drawtext, variants and platform copies; stream/edit.mjs fails closed if generation throws; gate verifies dimensions, text evidence, focal count and 168x94 legibility.

## Provenance
- Nutlope/hallmark — thumbnail composition and contrast criteria
- mrpaidsocial video-editor-agent — thumbnail variant workflows
- coreyhaines31/marketingskills — CTR copy and testing

Learned patterns: explicit evidence blocks, fail-closed gates, fixed numeric thresholds, adversarial fixtures. Our implementation is original and lives in `scripts/gate.mjs` plus `skills/video/lib/`.
