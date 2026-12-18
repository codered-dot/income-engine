# Quantum Draw Analyzer (`quantum-draw/`)

Open-source, CPU-only, zero-budget research system for frame-by-frame video physics reconstruction, collision-audio alignment, and statistically calibrated next-draw auditing of US Powerball (`5/69 + 1/26`, beginning `2015-10-07`).

## Ethical & Statistical Honesty Commitment
This project never fabricates predictive certainty. Powerball uses audited Smartplay Halogen / Halogen II gravity-mix draw machines with randomly rotated machines and ball sets. Every forecast is benchmarked via strict walk-forward cross-validation against uniform random expectation and trivial baselines. If no statistically significant edge exists (`p >= 0.05` or worse out-of-sample log-loss than uniform chance), the system explicitly states so.

## Quickstart (Local or CI)
```bash
cd quantum-draw
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

# 1. Run tests + synthetic Astra-style physics demo
pytest -v
node --test tests/test_orchestrator.mjs

# 2. Fetch and verify official rule history + draw archive (2015-10-07 -> latest)
python -m qd.cli fetch-data --out-dir artifacts/data

# 3. Discover videos and build <=1.8 GiB sharded archive (or single local file)
python -m qd.cli discover-videos --draws artifacts/data/draws_canonical.json --out artifacts/data/video_catalog.json
python -m qd.cli build-archive --catalog artifacts/data/video_catalog.json --out-dir artifacts/archive --allow-archival-fallback

# 4. Run frame-by-frame CV + OCR + audio extraction on clips or synthetic video
python -m qd.cli synth-demo --out-dir artifacts/demo

# 5. Walk-forward backtest + next-draw Golden Set report
python -m qd.cli backtest --draws artifacts/data/draws_canonical.json --out-dir artifacts/reports
python -m qd.cli forecast --draws artifacts/data/draws_canonical.json --out-dir artifacts/reports
```

## GitHub Actions Sharded Execution
Standard `ubuntu-latest` runners have 14 GB free SSD and GitHub Releases cap assets at 2 GiB. Use `.github/workflows/quantum-draw-archive-shard.yml` to process year-shards in parallel (`<= 1.8 GiB` parts) and upload to a GitHub Release tag, then download and merge manifests locally or in a final report job.
