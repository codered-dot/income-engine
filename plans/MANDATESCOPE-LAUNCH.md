# MandateScope launch runbook — run only after Master says GO

- Date: 2026-12-17
- Status: **prepared, verified locally, nothing here has been run.** Do not run any command in this file until Master gives an explicit go.
- Irreversible steps in this file: Pages deploy (public site), `npm publish` (public package `mandatescope@1.0.0`), GitHub release + topics (public), posts on the 27 platforms in Waves 1–3 (public), and one optional $2 USDC payment on Base mainnet (spends money).
- No step in this file requires a real personal name. Use the CodeRed brand only. Never paste secrets into a post, issue or commit.
- The 39-platform kit (`mandatescope/distribution/`) was frozen in Round 3 and was **not edited**. It still says `102 tests` in a few blocks and `22 files` in one block. The bodies below already say `110 tests` and `23 files`; copy the body below, or copy from the kit section named and apply those two replacements.

## 0. Variables and pre-flight

Run this block in a bash shell on the machine that will do the launch. Change `REPO_DIR` if the checkout is elsewhere and `API` if Master hosts the API on a public origin.

```bash
export OWNER=codered-dot
export REPO=income-engine
export REPO_DIR="$HOME/income-engine"
export SITE="https://codered-dot.github.io/income-engine/mandatescope/"
export REPO_URL="https://github.com/codered-dot/income-engine/tree/main/mandatescope"
export SPEC_URL="https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md"
export NPM_URL="https://www.npmjs.com/package/mandatescope"
export API="http://localhost:8787"   # change to https://api.example if the API is hosted
```

Pre-flight checks:

```bash
set -euo pipefail
node --version                 # expect v20 or newer; v24 was used for tests
gh auth status                 # Master's GitHub account, repo access
npm whoami                     # expect the CodeRed npm account
cd "$REPO_DIR"
git status --short             # expect clean
git pull --ff-only origin main
git log -1 --oneline           # must include the Round 4 commit
```

Stop if any check fails. Do not use `git push`, `git reset --hard`, force-push, or a different branch.

Master's go checklist (all must be yes before continuing):

- [ ] Explicit "GO" from Master for this launch.
- [ ] Legal/positioning review of MS-POLICY-1 wording ("not legal advice; card-network rules prevail") done.
- [ ] GitHub and npm are logged in on this machine.
- [ ] Master has decided whether a public API host exists (`API` origin + persistent ledger disk + CDP keys).
- [ ] Master has approved any logo/screenshots/video before Product Hunt or image posts. If assets are missing, skip those platforms; never upload a placeholder.

## 1. Build checks (local, no public effect)

```bash
cd "$REPO_DIR/mandatescope"
npm test                        # expect: tests 110, pass 110, fail 0
npm run demo                    # expect four scenarios, exit 0
npm pack --dry-run              # expect: name mandatescope, version 1.0.0, total files 23
cd "$REPO_DIR"
node migrate/build.mjs          # expect: mandatescope page: /mandatescope/ (sitemap added)
node --test test/site.test.mjs test/inbox.test.mjs   # expect: tests 32, pass 32, fail 0
```

Local page smoke (expect `all 76 URLs ok`):

```bash
cd "$REPO_DIR"
node scripts/serve.mjs --port 3999 >/tmp/ms-pages.log 2>&1 &
echo $! >/tmp/ms-pages.pid
sleep 2
SMOKE_BASE=http://127.0.0.1:3999 node scripts/smoke.mjs
kill "$(cat /tmp/ms-pages.pid)"
```

If any command fails, stop and fix before any public step.

## 2. Pages dispatch and live smoke

```bash
gh workflow run pages.yml --ref main --repo "$OWNER/$REPO"
sleep 5
RUN_ID=$(gh run list --repo "$OWNER/$REPO" --workflow pages.yml --limit 1 --json databaseId --jq '.[0].databaseId')
echo "pages run: $RUN_ID"
gh run watch "$RUN_ID" --repo "$OWNER/$REPO" --exit-status
```

Live smoke (the workflow's own smoke also runs; this is the independent check):

```bash
cd "$REPO_DIR"
SMOKE_BASE=https://codered-dot.github.io/income-engine node scripts/smoke.mjs
curl -fsS "$SITE" | grep -o "MandateScope" | head -1
curl -fsS "$SITE" | grep -o "MS-POLICY-1" | head -1
```

Expected: `all 76 URLs ok`, the page contains `MandateScope` and `MS-POLICY-1`. If the CDN is slow, wait 30 seconds and run the smoke again (the workflow retries too).

## 3. npm publish — exact package and version

This publishes **`mandatescope@1.0.0`** publicly and permanently. Run only after Master's GO.

```bash
cd "$REPO_DIR/mandatescope"
npm whoami                      # must be the CodeRed npm account
npm pkg get name version        # expect: { "name": "mandatescope", "version": "1.0.0" }
npm test                        # expect 110 pass
npm pack --dry-run              # expect total files: 23
npm publish --access public
npm view mandatescope version   # expect: 1.0.0
npm view mandatescope dist.tarball
```

Clean-machine check (installs from the public registry):

```bash
CLEAN_DIR="$(mktemp -d)"
cd "$CLEAN_DIR"
npm init -y >/dev/null
npm install --no-audit --no-fund mandatescope@1.0.0
npx -y mandatescope@1.0.0 demo
node -e "import('mandatescope').then(m=>console.log(typeof m.evaluatePurchase, typeof m.reviewDispute, typeof m.PaymentLedger))"
```

Expected: demo prints four scenarios; printed types are `function function function`. If `npm publish` fails because the name is taken or auth is wrong: stop, do not rename, do not bump the version, and report to Master.

## 4. GitHub release v1.0.0 and repository topics

The release body below has the corrected test count and ledger note. Copy-paste as one command.

```bash
gh release create v1.0.0 \
  --repo "$OWNER/$REPO" \
  --target main \
  --title "MandateScope v1.0.0 — prove what the human allowed when an AI agent buys" \
  --notes-file - <<'EOF'
MandateScope is an open evidence standard and neutral scope verifier for agent-initiated purchases. It turns a signed spending mandate, a purchase, an optional signed approval and an optional signed agent receipt into a deterministic verdict: WITHIN_MANDATE, HUMAN_APPROVAL_REQUIRED, PARTIAL_EXCESS, OUTSIDE_MANDATE or INSUFFICIENT_EVIDENCE. Policy MS-POLICY-1 then maps a dispute to PRINCIPAL_BEARS, MERCHANT_BEARS, SPLIT or HUMAN_REVIEW. No model is called in the decision path. Zero runtime dependencies. Includes CLI, HTTP API, stdio MCP server, nine conformance vectors and 110 tests, including a durable x402 payment ledger that refuses replayed payment payloads. Not legal advice; card-network rules prevail. Read the spec: https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md. Try it: `npx -y mandatescope demo`.
EOF
gh release view v1.0.0 --repo "$OWNER/$REPO" --json tagName,name,url --jq '.tagName + " " + .url'
```

Topics (comma-separated, adds to existing topics):

```bash
gh repo edit "$OWNER/$REPO" \
  --add-topic ai-agents,agentic-commerce,agent-payments,mandates,disputes,chargebacks,open-standard,ed25519,mcp,x402
gh api "repos/$OWNER/$REPO/topics" --jq '.names[]' | sort
```

Expected topics include all ten above.

## 5. Hosted API and first smoke of the $2 door

The API is optional. If Master has not approved a public host, run only the local zero-spend check and record "API not hosted; paid door verified locally". Do not start a public API without a persistent ledger file.

### 5.1 Local zero-spend check (verified 2026-12-17)

Generate a real signed bundle fixture (no payment):

```bash
cd "$REPO_DIR/mandatescope"
node --input-type=module <<'EOF' > /tmp/ms-bundle.json
import { generateKeyPair, createMandate, createBundleDraft, sealBundle } from './src/index.js';
const T0 = '2026-12-17T12:00:00.000Z';
const { privateKey } = generateKeyPair();
const jwk = privateKey.export({ format: 'jwk' });
const draft = { id: 'ms_mand_LAUNCH_0001', issuer: { id: 'principal:launch' }, agent: { id: 'agent:shopper-7', operator: 'agents.example', key: { kty: 'OKP', crv: 'Ed25519', x: jwk.x } }, merchant: { allow: ['shop.example'], deny: [] }, categories: { allow: ['footwear'], deny: ['gift-cards'] }, items: { allow: [{ sku: 'RUN-10', name: 'Running shoes size 10', max_qty: 1, max_unit_amount: 10000 }] }, currency: 'EUR', max_amount_per_txn: 10000, max_amount_total: 20000, max_transactions: 4, approval_over_amount: 8000, valid_from: '2026-12-17T00:00:00.000Z', valid_until: '2026-12-18T00:00:00.000Z', created_at: T0 };
const { jws } = createMandate(draft, { privateJwk: { kty: 'OKP', crv: 'Ed25519', x: jwk.x, d: jwk.d } });
const purchase = { purchase_id: 'ord_launch_1', merchant: { host: 'shop.example', name: 'Example Shop' }, currency: 'EUR', amount: 7400, items: [{ sku: 'RUN-10', name: 'Running shoes size 10', qty: 1, unit_amount: 7400, category: 'footwear' }], created_at: T0, agent: { id: 'agent:shopper-7', operator: 'agents.example' } };
const bundle = sealBundle(createBundleDraft({ mandate_jws: jws, purchase }, { created_at: T0 }), { sealed_at: T0 });
process.stdout.write(JSON.stringify({ bundle, now: T0 }));
EOF
```

Start a local server with the x402 shape (use a placeholder `payTo` for this local check; no live payment is made):

```bash
rm -f /tmp/ms-launch-payments.jsonl
X402_PAY_TO=0x1111111111111111111111111111111111111111 \
X402_FACILITATOR_URL=https://api.cdp.coinbase.com/platform/v2/x402 \
MANDATESCOPE_PAYMENT_LEDGER_FILE=/tmp/ms-launch-payments.jsonl \
MANDATESCOPE_PUBLIC_URL=http://127.0.0.1:8791 \
PORT=8791 node src/cli.js serve >/tmp/ms-launch-server.log 2>&1 &
echo $! >/tmp/ms-launch-server.pid
sleep 2
curl -fsS http://127.0.0.1:8791/health
curl -sS -D /tmp/ms-402.headers -o /tmp/ms-402.json -X POST http://127.0.0.1:8791/v1/disputes/review -H 'content-type: application/json' --data @/tmp/ms-bundle.json
head -1 /tmp/ms-402.headers
node -e "const fs=require('fs');const b=JSON.parse(fs.readFileSync('/tmp/ms-402.json'));console.log(b.error, b.payment?.accepts?.[0]?.amount, b.payment?.accepts?.[0]?.network, b.payment?.accepts?.[0]?.payTo)"
test -e /tmp/ms-launch-payments.jsonl && echo "ledger unexpectedly exists" || echo "no ledger written on 402"
kill "$(cat /tmp/ms-launch-server.pid)"
```

Expected: health JSON with `"service":"mandatescope"`; `HTTP/1.1 402 Payment Required`; body starts `payment_required 2000000 eip155:8453 0x1111...`; `no ledger written on 402`; header includes `PAYMENT-REQUIRED:`. Replay safety is proven by `npm test` (including `test/api.test.mjs` and `test/payment-ledger.test.mjs`).

### 5.2 Hosted API setup (only if Master hosts it)

Required environment on the host:

```bash
MANDATESCOPE_PAY_TO=0x<Base receiving address>
X402_FACILITATOR_URL=https://api.cdp.coinbase.com/platform/v2/x402
X402_NETWORK=eip155:8453
X402_ASSET=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913
X402_PRICE_USD=2.00
CDP_API_KEY_ID=<CDP API key id>
CDP_API_KEY_SECRET=<CDP API key secret>
MANDATESCOPE_PAYMENT_LEDGER_FILE=/data/mandatescope/x402-payments.jsonl   # persistent disk, not /tmp
MANDATESCOPE_PUBLIC_URL=https://<api-host>
MANDATESCOPE_API_KEYS=<comma-separated team keys>
STRIPE_PAYMENT_LINK=<optional checkout URL>
MANDATESCOPE_REGISTER_FILE=/data/mandatescope/precedents.jsonl           # persistent disk
PORT=<port>
```

Start command on the host: `npx -y mandatescope@1.0.0 serve` (or `node src/cli.js serve` in the checkout). Run **one** process writer against the ledger unless a shared transactional store is added. Set `API` in section 0 to the public HTTPS origin.

Live unpaid checks (no spend):

```bash
curl -fsS "$API/health"
curl -fsS "$API/v1/pricing" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);console.log(j.paid.dispute_review.price_usd, j.paid.dispute_review.x402?.amount_atomic ?? 'x402 off')})"
curl -sS -o /tmp/ms-live-402.json -w "%{http_code}\n" -X POST "$API/v1/disputes/review" -H 'content-type: application/json' --data @/tmp/ms-bundle.json
# expected: 402, and /tmp/ms-live-402.json has error payment_required and amount 2000000
```

### 5.3 First $2 paid smoke (spends 2 USDC on Base; only after GO)

Use a dedicated Base wallet that holds only the USDC Master is willing to spend for this test (2 USDC plus a small buffer). This call is irreversible. Never put the private key in a file that is committed or posted.

```bash
SMOKE_DIR="$(mktemp -d)"
cd "$SMOKE_DIR"
npm init -y >/dev/null
npm install --no-audit --no-fund @x402/fetch @x402/evm viem
cat > pay-smoke.mjs <<'EOF'
import fs from 'node:fs';
import { wrapFetchWithPaymentFromConfig } from '@x402/fetch';
import { ExactEvmScheme } from '@x402/evm';
import { privateKeyToAccount } from 'viem/accounts';

const key = process.env.EVM_PRIVATE_KEY;
if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) {
  console.error('Set EVM_PRIVATE_KEY to a funded Base wallet private key (0x + 64 hex).');
  process.exit(2);
}
const [, , bundlePath, url] = process.argv;
if (!bundlePath || !url) {
  console.error('Usage: node pay-smoke.mjs <bundle.json> <review-url>');
  process.exit(2);
}
const account = privateKeyToAccount(key);
console.log('payer', account.address);
const fetchWithPayment = wrapFetchWithPaymentFromConfig(fetch, {
  schemes: [{ network: 'eip155:8453', client: new ExactEvmScheme(account) }],
});
const response = await fetchWithPayment(url, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: fs.readFileSync(bundlePath, 'utf8'),
});
console.log('status', response.status);
const receipt = response.headers.get('payment-response') ?? response.headers.get('x-payment-response');
if (receipt) console.log('payment-response', Buffer.from(receipt, 'base64').toString('utf8'));
console.log(await response.text());
EOF
export EVM_PRIVATE_KEY=0x<funded Base wallet private key>
node pay-smoke.mjs /tmp/ms-bundle.json "$API/v1/disputes/review"
```

Expected: `status 200`; `payment-response` JSON with `success: true`, `transaction` 0x..., `network: eip155:8453`; body has `"outcome":"PRINCIPAL_BEARS"` and `"principal_amount":7400`.
On the API host, confirm exactly one ledger line was added and it matches the returned transaction:

```bash
# run on the API host, with the same ledger path as the server
node -e "const fs=require('fs');const lines=fs.readFileSync('/data/mandatescope/x402-payments.jsonl','utf8').trim().split('\n');console.log('records',lines.length);console.log(JSON.parse(lines.at(-1)))"
```

Idempotency spot check: run `node pay-smoke.mjs /tmp/ms-bundle.json "$API/v1/disputes/review"` a second time with the same bundle. Expected: `status 409` and body `dispute_already_paid`; the ledger record count must not increase and the wallet must not lose another 2 USDC. (If the x402 client surfaces non-2xx as an exception, check the ledger count and wallet balance: both must show one payment only.)

Rollback: never delete the ledger. To close the paid door, stop the API process or unset `X402_PAY_TO`; do not refund or resend the smoke payment without Master's decision.

## 6. Distribution waves 1–3

Rules for every post:

- Post only from a brand/CodeRed account, never a real personal name. Disclose "I built this". Follow each platform's rules; if links are restricted, put links in the first comment or profile as the platform requires. No cold email, no cold DM, no vote requests, no paid promotion or card data, no spending.
- One post per platform per wave. If an account or required asset is not ready, skip that platform and note it; do not stall the whole wave. Wave 1 is day 0 after sections 1–5. Wave 2 is day 1 (Product Hunt needs approved assets and a 12:01 a.m. PT weekday slot). Wave 3 is day 2–3.
- Copy file references point to the frozen kit. Body blocks below are the corrected versions (110 tests, 23 files, pay-door status as live only when hosted). Use these bodies.

### Wave 1 — day 0 (8 platforms)

#### 1. Hacker News — Show HN
Copy file: `mandatescope/distribution/01-developer-platforms.md` §3. Where: https://news.ycombinator.com/submit. Action: submit URL below with title, then immediately add the first comment; no vote requests.

Title:
```
Show HN: MandateScope – deterministic evidence for who pays when an AI agent buys wrong
```
URL: `https://codered-dot.github.io/income-engine/mandatescope/`

First comment:
```
I built MandateScope because agent purchases now create a dispute nobody can answer with evidence. The merchant has a payment record; the buyer has a prompt. MandateScope defines a signed mandate, a sealed evidence bundle and policy MS-POLICY-1, and decides with plain code (no model in the loop): inside the mandate → principal bears; outside → merchant bears; above a cap → split at the cap; missing approval above the threshold → merchant bears; inconsistent or tampered evidence → human review. Everything is deterministic: Ed25519 envelopes, canonical JSON, integer minor units, SHA-256 bundle seal. Nine conformance vectors regenerate from the engine in CI-style tests. Try `npx -y mandatescope demo`. Spec and code: https://github.com/codered-dot/income-engine/tree/main/mandatescope. I would like harsh feedback on the policy choices (especially rule 5) and on the merchant host-matching rules.
```

#### 2. dev.to — article
Copy file: `mandatescope/distribution/01-developer-platforms.md` §5. Where: https://dev.to/new. Canonical URL: `https://codered-dot.github.io/income-engine/mandatescope/`. Tags: ai, agents, payments, opensource.

Title:
```
Your agent said it was allowed. Prove it.
```

Body:
````
An AI agent buys running shoes for €94. The limit you signed was €80 without approval. Nobody approved it. The buyer disputes the charge. The merchant has a payment record and nothing else. Who pays?

That question is now a live market: Forter's merchant network reports agentic orders at 9.4× their first-week level in the latest 90-day window (17 Sep – 15 Dec 2026) with an average order of $233. Anthemis calls "who pays when an authorized agent buys the wrong thing" one of the two open layers in agentic commerce.

MandateScope is my answer: an open standard (MS/1) and a zero-dependency Node engine. A human signs a mandate (merchants, caps, items, window, approval threshold). Plain code compares a purchase with it:

```js
import { evaluatePurchase } from 'mandatescope';
const check = evaluatePurchase({ mandateJws, purchase });
// HUMAN_APPROVAL_REQUIRED — 9400 > approval_over_amount 8000
```

Seal the evidence bundle, and the same engine returns a dispute determination under policy MS-POLICY-1: PRINCIPAL_BEARS, MERCHANT_BEARS, SPLIT or HUMAN_REVIEW, with reasons and rule citations. No model in the decision path. Tamper with one byte and the seal breaks.

Try it: `npx -y mandatescope demo`. Spec: https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md. Code: https://github.com/codered-dot/income-engine/tree/main/mandatescope.

It is an evidence-allocation policy, not legal advice, and card-network rules prevail. I would like feedback on the rules and the API.
````

#### 3. Reddit r/AI_Agents — discussion
Copy file: `mandatescope/distribution/01-developer-platforms.md` §7. Where: https://www.reddit.com/r/AI_Agents/. Action: read subreddit rules first; text post; if links are restricted, put the repo in the profile or first comment as rules require. Skip if the account has no normal history.

Title:
```
When a shopping agent buys the wrong thing, who pays? I built an open evidence standard for it — would like your critique
```

Body:
```
We keep seeing the same failure: an agent buys outside what the human allowed, the buyer disputes, and the merchant has no proof of what was authorised. Merchant network data now shows agentic orders reaching 9.4× their first-week level in the latest 90-day window (Forter, Dec 2026), and Anthemis names "who pays when an authorized agent buys the wrong thing" as an open layer.

I built MandateScope: a signed mandate (Ed25519), a deterministic evaluator with no LLM in the decision path, a sealed evidence bundle (SHA-256), and a policy (MS-POLICY-1) that maps a dispute to principal bears, merchant bears, split at the cap, or human review. It runs as a CLI, an MCP server (`npx -y mandatescope mcp`) and a library. Code and spec: https://github.com/codered-dot/income-engine/tree/main/mandatescope.

Questions for you: (1) Is "merchant bears when approval above a threshold is missing" the right default? (2) What evidence would you want in a bundle that I missed? (3) Would an MCP tool that checks a cart against a mandate before checkout be useful in your agents? Not legal advice. I built this and I am looking for hard feedback.
```

#### 4. Lobsters — technical link
Copy file: `mandatescope/distribution/01-developer-platforms.md` §4. Where: https://lobste.rs (needs account or invite). Link: `https://github.com/codered-dot/income-engine/tree/main/mandatescope`.

Title:
```
MandateScope: a deterministic evidence standard for AI-agent purchase disputes
```
Tags: ai, security, privacy, distributed (pick the closest allowed set)

Summary:
```
A zero-dependency Node library, CLI, MCP server and policy for deciding whether an agent purchase was inside a signed human mandate, and who bears the money when it was not. Uses Ed25519 envelopes over canonical JSON, SHA-256 sealed bundles, integer-only money and a nine-vector conformance suite. Not legal advice; card-network rules prevail.
```

#### 5. LinkedIn — company page post
Copy file: `mandatescope/distribution/03-social-and-commerce.md` §22. Where: CodeRed Engineering LinkedIn company page; share from the brand profile; no sales DMs.

Post:
```
When an AI agent buys the wrong thing, who pays?

Agentic orders on Forter's merchant network were 9.4× their first-week level in the latest 90-day window (average order $233; 80% from scraper agents). Anthemis names the open layer: deciding who pays when an authorized agent buys the wrong thing. SUERF Policy Brief No. 1635 says users have no single, clearly identified route to put it right.

I built MandateScope: an open standard for the proof. A human signs a spending mandate. Plain code checks a purchase against it. A sealed evidence bundle becomes a determination: principal bears, merchant bears, split at the cap, or human review. No model in the decision path.

Free and open source (MIT), with CLI, API and an MCP server for agent tools. Hosted dispute review: $2 per case when the pay door opens.

It is an evidence-allocation policy for private dispute resolution, not legal advice. Card-network rules and applicable law prevail.

Spec and code: https://github.com/codered-dot/income-engine/tree/main/mandatescope

Merchants, PSPs and chargeback teams: which evidence fields would you add? #agenticcommerce #payments #chargebacks #AIagents
```
Article version if publishing on the same page: title "The agent bought wrong. Who pays?"; 600 words; sections: the dispute, why logs are not evidence, the six rules, what is open, what is not (not legal advice); canonical link `https://codered-dot.github.io/income-engine/mandatescope/`.

#### 6. X — 6-post thread
Copy file: `mandatescope/distribution/03-social-and-commerce.md` §23. Where: CodeRed brand X account. Attach the SPLIT verdict card to post 4 if an approved image exists. No mass tagging, no engagement pods. Post 5 corrected to 110 tests.

```
1/ An AI agent buys €94 of shoes. The human signed an €80 approval threshold. Nobody approved it. The buyer disputes the charge. Who pays?

2/ That question is now a live market: agentic orders are at 9.4× their first-week level in the latest 90-day window on Forter's network, average order $233. Anthemis calls "who pays when an authorized agent buys the wrong thing" one of two open layers.

3/ I built MandateScope: an open standard + deterministic verifier for agent purchases. A human signs an Ed25519 mandate (merchants, caps, items, window, approval threshold). No LLM in the decision path.

4/ Policy MS-POLICY-1: inside mandate → principal bears. Outside or no valid mandate → merchant bears. Above a cap → split at the cap. Missing approval above threshold → merchant bears. Tampered or inconsistent evidence → human review.

5/ Everything is auditable: canonical JSON, SHA-256 sealed bundles, 9 conformance vectors, 110 tests including a real x402 verify/settle flow and a durable replay ledger. CLI, API, MCP server for Claude/Cursor. MIT.

6/ Try `npx -y mandatescope demo`. Spec: https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md. Code: https://github.com/codered-dot/income-engine/tree/main/mandatescope. Not legal advice; card-network rules prevail. Tell me which rule you would change.
```

#### 7. Bluesky — 3-post thread
Copy file: `mandatescope/distribution/03-social-and-commerce.md` §24. Where: Bluesky brand account. Post 1, reply with 2 and 3; optional demo image with alt text. Post 2 corrected to 110 tests.

```
1/ When an AI agent buys the wrong thing, the merchant has a payment record and the buyer has a prompt. Who pays? I built an open standard for the answer: MandateScope. https://github.com/codered-dot/income-engine/tree/main/mandatescope

2/ Signed mandate in, deterministic verdict out: principal bears, merchant bears, split at the cap, or human review. No model in the decision path. Nine conformance vectors, 110 tests, zero dependencies. `npx -y mandatescope demo`

3/ Policy MS-POLICY-1 is an evidence-allocation policy for private disputes, not legal advice; card-network rules prevail. What evidence would you want in the bundle? Spec: https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md
```

#### 8. Mastodon — techhub.social (two toots)
Copy file: `mandatescope/distribution/03-social-and-commerce.md` §25. Where: techhub.social brand account (read instance rules first). Toot 1 with demo image alt text if available; reply with toot 2.

Toot 1:
```
New open standard + reference implementation: MandateScope. A human signs an Ed25519 mandate for an AI agent; plain code decides whether a purchase is inside it (WITHIN_MANDATE, HUMAN_APPROVAL_REQUIRED, PARTIAL_EXCESS, OUTSIDE_MANDATE, INSUFFICIENT_EVIDENCE). Then policy MS-POLICY-1 says who bears the money in a dispute. No model in the decision path. CLI, HTTP API, MCP server. MIT. https://github.com/codered-dot/income-engine/tree/main/mandatescope #AIagents #payments #opensource
```

Toot 2:
```
Why it exists: agentic orders are at 9.4× their first-week level in the latest 90-day window (Forter, 17 Sep – 15 Dec 2026) and "who pays when an authorized agent buys the wrong thing" is still an open layer (Anthemis, Dec 2026). Spec: https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md. Not legal advice; card-network rules prevail. `npx -y mandatescope demo`
```

### Wave 2 — day 1 (7 platforms)

#### 9. Product Hunt — launch
Copy file: `mandatescope/distribution/01-developer-platforms.md` §8. Where: https://www.producthunt.com/posts/new. Requires Master-approved logo (240×240) and 3 gallery images (hero, SPLIT verdict, demo terminal). If assets are missing, skip Product Hunt; do not upload placeholders. Schedule 12:01 a.m. PT on a weekday; add first comment immediately; never ask for upvotes. First comment corrected to 110 tests.

Name: `MandateScope`
Tagline: `Prove what the human allowed when an AI agent buys wrong.`
Description:
```
MandateScope is an open evidence standard and deterministic verifier for AI-agent purchases. A human signs a spending mandate; plain code decides whether one purchase is inside it; a sealed evidence bundle becomes a dispute determination: principal bears, merchant bears, split at the cap, or human review. Zero dependencies. No model in the decision path. Free open-source engine, CLI, API and MCP server for Claude, Cursor and other clients. Hosted dispute reviews: $2 via x402 or team API key. Not legal advice.
```
Topics: Developer Tools, Artificial Intelligence, Open Source, Payments, Fintech

First comment:
```
Hi Product Hunt — I built MandateScope because agentic checkout has a liability hole: when an agent buys the wrong thing, neither side can prove what the human allowed. The repo ships a normative spec, nine conformance vectors and 110 tests, including a real x402 verify/settle flow and a durable replay ledger. Try `npx -y mandatescope demo`. I would love feedback on the policy and on which evidence fields a merchant or PSP needs. Spec: https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md. Code: https://github.com/codered-dot/income-engine/tree/main/mandatescope.
```

#### 10. Indie Hackers — build-in-public post
Copy file: `mandatescope/distribution/01-developer-platforms.md` §9. Where: https://www.indiehackers.com (Groups → post). Pay-door line corrected to "when hosted API is live".

Title:
```
I shipped a neutral evidence standard for AI-agent purchase disputes (open source, zero deps)
```

Body:
```
I surveyed the agent-infrastructure market this week. Every easy layer has 3–15 entrants: mandate formats, merchant dispute tools, transparency logs, drift scanners. Several tools sit near it now: ATDRP is an open ACP proposal with a deterministic per-line rule, TruceHQ mediates and People's Court arbitrates. None yet pairs an open evidence standard and sealed bundle with a runnable policy and an anonymised register. So I built MandateScope. A principal signs an Ed25519 mandate; a deterministic evaluator checks a purchase; a sealed bundle becomes a determination under MS-POLICY-1 (principal bears, merchant bears, split at the cap, human review). It has a CLI, a stdio MCP server, conformance vectors and a wired pay door (x402 USDC or Stripe link, $2 per hosted review; free engine, hosted API when live). Code: https://github.com/codered-dot/income-engine/tree/main/mandatescope. The hard part is not the code; it is becoming the policy merchants, PSPs and agent platforms cite. Feedback welcome, especially from anyone who has handled chargebacks.
```

#### 11. Peerlist — project launch
Copy file: `mandatescope/distribution/01-developer-platforms.md` §10. Where: https://peerlist.io (Launchpad). Description corrected to 110 tests.

Project name: `MandateScope`
Tagline: `Deterministic evidence for who pays when an AI agent buys wrong — open standard, CLI, MCP server.`
Description:
```
An AI agent spends outside what the human allowed. MandateScope verifies a signed mandate, seals the evidence bundle, and returns a dispute determination (principal bears / merchant bears / split at cap / human review) with plain code and no model in the loop. Zero dependencies, 110 tests, nine conformance vectors. Try `npx -y mandatescope demo`. Free and open source (MIT); hosted dispute review $2 via x402/API key when live. Not legal advice. Links: https://github.com/codered-dot/income-engine/tree/main/mandatescope · https://codered-dot.github.io/income-engine/mandatescope/
```

#### 12. Hashnode — tutorial
Copy file: `mandatescope/distribution/01-developer-platforms.md` §6. Where: https://hashnode.com (new blog under CodeRed). Use the code from README / `src/cli.js demo`; canonical link `SITE` if available.

Title: `Verify an AI agent purchase mandate in 40 lines of Node`
Subtitle: `A no-dependency walkthrough of signing, evaluation and dispute review with MandateScope.`
Intro:
```
Most agent demos show the happy path. Here is the unhappy path: an agent spends more than the human allowed, and the merchant wants to know if the charge can be contested. We generate an Ed25519 key pair, sign a mandate with a €100 per-transaction cap and an €80 approval threshold, evaluate a €94 purchase, then seal the bundle and get a determination. The same script is in the repo. `npx -y mandatescope demo` prints four real outcomes, including a split at the total cap. Full spec: https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md. Not legal advice. Tags: ai, node, payments, tutorial, opensource.
```

#### 13. Medium — article
Copy file: `mandatescope/distribution/03-social-and-commerce.md` §26. Where: Medium publication or brand profile. Expand the opening into 300–600 words using the six rules; canonical link `SITE`; tags AI, Payments, Fintech, E-commerce, Open Source.

Title: `The €94 Shoe Nobody Approved: Who Pays When an AI Agent Buys Wrong?`
Subtitle: `Agentic commerce has a liability hole. The fix is not another log; it is evidence both sides can check.`
Opening:
```
An AI shopping agent buys a €94 pair of running shoes for a buyer whose signed instructions allowed €80 without human approval. Nobody approved it. The order ships. The buyer disputes the card charge. The merchant looks at its records: it has a payment, an order and an agent session. It does not have what the human actually allowed. Multiply that by agentic orders at 9.4× their first-week level in the latest 90-day window (Forter, 17 Sep – 15 Dec 2026) and an average order of $233, and you have the open layer Anthemis named in December 2026. MandateScope is an open evidence standard for that moment: a signed mandate, a sealed bundle, and a six-rule policy (MS-POLICY-1) that returns principal bears, merchant bears, split at the cap, or human review. The code is zero-dependency and calls no model. Try `npx -y mandatescope demo`. Read the spec: https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md. Not legal advice; card-network rules prevail.
```

#### 14. Substack — newsletter "The Mandate"
Copy file: `mandatescope/distribution/03-social-and-commerce.md` §27. Where: Substack, publication "The Mandate" under CodeRed. Free tier only; never enable paid subscriptions without Master's pricing approval.

Title: `Who pays when the agent buys wrong?`
Body:
```
Welcome to The Mandate. Every week I will write about one question: when an AI agent acts for a human and gets the purchase wrong, what evidence decides who pays? I built MandateScope, an open standard and deterministic verifier for that question: a signed mandate, a sealed evidence bundle and policy MS-POLICY-1 (principal bears, merchant bears, split at the cap, human review). The engine is MIT-licensed; the spec is public; the precedent register is anonymised. In this issue: the €94 shoe problem, the six rules, and why no model sits in the decision path. Read the spec: https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md. Try it: `npx -y mandatescope demo`. Not legal advice; card-network rules and applicable law prevail. Subscribe for policy changes, disputes and the first public precedent report.
```

#### 15. HackerNoon — story
Copy file: `mandatescope/distribution/03-social-and-commerce.md` §28. Where: https://hackernoon.com (Write). Publish free; do not enter paid/story-boost programs.

Title: `The Agent Bought Wrong. Who Pays? Why Dispute Evidence Should Not Come From a Model`
Subtitle: `Signed mandates, deterministic checks and sealed bundles for agentic commerce.`
Dek/story:
```
Logs prove an agent ran; a model summary argues what it meant; neither proves what the human allowed. A signed mandate fixes the scope. A plain-code evaluator (canonical JSON, Ed25519, integer minor units, SHA-256 bundle seal) decides whether one purchase fits, splits at the cap when it does not, and sends weak evidence to human review. Policy MS-POLICY-1 is open: https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md. Reference engine: https://github.com/codered-dot/income-engine/tree/main/mandatescope. Not legal advice. Tags: ai, agents, payments, security, open-source.
```

### Wave 3 — day 2–3 (12 platforms)

All Wave 3 listings are free. Never choose a paid option or enter card data.

#### 16. Smithery — MCP server listing
Copy file: `mandatescope/distribution/02-registries-and-protocols.md` §11. Where: https://smithery.ai. Sign in with GitHub as CodeRed; publish server.
```
Name: MandateScope
Description: Deterministic scope verifier for AI-agent purchases. Five local tools: verify_mandate, evaluate_purchase, seal_evidence, review_dispute, get_policy. Signed mandates in, deterministic verdicts out. No network, no model in the decision path. Policy MS-POLICY-1; not legal advice.
Connection: npx -y mandatescope mcp (stdio)
Repository: https://github.com/codered-dot/income-engine/tree/main/mandatescope
```

#### 17. Glama — MCP directory
Copy file: `mandatescope/distribution/02-registries-and-protocols.md` §12. Where: https://glama.ai/mcp/servers. Add MCP server with repo URL; license MIT; claim under CodeRed.
```
Title: MandateScope — deterministic evidence for AI-agent purchase disputes
Description: Open standard and MCP server for checking AI-agent purchases against a signed human mandate (Ed25519), sealing evidence bundles and reviewing disputes under policy MS-POLICY-1. Tools: verify_mandate, evaluate_purchase, seal_evidence, review_dispute, get_policy. No model in the decision path; no network. Not legal advice.
Install: npx -y mandatescope mcp
```

#### 18. mcp.so — MCP server submission
Copy file: `mandatescope/distribution/02-registries-and-protocols.md` §13. Where: https://mcp.so. Submit / Add server; repository below; license MIT.
```
Name: mandatescope
Short description: Verify AI-agent purchase mandates and review disputes deterministically. 5 tools, zero network, no LLM in the loop.
Long description: MandateScope gives MCP clients a neutral scope verifier for agentic purchases. A principal signs a spending mandate; evaluate_purchase returns WITHIN_MANDATE, HUMAN_APPROVAL_REQUIRED, PARTIAL_EXCESS, OUTSIDE_MANDATE or INSUFFICIENT_EVIDENCE with findings tied to policy MS-POLICY-1. seal_evidence hashes a bundle; review_dispute allocates an amount to principal or merchant, splits at the cap, or sends weak evidence to human review. MIT licence. Not legal advice.
Command: npx -y mandatescope mcp
Repository: https://github.com/codered-dot/income-engine/tree/main/mandatescope
```

#### 19. PulseMCP — MCP directory
Copy file: `mandatescope/distribution/02-registries-and-protocols.md` §14. Where: https://www.pulsemcp.com. Use "Submit a server"; category Security or Finance; free listing.
```
Server name: MandateScope
One-liner: Deterministic proof of what a human allowed when an AI agent buys, with a dispute policy.
Description: Local stdio MCP server with five tools: verify_mandate, evaluate_purchase, seal_evidence, review_dispute, get_policy. Checks a purchase against a signed Ed25519 mandate, seals the evidence bundle with SHA-256, and maps a dispute to PRINCIPAL_BEARS, MERCHANT_BEARS, SPLIT or HUMAN_REVIEW. No network, no model calls. Not legal advice.
Install: npx -y mandatescope mcp
Repository: https://github.com/codered-dot/income-engine/tree/main/mandatescope
```

#### 20. AlternativeTo — software listing
Copy file: `mandatescope/distribution/02-registries-and-protocols.md` §19. Where: https://alternativeto.net (Add software). License MIT; link repo and site.
```
Name: MandateScope
Tagline: Open evidence standard for who pays when an AI agent buys wrong
Description: MandateScope is a free, open-source, zero-dependency tool for merchants, PSPs, agent platforms and buyers. It verifies a signed spending mandate (Ed25519), evaluates a purchase against limits, merchants, items, categories and approval thresholds, seals an evidence bundle with SHA-256, and returns a deterministic dispute determination under policy MS-POLICY-1. Includes CLI, library, HTTP API and stdio MCP server. Not legal advice.
Licence: MIT · Platforms: Windows, macOS, Linux (Node 20+)
Alternatives to: manual chargeback evidence tools, closed merchant dispute-defense demos
Links: https://github.com/codered-dot/income-engine/tree/main/mandatescope · https://codered-dot.github.io/income-engine/mandatescope/
```

#### 21. SaaSHub — product listing
Copy file: `mandatescope/distribution/02-registries-and-protocols.md` §20. Where: https://www.saashub.com (Submit product). Free account; do not buy featured placement.
```
Name: MandateScope
Tagline: Prove what the human allowed when an AI agent buys wrong — deterministic dispute evidence.
Description: Open-source engine plus hosted dispute reviews for agent-initiated purchases. Signed mandate in, deterministic verdict out; policy MS-POLICY-1 allocates the amount or sends weak evidence to human review. Free CLI, API and MCP server; hosted review $2 per case when the pay door opens. x402 USDC or team API key. Not legal advice.
Category: Payments, Developer Tools, AI Agents
Links: https://github.com/codered-dot/income-engine/tree/main/mandatescope · https://codered-dot.github.io/income-engine/mandatescope/
```

#### 22. BetaList — pre-launch listing
Copy file: `mandatescope/distribution/02-registries-and-protocols.md` §21. Where: https://betalist.com (Submit). Free queue only; never select paid skip-the-queue.
```
Name: MandateScope
Tagline: Prove what the human allowed when an AI agent buys wrong.
Description (short): An open standard and deterministic verifier that decides whether an AI-agent purchase was inside the human's signed mandate, and who bears the amount when it was not. Free open-source CLI and MCP server; hosted dispute reviews open at launch. Not legal advice.
URL: https://codered-dot.github.io/income-engine/mandatescope/
```

#### 23. F6S — company profile
Copy file: `mandatescope/distribution/04-germany-europe.md` §38. Where: https://www.f6s.com. Create free CodeRed profile; do not apply to paid programs or accelerators.
```
Company: CodeRed Engineering
Website: https://codered-dot.github.io/income-engine/mandatescope/
Tagline: Open evidence standard for who pays when an AI agent buys wrong.
Description: CodeRed Engineering builds free and paid tools for the agent economy. MandateScope is an open standard (MS/1) and deterministic verifier for agent-initiated purchases: signed mandates, sealed evidence bundles, policy MS-POLICY-1, anonymised precedent register. MIT-licensed engine, CLI, API and MCP server. Hosted dispute review: $2 per case via x402 or team API key when the pay door opens. Not legal advice.
Industry: Financial Technology, Developer Tools, Artificial Intelligence
Stage: Pre-seed / Bootstrapped
```

#### 24. Crunchbase — company profile
Copy file: `mandatescope/distribution/04-germany-europe.md` §39. Where: https://www.crunchbase.com. Free profile; no funding claims; state bootstrapped; use official brand name only.
```
Name: CodeRed Engineering
Short description: Open tools and standards for the agent economy; maker of MandateScope.
Long description: CodeRed Engineering publishes MandateScope, an open evidence standard (MS/1) and deterministic scope verifier for AI-agent purchases. A principal signs an Ed25519 spending mandate; plain code checks purchases against limits, merchants, items and approval thresholds; sealed evidence bundles become dispute determinations under policy MS-POLICY-1 (principal bears, merchant bears, split at the cap, human review). The engine is MIT-licensed with CLI, HTTP API and stdio MCP server. A hosted dispute review and an anonymised precedent register are in pre-launch. Not legal advice.
Categories: Artificial Intelligence, Payments, Fintech, Open Source, Developer Tools
Website: https://codered-dot.github.io/income-engine/mandatescope/
```

#### 25. Hugging Face — conformance dataset
Copy file: `mandatescope/distribution/02-registries-and-protocols.md` §15. Where: https://huggingface.co/new-dataset. Upload `conformance/vectors.json`, `spec/mandate-scope-1.md`, `src/citations.js`; license MIT; data-only visibility.

Title: `MandateScope conformance vectors (MS/1, MS-POLICY-1)`
Card:
```
Deterministic conformance vectors for the MandateScope v1 evidence standard for AI-agent purchase disputes. Contains two Ed25519-signed mandates (base and approval-threshold), nine purchase scenarios with optional approvals and prior ledgers, and the expected evaluation and dispute outcomes under policy MS-POLICY-1. Test keys are derived from fixed 32-byte seeds (0x07, 0x0b) and are public; never use them for real mandates. The generator that produced this file recomputes every expected value from the reference engine and refuses to emit a vector that disagrees. Spec: https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md. Code: https://github.com/codered-dot/income-engine/tree/main/mandatescope. Not legal advice.
```

#### 26. Kaggle Datasets — conformance and policy dataset
Copy file: `mandatescope/distribution/02-registries-and-protocols.md` §16. Where: https://www.kaggle.com/datasets (New Dataset). Upload `vectors.json` and the spec; MIT licence.

Title: `MandateScope conformance vectors for AI-agent purchase mandates`
Subtitle: `Signed mandates, purchases and expected deterministic verdicts under policy MS-POLICY-1`
Description:
```
Nine deterministic scenarios for an open standard on agent-initiated purchase disputes: within mandate, above per-transaction cap, above remaining total cap, denied merchant, missing approval, valid approval, approval bound to another purchase, expired mandate and inconsistent purchase total. Includes signed tokens, expected decisions, amounts and reason codes. Public test keys only. Spec and reference engine: https://github.com/codered-dot/income-engine/tree/main/mandatescope. Not legal advice.
```

#### 27. Zenodo — DOI for the specification
Copy file: `mandatescope/distribution/02-registries-and-protocols.md` §18. Where: https://zenodo.org (New upload). Upload `spec/mandate-scope-1.md`, `conformance/vectors.json`, `LICENSE` and raw/zip copies of `src/`; creator CodeRed Engineering (organisation), never a personal name.

Title: `MandateScope Specification MS/1 v1.0.0 — evidence standard and dispute policy for AI-agent purchases`
Description:
```
Normative specification, policy MS-POLICY-1 and nine deterministic conformance vectors for checking AI-agent purchases against a signed human mandate and allocating disputed amounts between principal and merchant. Includes the canonical JSON rules, Ed25519 envelope formats, evidence bundle seal, evaluation order and precedent record format. Test keys are public. Not legal advice. MIT licence.
```
Creators: `CodeRed Engineering` · Keywords: `AI agents, agentic commerce, payment disputes, mandates, evidence standard, Ed25519` · Licence: MIT for code and vectors; CC BY 4.0 for the specification text.

## 7. Finish checklist

- [ ] Build checks passed (110 engine tests, 32 site tests, 76-URL local smoke, 23-file pack).
- [ ] Pages run succeeded; live smoke passed; `/mandatescope/` shows the canonical URL.
- [ ] `mandatescope@1.0.0` published; `npx -y mandatescope@1.0.0 demo` works.
- [ ] GitHub release `v1.0.0` exists; ten topics present.
- [ ] Hosted API (if enabled): health, pricing, unpaid 402, one $2 paid smoke (or recorded "API not hosted").
- [ ] Wave 1 posted on all ready platforms (8 listed), Wave 2 (7 listed), Wave 3 (12 listed); skipped platforms recorded with the reason.
- [ ] No secrets, real personal names, raw tokens or unverified claims in any post.
- [ ] No extra spend beyond the single $2 smoke; no paid promotion; no cold email or DM.
