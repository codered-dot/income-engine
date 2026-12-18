# ep_real_go_check — Real-Pool Dry Run Report

- Date: 2026-12-18
- Episode: `ep_real_go_check`
- Status: `COMPLETED` (`os/state/fsm-checkpoint.json`)
- GitHub Actions run: `50376330236` (`auto.yml`, head `830b960`)
- Real pool: `real_pool_verified: true`, `dry_run_fixture_mode: false`
- HOLD: publishing OFF; `execute_live=false`, `allow_live_publish=false`, `enable_browser_publish=false`. No video was published, no published video or ledger row was deleted or replaced.

## 1. Applied changes

- Harvested and persisted the verified CC pool to `stream/pools/cc-verified-pool.json` and `PROVENANCE_REGISTRY.jsonl`; reconciled release asset SHAs; removed NASA-source clips from non-ISS topics and patched the NASA source filter to include `images.nasa.gov` in topic-match text.
- Re-harvested `spacex-launch` through Internet Archive because Wikimedia asset downloads fail from GitHub Actions.
- Render fixes in `stream/v3-edit-runner.mjs`:
  - Normalized segments to CFR/SAR; cut each segment to `cut.duration_s`.
  - Built the lossless FFV1 VMAF reference in a separate ffmpeg command.
  - Used `-stream_loop -1` to fill 576 s long cuts from ~12 s real CC clips.
  - Strengthened AAC-safe loudness normalization to 3 stages with `TP=-2.0`, `alimiter limit=0.60`.
  - Raised long-master video bitrate target to 10.5 Mbps (minimum 9 Mbps).
- Gate verification fixes in `scripts/gates/verify-pipeline-v3.mjs`: capture ffmpeg `showinfo` and `ebur128` output from stderr through `spawnSync`, parse the loudness summary.
- Previously verified locally: `CI=true PATH=/tmp/bin:$PATH npm test` -> 419 tests, 373 pass, 0 fail, 46 skipped; listed node tests and `python3 -m unittest -v tests.test_video_metrics_cli` passed. CI step 6 tests passed again in this run.

## 2. Pool counts per topic

Pool total: **252 clips** (`stream/pools/cc-verified-pool.json`); registry rows: **339** (`PROVENANCE_REGISTRY.jsonl`).

| Topic | Clips |
|---|---:|
| `iss-earth-4k` | 39 |
| `chess` | 43 |
| `spacex-launch` | 40 |
| `minecraft` | 48 |
| `sim-racing` | 3 |
| `unclassified` | 79 |

`sim-racing` has only 3 clips and is not used for this episode. Platform topics: YouTube = `chess`, TikTok = `iss-earth-4k`, Rumble = `minecraft`, Odysee = `spacex-launch`.

## 3. Gate results

- `04-pre-render-gates.json`: **6 / 6 pass**, `real_pool_verified: true`, `dry_run_fixture_mode: false`.
- `05-pre-publish-proof.json`: **11 / 11 pass**, `all_pass: true`, `real_pool_verified: true`.
- G1 schema/fresh sources, G2 counts/independence/dHash, G3 broadcasters, G11 topic coherence, G4 anti-template rotation, G5 captions/chapters/hooks, G6 duration/bitrate, G7 hook scene cuts, G8 loudness/true peak + VMAF/speech, G9, G10 thumbnails all pass.
- Cuts: 144 total (4 platforms × 12 short + 24 long), 0 `dry_*` clips, 144 unique clip IDs, 0 shared clips across platforms.

### Per-platform rendered metrics (real media)

| Platform | Short duration (s) | Short bitrate (bps) | Short VMAF | Short speech max | Long duration (s) | Long bitrate (bps) | Long VMAF | Long speech max |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| YouTube | 40.186 | 6,569,110 | 95.860 | 0.0040 | 576.100 | 9,027,943 | 97.389 | 0.0040 |
| TikTok | 40.279 | 6,367,659 | 95.144 | 0.0001 | 576.102 | 10,145,190 | 97.350 | 0.0014 |
| Rumble | 40.272 | 6,195,625 | 94.802 | 0.0017 | 576.033 | 10,330,302 | 96.996 | 0.0014 |
| Odysee | 40.298 | 6,556,725 | 94.405 | 0.0017 | 576.222 | 10,673,229 | 96.705 | 0.0027 |

All thresholds pass: VMAF >= 88, `speech_prob_max < 0.05` (Silero VAD v6.3 ONNX, real run), short 1080×1920, long 1920×1080.

## 4. Sample locations

- Committed short samples and all 8 thumbnails: `os/state/runs/ep_real_go_check/samples/`
  - `youtube_short.mp4`, `tiktok_short.mp4`, `rumble_short.mp4`, `odysee_short.mp4`
  - `thumb-youtube-short.jpg`, `thumb-youtube-long.jpg`, `thumb-tiktok-short.jpg`, `thumb-tiktok-long.jpg`, `thumb-rumble-short.jpg`, `thumb-rumble-long.jpg`, `thumb-odysee-short.jpg`, `thumb-odysee-long.jpg`
- Full long masters (each exceeds GitHub's 100 MB repository file limit, so they are release assets):
  - https://github.com/codered-dot/income-engine/releases/download/ep-real-go-check-2026-12-18/youtube_long.mp4
  - https://github.com/codered-dot/income-engine/releases/download/ep-real-go-check-2026-12-18/tiktok_long.mp4
  - https://github.com/codered-dot/income-engine/releases/download/ep-real-go-check-2026-12-18/rumble_long.mp4
  - https://github.com/codered-dot/income-engine/releases/download/ep-real-go-check-2026-12-18/odysee_long.mp4
- Full run diagnostics artifact (all rendered media, references, thumbnails, metrics, logs):
  - Run: https://github.com/codered-dot/income-engine/actions/runs/50376330236
  - Artifact: `codered-run-diagnostics`, ID `17265942106`, size 3,022,772,716 bytes (retention limited by GitHub).

Other committed run artifacts: `render-plan.json`, `prompt-pack-request.json`, `pool.json`, `pool/cuts.json`, `cut-*.json`, `caption-plan.json`, `chapter-plan.json`, `hook-cuts.json`, `virality-briefing.json`, `video-metrics*.json`, `04-pre-render-gates.json`, `05-pre-publish-proof.json`.

## 5. Blockers and limitations

- Long masters are 576 s at 9–10.7 Mbps; each is larger than GitHub's 100 MB file limit. They are stored as release assets and in the Actions artifact, not committed to git. Short samples and thumbnails are committed.
- `sim-racing` has only 3 verified clips in the pool (insufficient for a 36-clip platform allocation); it is not used in this episode.
- Nothing was published; HOLD remains active.
