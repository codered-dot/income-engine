---
title: "When a site blocks bots: 133 of 300 sites we tried to measure"
published: false
description: "On 11 December 2026 our audit engine could not score 133 of 300 listed home pages. 98 of them had a robots.txt it had to respect, 25 answered 403. Here is what each block means, how to test yours, and what to do before you pay anyone for an audit."
tags: webdev, security, ai, http
# No cover image is shipped with this post. Publish without one, or upload your own before you publish.
canonical_url: https://codered-dot.github.io/income-engine/blog/how-to-check-ai-crawler-access/
slug: when-a-site-blocks-bots
---

Before a site can be scored, it has to answer. In our index of 300 listed home pages, 167 were scored on 11 December 2026 and 133 were not. The reasons were recorded one by one, and they are the most common ways a site becomes invisible to an automated reader — including the ones that are nobody's fault.

| Reason | Sites | Share of 300 |
| --- | --- | --- |
| `robots.txt` did not allow a usable crawl | 98 | 32.7% |
| The site refused the request with HTTP 403 | 25 | 8.3% |
| Rate limited | 4 | 1.3% |
| No answer within 30 seconds | 4 | 1.3% |
| Redirected to a different domain | 2 | 0.7% |
| **Not scored** | **133** | **44.3%** |

The numbers are from our own engine, on a fixed list, and the date is the day the list was read. They are not a sample of the web. They are what happened when one crawler with a normal user agent asked 300 home pages for their HTML.

## The five blocks, and what each one means

### 1. `robots.txt` (98 sites, 32.7%)

An audit engine that respects `robots.txt` stops when the file forbids it. That is correct behaviour, and it is why this is the biggest single reason for a missing score: many `robots.txt` files are written to exclude *all* bots except search engines, or a CDN default ships a `Disallow: /` for user agents it does not recognise.

This is the block you control completely. A named group for each agent you want to allow is the fix:

```txt
# Everyone welcome, including AI crawlers.
User-agent: *
Allow: /

User-agent: GPTBot
Allow: /

User-agent: ClaudeBot
Allow: /

User-agent: PerplexityBot
Allow: /

User-agent: Google-Extended
Allow: /

User-agent: CCBot
Allow: /

Sitemap: https://example.com/sitemap.xml
```

Two details that decide whether this works:

- **A crawler reads the most specific group that matches it.** If you block `CCBot` explicitly and then write `User-agent: *\nAllow: /`, the explicit block still wins.
- **`Disallow: /` under `User-agent: *` blocks everything that is not named.** If your file has that line and no group for the agent, the agent is out.

If you *want* to be excluded — that is a legitimate business decision — then say so on the page and skip the audit. A report that scores 0 because you asked to be excluded is a wasted $149.

### 2. HTTP 403 (25 sites, 8.3%)

A 403 is a refusal after the request arrived. In practice it is a firewall, a bot-management product, or a rule that allows only known browsers. Two things are worth knowing:

- **It is not always aimed at you.** A new IP, a data-centre address range, or a user agent that is not a browser can trip a rule that nobody wrote on purpose.
- **You may not be able to reproduce it.** Your browser has cookies, a residential IP, and a fingerprint. `curl` does not.

Test it the way a crawler sees it:

```bash
curl -s -o /dev/null -w "%{http_code}\n" -A "AgentReadyBot/0.1" https://example.com/
curl -s -o /dev/null -w "%{http_code}\n" -A "Mozilla/5.0 (compatible; GPTBot/1.0)" https://example.com/
```

If the first line is 200 and the second is 403, the block is the user agent, not the traffic. If both are 403, it is the network or a challenge page.

### 3. Rate limits (4 sites, 1.3%)

A 429 is honest: the site is up and is asking you to slow down. It is also the one block that resolves itself. For a crawler it means "retry later", not "you are banned".

### 4. Timeouts (4 sites, 1.3%)

Thirty seconds with no answer. Either the host is down, or the home page is so heavy that the first byte never arrives within the limit. This is a real quality signal: a page that cannot answer in 30 seconds will not be quoted by an assistant that has a 5-second budget.

### 5. A redirect to another domain (2 sites, 0.7%)

The URL redirected somewhere the engine was not asked to measure. Correct behaviour: following a redirect to a different registrable domain would measure a site that was not in the list.

## Why an audit must test this before you pay

This is the least glamorous part of the work and the one that saves the most money. An audit that cannot reach your site cannot score it. If the machine that runs the checks gets a 403 on the home page, the honest output is a refund or a wait, not a report full of zeros.

The rule we use: the 24-hour delivery clock starts when the site is reachable, not when the payment clears. If your site blocks the check, you hear it before the work starts. If it is a firewall rule you can relax for an hour, that is usually the whole fix.

## What not to do

- **Do not allow everything to everything.** If you have an admin panel, `robots.txt` is not your access control anyway, but do not advertise it.
- **Do not fake a user agent.** Spoofing `Googlebot` to bypass a block is a lie with a support cost, and it will be rate limited or banned. Identify your crawler honestly and ask for access.
- **Do not remove a block to get a better score.** A named exclusion is a decision. The audit exists to measure what is reachable, not to flatter you.

## Test your own site in one command

```bash
for path in / /robots.txt /sitemap.xml /llms.txt; do
  printf "%-14s %s\n" "$path" "$(curl -s -o /dev/null -w '%{http_code} in %{time_starttransfer}s' -A 'AgentReadyBot/0.1' https://example.com$path)"
done
```

Four lines. If the first is not 200, nothing else in an audit matters, and any report that does not say so first is not worth reading.

The [guide to checking whether AI crawlers can reach your site](https://codered-dot.github.io/income-engine/blog/how-to-check-ai-crawler-access/) walks through the same checks with the exact rules for named agents, and how to read a `robots.txt` that has both a wildcard and a specific group.

If you want a person to run all eleven checks on up to ten pages, including the reachability test above before the clock starts, that is the [audit](https://codered-dot.github.io/income-engine/blog/audit/): $149, one site, PDF within 24 hours of the site being reachable.

*CodeRed Engineering. The table is a dated read of our own index, 11 December 2026. It is not a survey of the web.*
