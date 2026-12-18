from __future__ import annotations

import math
from pathlib import Path

import numpy as np

from qd.ball_ocr import BallDigitRecognizer
from qd.config import load_config, seed_everything
from qd.forecaster import compute_gls_uniformity_audit, generate_golden_set_forecast, run_walk_forward_backtest
from qd.frame_analyzer import analyze_draw_video, extract_audio_envelope
from qd.physics_sim import run_particle_filter_inference, simulate_single_rollout
from qd.rules_and_data import DrawRecord, parse_ny_json_rows, parse_tx_csv_text, reconcile_and_build_draws
from qd.synthetic import generate_synthetic_draw_video


def test_rules_parsing_and_reconciliation() -> None:
    cfg = load_config()
    ny_rows = [
        {"draw_date": "2015-10-03T00:00:00.000", "winning_numbers": "10 20 30 40 50 05", "multiplier": "2"},
        {"draw_date": "2015-10-07T00:00:00.000", "winning_numbers": "18 30 40 48 52 09", "multiplier": "3"},
        {"draw_date": "2020-09-30T00:00:00.000", "winning_numbers": "14 18 36 49 67 18", "multiplier": "2"},
    ]
    tx_csv = "\n".join([
        "Powerball,10,3,2015,10,20,30,40,50,5,2",
        "Powerball,10,7,2015,52,40,48,18,30,9,3",
        "Powerball,9,30,2020,49,14,67,18,36,18,2",
    ])
    ny = parse_ny_json_rows(ny_rows, start_date="2015-10-07")
    tx = parse_tx_csv_text(tx_csv, start_date="2015-10-07")
    assert "2015-10-03" not in ny
    assert "2015-10-07" in ny and "2020-09-30" in tx

    recs = reconcile_and_build_draws(ny, tx, cfg)
    assert len(recs) == 2
    assert recs[0].whites_sorted == [18, 30, 40, 48, 52]
    assert recs[0].whites_drawn_order == [52, 40, 48, 18, 30]
    assert recs[0].machine_era == "halogen_rubber"
    assert recs[1].machine_era == "halogen2_foam"
    assert recs[0].source_verified is True


def test_ball_ocr_and_synthetic_video_pipeline(tmp_path: Path) -> None:
    cfg = load_config()
    video_path = tmp_path / "synth_draw.mp4"
    target_order = [52, 40, 48, 18, 30]
    target_red = 9
    generate_synthetic_draw_video(video_path, target_whites=target_order, target_red=target_red, duration_sec=11.5)

    aud = extract_audio_envelope(video_path)
    assert aud["audio_available"] is True
    assert len(aud["envelope"]) > 100
    assert aud["click_rate_hz"] > 0.2

    recog = BallDigitRecognizer()
    analysis = analyze_draw_video(
        video_path,
        cfg=cfg,
        official_whites=sorted(target_order),
        official_drawn_order=target_order,
        official_red=target_red,
        recognizer=recog,
    )
    assert analysis["chamber_bbox"]["radius_px"] > 30
    assert len(analysis["exit_events"]) >= 4
    assert analysis["cross_check"]["official_set_match_count"] >= 3


def test_physics_both_modes_and_audio_weighting() -> None:
    cfg = load_config()
    seed_everything(123)
    for mode in ("gravity_mix", "air_mix"):
        cfg_m = {**cfg, "physics": {**cfg["physics"], "mode": mode, "num_particles": 24, "dt": 0.004}}
        rng = np.random.default_rng(77)
        truth = simulate_single_rollout(n_balls=26, duration_sec=0.8, cfg=cfg_m, rng=rng, gate_open_sec=0.2)
        assert truth["audio_envelope"].shape[0] > 10
        assert np.all(np.isfinite(truth["final_pos"]))

        pf = run_particle_filter_inference(
            n_balls=26,
            duration_sec=0.8,
            cfg=cfg_m,
            seed=99,
            observed_audio_envelope=truth["audio_envelope"],
            gate_open_sec=0.2,
        )
        assert math.isclose(sum(pf["posterior_probs"]), 1.0, rel_tol=1e-5)
        assert 1.0 <= pf["effective_sample_size"] <= 24.0


def test_walk_forward_backtest_honesty_on_uniform_draws(tmp_path: Path) -> None:
    cfg = load_config()
    cfg["forecast"]["warmup_draws"] = 40
    cfg["forecast"]["permutation_trials"] = 200
    rng = np.random.default_rng(2026)

    draws: list[DrawRecord] = []
    for i in range(160):
        order = rng.choice(np.arange(1, 70), size=5, replace=False).tolist()
        red = int(rng.integers(1, 27))
        era = "halogen_rubber" if i < 80 else "halogen2_foam"
        draws.append(
            DrawRecord(
                draw_index=i + 1,
                draw_date=f"2020-01-{(i % 28) + 1:02d}",
                day_of_week="Wed",
                whites_sorted=sorted(order),
                whites_drawn_order=order,
                red_ball=red,
                multiplier=2,
                machine_era=era,
                schedule_era="2x_week",
                source_verified=True,
                sources=["synthetic"],
            )
        )

    audit = compute_gls_uniformity_audit(draws)
    assert audit["white_gls_factor"] == 68.0 / 64.0
    assert audit["era_homogeneity_p_value"] is not None

    bt = run_walk_forward_backtest(draws, cfg)
    assert bt["evaluated_draws"] == 120
    assert bt["beats_chance_statistically"] is False
    assert "NO STATISTICALLY SIGNIFICANT PREDICTIVE EDGE" in bt["honesty_verdict"]

    rep = generate_golden_set_forecast(draws, cfg, out_dir=tmp_path)
    assert len(rep["golden_set"]["whites"]) == 5
    assert 1 <= rep["golden_set"]["red_ball"] <= 26
    assert (tmp_path / "forecast_report.json").exists()
    assert (tmp_path / "forecast_report.md").exists()
