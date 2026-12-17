---
name: platform-native-title-and-hook-copy
description: Platform-Native Title and Hook Copy for the video pipeline. Use when rendering, auditing or changing cuts, captions, audio, metadata or thumbnails under VIDEO-STUDIO-LAW 2026-12-17.
---

# Platform-Native Title and Hook Copy

## Purpose
Own the quality bar for **platform-native title and hook copy** and stop the episode before upload when the bar is missed. Original code, rewritten for this pipeline; no downloaded skill is installed.

## State machine
1. **S0 Load** — read episode folder (cut-short.json, cut-long.json, seo.json, record.json, media, thumbs). Missing evidence is an error, not a warning.
2. **S1 Validate** — apply the bars in `references/bar.md`.
3. **S2 Measure** — decode/measure real files or metadata; never trust a prose claim.
4. **S3 Decide** — emit one JSON result: `{ok:true,evidence}` or `{ok:false,errors:[...]}`.
5. **S4 Persist** — print JSON to stdout; write `platform-native-title-and-hook-copy-gate.json` unless `--no-write`.
6. **S5 Block** — exit code 1 on any error; the pipeline refuses the episode and does not upload.

## Quality bars
- YouTube Long title 42-58 chars; YouTube Short title < 48 chars and ends #Shorts.
- TikTok caption hook 60-120 chars + 3-5 hashtags; Rumble/Odysee/Dailymotion titles 55-75 chars, descriptions 150-300 words.
- YouTube descriptions are timestamp-free; Rumble/Odysee/Dailymotion Long carry "Timeline:" heading with >= 3 timestamp lines.
- Hashtags: YouTube Short 3-5, YouTube Long 5-8, Dailymotion 5-8, TikTok 3-5, Rumble/Odysee 0 (tags only).
- No clickbait punctuation (!!??), no banned slop, no speech claims, no view counts.

## Gate command
```bash
node skills/video/platform-native-title-and-hook-copy/scripts/gate.mjs --episode stream/episodes/<slug> --no-write
```
Exit 0 = pass; exit 1 = fail closed. Error codes include: YOUTUBE_SHORT_TITLE_LENGTH, YOUTUBE_LONG_TITLE_LENGTH, TITLE_LENGTH_OUT_OF_RANGE, TIKTOK_HOOK_LENGTH, DESCRIPTION_WORD_COUNT, CHAPTER_TIMESTAMPS_MISSING, BANNED_CLICKBAIT_PUNCTUATION, BANNED_SLOP_TOKEN, plus `GATE_CRASHED` if the gate itself throws.

## Evidence written by the pipeline
loop/platform-meta.mjs builds and validates all five platforms; stream/edit.mjs stores seo.json; loop/broadcast.mjs rebuilds metadata before upload; gate calls validateAllPlatformMeta().

## Provenance (reverse-engineered, not copied)
- coreyhaines31/marketingskills — hook copy frameworks
- Nutlope/hallmark — copy clarity and hierarchy
- Virlo-AI/openshortform — platform metadata fields
- subclip / Orkas skill notes — platform-specific description shapes

## References and evals
- `references/bar.md` — full thresholds, failure codes and provenance notes.
- `evals/adversarial.test.mjs` — poisoned/incomplete fixture must fail closed with machine-readable JSON, never pass open or crash silently.
