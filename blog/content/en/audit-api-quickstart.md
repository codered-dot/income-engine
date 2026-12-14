The audit API takes one public URL and returns an agent-readiness report: a score out of 100, a grade, all 11 check results, the failed checks with the points they cost, and a ranked list of fixes. You need one key and one POST request. A free key covers 50 calls a month at 60 requests per minute, which is enough to audit a site and its main pages.

## Create a key

Send a POST to `/v1/keys`. For a free key, the body carries an email address. The API stores only a SHA-256 hash of it, and one key is allowed per address.

```bash
curl -sS -X POST https://audit-api.codered-engine.workers.dev/v1/keys \
  -H 'content-type: application/json' \
  -d '{"email":"agent@example.com"}'
```

The response is `201` and contains the plaintext `key`, a public `key_id`, the `tier`, the monthly quota and the rate limit. The key is shown once and never stored in plaintext, so save it before you close the terminal.

For a paid key, start the `audit-api-gateway` Actor on Apify first and send its run id instead:

```bash
curl -sS -X POST https://audit-api.codered-engine.workers.dev/v1/keys \
  -H 'content-type: application/json' \
  -d '{"apify_run_id":"<run-id-from-the-apify-url>"}'
```

A paid key has no monthly cap, allows 300 requests per minute, and each call is charged as an `api-call` event at 0.01 USD on that run. The API never charges a card.

## Run the first audit

```bash
curl -sS -X POST https://audit-api.codered-engine.workers.dev/v1/audit \
  -H 'authorization: Bearer <your-key>' \
  -H 'content-type: application/json' \
  -d '{"url":"https://example.com"}'
```

The `url` field accepts a full URL or a bare domain. Two optional fields change the output:

- `max_fixes` sets how many fixes come back, from 0 to 10. The default is 3, highest points first.
- `include_evidence` adds the failing evidence lines to each failed check. It costs tokens, so leave it off for a first pass.

The audit reads `robots.txt` first, makes at most 14 requests, and stops at a login wall or a cross-domain redirect. If the page is behind a login, the report will say so instead of guessing.

## Read the report

The response has a fixed shape:

- `score` is an integer from 0 to 100, and `grade` runs from A+ to F.
- `summary` is a short line such as "7/11 checks pass".
- `checks` lists all 11 checks with `id`, `score`, `max_score` and a `status` of `pass`, `partial` or `fail`.
- `failed_checks` lists the checks that lost points, with `points_lost` and, when you ask for it, `evidence`.
- `fixes` is the ranked list: each item has `points`, `title` and `detail`.
- `stats` holds response facts such as time to first byte, HTML size, request count and whether HTTPS was used.

Read the fixes first. They are sorted by the points they recover, so the first item is the best use of an afternoon. Then read `failed_checks` to see why the points were lost. A check can be `partial`: the page has some of the signal, not all of it.

Do not treat the score as a grade for the whole site. It describes one page at one moment. A homepage and a pricing page can differ by 20 points because of a missing description or a blocked crawler.

## Know the limits and the headers

Every successful response carries usage headers: `X-Usage-Used`, `X-Quota-Left` and `X-RateLimit-Remaining`. Read them instead of guessing when the quota runs out.

The error codes are specific, and each one points at a different fix:

- `invalid_json` or `invalid_body`: the request body is malformed or has an unknown field.
- `invalid_url`: the URL cannot be parsed or is not public.
- `blocked_url`: the target is a private address or a blocked host.
- `robots_blocked`: the site's `robots.txt` refuses the audit user agent.
- `login_required`: the page redirected to a login.
- `upstream_timeout` or `upstream_unreachable`: the target did not answer in time.
- `quota_exceeded`: the monthly units are used up.
- `rate_limited`: too many requests per minute.

The API also answers `413` for a body above 16 KB, `415` for a content type other than JSON, and `504` when the target is too slow. The request timeout is 20 seconds.

## Put it in a script

A small script turns the API into a check you can run on every deploy:

```bash
#!/usr/bin/env bash
set -euo pipefail
KEY="${AUDIT_API_KEY:?set AUDIT_API_KEY}"
URL="${1:?usage: audit.sh https://example.com}"

curl -sS -X POST https://audit-api.codered-engine.workers.dev/v1/audit \
  -H "authorization: Bearer $KEY" \
  -H 'content-type: application/json' \
  -d "{\"url\":\"$URL\",\"max_fixes\":5}" \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const r=JSON.parse(s);console.log(r.score,r.grade,r.summary);for(const f of r.fixes)console.log("-",f.points,f.title)})'
```

Keep the key in an environment variable, never in the repository. If the script runs in CI, store it as a secret and rotate it if it leaks. A key cannot be recovered after creation, only replaced.

For a first look before you write code, `GET /openapi.json` describes every endpoint and schema, and `GET /llms.txt` is a short guide for agents. `GET /v1/usage` returns the units used, the quota left and the rate limit for the current key.

## How to do it with the AgentReady Audit API

1. Open the [AgentReady Audit API](https://audit-api.codered-engine.workers.dev/) and read the endpoint list.
2. Create a free key with `POST /v1/keys` and save the returned key.
3. Run one audit with `POST /v1/audit` and read the score and the first fix.
4. Add the call to a script or a scheduled job, with the key in an environment variable.
5. Compare two runs after a change to confirm the score moved for the reason you expected.

The same checks are available as a hosted MCP tool if you work inside an AI client: [what an MCP server does, in plain terms](/what-is-mcp/) explains the handshake. For the wider picture of what the checks measure, start with [what agent readiness means for a website](/what-is-agent-readiness/).

## FAQ

### Does the free key expire?

The free tier is a monthly quota, not a trial: 50 calls per month, reset at the start of each UTC month. The key stays valid while it is used within that quota.

### Can I audit a local or private URL?

No. The API only accepts public addresses and rejects private ranges with `blocked_url`. To test a staging site, put it behind a public hostname and allow the audit user agent in `robots.txt`.

### What happens when the quota is used up?

The API answers `402` with `quota_exceeded`. A paid key linked to an Apify run has no monthly cap, so that is the path for steady use.
