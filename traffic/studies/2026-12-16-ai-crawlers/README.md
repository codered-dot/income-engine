# AI crawlers on 40 real sites — 2026-12-16

The stored run behind the two dev.to posts dated 2026-12-16.

- `sites.json`: the fixed list of 40 home pages and the five groups.
- `run.json`: one row per site with the five-check result, the robots.txt status, the parsed access for nine crawler user agents, and the summary.
- Script: `scripts/study-ai-crawlers.mjs`. Reproduce a new run with `node scripts/study-ai-crawlers.mjs --out /tmp/run.json`.

Method: one GET per site for the home page, robots.txt, llms.txt and sitemap.xml, from the home page path, with user agent `codered-engine-study/1.0`. The five-check score comes from `scripts/check.mjs`. For robots.txt, each group of User-agent lines and rules is parsed, and the effective rule for `/` is the longest matching rule (an equal-length Allow wins). Sites where robots.txt could not be read or parsed are excluded from the bot counts and named in the limits.

Limits: the list is fixed and not a random sample. One path only. robots.txt is a stated policy, not an enforcement. The run does not call any AI product and does not measure what a model answers, cites or trains on. The study does not prove that a crawler obeys a rule or ignores it.
