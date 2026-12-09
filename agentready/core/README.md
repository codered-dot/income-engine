# agentready-core

The audit engine behind AgentReady. It fetches one public page, runs eleven checks worth 100 points, and returns a typed report with evidence and fixes.

Dependency-light: only `fetch`, `URL`, `AbortController` and `performance`. The same build runs in Node, Cloudflare Workers and the Apify Actor.

## Install

```bash
npm install agentready-core
```

Published on npm at https://www.npmjs.com/package/agentready-core. From this repository, build it first:

```bash
cd agentready/core && npm run build
```

## Use

```ts
import { auditSite, AuditError } from 'agentready-core';

try {
  const report = await auditSite('example.com');
  console.log(report.score, report.grade);
  for (const fix of report.fixes) console.log(fix.points, fix.title);
} catch (error) {
  if (error instanceof AuditError) {
    console.error(error.code, error.message);
  }
}
```

### Options

| Option | Default | Meaning |
| --- | --- | --- |
| `timeoutMs` | 8000 | Timeout for one request. |
| `totalTimeoutMs` | 25000 | Deadline for the whole audit. |
| `maxBytes` | 2 MiB | Maximum body read from one response. |
| `maxRequests` | 14 | Hard cap on HTTP requests. |
| `userAgent` | `AgentReadyBot/0.1 …` | User agent for every request. |
| `allowPrivate` | false | Allow localhost and private addresses. Tests and local development only. |
| `renderer` | none | Optional headless renderer for the raw vs rendered text comparison. |
| `fetcher` | global `fetch` | Injectable fetch for tests. |
| `now` | new Date() | Clock override for deterministic tests. |

### Errors

`auditSite` throws `AuditError` with a `code`:

`invalid-url`, `blocked-url`, `robots-blocked`, `timeout`, `http-error`, `unsupported-content`, `too-large`, `network`, `login-required`, `rate-limited`, `too-many-requests`, `internal`.

Messages are written for the end user. Do not show raw stack traces.

### Report

The full type is exported as `Report`. Main fields:

- `score`, `grade`
- `checks[]`: `id`, `title`, `maxScore`, `score`, `status`, `summary`, `evidence[]`, `fix`
- `fixes[]`: prioritized by points available
- `stats`: status, TTFB, bytes, requests, HTTPS
- `limits`: timeout, byte cap, user agent, `robotsRespected: true`

## Privacy and crawl rules

- Fetches the `robots.txt` rules for the audit bot before the page and before every redirect hop.
- Stops at robots disallow, HTTP 401 and login forms.
- One request per URL and `Accept` variant. The Markdown probe adds one request to the same URL with a different `Accept` header.
- No cookies, no authorization headers, no personal data stored.
- Blocks private, loopback, link-local and metadata addresses; blocks non-standard ports; stops cross-domain redirects.

## Tests

```bash
npm test        # vitest, fixtures only, no live network
npm run build   # tsc -> dist
```

## Checks

See [CHECKS.md](CHECKS.md) for the scoring rules and the fix for every check.
