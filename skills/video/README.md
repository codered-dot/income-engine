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

## Blueprint skill set (AI-STUDIO-SUPER-AGENTS-2026-12-17, B1)

The 10 blueprint skill IDs are mapped to existing skills and/or new
fail-closed packages under `skills/video/<name>/v1.0.0/`. Each package has the
four mandatory files: `SKILL.md`, `skill.contract.json`, `prompt_slots.json`,
`verify.py`. Machine-readable map: `skills/video/blueprint-registry.json`.

| Blueprint skill ID | Package | Mapped existing skill(s) | Exact fail-closed bar |
|---|---|---|---|
| `video.trend-radar-ingest` | `trend-radar-ingest/v1.0.0` | stream/trend-radar.mjs, scripts/briefing/collect-briefing.mjs | >=4 free sources/day, freshness <6h, velocity z >=1.8 vs 14d baseline |
| `video.clip-provenance-audit` | `clip-provenance-audit/v1.0.0` | rights-and-audio-hygiene | 100% license URL/capture hash in PROVENANCE_REGISTRY.jsonl, music/speech prob <0.05 |
| `video.moment-signal-extractor` | `moment-signal-extractor/v1.0.0` | action-spike-segmentation, dead-air-and-pacing-control | action density >=0.75, zero dead-air >1.5s inside Shorts |
| `video.hook-3s-choreographer` | `hook-3s-choreographer/v1.0.0` | transformative-visual-storytelling, platform-native-title-and-hook-copy | motion delta <=350ms, hook text <=7 words, 0ms black lead, no fade-ins |
| `video.tactical-caption-renderer` | `tactical-caption-renderer/v1.0.0` | vertical-reframe-and-safe-zones | safe zone y=180..1350 on 1080x1920, contrast >=7:1, <=2 lines, sync +/-60ms |
| `video.foley-sfx-mastering` | `foley-sfx-mastering/v1.0.0` | diegetic-sfx-and-loudness-mastering | -14.0 LUFS +/-0.5, TP <=-1.0 dBTP, 0% music/vocal, CC0 foley manifest |
| `video.kinetic-edit-assembler` | `kinetic-edit-assembler/v1.0.0` | transformative-visual-storytelling, action-spike-segmentation | 1080x1920 Short / 1920x1080 Long, 60fps or source-native >=30fps, VMAF >=88, 0 black/corrupt frames |
| `video.anti-template-mutator` | `anti-template-mutator/v1.0.0` | anti-duplication-fingerprinting | structural cosine <=0.78 vs last 20, pHash Hamming >=12 |
| `video.platform-packager-5x` | `platform-packager-5x/v1.0.0` | platform-native-title-and-hook-copy, high-ctr-thumbnail-engineering | title/description Jaccard <=0.35 across 5 platforms, 5 unique thumbnails OCR-legible at 160px, no black thumbnails |
| `video.multi-platform-publisher` | `multi-platform-publisher/v1.0.0` | cross-platform-cadence-and-telemetry | 0 duplicate uploads, 100% quota preflight, immutable receipt in published_ledger.jsonl, HARD-NO-DELETE |

Verify one artifact:

```bash
python3 skills/video/<name>/v1.0.0/verify.py --artifact <artifact.json>
```

Shared OS pieces added for the blueprint:
`os/ORG_CHARTER.yaml`, `memory/GLOBAL_ANTI_PATTERNS.yaml`,
`memory/agents/video/EPISODIC_BANDITS.json`, `os/gates/gate_runner.py` (G1-G6),
`os/gates/verify_compliance.py`, `os/gates/verify_anti_slop.py`,
`os/gates/verify_append_only.py`, `os/gates/verify_provenance.py`,
`os/gates/hard_no_delete.py`, `os/rubrics/rubric_eval.py`,
`os/rubrics/adversarial_15.yaml`, `agents/video/publishers/*` (5 adapters +
quotas), `PROVENANCE_REGISTRY.jsonl`, `published_ledger.jsonl`,
`decisions/ledger.jsonl`, and `os/evals/video/` (70 golden + 20 adversarial
prompt-injection fixtures). Read-only source patterns are listed in
`skills/video/PROVENANCE-REPOS-2026-12-17.md`.

## Wiring

- `stream/edit.mjs` builds cuts, captions, original score, thumbnails and SEO,
  then runs all ten old gates and exits 8 on any failure before writing the ledger.
- `stream/verify.mjs` runs the same ten gates and records the result.
- `loop/broadcast.mjs` rebuilds and validates platform metadata before upload.
- `loop/auto.mjs` appends published perceptual hashes to `loop/fingerprints.json`
  after a successful broadcast (skill 9 baseline).
- `loop/cadence-schedule.mjs` generates five random runs/day with a 240 min gap.
- `.github/workflows/eval-harness.yml` runs the 70 golden + adversarial harness
  and the super-agent contract tests on every skills/agents/os change.
- Open implementation questions: `bridge/out/2026-12-17-super-agents-open-questions-prompt.md` (S1-S7).
- Open virality questions: `bridge/out/2026-12-17-virality-open-questions-prompt.md` (Q1-Q14). Do not answer them in code.

Audit of the PUBG slot and prompt pack:

- `skills/video/AUDIT-2026-12-17-PUBG.md`
- `bridge/out/2026-12-17-video-quality-prompt.md`
- `bridge/out/README.md`
