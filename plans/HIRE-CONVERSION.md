# /hire/ conversion — Round 6 record and next-round measurement

Date: 2026-12-17 UTC. Scope: the live GitHub Pages `/hire/` and `/hire/de/` pages only (`migrate/snapshot/hire/`, `migrate/lib/conversion.mjs`, the hit-counter beacon). No MandateScope files, no deploy or publish commands.

## Before numbers (live)

Source: `https://codered-dot.github.io/income-engine/data/hits.json`, generated `2026-12-17T05:24:03.800Z` (same counts as the 04:23Z file the task quoted):

| Beacon | Count |
| --- | ---: |
| `hire` | 82 |
| `hire-de` | 0 |
| `start` | 1 |
| `start-de` | 0 |
| `check` | 1 |
| `ai-readiness-check` | 2 |
| **Total** | **86** |

Income: €0. Stripe charges on the connected account "ProvenLine": 0 (`plans/MONEY.md`, checked 2026-12-17 00:10–00:40 UTC). No paying audit clients or testimonials.

## What a stranger sees on a phone in the first ten seconds (before)

Viewport: 390 × 844, live `/hire/` on 2026-12-17. Page height: 11,887 px.

1. **What is being sold is abstract.** The H1 says "Your site, ready for AI search — a scored report in 24 hours." The buyer has to work out that it is an audit of one public website, up to 10 pages, delivered by email as a PDF plus two files.
2. **The price is not one price.** The browser title says €149 and the meta says "24-hour delivery", while the primary button says "Start with GEO Audit Middle — €299" with 3-day delivery and the ghost button says "Small — €149". Above the fold there are three prices (€149, €299, €499) plus €95/hour inside a "Next step" box. A €149–€499 buyer cannot tell which one the page wants them to buy.
3. **No proof in the first screen.** The first proof point is about 3 screens down ("Proof, not claims"). Nothing above the fold shows a real number, a public run or the self-audit score.
4. **No trust block.** "Who runs this" is not stated until the footer ("one person, who writes the report and signs it"). There is no name/handle, location, contact line or payment-account name above the fold.
5. **The next click is ambiguous.** Two large buttons plus four inline links compete. There is no single primary action, and no short "email me the URL first" path next to the button.
6. **The page is long and repeats the offer.** The same €149 audit is sold twice (tier cards and "Other ways to buy"), alongside a $99 spreadsheet repair, a $390 retainer and a Fiverr link. The visitor must scroll past ~11,900 px of mixed offers.
7. **The page makes claims the checkout does not match** (see next section).

## What the paid links actually sell (checked 2026-12-17)

- **Stripe Small (€149):** page title "ProvenLine", "Pay ProvenLine". Product "GEO Audit Small (up to 10 pages) — 24-hour delivery", one-time payment, no ranking or AI-citation promise. Currency toggle shows US $165.48 (includes 4% conversion fee) or EU €149.00. Fields: email, card, cardholder name, country, phone. **No site-URL field.**
- **Stripe Middle (€299):** "GEO Audit Middle (priority fixes + re-check) — 3-day delivery". US $332.07 or €299.00. Same fields, no URL field.
- **Stripe High (€499):** "GEO Audit High (fixes + 30-day monitoring) — 5-day delivery". US $554.19 or €499.00. Same fields, no URL field.
- **Contra audit service:** "AI readiness audit with llms.txt by Codered Engine", "Starting at $149", location Essen, Germany, button "Message". It is not a €390 retainer checkout.
- **Contra spreadsheet service:** "Spreadsheet and Apps Script repair in 24 hours", "Starting at $99", duration field shows "1 week".
- **Fiverr gig:** "Do a geo audit of your ai search visibility in 24 hours", **$80** — not the €149 offer.
- **Live `/hire/terms/` before this round:** said "in US dollars", "delivered within 24 hours" for everything, a "permanent report page" and a 7-day re-check included, while the offer page sold three EUR tiers with 24-hour, 3-day and 5-day delivery by email.

Mismatches fixed this round page/copy:
- Removed the false "Checkout asks for your site URL. If you miss that field, reply to the receipt" line. The page now says Stripe asks only for email and card, and to email the URL to codered.engine@gmail.com; the delivery clock starts when payment lands and the URL is received.
- Named the Stripe account **ProvenLine** on the CTA, trust block and terms, so the charge does not look foreign.
- Put the exact Stripe product names and delivery times on the three tier cards and the terms (EN + DE), with the 4% USD conversion note.
- Removed the $80 Fiverr link from `/hire/` (it stays on the old sample page).
- Retainer now goes by email first (Contra only lists the audit service at $149); spreadsheet repair now says "from $99, ordered on Contra, scope and delivery agreed in the Contra chat" instead of promising 24 hours.
- Footer claim changed from "static file on Cloudflare Workers... no script in the page" to GitHub Pages with one cookieless page-view counter and one cookieless checkout-click counter.

## What changed on the pages

- One H1 and one primary CTA above the fold: "Pay €149 — start the audit" (GEO Audit Small), with price, delivery, up-to-10-pages scope and "charge shows ProvenLine" in the first screen.
- A proof line and trust block directly under the CTA: CodeRed Engine, one person in Germany, codered on GitHub and Contra, email, Stripe account name; "new service, no testimonials yet".
- Proof numbers from live pages: 56 of 60 public developer sites scored on 13 Dec 2026 (median 57/100, highest 92/100, mean 54/100); this page 50/100 → 100/100; links to the leaderboard, raw report, sample working, generator run and case studies.
- A single tier section (`#tiers`) with exact Stripe product names, then hourly help (`#hourly`), other services (spreadsheet, retainer) separated at the bottom.
- FAQ and terms rewritten for the three tiers, the URL-by-email step and tier delivery/refund windows.
- German page mirrored with the same hero, trust block, proof numbers, tiers and terms.
- `migrate/lib/conversion.mjs` no longer injects the old "Next step / Start with Middle €299" box; it only fixes canonical/og URLs and writes the JSON-LD (now with three tiers, hourly, spreadsheet, retainer by email, updated FAQs).
- Markdown copies `/hire/index.md` and `/hire/de/index.md` updated to match.

## Measurement step: what should move next round

New counters or changed counters:

| Counter | What it counts | Before | What should move if the new page works |
| --- | --- | ---: | --- |
| `hire` | Page loads of `/hire/` | 82 | Loads continue; compare **clicks per load** instead of raw loads. |
| `hire-de` | Page loads of `/hire/de/` | 0 | Rises only if German traffic arrives; the same page is ready. |
| `hire-cta` | **New.** Clicks on any Stripe checkout button (`a[data-hit-cta]`) on `/hire/` or `/hire/de/`. Starts at 0. | 0 | **> 0** is the signal that the new page moves a visitor to checkout. Goal for the next round: at least one click, and `hire-cta / hire` rising. |
| `check` | `/tools/check/` loads | 1 | Should stay flat or rise if proof links send people to free checks. |
| `ai-readiness-check` | `/tools/ai-readiness-check/` loads | 2 | Same. |
| `start`, `start-de` | `/start/` pages | 1, 0 | Unchanged watch. |
| Stripe charges / ledger income | Real orders | 0 charges, €0 | **One paid GEO order** is the only proof of conversion. Check Stripe (ProvenLine) for a charge of €149, €299 or €499. |

How to read it next round:
1. `curl -s https://codered-dot.github.io/income-engine/data/hits.json` (or `traffic/hits/latest.json`) and compare each count with the table above.
2. Click ratio = `Δhire-cta / Δhire` (request counts, not unique people; Do Not Track skips the beacon; GitHub updates after ~10 min and may dedupe rapid requests from one IP).
3. Check Stripe charges and `reports/delivered.json` for a real paid order. The beacon cannot prove payment.
4. A new asset `hire-cta.gif` is uploaded to the `hits` release by `.github/workflows/hit-counter.yml` on the next run; until then `hits.json` may not list `hire-cta` yet.

## What I would test next

- One paid or near-paid path: click the hero button, check that the click appears in `hire-cta` within ~10 minutes, then abandon the Stripe page (no payment) and confirm the click is still counted.
- If `hire` stays high and `hire-cta` stays 0, the button/price/proof above the fold is still not enough; if `hire-cta` moves but no charge follows, the gap is on the Stripe page (merchant name ProvenLine, no URL field, currency toggle).
- Ask one real buyer to send the URL first (the mailto link) and count how many email-first contacts arrive versus clicks.
