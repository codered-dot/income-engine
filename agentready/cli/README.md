# agentready-cli

Score how well a website can be read and used by AI agents. Eleven checks, 100
points, a letter grade and a prioritized fix list with copy-paste code.

```bash
npx agentready-cli example.com
```

> The npm name `agentready` is already used by an unrelated package, so this CLI
> publishes as `agentready-cli`. The binary is still named `agentready`: after
> `npm install -g agentready-cli`, run `agentready <url>`.

The same engine powers the [AgentReady web app](../web) and the Apify Actor.
The package and the CLI share one code path, so a score in CI matches a score
in the browser.

## Install

```bash
# one-off run
npx agentready-cli example.com

# global
npm install -g agentready-cli
agentready example.com
```

Requires Node 20 or newer. The package is MIT licensed.

> This folder is the publish source. Publish `@agentready/core` from
> `agentready/core` first, then run `npm run build && npm publish` from
> `agentready/cli`. The CLI depends on the core package, so both must be on npm
> before `npx agentready-cli` works. Until then, use `node dist/bin.js <url>`
> from a checkout.

## Usage

```text
agentready <url> [options]

  --json              Print the full report as JSON
  --markdown          Print a Markdown report, ready for a pull request comment
  --min-score <n>     Exit with code 2 when the score is below n (0-100)
  --timeout <ms>      Timeout per request in milliseconds (default 8000)
  --output <file>     Write the report to a file
  --no-color          Disable ANSI colour
  --allow-private     Allow localhost and private addresses (local development only)
  --version           Print the version
  --help              Show this help
```

The text report fits 78 columns and stays readable without colour. It shows the
score, grade, every check with its status, evidence for checks that do not pass,
and the five fixes that recover the most points.

### Exit codes

| Code | Meaning |
| ---: | --- |
| 0 | Audit finished and met `--min-score` when one was set |
| 1 | The audit could not finish (bad URL, robots block, login wall, timeout) |
| 2 | The score is below `--min-score` |
| 64 | Usage error |

`--min-score` turns the CLI into a gate. Add it to CI and a pull request that
makes the site less agent-readable fails the check.

```bash
npx agentready-cli https://example.com --markdown --min-score 80 --output agentready.md
```

### JSON

`--json` prints the exact `Report` object: score, grade, checks, evidence,
fixes, timing and limits. It is stable enough to post-process:

```bash
npx agentready-cli example.com --json | jq '.score, .fixes[0].title'
```

## GitHub Action

`action.yml` is a composite Action. It runs the audit, posts or updates one pull
request comment (identified by an HTML marker), and fails the job when the audit
fails or the score is below the minimum.

```yaml
name: AgentReady
on: pull_request
permissions:
  contents: read
  pull-requests: write
jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: codered-dot/income-engine/agentready/cli@main
        with:
          url: https://example.com
          min-score: 80
```

The Action uses `npx agentready-cli@latest`, so publish the npm package first.
`agentready/cli/.github/workflows/agentready-pr.yml` is a standalone workflow
that does the same without the Action; copy it to your repository and set the
repository variable `AGENTREADY_URL`.

The comment is updated in place on each push, so the pull request does not fill
with duplicate reports. Set `comment: false` to keep the score in the job log
only.

## How the audit behaves

- It sends a clear user agent: `AgentReadyBot/<version> (+repo URL)`.
- It reads and obeys `robots.txt` before the page and on every redirect.
- It makes one request per URL per representation, with a timeout and a request cap.
- It never logs in, never sends cookies and stores no personal data.
- It audits public pages only. `--allow-private` exists for local development
  and tests, never for production use.

The checks, weights, evidence and fixes are documented in
[`../core/CHECKS.md`](../core/CHECKS.md).

## Development

```bash
npm run typecheck
npm test
npm run build
node dist/bin.js --help
```

Tests use fixtures and a local mock server. The default test run makes no live
network requests.
