# Agent-Proof Sheet — exact listing copy for Master

**Offer page:** <https://codered-dot.github.io/income-engine/freelance/agent-proof-sheet/>
**Public proof:** <https://github.com/codered-dot/sheets-apps-script-repair-demo> (commit `60f4a32`; 17 tests pass; 14-case report stored)
**Canonical prices:** Rescue €290 / Agent-Proof Sheet €690 / Agent-Proof Back Office €1,290. Add-ons: extra sheet €240, re-test €190.
**Rule:** Every item below needs a human hand because the platform bans unapproved automation, needs a value only Master can enter (tax ID, identity fields), or the account is blocked. Nothing here was sent or changed by RAIL-Q2.

## 1. Fiverr — publish the new gig (human only)

**Why it is here:** Fiverr's Terms of Service prohibit unapproved bots and automated account actions; the repo already treats Fiverr as human-published. Public profile <https://www.fiverr.com/codered_engine> is live.

**Two profile fixes to make first (Master decision):**
1. Display name is **"Alireza"**; the handle is `@codered_engine`. Master's rule is codered usernames on public profiles. Change the display name to **"Codered Engine"** if Fiverr accepts it, or add the brand to the display name.
2. The only live gig is the generic **"geo audit of your ai search visibility in 24 hours" from $88** (category Generative Engine Optimization). That is the generic audit type rejected as a headline by `plans/product-law.md`. Pause or delete it, or keep it only as a clearly secondary gig. Do not let it be the profile's headline.

### Gig fields

- **Title (69 characters, limit 80):** `I will repair your Google Sheets workflow and block AI agent mistakes`
- **Category:** Programming & Tech → the closest live Google Sheets / Apps Script subcategory. Do **not** publish this gig under Generative Engine Optimization.
- **Search tags (5):** `google sheets`, `apps script`, `ai agents`, `spreadsheet`, `automation`. If Fiverr rejects spaces in tags, use `googlesheets`, `appsscript`, `aiagents`, `spreadsheet`, `automation`. Do not reuse `GEOAUDIT`; it belongs to the old generic audit.

**Description (Fiverr-safe: no external link, no email, no off-platform contact; 893 characters):**

```text
Your Google Sheet now takes writes from an AI agent, a form or a script. One wrong write can duplicate rows, overwrite data or turn a customer note into a formula.

I repair the broken workflow, add a guard where the agent writes, and prove the guard with a 14-case Agent Misuse Test on a copy.

What the guard does:
- One request ID is applied once; replays and conflicting retries are refused.
- Strict schema, date and email checks; unknown fields and renamed headers rejected.
- Formula-like text is neutralised; instruction-like notes are quarantined for a person.
- Read-only mode, batch caps and row limits.
- An audit record for every decision.

You get the repaired Apps Script code, the guard, the test file and a report with each case pass or fail.

Send a short message first: what the sheet does, what fails, and which tool writes to it. No passwords or live customer data needed.
```

**Packages (keep each package description at or under 100 characters):**

| Package | Name | Price (EUR, or nearest USD if the form forces USD) | Delivery | Revisions | Description |
| --- | --- | --- | --- | --- | --- |
| Basic | Rescue | €290 / $320 | 3 days | 1 | Repair up to 2 broken functions or triggers, reproduced on a copy. Test log included. |
| Standard | Agent-Proof Sheet | €690 / $760 | 5 days | 1 | Repair + guard layer + 14-case Misuse Test on a copy, with report and test file. |
| Premium | Agent-Proof Back Office | €1,290 / $1,420 | 10 days | 2 | 2 sheets or up to 5 functions: repair, guards, 14-case test suite and runbook. |

**Gig extras:**
- Extra sheet — +€240 / +$265, +2 days.
- Re-test after a workflow change — +€190 / +$210, +2 days.

**Requirements (5 questions):**
1. Which Google Sheet and workflow should change? What should it do, and what happens instead?
2. Which tool writes to the sheet: a form, Apps Script, an AI assistant/MCP connector or your own API?
3. What are the column headers? (Share a copy or screenshots; never send passwords or API keys.)
4. Who owns the Google account, and can you run Apps Script on a copy?
5. What is your ideal delivery date, and do you prefer English or German?

**FAQ (5):**
1. **Do I need to share my live spreadsheet?** No. I work on a copy or sanitized copy. Never send passwords, API keys or live customer data.
2. **How is this different from a normal Apps Script fix?** A fix restores the workflow. This adds a guard at the agent write path and proves it with a 14-case misuse test and a per-case report.
3. **Does it work with Claude, ChatGPT, Cursor or n8n?** Yes, when the agent calls your own Apps Script write function. If the agent has direct edit rights and writes around your script, the guard cannot intercept it.
4. **What do you need to start?** A short description, a copy of the sheet or screenshots, the column headers and the expected result. I confirm scope, fixed price and date first.
5. **Can I add a second sheet?** Yes: +€240. If you change the workflow later, a re-test round is +€190.

**Gallery suggestion:** upload 2–3 screenshots of the test output and report from `demo/agent-misuse-report.json` (green 14/14 table; guard rule list; before/after loose-row demo). Do not screenshot client data.

### Fiverr inbox warning (Master, urgent)

Gmail shows 6+ messages from different Fiverr users on 13 and 15 Dec 2026 saying they "placed an order" and asking to check an attached document/PDF. No official Fiverr order confirmation email was found. Treat these as **likely phishing**: do not open links or attachments. Check the Fiverr **Orders** page and report the messages in Fiverr. Do not reply with personal details.

## 2. Contra — finish profile and add the service (Master confirmation needed for writes)

**Why it is here:** public profile <https://contra.com/w/codered_engine_7q5hznkb> is live. Contra's official MCP (https://contra.com/features/mcp) uses a prepare-and-confirm flow, and its terms prohibit unapproved agents/engines. RAIL-Q2 did not log in, did not use the MCP and did not change anything.

**Profile blockers:** tax form still needs the **11-digit German tax ID** (enter it yourself, never in the repo or chat); complete payout/wallet.

**Suggested updates (paste manually or approve one confirmed MCP write):**

- **Tagline (replace "AI-readiness audits for websites. Scored report in 24 hours."):**
  `Google Sheets repairs that hold up when an AI agent writes.`
- **One-liner:**
  `I fix Google Sheets + Apps Script workflows, guard the agent write path, and prove it with a 14-case misuse test on a copy.`
- **About / bio:**

```text
I fix Google Sheets and Apps Script workflows, then guard them against the mistakes AI agents make.

Most repairs stop when the formula works again. I also add a guard at the point where an agent writes: one request ID applied once, strict schema, date and email checks, formula neutralisation, read-only mode, batch caps and an audit record. Then I attack the guard with a 14-case Agent Misuse Test on a copy.

You get the repaired code, the guard, the test file and a per-case report. Public demo: 17 tests pass (3 repair, 14 misuse); the report and code are in a public GitHub repository.

Fixed prices: Rescue €290 (3 working days), Agent-Proof Sheet €690 (5 working days), Agent-Proof Back Office €1,290 (10 working days). Add a second sheet for €240, or a re-test after a workflow change for €190.

Work is done on a copy. I do not ask for passwords or API keys, and I do not claim client results I cannot show. I work in English and German from Essen, Germany.
```

- **Service to add:** `Agent-Proof Sheet — Google Sheets repair with a 14-case agent-misuse test`
  - Description: use the offer page copy (`freelance/offers/2026-12-16-agent-proof-sheet.md`).
  - Packages: Rescue €290 / 3 days; Agent-Proof Sheet €690 / 5 days; Agent-Proof Back Office €1,290 / 10 days.
  - Deliverables: repaired Apps Script code; guard layer; 14-case test file; per-case report with hash; handover notes.
  - Link: `https://codered-dot.github.io/income-engine/freelance/agent-proof-sheet/`.
- **Work post / case study to add:**
  - Title: `Agent-Proof Sheet: a 14-case misuse test for a guarded Google Sheet`
  - Body: describe the guard, the 14 cases and the public demo commit; link to the demo repo and the offer page. This is a public, non-client work sample; do not call it a client result.
- **Existing work posts:** the four current posts are AI-readiness audits (generic-audit category). Keep them as archive, but make Agent-Proof Sheet the profile headline and first service.

## 3. Upwork — publish the profile, then send D07 manually

**Blocked at profile publish (Master only):** Upwork needs birthday, street address and phone before the profile can go live. Enter them in Upwork; never put them in the repo or chat.

**After the profile is live:**
- Open <https://www.upwork.com/freelance-jobs/apply/Google-Apps-Script-Automation-Specialist_~022131155166260694135> signed in.
- Paste the exact text from `freelance/sent/queue/2026-12-16-D07.txt` (SHA-256 `804d4ea2cdf2d27e97b32b7de8df8542108c79bb73998885ca8c13107d6ff925`), fixed price $499.
- Do not use a bot or script: Upwork's automation policy allows warnings or bans. An approved API/MCP key is the only automation route, and proposals through MCP need the owner's explicit confirmation.
- If Master wants to offer Agent-Proof Sheet on Upwork, use the Fiverr-safe description and the €290 / €690 / €1,290 tiers; the public repo link may be used in a proposal, not in a profile field that Upwork forbids.

## 4. Freelancer.com — wallet and D06 manual send

**Blocked by the declined $20 deposit (Master decision).** If Master resolves the wallet/deposit:
- Open <https://freelancer.com/projects/content-writing/training-work-landing-page> signed in.
- Paste the exact text from `freelance/sent/queue/2026-12-16-D06.txt` (SHA-256 `6af03d7cb8db410c217728700d5c3dd118903e70d52483034a93caeba521c796`), fixed price $499.
- No automated access or bidding: Freelancer User Agreement §33 bans robots, scrapers and other automated means without written permission.

## 5. freelancermap — one proven send, reply watch armed

- D05 was sent and confirmed by the platform on 2026-12-16T09:38:53Z (HTTP 201, `hasApplied: true`, conversation 5360020, €299, exact text SHA-256 `48a6c32f04655fd8f572edb5f5d94a33124a1602993efab8902ec3349611f33b`). Do not edit or resend it.
- If a reply arrives, `freelance/agent/reply-watch.mjs` sends the stored German answer (`freelance/agent/replies/2026-12-16-D05.de.txt`) once and records it. The daily send cap of 1 was already used by D05.
- If the `FREELANCERMAP_COOKIE` secret is now expired, refresh it in GitHub Settings → Secrets → Actions. If a client reply sits unanswered, answer manually in the freelancermap inbox with the same stored German text.

## 6. PeoplePerHour, Twine, Malt — no action possible today

- **PeoplePerHour:** account sign-in did not complete earlier; no fitting live listing was found (the one relevant project is paused). Manual only; terms ban crawling and auto-responders.
- **Twine:** bans any third-party AI agent, bot or script, including searching and applying; permanent suspension risk. Do not automate, do not log in with a script.
- **Malt:** no Gmail evidence of an account; no public listings; §10.2 bans scraping. Needs Master to confirm whether an account exists before any use.

## 7. One-line checklist for Master

1. Fiverr: change display name from "Alireza" to a codered name; pause/delete the $88 generic GEO-audit gig; publish the Agent-Proof Sheet gig with the fields above; check the Orders page and report the suspicious inbox messages.
2. Contra: enter the 11-digit German tax ID and finish payout; paste the new tagline, bio and service (or approve one MCP write); add the work post.
3. Upwork: enter birthday, street and phone; publish the profile; send D07 manually.
4. Freelancer.com: decide on the $20 deposit; send D06 manually if the wallet works.
5. freelancermap: refresh `FREELANCERMAP_COOKIE` if the inbox check fails; answer any client reply.
6. Read the offer page and the demo; say whether the €290 / €690 / €1,290 prices and the "work on a copy only" rule are approved as written.
