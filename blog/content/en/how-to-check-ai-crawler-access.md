Start with `robots.txt`, then fetch the page the way the crawler would. If the file allows GPTBot and a request with the GPTBot user agent returns your content with `200`, access is open at the origin.

That is the whole test, and it takes about a minute. The rest of this page covers the cases where the simple test lies: a firewall in front of the origin, a page that returns a shell, and a redirect chain that ends somewhere unexpected.

## Check 1: the robots.txt answer for that crawler

Fetch the file and read the group that applies. A crawler uses the most specific group that names it, and the wildcard group only if no group names it.

```bash
curl -sS https://example.com/robots.txt
```

Look for three things:

- A group for the agent, for example `User-agent: GPTBot`, followed by `Allow: /` or a set of `Disallow` paths.
- No wildcard `Disallow: /` at the top that catches the agent before its own group appears.
- A `Sitemap:` line with an absolute URL.

A `Disallow: /` inside the GPTBot group is a full block. A group that names the agent and contains only `Allow: /` is a clear invitation. The file is a request, not enforcement: it tells the crawler what the site wants, and a crawler that ignores it still fetches the page. That is why the next check matters.

## Check 2: the response a crawler gets

Send the request with the agent's user agent string and read the status line and the first bytes of the body.

```bash
curl -sS -o /dev/null -A "GPTBot" -w "%{http_code} %{size_download}\n" https://example.com/guides/
```

The pass condition is `200` with a body that is bigger than a shell. A few failure patterns:

- `403` or `429`: the edge or the server is blocking the agent, or rate limiting it. `robots.txt` allows it and the request never arrives.
- `301` or `308`: the page moved. Follow redirects with `-L` and check where the chain ends.
- `200` with a few hundred bytes: usually a single-page app shell or a cookie wall. The status is fine and the content is not there.

Confirm the content, not just the status:

```bash
curl -sS -A "ClaudeBot" https://example.com/guides/ | grep -o "Cache headers" | head -n 1
```

If the phrase from your headline does not appear, the crawler gets a page your reader does not see. The likely cause is client-side rendering, and the fix is prerendering or server rendering for the pages that matter.

Check the same URL for the crawler you care about, and check a second one that should be allowed. If GPTBot gets the content and Googlebot does not, the problem is narrower than "AI cannot read the site".

## Check 3: the edge, not only the origin

`curl` from your laptop proves what your laptop gets, not what a crawler in a data centre gets. A CDN or bot-management rule can answer differently for a request from an unknown network, and a rule that targets "bots" often catches AI crawlers by accident.

Look for the evidence you can reach:

1. The response headers. `server`, `cf-ray`, `x-vercel-cache` or similar tell you which layer answered.
2. The firewall's log or analytics. Count requests by user agent. If you see Googlebot and no AI agents, the traffic stopped at the edge, not at `robots.txt`.
3. A second network. Run the same `curl` from a CI runner or a different host. A different result is a strong signal.

Be careful with a faked user agent. It changes the request header and not the source IP, so a rule that blocks by network or by verified bot identity will not react to it. Faking the agent is a cheap first test, not a verdict.

The log holds the answer, provided each hit is checked against the addresses the vendor publishes. [How to see whether AI crawlers actually visit your site](/do-ai-crawlers-visit-your-site/) shows the count and the address check.

## The five checks in one pass

| Check | Command or URL | Pass condition |
| --- | --- | --- |
| robots.txt exists | `curl -sS https://example.com/robots.txt` | `200`, `text/plain`, a wildcard group and a `Sitemap:` line |
| The agent is not blocked | Read the agent's group in the file | No `Disallow: /` for that agent |
| The agent gets a page | `curl -A "GPTBot" -o /dev/null -w "%{http_code}" https://example.com/` | `200` |
| The page has content | `curl -A "GPTBot" https://example.com/ \| grep "first words of the H1"` | The phrase is found |
| The redirect chain is short | `curl -sSIL https://example.com/ \| grep -E "^HTTP\|^location"` | One hop to the canonical URL, or none |

Run the same five against one crawler that must be allowed and one that must be blocked, if you have a policy that differs. Two results prove the rules do what you think.

## How to do it with the agent readiness checker

The [agent readiness checker](https://tools.codered-engine.workers.dev/agent-readiness) runs the file and markup checks against a URL and shows which signals an agent gets.

1. Open the tool and paste the canonical URL of the page.
2. Run the check and read the crawler section first. It reports what `robots.txt` says about the named agents.
3. Read the content section. A page that returns a shell shows up here.
4. Note the failures, fix the cheapest one, and run it again. Do not change three things at once.

For a scheduled check across a list of URLs, the [Site Health Audit](https://actorlanding.codered-engine.workers.dev/en/site-health-audit) fetches each page, records the status, the headers and the structural checks, and returns one result per page. It runs on Apify and costs $0.01 per page.

If the block is intentional, the next question is how to keep it narrow. [How to block GPTBot and keep Googlebot](/block-gptbot-keep-googlebot/) shows the rules for that split. If access is fine and the page still never appears in an answer, go to [Why ChatGPT does not see your site](/chatgpt-not-see-site/). Both sit on [the AI readiness hub](/ai-readiness/), with the free tools and the index.

## FAQ

### Does a crawler respect robots.txt if the firewall allows it?

Usually the crawler reads the file before it fetches anything, so a group that excludes it ends the visit. The reverse is not true: a firewall block overrides an allow rule, and the crawler never gets to ask.

### Is a fake user agent enough to test access?

No. It changes the header your request sends, not the network it comes from. Use it to test the server's user-agent logic, and check the edge logs for the real answer.

### Should I allow every AI crawler to be readable?

That is a policy choice, not a technical one. Decide per crawler: search visibility, training, or neither. Then write one rule per agent and test each one, because a shared policy often catches a crawler you meant to keep.
