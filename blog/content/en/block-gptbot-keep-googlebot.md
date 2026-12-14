Name `GPTBot` in its own `robots.txt` group and disallow it. Googlebot reads the group that names `Googlebot`, or the wildcard group, so a block aimed at GPTBot leaves Google Search crawling alone.

That is the whole trick. It fails because most sites write one `User-agent: *` rule and then find that a change meant for one crawler reached all of them. Name the agents you care about instead.

## Why a GPTBot block does not touch Googlebot

`robots.txt` is a set of groups. A group starts with one or more `User-agent` lines and continues with its rules. When a crawler arrives, it looks for the most specific group that names it. Only if no group names it does the `*` group apply.

Two consequences follow:

- A `User-agent: GPTBot` group with `Disallow: /` applies to GPTBot only. Googlebot never reads that group.
- A `User-agent: *` group applies to everything that is not named. If you put `Disallow: /` there, you block Googlebot too, and your search traffic stops.

So the rule is simple. Name every crawler you want to treat differently. Keep `*` as the group for everyone else, and keep it permissive unless you mean to close the site.

## A file that blocks GPTBot and keeps Googlebot

This file blocks the training crawler, allows the search crawler explicitly, and still lets every unnamed crawler read the public pages.

```text
User-agent: *
Allow: /
Disallow: /admin/
Disallow: /cart/

User-agent: GPTBot
Disallow: /

User-agent: Googlebot
Allow: /

Sitemap: https://example.com/sitemap.xml
```

Three details matter here.

1. The GPTBot group has no `Allow` line. In the original 1994 convention, `Disallow` and `Allow` are prefix rules and the more specific one wins. A group with only `Disallow: /` blocks everything for that agent.
2. Googlebot has its own group even though `*` would allow it. That is deliberate: a future change to `*` cannot silently affect search.
3. The sitemap line sits outside any group. It applies to the whole host.

Do not add a `Crawl-delay` for Googlebot. Google ignores it, and the line misleads the next person who edits the file.

## Know which agent you are blocking

The names look alike and do different jobs. Blocking the wrong one is the usual cause of "I blocked the AI crawler and my search traffic dropped".

| User agent | Owner | What it fetches | Block or allow |
| --- | --- | --- | --- |
| GPTBot | OpenAI | Pages for model training | Block if you do not want training |
| OAI-SearchBot | OpenAI | Pages for ChatGPT search results | Allow if you want citations |
| ChatGPT-User | OpenAI | A page a user asked for, on that request | Allow; a block breaks the user's request |
| Googlebot | Google | Pages for the Google Search index | Allow unless you want no search traffic |
| Google-Extended | Google | Training for Gemini and Vertex, not search | Block to opt out of training only |
| ClaudeBot | Anthropic | Crawling and training for Claude | Your decision, same logic as GPTBot |

The useful distinction is training versus answering. `GPTBot` collects material for training. `OAI-SearchBot` and `ChatGPT-User` fetch a page so a product can answer a question or show a citation. Blocking the first is a content decision. Blocking the second removes you from answers that would have linked to you.

`Google-Extended` is not a crawler. It is a token in `robots.txt` that Google reads to decide whether your pages may be used for Gemini and Vertex training. It has no effect on Googlebot or on search ranking.

## Check that Googlebot still gets a page

`robots.txt` does not change the status code of a page. A `200` for a Googlebot user agent proves the server is not hiding content behind a bot wall. It does not prove the rules are right, so check both.

First, the response:

```bash
curl -s -o /dev/null -w "%{http_code}\n" \
  -A "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" \
  https://example.com/pricing
```

Expect `200`. A `403`, `429` or a challenge page means a firewall or bot-protection rule blocks the agent, and `robots.txt` is not the problem.

Second, the rules:

```bash
curl -s https://example.com/robots.txt | sed -n '1,40p'
```

Read the groups in order and confirm that GPTBot is disallowed and that Googlebot is not inside that group. Group boundaries are the part people get wrong: a new `User-agent` line starts a group, and a blank line does not end one.

Third, watch Search Console for "blocked by robots.txt" exclusions in the days after the change. That is the clean signal that the file does what you wrote.

## What robots.txt cannot do

Three limits are worth knowing before you rely on the file.

- **It is a request, not a firewall.** A crawler that ignores it still fetches the page. If the block must hold, add a rule at the edge or the origin that rejects the user agent.
- **It blocks paths, not purposes.** You cannot say "training only" to a crawler that uses one user agent for everything. You can only block or allow that agent.
- **It does not remove what was already fetched.** A block changes future crawling. It does not recall copies made before the change.

If the concern is bandwidth, use rate limits, not `robots.txt`. If it is reuse of your writing for training, the file is the right place to state the preference.

## How to do it with the robots.txt generator

The [robots.txt generator](https://tools.codered-engine.workers.dev/robots-txt-generator) builds the file from the agents and paths you select, so the group structure is correct before you deploy it.

1. Open the generator and start with the wildcard group. Allow `/` and add the paths you really need to keep out, such as `/admin/` and `/cart/`.
2. Add one group per AI crawler you want to treat differently. Put `Disallow: /` under `GPTBot` and leave the search agents out of it.
3. Add an explicit group for Googlebot with `Allow: /`.
4. Enter the sitemap URL.
5. Generate the file, save it as `robots.txt` in the web root, and deploy.
6. Fetch the live file and re-read the groups. Then fetch one page with the Googlebot user agent and confirm `200`.

After the change, check the effect instead of assuming it. [How to check whether AI crawlers can reach your site](/how-to-check-ai-crawler-access/) shows the request-level checks, including the ones that catch a firewall doing the blocking. If a client still cannot read the pages after the block, the cause is often the file itself, not the rules: [llms.txt not working: the four causes](/llms-txt-not-working/) covers the serving mistakes that look like a block.

A re-check after the change is [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/en/agentready-audit), $30 per 1,000 sites, which reports the AI crawler check and the rest of the score in one run. [The AI readiness hub](/ai-readiness/) collects the whole set with the tools that run each check.

## FAQ

### Does blocking GPTBot hurt Google rankings?

No. Googlebot and GPTBot are separate crawlers, and Google's ranking systems read Googlebot's crawl, not OpenAI's. A drop after the change almost always comes from a `Disallow: /` in the wildcard group, which does block Googlebot.

### Should I block OAI-SearchBot too?

Only if you do not want to appear in ChatGPT search results. `OAI-SearchBot` fetches pages to answer search-style questions and to cite sources. Blocking it is a visibility decision, not a privacy one.

### Is robots.txt enough to stop AI training?

It is the standard signal, and the major crawlers publish which user agents they use and say they honour it. It is not enforcement. For a hard block, reject the user agent at the edge as well, and accept that copies fetched before the change stay fetched.
