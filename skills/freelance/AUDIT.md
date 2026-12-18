# Forensic Audit of Last 3 Real Outbound Proposals & Follow-Ups (`D05`, `E01`, `E02`)

**Audit Date:** 2026-12-18
**Epistemic Method:** Every claim separates verbatim `EXTRACTED` repository/payload evidence from `INFERRED` operational root-cause diagnosis. Zero client replies, outcomes, or identities were invented.
**Portfolio Ledger Summary at Audit Time:** 3 confirmed proposals (`D05` €299 + `E01` €690 + `E02` €690 = €1,679 pipeline), 2 email follow-ups (`E01-FU1`, `E02-FU1`), **0 confirmed replies**, **€0 revenue**.

---

## 1. D05 — freelancermap (`job_50088380ce2c` / Conversation `5360020`)

### EXTRACTED Facts
- **Platform & Lane:** `freelancermap.de` via `freelancermap_logged_in_application_form` (HTTP `201`, `hasApplied: true`, `inboxConversationId: 5360020`, `inboxMessageMatchesExactText: true`).
- **Sent Timestamp:** `2026-12-16T09:38:53Z` (`10:38:53+01:00`).
- **Job & Service:** *"SEO und GEO Content Freelancer für B2B Industrie (Metall, Kunststoff, Maschinenbau) im DACH Raum"*; URL `https://www.freelancermap.de/projekt/seo-und-geo-content-freelancer-fuer-b2b-industrie-metall-kunststoff-maschinenbau-im-dach-raum`; recorded `serviceId: landing_page_copy`, `tier: middle`, **€299 EUR**; quota `1/10` month used.
- **Reply Status (at `2026-12-17T21:28:37Z`):** **`UNKNOWN`** (`unknown_session_dead`, `replied: null`, `needsHuman: true` — `FREELANCERMAP_COOKIE` expired/bot-walled).
- **Exact Defect Excerpts:**
  - Opening (first line, 206 chars before break, no greeting, quotes ad — good start, though paragraph 1 runs **830 chars / >8 lines**, exceeding paragraph limit).
  - Proof links: `https://codered-dot.github.io/income-engine/` and **`https://pomf2.lain.la/f/rl8fr74l.pdf`**
  - Unverified metric claim: `"GEO-Audit-Bericht (91,4/100)"` (linked only to `pomf2.lain.la` ephemeral host, not in permanent Proof Index).
  - Multi-tier upsell dump inside outbound pitch: quotes €299 (`Dieses Paket ergänzt eine zweite Leistungs- oder Branchenseite`), pitches `"Die nächste Stufe ist das Große Paket: Es liefert die Texte in einer zweiten Sprache und 30 Tage kleine Textkorrekturen"`, AND appends **`https://buy.stripe.com/7sY5kGdaigUM4iBcGc4ko1l`** (`GEO-Audit 149 €`).

### Concrete Weaknesses, Rules Broken & Gate Codes Fixed
| # | Weakness (EXTRACTED Quote) | Rule Broken | Blocking Skill & Gate Code | Fix Applied & Regression ID |
|---|---|---|---|---|
| 1 | `https://pomf2.lain.la/f/rl8fr74l.pdf` temporary anonymous file host | Trust & verifiable permanent proof provenance | `verified-proof-matching` -> `EPHEMERAL_OR_UNTRUSTED_PROOF_HOST` | Banned ephemeral hosts (`pomf2.lain.la`, `catbox.moe`, `tmpfiles.org`, etc.); requires permanent `github.com`/`codered-dot.github.io` URL (`REG_D05_EPHEMERAL_HOST`). |
| 2 | `https://buy.stripe.com/7sY5kGdaigUM4iBcGc4ko1l` inside proposal | Hard Rule #4 (no checkout/Stripe links in proposals) | `compliance-and-tos-guardrail` -> `CHECKOUT_LINK_IN_PROPOSAL` | Hard regex & link-scanner rejection on `buy.stripe.com` and checkout URLs (`REG_D05_STRIPE_LINK`). |
| 3 | Pitches €299 middle tier + `"Große Paket"` upsell + €149 GEO-Audit checkout | Outbound packaging rule (single scoped offer, no tier menu) | `platform-and-gig-offer-packaging` & `micro-deliverable-or-spec-sketch` -> `MULTI_TIER_DUMP_IN_OUTBOUND` | Outbound gate rejects multi-tier/upsell dumps; enforces single scoped offer (`REG_D05_MULTI_TIER_DUMP`). |
| 4 | Paragraph 1 exceeds 3 lines (`~125 words` dense block) & `serviceId: landing_page_copy` overlaps banned generic `marketing_copy` | Formatting ≤3 lines/para & strict catalog mapping (`tech_writing_en_de`) | `platform-and-gig-offer-packaging` -> `PARAGRAPH_TOO_LONG`; `lead-qualification-and-fit-scoring` -> `PROOF_TAG_MATCH_TOO_LOW` | Enforced ≤3 lines/para, `tech_writing_en_de` technical writing framing, and vertical proof tag threshold ≥0.80 (`REG_D05_PARAGRAPH_AND_PROOF`). |
| 5 | Reply status `unknown_session_dead` without pausing channel | Hard Rule #10 (fail closed on missing evidence) | `reply-triage-and-scope-defense` & `tos-safe-job-discovery` -> `SESSION_UNVERIFIED_FAIL_CLOSED` | Gate blocks any new `freelancermap` discovery, send, or follow-up whenever `sessionOk !== true` (`REG_D05_DEAD_SESSION`). |

### INFERRED Assessment
Embedding an anonymous `pomf2.lain.la` PDF alongside a €149 `buy.stripe.com` checkout link inside an unrequested multi-tier pitch to a German B2B industrial agency likely undermined enterprise credibility before conversation `5360020` could convert. **Action now:** Keep `D05` marked `REPLY_UNKNOWN_COOKIE_DEAD`; Master must refresh `FREELANCERMAP_COOKIE` and inspect inbox thread `5360020` before any further `freelancermap` action.

---

## 2. E01 & E01-FU1 — STL Sites (`info@speedtoleadsites.com`)

### EXTRACTED Facts
- **Original (`E01`):** Sent `2026-12-17T01:27:57Z`, Gmail ID `1a2819cf7a67ccfb`, thread `1a2819cf7a67ccfb`. **226 words.** Sender display **`Tasdit <tasdit44@gmail.com>`** while signing **`Codered Engine / codered.engine@gmail.com`**. Subject: `Sheet guard for AI call summaries (if they land in Google Sheets)`. Listed 3 fixed tiers (`€290 / €690 / €1,290` + `€240`).
- **Source Basis (`E01`):** Job post for *"n8n + AI voice developer"* (`agentopsboard.com` mirror read only; original n8n/Make/Retell forum posts NOT accessed by automation; contact `info@speedtoleadsites.com` pulled from general website).
- **Promise Made in `E01`:** Ended explicitly: **`"if not, no follow-up from me."`**
- **Follow-Up (`E01-FU1`):** Sent **`2026-12-17T03:38:27Z`** (**2h 10m 30s** after `E01`!), Gmail ID `1a2821473d8e2f9e`, thread **`1a2821473d8e2f9e` (NEW thread, different from `1a2819cf7a67ccfb`)**, 173 words, same `Tasdit <tasdit44@gmail.com>` sender.
- **Reply Status (`2026-12-17T15:06:10Z` Gmail attestation):** `replied: false` (`0/4` replied).

### Concrete Weaknesses, Rules Broken & Gate Codes Fixed
| # | Weakness (EXTRACTED Quote / Fact) | Rule Broken | Blocking Skill & Gate Code | Fix Applied & Regression ID |
|---|---|---|---|---|
| 1 | Only `agentopsboard.com` mirror read; original forum posts never read; email taken from general website `info@` without confirmed email invite on primary ad | Hard Rule #3 (no cold email; primary source required) | `tos-safe-job-discovery` -> `MIRROR_ONLY_UNVERIFIED` & `COLD_EMAIL_FORBIDDEN` | Discovery gate forbids `mirror_only` solicitation and requires verbatim `explicitEmailInviteQuote` from `primarySourceUrl` (`REG_E01_MIRROR_ONLY`). |
| 2 | `From: Tasdit <tasdit44@gmail.com>` signing `Codered Engine / codered.engine@gmail.com` | Hard Rule #6 (`codered` identity only) | `compliance-and-tos-guardrail` & `verified-proof-matching` -> `SENDER_IDENTITY_MISMATCH` | Gate requires `outboundSenderName` & `outboundSenderEmail` to match `codered` (`codered.engine@gmail.com`) (`REG_E01_SENDER_MISMATCH`). |
| 3 | Pitched adjacent Sheet guard for a role asking for an `n8n + AI voice developer` without even knowing if STL Sites uses Google Sheets (`"if they land in Google Sheets"`) | Qualification fit threshold & vague brief deliverable match | `lead-qualification-and-fit-scoring` -> `FIT_SCORE_BELOW_THRESHOLD` | Scoring deducts heavily for mismatched core stack & unconfirmed Sheet use (`REG_E01_ADJACENT_MISMATCH`). |
| 4 | Quoted `€290 / €690 / €1,290` + `€240` three-tier menu; opener `"Hi Evan,\n\nI saw your STL Sites job post..."` | Outbound single-scope packaging & diagnostic hook (`0` filler) | `first-two-line-diagnostic-hook` -> `HOOK_GENERIC_FILLER`; `platform-and-gig-offer-packaging` -> `MULTI_TIER_DUMP_IN_OUTBOUND` | Hook gate rejects `"I saw your... job post"`; outbound rejects unprompted 3-tier price menus (`REG_E01_HOOK_AND_MENU`). |
| 5 | `E01-FU1` sent **2h 10m** after `E01`, in a **new Gmail thread**, after `E01` promised **`"no follow-up from me"`** | Cadence integrity, thread continuity, promise-keeping | `follow-up-cadence` -> `FOLLOWUP_TOO_EARLY`, `FOLLOWUP_NEW_THREAD_FORBIDDEN`, `FINALITY_PROMISE_BROKEN` | Enforced 72h min wait, exact `threadId === originalThreadId`, and finality-promise lock (`REG_E01_FU1_VIOLATIONS`). |

---

## 3. E02 & E02-FU1 — Perunium.AI / EventAI (`peria@eventai.fun`)

### EXTRACTED Facts
- **Original (`E02`):** Sent `2026-12-17T02:09:20Z`, Gmail ID `1a281c2db378bc05`, thread `1a281c2db378bc05`. **247 words.** Sender **`Tasdit <tasdit44@gmail.com>`**. Ad URL `https://community.n8n.io/t/.../335386` posted **`2026-12-11T11:13:54Z`** (**6 days 14 hours 55 minutes old** at send time!), hiring a *"Polish-speaking AI Implementation Specialist"*. Email explicitly admitted not applying for the role (`"I do not speak Polish"`), offered `€290 / €690 / €1,290` tiers.
- **Follow-Up (`E02-FU1`):** Sent **`2026-12-17T03:38:27Z`** (**1h 29m 07s** after `E02` — the exact same second as `E01-FU1`!), Gmail ID `1a2821473c164b57`, thread **`1a2821473c164b57` (NEW thread)**, 184 words.
- **Cross-Send Duplication:** Core 2nd paragraph of `E02` shares substantial boilerplate with `E01` (same duplicate/date/formula/prompt-injection enumeration, same `€290/€690/€1,290` menu, yielding `< 75%` token uniqueness vs `E01`!).
- **Reply Status (`2026-12-17T15:06:10Z` Gmail attestation):** `replied: false` (`0/4` replied).

### Concrete Weaknesses, Rules Broken & Gate Codes Fixed
| # | Weakness (EXTRACTED Quote / Fact) | Rule Broken | Blocking Skill & Gate Code | Fix Applied & Regression ID |
|---|---|---|---|---|
| 1 | Ad age ~**159 hours (6.6 days)** at send time with zero confirmation still open | Ad freshness cap (≤72h unconfirmed) | `tos-safe-job-discovery` -> `JOB_EXPIRED` | Blocks ads >72h without verified recent `confirmedStillOpen` proof (`REG_E02_STALE_AD`). |
| 2 | Core requirement was `"Polish-speaking AI Implementation Specialist"` (`"I do not speak Polish"`) | Market/language requirement mismatch | `lead-qualification-and-fit-scoring` -> `LANGUAGE_REQUIREMENT_MISMATCH` | Auto-rejects when job requires a spoken/written language outside `en`/`de` (`REG_E02_LANGUAGE_MISMATCH`). |
| 3 | Boilerplate middle paragraph & 3-tier dump mirrored `E01` (<75% token diff) | Advice #9 `>= 75%` uniqueness & single-tier outbound | `compliance-and-tos-guardrail` -> `PROPOSAL_TEMPLATE_DUPLICATE`; `platform-and-gig-offer-packaging` -> `MULTI_TIER_DUMP_IN_OUTBOUND` | Word + 3-gram shingle similarity check against last 20 sends blocks cloned pitch blocks (`REG_E02_BOILERPLATE_CLONE`). |
| 4 | `E02-FU1` sent **1h 29m** later (same burst timestamp `03:38:27Z` as `E01-FU1`) in a **new thread** (`Tasdit` sender) | Cadence min 72h, same thread, codered sender | `follow-up-cadence` -> `FOLLOWUP_TOO_EARLY`, `FOLLOWUP_NEW_THREAD_FORBIDDEN`; `compliance-and-tos-guardrail` -> `SENDER_IDENTITY_MISMATCH` | Enforced 72h wait, strict thread matching, and codered sender identity (`REG_E02_FU1_BURST`). |

### INFERRED Assessment & Portfolio Action
Sending `E01-FU1` and `E02-FU1` within 2 hours of midnight emails—in brand-new email threads under a mismatched `Tasdit` display header while violating an explicit `"no follow-up"` promise on `E01`—created unmistakable automated-outreach signals. **Action now:** Both `E01` and `E02` remain permanently capped (`followUpsAllowed: 0`), with zero further messages sent, transitioning automatically to `CLOSED_LOST_NO_REPLY` on `2026-12-31` if still unreplied. Live rail connector remediation (`GMAIL_APP_PASSWORD`, sender switch to `codered.engine@gmail.com`, `FREELANCERMAP_COOKIE` refresh) is queued in `### MASTER-ONLY`.
