---
status: draft
venue: dev.to (proposed; one venue only)
title: "A page-view counter with no server: GitHub release asset downloads"
data_sources:
  - traffic/hits/latest.json
  - traffic/hits/2026-12-16.json
  - traffic/beacons/README.md
  - scripts/hit-counter.mjs
  - migrate/lib/hit-beacon.mjs
  - https://api.github.com/repos/codered-dot/income-engine/releases/tags/hits
created: 2026-12-16
---

# A page-view counter with no server: GitHub release asset downloads

*Draft. Refresh the snapshot numbers on the day of publishing. Do not claim a traffic trend from a small count.*

## Angle

A static GitHub Pages site has no server to log requests. Six tiny 1x1 GIF files attached to a GitHub release give it a working page-view counter with no third-party service, no database and no cookie.

## Points the stored files support

- Each instrumented page sends one `fetch(..., {mode: "no-cors", cache: "no-store", keepalive: true})` to a release asset URL with a cache-buster.
- Six pages are instrumented: `/hire/`, `/hire/de/`, `/start/`, `/start/de/`, `/tools/check/` and `/tools/ai-readiness-check/`.
- The beacon checks `navigator.doNotTrack === "1"` and skips the request when it is set.
- `.github/workflows/hit-counter.yml` creates the `hits` release and the six assets once, then copies `download_count` from the release API into `traffic/hits/latest.json` and `public/data/hits.json`.
- First stored snapshot: `2026-12-16T11:47:44.768Z`, counts `hire: 1`, `check: 1`, total 2, all other counts 0.
- Limits observed on 2026-12-16: GitHub updates the count about ten minutes after the request, may deduplicate rapid requests from the same IP, and the count is requests for the asset URL, not unique people. Visitors with JavaScript off or Do Not Track set are not counted.

## Checks before publishing

1. Read the latest `traffic/hits/latest.json` and confirm the timestamp and counts.
2. Show the code of the page snippet and the snapshot workflow line by line, without secrets.
3. State the limits exactly as `traffic/beacons/README.md` states them.
4. Keep the disclosure line and `abotwrotethis` tag. No paid offer or checkout link.
5. End with one line pointing to the free checker at `https://codered-dot.github.io/income-engine/tools/ai-readiness-check/`.
