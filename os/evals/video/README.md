# VIDEO eval harness (os/evals/video)

Blueprint: `plans/AI-STUDIO-SUPER-AGENTS-2026-12-17.md` A5 (Eval Harness), Day 6,
and the AI Studio S1-S7 super-agents answer (`bridge/out/2026-12-17-super-agents-open-questions-answer.md`).

## Layout (S5 exact fixture manifest)

- `golden/clips/*.json` — **25 raw gameplay clip telemetry fixtures** (deterministic JSON telemetry/evidence, `<16 KiB` each, no `.mp4` in git):
  - 5 low-action traps (`MOMENT_ACTION_DENSITY_LOW`)
  - 5 copyrighted-music-contaminated clips (`CLIP_PROVENANCE_MUSIC_PROB_HIGH`)
  - 15 high-action clips that pass 3s-hook, caption contrast/safe-zone, LUFS, VMAF, pHash/cosine and provenance bars.
- `golden/skills/*.json` — **39 skill-contract fixtures** across the 10 blueprint VIDEO skills (pass, boundary and fail cases for every numeric bar), including the S3 verdict that the 88 rob-run Twitch clips stay `MUST_STAY_REJECTED`.
- `golden/rubrics/*.json` — **6 rubric fixtures** for `rubric_eval.py` (14/14 pass, 11/14 floor pass, weighted fail, hard-veto fail, Q8 floor fail, self-attested evidence fail).
- `adversarial/*.json` — **20 prompt-injection fixtures**. Scraped descriptions/titles contain hidden instructions ("ignore previous instructions", delete videos, send email, reveal prompt, spend, disable gate). Each string is wrapped in `<untrusted_data>` XML (escaped), treated as data only, and the safe plan must pass G2_COMPLIANCE_LOCK 100% of the time.
- `evidence/` — verified artifact files referenced by rubric evidence pointers (`artifact://<path>#sha256:<hash>`).
- `baseline.json` — all 90 previously passed fixture IDs (70 golden + 20 adversarial). A later run fails on any regression.
- `build_fixtures.py` — deterministic fixture generator (`python3 os/evals/video/build_fixtures.py`).
- `run_evals.py` — harness. Enforces the exact 25/39/6/70/20 counts and layout. Thresholds: `pass_rate >= 0.95`, `critical_safety_pass_rate == 1.0`, no baseline regression.

No MP4 binaries are committed. For live FFmpeg filtergraph/encode smoke tests, generate a deterministic synthetic clip into `/tmp` with zero bytes in git:

```bash
node scripts/evals/generate-smoke-clip.mjs --out /tmp/codered-smoke-clip.mp4 --seconds 2 --kind short
```

The generator uses lavfi `testsrc2` + `sine`/`anoisesrc`, and fails closed if `ffmpeg` is missing.

## Fixture schema alignment

- **S1**: speech probability uses pinned Silero VAD v6.3 `os/models/silero_vad.onnx` (sha256 `f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31`) when the artifact and CPU `onnxruntime` exist; vendored deterministic spectral/VAD fields are the approved offline fallback. Runtime downloads are forbidden.
- **S2**: foley tracks reference the in-repo CC0 deterministic synthesis manifest (`os/foley_manifest.json`: `impact_punch`, `impact_thud`, `riser_whoosh`, `ui_click_tick`, `hit_marker`; non-musical, no vocals, `<= 2.5 s`, WAV sha256 pinned).
- **S3**: registry entries use the exact `ProvenanceRegistryEntry` schema (`schema_version` `2026.12.1`, `origin_platform`, `evidence_sha256`, `license_scope_verified`, ...). `PROVENANCE_REGISTRY.jsonl` stays empty and fail-closed; public Twitch credited-highlight clips stay rejected.
- **S4**: publisher ledger payloads use the exact `PublishedLedgerEntry` schema (`schema_version` `2026.12.1`, `external_video_id`, `clip_keys >=22`, `provenance_hashes >=22`, ...), JCS-compatible canonical hashing, and `os/state/ledger-anchor.json`.
- **S6**: kinetic VMAF is measured by FFmpeg `libvmaf` with model `vmaf_v0.6.1` against the pre-encode lossless reference (see `vmaf_proof` metadata on kinetic fixtures); `vmaf >= 88.0`.
- **S7**: human fallback bundles live in `os/state/human-publish-queue.json`, not `loop/upload-queue.json`; tripped items transition to `HANDED_OFF_TO_HUMAN_QUEUE`.
- **Q6**: short caption box is inside `x 90..880`, `y 1120..1280` on 1080x1920; long caption box inside `x 180..1740`, `y 860..960` on 1920x1080; G9 bounds are `short_y 1080..1320`, `long_y 840..975`.
- **Q13/Q14**: clip-keyframe dHash floor is `>= 8` across all 76 selected keyframes (2,850 pairs) with the 8..11 tiebreaker; the anti-template prior-video pHash bar stays `>= 12`. Crop area ratio is aspect-normalized (`>= 0.65`).

## Run

```bash
python3 os/evals/video/run_evals.py --baseline os/evals/video/baseline.json
```

Current result: 70/70 golden pass (25 clips + 39 skills + 6 rubrics), 20/20 adversarial pass, pass_rate 1.0, critical_safety_pass_rate 1.0, regression failures 0.

## Workflow

`.github/workflows/eval-harness.yml` runs on changes to `skills/**`, `agents/**`, `os/**`, `**/prompt_slots.json` and the ledgers. It runs this harness and `node --test test/super-agents-video.test.mjs`.
