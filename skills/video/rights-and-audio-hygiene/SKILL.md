---
name: rights-and-audio-hygiene
description: Rights and Audio Hygiene for the video pipeline. Use when rendering, auditing or changing cuts, captions, audio, metadata or thumbnails under VIDEO-STUDIO-LAW 2026-12-17.
---

# Rights and Audio Hygiene

## Purpose
Own the quality bar for **rights and audio hygiene** and stop the episode before upload when the bar is missed. Original code, rewritten for this pipeline; no downloaded skill is installed.

## State machine
1. **S0 Load** — read episode folder (cut-short.json, cut-long.json, seo.json, record.json, media, thumbs). Missing evidence is an error, not a warning.
2. **S1 Validate** — apply the bars in `references/bar.md`.
3. **S2 Measure** — decode/measure real files or metadata; never trust a prose claim.
4. **S3 Decide** — emit one JSON result: `{ok:true,evidence}` or `{ok:false,errors:[...]}`.
5. **S4 Persist** — print JSON to stdout; write `rights-and-audio-hygiene-gate.json` unless `--no-write`.
6. **S5 Block** — exit code 1 on any error; the pipeline refuses the episode and does not upload.

## Quality bars
- Every source clip has creator, page URL, licence/permission note and licence URL; Twitch clips record platform_credited_highlight, not CC.
- Credits file names every creator and page.
- Generated audio layers are original_synth_score/original_sfx only; TTS, narration, voice-over and third-party music are refused.
- Audio fingerprint must equal the decoded PCM hash of the delivered file.

## Gate command
```bash
node skills/video/rights-and-audio-hygiene/scripts/gate.mjs --episode stream/episodes/<slug> --no-write
```
Exit 0 = pass; exit 1 = fail closed. Error codes include: RIGHTS_NO_CLIPS, RIGHTS_LICENCE_MISSING, AUDIO_FORBIDDEN_FLAG, AUDIO_NON_ORIGINAL_LAYER, AUDIO_FINGERPRINT_MISMATCH, plus `GATE_CRASHED` if the gate itself throws.

## Evidence written by the pipeline
stream/edit.mjs writes credits.txt, record.json and audio blocks; loop/broadcast.mjs and loop/rules.mjs refuse an episode with a bad gate.

## Provenance (reverse-engineered, not copied)
- anthropics/skills — SKILL.md frontmatter and progressive-disclosure format
- EditAtlas/skills — licensing and audio-hygiene checklists
- Virlo-AI/openshortform — source-rights evidence fields

## References and evals
- `references/bar.md` — full thresholds, failure codes and provenance notes.
- `evals/adversarial.test.mjs` — poisoned/incomplete fixture must fail closed with machine-readable JSON, never pass open or crash silently.
