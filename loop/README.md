# CodeRed publish loop

A free, self-owned scheduler and ledger. Nothing here needs a paid plan.

- Clock: GitHub Actions, `*/20 * * * *` in `.github/workflows/loop.yml`.
- Ledger: `loop/ledger.json`, committed by the job itself.
- Queue: `loop/queue.json`, one object per asset.
- Secrets: repository Actions secrets, never in this file.

## Hard rule: one episode per rolling 24 hours

The safe ceiling is ONE episode per day: 1 Short + 1 Long per platform = 10 links/day.
The gate is `loop/episode-window.mjs`. State lives in `loop/episode-window.json`;
every refusal is appended to `loop/refusal-log.jsonl` with the reason.

- While a window is active, no second episode starts: `auto.mjs` forces the active
  owner and refuses an explicit different episode.
- `broadcast.mjs` re-checks the gate and the per-platform blocker before upload.
- The 20/30-minute schedule is only catch-up/retry for the day's one episode. It is
  never a release valve for more volume.

## Real numbers: `loop/perf.mjs`

Every 30 minutes (`perf.yml`) measures all published links:

- YouTube: OAuth `videos.list` statistics (`youtube.readonly`), with a public
  watch-page fallback. OAuth errors are kept in the record.
- Odysee: `ODYSEE_AUTH_TOKEN` via `file/view_count`, with a public page/API fallback.
- TikTok: embedded public page statistics, with Playwright fallback.
- Rumble: public watch page through Playwright with saved cookies when needed.
- A value that cannot be read stays `unknown` with the exact reason. No number is
  invented.

## Learning layer: playbooks

`loop/playbook.mjs` records a per-platform Gamma-Poisson empirical-Bayes bandit over
four choices: title formula, hashtag set, thumbnail variant and publish hour band.
It is seeded from `loop/perf.json`; only `status: "ok"` integer views are used,
normalised by age as views per hour. Posteriors use
`(1 + views) / (24 + exposure_hours)` so a variant with little exposure keeps the
prior and does not win from one lucky early view.

After each perf check, `loop/playbooks/<platform>.json` is updated with the measured
values, the preferred variant and a one-line reason. The publisher reads those files
in `loop/platform-meta.mjs`, generates thumbnail variants in `loop/thumbnails.mjs`,
withholds a new episode until the preferred UTC hour slot in `loop/broadcast.mjs`,
and records the metadata it actually used in `loop/published-meta.json`.

## Gate before the first publish

An item is published only when all three hold:

1. `status` is `ready`.
2. `licences` is `cleared`, with the complete credit block inside `description`.
3. Its `sha256` is not already in the ledger for that platform.

## Run it by hand

Actions -> publish loop -> Run workflow. The manual run defaults to `dry_run: true`,
which builds the whole request and stops before the upload.

## Add a platform

Add one adapter function in `loop/publish.mjs` and one entry in `adapters`.
The loop never retries a platform it already published for the same hash.
