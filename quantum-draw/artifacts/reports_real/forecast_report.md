# Quantum Draw Analyzer — Statistical Audit & Golden Set Report

- **Last Historical Draw Included:** `2026-12-16` (`N = 1447` draws)
- **Proposed Golden Set (Ranked Ensemble Top 5+1):** `[21, 28, 36, 44, 64]` + PB `14`
- **Honesty Verdict:** **NO STATISTICALLY SIGNIFICANT PREDICTIVE EDGE OVER UNIFORM RANDOMNESS DETECTED (mean log-loss gain vs uniform = -0.002192, permutation p = 0.9815).**

## Uniformity Audit (Genest-Lockhart-Stephens Corrected)
- White GL&S $\chi^2 = 79.6715$ ($df=68$, $p=0.157419$)
- Red $\chi^2 = 22.7457$ ($df=25$, $p=0.592411$)
- Pre/Post Foam Era Homogeneity $p = 0.790331$

## Walk-Forward Backtest Summary
| Model | White LogLoss | Red LogLoss | White Brier | Mean White Hits | Red Hit Rate |
|---|---:|---:|---:|---:|---:|
| `uniform` | 0.259966 | 3.258097 | 0.067213 | 0.36247 | 0.04330 |
| `hot_empirical` | 0.260767 | 3.274172 | 0.067319 | 0.37690 | 0.03689 |
| `cold_overdue` | 0.267911 | 3.367088 | 0.067931 | 0.34483 | 0.04010 |
| `recency_ewma` | 0.261760 | 3.286722 | 0.067446 | 0.37690 | 0.04571 |
| `hierarchical_bayes` | 0.260763 | 3.270962 | 0.067319 | 0.38573 | 0.03849 |
| `physics_prior` | 0.260769 | 3.271372 | 0.067320 | 0.37851 | 0.03929 |
| `golden_ensemble` | 0.260226 | 3.260029 | 0.067247 | 0.38653 | 0.03849 |
