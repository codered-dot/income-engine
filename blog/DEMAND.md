# Demand check

Thirty candidate queries, checked on 2026-12-10. Twelve were written. Eighteen
were dropped. This file records the evidence so the next person does not repeat
the same check.

## Method, and its limits

No keyword tool with absolute monthly volume was reachable from this machine.
Ahrefs, Semrush, SpyFu, Ubersuggest, Google Ads Keyword Planner and Bing
Webmaster all need a login or run volume numbers only in JavaScript after a paid
query. So a volume "band" here is an estimate, not a measurement. It comes from
three signals that were reachable:

1. **Google Suggest** (`suggestqueries.google.com/complete/search`), queried
   live: does the exact string, or a close variant, come back as something
   people type? An empty array means no suggestion, not zero searches.
2. **Bing autosuggest** (`api.bing.com/osjson.aspx`), same question.
3. **The current result page**: who holds the top slots, and what kind of page
   each one is (vendor doc, forum thread, big SEO blog, thin affiliate page, tool
   page). A result page made of thin pages with no vendor doc is the strongest
   sign a new site can get in.

The bands are: **very low** (under about 50 searches a month), **low** (about
50–300), **medium** (about 300–1,500). Treat them as a ranking aid, not a
number. The verdict column is the part with real evidence behind it.

One more limit: the result pages were read through a search index, not by
loading google.com from this machine. "Top results" means "who is in the
result set and what the page is", not a rank-tracker snapshot.

## The twelve that were written

| # | Exact query | Band (est.) | Top results now | Verdict |
| --- | --- | --- | --- | --- |
| 1 | why does chatgpt not see my site | very low | Thin 2026 AEO blogs (365i, minineo, index-doctor). No vendor doc except help.openai.com. | Keep. No authority holds it; the answer is a diagnosis, which suits us. |
| 2 | do i need an llms.txt file | low | Semrush and Search Engine Land guides plus small agency blogs. Nobody owns the yes/no question. | Keep. Decision intent, weak incumbents. |
| 3 | how to make my site readable by ai agents | low | Vercel KB guide first, then small agencies (roe-ai, agent-ready.dev). | Keep. One vendor page, then open space. |
| 4 | schema.org faq page example | low | Google's own doc, schema.org, then thin JSON-LD generator pages. | Keep. The tail is thin and out of date. |
| 5 | how to check if ai crawlers can access my site | very low | Five tool pages and thin guides (index-doctor, fixaeo, agenticweb.tools). No vendor doc. | Keep. Weakest result page of the set. |
| 6 | how to block gptbot but allow googlebot | low | Small SEO blogs plus nixCraft. No vendor doc in the top slots. | Keep. Concrete task, testable answer. |
| 7 | llms.txt not working | low | One vendor help article (Mintlify) and a GitHub mirror. Nothing else. | Keep. Bing suggests "llms.txt not found"; no troubleshooting page exists. |
| 8 | how to add llms.txt to next.js | very low | Personal dev blogs only (fredhii, llmtxt.info, dev.to). No official Next.js doc. | Keep. Framework intent, no authority. |
| 9 | what should an llms.txt contain for a small business website | very low | Small agencies only (growably, amariq, elegantthemes). | Keep. No big brand targets small-business intent. |
| 10 | json-ld article schema example | low | jsonld.com (old page), Google's doc, thin clones. | Keep. Beat on freshness and a complete block. |
| 11 | how to test an mcp server with curl | low | 2026 tutorial blogs only (mcptest, kiranjthomas, sekin). | Keep. Exact-match autocomplete, no vendor page. |
| 12 | how to make a single page app readable by ai crawlers | very low | Prerender vendors and startup SEO blogs. | Keep. A real curl walkthrough beats them. |

## The eighteen that were dropped

| # | Exact query | Why it was dropped |
| --- | --- | --- |
| 13 | what is ai seo | Too broad, held by big vendors, and not a task. This is the "what is AI SEO" piece we agreed not to write. |
| 14 | how to get my website cited by chatgpt | Ahrefs and OpenAI's own docs hold the credible slots, and the query also pulls academic "cite ChatGPT" intent. |
| 15 | why is my website not showing up in chatgpt | Bing sends this to "ChatGPT website not working" searchers. The traffic is people with a broken ChatGPT, not site owners. |
| 16 | how to appear in perplexity ai search | Agency-only result page, and it overlaps query 1. One page cannot serve both intents without thinning both. |
| 17 | how to check if my website is ready for ai agents | Near-duplicate of query 5, and Cloudflare's isitagentready tool owns the phrase. |
| 18 | does chatgpt read llms.txt | Ahrefs published a 137,000-site study on this. A new page cannot beat that evidence, and the honest answer is "rarely". |
| 19 | llms.txt format example | llmstxt.org owns the format term, and we already have an llms.txt examples page. Cannibalisation risk. |
| 20 | llms.txt returns 404 | Genuine zero demand: no suggestion in either engine, and one vendor help page answers it. Folded into query 7. |
| 21 | how to generate llms.txt for a website | Tool intent. Semrush's free generator takes the click, and our existing llms.txt guide already covers the steps. |
| 22 | llms-full.txt example | Same shape as query 19 with less demand, and our examples page can carry it later. |
| 23 | robots.txt for ai crawlers | The result page is full of "we scanned 10,000 sites" listicles that need constant updates to stay credible. Existing blog pages cover the topic. |
| 24 | how to allow gptbot in robots.txt | A sub-case of query 6 with almost no typed-query signal. Adding it would split one answer across two pages. |
| 25 | cloudflare blocks ai crawlers | Cloudflare's own docs own it, the default changed in September 2026, and a wrong detail gets fact-checked fast. |
| 26 | why does google not detect my structured data | Google support docs, r/TechSEO and Stack Exchange hold the top. Forum intent, hard to outrank with a page. |
| 27 | security headers checker free | securityheaders.com is the answer already. Head-term tool fight with no content angle. |
| 28 | sitemap returns 404 | Yoast, AIOSEO and SEOPress support docs own it. Our sitemap hygiene article already covers the cause. |
| 29 | how to run lighthouse accessibility audit from command line | Owned by the Lighthouse repo and Chrome docs. Documentation intent, nothing to add. |
| 30 | mcp server not connecting to claude | Claude's own quickstart and troubleshooting docs hold the head term. Only symptom long-tails are open, which query 11 already serves. |

## German demand check

The German side started with three articles. Three is not a set, and German
search is the part of this market a new site can still enter. The check below
used the same method as the English one, with one difference: Google Suggest was
queried with `hl=de&gl=de`, so the suggestions are the German strings people
type, not translations of English ones. Twenty queries were checked on
2026-12-10. Eight were written. Twelve were dropped.

The bands stay estimates. German has fewer typed variants than English, so a
German query that gets a suggestion is a stronger signal than the same thing in
English: the string exists in a smaller pool.

### The twenty that were checked

| # | Exact query | Band (est.) | Top results now | Verdict |
| --- | --- | --- | --- | --- |
| 1 | openai crawler ip | low | English-only pages: goingstellar, ipapi.gr, myipscan, joinmassive, a GitHub mirror. No German page, no official OpenAI page in the top slots. | Keep. German gap, and OpenAI's own IP files give the answer a hard source. |
| 2 | llms.txt wordpress | low | English plugin round-ups (llmtxt.info, aiflowmatrix, pagespeedmatters) and wordpress.org. German results are thin or absent. | Keep. Plugin intent is concrete, the German page can name versions and prices. |
| 3 | faq schema json ld | low | schema.org, Google's doc, then English generators (xmlschemata, schema.biz, useotools). German pages do not hold the term. | Keep. Paired with the English page, with the May 2026 change as the hook. |
| 4 | json ld article schema | low | schema.org/Article, unhead, schema.biz, jsonld.com (2015 page). Thin German ground. | Keep. Pair for the existing English block. |
| 5 | json ld validator | low | Tool pages only (structuredvalidator, schemavalidator, contentpowered) and one German tool (box4.dev). No error guide. | Keep. The query is a tool term, but every page is a tool, not a field guide. |
| 6 | google ai overviews seo | medium | English studies (surferseo, babel42, serionflow) and Google's own guide. German articles exist but not for the SEO intent. | Keep. The one query here with real volume and a German-language gap. |
| 7 | bytespider robots txt | very low | English crawler directories only (indexhalo, aicrawlercheck, elementera). No German page at all. | Keep. Narrow, but nothing German holds it. |
| 8 | ki sichtbarkeit messen | medium | German agency blogs and tools (webu.at, gerlach.media, netzbekannt, Shopify DE, optinest). Ahrefs and Semrush own `ki sichtbarkeit prüfen`. | Keep, but not as another "measure with prompts" page. The angle is the four measurements and their limits. |
| 9 | ki sichtbarkeit prüfen | medium | Ahrefs DE and Semrush DE free tools, then agency checkers (eom.de, daddel.org, suchhelden, qilano). | Drop. Tool-page fight with three funded brands; our angle is inside query 8. |
| 10 | ki crawler aussperren | low | German blogs and one monitor page (i6eal, netzreich, abteilung.ch, growsta). No vendor doc. | Drop. `/de/ki-crawler-robots-txt/` already answers allow-or-block; a second page splits it. |
| 11 | ki crawler robots.txt | low | Seobility wiki, growsta, afs-akademie, nevercodealone, plus one newspaper case study. | Drop. Same page as 10, already written. |
| 12 | gptbot vs chatgpt-user | very low | English only (geoprompttracker, getintel, onelence, OpenAI docs). The German suggestion exists, the German page does not. | Drop. Folded into the OpenAI crawler page (query 1), which needs the same table. |
| 13 | claude crawler user agent | low | English lists (momenticmarketing, searchenginejournal, nohacks) and Anthropic's help article. | Drop. Folded into query 1; the check is the same pattern with another file. |
| 14 | openai crawler robots txt | low | OpenAI's own docs hold it, plus English summaries. | Drop. The vendor page wins, and our answer is the IP check, which query 1 covers. |
| 15 | llms.txt was ist das | low | Semrush DE (translated), neuzeitwerber, symboliclabs, jsh.marketing. | Drop. Definition intent, held by a funded brand's translated page, and `/de/llms-txt-erstellen/` covers the format. |
| 16 | llms.txt sinnvoll | very low | German agencies and SEO blogs (milatec, traffic3, neuzeitwerber, weventure). | Drop. `/de/llms-txt-brauche-ich/` answers the decision question already. |
| 17 | llms.txt generator | low | English tool lists and one German generator (llms-txt-generator.de, netzbekannt). | Drop. Tool intent, no content angle, and we link our own generator from query 2. |
| 18 | strukturierte daten prüfen | low | German tool comparisons (taismo, janphilipps, netzbekannt, sistrix) and Google's translated doc. | Drop. Query 5 covers the error side and the German basics page exists. |
| 19 | schema.org faq | very low | schema.org itself, then Google's doc and English generators. | Drop. The vendor page holds the term; query 3 carries the same intent with a better hook. |
| 20 | website für ki optimieren | medium | One.com DE, taismo, screenfire, geoagenturen, checkdomain, metanet. Agencies, not a gap. | Drop. Overlaps `/de/website-fuer-ki-agenten/` and the result page is crowded. |

### The eight that were written

| # | Query kept | New German page | Why it can rank |
| --- | --- | --- | --- |
| 1 | openai crawler ip | `/de/openai-crawler-pruefen/` | No German page; the answer is a command and a published file, which a thin agency page cannot fake. |
| 2 | llms.txt wordpress | `/de/llms-txt-wordpress/` | German gap on a plugin decision; versions and prices are checkable facts. |
| 3 | faq schema json ld | `/de/faq-schema-beispiel/` | Paired with the English page; the 7 May 2026 change makes every older German page out of date. |
| 4 | json ld article schema | `/de/article-schema-beispiel/` | Paired with the English page; field-level table beats the vendor doc for the example intent. |
| 5 | json ld validator | `/de/json-ld-fehler/` | Every result is a tool; nobody explains the messages in German. |
| 6 | google ai overviews seo | `/de/google-ai-overviews/` | The only medium-volume query of the set with a German-language gap, and Google's own guide settles the "what helps" question. |
| 7 | bytespider robots txt | `/de/bytespider-blockieren/` | Zero German coverage, and the answer needs two layers, which is more than a directory entry. |
| 8 | ki sichtbarkeit messen | `/de/ki-sichtbarkeit-messen/` | Crowded, but with an angle nobody takes: four measurements, each with its limit, no tool pitch. |

Each written page names one free tool on `tools.codered-engine.workers.dev`, one
paid audit with its price in US dollars, the German hub at `/de/ki-sichtbarkeit/`
and two sibling articles, so the German set is a path and not eight orphans. Five
of the eight have an English sibling, and those five carry hreflang in both
directions.

## What this means for the pages

Every kept query is a question with a short answer and a check the reader can
run. None of them is a "what is" piece. Each new page links one free tool on
`tools.codered-engine.workers.dev`, one paid audit with its published price, the
hub at `/ai-readiness/` and two sibling articles, so the set is a path and not
twelve orphans.
