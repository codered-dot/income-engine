A user agent in your log is a claim, not proof. To know whether an AI crawler visits your site, count the requests by user agent, then check the source IP against the list the vendor publishes. If the address is not on that list, the request did not come from that crawler, whatever the header says. This page shows the count, the check and what a hit does not prove.

## Why the user agent alone is not enough

`User-Agent` is a request header. Any client can send any string, including `GPTBot`. A scraper that wants the pages your robots.txt hides has an obvious reason to pretend. A hit count built on the header therefore mixes real crawler traffic with copies.

The vendors know this, so they publish the addresses their crawlers use. OpenAI publishes one JSON file per agent, and Google publishes the ranges for its common crawlers. Both were reachable on 13 December 2026:

- `https://openai.com/gptbot.json`
- `https://openai.com/searchbot.json`
- `https://openai.com/chatgpt-user.json`
- `https://developers.google.com/static/crawling/ipranges/common-crawlers.json`

A request whose IP falls inside one of those prefixes and whose user agent names the same agent is strong evidence. A request with a matching header and an unrelated address is a copy.

## Step 1: count the requests by agent

Start with the access log. On nginx and Apache the combined format puts the client address first and the user agent last.

```bash
LOG=/var/log/nginx/access.log

for bot in GPTBot OAI-SearchBot ChatGPT-User ClaudeBot PerplexityBot Google-Extended CCBot; do
  printf '%-16s %s\n' "$bot" "$(grep -c -- "$bot" "$LOG")"
done
```

The result is a first reading, not an answer: it counts every request that carried the string. Now look at the rows behind the number.

```bash
grep -- 'GPTBot' "$LOG" | awk '{print $1, $7, $9}' | sort | uniq -c | sort -rn | head -20
```

Read three things from that table. The addresses show which networks fetched. The paths show whether the crawler read the pages you care about or only the home page. The status codes show whether it received `200` or a block that still carried the header.

If your host keeps no per-request log, this question cannot be answered from the site. Some plans include request logs and some do not. Check the plan before you build a report on data that does not exist.

## Step 2: check the address against the published list

Take one address from the log and test it. A small script is enough; no library and no key.

```python
import ipaddress, json, urllib.request

def prefixes(url):
    data = json.load(urllib.request.urlopen(url))
    return [p["ipv4Prefix"] for p in data["prefixes"] if "ipv4Prefix" in p]

nets = [ipaddress.ip_network(p) for p in prefixes("https://openai.com/gptbot.json")]
ip = ipaddress.ip_address("172.182.202.5")
print(any(ip in net for net in nets))
```

The example address is a placeholder. Use the one from your log line. `True` means the address belongs to a network OpenAI lists for GPTBot, and `False` means the request was not from that crawler as far as the published list can tell.

Three limits of the method:

- **The lists change.** Fetch them on the day you check, not from a copy in a repository.
- **A listed prefix is shared.** A listed address proves the network, not the software. A cloud host that resells capacity inside the range is not the crawler.
- **Absence is not a verdict either.** A crawler can move to a new range before the list is updated. Repeat the check when a hit count looks wrong.

Google's file covers its common crawlers in one JSON document, so one fetch tests Googlebot, Google-Extended and the others it lists. For the group you allow in [robots.txt](/block-gptbot-keep-googlebot/), the same method applies: count the hits, then confirm the address.

## Step 3: what a hit does and does not prove

A verified hit proves that the URL was fetched, once, at a point in time. It does not prove any of these:

- That the page was used in an answer. The vendors do not publish which pages an answer cites.
- That the crawler will come back. Adoption of a page and the crawl schedule are not the same.
- That the content was stored. A fetch that ends in a parse failure still appears in the log.
- That another agent did not read the page through a different route: a search index, a partner feed or a cache.

The reverse is also worth knowing. No hit in the log has several possible causes: a `Disallow` rule the crawler honours, a crawl delay, a firewall that blocks the request before the origin, a page the site never linked, or simply a crawler that has not reached this part of the site yet. [How to check whether AI crawlers can reach your site](/how-to-check-ai-crawler-access/) tests the path from outside, which is the other half of the picture.

A page that arrives with a different body than the browser is a separate problem, and [why an AI agent sees a different page than your browser](/why-ai-agent-sees-different-page/) covers it.

## Step 4: make the next check cheap

One log read is a photograph. Two reads a month tell you whether the crawl is growing, and a schedule removes the argument about when the change happened.

1. Keep the log line, or the count by agent and day, in one place.
2. Record the check date next to the number. A count without a date cannot be compared.
3. Compare the same window: one full day, or one full week, not "last time".
4. Note the configuration that was live. A firewall change explains a drop better than a theory.

If the count is zero and the path is open, the honest answer is that the crawler has not visited yet. Do not write a page about a result you cannot show.

## How to do it with the ChatGPT visibility checker

The [ChatGPT visibility checker](https://freetools.codered-engine.workers.dev/tools/chatgpt-visibility-checker) tests the path before you look for hits. It applies your robots.txt to GPTBot, OAI-SearchBot and ChatGPT-User, then reads the home page as those agents would.

1. Paste the URL and run the check.
2. Read the per-agent rows first. A `Disallow` for one agent explains a zero count for that agent and nothing else.
3. Read the page result. If the text is missing, the crawler can arrive and still learn nothing.
4. Fix the rule or the render, deploy, and note the date. Compare the log from that date, not from before it.
5. Repeat once a month. A single reading is a claim; a series is a measurement.

If you want the file checks and the crawler rules in one number, the [free AI-readiness score](https://freetools.codered-engine.workers.dev/score) reads one URL and returns a score out of 100 with one line of evidence per check. It works from outside your server, so it cannot see your log. Use it for the path, and the log for the visits.

## FAQ

### Do I need a paid plan to see crawler requests?

Often, yes. Request logs and log export are paid features on several hosts. Check what your plan keeps before you plan the work. If there is no log, the honest answer is that you cannot answer the question, and a claim about crawler visits would be a guess.

### Why do I see GPTBot in the log but no traffic from AI answers?

A crawl and a citation are different events. The log records the fetch. Vendors do not publish which pages an answer used, so the two cannot be joined from your side. Treat the crawl as a necessary step and not as a result.

### Does an allow rule in robots.txt guarantee a visit?

No. robots.txt states what you permit ([RFC 9309](https://www.rfc-editor.org/rfc/rfc9309.html)); the crawler decides when and whether to fetch. A permission that is never used produces no log line, and that is normal.
