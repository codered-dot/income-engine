# Freelance agent — Stage 10 multi-channel manual-safe send rail

Reads legal job feeds, dedupes against the ledger, scores fit, prices the work in the listing currency, applies caps, drafts proposals, reviews each draft like a human and sends every good draft through a legal logged-in path. The optional logged-in freelancermap.de project search and application form use the owner's own session cookie from the `FREELANCERMAP_COOKIE` secret. The agent never logs in, never creates accounts, never buys credits and never uses a cold email, scraper or bot against a platform that forbids one. Session secret names and refresh steps are in [`SESSION_SECRETS.md`](SESSION_SECRETS.md).

## Stage 10: channels checked, manual-safe queue

Policy checks on 2026-12-16 (full text in `lib/send.mjs` and `freelance/channels/2026-12-16.json`):

- **freelancermap.de** — proven send D05 exists; `FREELANCERMAP_COOKIE` is stored; still capped at 1/day, 3/week, 10/month.
- **Freelancer.com** (`alirezaarmon`) — User Agreement §33 bans robot/spider/scraper/automated access including the API without written permission. No automation, no session stored. Exact send for the live listing is queued as D06: `freelance/sent/queue/2026-12-16-D06.json` + `.txt`.
- **PeoplePerHour** — Terms of Website Use bans crawling/spidering/scraping and auto-responder spam; no proposal API, 15 free credits/month. One human-reviewed proposal in the logged-in form may be legal, but the owner could not sign in on 2026-12-16, so no session or secret was stored. The public feed had no active fitting live listing (the one recent relevant project was Paused), so PeoplePerHour is manual-only for a human hand until sign-in; record any future send like D05.
- **Twine** — help article bans any third-party AI agent, bot or script, including searching/browsing, drafting/sending and logging in; permanent suspension. No automation, no login, no session. Current feed had no fitting live listing, so none was forced.
- **Upwork** — account exists; unauthorized bots/scripts/browser automation are banned and approved MCP still needs explicit human confirmation. Exact send for a fitting live listing is queued as D07: `freelance/sent/queue/2026-12-16-D07.json` + `.txt`.
- **Malt** — no Gmail evidence of an account, no public listings (direct matchmaking), and General Terms §10.2 bans scraping/bots. Blocked until Master confirms the account and a client invitation exists.

The queue works like a sent-folder parallel record: every queued draft passes `reviewDraftForSend`, gets exact text, SHA-256, rule name/URL/quote, listing URL and send instructions, and stays `awaiting_human_hand` in `today.json` and `/inbox/`. `sendFunnel.sentByPlatform` and `queuedByPlatform` show both counts. The rail never turns a queued draft into a sent one without platform confirmation. D05 reply watch: `freelance/agent/reply-watch.mjs` runs on every scheduled pass with `FREELANCERMAP_COOKIE` and updates `freelance/sent/2026-12-16-D05-reply-check.json` (`replied: false` on the last check). When a client reply arrives, it records the reply and marks D05 replied once; the human answer must go out in German within the day, quoting the €299 Middle package. Private client message text is not committed.

The human-style gate and the rail sit before every send:

- **Fit and human review** (`lib/send-review.mjs`) refuses machine-made drafts, wrong-language replies, stack/scope mismatches and off-topic payment links with an explicit code and reason.
- **Legal send path** (`lib/send.mjs`) sends only where a logged-in form path exists and the platform rules allow it. Today that is freelancermap.de (`/api/projects/apply`), with the account's own 10 applications/month and the rail's 1/day, 3/week self-cap. Freelancer.com, Twine and Upwork ban automated sending/access, so the rail writes a manual-safe queue record with the rule instead of automating or pretending to send; PeoplePerHour waits for a guided owner sign-in and otherwise queues the send.
- **Manual-safe queue** (`freelance/sent/queue/`) stores the exact text, SHA-256, rule name/URL/quote, listing URL and human send instructions for drafts whose platform forbids automation. These records never count as sent.
- **Sent folder first** (`freelance/sent/`) stores one JSON record plus the exact `.txt` text per confirmed send. A draft already in the folder, already queued, or already marked sent can never be sent again. Confirmed proposals are locked: never edit or delete them; corrections go in the next message.
- **Failures** (`freelance/sent/failures/YYYY-MM-DD.jsonl`) record platform, listing URL, draft id, error, reason, public-page screenshot text and platform response where one exists. Nothing is marked sent without platform confirmation.
- **Honest conversion** — `outcomes` keeps `new`, `sent`, `replied`, `won`, `lost`, win rate and revenue won in EUR. `sendFunnel` and the per-source yield table show eligible, drafted, refused and confirmed-sent counts honestly.

## Layout

- `config/platforms.mjs` — platform rules and caps. `livePlatformEntry` marks freelancermap as the only live source with a legal logged-in send channel; the rest stay manual-only until a legal session path is configured.
- `config/sources.mjs` — legal sources with request budgets, cache TTL, attribution/terms notes and draft caps. `freelancermap` uses the logged-in project search when `FREELANCERMAP_COOKIE` is set and falls back to the public page without it. Stage 10 uses 20 exact-service German queries, raises the detail limit to 12 and the request budget to 24/run and 72/day; `lib/scorer.mjs` also rejects paid-ads and cold-email-outreach roles so wrong fits stay out. Upwork stays out of live feeds: no legal login-free route, manual queue only.
- `config/services.mjs` — 13 services, each with three tiers and floors.
- `lib/ledger.mjs` — JSONL ledger in `state/` and outcome marks. Dedupe checks URL, content hash and title against the live ledger and the Stage 2 seed ledger.
- `lib/live-ingest.mjs` — adapters/parsers for the public feeds and the logged-in freelancermap search/detail pages.
- `lib/caps.mjs` — draft caps, daily/weekly/monthly limits, minimum spacing and platform restrictions.
- `lib/scorer.mjs`, `lib/pricer.mjs`, `lib/proposal.mjs` — fit scoring, tier/currency pricing and natural first-person proposal generation/checking.
- `lib/send-review.mjs` — Stage 9 human-style review before any send.
- `lib/send.mjs` — Stage 9 send rail: sent-folder dedupe, caps, cookie/session resolution, freelancermap preflight and form POST, independent page/inbox confirmation, record writing, failure logging and outcome marking.
- `lib/compliance.mjs` — draft gate and live-send guard.
- `lib/digest.mjs`, `lib/outcomes.mjs` — conversion counts, win rate, revenue in EUR and the inbox digest.
- `lib/draft-policy.mjs` — best-scored first and the hard cap of 5 drafts per UTC day.
- `run-live.mjs` — fetch, dedupe, quality gate, score, price, gate, cap, draft, preserve locked sent drafts, write `today.json` and the run summary. It paves the way for 5 good proposals per run (`SEND_TARGET_DAILY = 5`).
- `cli.mjs` — `mark` outcome CLI and `send` rail CLI.
- `data/dry-run-jobs.json` — 20 real public jobs collected 2026-12-16.

## Live run

```bash
cd freelance/agent
node run-live.mjs --now 2026-12-16T08:16:37.000Z
node cli.mjs send --now 2026-12-16T09:52:12Z
```

- Per-source request budgets are enforced before each fetch and again per day from `actions.jsonl`.
- Raw responses are cached for the source TTL (30-60 minutes); a cache hit does not spend the request budget.
- One pass uses a fresh random delay of 5-10 minutes and stores `nextPassAt`. A second pass before `nextPassAt` is refused with `rhythm_wait` unless `--force-rhythm` is passed.
- A lead is skipped if the URL, content hash or normalized title/company is already in the ledger.
- A draft is refused if the scorer rejects it, the budget is below the price floor, the draft gate blocks it, the source daily/weekly cap is reached, or the proposal checker fails.
- The send pass reviews each draft, skips anything already in `freelance/sent/`, sends only through a legal logged-in path within caps, verifies the platform page, writes the exact text and platform response, logs failures/refusals, and marks a draft `sent` only after platform confirmation.
- The run exits 0 only when at least 200 fresh jobs were added and `today.json` was written.

## Stage 9 live run result (2026-12-16)

D05 was sent first, in this run, through the logged-in freelancermap.de application form. The platform returned HTTP 201, the project page shows `hasApplied: true` at `2026-12-16T10:38:53+01:00`, and the sent inbox conversation is `5360020` (`sent_application`). The exact text matches the stored draft byte for byte (SHA-256 `48a6c32f04655fd8f572edb5f5d94a33124a1602993efab8902ec3349611f33b`). Record: `freelance/sent/2026-12-16-D05.json` and `.txt`. The rail marked D05 `sent` with the real timestamp and kept the conversion chips honest: sent 1, replied 0, won 0, lost 0, revenue €0, pipeline €299 EUR.

The other four inbox drafts were refused before sending and are recorded with exact reasons and public-page screenshot text in `freelance/sent/failures/2026-12-16.jsonl`:

| ID | Platform | Code | Reason |
| --- | --- | --- | --- |
| D01 | freelancer_rss | `MACHINE_MADE_DRAFT` | package sentence repeats "plus" and bundles unrelated deliverables in one run-on clause |
| D02 | twine | `WRONG_FIT_CREATIVE_VIDEO` | asks for creative violin performance editing; the video service covers only ffmpeg batch editing |
| D03 | freelancer_rss | `WRONG_LANGUAGE` | listing is Indonesian; the draft is an unrelated English B2B template |
| D04 | freelancer_rss | `WRONG_FIT_MARKETING_WEBSITE` | asks for a marketing expert and website designer for a new presence; static_site only rebuilds an existing static page |

Honest funnel: source yields remain in `digest.sourceTable`; `sendFunnel` records 5 drafts in today.json, 1 quality-passed/already sent, 4 refused before send, 1 confirmed send record. The rail is set to a target of 5 sends/run; reaching it needs legal logged-in sessions for the other platforms and a live pass that produces five drafts that pass the human-style gate.

## CLI

```bash
node freelance/agent/cli.mjs send [--draft D05] [--dry-run] [--cookie-file /path/to/cookie.jar]
node freelance/agent/cli.mjs mark D05 sent "sent on freelancermap.de; platform confirmed"
node freelance/agent/cli.mjs mark D05 replied "client replied"
node freelance/agent/cli.mjs mark D05 won "paid fixed price"
```

Use `--proposals <file> --state-dir <dir> --sent-dir <dir> --now <ISO>` to test on a copy without touching the committed JSON. The `/inbox/` page reads only committed JSON: it shows each draft's status chip, refused-before-send reason, confirmed-send badge and EUR conversion counters.

## Safety rules

- No new accounts, no paid APIs, no bought credits, no cold email, no product pushing, no spend and no profile edits.
- `FREELANCERMAP_COOKIE` carries the owner's own freelancermap session only through a GitHub secret; it is never committed. Without the secret the source falls back to the public page and the send rail records `NO_LOGGED_IN_SESSION`. `PEOPLEPERHOUR_COOKIE` is the only other intended session secret once the guided sign-in completes; `FREELANCER_COOKIE`, `TWINE_COOKIE`, `UPWORK_COOKIE` and `MALT_COOKIE` are reserved names only and must not be stored or used while those platforms ban automation. See `SESSION_SECRETS.md`.
- Other sources use public feeds/APIs and public pages readable without an account. Sources with no legal route stay out with a reason (Upwork).
- A confirmed sent proposal is immutable; never delete, rewrite or resend it. Corrections go in the next message. A client reply is answered the same day in human German or English.
- No claim, number, reference or result is invented.
- Do not commit real credentials or customer data.
