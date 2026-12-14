The AI Readiness Index is now a JSON API at `https://data.codered-engine.workers.dev`. One call returns the score, the grade, the rank and all 11 checks for a single domain. A key comes from one POST, with no email and no signup form, and the free plan allows 100 calls a day. Here is what the data is, what a response contains, and three things you can build in an afternoon.

## What the index contains

Start with `/v1/meta`. It answers "what is in here" without a second document, and needs a key but no parameters. It returns `domain_count`, the size of the index today, next to the stable facts: `check_count: 11`, `total_points: 100`, `category_count: 9` and `method_version: "1.0.0"`.

So the index holds several hundred public sites. The ones the crawler can fetch are scored, and the rest are listed with the reason they were not. Every scored site keeps one row per day, taken from our daily crawl. Every row has a score out of 100, a grade, a rank, a category and a check time in UTC. The crawl starts at 05:41 UTC each day, so a record you read in the morning describes the site as it was a few hours earlier.

The 11 checks are the ones the method scores, with the points each can give: AI crawler access 10, llms.txt 10, MCP endpoint 6, markdown negotiation 8, XML sitemap 6, structured data 12, semantic HTML 12, content extractability 12, answer signals 12, machine interfaces 6, and performance and safety 6. They add up to 100. Each check reports a score, a maximum and a status of `pass`, `partial` or `fail`, which is more useful than the total on its own: the total does not say where the missing points went.

The set changes as sites are added or drop out, so any count printed in a text goes stale. Read `domain_count` from `/v1/meta` instead. It is the number of the day, and it is the one to trust, including over this text.

## What one call returns

```
curl https://data.codered-engine.workers.dev/v1/domain/netlify.com \
  -H "Authorization: Bearer $CODERED_API_KEY"
```

The shape of the answer for `netlify.com`, trimmed to the fields that carry the story. Values that a crawl can change are placeholders; the maximum of each check is fixed.

```json
{
  "domain": "netlify.com",
  "category": "developer",
  "score": "<0-100>",
  "grade": "<band>",
  "rank": "<position>",
  "checked_at": "<time of the last crawl>",
  "method_version": "1.0.0",
  "checks": [
    { "id": "robots-ai", "name": "AI crawler access", "score": "<0-10>", "max": 10, "status": "<pass|partial|fail>" },
    { "id": "llms-txt", "name": "llms.txt file", "score": "<0-10>", "max": 10, "status": "<pass|partial|fail>" },
    { "id": "mcp", "name": "MCP endpoint", "score": "<0-6>", "max": 6, "status": "<pass|partial|fail>" },
    { "id": "markdown-negotiation", "name": "Markdown negotiation", "score": "<0-8>", "max": 8, "status": "<pass|partial|fail>" },
    { "id": "sitemap", "name": "XML sitemap", "score": "<0-6>", "max": 6, "status": "<pass|partial|fail>" },
    { "id": "structured-data", "name": "Structured data", "score": "<0-12>", "max": 12, "status": "<pass|partial|fail>" },
    { "id": "semantic-html", "name": "Semantic HTML", "score": "<0-12>", "max": 12, "status": "<pass|partial|fail>" },
    { "id": "extractability", "name": "Content extractability", "score": "<0-12>", "max": 12, "status": "<pass|partial|fail>" },
    { "id": "answer-signals", "name": "Answer signals", "score": "<0-12>", "max": 12, "status": "<pass|partial|fail>" },
    { "id": "machine-interfaces", "name": "Machine interfaces", "score": "<0-6>", "max": 6, "status": "<pass|partial|fail>" },
    { "id": "performance-safety", "name": "Performance and safety", "score": "<0-6>", "max": 6, "status": "<pass|partial|fail>" }
  ]
}
```

The array is the useful half. `sitemap` can fail completely on a site that still scores in the high eighties, and `machine-interfaces` can sit near zero in the same record. A dashboard that shows only the grade hides both.

Schemes and a leading `www.` are stripped, so `https://www.netlify.com/` and `netlify.com` return the same record. An unknown domain returns 404 with `{"error":{"code":"domain_not_found"}}`, so a caller can tell "not measured" from "measured and bad" without a second request.

## Three things you can build in an afternoon

### A directory that ranks itself

Fetch `/v1/scores` page by page, store the rows, and render them in rank order. `limit` defaults to 25 and accepts up to 100, so two pages cover an index of a few hundred rows. A `limit` above 50 counts as a bulk pull, and the free plan allows 20 of those a day, which is enough for one rebuild.

Filter with `category` and `grade` for a vertical: `?category=developer` for a developer-tools list, `?grade=A` for the shortlist. Because the index is re-scored daily, the page re-orders itself without you adding a row by hand. Cache the JSON for the day and rebuild once after the crawl.

### An alert when a competitor's score drops

Read `/v1/domain/{name}` for a short list of domains, store yesterday's `score` and `checks`, and compare. Send a message when the total falls, and put the checks that fell in the same message, because "78 to 74" is not actionable and "robots-ai 10 to 4" is.

One caveat from the live data: `/v1/meta` reports `change_count: 0` today, so the index does not hand you a diff you can subscribe to yet. Keep your own previous record; that also covers what the API does not diff yet.

### An agent that checks a site before it scrapes it

Before your agent fetches a target, ask for its record. The `robots-ai` check is the site's AI crawler access, `extractability` says whether the content survives without a browser, and `markdown-negotiation` says whether the server offers a markdown version. An agent that skips a domain with `robots-ai` at 0 avoids the block it would otherwise hit on the first request.

One GET, JSON in and out, CORS open for GET: the same code runs in a browser tab and in a worker.

## The free tier and the two paid plans

`POST /v1/keys` returns `plan: "free"`, `limit_per_day: 100` and a key that is shown once; only a hash is stored. 100 calls a day covers every example above for a small list, and 20 bulk pulls a day covers the directory.

Pro is 10,000 calls a day for $19 a month. Team is 100,000 calls a day for $79 a month. Both are billed outside the API and switched on for the key by us, because no payment provider runs in the worker; there is no checkout page to complete. When a quota is spent the API answers 429 with `retry_after` and `resets_at`, and the quota resets at 00:00 UTC. Every response carries the state in its headers, so a client can slow down before it is refused.

## How to do it with Codered Data API

The [documentation page](https://data.codered-engine.workers.dev/) lists every endpoint with a live example, and the [OpenAPI document](https://data.codered-engine.workers.dev/openapi.json) is there for a client generator.

1. Make a key: `curl -X POST https://data.codered-engine.workers.dev/v1/keys -d '{}'`. Store it as `CODERED_API_KEY`.
2. Read `/v1/meta` once at start-up. If `method_version` changed, re-read the check list before you render it.
3. Fetch one domain with `/v1/domain/{domain}` and keep the whole `checks` array, not only the score.
4. Page through `/v1/scores?limit=100&offset=0` and `offset=100` for the full set.
5. Store one row per domain per day and compare with the previous row. That comparison is the alert.

For the single-page side of the same question, the [free agent readiness checker](https://tools.codered-engine.workers.dev/agent-readiness) scores one URL with no key, and [the AI Readiness Index site](https://aiindex.codered-engine.workers.dev/) shows the ranking and the evidence behind each score. The [living report](/ai-readiness-report/) reads the same data and shows what the index looks like as a whole.

New to the subject? [How to make your site readable by AI agents](/make-site-readable-by-ai-agents/) covers the layers the checks test, and [the audit API in ten minutes](/audit-api-quickstart/) shows the same key-and-call pattern.

## FAQ

### Do I need a key to read the index site?

No. The ranking site is public and needs no key. The key is for the JSON API, where every call counts against a daily quota.

### How fresh is one record?

The crawl runs once a day, starting at 05:41 UTC. Every record carries `checked_at`, so you can decide whether a score is old enough to matter before you display it.

### What happens when a domain is not in the index?

You get a 404 with `domain_not_found`. The index is a fixed list of public sites, not a scanner on demand; for any other URL use the free checker.
