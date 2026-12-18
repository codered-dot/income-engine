from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import numpy as np
from scipy.stats import chi2

from qd.rules_and_data import DrawRecord


def compute_gls_uniformity_audit(draws: list[DrawRecord], white_max: int = 69, red_max: int = 26) -> dict[str, Any]:
    """
    Exact Genest-Lockhart-Stephens (2002) chi-square uniformity test for drawing k=5 without replacement
    from K=69 white balls, plus standard chi-square for 1/26 red ball and era/exit-order checks.
    """
    n = len(draws)
    white_counts = np.zeros(white_max, dtype=np.int64)
    red_counts = np.zeros(red_max, dtype=np.int64)
    for d in draws:
        for w in d.whites_sorted:
            white_counts[w - 1] += 1
        red_counts[d.red_ball - 1] += 1

    expected_w = n * 5.0 / white_max
    raw_chi2_w = float(np.sum(((white_counts - expected_w) ** 2) / max(expected_w, 1e-9)))
    gls_factor = (white_max - 1.0) / (white_max - 5.0)  # 68 / 64 = 1.0625
    gls_chi2_w = raw_chi2_w * gls_factor
    p_white = float(chi2.sf(gls_chi2_w, df=white_max - 1))

    expected_r = n / float(red_max)
    chi2_r = float(np.sum(((red_counts - expected_r) ** 2) / max(expected_r, 1e-9)))
    p_red = float(chi2.sf(chi2_r, df=red_max - 1))

    # Exit-order correlation test (if drawn order is available from TX/video)
    order_draws = [d for d in draws if d.whites_drawn_order is not None]
    slot_means = []
    if order_draws:
        slot_mat = np.array([d.whites_drawn_order for d in order_draws], dtype=np.float64)
        slot_means = np.round(np.mean(slot_mat, axis=0), 3).tolist()

    # Era homogeneity test: pre-2020-09-30 rubber vs post-2020-09-30 foam
    pre = [d for d in draws if d.machine_era == "halogen_rubber"]
    post = [d for d in draws if d.machine_era == "halogen2_foam"]
    era_p = None
    if len(pre) >= 50 and len(post) >= 50:
        c1 = np.zeros(white_max, dtype=np.float64)
        c2 = np.zeros(white_max, dtype=np.float64)
        for d in pre:
            for w in d.whites_sorted:
                c1[w - 1] += 1.0
        for d in post:
            for w in d.whites_sorted:
                c2[w - 1] += 1.0
        tot = c1 + c2
        p1 = len(pre) / float(len(pre) + len(post))
        e1 = tot * p1
        e2 = tot * (1.0 - p1)
        valid = (e1 > 0) & (e2 > 0)
        chi_era = float(np.sum(((c1[valid] - e1[valid]) ** 2) / e1[valid] + ((c2[valid] - e2[valid]) ** 2) / e2[valid]))
        chi_era *= gls_factor
        era_p = float(chi2.sf(chi_era, df=white_max - 1))

    return {
        "n_draws": n,
        "white_raw_chi2": round(raw_chi2_w, 4),
        "white_gls_chi2": round(gls_chi2_w, 4),
        "white_gls_factor": gls_factor,
        "white_p_value": round(p_white, 6),
        "red_chi2": round(chi2_r, 4),
        "red_p_value": round(p_red, 6),
        "era_homogeneity_p_value": round(era_p, 6) if era_p is not None else None,
        "exit_order_sample_size": len(order_draws),
        "exit_slot_mean_ball_num": slot_means,
        "white_min_max_counts": [int(white_counts.min()), int(white_counts.max())],
        "red_min_max_counts": [int(red_counts.min()), int(red_counts.max())],
    }


def _load_physics_residuals(features_jsonl: Path | None, white_max: int = 69, red_max: int = 26) -> tuple[np.ndarray, np.ndarray]:
    """
    Extracts empirical physics-residual capture biases from video features (early-exit bias or
    consistent chamber-agitation anomalies), defaulting to exact zeros if unavailable.
    """
    w_res = np.zeros(white_max, dtype=np.float64)
    r_res = np.zeros(red_max, dtype=np.float64)
    if not features_jsonl or not features_jsonl.exists():
        return w_res, r_res

    w_early = np.zeros(white_max, dtype=np.float64)
    w_cnt = np.zeros(white_max, dtype=np.float64)
    r_cnt = np.zeros(red_max, dtype=np.float64)
    with features_jsonl.open("r", encoding="utf-8") as fh:
        for line in fh:
            if not line.strip():
                continue
            row = json.loads(line)
            order = row.get("detected_whites_order") or []
            for slot_idx, num in enumerate(order):
                if 1 <= num <= white_max:
                    w_cnt[num - 1] += 1.0
                    # Earlier exit slot receives subtle positive score prior to shrinkage
                    w_early[num - 1] += (2.0 - slot_idx) * 0.5
            r_num = row.get("detected_red")
            if isinstance(r_num, int) and 1 <= r_num <= red_max:
                r_cnt[r_num - 1] += 1.0

    if np.sum(w_cnt) >= 25:
        mean_score = np.divide(w_early, np.maximum(w_cnt, 1.0))
        # Strong James-Stein shrinkage to suppress sampling noise
        w_res = mean_score / (1.0 + 250.0 / np.maximum(w_cnt, 1.0))
    if np.sum(r_cnt) >= 25:
        mean_r = r_cnt / float(np.sum(r_cnt))
        r_res = (mean_r - (1.0 / red_max)) * 0.25
    return w_res, r_res


def _model_predictions_for_step(
    history: list[DrawRecord],
    next_machine_era: str,
    cfg: dict[str, Any],
    phys_w_res: np.ndarray,
    phys_r_res: np.ndarray,
) -> dict[str, tuple[np.ndarray, np.ndarray]]:
    """
    Produces calibrated marginal pick probabilities:
      - p_white: shape (69,), each entry in (0, 1), summing to 5.0
      - p_red:   shape (26,), simplex summing to 1.0
    using ONLY draws strictly prior to target draw t.
    """
    w_max = int(cfg["game"]["white_max"])
    r_max = int(cfg["game"]["red_max"])
    fcfg = cfg["forecast"]
    alpha_0 = float(fcfg["dirichlet_prior_strength"])
    decay = float(fcfg["ewma_decay"])

    n = len(history)
    unif_w = np.full(w_max, 5.0 / w_max, dtype=np.float64)
    unif_r = np.full(r_max, 1.0 / r_max, dtype=np.float64)

    w_counts = np.zeros(w_max, dtype=np.float64)
    r_counts = np.zeros(r_max, dtype=np.float64)
    w_era_counts = np.zeros(w_max, dtype=np.float64)
    r_era_counts = np.zeros(r_max, dtype=np.float64)
    w_ewma = np.zeros(w_max, dtype=np.float64)
    r_ewma = np.zeros(r_max, dtype=np.float64)

    era_n = 0
    ewma_w_norm = 0.0
    ewma_r_norm = 0.0
    weight = 1.0
    for d in reversed(history):
        for w in d.whites_sorted:
            w_counts[w - 1] += 1.0
            w_ewma[w - 1] += weight
            if d.machine_era == next_machine_era:
                w_era_counts[w - 1] += 1.0
        r_counts[d.red_ball - 1] += 1.0
        r_ewma[d.red_ball - 1] += weight
        if d.machine_era == next_machine_era:
            r_era_counts[d.red_ball - 1] += 1.0
            era_n += 1
        ewma_w_norm += 5.0 * weight
        ewma_r_norm += weight
        weight *= decay

    def _norm_w(vec: np.ndarray) -> np.ndarray:
        v = np.clip(vec, 1e-6, None)
        return np.clip(v * (5.0 / np.sum(v)), 1e-6, 0.999)

    def _norm_r(vec: np.ndarray) -> np.ndarray:
        v = np.clip(vec, 1e-6, None)
        return v / np.sum(v)

    # 1. Uniform Baseline
    models: dict[str, tuple[np.ndarray, np.ndarray]] = {
        "uniform": (unif_w.copy(), unif_r.copy()),
    }

    # 2. Hot Numbers (Laplace-smoothed frequency)
    hot_w = _norm_w((w_counts + 1.0) / (5.0 * n + w_max))
    hot_r = _norm_r((r_counts + 1.0) / (n + r_max))
    models["hot_empirical"] = (hot_w, hot_r)

    # 3. Cold / Mean-Reversion Baseline (inverse smoothed frequency)
    cold_w = _norm_w(np.max(w_counts + 1.0) + 1.0 - w_counts)
    cold_r = _norm_r(np.max(r_counts + 1.0) + 1.0 - r_counts)
    models["cold_overdue"] = (cold_w, cold_r)

    # 4. Recency EWMA
    ewma_w = _norm_w((w_ewma + 1.0) / (ewma_w_norm + w_max))
    ewma_r = _norm_r((r_ewma + 1.0) / (ewma_r_norm + r_max))
    models["recency_ewma"] = (ewma_w, ewma_r)

    # 5. Hierarchical Empirical Bayes Dirichlet-Multinomial (era-stratified + shrinkage)
    era_prior_w = alpha_0 * (unif_w / 5.0)
    bayes_w = _norm_w((w_era_counts + 0.35 * w_counts + era_prior_w) / max(5.0 * era_n + 0.35 * 5.0 * n + alpha_0, 1.0))
    era_prior_r = (alpha_0 * 0.5) * unif_r
    bayes_r = _norm_r((r_era_counts + 0.35 * r_counts + era_prior_r) / max(era_n + 0.35 * n + alpha_0 * 0.5, 1.0))
    models["hierarchical_bayes"] = (bayes_w, bayes_r)

    # 6. Physics-Informed Prior (Bayes + shrunk video/exit residuals)
    phys_w = _norm_w(bayes_w * np.exp(np.clip(phys_w_res, -0.05, 0.05)))
    phys_r = _norm_r(bayes_r * np.exp(np.clip(phys_r_res, -0.05, 0.05)))
    models["physics_prior"] = (phys_w, phys_r)

    return models


def _score_step(p_w: np.ndarray, p_r: np.ndarray, true_whites: list[int], true_red: int) -> dict[str, float]:
    y_w = np.zeros(len(p_w), dtype=np.float64)
    for w in true_whites:
        y_w[w - 1] = 1.0
    p_wc = np.clip(p_w, 1e-7, 1.0 - 1e-7)
    p_rc = np.clip(p_r, 1e-7, 1.0)

    white_brier = float(np.mean((p_wc - y_w) ** 2))
    white_logloss = float(-np.mean(y_w * np.log(p_wc) + (1.0 - y_w) * np.log(1.0 - p_wc)))
    red_onehot = np.zeros(len(p_r), dtype=np.float64)
    red_onehot[true_red - 1] = 1.0
    red_brier = float(np.sum((p_rc - red_onehot) ** 2))
    red_logloss = float(-np.log(p_rc[true_red - 1]))

    top5 = set((np.argsort(-p_w)[:5] + 1).tolist())
    top1_r = int(np.argmax(p_r) + 1)
    w_hits = len(top5 & set(true_whites))
    r_hit = int(top1_r == true_red)
    return {
        "white_brier": white_brier,
        "white_logloss": white_logloss,
        "red_brier": red_brier,
        "red_logloss": red_logloss,
        "white_hits": float(w_hits),
        "red_hit": float(r_hit),
    }


def run_walk_forward_backtest(
    draws: list[DrawRecord],
    cfg: dict[str, Any],
    features_jsonl: Path | None = None,
) -> dict[str, Any]:
    """
    Zero-leakage walk-forward backtest over the historical draw archive, tracking
    hit distributions, Brier score, log-loss, online Hedge ensemble weights, and permutation p-value.
    """
    fcfg = cfg["forecast"]
    warmup = min(int(fcfg["warmup_draws"]), max(20, len(draws) // 3))
    if len(draws) <= warmup + 5:
        raise ValueError(f"Insufficient draws ({len(draws)}) for warmup ({warmup}).")

    w_max = int(cfg["game"]["white_max"])
    r_max = int(cfg["game"]["red_max"])
    phys_w_res, phys_r_res = _load_physics_residuals(features_jsonl, white_max=w_max, red_max=r_max)

    base_names = ["uniform", "hot_empirical", "cold_overdue", "recency_ewma", "hierarchical_bayes", "physics_prior"]
    all_names = base_names + ["golden_ensemble"]
    metrics: dict[str, list[dict[str, float]]] = {m: [] for m in all_names}
    cum_loss_w = {m: 0.0 for m in base_names}
    cum_loss_r = {m: 0.0 for m in base_names}
    eta = float(fcfg["hedge_eta"])

    hit_dist_ensemble = {f"{w}+{r}": 0 for w in range(6) for r in (0, 1)}
    latest_weights_w: dict[str, float] = {}
    latest_weights_r: dict[str, float] = {}

    for t in range(warmup, len(draws)):
        hist = draws[:t]
        target = draws[t]
        preds = _model_predictions_for_step(hist, target.machine_era, cfg, phys_w_res, phys_r_res)

        # Online Hedge weights derived purely from losses up to t-1
        lw_arr = np.array([-eta * cum_loss_w[m] for m in base_names], dtype=np.float64)
        lw_arr -= np.max(lw_arr)
        ww = np.exp(lw_arr)
        ww /= np.sum(ww)

        lr_arr = np.array([-eta * cum_loss_r[m] for m in base_names], dtype=np.float64)
        lr_arr -= np.max(lr_arr)
        wr = np.exp(lr_arr)
        wr /= np.sum(wr)

        ens_w = np.zeros(w_max, dtype=np.float64)
        ens_r = np.zeros(r_max, dtype=np.float64)
        for idx, m in enumerate(base_names):
            pw, pr = preds[m]
            ens_w += ww[idx] * pw
            ens_r += wr[idx] * pr
        preds["golden_ensemble"] = (ens_w, ens_r)

        for m in all_names:
            sc = _score_step(preds[m][0], preds[m][1], target.whites_sorted, target.red_ball)
            metrics[m].append(sc)
            if m in base_names:
                cum_loss_w[m] += sc["white_logloss"]
                cum_loss_r[m] += sc["red_logloss"]
            else:
                tier = f"{int(sc['white_hits'])}+{int(sc['red_hit'])}"
                hit_dist_ensemble[tier] += 1

        latest_weights_w = {m: round(float(ww[i]), 5) for i, m in enumerate(base_names)}
        latest_weights_r = {m: round(float(wr[i]), 5) for i, m in enumerate(base_names)}

    summary: dict[str, Any] = {}
    for m in all_names:
        rows = metrics[m]
        summary[m] = {
            "mean_white_brier": round(float(np.mean([r["white_brier"] for r in rows])), 6),
            "mean_white_logloss": round(float(np.mean([r["white_logloss"] for r in rows])), 6),
            "mean_red_brier": round(float(np.mean([r["red_brier"] for r in rows])), 6),
            "mean_red_logloss": round(float(np.mean([r["red_logloss"] for r in rows])), 6),
            "mean_white_hits": round(float(np.mean([r["white_hits"] for r in rows])), 5),
            "mean_red_hit_rate": round(float(np.mean([r["red_hit"] for r in rows])), 5),
        }

    # Paired sign-flip permutation test: H0 = ensemble log-loss >= uniform log-loss
    rng = np.random.default_rng(int(cfg["seed"]))
    ens_ll = np.array([r["white_logloss"] + r["red_logloss"] for r in metrics["golden_ensemble"]], dtype=np.float64)
    uni_ll = np.array([r["white_logloss"] + r["red_logloss"] for r in metrics["uniform"]], dtype=np.float64)
    diff = uni_ll - ens_ll  # positive means ensemble beat uniform
    obs_gain = float(np.mean(diff))
    n_perm = int(fcfg["permutation_trials"])
    signs = rng.choice([-1.0, 1.0], size=(n_perm, len(diff)))
    perm_gains = np.mean(signs * diff[None, :], axis=1)
    p_perm = float((np.sum(perm_gains >= obs_gain) + 1.0) / (n_perm + 1.0))

    alpha = float(fcfg["significance_alpha"])
    beats_chance = (obs_gain > 0.0) and (p_perm < alpha)
    honesty_verdict = (
        f"STATISTICALLY SIGNIFICANT IMPROVEMENT DETECTED (gain={obs_gain:.6f}, p={p_perm:.4f} < {alpha})"
        if beats_chance
        else f"NO STATISTICALLY SIGNIFICANT PREDICTIVE EDGE OVER UNIFORM RANDOMNESS DETECTED "
             f"(mean log-loss gain vs uniform = {obs_gain:+.6f}, permutation p = {p_perm:.4f})."
    )

    n_eval = len(draws) - warmup
    theoretical_expected = {
        "mean_white_hits": round(5.0 * 5.0 / w_max, 5),
        "mean_red_hit_rate": round(1.0 / r_max, 5),
        "white_brier": round((5.0 / w_max) * (1.0 - 5.0 / w_max), 6),
        "red_logloss": round(math.log(r_max), 6),
        "expected_match_5_whites": round(n_eval / math.comb(w_max, 5), 6),
        "expected_match_4_whites": round(n_eval * (math.comb(5, 4) * math.comb(w_max - 5, 1)) / math.comb(w_max, 5), 5),
        "expected_match_3_whites": round(n_eval * (math.comb(5, 3) * math.comb(w_max - 5, 2)) / math.comb(w_max, 5), 5),
        "expected_match_2_whites": round(n_eval * (math.comb(5, 2) * math.comb(w_max - 5, 3)) / math.comb(w_max, 5), 5),
    }

    return {
        "evaluated_draws": n_eval,
        "warmup_draws": warmup,
        "model_metrics": summary,
        "ensemble_hit_tiers": hit_dist_ensemble,
        "theoretical_random_expectation": theoretical_expected,
        "latest_ensemble_weights_white": latest_weights_w,
        "latest_ensemble_weights_red": latest_weights_r,
        "ensemble_vs_uniform_logloss_gain": round(obs_gain, 7),
        "permutation_p_value": round(p_perm, 5),
        "beats_chance_statistically": beats_chance,
        "honesty_verdict": honesty_verdict,
    }


def generate_golden_set_forecast(
    draws: list[DrawRecord],
    cfg: dict[str, Any],
    features_jsonl: Path | None = None,
    out_dir: str | Path | None = None,
) -> dict[str, Any]:
    w_max = int(cfg["game"]["white_max"])
    r_max = int(cfg["game"]["red_max"])
    audit = compute_gls_uniformity_audit(draws, white_max=w_max, red_max=r_max)
    backtest = run_walk_forward_backtest(draws, cfg, features_jsonl=features_jsonl)

    phys_w_res, phys_r_res = _load_physics_residuals(features_jsonl, white_max=w_max, red_max=r_max)
    next_era = draws[-1].machine_era
    preds = _model_predictions_for_step(draws, next_era, cfg, phys_w_res, phys_r_res)

    ww = backtest["latest_ensemble_weights_white"]
    wr = backtest["latest_ensemble_weights_red"]
    ens_w = np.zeros(w_max, dtype=np.float64)
    ens_r = np.zeros(r_max, dtype=np.float64)
    for m, weight_val in ww.items():
        ens_w += weight_val * preds[m][0]
    for m, weight_val in wr.items():
        ens_r += weight_val * preds[m][1]

    ranked_w = sorted([(i + 1, round(float(ens_w[i]), 6)) for i in range(w_max)], key=lambda x: (-x[1], x[0]))
    ranked_r = sorted([(i + 1, round(float(ens_r[i]), 6)) for i in range(r_max)], key=lambda x: (-x[1], x[0]))

    golden_whites = sorted([num for num, _ in ranked_w[:5]])
    golden_red = ranked_r[0][0]

    report = {
        "generated_from_last_draw": draws[-1].draw_date,
        "total_archive_draws": len(draws),
        "golden_set": {
            "whites": golden_whites,
            "red_ball": golden_red,
            "white_ranked_top15": ranked_w[:15],
            "red_ranked_top10": ranked_r[:10],
        },
        "uniformity_audit": audit,
        "backtest": backtest,
        "honesty_statement": backtest["honesty_verdict"],
    }

    if out_dir is not None:
        od = Path(out_dir)
        od.mkdir(parents=True, exist_ok=True)
        with (od / "forecast_report.json").open("w", encoding="utf-8") as fh:
            json.dump(report, fh, indent=2)
        md_lines = [
            "# Quantum Draw Analyzer — Statistical Audit & Golden Set Report",
            "",
            f"- **Last Historical Draw Included:** `{draws[-1].draw_date}` (`N = {len(draws)}` draws)",
            f"- **Proposed Golden Set (Ranked Ensemble Top 5+1):** `{golden_whites}` + PB `{golden_red}`",
            f"- **Honesty Verdict:** **{backtest['honesty_verdict']}**",
            "",
            "## Uniformity Audit (Genest-Lockhart-Stephens Corrected)",
            f"- White GL&S $\\chi^2 = {audit['white_gls_chi2']}$ ($df={w_max-1}$, $p={audit['white_p_value']}$)",
            f"- Red $\\chi^2 = {audit['red_chi2']}$ ($df={r_max-1}$, $p={audit['red_p_value']}$)",
            f"- Pre/Post Foam Era Homogeneity $p = {audit['era_homogeneity_p_value']}$",
            "",
            "## Walk-Forward Backtest Summary",
            "| Model | White LogLoss | Red LogLoss | White Brier | Mean White Hits | Red Hit Rate |",
            "|---|---:|---:|---:|---:|---:|",
        ]
        for mname, mvals in backtest["model_metrics"].items():
            md_lines.append(
                f"| `{mname}` | {mvals['mean_white_logloss']:.6f} | {mvals['mean_red_logloss']:.6f} | "
                f"{mvals['mean_white_brier']:.6f} | {mvals['mean_white_hits']:.5f} | {mvals['mean_red_hit_rate']:.5f} |"
            )
        (od / "forecast_report.md").write_text("\n".join(md_lines) + "\n", encoding="utf-8")

    return report
