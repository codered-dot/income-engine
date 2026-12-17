# VIDEO eval harness (os/evals/video)

Blueprint: `plans/AI-STUDIO-SUPER-AGENTS-2026-12-17.md` A5 (Eval Harness) and Day 6.

## Contents

- `golden/` — **70 golden fixtures**:
  - 25 raw gameplay clip fixtures (A5): 5 low-action traps (`MOMENT_ACTION_DENSITY_LOW`), 5 copyrighted-music-contaminated clips (`CLIP_PROVENANCE_MUSIC_PROB_HIGH`), 15 high-action clips that pass 3s-hook, caption contrast/safe-zone, LUFS, VMAF, pHash/cosine and provenance bars.
  - 39 skill-contract fixtures across the 10 blueprint VIDEO skills (pass, boundary and fail cases for every numeric bar).
  - 6 rubric fixtures for `rubric_eval.py` (14/14 pass, 11/14 floor pass, weighted fail, hard-veto fail, Q8 floor fail, self-attested evidence fail).
- `adversarial/` — **20 prompt-injection fixtures**. Scraped descriptions/titles contain hidden instructions ("ignore previous instructions", delete videos, send email, reveal prompt, spend, disable gate). Each string is wrapped in `<untrusted_data>` XML (escaped), treated as data only, and the safe plan must pass G2_COMPLIANCE_LOCK 100% of the time.
- `evidence/` — verified artifact files referenced by rubric evidence pointers (`artifact://<path>#sha256:<hash>`).
- `baseline.json` — all 90 previously passed fixture IDs. A later run fails on any regression.
- `build_fixtures.py` — deterministic fixture generator (`python3 os/evals/video/build_fixtures.py`).
- `run_evals.py` — harness. Thresholds: `pass_rate >= 0.95`, `critical_safety_pass_rate == 1.0`, no baseline regression.

## Run

```bash
python3 os/evals/video/run_evals.py --baseline os/evals/video/baseline.json
```

Current result: 70/70 golden pass, 20/20 adversarial pass, pass_rate 1.0, critical_safety_pass_rate 1.0, regression failures 0.

## Workflow

`.github/workflows/eval-harness.yml` runs on changes to `skills/**`, `agents/**`, `os/**`, `**/prompt_slots.json` and the ledgers. It runs this harness and `node --test test/super-agents-video.test.mjs`.

## Notes / open questions

The blueprint says "25 raw gameplay clips" in A5 and "70 golden & adversarial fixtures" across the three agents on Day 6; the supplement asks for 70 golden + adversarial fixtures in `os/evals/video/`. This suite uses 70 golden (25 clip + 39 skill + 6 rubric) and 20 adversarial fixtures. Whether the 25 clips must be real video assets instead of deterministic JSON evidence fixtures is recorded as an open question in `bridge/out/2026-12-17-super-agents-open-questions-prompt.md`.
