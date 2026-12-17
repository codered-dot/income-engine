---
name: anti-duplication-fingerprinting
description: Anti-Duplication Fingerprinting for the video pipeline. Use when rendering, auditing or changing cuts, captions, audio, metadata or thumbnails under VIDEO-STUDIO-LAW 2026-12-17.
---

# Anti-Duplication Fingerprinting

## Purpose
Own the quality bar for **anti-duplication fingerprinting** and stop the episode before upload when the bar is missed. Original code, rewritten for this pipeline; no downloaded skill is installed.

## State machine
1. **S0 Load** — read episode folder (cut-short.json, cut-long.json, seo.json, record.json, media, thumbs). Missing evidence is an error, not a warning.
2. **S1 Validate** — apply the bars in `references/bar.md`.
3. **S2 Measure** — decode/measure real files or metadata; never trust a prose claim.
4. **S3 Decide** — emit one JSON result: `{ok:true,evidence}` or `{ok:false,errors:[...]}`.
5. **S4 Persist** — print JSON to stdout; write `anti-duplication-fingerprinting-gate.json` unless `--no-write`.
6. **S5 Block** — exit code 1 on any error; the pipeline refuses the episode and does not upload.

## Quality bars
- Perceptual video hash (192-bit dHash) must be Hamming distance > 12 from the last 100 published clips.
- At least 40% unique source frames vs every prior upload on the same channel.
- Internal reuse: >= 40% distinct source clips inside each video.

## Gate command
```bash
node skills/video/anti-duplication-fingerprinting/scripts/gate.mjs --episode stream/episodes/<slug> --no-write
```
Exit 0 = pass; exit 1 = fail closed. Error codes include: PHASH_TOO_CLOSE, SOURCE_FRAME_OVERLAP, UNIQUE_SOURCE_FRAMES_BELOW_40PCT, PHASH_FAILED, MEDIA_MISSING, plus `GATE_CRASHED` if the gate itself throws.

## Evidence written by the pipeline
skills/video/lib/media.mjs videoPHash(); stream/edit.mjs computes cut fingerprints; loop/fingerprints.json holds the published baseline; gate compares current cuts against it.

## Provenance (reverse-engineered, not copied)
- op7418/Youtube-clipper-skill — duplicate-window rejection
- Virlo-AI/openshortform — repost detection ideas
- video-db/skills — media fingerprint and hashing patterns

## References and evals
- `references/bar.md` — full thresholds, failure codes and provenance notes.
- `evals/adversarial.test.mjs` — poisoned/incomplete fixture must fail closed with machine-readable JSON, never pass open or crash silently.
