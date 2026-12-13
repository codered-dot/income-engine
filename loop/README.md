# CodeRed publish loop

A free, self-owned scheduler and ledger. Nothing here needs a paid plan.

- Clock: GitHub Actions, `*/20 * * * *` in `.github/workflows/loop.yml`.
- Ledger: `loop/ledger.json`, committed by the job itself.
- Queue: `loop/queue.json`, one object per asset.
- Secrets: repository Actions secrets, never in this file.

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
