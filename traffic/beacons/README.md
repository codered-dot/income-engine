# Hit counter beacons

Seven 1x1 GIF files. Each file is attached once to the GitHub release tagged `hits` by `.github/workflows/hit-counter.yml`. A page load on the matching money page or checker fetches the asset URL with `fetch(..., {mode: "no-cors"})`; GitHub increments the asset's `download_count`. `hire-cta.gif` counts a click on a Stripe checkout button (an `a[data-hit-cta]` link) on `/hire/` or `/hire/de/`. The workflow copies the counts into `traffic/hits/latest.json` and `public/data/hits.json`.

No cookie, IP address, user agent or referrer is stored. The beacon script is in `migrate/lib/hit-beacon.mjs`.

Limits, observed on 2026-12-16: GitHub updates the count about ten minutes after the request, not at once. It may deduplicate rapid requests from the same IP. The count is requests for the beacon URL, not unique people, and a visitor with JavaScript off is not counted. Browsers with Do Not Track set to 1 skip the beacon.

| Asset | Page |
| --- | --- |
| `hire.gif` | `/hire/` |
| `hire-de.gif` | `/hire/de/` |
| `hire-cta.gif` | click on a Stripe checkout button on `/hire/` or `/hire/de/` |
| `start.gif` | `/start/` |
| `start-de.gif` | `/start/de/` |
| `check.gif` | `/tools/check/` |
| `ai-readiness-check.gif` | `/tools/ai-readiness-check/` |
