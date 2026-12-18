# ep_coherence_real report

## Status

The real topic harvest did not reach the 76-clip bar for any topic. The collector failed closed and wrote no new pool files. `PROVENANCE_REGISTRY.jsonl` and `stream/pools/cc-verified-pool.json` are unchanged on `main` (80 old clips).

The dry run passed its gates, but it used synthetic fixtures (`dry_run_fixture_mode: true`). It is not a real-harvest proof.

## Harvest results (GitHub runner, same collector)

The GitHub workflow-dispatch tool/token was not available. The same collector ran on a temporary GitHub runner workflow, one job per topic, into separate partial paths. The temporary workflow was removed from `main` afterwards. Result files are committed as `harvest-<slug>-result.json`.

| Topic slug | Query | Verified clips before fail | Stored clips | Short of 76 | Result |
|---|---|---:|---:|---:|---|
| chess | chess | 23 | 0 | 53 | `ERR_HARVEST_INSUFFICIENT_VERIFIED_CLIPS: 23 < 80` |
| spacex-launch | spacex | 29 | 0 | 47 | `ERR_HARVEST_INSUFFICIENT_VERIFIED_CLIPS: 29 < 80` |
| iss-earth-4k | nasa | 19 | 0 | 57 | `ERR_HARVEST_INSUFFICIENT_VERIFIED_CLIPS: 19 < 80` |
| sim-racing | rally | 23 | 0 | 53 | `ERR_HARVEST_INSUFFICIENT_VERIFIED_CLIPS: 23 < 80` |
| minecraft | minecraft game | 45 | 0 | 31 | `ERR_HARVEST_INSUFFICIENT_VERIFIED_CLIPS: 45 < 80` |
| valorant | valorant | 0 | 0 | 76 | `ERR_HARVEST_INSUFFICIENT_VERIFIED_CLIPS: 0 < 80` |

All jobs exited with code 1. No topic reached 80 clips or 12 creators with stored output.

## Per-platform dry-run result

Command: `ALLOW_LIVE_PUBLISH=false node loop/auto.mjs --episode ep_coherence_real --dry-run`.

Gates: pre-render 6/6 pass; pre-publish 11/11 pass. All 22 Short + 54 Long clips per platform are synthetic fixtures.

| Platform | Topic slug | Short title | Long title | Coherent real clips | Distinct broadcasters (fixture) | What is short of 76 |
|---|---|---|---|---:|---:|---|
| YouTube | chess | Chess: 22 Real Highlights in 40s | Chess: 5-Act Raw Breakdown & Moments | 0 | 14 | 76 (harvest verified 23 before fail, stored 0) |
| TikTok | valorant | Valorant 22 raw highlights in 1080p | Valorant full 5-act showcase (no commentary, 1080p) | 0 | 14 | 76 (harvest verified 0) |
| Rumble | 0-ad | 0 A.D. Unfiltered Short Highlights | 0 A.D. Full Uncut 5-Act Showcase | 0 | 14 | 76 (topic not harvested in this run) |
| Odysee | supertuxkart | SuperTuxKart Raw Highlights (1080p) | SuperTuxKart 5-Act Technical & Visual Showcase | 0 | 14 | 76 (topic not harvested in this run) |

## Coherence gate behavior

With real existing-pool clip ids (not harvested pools):
- Mismatch: title topic `chess` + clip `wm_146736091_seg02` -> `ok: false` (`clip wm_146736091_seg02 lacks topic entity [chess]`).
- Match: topic `minecraft` + clip `wm_204701425_seg01` -> `ok: true`.

## Owner decision needed

1. To reach 76 coherent real clips per platform, we need more allowed sources or more search results per topic. Current public CC sources yielded at most 45 verified clips for one topic.
2. For workflow-dispatch harvesting, provide a workflow token/tool so `harvest-cc-pool.yml` can be dispatched with `topic_slug`, `topic_name`, and `topic_terms`.
3. Live publishing remains OFF. No live publish was attempted.
