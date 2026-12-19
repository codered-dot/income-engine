# Real Archive Integration Report — Powerball 2015-10-07 to 2026-12-16

## Archive verification
- Source: `https://gofile.io/d/1XAyidx0`
- File: `Powerball_ALL_draws_2015-10-07_to_2026-12-16.mp4` (kept local/untracked; not committed or uploaded)
- Size: **1,639,538,825 bytes** (1.64 GB)
- MD5: `9498ca1f2b780d61176d73d5f920718a` (matches source metadata)
- SHA-256: `6a0b6fec7afa0eed7ab6d141ea530804879e826c7b7049b73528eddb0004e05f`
- Video: 426x240, H.264 yuv420p, 25 fps, 2,016,587 frames, 80693.653 s video / 80693.747 s container; AAC 24 kHz mono.
- Structure: 1,443 keyframe-aligned chunks; 4 chunks contain two draws; 1 chunk contains a Double Play clip instead of the main draw; 767 black segments (829.6 s total).

## Manifest and layout
- Official draws mapped: **1,447** (2015-10-07 to 2026-12-16).
- Main draw clips present: **1,446 / 1,447 (99.9309%)**.
- Missing main draw: **2022-02-09 (index 687)**. Chunk 686 contains the same-date Double Play only (`68 42 36 21 47 + 03`); official main result is `63 17 51 02 33 + 26`.
- Raw-feed draws without broadcast scoreboard: **2** — 2018-10-10 (index 314, chunk 314) and 2024-09-25 (index 1098, chunk 1095 part 1).
- Double-draw chunks split: 602 (2021-07-14 / 2021-07-17), 767 (2022-08-17 / 2022-08-20), 943 (2023-10-04 / 2023-10-07), 1095 (2024-09-25 raw feed / 2024-09-28 hosted).
- Scoreboard OCR cross-check: date matched **1,441 / 1,444** scoreboard clips; 3 failures are day-digit misreads (6 read as 4) on 2024-01-06, 2024-07-06, 2025-01-06 (numbers matched exactly). White sequence exact **1,434 / 1,444**; red exact **1,433 / 1,444**; both exact **1,423 / 1,444**; 21 clips had numeric OCR mismatch or unread digits. Official results always come from `draws_canonical.json`.
- Manifest validation: all 1,447 draw dates/results match canonical data; 0 clip-time overlaps; all present clips inside archive duration.

## Real frame analyzer sample
- Sample: **131 real draws** — every 12th official index 0..1440 (121 slots) plus 10 special-layout slots (97, 314, 602, 603, 767, 943, 944, 1098, 1099, 1446).
- Processed: **131 / 131**, 0 errors; 4 workers; wall time ~288 s (mean 8.56 s/clip CPU).
- Exact white drawn order: **0 / 131**.
- Exact white set: **0 / 131**.
- Exact red ball: **5 / 131** (3.82%; chance 1/26 = 3.85%).
- Exact white order + red: **0 / 131**.
- Exit-order position matches: **6 total** vs random expectation **8.551** (mean 0.0458 vs 0.0653).
- White set overlap: **36 total** vs random expectation **42.754** (mean 0.2748 vs 0.3264).
- Mean detected whites: **4.504**; detected length distribution: {'0': 6, '1': 3, '2': 2, '3': 5, '4': 7, '5': 108}.
- Top detected whites: [[58, 110], [68, 106], [56, 71], [53, 57], [8, 37], [55, 36], [38, 34], [9, 27], [66, 21], [33, 13], [35, 11], [59, 11]].
- Interpretation: the committed analyzer was calibrated for high-resolution synthetic blueprint clips; on this 426x240 archive its ball OCR is unreliable (repeated misreads such as 58, 68, 56, 53), so exact detection accuracy is effectively zero. No analyzer thresholds or tests were weakened.

## Walk-forward backtest with real features
- Evaluated draws: **1247** (warmup 200; total canonical draws 1,447).
- Physics-prior residuals computed from the 131 real analyzed clips.
- Uniform baseline: white log-loss **0.259966**, red log-loss **3.258097**, white Brier **0.067213**, mean white hits **0.36247**, red hit rate **0.04330**.
- Golden ensemble: white log-loss **0.260226**, red log-loss **3.260029**, white Brier **0.067247**, mean white hits **0.38653**, red hit rate **0.03849**.
- Ensemble vs uniform log-loss gain: **-0.0021921**; permutation p = **0.98151**; beats chance: **False**.
- Physics prior: white log-loss **0.260769**, red log-loss **3.271372**, mean white hits **0.37851**.
- Uniformity audit: white GL&S chi2 **79.6715** (p=0.157419), red chi2 **22.7457** (p=0.592411), era homogeneity p=0.790331.
- Golden set: **[21, 28, 36, 44, 64] + PB 14** (unchanged from baseline).
- Verdict: **NO STATISTICALLY SIGNIFICANT PREDICTIVE EDGE OVER UNIFORM RANDOMNESS DETECTED (mean log-loss gain vs uniform = -0.002192, permutation p = 0.9815).**
- Baseline no-feature comparison: gain -0.0021883, p=0.98251; real features do not change the no-edge conclusion.

## Gaps and limitations
- Archive has 1,446 of 1,447 official main draws (99.9309%). The 2022-02-09 main draw (index 687) is missing; chunk 686 contains the same-date Double Play drawing only (68 42 36 21 47 + 03), not the official main result 63 17 51 02 33 + 26.
- Two raw-feed draws (2018-10-10 index 314; 2024-09-25 index 1098) have no broadcast result scoreboard; only camera timestamps/burn-in are present.
- Scoreboard OCR cross-check: 1,441/1,444 scoreboard clips matched date; 3 date OCR failures are day-digit misreads (6 read as 4) on 2024-01-06, 2024-07-06, 2025-01-06, whose numbers matched exactly. 21/1,444 clips had numeric OCR mismatch or unread digits; official results always come from canonical draws JSON.
- Frame analyzer ran on a 131-draw stratified sample (9.1% of 1,446 present clips) because full 1,446-clip CPU analysis would take about 50 minutes on 4 cores. It processed 131/131 with 0 errors, but exact white-order detection was 0/131 and exact red detection 5/131 (chance level).
- Walk-forward backtest evaluated all 1,247 canonical draws after 200 warmup draws, but physics-prior residuals came from the 131 real analyzed clips, not all 1,446 clips.
- The 1.6 GB archive stays local/untracked and was not committed, uploaded, or released publicly.

## Tests
- `pytest -v`: **4 passed**.
- `node --test tests/test_orchestrator.mjs`: **2 passed**.

## Committed small artifacts
- `quantum-draw/artifacts/real_archive/real_archive_manifest.json.gz` (compact gzip manifest)
- `quantum-draw/artifacts/real_archive/sample_indices.json`
- `quantum-draw/artifacts/features/real_sample_features.jsonl.gz` (compact gzip 131-row features; forecaster-compatible `detected_whites_order`/`detected_red`)
- `quantum-draw/artifacts/reports_real/forecast_report.json`
- `quantum-draw/artifacts/reports_real/forecast_report.md`
- `quantum-draw/artifacts/reports_real/layout_summary.json`
- `quantum-draw/artifacts/reports_real/real_archive_report.json` (summary JSON)
- `quantum-draw/artifacts/reports_real/real_archive_report.md`
- `quantum-draw/artifacts/reports_real/samples/real_archive_samples_montage.jpg`

Compact manifest note: row i (0..1446) equals official index i and references `artifacts/data/draws_canonical.json` row i for the official result/date. It encodes 1,444 chunk boundary offsets as centisecond base36 deltas, 8 split-draw overrides, default flags 1f plus exceptions, and crosscheck summary/failures. Reconstructing all 1,447 clip start/end offsets matched the full local manifest within 0.01 s (0 mismatches after centisecond rounding). The full 1.6 GB archive and full-size intermediate files remain local and untracked.
