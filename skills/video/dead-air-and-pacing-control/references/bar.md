# Bar — Dead Air and Pacing Control

## Thresholds
1. Short: pattern interrupt <= 3.5 s, no static video span > 1.2 s, no audio lull > 1.2 s at -35 dBFS.
2. Long: pattern interrupt <= 12 s (chapter cap), no static span > 2.5 s, no audio lull > 2.5 s.
3. Measured on the delivered masters, not on prose.

## Failure codes
- `PATTERN_INTERRUPT_TOO_SLOW`
- `STATIC_SPAN_TOO_LONG`
- `AUDIO_LULL_TOO_LONG`
- `SILENT_AUDIO`
- `MEASUREMENT_FAILED`

## Pipeline wiring
stream/plan.mjs caps Long chapters at 12 s; stream/edit.mjs cuts on 120 BPM beats; gate measures delivered files with ffmpeg/ffprobe.

## Provenance
- haidrrrry/claude-remotion-skill — beat timing and transition pacing
- remotion-dev/skills — frame-accurate timing patterns
- op7418/Youtube-clipper-skill — silence and dead-air trimming

Learned patterns: explicit evidence blocks, fail-closed gates, fixed numeric thresholds, adversarial fixtures. Our implementation is original and lives in `scripts/gate.mjs` plus `skills/video/lib/`.
