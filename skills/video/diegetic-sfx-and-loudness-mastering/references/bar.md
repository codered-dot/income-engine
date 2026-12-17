# Bar — Diegetic SFX and Loudness Mastering

## Thresholds
1. Integrated loudness -14.0 LUFS +/- 1.0 LU.
2. True peak <= -1.0 dBTP; zero clipped samples; audio not silent.
3. Original synthesized score/SFX with >= 4 layers; no TTS, narration, voice-over or third-party music.

## Failure codes
- `LOUDNESS_OUT_OF_RANGE`
- `TRUE_PEAK_TOO_HIGH`
- `CLIPPED_SAMPLES`
- `SOUND_DESIGN_LAYERS_MISSING`
- `ORIGINAL_SFX_LAYERS_MISSING`

## Pipeline wiring
stream/sound-design.mjs synthesizes the original score/SFX; stream/edit.mjs final loudnorm + limiter; gate measures the delivered audio stream.

## Provenance
- EditAtlas/skills — sound-design and mixing checklists
- video-db/skills — audio analysis and loudness practice
- Melvynx/video-agent-skills — beat-synced SFX cues

Learned patterns: explicit evidence blocks, fail-closed gates, fixed numeric thresholds, adversarial fixtures. Our implementation is original and lives in `scripts/gate.mjs` plus `skills/video/lib/`.
