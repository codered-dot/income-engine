Before a site can be scored, it has to answer a plain HTTP request. On 11 December 2026 our engine could not score 133 of 300 listed home pages: 98 of them had a robots.txt the crawler had to respect, and 25 answered HTTP 403.

## The 11 December read, reason by reason

| Reason | Sites | Share of 300 |
| --- | --- | --- |
| `robots.txt` did not allow a usable crawl | 98 | 32.7% |
| The site refused the request with HTTP 403 | 25 | 8.3% |
| Rate limited | 4 | 1.3% |
| No answer within 30 seconds | 4 | 1.3% |
| Redirected to a different domain | 2 | 0.7% |
| **Not scored** | **133** | **44.3%** |

The numbers are from our own engine, on a fixed list, and the date is the day the list was read. They are not a sample of the web. They are what happened when one crawler with a normal user agent asked 300 home pages for their HTML.

## Before and after: the same list, two dates

The index was read again on 13 December 2026 at 18:17 UTC. Same 300 listed domains:

| Snapshot | Listed | Scored | Blocked | Unreachable |
| --- | --- | --- | --- | --- |
| 11 December 2026, 04:17 UTC | 300 | 167 | 133 | counted in the 133 |
| 13 December 2026, 18:17 UTC | 300 | 105 | 190 | 5 |

The 13 December snapshot breaks its 190 blocked down as 173 robots.txt refusals, 14 HTTP errors and 3 rate limits. The categories are not identical across the two reports (the earlier one has its own timeout and redirect rows), so compare the total and the direction, not the sub-rows: between the two reads, the number of home pages that could be scored fell from 167 to 105 and the blocked total rose to 190. The index reports what the crawler received on the day; it does not assume the site changed.

A second before-and-after shows the same rule on one URL. On 12 December 2026 the netlify.com run scored 0 of 6 on its sitemap check with the message "This page needs too many requests to audit. Try a smaller page." On 14 December 2026 the same check read `sitemap-index.xml` and scored 6 of 6; the site total moved from 83.5 to 94.5 points. We cannot tell from the two JSON files which side changed, and the report does not guess: it records the refusal as a gap on one date and the answer on the other.

## The five blocks, and what each one means

**1. `robots.txt` (98 sites, 32.7%).** An engine that respects `robots.txt` stops when the file forbids it. That is correct behaviour, and it is why this is the biggest single reason for a missing score: many files exclude all bots except search engines, or a CDN default ships `Disallow: /` for user agents it does not recognise. This is the block you control completely. A named group for each agent you want to allow is the fix:

```txt
User-agent: *
Allow: /

User-agent: GPTBot
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: PerplexityBot
Allow: /

Sitemap: https://example.com/sitemap.xml
```

A crawler reads the most specific group that matches it. If you block `CCBot` explicitly and then write `User-agent: *` with `Allow: /`, the explicit block still wins.

**2. HTTP 403 (25 sites, 8.3%).** A 403 is a refusal after the request arrived: a firewall, a bot-management product, or a rule that allows only known browsers. It is not always aimed at you; a data-centre address range or a non-browser user agent can trip a rule nobody wrote on purpose. Test it the way a crawler sees it:

```bash
curl -s -o /dev/null -w "%{http_code}\n" -A "AgentReadyBot/0.1" https://example.com/
curl -s -o /dev/null -w "%{http_code}\n" -A "Mozilla/5.0 (compatible; GPTBot/1.0)" https://example.com/
```

If the first line is 200 and the second is 403, the block is the user agent. If both are 403, it is the network or a challenge page.

**3. Rate limits (4 sites, 1.3%).** A 429 is honest: the site is up and is asking you to slow down. For a crawler it means "retry later", not "you are banned".

**4. Timeouts (4 sites, 1.3%).** Thirty seconds with no answer. Either the host is down, or the home page is too heavy for the first byte to arrive within the limit.

**5. A redirect to another domain (2 sites, 0.7%).** The URL redirected somewhere the engine was not asked to measure. Following it would measure a site that was not in the list.

## Why an audit must test this before you pay

An audit that cannot reach your site cannot score it. If the machine that runs the checks gets a 403 on the home page, the honest output is a gap and a wait, not a report full of zeros. Our rule is that the 24-hour delivery clock starts when the site is reachable, not when the payment clears. If your site blocks the check, you are told before you pay. If it is a firewall rule you can relax for an hour, that is usually the whole fix.

## What not to do

- **Do not allow everything to everything.** Before adding a block, confirm what you want to exclude. `robots.txt` is not access control, but it is not an invitation either.
- **Do not fake a user agent.** Spoofing `Googlebot` to bypass a block is a lie with a support cost, and it will be rate limited or banned. Identify your crawler honestly and ask for access.
- **Do not remove a block just to raise a score.** A named exclusion is a decision. The audit measures what is reachable, not what flatters you.

## How to do it with the robots.txt AI crawler checker

The [robots.txt AI crawler checker](https://freetools.codered-engine.workers.dev/tools/robots-ai-checker) shows whether GPTBot, ClaudeBot, PerplexityBot, Google-Extended, CCBot and ChatGPT-User may fetch a site, with the exact rule that allows or blocks each one. The [guide to checking AI crawler access](/how-to-check-ai-crawler-access/) covers the named agents and wildcard groups, and [the AI crawler access checklist](/ai-crawler-access-checklist/) is the short ordered version.

## FAQ

### Why can't my site be audited?

The usual reasons are a `robots.txt` rule that forbids the crawler, a firewall rule that returns HTTP 403, a rate limit, a timeout, or a redirect to a different domain. The 11 December read above has the counts for each on our own list.

### Does blocking AI crawlers hurt my Google ranking?

Blocking an AI agent is a separate decision from allowing search crawlers. `User-agent: GPTBot` does not block Googlebot, and `robots.txt` groups are read per agent. Decide what you want each agent to do, write it down, and do not expect a ranking effect in either direction.

### What happens if my site blocks the audit after I pay?

The reachability test runs before the work starts, so you hear about a block before you pay. If the site becomes unreachable after payment, the 24-hour clock starts when the site is reachable again, not when the payment clears.

If you want the eleven checks run on your own site, [the audit is $149](/audit/) for one site of up to ten pages. I test reachability before the work; the 24-hour clock starts when your site is reachable, payment is by card, and the PDF report with the raw values and fix order arrives with a free re-check within 7 days.
