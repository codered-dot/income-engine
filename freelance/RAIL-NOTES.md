# RAIL-Q2 notes

Standing record for the freelance send rail. Private message text and credentials never go here.

## Standing law from Master — 2026-12-17 15:20 Berlin (14:20 UTC)

Every sub-agent must check the skills it needs from GitHub and elsewhere and reverse-engineer them to be perfect for itself, so nothing is impossible.

- Downloading ready-made skills is forbidden for security reasons.
- Every tool a sub-agent needs (scrapers, tools) it must build itself.

### How this rail follows the law (Round 5, 2026-12-17)

- No ready-made skill, scraper, library or tool was downloaded in Round 5. No sub-agents were spawned.
- RAIL-Q2 read the live hire page (`https://hire.codered-engine.workers.dev/`) and the committed snapshot (`migrate/snapshot/hire/index.html`) directly, then fixed `freelance/agent/test/stage8.test.mjs` to assert the proof links the page really carries today.
- Reply checking used only the rail's own code in this repo: `freelance/agent/reply-check.mjs`, `freelance/agent/lib/imap.mjs` and the public dev.to API. Gmail was read through the connected Gmail integration and recorded in `freelance/sent/gmail-reply-attestation.json`.
- All repeatable checks and helpers stay self-built in the repo. No downloaded skill is imported.

### How this round follows the law (Round 16, 2026-12-17)

- No ready-made skill, scraper, library or tool was downloaded. No sub-agents were spawned.
- MandateScope discovery used only self-built repo tools: `scripts/publish-devto.mjs` (dev.to API, exact-text SHA-256 check, canonical URL), `scripts/indexnow-submit.mjs` (one real POST per sitemap URL), `migrate/build.mjs` for the `/mandatescope/` page, and the repo's own `mandatescope` tests and CLI.
- The dev.to publisher was extended in-repo to send an optional `canonical_url`; no library was added.
- The launch README, launch copy, page and waiting list were written from the repo's own spec (`mandatescope/spec/mandate-scope-1.md`), conformance vectors, CLI demo output and tests.
- x402 stayed closed: no payment, no wallet, no spend.

## Round 5 facts (2026-12-17T15:06:10Z)

- `freelance-inbox` run 50063290644 (head `97fd642510b208b16f2ebc0ee1bd7c63830ad98a`) failed at step 6 on the stale stage8 assertion; steps 7-9 (ingest, D05 reply watch, reply check) were skipped.
- Test fixed; local suite: 94 tests, 94 pass, 0 fail.
- Direct reply check: Gmail 0 of 4 sent messages replied (E01, E02, E01-FU1, E02-FU1); dev.to article 5288042: 0 comments, 0 reactions; D05 freelancermap reply state unknown (cookie spent, independent, needsHuman).
- No real client reply exists. No next answer was drafted, no bid, no spend.
- Gmail attestation refreshed to 2026-12-17T15:06:10.000Z, valid until 2026-12-18T15:06:10.000Z (24 h).
