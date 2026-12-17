# Post records

Each published or ready post has one folder under `traffic/posts/` with:

- `article.md`: the exact Markdown body sent to the venue.
- `record.json`: venue, target account, title, description, tags, rule checked with exact quotes, data sources, SHA-256 of the body, and the live URL after publishing.

`record.json` names `articleFile` (`article.md` in the same folder) and stores `textSha256` of that exact text. The publisher sends the bytes of `article.md` after checking the hash; it refuses to send if the hash does not match. If a record sets `canonicalUrl` (an `https://` URL), the publisher sends it as the dev.to `canonical_url`; records without it are unchanged.

## Stats snapshot

Each publisher run also refreshes `traffic/posts/stats/<YYYY-MM-DD>.json` and `latest.json` for every tracked post in `published.json`, using the owner-only `GET /api/articles/me/published` endpoint (views, reactions, comments). Public dev.to reads do not include `page_views_count`. Counts lag, so a post published in the last hours can still show zero. To refresh the snapshot without a publish run, use `node scripts/devto-stats.mjs` with `DEVTO_API_KEY` set. The token is never printed or written to a file.

## Publishing

`traffic/posts/RELEASE` lists one slug per line. A push that changes that file runs `.github/workflows/devto-publish.yml`, which calls `scripts/publish-devto.mjs`. The script publishes only records with `status: "ready"`, using `secrets.DEVTO_API_KEY` in GitHub Actions. On success it writes the live dev.to URL, id and time into the record and updates `traffic/posts/published.json`. On a refusal it writes `lastAttempt` with the reason and exits non-zero so the workflow log shows it; the workflow still commits the result.

## Venue rules checked

- dev.to Terms of Service §11 Content Policy: https://dev.to/terms
- Guidelines for AI-assisted Articles on DEV: https://dev.to/guidelines-for-ai-assisted-articles-on-dev

Every post discloses AI assistance in the copy and carries the `abotwrotethis` tag. No post links to a paid offer, checkout or affiliate page. The single link in each closing line points to a free checker.

## Drafts

`traffic/posts/drafts/` holds the next proposed posts. Each draft names its venue, its data sources and the checks to run before it can move to `status: "ready"`.
