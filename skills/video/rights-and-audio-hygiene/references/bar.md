# Bar — Rights and Audio Hygiene

## Thresholds
1. Every source clip has creator, page URL, licence/permission note and licence URL; Twitch clips record platform_credited_highlight, not CC.
2. Credits file names every creator and page.
3. Generated audio layers are original_synth_score/original_sfx only; TTS, narration, voice-over and third-party music are refused.
4. Audio fingerprint must equal the decoded PCM hash of the delivered file.

## Failure codes
- `RIGHTS_NO_CLIPS`
- `RIGHTS_LICENCE_MISSING`
- `AUDIO_FORBIDDEN_FLAG`
- `AUDIO_NON_ORIGINAL_LAYER`
- `AUDIO_FINGERPRINT_MISMATCH`

## Pipeline wiring
stream/edit.mjs writes credits.txt, record.json and audio blocks; loop/broadcast.mjs and loop/rules.mjs refuse an episode with a bad gate.

## Provenance
- anthropics/skills — SKILL.md frontmatter and progressive-disclosure format
- EditAtlas/skills — licensing and audio-hygiene checklists
- Virlo-AI/openshortform — source-rights evidence fields

Learned patterns: explicit evidence blocks, fail-closed gates, fixed numeric thresholds, adversarial fixtures. Our implementation is original and lives in `scripts/gate.mjs` plus `skills/video/lib/`.
