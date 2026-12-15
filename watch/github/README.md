# Codered Watch — GitHub-only build

Codered Watch checks a website on a schedule and shows the real result, with its time,
on a public page. It runs on GitHub alone: GitHub Pages serves the pages, GitHub Actions
runs the checks, and this public repository is the store (small JSON files committed
back by the workflows). There is no server, no database, no queue and no Cloudflare
dependency. Nothing here imports or calls the older Worker design.

- Live site (after deploy): https://codered-dot.github.io/income-engine/watch/
- Sign-up: GitHub issue form `.github/ISSUE_TEMPLATE/watch-check.yml`
- Pro claim: GitHub issue form `.github/ISSUE_TEMPLATE/watch-pro.yml`
- Price: **$9 per month** (Stripe price `price_1Ul4LWV05gWq3LvXb6zBzW5p`, 900 cents USD)
- Stripe Payment Link: https://buy.stripe.com/4gM3cy3zI9sk16p0Xu4ko1f

## What is in this folder

| Path | What it does |
| --- | --- |
| `src/plans.mjs`, `src/limits.mjs` | The two plans in one place: Free 5 monitors / 15 min / 7 days; Pro 50 / 5 min / 1 year. Freshness windows. |
| `src/validate.mjs`, `src/issue.mjs` | Parse the issue forms; refuse private hosts, IP literals and credentials. |
| `src/check.mjs` | One real HTTP check: status, latency, redirects, page title, TLS days left. Never throws. |
| `src/snapshot.mjs` | `status.json` shape: `applyCheck`, `trimHistory`, `isDue`, `freshnessFor` (ok / never / late / run_failed / run_late), `badgeStateOf`. |
| `src/first-check.mjs` | Handler for one sign-up issue: limit check, real first check, reply on the issue. |
| `src/run-checks.mjs` | Handler for one scheduled run: due monitors, alerts for Pro, dispatch request for Pages. |
| `src/claim-pro.mjs`, `src/stripe.mjs` | Verify a Stripe Checkout session and turn on Pro for the issue author. |
| `src/sync-pro.mjs` | Daily Stripe subscription sync: renew, keep paid time after cancel, end dead grants. |
| `src/github.mjs`, `src/publish.mjs`, `src/store.mjs` | GitHub REST comments and workflow dispatches; git commit and push of `data/` (only when `GITHUB_ACTIONS=true`). |
| `src/render.mjs`, `src/client-fresh.mjs` | Static HTML for landing, pricing, status pages, badges, welcome, privacy, terms; the three small client scripts. |
| `scripts/*.mjs` | The CLIs the workflows call (`first-check`, `check-now`, `claim-pro`, `sync-pro`), plus `build`, `serve`, `patch-pages` and `test-mode-proof`. |
| `data/*.json` | The committed store: `config.json`, `monitors.json`, `status.json`, `pro.json`. |
| `test/*.test.mjs` | `node --test` suite: checks against a local HTTP server, stubbed GitHub/Stripe fetch, rendered HTML and client scripts. |

The workflows and forms live at the repository root:

- `.github/workflows/watch-first-check.yml` — on a new `watch-check` issue: real first check, reply, commit, publish.
- `.github/workflows/watch-checks.yml` — every 5 minutes: check due monitors, alert Pro on state changes, commit, publish (throttled).
- `.github/workflows/watch-pro.yml` — on a new `watch-pro` issue: verify the Stripe session, grant Pro, reply, commit.
- `.github/workflows/watch-pro-sync.yml` — daily: sync Pro grants with Stripe.
- `.github/ISSUE_TEMPLATE/watch-check.yml`, `.github/ISSUE_TEMPLATE/watch-pro.yml` — the public forms.

Grants are stored in `data/pro.json` per GitHub login, not per email: `{"owner":"login", "status":"active", "period_end":…, "active_until":…, "subscription_id":"sub_…", "session_ids":["cs_live_…"]}`. No email, no card data.

## How each flow works

1. **Sign-up (Free).** The visitor types a URL on the landing page. The button opens the GitHub
   issue form `watch-check.yml` with the URL prefilled; a free GitHub account is needed and the
   page says so. The issue body has the heading `### Website URL`. `watch-first-check.yml` runs
   on `issues: opened` with label `watch-check`, checks the limit (5 for Free, 50 for Pro), runs
   a real check, adds the monitor to `data/monitors.json` and the result to `data/status.json`,
   comments the result on the issue and asks Pages to rebuild. A stranger's first result arrives
   in about a minute; nothing waits for an email.
2. **Pro.** The buyer pays on the Stripe Payment Link. The "after payment" redirect must go to
   `https://codered-dot.github.io/income-engine/watch/welcome/?session_id={CHECKOUT_SESSION_ID}`
   (set it on the Payment Link in Stripe). That static welcome page shows the session id and
   prefills the `watch-pro.yml` issue form with it. `watch-pro.yml` calls the Stripe API
   (`STRIPE_SECRET_KEY` repo secret) and accepts only a paid subscription session at 900 usd
   with the Watch Pro price and an active subscription. A live session (`cs_live_`) must match
   `stripe.pro_price_id`; a Stripe test-mode session (`cs_test_`) may match
   `stripe.pro_test_price_id` when that is set in `config.json`. It then writes the grant for
   the issue author and comments "Watch Pro is on". A session id can be claimed once.
3. **Monitoring.** `watch-checks.yml` runs every 5 minutes (GitHub's minimum). Free monitors are
   due every 15 minutes, Pro every 5. Each result appends one history point; history is trimmed
   to the plan window (Free 7 days; Pro 7 days dense, then one point per hour for a year).
   On a state change (`up->down`, `down->up`) Pro gets a comment on the monitor's issue.
4. **Staleness.** `status.json` records `last_run {at, ok, error}`. A result is fresh only when it
   is inside the plan window (15 min + 15 min for Free, 5 min + 15 min for Pro), the last run is
   not a failure recorded after the result, and the runner reported within 45 minutes. Otherwise
   every page shows a banner that says why ("late", "run failed", "runner silent"), the pill reads
   `Stale`, the badge SVG reads `stale`/`waiting`, and `status/<id>/index.json` has
   `fresh:false` with a `fresh_reason`. `assets/fresh.js` repeats the age check in the browser so a
   snapshot that stops updating turns stale without a rebuild.

## Test-mode proof of the money path (free, no real charge)

**This proof is Stripe TEST MODE only. No real card is used and no charge of any kind is made.
The first real charge will be a real buyer's, on the live Payment Link. Never use a real card
to test the claim path.**

What the proof covers, end to end:

1. A test Checkout Session is created (`cs_test_...`, subscription mode, 900 usd, the Watch Pro
   price, paid in test mode).
2. Stripe would redirect the buyer to
   `https://codered-dot.github.io/income-engine/watch/welcome/?session_id=cs_test_...`.
   The welcome page fills the session id into the claim form link (`assets/welcome.js`).
3. The claim form submits the same issue body that `watch-pro.yml` reads
   (`### Stripe checkout session id`). The real claim CLI (`scripts/claim-pro.mjs`) runs with a
   Stripe test key.
4. The claim asks Stripe for the session, its line items and the subscription, and checks paid,
   subscription mode, 900 usd, the Watch Pro price and an active subscription.
5. Pro is granted for the issue author. `data/pro.json` gets one grant with `status: "active"`,
   `subscription_id`, `session_ids: ["cs_test_..."]` and the paid period. No email and no card
   data are stored.
6. The same session cannot activate a second GitHub account.

### Run the proof

```sh
node watch/github/scripts/test-mode-proof.mjs
```

It needs no Stripe account, no key and no network. It starts a local Stripe test-mode stand-in
that answers the same REST paths as Stripe for a Checkout Session (`/v1/checkout/sessions`,
`/line_items`, `/v1/subscriptions/:id`), then runs the real claim CLI against a scratch copy of
`data/`. Expected result (exit code 0):

```
[proof] Stripe TEST MODE only: no real card, no charge.
[proof] 1. test Checkout Session created: cs_test_… (subscription, 900 usd, test price price_1Ul4LWV05gWq3LvXb6zBzW5p)
[proof] 2. redirect after payment: https://codered-dot.github.io/income-engine/watch/welcome/?session_id=cs_test_…
[proof] 3. claim CLI verified the session with the Stripe test-mode API: pro claim: granted
[proof]    reply comment: "Watch Pro is on for @test-buyer."
[proof] 4. pro.json written: grant for test-buyer, status active, subscription sub_test_…, session_ids ["cs_test_…"]
[proof]    pro.json holds no email and no card data.
[proof] 5. one payment, one account: @other-buyer was refused ("already linked to another GitHub account"); pro.json still has 1 grant.
[proof] PASS: test-mode claim path end to end. Test mode only: no real card, no charge.
```

### The same proof against a real Stripe test-mode account (optional, free)

The proof above runs against a local Stripe test-mode stand-in. To run it against Stripe's own
test mode (Stripe's test card costs nothing):

1. In Stripe, switch to **Test mode**. Create a recurring price for Watch Pro: 900 usd every
   month. Copy its price id (`price_...`). Test mode has its own prices; this id is not the live
   `price_1Ul4LWV05gWq3LvXb6zBzW5p`.
2. Put that id in `watch/github/data/config.json` as `stripe.pro_test_price_id`. Live sessions
   still use `pro_price_id`; the test price id only applies to `cs_test_` sessions.
3. In Test mode, create a Payment Link for the test price with the after-payment redirect
   `https://codered-dot.github.io/income-engine/watch/welcome/?session_id={CHECKOUT_SESSION_ID}`.
4. Pay with Stripe's test card `4242 4242 4242 4242` (any future date, any CVC). No money moves.
   Expect the redirect to the welcome page with `?session_id=cs_test_...`. The page fills the id
   into the claim form link.
5. Verify the claim with a Stripe **test** key `sk_test_...`. Copy `config.json` to a scratch
   folder and run the real claim CLI with the session id from the redirect:
   ```sh
   ISSUE_JSON='{"number":9001,"user":{"login":"test-buyer"},"body":"### Stripe checkout session id\n\ncs_test_...\n"}' \
   STRIPE_SECRET_KEY=sk_test_... WATCH_DATA_DIR=/tmp/watch-pro-test \
   node watch/github/scripts/claim-pro.mjs
   ```
   Expected result: the CLI prints `[watch] pro claim: granted`, the comment says
   `**Watch Pro is on for @test-buyer.**`, and `/tmp/watch-pro-test/pro.json` holds one grant for
   `test-buyer` with `status: "active"`, `session_ids: ["cs_test_..."]` and `subscription_id:
   "sub_..."`. The scratch folder needs a copy of `watch/github/data/config.json`.
6. If you submit the claim form on the deployed site instead, the workflow needs the test key in
   the `STRIPE_SECRET_KEY` secret. That writes a grant to the real `data/pro.json`; after the
   test, remove the test grant and put the live key back in `STRIPE_SECRET_KEY`.

After the optional test, remove `stripe.pro_test_price_id` from `config.json` if you do not want
to keep it. Test sessions are only readable with a test key, and the workflow is meant to hold
the live key.

## Deploy steps

Do these once on `main` of `codered-dot/income-engine`. The watch files are already committed:
`watch/github/`, `.github/workflows/watch-*.yml` and `.github/ISSUE_TEMPLATE/watch-*.yml`.

1. **Patch `pages.yml`** so the shared Pages workflow builds the watch site into `public/watch/`:
   run `node watch/github/scripts/patch-pages.mjs` and commit `.github/workflows/pages.yml`.
   It adds two things and is safe to run twice:
   - `- "watch/github/**"` to the push `paths` list, so a data commit (which uses GITHUB_TOKEN
     and does not trigger `push`) and a manual run both rebuild;
   - a step before `configure-pages@v5`:
     `- name: Build Codered Watch` / `run: node watch/github/scripts/build.mjs`.
   This step is required because `migrate/build.mjs:clean()` wipes `public/` (except `data` and
   `reports`) before the site is uploaded. If you edit the file by hand, make exactly these two
   edits.
2. **Add the repo secret `STRIPE_SECRET_KEY`** (Settings → Secrets and variables → Actions).
   Use a Stripe restricted key with read access to Checkout Sessions and Subscriptions. Without
   it the Free flow still works; Pro claims reply honestly that Pro cannot be verified yet.
   No repository variable is needed for Codered Watch.
3. **Set the Stripe Payment Link redirect.** In Stripe → Payment Links → the $9 Watch Pro link →
   After payment → redirect to
   `https://codered-dot.github.io/income-engine/watch/welcome/?session_id={CHECKOUT_SESSION_ID}`.
   Also confirm the link still charges $9.00 USD per month (price `price_1Ul4LWV05gWq3LvXb6zBzW5p`).
4. **Run `watch-checks` first by hand.** Actions → `watch-checks` → Run workflow (input `monitor`:
   leave empty, or write `all` to check every monitor now). This commits a fresh
   `data/status.json` and dispatches `pages`. With the patched `pages.yml` it publishes `/watch/`
   for the first time. The commit that patches `pages.yml` also starts a `pages` run because
   `pages.yml` is in its own trigger paths.
5. **Check** https://codered-dot.github.io/income-engine/watch/ — landing, `/pricing/`, the
   example status page, `/de/`. Then open a `watch-check` issue for a URL you own and watch the
   reply arrive. For Pro, use the test-mode proof above. Never buy Pro with a real card to test
   the claim path.

Grants on the shared repo: the watch workflows use `concurrency: group: watch-state` and need
`contents: write`, `issues: write`, `actions: write`. Do not remove those or the `watch-state`
group, or two runs can overwrite each other's commits.

## Local checks and preview

```sh
node --test watch/github/test/*.test.mjs          # full suite, no network, no keys
node watch/github/scripts/test-mode-proof.mjs     # test-mode claim proof, no network, no keys, no charge
node watch/github/scripts/build.mjs               # build into public/watch (or --out <dir>)
node watch/github/scripts/serve.mjs --root public --port 3012   # local preview
FORCE_MONITOR=all node watch/github/scripts/check-now.mjs   # real checks against the network; use WATCH_DATA_DIR for a scratch copy
node watch/github/scripts/patch-pages.mjs --check   # report whether pages.yml needs the step, write nothing
```

`check-now.mjs` and the other CLIs only commit and push when `GITHUB_ACTIONS=true`; locally they
write files and print what changed. Set `WATCH_DATA_DIR` to a temp copy to experiment without
touching `data/`.

## Honest limits

- GitHub Actions schedules are best effort: cron minimum is 5 minutes and GitHub delays runs at
  busy times. "Every 5 minutes" means "about every 5 minutes, sometimes later". No uptime
  guarantee and no SLA.
- Alerts are comments on a GitHub issue. Whether that reaches a phone or inbox depends on the
  user's GitHub notification settings. There is no email, SMS, webhook or phone call from us.
- Each check runs from one GitHub Actions runner. It can see a different page than a visitor
  (CDN edge, geo, login wall, bot protection). Free monitors are checked every 15 minutes;
  Pro is 5 minutes, not the old 2 minutes.
- Sign-up needs a free GitHub account. The monitor's URL, name, results, issue number and GitHub
  login are public in this repository and on the status page; the monitor's history is public.
- The first check runs in a workflow queued at issue creation: normally under a minute, longer
  when GitHub is busy. The limit (5 Free / 50 Pro) is enforced when the issue is handled, not
  authenticated beyond "the issue author's login".
- Pages are static files rebuilt by a workflow; a new result reaches the page only after the
  next Pages build (the scheduled run dispatches a rebuild at most every 15 minutes, and always
  on a manual run, sign-up or claim). `fresh.js` turns stale pages stale in the browser between
  builds, but the HTML itself changes only on a build.
- Pro renewal, cancellation and expiry depend on `watch-pro-sync.yml` (daily) and on
  `STRIPE_SECRET_KEY`. If Stripe is unreachable the grant is left untouched; if the secret is
  missing the sync is skipped. Paid time is kept until `period_end` after a cancel.
- The test-mode proof in this repo runs against a local Stripe test-mode stand-in. A claim is
  granted only after Stripe confirms a paid subscription session; a real card purchase is never
  needed to test the claim path. The first real charge will be a real buyer's.
- Notifications about the monitor stop when the owner removes the issue or the repo owner deletes
  the monitor from `data/monitors.json`; there is no self-service delete page yet.
- The GitHub-only build keeps a single snapshot file (`data/status.json`). At 50 monitors × 1
  year the file is large but still works; trim/rotation is handled by `trimHistory`.
- Everything here depends on GitHub being available and on the repository staying public and
  within GitHub's free usage for public repositories. No paid service is used.
