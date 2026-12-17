# VIDEO sub-agent skills (2026-12-17)

Ten original quality skills, each with a state-machine `SKILL.md`, a
machine-readable gate under `scripts/gate.mjs`, thresholds/provenance in
`references/bar.md`, and an adversarial eval under `evals/`.

| # | Skill | Gate script | Enforced bar (short) |
|---|---|---|---|
| 1 | `rights-and-audio-hygiene` | `scripts/gate.mjs` | creator/page/licence evidence, Twitch basis recorded, no TTS/narration/third-party music, audio fingerprint matches |
| 2 | `action-spike-segmentation` | `scripts/gate.mjs` | every cut within 0.4 s of a measured anchor and has a state change |
| 3 | `dead-air-and-pacing-control` | `scripts/gate.mjs` | no static span/lull > 1.2 s (Short) / 2.5 s (Long), cut cap 3.5 s / 12 s |
| 4 | `transformative-visual-storytelling` | `scripts/gate.mjs` | >=2 (Short) / >=5 (Long) visual elements, 1-4 word caption cards, progress counter |
| 5 | `vertical-reframe-and-safe-zones` | `scripts/gate.mjs` | 1080x1920 / 1920x1080, >=95% active pixels, safe boxes, TikTok column clear |
| 6 | `diegetic-sfx-and-loudness-mastering` | `scripts/gate.mjs` | -14 LUFS +/-1, TP <= -1 dBTP, 0 clipped samples, >=4 original layers |
| 7 | `platform-native-title-and-hook-copy` | `scripts/gate.mjs` | platform title/hashtag/word/timestamp bars for five platforms |
| 8 | `high-ctr-thumbnail-engineering` | `scripts/gate.mjs` | Long 1280x720, Short 1080x1920, <2 MB, 1-3 words >=90 pt, contrast >=7:1, legible at 168x94 |
| 9 | `anti-duplication-fingerprinting` | `scripts/gate.mjs` | pHash Hamming >12 from prior uploads, >=40% unique source frames/time, no repeated source windows |
| 10 | `cross-platform-cadence-and-telemetry` | `scripts/gate.mjs` | same-channel gap >=4 h, 5 runs/day / 240 min schedule, 48 h telemetry hold |

Run all ten gates on one episode:

```bash
node skills/video/rights-and-audio-hygiene/scripts/gate.mjs --episode stream/episodes/<slug> --no-write
for g in skills/video/*/scripts/gate.mjs; do node "$g" --episode stream/episodes/<slug> --no-write; done
```

Wiring:

- `stream/edit.mjs` builds cuts, captions, original score, thumbnails and SEO,
  then runs all ten gates and exits 8 on any failure before writing the ledger.
- `stream/verify.mjs` runs the same ten gates and records the result.
- `loop/broadcast.mjs` rebuilds and validates platform metadata before upload.
- `loop/auto.mjs` appends published perceptual hashes to `loop/fingerprints.json`
  after a successful broadcast (skill 9 baseline).
- `loop/cadence-schedule.mjs` generates five random runs/day with a 240 min gap.

Audit of the PUBG slot and prompt pack:

- `skills/video/AUDIT-2026-12-17-PUBG.md`
- `bridge/out/2026-12-17-video-quality-prompt.md`
- `bridge/out/README.md`
