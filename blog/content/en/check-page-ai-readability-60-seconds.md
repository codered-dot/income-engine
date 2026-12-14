A 60-second check needs three things: one URL that answers without a key, one record you can read, and one number that tells you where to start. The Codered Data API has all three. This page walks through one real call and reads the record it returns. The values in that answer move with each crawl, so the page shows the shape and you read today's numbers from the live call.

You do not need an account for the first step. The preview endpoint is open, capped at 30 requests an hour from one IP address, and cached for ten minutes. That limit is deliberate: it is enough to look, not enough to build on.

## Step 1: call the preview endpoint

Paste this in a terminal, or open the URL in a browser and read the JSON directly.

```
curl -s https://data.codered-engine.workers.dev/v1/preview
```

The response has three parts: a `sample` block that says what you are looking at, a short `domains` list with the top five, and one `record` in full. The trimmed version below keeps the shape of the answer; every value that a crawl can change is a placeholder.

```json
{
  "sample": {
    "is_sample": true,
    "domains_shown": 5,
    "domains_in_index": "<scored sites today>",
    "domains_listed": "<sites tried today>",
    "full_data": "https://data.codered-engine.workers.dev/"
  },
  "method_version": "1.0.0",
  "generated_at": "<time of this answer>",
  "domains": [
    { "domain": "<name>", "score": "<0-100>", "grade": "<band>", "rank": "<position>", "category": "<group>" }
  ],
  "record": {
    "domain": "netlify.com",
    "category": "developer",
    "score": "<0-100>",
    "grade": "<band>",
    "rank": "<position>",
    "checked_at": "<time of the last crawl>",
    "method_version": "1.0.0"
  }
}
```

Read `domains_in_index` first. It comes from the index itself, next to `domains_listed` and a `generated_at` stamp, so it is the number for that day. Any count printed in a text, the docs page included, is older than the response.

## Step 2: read the scores in order

A record gives you four numbers and a date. The score is out of 100, the grade is the band, the rank is the position among all scored domains, and `checked_at` says when the engine last looked. For netlify.com the record we read was grade B, in the high eighties, with the top position in the index.

Rank 1 with a B is the honest picture of this index: nobody has reached the A band yet. A grade is a summary, not a verdict on your business, and a single missing check can hold a good site at B.

## Step 3: find the cheapest points

The record also carries all 11 checks. Sort them by the points they did not earn, which is `max` minus `score`, and work from the top. The maximum of each check is fixed and the same on every site:

| Check | Maximum points |
| --- | --- |
| Structured data | 12 |
| Semantic HTML | 12 |
| Content extractability | 12 |
| Answer signals | 12 |
| AI crawler access | 10 |
| llms.txt file | 10 |
| Markdown negotiation | 8 |
| MCP endpoint | 6 |
| XML sitemap | 6 |
| Machine interfaces | 6 |
| Performance and safety | 6 |

The reading is immediate. In the record we read, a site that parses perfectly still handed back a sitemap the checker rejected, and that was the largest single gap. The second largest was machine interfaces, which is a build task, not a content task.

What you cannot read from this record is why a check failed. The API returns the score and the status, not the evidence line. For that, the [index site](https://aiindex.codered-engine.workers.dev/) shows the page behind the score, and the [free scan](https://tools.codered-engine.workers.dev/scan) re-checks a domain you type in.

## Step 4: check your own domain

The preview shows the top five, so your domain is probably not in it. Two free routes cover the rest.

The [free scan](https://tools.codered-engine.workers.dev/scan) takes a domain and returns the readiness result with no key and no account. It is the fastest way to answer "can an agent read this", and it works on any public site.

A key covers the full index. Keys are free, give you 100 calls a day, and the quota resets at 00:00 UTC. You request one with a POST to the API, the key is shown once, and only a hash is stored. With a key you can call `/v1/domain/<name>` for any domain in the index and read the same record shape you saw above.

If you only want the top of the market, the preview is enough. If you want your own site, take the key or the scan.

One warning about acting on a single record: a score moves when the page changes, so the number you read today is a baseline, not a verdict. [Accessibility regressions](/accessibility-regression-monitoring/) makes the same case for the second run on the markup side.

## How to do it with Codered Data API

The [Codered Data API](https://data.codered-engine.workers.dev/) is the index as JSON: a few hundred public sites, 11 checks, a rank, a category and a change history, with a free preview and a free key at 100 calls a day. Pro is 10,000 calls a day at $19 per month when billing opens, and the team plan is 100,000 calls at $79.

Two details matter before you build on it. Quota is counted per UTC day, and the response headers `x-ratelimit-limit`, `x-ratelimit-remaining` and `x-ratelimit-reset` tell you where you are without a second call. When you go over, the answer is a 429 with `retry_after` and `resets_at` in the body, so a client can wait instead of guessing.

The `change_count` field in `/v1/meta` is 0 today, which means the change history is not being filled yet. If you build a "score dropped" alert, keep your own previous record and compare it. Do not expect the API to hand you the diff.

For a wider build on the same data, [The AI readiness index, as an API](/ai-readiness-index-api/) shows a directory, an alert and an agent that checks a site before it scrapes it. For the checks themselves, [Can AI agents read your site?](/can-ai-agents-read-your-site/) explains what each of the 11 measures.

## FAQ

### Do I need a key for the preview?

No. `/v1/preview` is open, returns CORS headers, and is limited to 30 requests an hour per IP address. The `x-sample` header marks the answer as a sample and `x-full-data` points at the docs.

### How current is a record?

Each record carries `checked_at`, and the index is checked daily. The `checked_at` of a record can be a day older than the `generated_at` of the answer, so a record can be a day old. Use the date in the record, not the date you made the call.

### What does a 404 from `/v1/domain/<name>` mean?

It means the domain is not in the index. The error body uses the code `domain_not_found`. The fix is to request a check through the free scan or to wait for the next crawl; the endpoint does not add domains on demand.
