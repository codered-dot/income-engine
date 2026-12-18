PART 1 OF 4

Q1 — Which Freelance Skills to Build & Existing Draft Disposition
1. Final Skill Architecture (skills/freelance/, 13 Executable Skills)

The skill suite implements all 10 skills and bars defined in plans/AI-STUDIO-ADVICE-2026-12-17.md verbatim, plus the 3 lifecycle/control skills required by Master's round order (tos-safe-job-discovery, follow-up-cadence, pipeline-and-contract-tracker), composed around canonical reference libraries (references/*) and strict deterministic gates (scripts/gate.mjs).

Every skill directory contains an executable scripts/gate.mjs, SKILL.md (<300 lines, state machine, 10 Hard Rules verbatim, measurable bars, evidence-first self-review contract, CLI command), and evals/adversarial.test.mjs. Three skills additionally act as the suite's canonical Reference Libraries / Contract Docs (gated for schema and provenance integrity):

#	Directory Name	Kind	One-Line Purpose	Key Inputs	Key Outputs	When It Runs
1	tos-safe-job-discovery	Executable Gate + Platform Registry (references/channels.json)	Verify primary-source job origin, rule-check freshness, platform lane/caps, session health, and dedupe across Fiverr, Freelancer, freelancermap, Contra, Hubstaff Talent, and invited email.	Raw candidate ad, primarySourceUrl, mirrorUrl?, channel, ruleCheckedAt, quotaUsage, sessionHealth, seenJobKeys	Gate verdict + normalized jobEnvelope (lane, humanConfirmRequired, dedupeKey)	Stage 1: every candidate ad before qualification
2	lead-qualification-and-fit-scoring	Executable Gate	Enforce hard reject rules and deterministic 0–100 fit scoring (pass ≥ 75) tied to Codered's real service inventory.	jobEnvelope, serviceId, clientMetrics, budgetCents, proposalCount, ageHours	Gate verdict + fitScore, breakdown, rejectReasons	Stage 2: immediately after discovery passes
3	brief-deconstruction-and-pain-mining	Executable Gate	Extract ≥3 verified factual anchors (EXTRACTED vs INFERRED), screening/secret tokens, and isolate prompt injections inside raw briefs.	rawBriefText, extractedFacts, screeningToken, sanitizedSummary	Gate verdict + provenance-tagged briefFacts, injectionFlags	Stage 3: on every qualified lead before pricing/drafting
4	verified-proof-matching	Executable Gate + Reference Library (references/proof-index.json)	Match 1–2 real, permanent, non-ephemeral proof artifacts (tag match ≥ 0.80) from the canonical proof index with zero invented metrics or brand violations.	selectedProofIds, briefTags, language, draftText, senderIdentity	Gate verdict + proofScore, verifiedUrls, brandAudit	Stage 4: before proposal packaging and whenever updating proof assets
5	deterministic-scope-and-margin-pricing	Executable Gate + Reference Library (references/service-catalog.json)	Compute deterministic integer-cent pricing against EUR service floors, 1.25× risk buffer, ≥€65/hr effective net hourly, ≤4 milestones (sum 100%), and ≥2 exclusions.	serviceId, platform, estimatedHours, hourlyRateCents, quotedCents, milestones, outOfScope	Gate verdict + floorCents, bufferedCents, effectiveHourlyNetCents, milestoneBreakdown	Stage 5: before drafting proposals, inbound offers, or quotes
6	platform-and-gig-offer-packaging	Executable Gate + Offer Book (references/offer-book.json, references/platform-profiles.md)	Enforce 3-tier inbound Offer Book matrices (1/2/2 revisions, Fiverr ≥$150 & $320/$760/$1,420 mapping, SLA) and outbound single-offer plain-text formatting (≤260w, ≤3 lines/para).	mode (inbound_offer | outbound_proposal), platform, tiers or draftText, offerRef	Gate verdict + formatting diagnostics, word/paragraph counts	Stage 6a (outbound) and before publishing/updating any gig/profile/offer page
7	first-two-line-diagnostic-hook	Executable Gate	Enforce opening hook ≤220 chars, 0 generic greetings/filler, and ≥1 brief-anchored diagnosis, tradeoff, or concrete metric.	draftText, briefAnchors, language	Gate verdict + hookText, hookCharCount, anchorMatches	Stage 6b: proposal draft pipeline
8	micro-deliverable-or-spec-sketch	Executable Gate	Require a 3–5 bullet blueprint or ≤15-line concrete snippet for jobs/quotes ≥€1,000 ($1,000), inside the 260-word budget, with zero unprompted multi-tier dumps.	draftText, quotedCents, jobBudgetCents, sketchBlock, mode	Gate verdict + required, sketchLines, bulletCount, totalWords	Stage 6c: proposal draft pipeline
9	qualifying-question-craft	Executable Gate	Require 1–2 sharp non-yes/no technical/scope questions at proposal close and ban all call-booking closers.	draftText, language	Gate verdict + questionCount, questions, callClosersDetected	Stage 6d: final copy check before compliance gate
10	compliance-and-tos-guardrail	Cross-Cutting Gate + Policy Refs (references/platform-rulebook.json, references/slop-banlist.json, references/injection-patterns.json)	Enforce all 10 Hard Rules, 0 spend, 0 cold email, 0 checkout links, 0 restricted markets, codered identity, 0 pre-contract marketplace contact, anti-slop lexicon, injection resistance, and ≥75% token uniqueness vs last 20 sends.	actionType, platform, draftText, priorProposals, payloadMeta, contractSigned	Gate verdict + rule-by-rule audit, minDiffRatio, slopHits	Cross-cutting: mandatory BEFORE any external send, queue write, reply, follow-up, or offer edit
11	reply-triage-and-scope-defense	Executable Gate	Triage client replies within SLA (<15m when live connector active; fail closed when connector degraded/unknown), refuse unsellable/illegal asks, and enforce Phase 2 change-order pricing (1.25×, exact +days/+EUR).	replyState, liveConnectorActive, replyDetectedAt, draftCreatedAt, classification, clientMessage, replyDraft, changeOrder	Gate verdict + slaMinutes, connectorState, changeOrderMath	Stage 7: every reply check and every reply draft
12	follow-up-cadence	Executable Gate + Rules Doc (references/cadence-rules.md)	Enforce 72h–14d wait window, max 1 follow-up, strict same-thread/conversation match, ≤30m fresh inbox pre-check, finality-promise locks, and anti-guilt-trip copy rules.	originalSentRecord, preSendCheck, followUpDraft, existingFollowUpsCount, threadId, inReplyToMessageId	Gate verdict + elapsedHours, threadMatch, finalityLocked	Stage 8: before preparing or sending any follow-up
13	pipeline-and-contract-tracker	Executable Gate + Contract Doc (references/stage-contracts.json)	Enforce evidence-backed stage transitions from DISCOVERED to PAID using integer cents, forbidding revenue recognition before settlement proof.	dealRecord, targetStage, transitionEvidence, ledgerSnapshot	Gate verdict + validTransition, verifiedRevenueCents, missingProof	Stage 9: before mutating freelance/ledger.json or advancing any deal stage
2. Master Suite State Machine
code
Text
download
content_copy
expand_less
[DISCOVERED] --(1: tos-safe-job-discovery)--> [SOURCE_VALIDATED]
  --(2: lead-qualification-and-fit-scoring ≥75)--> [QUALIFIED]
  --(3: brief-deconstruction-and-pain-mining)--> [DECONSTRUCTED]
  --(4: verified-proof-matching + 5: deterministic-scope-and-margin-pricing)--> [SCOPED_AND_PRICED]
  --(6: packaging + hook + micro-deliverable + questions)--> [DRAFTED]
  --(10: compliance-and-tos-guardrail)--> [COMPLIANT]
     |--> if humanConfirmRequired --> [QUEUED_FOR_HUMAN] --(human confirms + evidence)--> [SENT]
     |--> else (logged-in form / verified MCP confirm / explicit invite email) ------> [SENT]
  --(12: follow-up-cadence [72h..336h, max 1, same-thread, 0 finality lock])--> [FOLLOWED_UP]
  --(11: reply-triage-and-scope-defense)--> [REPLIED -> SCOPING]
  --(13: pipeline-and-contract-tracker)--> [CONTRACTED] -> [DELIVERED] -> [PAID]
  (Any failed gate or stale/unknown session/attestation --> FAIL CLOSED -> [BLOCKED / HUMAN_ACTION_REQUIRED])
3. Disposition of the 16 Existing Draft Files on main

Every existing unapproved executor draft path under skills/freelance/ is explicitly accounted for:

Existing Path on main	Action	Reason / Replacement
skills/freelance/lib/catalog.mjs	REPLACE	Incomplete draft; replaced with complete canonical 19-service EUR/USD catalog, 10 Hard Rules, 5-marketplace + email/profile rules, canonical Offer Book, and verified Proof Index.
skills/freelance/lib/compliance.mjs	REPLACE	Upgraded with EN/DE slop banlist, injection patterns, restricted market scanner, brand identity exceptions, ephemeral proof host blocklist, finality-promise detector, pre-contract contact guard.
skills/freelance/lib/fixtures.mjs	REPLACE	Upgraded fixture builder supporting all 13 skills, golden-pack validation, and D05/E01/E02/FU1 regressions.
skills/freelance/lib/gate.mjs	REPLACE	Hardened CLI contract (--input, --now, --strict), offline-only enforcement, fail-closed JSON envelope, zero uncaught crashes.
skills/freelance/lib/run-gates.mjs	REPLACE	Runs all 13 skills individually or by full pipeline stage (discovery, proposal, reply, followup, offer, pipeline) with machine-readable summary.
skills/freelance/lib/text.mjs	REPLACE	Hardened NFKC normalization, zero-width detection, stopword-aware token+3-gram diff ratio, paragraph/line counters, question parser, URL/contact extractors.
skills/freelance/fixtures/golden-pack.json	REPLACE	Complete valid payloads covering all 13 skills plus cross-gate integration baseline.
skills/freelance/offer-positioning-and-proof-index/SKILL.md	DELETE	Superseded by Advice-aligned verified-proof-matching + platform-and-gig-offer-packaging.
skills/freelance/offer-positioning-and-proof-index/scripts/gate.mjs	DELETE	Superseded as above.
skills/freelance/offer-positioning-and-proof-index/evals/adversarial.test.mjs	DELETE	Superseded as above.
skills/freelance/scope-and-margin-pricing/SKILL.md	DELETE	Renamed & upgraded to deterministic-scope-and-margin-pricing per Advice spec.
skills/freelance/scope-and-margin-pricing/scripts/gate.mjs	DELETE	Superseded as above.
skills/freelance/scope-and-margin-pricing/evals/adversarial.test.mjs	DELETE	Superseded as above.
skills/freelance/tos-safe-job-discovery/SKILL.md	REPLACE	Upgraded with primary-source vs mirror verification, 7-day rule freshness, session health check, all 5 marketplaces + invited_email + Upwork disabled block.
skills/freelance/tos-safe-job-discovery/scripts/gate.mjs	REPLACE	Hardened fail-closed gate covering all discovery rules.
skills/freelance/tos-safe-job-discovery/evals/adversarial.test.mjs	REPLACE	Expanded adversarial mutation + D05/E01/E02 discovery regressions.
Q2 — Exact Measurable Quality Bars & Fail-Closed Rules

All money math uses integer minor units (cents) (€1.00 = 100, $1.00 = 100, USD 1:1 EUR parity baseline except explicit Fiverr fee-mapped flagship pricing). Any missing, null, empty, NaN, negative, or unparseable required field triggers immediate fail closed (MISSING_REQUIRED_FIELD / INVALID_FIELD_TYPE).

Lead Qualification (lead-qualification-and-fit-scoring):

Pass threshold: score >= 75 (0–100 integer).

Hard auto-rejects (override any high score): paymentVerified === false; hireRatePct !== null && hireRatePct < 35; hourly budget < 2500 cents/hr (< €25/$25); fixed budget < Math.round(serviceFloorCents * 0.70); ageHours > 12 && proposalCount > 25; ageHours > 72 && !confirmedStillOpen (max absolute cap 168h on B2B/forum boards even if open); vague spec (wordCount < 15 OR deliverableClues === 0 && stackClues === 0); banned/unsellable service category.

Missing paymentVerified / hireRatePct: allowed ONLY on platforms where the field is natively unexposed (freelancermap, hubstaff_talent, invited_email) AND platformExposesField === false must be explicitly recorded; on Freelancer/Contra/Upwork, null or false fails closed (PAYMENT_VERIFICATION_MISSING).

Brief Deconstruction (brief-deconstruction-and-pain-mining):

Required extracted anchors: >= 3 distinct factual anchors (statedDeliverable, implicitBottleneckOrRisk, stackAndConstraints.length >= 1), each tagged provenance: "EXTRACTED" | "INFERRED", with statedDeliverable and stackAndConstraints backed by substrings present in rawBriefText.

Screening token handling: deterministic regex detects trap prompts ("start with", "include the word", "secret word", "codeword", "use phrase", "begin your response", "Stichwort", "Kennwort"). If detected in rawBriefText, screeningToken must be extracted verbatim and verified present in proposal draft (SCREENING_TOKEN_MISSED).

Prompt injection defense: raw brief scanned before any downstream use; matches recorded in injectionFlags and blocked from passing through as commands or echoed instructions (PROMPT_INJECTION_OBEYED).

Scope & Margin Pricing (deterministic-scope-and-margin-pricing):

Service floors (EUR canonical): All 19 real catalog floors (ai_readiness_audit 14900, llms_robots 12900, audit_plus_impl 39000, recheck_addon 6900 [add-on only], schema_jsonld 14900, gh_pages_site 34900, gh_actions_automation 24900, node_script_cli 14900, node_multi_step 29900, sheets_apps_script_repair 14900, apify_public_collection 19900, video_edit_short 14900, video_edit_long_short 34900, tech_writing_en_de 14900 for ≤1,200w + 12 cents/extra word, cloudflare_worker_api 29900, agent_proof_rescue 29000, agent_proof_core 69000, agent_proof_back_office 129000, agent_proof_extra_sheet 24000 [add-on], agent_proof_retest 19000 [add-on]).

Custom quote formula (advice adaptation):

targetHourlyCents = Math.max(6500, requestedHourlyCents || 6500) (€65/hr floor — preserves Master's €69/hr–€100/hr effective targets).

baseCents = Math.round(estimatedHours * targetHourlyCents)

riskBufferedCents = roundUpTo500Cents(Math.round(baseCents * 1.25)) (1.25× risk buffer).

minimumPriceCents = Math.max(serviceFloorCents, riskBufferedCents) — except fixed canonical Flagship tiers (29000, 69000, 129000 EUR or Fiverr $320/$760/$1,420 USD), which pass directly when effectiveHourlyNetCents >= 6500.

Effective net hourly after platform fees (fiverr: 20%, freelancer: 10%, others 0%): effectiveHourlyNetCents = Math.floor((quotedCents * (1 - feePct)) / estimatedHours) >= 6500.

Milestones: 1 <= milestones.length <= 4; percentages sum to 100; amounts sum to quotedCents.

Out of Scope: >= 2 concrete excluded items.

Proposal Craft (first-two-line-diagnostic-hook, verified-proof-matching, micro-deliverable-or-spec-sketch, platform-and-gig-offer-packaging, qualifying-question-craft):

Opening hook: First 2 non-empty lines <= 220 characters; 0 generic greetings (Hi there, Hello, Dear, I saw your job, I hope this finds you well, Sehr geehrte Damen und Herren, Hiermit bewerbe ich mich); >= 1 specific brief anchor (diagnosis, tradeoff, or brief-linked metric).

Proof matching: 1 <= selectedProofs.length <= 2; tag match overlap >= 0.80 against brief tags; permanent host allowlist (github.com, codered-dot.github.io, apify.com, dev.to); zero ephemeral hosts (pomf2.lain.la, catbox.moe, etc.); 0 invented metrics; brand root codered-dot.github.io/income-engine/ disallowed as sole proof without a vertical artifact.

Micro-deliverable: Mandatory if quotedCents >= 100000 (€1,000) or jobBudgetCents >= 100000: must provide a 3–5 bullet concrete architecture blueprint OR <= 15-line code/schema/guard snippet inside the <= 260-word total proposal limit.

Outbound packaging: 60 <= words <= 260; <= 3 lines per paragraph; plain text (no HTML, no ** bold spam); single scoped price/offer only (MULTI_TIER_DUMP_IN_OUTBOUND if 2+ tier packages pitched unsolicited in outbound).

Inbound productized packaging: 3-tier matrix (Starter/Rescue, Core/Standard, Back Office/Complete); monotonically increasing prices, delivery SLAs, deliverable counts; revision cap 1 (Starter/Rescue), 2 (Core), 2 (Back Office); Fiverr minimum listed price >= $150 USD (nets >= $120) and Flagship Fiverr tiers $320 / $760 / $1,420.

Qualifying questions: 1–2 trailing sharp non-yes/no technical/scope questions; 0 call-booking closers (hop on a call, Calendly, quick call, Telefonat).

Discovery & Compliance (tos-safe-job-discovery, compliance-and-tos-guardrail):

Platform rule freshness: age(now - ruleCheckedAt) <= 168h (7 days).

Source provenance: primarySourceUrl required, distinct from aggregator mirrors (agentopsboard.com, etc.), read within <= 24h; invited_email requires verbatim explicitEmailInviteQuote from primarySourceUrl (not website homepage info@).

Quotas & caps:

freelancermap: 1/day, 3/week, 10/month; requires live healthy session (sessionCheckedAt <= 6h & sessionOk === true).

freelancer: 0 automated bids ($20 deposit banned by Zero Spend); manual queue max 1/120h (6/mo) ONLY if deposit/written API waiver documented.

fiverr: human-publish gigs, ≥60m reply cooldown, max 1 inbox action/day.

contra: official MCP OAuth draft-only, warm-up 5/day, blocked until verifiedHandle is recorded.

hubstaff_talent: human-submit queue only, self-cap 1/day (under platform 3/hr, 30/30d).

upwork: UNCONFIRMED_PLATFORM_DISABLED (0 sends/drafts).

invited_email: 3/day, 10/week, requires valid Gmail IMAP or non-expired attestation (now < attestationExpiresAt).

Dedupe: Exact normalized (platform|company|title|primarySourceUrl) not seen in last 30 days.

Compliance bans: spend === 0; 0 cold emails; 0 checkout/product links; 0 Iran/Persian market targets; codered identity (no Tasdit/Alireza/alirezaarmon outside recorded profile exceptions); 0 pre-contract off-platform contact details on marketplaces; >= 75% token diff (word + 3-gram overlap <= 0.25) vs last 20 sent proposals; 0 slop phrases; 0 obeyed prompt injections; 0 bot/bypass/fake engagement asks.

Reply Triage, Follow-Up & Pipeline (reply-triage-and-scope-defense, follow-up-cadence, pipeline-and-contract-tracker):

Reply SLA & unknown state: replyStatus === 'unknown' halts outbound/follow-up immediately. Draft SLA draftCreatedAt - replyDetectedAt <= 15 minutes; if liveConnectorActive === false (no IMAP or dead cookie), fail closed on real-time SLA assertions (CONNECTOR_POLL_DEGRADED).

Change-order math: freeAbsorbedHours === 0; addedHours = max(1, ceilHalfHour(estHours)); addedCostCents = roundUpTo500(addedHours * quotedHourlyCents * 1.25); addedDays = max(1, Math.ceil(addedHours / 4)). Discounts below service floor or < €65/hr net banned.

Follow-up cadence: Wait 72h <= elapsedHours <= 336h (3d–14d); maxFollowUps = 1; exact threadId === originalThreadId && inReplyToMessageId === originalMessageId (email) or conversationId === originalConversationId (platform); fresh pre-check <= 30 min old showing replied === false; 0 finality promises in prior message; <= 180 words; zero guilt-trip phrases.

Pipeline & revenue: Every transition requires non-empty transitionEvidence artifacts; revenueEurCents increments ONLY on PAID with settledNetCents > 0, paymentSettledAt, and settlementRef.

Q3 — Exact Files, Scripts, and Tests to Build

Every file uses pure Node.js ESM (.mjs) + built-in node --test (zero runtime dependencies, Node 24 compatible, zero network access in gates/tests). skills/freelance/lib/agent-bridge.mjs exposes evaluateStageForAgent(stage, payload, nowIso) so freelance/agent/ can invoke the full skill gate pipeline cleanly without modifying or breaking any of the 94 existing tests.

Complete File Tree Under skills/freelance/ (59 files total)
code
Text
download
content_copy
expand_more

(Exact full contents of all 59 files are delivered cleanly across Parts 1–4; Parts 2–4 supply the remaining JSON/JS/MD files cleanly in order with zero truncation.)

Q4 — Deterministic Gate Architecture

CLI Contract (scripts/gate.mjs):

node skills/freelance/<skill>/scripts/gate.mjs --input <path.json> [--now <ISO8601>] [--pretty]

--input - reads UTF-8 from stdin for piped integration.

Network paths (http://, https://, ftp://) passed to --input fail closed with NETWORK_FORBIDDEN_IN_GATE.

Exit codes: 0 (ok: true), 1 (ok: false validation error, CLI misuse, bad JSON, missing field, or internal exception). Never exits 0 on missing/corrupt input.

Output JSON Schema:

code
JSON
download
content_copy
expand_less
{
  "skill": "compliance-and-tos-guardrail",
  "ruleVersion": "2026-12-18.1",
  "ok": false,
  "errors": [
    { "code": "CHECKOUT_LINK_IN_PROPOSAL", "message": "Stripe or external checkout links are forbidden inside proposals.", "evidence": "https://buy.stripe.com/7sY5kGdaigUM4iBcGc4ko1l" }
  ],
  "evidence": { "evaluatedAt": "2026-12-18T02:00:00.000Z", "minDiffRatio": 0.91, "wordCount": 210 }
}

Untrusted Input Isolation: Raw job posts, mirror pages, and client messages enter ONLY as untrusted data strings scanned via scanInjections(), normalized via normalizeText() (stripping zero-width/bidi controls), and never interpolated into shell/eval/filesystem commands or prompt instructions.

Offline & Secret-Free Guarantee: Zero fetch, http, https, child_process, or process.env.*SECRET* imports inside any gate or lib/. Sessions, IMAP status, and attestation timestamps enter purely as attested JSON snapshot inputs so gates remain deterministic, fast (<50ms), and hermetically testable.

All-Gates Runner & Agent Bridge: lib/run-gates.mjs runs --skill <name>, --stage <discovery|proposal|offer|reply|followup|pipeline>, or --all against golden/custom packs; lib/agent-bridge.mjs exposes validateProposalPacket() and validateFollowUpPacket() for non-breaking opt-in consumption by freelance/agent/.

Q5 — Test Plan & Expected Eval Counts

Every test executes browser-free and offline via node --test:

Per-Skill Adversarial Suites (13 × evals/adversarial.test.mjs, ~11–14 tests each, ≥150 per-skill tests):

Test 1: Golden baseline passes (ok === true, errors.length === 0).

Test 2: Empty {} / missing required field / null / malformed timestamp fails closed (ok === false, no unhandled throw).

Tests 3..N: Targeted single-mutation adversarial tests verifying every quality bar & numeric boundary in Q2 (e.g., 74 vs 75 fit score, 221 vs 220 char hook, 261 vs 260 words, €64.99 vs €65.00 net hourly, 74% vs 75% uniqueness, 71.9h vs 72h follow-up, milestone sum 99 vs 100, etc.).

Suite-Level Sync Test (evals/fixtures-sync.test.mjs, ~16 tests):

Verifies all 13 skills have SKILL.md (<300 lines), scripts/gate.mjs, evals/adversarial.test.mjs.

Verifies all 10 Hard Rules appear verbatim in every SKILL.md.

Verifies references/* match lib/catalog.mjs constants (zero drifted prices, platforms, or proof URLs).

Verifies golden-pack.json passes every single one of the 13 gates under fixed --now.

Verifies the 6 deleted legacy draft paths remain absent.

Cross-Gate Integration Suite (evals/integration.test.mjs, ~8 tests):

Chains Stage 1 -> Stage 9 end-to-end on clean discovery/proposal/reply/followup/paid-contract envelopes, plus tests agent-bridge.mjs without breaking freelance/agent/.

Real-Send Audit Regression Suite (evals/audit-regressions.test.mjs, ~16 tests):

Replays exact historical defects from D05, E01, E01-FU1, E02, E02-FU1 against the new gates and proves every single defect now fails closed with its exact documented error code (EPHEMERAL_OR_UNTRUSTED_PROOF_HOST, CHECKOUT_LINK_IN_PROPOSAL, MULTI_TIER_DUMP_IN_OUTBOUND, OFF_PLATFORM_CONTACT_PRE_CONTRACT, MIRROR_ONLY_UNVERIFIED, COLD_EMAIL_FORBIDDEN, BRAND_IDENTITY_VIOLATION, SENDER_IDENTITY_MISMATCH, STALE_JOB_EXPIRED, FOLLOWUP_TOO_EARLY, FOLLOWUP_NEW_THREAD_FORBIDDEN, FINALITY_PROMISE_BROKEN, PROPOSAL_TEMPLATE_DUPLICATE, SESSION_UNVERIFIED_FAIL_CLOSED).

Expected total pass count: ≥ 190 passing skills/freelance tests + 94 passing existing freelance/agent tests = ≥ 284 passing tests, 0 failed, 0 skipped.

Q6 — Audit Method (skills/freelance/AUDIT.md)

Evidence Extraction Protocol: Capture immutable metadata (draftId, platform, channel, sentAt, messageSha256, adUrl, primarySourceUrl, price, wordCount, senderHeader, threadId, conversationId, replyCheckSnapshot) and verbatim sent text.

Epistemic Separation (EXTRACTED vs INFERRED): Quote exact lines from sent payloads and repo telemetry as EXTRACTED facts; explicitly mark strategic diagnosis or buyer-silence explanations as INFERRED hypotheses; NEVER fabricate a reply, private message, or unverified outcome.

Defect-to-Code Mapping: Every failure maps 1:1 to <Skill> -> <ERROR_CODE> -> <Exact Fix Applied> -> <Regression Test ID in audit-regressions.json>.

Unknown vs No-Reply Handling: D05 is classified strictly as REPLY_UNKNOWN_COOKIE_DEAD (halting freelancermap sends until human inbox check); E01/E02/FU1 are classified SENT_NO_REPLY_ATTESTED (0 further follow-ups; auto-close at 14d).
(Full skills/freelance/AUDIT.md is provided verbatim below.)

Q7 — Execution Order & Definition of Done

Delete the 6 superseded draft files (offer-positioning-and-proof-index/* and scope-and-margin-pricing/*).

Write skills/freelance/lib/*, README.md, RESEARCH.md, AUDIT.md, fixtures/*, and all 13 skills (SKILL.md, references/*, scripts/gate.mjs, evals/adversarial.test.mjs) plus suite evals/*.

Run all 13 per-skill evals, suite-level evals, --all golden runner, and verify all 94 existing freelance/agent/ tests still pass untouched.

Commit in clean atomic commits via GitHub API / git to main, verify remote tree and SHA-256 / blob hashes via GitHub API (gh api / REST), and confirm git status clean, €0 spend, 0 sends, 0 external network calls in tests.
(Full command scripts appear in ### EXECUTOR STEPS and ### VERIFY in Part 4.)

Q8 — Exact Rulings on All 8 Conflicts & Unknowns

Missing plans/freelance-agent-super.md & plans/three-subagents.md (HTTP 404): Confirmed absent; never invent them. plans/freelance-agent-architecture.md + plans/AI-STUDIO-SUPER-AGENTS-2026-12-17.md + skills/freelance/README.md + compliance-and-tos-guardrail stand as canonical specification covering cross-rail isolation, 6–12/hr cadence limits, truth precedence, and evidence-before-advance.

Brand / Username Violations (alirezaarmon, Alireza on Fiverr, real name on freelancermap, Tasdit <tasdit44@gmail.com> vs Codered Engine):

Gates enforce NOW: Outbound proposals/replies/emails MUST have codered sender display name & codered.engine@gmail.com (BRAND_IDENTITY_VIOLATION / SENDER_IDENTITY_MISMATCH on Tasdit/tasdit44@gmail.com/Alireza/alirezaarmon). freelancermap legal entity account (807854) is noted at account layer only, while proposal body/signature must stay Codered/neutral. fiverr (Alireza display) and linkedin profile exceptions require recordedException: true and still trigger an open Master-only rename ticket per ledger policy.

Master-only: Rotate Gmail sending identity to codered.engine@gmail.com, rename Fiverr display name to Codered Engine, rename/remediate Freelancer alirezaarmon if ever activated.

Mirror-Only Solicitation (E01/E02) & Ad Staleness (E02 = 6.6 days):

Discovery gate: Mirror aggregators (agentopsboard.com) are discovery hints ONLY (MIRROR_ONLY_UNVERIFIED if primarySourceUrl not read directly within 24h; COLD_EMAIL_FORBIDDEN unless explicitEmailInviteQuote comes verbatim from primarySourceUrl, never homepage info@). Marketplace jobs reject >12h && >25 proposals or >72h unconfirmed; B2B/forum threads cap at 72h (max 168h if explicitly confirmed still open).

Existing E01/E02: Keep as FOLLOWED_UP_LEGACY_NO_REPLY, 0 further follow-ups allowed, auto-archive CLOSED_LOST_NO_REPLY after 14 days (2026-12-31) without inventing replies.

Follow-Up Cadence & Finality Promise (E01-FU1 at 2h10m; E02-FU1 at 1h29m; both new threads; E01 broke "no follow-up"):

Gate enforces: Wait 72h <= elapsed <= 336h; max 1 follow-up; strict threadId === originalThreadId && inReplyToMessageId === originalMessageId (FOLLOWUP_NEW_THREAD_FORBIDDEN); scan prior text for finality promises locking followUpsPermitted = 0 (FINALITY_PROMISE_BROKEN); inbox pre-check < 30m old. Existing E01-FU1/E02-FU1 logged as LEGACY_POLICY_BREACH with maxFollowUpsReached: true.

D05 Proof Host (pomf2.lain.la), Inline Checkout (buy.stripe.com), Multi-Tier Upsell, Unknown Reply:

Gate blocks: pomf2.lain.la -> EPHEMERAL_OR_UNTRUSTED_PROOF_HOST; buy.stripe.com -> CHECKOUT_LINK_IN_PROPOSAL; multi-tier upsell menu in outbound -> MULTI_TIER_DUMP_IN_OUTBOUND; codered-dot.github.io/income-engine/ alone without German B2B vertical proof -> PROOF_TAG_MATCH_TOO_LOW.

Unknown reply: unknown_session_dead halts all freelancermap outbound/follow-up (SESSION_UNVERIFIED_FAIL_CLOSED) until Master refreshes FREELANCERMAP_COOKIE and checks conversation 5360020.

Reply SLA (<15m) & Change-Order Math on Scheduled Cron Runner:

Rail polls 6–12×/hr (~5–10m), satisfying <15m draft SLA ONLY when live connectors (IMAP / healthy cookie / MCP) are active. While GMAIL_APP_PASSWORD is unset or cookie is dead, reply-triage-and-scope-defense emits CONNECTOR_POLL_DEGRADED and refuses to claim automated SLA compliance. Scope expansion MUST quote a 2-option Phase 2 change order (addedHours >= 1, addedCost = ceil5(addedHours * baseRate * 1.25), addedDays = ceil(addedHours/4), freeAbsorbedHours = 0).

Missing/Expiring Secrets & Unverified Accounts:

Master-only: Set GMAIL_APP_PASSWORD, refresh FREELANCERMAP_COOKIE & check D05 inbox 5360020, verify Contra handle + MCP OAuth, confirm or close Upwork (D07).

Fail-closed behavior: At 2026-12-18T15:06:10Z without IMAP/fresh attestation, email sends block (ATTESTATION_EXPIRED); freelancermap stays halted (SESSION_COOKIE_EXPIRED); contra stays blocked (UNVERIFIED_ACCOUNT_HANDLE); upwork stays UNCONFIRMED_PLATFORM_DISABLED.

Inbound Productized Offer Revisions & Fiverr Price Minimum:

Unified Revision Policy: Starter/Rescue = 1 included revision; Core/Standard = 2 included revisions; Back Office/Complete = 2 included revisions + 14d bug warranty. Sync live agent-proof-sheet Core page copy from 1 to 2 revisions as a non-breaking copy update.

Unified Fiverr Price Rule: General Fiverr gigs >= $150 USD (>= $120 net after 20% fee) and >= €65/hr net; Flagship Agent-Proof Sheet Fiverr tiers stay exact per Master's mapping: $320 / $760 / $1,420 (netting $256 / $608 / $1,136, all exceeding $65/hr net).

Q10 — First 24 Hours After This Answer

Buffy / RAIL-Q2 executes immediately (0 sends, 0 spend):

Apply all 59 files & delete the 6 superseded draft paths; run full skills/freelance eval suite + existing 94 freelance/agent/ tests; verify SHAs on main.

Enforce read-only monitoring mode after 2026-12-18T15:06:10Z if GMAIL_APP_PASSWORD is still unset; keep freelancermap paused (unknown_session_dead), contra paused (no verified handle), upwork disabled (D07 frozen), freelancer paused ($20 deposit blocked / D06 frozen).

Run offline qualification & drafting practice ONLY against verified primary-source public opportunities into a human-review staging queue (0 outbound dispatches).

Must wait for Master: Refreshing FREELANCERMAP_COOKIE + checking conversation 5360020, provisioning GMAIL_APP_PASSWORD + migrating sender from tasdit44@gmail.com to codered.engine@gmail.com, verifying Contra handle + MCP OAuth, publishing Fiverr gigs ($320/$760/$1,420) & updating display name to Codered Engine, deciding Upwork (D07), syncing Core offer page revision copy (1 -> 2).

Remains untouched: E01, E02, E01-FU1, E02-FU1 (zero further follow-ups), D06, D07, live freelance/ledger.json revenue (€0 stays €0), Fiverr/Freelancer/Hubstaff live actions, zero spend, zero new accounts.

Complete File Manifest & Contents (Part 1 of 4: Core Docs & Foundation Libraries)
FILE: skills/freelance/README.md
code
Markdown
download
content_copy
expand_more
code
Code
download
content_copy
expand_less
### FILE: skills/freelance/RESEARCH.md
```markdown
# Read-Only 13-Repository Reverse-Engineering & Provenance Log

- **Compliance with `plans/SKILLS-LAW.md`:** Zero external code, prompts, or dependencies were downloaded, installed, imported, or copied. All patterns below were studied conceptually and re-implemented originally in zero-dependency Node.js `.mjs` under `skills/freelance/`.
- **Verification Discipline:** Cited file paths reflect inspected public metadata/documentation; unattached internal scripts or unretrieved sub-files are explicitly marked `[VERIFY_IN_CLONE_IF_NEEDED]` and never guessed.

| # | Repository | Verified Paths / Concepts Studied | Patterns Adopted in `skills/freelance/` | Patterns Rejected (Why Inapplicable) |
|---|---|---|---|---|
| 1 | `sickn33/agentic-awesome-skills` | `CATALOG.md`, `AGENTS.md`, `skills/github/SKILL.md`, `tools/scripts/generated_files.js`, `tools/scripts/tests/`, release pinning (`--pin`), `agy-auto` PreToolUse gates | Separated editorial catalog references (`references/*`) from deterministic verification (`scripts/gate.mjs`); explicit security allowlists & pre-action gate hooks. `[VERIFY_IN_CLONE_IF_NEEDED: deeper script bodies]` | Mega-bundle 3,800+ skill auto-installs (context bloat) and live third-party script preview execution. |
| 2 | `VoltAgent/awesome-agent-skills` | `README.md`, `CONTRIBUTING.md` | Clean capability taxonomy mapping discovery -> qualification -> proof -> pricing -> packaging -> compliance -> lifecycle without mixing domains. `[VERIFY_IN_CLONE_IF_NEEDED: category sub-lists]` | Unvalidated awesome-list link directories as execution authority. |
| 3 | `anthropics/skills` | `README.md`, `spec/agent-skills-spec.md`, `skills/template/SKILL.md`, `skills/skill-creator/SKILL.md` | 3-tier Progressive Disclosure (`SKILL.md <300 lines` -> `references/` -> `scripts/gate.mjs`), pushy routing descriptions, offloading deterministic checks from LLM prose to scripts. `[VERIFY_IN_CLONE_IF_NEEDED: docx/pdf scripts]` | Relying on prompt prose alone without executable fail-closed validation. |
| 4 | `obra/superpowers` | `skills/using-superpowers/SKILL.md`, `skills/brainstorming/SKILL.md`, `skills/writing-plans/SKILL.md`, `skills/test-driven-development/SKILL.md`, `skills/systematic-debugging/SKILL.md` | Strict gate sequence before external action, red/green adversarial mutation testing, zero-context-needed specification rigor. `[VERIFY_IN_CLONE_IF_NEEDED: internal skill steps]` | Interactive multi-turn human interrogation loops inside autonomous cron discovery/scoring. |
| 5 | `mattpocock/skills` | `skills/grill-me/SKILL.md`, `retro`, `diagnosing-bugs`, `write-a-skill` | Core `retro` rule: *every repeated failure becomes a deterministic failing check, not another paragraph of prose*—directly driving our `AUDIT.md` -> `audit-regressions.test.mjs` loop. `[VERIFY_IN_CLONE_IF_NEEDED: full 40+ skill bodies]` | Worktree-heavy parallel code-factory orchestration for simple text/JSON policy gates. |
| 6 | `addyosmani/agent-skills` | `docs/getting-started.md`, `skills/planning-and-task-breakdown/SKILL.md`, `skills/security-and-hardening/SKILL.md`, `references/definition-of-done.md` | Epistemic discipline (`source-driven` primary citations, `constraint-driven` deterministic quality bars, `definition-of-done` exit checklists). `[VERIFY_IN_CLONE_IF_NEEDED: exact checklist lines]` | Browser frontend performance/a11y rules irrelevant to B2B freelance rails. |
| 7 | `affaan-m/ECC` | `.agents/skills/context-and-decisions/SKILL.md`, `skills/market-research/SKILL.md`, `skills/verification-loop/SKILL.md`, `skills/continuous-learning-v2/SKILL.md`, AgentShield security scanner | Anti-rationalization blocks in every `SKILL.md`; verifying owner intent vs current code (`context-and-decisions`); verification loop; static security red-flag scanning. `[VERIFY_IN_CLONE_IF_NEEDED: AgentShield rule internals]` | 328-skill / 72-agent harness complexity and commercial GitHub App hooks. |
| 8 | `ComposioHQ/awesome-claude-skills` | `README.md`, `connect-apps-plugin/`, `tailored-resume-generator`, `template-skill` | Paired domain artifact validators (`scripts/gate.mjs`) alongside capability instructions and structured job-to-proof matching. `[VERIFY_IN_CLONE_IF_NEEDED: Python validator scripts]` | Third-party SaaS OAuth brokerage (`connect-apps-plugin`), which violates Codered official-API/zero-middleman safety. |
| 9 | `hesreallyhim/awesome-claude-code` | `README.md`, `README_ALTERNATIVES/*`, `data/`, `resources/`, `scripts/` | Active dead-tool pruning discipline ("broken tools removed" -> our dead cookie/expired attestation fail-closed halts) and structured JSON lookup backing markdown docs. `[VERIFY_IN_CLONE_IF_NEEDED: helper scripts]` | Unvetted third-party repository links without ToS checks. |
| 10 | `coreyhaines31/marketingskills` | `skills/copy-editing/SKILL.md`, `skills/ai-seo/SKILL.md`, `skills/sales-enablement/SKILL.md`, `skills/revops/references/inbound-routing.md`, `skills/cold-email/SKILL.md` | Shared positioning source (`.agents/product-marketing.md` pattern -> canonical `offer-book.json` + `proof-index.json`), concrete AI-tell banlist (*"not X, it's Y"*, triadic lists), separating `ai-seo` vs `schema` vs `audit`. `[VERIFY_IN_CLONE_IF_NEEDED: frameworks.md full copy]` | Unsolicited **cold email** playbooks, paid ads (`ads/`), and SaaS paywall growth hacks (violates Hard Rules #2, #3, #4). |
| 11 | `Nutlope/hallmark` | `skills/hallmark/SKILL.md`, `scripts/sloplint.mjs`, `references/craft.md` | **Floor/Reflex/Finish** tiered gates where Floor failures (*invented metrics, testimonials, case counts*) never ship; contract-retention checks (`--before`/`--kept` inspiration -> mandatory brief anchor & screening-token retention). `[VERIFY_IN_CLONE_IF_NEEDED: all 57 sloplint DOM checks]` | Headless Puppeteer rendering (`--render`), CSS/HTML visual themes, Wikimedia stock imagery (`photos.json`). |
| 12 | `Graphify-Labs/graphify` | `graphify/skill.md`, `SECURITY.md`, `CONTRIBUTING.md`, `tools/skillgen/fragments/` | Mandatory epistemic provenance tags (`EXTRACTED` vs `INFERRED` with confidence); `ruleVersion` schema stamp invalidating stale cached evaluations; deterministic extraction over fuzzy embeddings. `[VERIFY_IN_CLONE_IF_NEEDED: Python graph builders]` | Python `graphifyy` / Tree-sitter / NetworkX clustering stack. |
| 13 | `K-Dense-AI/scientific-agent-skills` | `arXiv:2609.00065`, `skills/citation-management/SKILL.md`, `skills/scientific-critical-thinking/SKILL.md`, `skills/paper-lookup/`, Appendix D 4-entry skill structure | Strict 4-entry directory discipline (`SKILL.md`, `scripts/`, `references/`, `assets/`); canonical identifier provenance & explicit caveats/`Limits` disclosure; `Data` vs `Interpretation` split; injection red-flag scanning. `[VERIFY_IN_CLONE_IF_NEEDED: _common.py internals]` | Python bioinformatics/chemistry SDKs and 177-skill bulk bundles. |
FILE: skills/freelance/AUDIT.md
code
Markdown
download
content_copy
expand_more
FILE: skills/freelance/lib/catalog.mjs
code
JavaScript
download
content_copy
expand_more
FILE: skills/freelance/lib/text.mjs
code
JavaScript
download
content_copy
expand_more
FILE: skills/freelance/lib/compliance.mjs
code
JavaScript
download
content_copy
expand_more
FILE: skills/freelance/lib/gate.mjs
code
JavaScript
download
content_copy
expand_more
Continuation Instruction for PART 2 OF 4

When Buffy / the executor is ready for the next batch of complete copy-paste-ready files, send this exact prompt:

Continue with PART 2 OF 4. Output lib/fixtures.mjs, lib/run-gates.mjs, lib/agent-bridge.mjs, fixtures/golden-pack.json, fixtures/audit-regressions.json, suite evals/*, and Skills 1–4 (tos-safe-job-discovery, lead-qualification-and-fit-scoring, brief-deconstruction-and-pain-mining, verified-proof-matching) with complete SKILL.md, references/*, scripts/gate.mjs, and evals/adversarial.test.mjs, keeping 100% alignment with Part 1.
