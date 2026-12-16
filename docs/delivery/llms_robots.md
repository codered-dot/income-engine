# Delivery playbook: llms.txt + robots.txt

Fixed-scope service. One public site, up to 40 URLs, delivered within 24 hours of receiving the text and files.

- List price: **€129 / $129** (EUR/USD 1:1). Floor and add-ons live in `freelance/agent/config/services.mjs`.
- Add-on: second site / second domain +€99 / $99 (1 extra day).
- Deliverable: finished `llms.txt`, `llms-full.txt`, exact `robots.txt` lines, a one-page handover note with the first three pages checked before and after, and the result as JSON.
- Proof to cite: `https://freetools.codered-engine.workers.dev/llms.txt` (the old host's own file; the live copies answer HTTP 200 on my own domains).

## What it is and what it is not

`llms.txt` is a plain-Markdown file at the site root that gives people and AI systems a short map of the pages that matter. The script writes it from the buyer's page list and summaries. It also writes `llms-full.txt` with the supplied page text, and the exact `robots.txt` groups for the AI crawlers the buyer chooses.

`llms.txt` is a **convention, not an official standard**. Crawlers and AI products may read it differently. Never promise rankings, traffic or AI citations. Never claim that every AI crawler obeys `robots.txt`; say the file states the buyer's choice.

## When to accept

- The buyer wants an `llms.txt` (and optionally `llms-full.txt`) plus clear rules for named AI crawlers.
- The buyer can supply their current `robots.txt`, sitemap URL, chosen crawler names and page summaries/text.
- The buyer has 1 to 40 public URLs and one site.

## When to refuse or re-quote

- More than 40 URLs or a second domain: quote the second-site add-on or a separate scope first.
- The buyer asks for a ranking or citation guarantee: refuse that promise; deliver the files and limits only.
- The buyer asks to hide admin, customer or private pages from crawlers: you can add those paths to `crawlers.disallow_paths` only when the buyer confirms they are not needed for public reading. Do not list private URLs in `llms.txt`.
- The buyer wants ongoing content, link building or monthly updates: outside this fixed-scope service.
- The buyer cannot supply page summaries or text: ask for them before starting; do not invent prices, hours or claims.

## Customer input

Create a work folder per customer, for example `work/acme/`. Save the public files and build `input.json` using `delivery/llms_robots/sample/input.json` as the shape.

```bash
mkdir -p work/acme
BASE="https://acme.example"
curl -sL "$BASE/robots.txt" -o work/acme/robots.txt
curl -sL "$BASE/llms.txt" -o work/acme/llms.txt   # optional; omit if 404
```

Fields to collect:

- `generatedDate`: delivery date, `YYYY-MM-DD`.
- `business.name`, `business.one_line` (one sentence, no hype), optional `business.description`.
- `site.url`, `site.sitemap_url`, `site.existing_robots` (path relative to `input.json`), optional `site.existing_llms`.
- `crawlers.allow`: names such as `GPTBot`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`, `OAI-SearchBot`; default is the five in the sample.
- `crawlers.disallow_paths`: paths to keep closed, for example `["/admin/", "/reports/"]`.
- `sections`: named groups, each with `pages`: `[{ "title", "url", "summary", "text" }]`. `url` must be absolute `http(s)`. `llms.txt` lists each page with its summary; `llms-full.txt` uses `text`. Maximum 40 pages.

Before starting, verify that the buyer owns or controls the site and confirm where they will upload the files. The script never edits a live site.

## Run the script

Python 3.9 or newer, standard library only. No install and no network call.

```bash
python3 delivery/llms_robots/generate.py work/acme/input.json work/acme/out
```

The command writes:

- `llms.txt` — H1 name, blockquote summary, sections with linked pages and summaries.
- `llms-full.txt` — the same map with the supplied page text.
- `robots-snippet.txt` — explicit `User-agent` / `Allow` / `Disallow` groups for the chosen crawlers plus the `Sitemap:` line.
- `handover.md` — before/after checks on the first three pages, upload steps, verification commands and limits.
- `result.json` — the same checks, counts and crawler lists as JSON.

Exit code 0 means all files were generated. Validation errors exit 1 with a reason.

Run the checked sample end to end:

```bash
python3 delivery/llms_robots/generate.py delivery/llms_robots/sample/input.json delivery/llms_robots/sample-output
```

Sample input is the fictional Northwind Dental Studio (`delivery/llms_robots/sample/`): 5 pages, 5 crawlers, existing robots blocks GPTBot and Google-Extended. Committed sample output is in `delivery/llms_robots/sample-output/` (`llms.txt`, `llms-full.txt`, `robots-snippet.txt`, `handover.md`, `result.json`). Before score 33/100; generated files score 100/100 on the five rules in the script (that becomes live only after upload; verify with the commands in `handover.md`).

## Work checklist

1. Confirm scope, price, crawler list, URL count and upload owner in writing in the platform chat.
2. Capture the current `robots.txt` (and `llms.txt` if it exists).
3. Fill `input.json`; check every URL is public and on the buyer's domain, and that summaries match the buyer's facts.
4. Run the script and read `llms.txt` end to end: title, summary, section order, links.
5. Check `robots-snippet.txt`: one group per chosen crawler, allowed paths correct, disallowed paths list only agreed private paths, Sitemap line correct.
6. Check `handover.md` before/after table is present and the limits are honest.
7. Deliver the files with the handover message below. The buyer or their developer uploads them; do not ask for hosting passwords.

## Quality checks before sending

- `llms.txt` starts with `# `, has a `> ` summary block, and every page is a Markdown link in a `##` section.
- URL count is 40 or fewer; no private or login-only URLs.
- `robots-snippet.txt` names every chosen crawler; no wildcard block that accidentally closes the whole site.
- `handover.md` says the after score is computed from generated files and must be verified live.
- No ranking, traffic or AI citation promise; no claim that AI crawlers must obey the file.
- Sample outputs regenerate exactly when the sample command is rerun.

## Handover message

> Hi [Name], the files for [site] are attached: `llms.txt`, `llms-full.txt`, `robots-snippet.txt` and `handover.md` with the first three pages scored before and after. Put `llms.txt` and `llms-full.txt` at the site root. Add the AI crawler block to `robots.txt`, replacing any older groups for those agents, and keep your other rules. The check table is computed from these files; after upload, run the three curl checks in the handover note and send me the output. `llms.txt` is a convention, not a ranking promise, and I do not promise AI citations. I will repeat the live check within 7 days at no extra charge.

## Revision and close

- One in-scope revision round for text, URL or crawler-list changes within 24 hours of delivery; new pages or a new domain are a separate quote.
- Verify the live URLs after the buyer uploads; send the HTTP status and `robots.txt` grep output.
- Re-check the first three pages within 7 days and report remaining gaps.
- Ask for a review once after acceptance; never gate or reward it.
- Keep customer files in the work folder; do not commit customer data to this public repo without permission.

## Refusal lines

- "I cannot promise rankings or AI citations; I can deliver the files and a clear before/after check."
- "A second domain is a separate add-on at [price]."
- "I do not need hosting passwords; send me the files to upload or put them in place yourself."

## Preisuntergrenze (Deutsch)

- **Festpreis:** 129 € / 129 $ für eine Website mit bis zu 40 Sitemap-URLs (EUR/USD 1:1, vor Plattformgebühren).
- **Zusatz:** +99 € / 99 $ für eine zweite Domain.
- **Lieferung:** 24 Stunden.
- **Nicht enthalten:** Content-Schreiben oder eine Garantie auf KI-Zitate.

## Three tiers (scope, steps, time)

Prices are in EUR at list rates. Quotes use the listing currency: GBP on PeoplePerHour, EUR for freelancermap and German jobs, USD on Freelancer. The agent picks the highest tier the stated budget supports and never quotes above that budget. Euro values are stored in the digest for reporting.

### Small fixed job — €129 (24 hours)
- **Scope:** One site up to 40 sitemap URLs: finished llms.txt, exact robots.txt lines for the AI bots you choose, link checks and a short note. No content writing and no ranking promise.
- **Steps:**
  1. Confirm the fixed scope, inputs and price in writing in the platform chat.
  2. Complete the small scope using the main playbook steps in this document.
  3. Check the result against the quality checks and send the handover with one revision offer.
- **Time:** 24 hours after the agreed inputs are ready.

### Middle package — €299 (3 days)
- **Scope:** One site up to 40 sitemap URLs: finished llms.txt, exact robots.txt lines for the AI bots you choose, link checks and a short note. No content writing and no ranking promise. Plus a second site or up to 80 URLs, with link checks and a re-check.
- **Steps:**
  1. Confirm the fixed scope, inputs, price and delivery date in writing.
  2. Deliver the small scope plus a second site or up to 80 URLs, with link checks and a re-check.
  3. Test each deliverable, record the evidence, and send one handover with an included revision round.
- **Time:** 3 days after the agreed inputs are ready.

### High package — €499 (5 days)
- **Scope:** One site up to 40 sitemap URLs: finished llms.txt, exact robots.txt lines for the AI bots you choose, link checks and a short note. No content writing and no ranking promise. Plus a second site or up to 80 URLs, with link checks and a re-check. Plus the files on two sites plus 30 days of monitoring of status codes and bot access.
- **Steps:**
  1. Confirm the fixed scope, inputs, price and delivery date in writing.
  2. Deliver the middle scope plus the files on two sites plus 30 days of monitoring of status codes and bot access.
  3. Run the 30-day monitoring or second-language check, record the result, and send the final handover.
- **Time:** 5 days after the agreed inputs are ready; the 30-day monitoring or follow-up window starts at delivery.
## Upsell line

- Small: “The next tier is the Middle package: it delivers a second site or up to 80 URLs, with link checks and a re-check.”
- Middle: “The next tier is the High package: it delivers the files on two sites plus 30 days of monitoring of status codes and bot access.”
- High: “The next tier is the Retainer package: it delivers the same scope and monitoring for one site each month.”

Each draft ends with the neutral sentence that names the next tier by what it delivers. No pressure language.

