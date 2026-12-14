A status page is a promise that the next failure will be visible while it is happening, not in a support email a day later. Codered Watch is our monitoring product, and every monitor gets a public page with a random slug that you can share with customers.

This page describes what the product checks, what the public page shows, and what it cannot prove. It also states plainly where our own page stands, because a status page that hides a failure is worse than no page at all.

## What a monitor records

Four kinds of monitor exist, and each one records a different thing.

**Uptime.** The check requests a URL, records the HTTP status, the response time, the days left on the TLS certificate and the page title. A changed title counts as a change. That last detail is the useful one: a page can return 200 and still be the wrong page.

**Status pages.** Point a monitor at a Statuspage, Instatus or Better Stack page, or at an RSS feed, and it records new incidents, resolutions and component changes. The incident stays in the record instead of scrolling out of a feed.

**DMARC and SPF.** The check reads the DNS records on a domain and reports when someone edits them. A mail policy that drifts is silent until mail starts failing.

**SEO regression.** The check reads title, canonical, noindex, hreflang and status code on a schedule. A CMS update that adds `noindex` deindexes a page without touching the design, and this is the check that sees it.

Alerts go to the webhook you provide: Slack, Discord or a generic endpoint. There is no inbox to watch and no app to install.

## What the public status page shows

Each account gets a public page under a random slug. The page needs no login, and it carries the current state of every monitor, the recent checks and the incidents with their start and end times. When a monitor is paused, the page says paused rather than green.

Two design choices are worth naming. The first is that history is kept so the page and the dashboard can show it, and deleting the monitor deletes its checks with it. The second is that visitors get no cookie. The only cookie the product sets is `cw_session`, and only after you sign in, with HttpOnly, Secure and SameSite=Lax. There is no analytics script, no pixel and no third-party embed on any page, including the public one.

The slug is random on purpose: the page is shareable without being guessable, so an old monitor cannot be found by trying a company name.

## Where our own page stands

Our public page is not published yet. The slug is created with the account, and we have not put ours in front of readers. So this article cannot yet say "here is the page" and link it; doing that would mean linking a URL that does not exist, and that is the one thing a status page must never do.

What is public today is the blog's own health endpoint: [blog.codered-engine.workers.dev/health](https://blog.codered-engine.workers.dev/health) answers with JSON that names the service, the article counts and the build date. It is not a status page, because it does not keep history and it does not know when it last failed. It is a fact you can check right now, and it is honest about being one.

When our page is published, it will carry the same things every other page carries: the current state of the blog, the checks behind it, and each incident with a start and an end. It will sit on the Watch domain and use the same random slug, so there will be no separate system to trust.

## The plans as they stand today

The free plan is 2 monitors, checked every 60 minutes, with no card. Pro is 20 monitors every 5 minutes at $9 per month, and Team is 100 monitors every 1 minute at $29 per month.

Payment is not open yet: the checkout buttons are disabled and no card is taken. That sentence is in the product's terms, and it is worth repeating here because a pricing table without it would be a claim the product cannot back. Everything on the free plan works today; the paid plans exist as limits and as prices, not as things you can buy.

## What a check cannot prove

The terms say the checks are best effort, and they mean it. A check runs from Cloudflare's network, so what it sees can differ from what your customer sees on a mobile connection behind a different route. A 200 from one location does not prove the page is fast or correct everywhere.

A status page also cannot prove that an incident was handled well. It can show that a check failed at 14:02 and passed at 14:19. Whether customers were told, and whether the fix holds, is a separate job.

The honest use is narrow: watch the URLs that carry money, alert to a channel a person reads, and keep the public page current. Do not treat it as your only safety net, and do not let a green page stand in for a test.

## How to do it with Codered Watch

[Codered Watch](https://codered-watch.codered-engine.workers.dev/) is the hosted product: add a URL, a status page or a domain, paste a webhook, and the checks run on the plan interval. The free tier covers two monitors at one check per hour, which is enough to see whether the idea fits before you pay for anything.

If you already run your own checks, the pieces are separate and composable: the [uptime monitoring guide](/uptime-monitoring-guide/) covers intervals and failure thresholds, the [status page guide](/status-page-guide/) covers what a public page should say, and [How to read a vendor status page from code](/statuspage-api/) covers the JSON behind someone else's page.

For the page itself, the rule from the [uptime badge guide](/uptime-badge-guide/) applies here too: a stale badge is worse than no badge. A status page that stops updating without saying so is the same failure with more words.

## FAQ

### Is the public status page indexed by search engines?

It is a normal public page, so it can be found and linked, and the random slug means it will not be discovered by guessing a company name. Treat it as public information: do not put customer names or internal hostnames on a monitor you share.

### What happens to the page when I delete a monitor?

The monitor, its checks and its incidents are deleted with it, and the page stops showing them. Deleting the whole account removes every row the product holds for you, including the page, sessions and the stored webhook URL.

### Can I use it as my only uptime check?

No, and the terms say so. One network sees one path to your site. A check from Cloudflare can pass while a customer on a different network fails, so pair it with a second source or a synthetic test that runs from where your users are.
