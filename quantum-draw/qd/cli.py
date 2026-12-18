from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from qd.config import load_config, seed_everything
from qd.forecaster import generate_golden_set_forecast, run_walk_forward_backtest
from qd.frame_analyzer import analyze_draw_video, analyze_video_batch, extract_audio_envelope
from qd.physics_sim import run_particle_filter_inference
from qd.rules_and_data import (
    fetch_ny_draws,
    fetch_tx_draws,
    load_canonical_draws,
    reconcile_and_build_draws,
    save_canonical_draws,
)
from qd.synthetic import generate_synthetic_draw_video
from qd.video_archive import assemble_single_archive, build_sharded_archive
from qd.video_discovery import list_youtube_channel_videos, match_videos_to_draws, save_video_catalog


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="qd", description="Quantum Draw Analyzer CLI")
    parser.add_argument("--config", default=None, help="Path to YAML config file")
    sub = parser.add_subparsers(dest="command", required=True)

    p_fetch = sub.add_parser("fetch-data", help="Fetch and verify official Powerball draw history since 2015-10-07")
    p_fetch.add_argument("--out-dir", default="artifacts/data")

    p_disc = sub.add_parser("discover-videos", help="Discover broadcast draw videos from YouTube/archives")
    p_disc.add_argument("--draws", required=True, help="Path to draws_canonical.json")
    p_disc.add_argument("--out", default="artifacts/data/video_catalog.json")
    p_disc.add_argument("--max-channel-items", type=int, default=None)
    p_disc.add_argument("--site-map", default=None, help="Optional JSON mapping date -> video URL from Playwright")
    p_disc.add_argument("--archive-fallback", action="store_true")

    p_arch = sub.add_parser("build-archive", help="Download, validate, normalize, and concatenate ordered sharded archive")
    p_arch.add_argument("--catalog", required=True, help="Path to video_catalog.json")
    p_arch.add_argument("--out-dir", default="artifacts/archive")
    p_arch.add_argument("--allow-archival-fallback", action="store_true")
    p_arch.add_argument("--max-clips", type=int, default=None)
    p_arch.add_argument("--keep-clips", action="store_true")

    p_assem = sub.add_parser("assemble-single", help="Losslessly concatenate archive parts into one master MP4")
    p_assem.add_argument("--manifest", required=True)
    p_assem.add_argument("--out", default="artifacts/archive/powerball_archive_full.mp4")

    p_ana = sub.add_parser("analyze-video", help="Run frame-by-frame CV + OCR + audio analyzer on a video or directory")
    p_ana.add_argument("--input", required=True, help="MP4 path or directory of MP4 files")
    p_ana.add_argument("--draws", default=None, help="Optional draws_canonical.json for cross-check")
    p_ana.add_argument("--out", default="artifacts/features/features.jsonl")

    p_sim = sub.add_parser("simulate-draw", help="Run Astra-style multi-hypothesis 3D physics + audio particle filter")
    p_sim.add_argument("--video", default=None, help="Optional draw video to extract empirical audio envelope")
    p_sim.add_argument("--mode", choices=["gravity_mix", "air_mix"], default=None)
    p_sim.add_argument("--n-balls", type=int, default=69)
    p_sim.add_argument("--duration", type=float, default=1.5)
    p_sim.add_argument("--out", default="artifacts/reports/physics_sim.json")

    p_bt = sub.add_parser("backtest", help="Run walk-forward backtest over historical draws")
    p_bt.add_argument("--draws", required=True)
    p_bt.add_argument("--features", default=None)
    p_bt.add_argument("--out", default="artifacts/reports/backtest.json")

    p_fc = sub.add_parser("forecast", help="Run audit + backtest + Golden Set forecast report")
    p_fc.add_argument("--draws", required=True)
    p_fc.add_argument("--features", default=None)
    p_fc.add_argument("--out-dir", default="artifacts/reports")

    p_demo = sub.add_parser("synth-demo", help="Generate synthetic draw video and run CV + Physics + Forecast demo")
    p_demo.add_argument("--out-dir", default="artifacts/demo")

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    cfg = load_config(args.config)
    seed_everything(int(cfg["seed"]))

    if args.command == "fetch-data":
        ny = fetch_ny_draws(cfg)
        tx = fetch_tx_draws(cfg)
        records = reconcile_and_build_draws(ny, tx, cfg)
        paths = save_canonical_draws(records, args.out_dir)
        print(json.dumps({"total_draws": len(records), "first": records[0].draw_date, "last": records[-1].draw_date, "paths": paths}, indent=2))
        return 0

    if args.command == "discover-videos":
        draws = load_canonical_draws(args.draws)
        entries = list_youtube_channel_videos(cfg["sources"]["youtube_channel_url"], max_items=args.max_channel_items)
        site_map = None
        if args.site_map and Path(args.site_map).exists():
            site_map = json.loads(Path(args.site_map).read_text(encoding="utf-8"))
        payload = match_videos_to_draws(
            draws,
            entries,
            min_dur=float(cfg["archive"]["min_duration_sec"]),
            max_dur=float(cfg["archive"]["max_duration_sec"]),
            site_supplement_map=site_map,
            use_archive_fallback=args.archive_fallback,
            archive_url=cfg["sources"]["internet_archive_search_url"],
        )
        out_p = save_video_catalog(payload, args.out)
        print(json.dumps({"catalog_path": str(out_p), "matched": payload["matched_count"], "missing": payload["missing_count"]}, indent=2))
        return 0

    if args.command == "build-archive":
        cat = json.loads(Path(args.catalog).read_text(encoding="utf-8"))
        entries = cat["catalog"] if isinstance(cat, dict) else cat
        manifest = build_sharded_archive(
            entries,
            out_dir=args.out_dir,
            cfg=cfg,
            allow_archival_fallback=args.allow_archival_fallback,
            max_clips=args.max_clips,
            keep_normalized_clips=args.keep_clips,
        )
        print(json.dumps({"total_draws": manifest["total_draws"], "parts": len(manifest["parts"]), "skipped": manifest["skipped_count"]}, indent=2))
        return 0

    if args.command == "assemble-single":
        res = assemble_single_archive(args.manifest, args.out)
        print(json.dumps(res, indent=2))
        return 0

    if args.command == "analyze-video":
        in_path = Path(args.input)
        draw_lookup = {}
        if args.draws:
            for d in load_canonical_draws(args.draws):
                draw_lookup[d.draw_date] = {
                    "whites_sorted": d.whites_sorted,
                    "whites_drawn_order": d.whites_drawn_order,
                    "red_ball": d.red_ball,
                }
        if in_path.is_dir():
            vids = sorted(in_path.glob("*.mp4"))
            res = analyze_video_batch(vids, args.out, cfg, draw_lookup=draw_lookup)
            print(json.dumps({"analyzed_count": len(res), "out": args.out}, indent=2))
        else:
            res = analyze_draw_video(in_path, cfg=cfg)
            Path(args.out).parent.mkdir(parents=True, exist_ok=True)
            Path(args.out).write_text(json.dumps(res, indent=2), encoding="utf-8")
            print(json.dumps({"detected_whites_order": res["detected_whites_order"], "detected_red": res["detected_red"]}, indent=2))
        return 0

    if args.command == "simulate-draw":
        if args.mode:
            cfg["physics"]["mode"] = args.mode
        obs_env = None
        if args.video:
            aud = extract_audio_envelope(Path(args.video))
            if aud["audio_available"]:
                obs_env = np.asarray(aud["envelope"], dtype=np.float64)
        res = run_particle_filter_inference(
            n_balls=args.n_balls,
            duration_sec=args.duration,
            cfg=cfg,
            seed=int(cfg["seed"]),
            observed_audio_envelope=obs_env,
        )
        out_p = Path(args.out)
        out_p.parent.mkdir(parents=True, exist_ok=True)
        out_p.write_text(json.dumps(res, indent=2), encoding="utf-8")
        print(json.dumps({"mode": res["mode"], "ess": res["effective_sample_size"], "top5": res["top_candidates"][:5]}, indent=2))
        return 0

    if args.command == "backtest":
        draws = load_canonical_draws(args.draws)
        feat = Path(args.features) if args.features else None
        res = run_walk_forward_backtest(draws, cfg, features_jsonl=feat)
        out_p = Path(args.out)
        out_p.parent.mkdir(parents=True, exist_ok=True)
        out_p.write_text(json.dumps(res, indent=2), encoding="utf-8")
        print(json.dumps({"honesty_verdict": res["honesty_verdict"], "evaluated_draws": res["evaluated_draws"]}, indent=2))
        return 0

    if args.command == "forecast":
        draws = load_canonical_draws(args.draws)
        feat = Path(args.features) if args.features else None
        rep = generate_golden_set_forecast(draws, cfg, features_jsonl=feat, out_dir=args.out_dir)
        print(json.dumps({"golden_set": rep["golden_set"], "honesty_statement": rep["honesty_statement"]}, indent=2))
        return 0

    if args.command == "synth-demo":
        od = Path(args.out_dir)
        od.mkdir(parents=True, exist_ok=True)
        synth_mp4 = od / "synthetic_draw.mp4"
        synth_meta = generate_synthetic_draw_video(synth_mp4)
        cv_res = analyze_draw_video(
            synth_mp4,
            cfg=cfg,
            official_whites=sorted(synth_meta["target_whites_order"]),
            official_drawn_order=synth_meta["target_whites_order"],
            official_red=synth_meta["target_red"],
        )
        aud = extract_audio_envelope(synth_mp4)
        obs_env = np.asarray(aud["envelope"][:150], dtype=np.float64) if aud["audio_available"] else None
        phys_res = run_particle_filter_inference(
            n_balls=69,
            duration_sec=1.2,
            cfg={**cfg, "physics": {**cfg["physics"], "num_particles": 80}},
            seed=int(cfg["seed"]),
            observed_audio_envelope=obs_env,
        )
        summary = {"synthetic_truth": synth_meta, "cv_result": cv_res, "physics_top5": phys_res["top_candidates"][:5]}
        (od / "demo_summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
        print(json.dumps({"cv_cross_check": cv_res["cross_check"], "physics_top5": phys_res["top_candidates"][:5]}, indent=2))
        return 0

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
