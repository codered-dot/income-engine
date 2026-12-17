# Bar — Platform-Native Title and Hook Copy

## Thresholds
1. YouTube Long title 42-58 chars; YouTube Short title < 48 chars and ends #Shorts.
2. TikTok caption hook 60-120 chars + 3-5 hashtags; Rumble/Odysee/Dailymotion titles 55-75 chars, descriptions 150-300 words.
3. YouTube descriptions are timestamp-free; Rumble/Odysee/Dailymotion Long carry "Timeline:" heading with >= 3 timestamp lines.
4. Hashtags: YouTube Short 3-5, YouTube Long 5-8, Dailymotion 5-8, TikTok 3-5, Rumble/Odysee 0 (tags only).
5. No clickbait punctuation (!!??), no banned slop, no speech claims, no view counts.

## Failure codes
- `YOUTUBE_SHORT_TITLE_LENGTH`
- `YOUTUBE_LONG_TITLE_LENGTH`
- `TITLE_LENGTH_OUT_OF_RANGE`
- `TIKTOK_HOOK_LENGTH`
- `DESCRIPTION_WORD_COUNT`
- `CHAPTER_TIMESTAMPS_MISSING`
- `BANNED_CLICKBAIT_PUNCTUATION`
- `BANNED_SLOP_TOKEN`

## Pipeline wiring
loop/platform-meta.mjs builds and validates all five platforms; stream/edit.mjs stores seo.json; loop/broadcast.mjs rebuilds metadata before upload; gate calls validateAllPlatformMeta().

## Provenance
- coreyhaines31/marketingskills — hook copy frameworks
- Nutlope/hallmark — copy clarity and hierarchy
- Virlo-AI/openshortform — platform metadata fields
- subclip / Orkas skill notes — platform-specific description shapes

Learned patterns: explicit evidence blocks, fail-closed gates, fixed numeric thresholds, adversarial fixtures. Our implementation is original and lives in `scripts/gate.mjs` plus `skills/video/lib/`.
