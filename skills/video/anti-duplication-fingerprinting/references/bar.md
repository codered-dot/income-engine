# Bar — Anti-Duplication Fingerprinting

## Thresholds
1. Perceptual video hash (192-bit dHash) must be Hamming distance > 12 from the last 100 published clips.
2. At least 40% unique source frames vs every prior upload on the same channel.
3. Internal reuse: >= 40% distinct source clips inside each video.

## Failure codes
- `PHASH_TOO_CLOSE`
- `SOURCE_FRAME_OVERLAP`
- `UNIQUE_SOURCE_FRAMES_BELOW_40PCT`
- `PHASH_FAILED`
- `MEDIA_MISSING`

## Pipeline wiring
skills/video/lib/media.mjs videoPHash(); stream/edit.mjs computes cut fingerprints; loop/fingerprints.json holds the published baseline; gate compares current cuts against it.

## Provenance
- op7418/Youtube-clipper-skill — duplicate-window rejection
- Virlo-AI/openshortform — repost detection ideas
- video-db/skills — media fingerprint and hashing patterns

Learned patterns: explicit evidence blocks, fail-closed gates, fixed numeric thresholds, adversarial fixtures. Our implementation is original and lives in `scripts/gate.mjs` plus `skills/video/lib/`.
