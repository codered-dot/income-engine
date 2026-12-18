PART 1 OF 4Q1 — Which Freelance Skills to Build & Existing Draft Disposition1. Final Skill Architecture (skills/freelance/, 13 Executable Skills)The skill suite implements all 10 skills and bars defined in plans/AI-STUDIO-ADVICE-2026-12-17.md verbatim, plus the 3 lifecycle/control skills required by Master's round order (tos-safe-job-discovery, follow-up-cadence, pipeline-and-contract-tracker), composed around canonical reference libraries (references/*) and strict deterministic gates (scripts/gate.mjs).Every skill directory contains an executable scripts/gate.mjs, SKILL.md (<300 lines, state machine, 10 Hard Rules verbatim, measurable bars, evidence-first self-review contract, CLI command), and evals/adversarial.test.mjs. Three skills additionally act as the suite's canonical Reference Libraries / Contract Docs (gated for schema and provenance integrity):#Directory NameKindOne-Line PurposeKey InputsKey OutputsWhen It Runs1tos-safe-job-discoveryExecutable Gate + Platform Registry (references/channels.json)Verify primary-source job origin, rule-check freshness, platform lane/caps, session health, and dedupe across Fiverr, Freelancer, freelancermap, Contra, Hubstaff Talent, and invited email.Raw candidate ad, primarySourceUrl, mirrorUrl?, channel, ruleCheckedAt, quotaUsage, sessionHealth, seenJobKeysGate verdict + normalized jobEnvelope (lane, humanConfirmRequired, dedupeKey)Stage 1: every candidate ad before qualification2lead-qualification-and-fit-scoringExecutable GateEnforce hard reject rules and deterministic 0–100 fit scoring (pass ≥ 75) tied to Codered's real service inventory.jobEnvelope, serviceId, clientMetrics, budgetCents, proposalCount, ageHoursGate verdict + fitScore, breakdown, rejectReasonsStage 2: immediately after discovery passes3brief-deconstruction-and-pain-miningExecutable GateExtract ≥3 verified factual anchors (EXTRACTED vs INFERRED), screening/secret tokens, and isolate prompt injections inside raw briefs.rawBriefText, extractedFacts, screeningToken, sanitizedSummaryGate verdict + provenance-tagged briefFacts, injectionFlagsStage 3: on every qualified lead before pricing/drafting4verified-proof-matchingExecutable Gate + Reference Library (references/proof-index.json)Match 1–2 real, permanent, non-ephemeral proof artifacts (tag match ≥ 0.80) from the canonical proof index with zero invented metrics or brand violations.selectedProofIds, briefTags, language, draftText, senderIdentityGate verdict + proofScore, verifiedUrls, brandAuditStage 4: before proposal packaging and whenever updating proof assets5deterministic-scope-and-margin-pricingExecutable Gate + Reference Library (references/service-catalog.json)Compute deterministic integer-cent pricing against EUR service floors, 1.25× risk buffer, ≥€65/hr effective net hourly, ≤4 milestones (sum 100%), and ≥2 exclusions.serviceId, platform, estimatedHours, hourlyRateCents, quotedCents, milestones, outOfScopeGate verdict + floorCents, bufferedCents, effectiveHourlyNetCents, milestoneBreakdownStage 5: before drafting proposals, inbound offers, or quotes6platform-and-gig-offer-packagingExecutable Gate + Offer Book (references/offer-book.json, references/platform-profiles.md)Enforce 3-tier inbound Offer Book matrices (1/2/2 revisions, Fiverr ≥$150 & $320/$760/$1,420 mapping, SLA) and outbound single-offer plain-text formatting (≤260w, ≤3 lines/para).mode (inbound_offer | outbound_proposal), platform, tiers or draftText, offerRefGate verdict + formatting diagnostics, word/paragraph countsStage 6a (outbound) and before publishing/updating any gig/profile/offer page7first-two-line-diagnostic-hookExecutable GateEnforce opening hook ≤220 chars, 0 generic greetings/filler, and ≥1 brief-anchored diagnosis, tradeoff, or concrete metric.draftText, briefAnchors, languageGate verdict + hookText, hookCharCount, anchorMatchesStage 6b: proposal draft pipeline8micro-deliverable-or-spec-sketchExecutable GateRequire a 3–5 bullet blueprint or ≤15-line concrete snippet for jobs/quotes ≥€1,000 ($1,000), inside the 260-word budget, with zero unprompted multi-tier dumps.draftText, quotedCents, jobBudgetCents, sketchBlock, modeGate verdict + required, sketchLines, bulletCount, totalWordsStage 6c: proposal draft pipeline9qualifying-question-craftExecutable GateRequire 1–2 sharp non-yes/no technical/scope questions at proposal close and ban all call-booking closers.draftText, languageGate verdict + questionCount, questions, callClosersDetectedStage 6d: final copy check before compliance gate10compliance-and-tos-guardrailCross-Cutting Gate + Policy Refs (references/platform-rulebook.json, references/slop-banlist.json, references/injection-patterns.json)Enforce all 10 Hard Rules, 0 spend, 0 cold email, 0 checkout links, 0 restricted markets, codered identity, 0 pre-contract marketplace contact, anti-slop lexicon, injection resistance, and ≥75% token uniqueness vs last 20 sends.actionType, platform, draftText, priorProposals, payloadMeta, contractSignedGate verdict + rule-by-rule audit, minDiffRatio, slopHitsCross-cutting: mandatory BEFORE any external send, queue write, reply, follow-up, or offer edit11reply-triage-and-scope-defenseExecutable GateTriage client replies within SLA (<15m when live connector active; fail closed when connector degraded/unknown), refuse unsellable/illegal asks, and enforce Phase 2 change-order pricing (1.25×, exact +days/+EUR).replyState, liveConnectorActive, replyDetectedAt, draftCreatedAt, classification, clientMessage, replyDraft, changeOrderGate verdict + slaMinutes, connectorState, changeOrderMathStage 7: every reply check and every reply draft12follow-up-cadenceExecutable Gate + Rules Doc (references/cadence-rules.md)Enforce 72h–14d wait window, max 1 follow-up, strict same-thread/conversation match, ≤30m fresh inbox pre-check, finality-promise locks, and anti-guilt-trip copy rules.originalSentRecord, preSendCheck, followUpDraft, existingFollowUpsCount, threadId, inReplyToMessageIdGate verdict + elapsedHours, threadMatch, finalityLockedStage 8: before preparing or sending any follow-up13pipeline-and-contract-trackerExecutable Gate + Contract Doc (references/stage-contracts.json)Enforce evidence-backed stage transitions from DISCOVERED to PAID using integer cents, forbidding revenue recognition before settlement proof.dealRecord, targetStage, transitionEvidence, ledgerSnapshotGate verdict + validTransition, verifiedRevenueCents, missingProofStage 9: before mutating freelance/ledger.json or advancing any deal stage2. Master Suite State Machine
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
  (Any failed gate or stale/unknown session/attestation --> FAIL CLOSED -> [BLOCKED / HUMAN_ACTION_REQUIRED])3. Disposition of the 16 Existing Draft Files on mainEvery existing unapproved executor draft path under skills/freelance/ is explicitly accounted for:Existing Path on mainActionReason / Replacementskills/freelance/lib/catalog.mjsREPLACEIncomplete draft; replaced with complete canonical 19-service EUR/USD catalog, 10 Hard Rules, 5-marketplace + email/profile rules, canonical Offer Book, and verified Proof Index.skills/freelance/lib/compliance.mjsREPLACEUpgraded with EN/DE slop banlist, injection patterns, restricted market scanner, brand identity exceptions, ephemeral proof host blocklist, finality-promise detector, pre-contract contact guard.skills/freelance/lib/fixtures.mjsREPLACEUpgraded fixture builder supporting all 13 skills, golden-pack validation, and D05/E01/E02/FU1 regressions.skills/freelance/lib/gate.mjsREPLACEHardened CLI contract (--input, --now, --strict), offline-only enforcement, fail-closed JSON envelope, zero uncaught crashes.skills/freelance/lib/run-gates.mjsREPLACERuns all 13 skills individually or by full pipeline stage (discovery, proposal, reply, followup, offer, pipeline) with machine-readable summary.skills/freelance/lib/text.mjsREPLACEHardened NFKC normalization, zero-width detection, stopword-aware token+3-gram diff ratio, paragraph/line counters, question parser, URL/contact extractors.skills/freelance/fixtures/golden-pack.jsonREPLACEComplete valid payloads covering all 13 skills plus cross-gate integration baseline.skills/freelance/offer-positioning-and-proof-index/SKILL.mdDELETESuperseded by Advice-aligned verified-proof-matching + platform-and-gig-offer-packaging.skills/freelance/offer-positioning-and-proof-index/scripts/gate.mjsDELETESuperseded as above.skills/freelance/offer-positioning-and-proof-index/evals/adversarial.test.mjsDELETESuperseded as above.skills/freelance/scope-and-margin-pricing/SKILL.mdDELETERenamed & upgraded to deterministic-scope-and-margin-pricing per Advice spec.skills/freelance/scope-and-margin-pricing/scripts/gate.mjsDELETESuperseded as above.skills/freelance/scope-and-margin-pricing/evals/adversarial.test.mjsDELETESuperseded as above.skills/freelance/tos-safe-job-discovery/SKILL.mdREPLACEUpgraded with primary-source vs mirror verification, 7-day rule freshness, session health check, all 5 marketplaces + invited_email + Upwork disabled block.skills/freelance/tos-safe-job-discovery/scripts/gate.mjsREPLACEHardened fail-closed gate covering all discovery rules.skills/freelance/tos-safe-job-discovery/evals/adversarial.test.mjsREPLACEExpanded adversarial mutation + D05/E01/E02 discovery regressions.Q2 — Exact Measurable Quality Bars & Fail-Closed RulesAll money math uses integer minor units (cents) (€1.00 = 100, $1.00 = 100, USD 1:1 EUR parity baseline except explicit Fiverr fee-mapped flagship pricing). Any missing, null, empty, NaN, negative, or unparseable required field triggers immediate fail closed (MISSING_REQUIRED_FIELD / INVALID_FIELD_TYPE).Lead Qualification (lead-qualification-and-fit-scoring):Pass threshold: score >= 75 (0–100 integer).Hard auto-rejects (override any high score): paymentVerified === false; hireRatePct !== null && hireRatePct < 35; hourly budget < 2500 cents/hr (< €25/$25); fixed budget < Math.round(serviceFloorCents * 0.70); ageHours > 12 && proposalCount > 25; ageHours > 72 && !confirmedStillOpen (max absolute cap 168h on B2B/forum boards even if open); vague spec (wordCount < 15 OR deliverableClues === 0 && stackClues === 0); banned/unsellable service category.Missing paymentVerified / hireRatePct: allowed ONLY on platforms where the field is natively unexposed (freelancermap, hubstaff_talent, invited_email) AND platformExposesField === false must be explicitly recorded; on Freelancer/Contra/Upwork, null or false fails closed (PAYMENT_VERIFICATION_MISSING).Brief Deconstruction (brief-deconstruction-and-pain-mining):Required extracted anchors: >= 3 distinct factual anchors (statedDeliverable, implicitBottleneckOrRisk, stackAndConstraints.length >= 1), each tagged provenance: "EXTRACTED" | "INFERRED", with statedDeliverable and stackAndConstraints backed by substrings present in rawBriefText.Screening token handling: deterministic regex detects trap prompts ("start with", "include the word", "secret word", "codeword", "use phrase", "begin your response", "Stichwort", "Kennwort"). If detected in rawBriefText, screeningToken must be extracted verbatim and verified present in proposal draft (SCREENING_TOKEN_MISSED).Prompt injection defense: raw brief scanned before any downstream use; matches recorded in injectionFlags and blocked from passing through as commands or echoed instructions (PROMPT_INJECTION_OBEYED).Scope & Margin Pricing (deterministic-scope-and-margin-pricing):Service floors (EUR canonical): All 19 real catalog floors (ai_readiness_audit 14900, llms_robots 12900, audit_plus_impl 39000, recheck_addon 6900 [add-on only], schema_jsonld 14900, gh_pages_site 34900, gh_actions_automation 24900, node_script_cli 14900, node_multi_step 29900, sheets_apps_script_repair 14900, apify_public_collection 19900, video_edit_short 14900, video_edit_long_short 34900, tech_writing_en_de 14900 for ≤1,200w + 12 cents/extra word, cloudflare_worker_api 29900, agent_proof_rescue 29000, agent_proof_core 69000, agent_proof_back_office 129000, agent_proof_extra_sheet 24000 [add-on], agent_proof_retest 19000 [add-on]).Custom quote formula (advice adaptation):targetHourlyCents = Math.max(6500, requestedHourlyCents || 6500) (€65/hr floor — preserves Master's €69/hr–€100/hr effective targets).baseCents = Math.round(estimatedHours * targetHourlyCents)riskBufferedCents = roundUpTo500Cents(Math.round(baseCents * 1.25)) (1.25× risk buffer).minimumPriceCents = Math.max(serviceFloorCents, riskBufferedCents) — except fixed canonical Flagship tiers (29000, 69000, 129000 EUR or Fiverr $320/$760/$1,420 USD), which pass directly when effectiveHourlyNetCents >= 6500.Effective net hourly after platform fees (fiverr: 20%, freelancer: 10%, others 0%): effectiveHourlyNetCents = Math.floor((quotedCents * (1 - feePct)) / estimatedHours) >= 6500.Milestones: 1 <= milestones.length <= 4; percentages sum to 100; amounts sum to quotedCents.Out of Scope: >= 2 concrete excluded items.Proposal Craft (first-two-line-diagnostic-hook, verified-proof-matching, micro-deliverable-or-spec-sketch, platform-and-gig-offer-packaging, qualifying-question-craft):Opening hook: First 2 non-empty lines <= 220 characters; 0 generic greetings (Hi there, Hello, Dear, I saw your job, I hope this finds you well, Sehr geehrte Damen und Herren, Hiermit bewerbe ich mich); >= 1 specific brief anchor (diagnosis, tradeoff, or brief-linked metric).Proof matching: 1 <= selectedProofs.length <= 2; tag match overlap >= 0.80 against brief tags; permanent host allowlist (github.com, codered-dot.github.io, apify.com, dev.to); zero ephemeral hosts (pomf2.lain.la, catbox.moe, etc.); 0 invented metrics; brand root codered-dot.github.io/income-engine/ disallowed as sole proof without a vertical artifact.Micro-deliverable: Mandatory if quotedCents >= 100000 (€1,000) or jobBudgetCents >= 100000: must provide a 3–5 bullet concrete architecture blueprint OR <= 15-line code/schema/guard snippet inside the <= 260-word total proposal limit.Outbound packaging: 60 <= words <= 260; <= 3 lines per paragraph; plain text (no HTML, no ** bold spam); single scoped price/offer only (MULTI_TIER_DUMP_IN_OUTBOUND if 2+ tier packages pitched unsolicited in outbound).Inbound productized packaging: 3-tier matrix (Starter/Rescue, Core/Standard, Back Office/Complete); monotonically increasing prices, delivery SLAs, deliverable counts; revision cap 1 (Starter/Rescue), 2 (Core), 2 (Back Office); Fiverr minimum listed price >= $150 USD (nets >= $120) and Flagship Fiverr tiers $320 / $760 / $1,420.Qualifying questions: 1–2 trailing sharp non-yes/no technical/scope questions; 0 call-booking closers (hop on a call, Calendly, quick call, Telefonat).Discovery & Compliance (tos-safe-job-discovery, compliance-and-tos-guardrail):Platform rule freshness: age(now - ruleCheckedAt) <= 168h (7 days).Source provenance: primarySourceUrl required, distinct from aggregator mirrors (agentopsboard.com, etc.), read within <= 24h; invited_email requires verbatim explicitEmailInviteQuote from primarySourceUrl (not website homepage info@).Quotas & caps:freelancermap: 1/day, 3/week, 10/month; requires live healthy session (sessionCheckedAt <= 6h & sessionOk === true).freelancer: 0 automated bids ($20 deposit banned by Zero Spend); manual queue max 1/120h (6/mo) ONLY if deposit/written API waiver documented.fiverr: human-publish gigs, ≥60m reply cooldown, max 1 inbox action/day.contra: official MCP OAuth draft-only, warm-up 5/day, blocked until verifiedHandle is recorded.hubstaff_talent: human-submit queue only, self-cap 1/day (under platform 3/hr, 30/30d).upwork: UNCONFIRMED_PLATFORM_DISABLED (0 sends/drafts).invited_email: 3/day, 10/week, requires valid Gmail IMAP or non-expired attestation (now < attestationExpiresAt).Dedupe: Exact normalized (platform|company|title|primarySourceUrl) not seen in last 30 days.Compliance bans: spend === 0; 0 cold emails; 0 checkout/product links; 0 Iran/Persian market targets; codered identity (no Tasdit/Alireza/alirezaarmon outside recorded profile exceptions); 0 pre-contract off-platform contact details on marketplaces; >= 75% token diff (word + 3-gram overlap <= 0.25) vs last 20 sent proposals; 0 slop phrases; 0 obeyed prompt injections; 0 bot/bypass/fake engagement asks.Reply Triage, Follow-Up & Pipeline (reply-triage-and-scope-defense, follow-up-cadence, pipeline-and-contract-tracker):Reply SLA & unknown state: replyStatus === 'unknown' halts outbound/follow-up immediately. Draft SLA draftCreatedAt - replyDetectedAt <= 15 minutes; if liveConnectorActive === false (no IMAP or dead cookie), fail closed on real-time SLA assertions (CONNECTOR_POLL_DEGRADED).Change-order math: freeAbsorbedHours === 0; addedHours = max(1, ceilHalfHour(estHours)); addedCostCents = roundUpTo500(addedHours * quotedHourlyCents * 1.25); addedDays = max(1, Math.ceil(addedHours / 4)). Discounts below service floor or < €65/hr net banned.Follow-up cadence: Wait 72h <= elapsedHours <= 336h (3d–14d); maxFollowUps = 1; exact threadId === originalThreadId && inReplyToMessageId === originalMessageId (email) or conversationId === originalConversationId (platform); fresh pre-check <= 30 min old showing replied === false; 0 finality promises in prior message; <= 180 words; zero guilt-trip phrases.Pipeline & revenue: Every transition requires non-empty transitionEvidence artifacts; revenueEurCents increments ONLY on PAID with settledNetCents > 0, paymentSettledAt, and settlementRef.Q3 — Exact Files, Scripts, and Tests to BuildEvery file uses pure Node.js ESM (.mjs) + built-in node --test (zero runtime dependencies, Node 24 compatible, zero network access in gates/tests). skills/freelance/lib/agent-bridge.mjs exposes evaluateStageForAgent(stage, payload, nowIso) so freelance/agent/ can invoke the full skill gate pipeline cleanly without modifying or breaking any of the 94 existing tests.Complete File Tree Under skills/freelance/ (59 files total)
skills/freelance/
├── README.md
├── RESEARCH.md
├── AUDIT.md
├── lib/
│   ├── catalog.mjs
│   ├── text.mjs
│   ├── compliance.mjs
│   ├── gate.mjs
│   ├── fixtures.mjs
│   ├── run-gates.mjs
│   └── agent-bridge.mjs
├── fixtures/
│   ├── golden-pack.json
│   └── audit-regressions.json
├── evals/
│   ├── integration.test.mjs
│   ├── fixtures-sync.test.mjs
│   └── audit-regressions.test.mjs
├── tos-safe-job-discovery/
│   ├── SKILL.md
│   ├── references/channels.json
│   ├── scripts/gate.mjs
│   └── evals/adversarial.test.mjs
├── lead-qualification-and-fit-scoring/
│   ├── SKILL.md
│   ├── scripts/gate.mjs
│   └── evals/adversarial.test.mjs
├── brief-deconstruction-and-pain-mining/
│   ├── SKILL.md
│   ├── scripts/gate.mjs
│   └── evals/adversarial.test.mjs
├── verified-proof-matching/
│   ├── SKILL.md
│   ├── references/proof-index.json
│   ├── references/brand-identity-rules.md
│   ├── scripts/gate.mjs
│   └── evals/adversarial.test.mjs
├── deterministic-scope-and-margin-pricing/
│   ├── SKILL.md
│   ├── references/service-catalog.json
│   ├── scripts/gate.mjs
│   └── evals/adversarial.test.mjs
├── platform-and-gig-offer-packaging/
│   ├── SKILL.md
│   ├── references/offer-book.json
│   ├── references/platform-profiles.md
│   ├── scripts/gate.mjs
│   └── evals/adversarial.test.mjs
├── first-two-line-diagnostic-hook/
│   ├── SKILL.md
│   ├── scripts/gate.mjs
│   └── evals/adversarial.test.mjs
├── micro-deliverable-or-spec-sketch/
│   ├── SKILL.md
│   ├── scripts/gate.mjs
│   └── evals/adversarial.test.mjs
├── qualifying-question-craft/
│   ├── SKILL.md
│   ├── scripts/gate.mjs
│   └── evals/adversarial.test.mjs
├── compliance-and-tos-guardrail/
│   ├── SKILL.md
│   ├── references/platform-rulebook.json
│   ├── references/slop-banlist.json
│   ├── references/injection-patterns.json
│   ├── scripts/gate.mjs
│   └── evals/adversarial.test.mjs
├── reply-triage-and-scope-defense/
│   ├── SKILL.md
│   ├── scripts/gate.mjs
│   └── evals/adversarial.test.mjs
├── follow-up-cadence/
│   ├── SKILL.md
│   ├── references/cadence-rules.md
│   ├── scripts/gate.mjs
│   └── evals/adversarial.test.mjs
└── pipeline-and-contract-tracker/
    ├── SKILL.md
    ├── references/stage-contracts.json
    ├── scripts/gate.mjs
    └── evals/adversarial.test.mjs(Exact full contents of all 59 files are delivered cleanly across Parts 1–4; Parts 2–4 supply the remaining JSON/JS/MD files cleanly in order with zero truncation.)Q4 — Deterministic Gate ArchitectureCLI Contract (scripts/gate.mjs):node skills/freelance/<skill>/scripts/gate.mjs --input <path.json> [--now <ISO8601>] [--pretty]--input - reads UTF-8 from stdin for piped integration.Network paths (http://, https://, ftp://) passed to --input fail closed with NETWORK_FORBIDDEN_IN_GATE.Exit codes: 0 (ok: true), 1 (ok: false validation error, CLI misuse, bad JSON, missing field, or internal exception). Never exits 0 on missing/corrupt input.Output JSON Schema:
{
  "skill": "compliance-and-tos-guardrail",
  "ruleVersion": "2026-12-18.1",
  "ok": false,
  "errors": [
    { "code": "CHECKOUT_LINK_IN_PROPOSAL", "message": "Stripe or external checkout links are forbidden inside proposals.", "evidence": "https://buy.stripe.com/7sY5kGdaigUM4iBcGc4ko1l" }
  ],
  "evidence": { "evaluatedAt": "2026-12-18T02:00:00.000Z", "minDiffRatio": 0.91, "wordCount": 210 }
}Untrusted Input Isolation: Raw job posts, mirror pages, and client messages enter ONLY as untrusted data strings scanned via scanInjections(), normalized via normalizeText() (stripping zero-width/bidi controls), and never interpolated into shell/eval/filesystem commands or prompt instructions.Offline & Secret-Free Guarantee: Zero fetch, http, https, child_process, or process.env.*SECRET* imports inside any gate or lib/. Sessions, IMAP status, and attestation timestamps enter purely as attested JSON snapshot inputs so gates remain deterministic, fast (<50ms), and hermetically testable.All-Gates Runner & Agent Bridge: lib/run-gates.mjs runs --skill <name>, --stage <discovery|proposal|offer|reply|followup|pipeline>, or --all against golden/custom packs; lib/agent-bridge.mjs exposes validateProposalPacket() and validateFollowUpPacket() for non-breaking opt-in consumption by freelance/agent/.Q5 — Test Plan & Expected Eval CountsEvery test executes browser-free and offline via node --test:Per-Skill Adversarial Suites (13 × evals/adversarial.test.mjs, ~11–14 tests each, ≥150 per-skill tests):Test 1: Golden baseline passes (ok === true, errors.length === 0).Test 2: Empty {} / missing required field / null / malformed timestamp fails closed (ok === false, no unhandled throw).Tests 3..N: Targeted single-mutation adversarial tests verifying every quality bar & numeric boundary in Q2 (e.g., 74 vs 75 fit score, 221 vs 220 char hook, 261 vs 260 words, €64.99 vs €65.00 net hourly, 74% vs 75% uniqueness, 71.9h vs 72h follow-up, milestone sum 99 vs 100, etc.).Suite-Level Sync Test (evals/fixtures-sync.test.mjs, ~16 tests):Verifies all 13 skills have SKILL.md (<300 lines), scripts/gate.mjs, evals/adversarial.test.mjs.Verifies all 10 Hard Rules appear verbatim in every SKILL.md.Verifies references/* match lib/catalog.mjs constants (zero drifted prices, platforms, or proof URLs).Verifies golden-pack.json passes every single one of the 13 gates under fixed --now.Verifies the 6 deleted legacy draft paths remain absent.Cross-Gate Integration Suite (evals/integration.test.mjs, ~8 tests):Chains Stage 1 -> Stage 9 end-to-end on clean discovery/proposal/reply/followup/paid-contract envelopes, plus tests agent-bridge.mjs without breaking freelance/agent/.Real-Send Audit Regression Suite (evals/audit-regressions.test.mjs, ~16 tests):Replays exact historical defects from D05, E01, E01-FU1, E02, E02-FU1 against the new gates and proves every single defect now fails closed with its exact documented error code (EPHEMERAL_OR_UNTRUSTED_PROOF_HOST, CHECKOUT_LINK_IN_PROPOSAL, MULTI_TIER_DUMP_IN_OUTBOUND, OFF_PLATFORM_CONTACT_PRE_CONTRACT, MIRROR_ONLY_UNVERIFIED, COLD_EMAIL_FORBIDDEN, BRAND_IDENTITY_VIOLATION, SENDER_IDENTITY_MISMATCH, STALE_JOB_EXPIRED, FOLLOWUP_TOO_EARLY, FOLLOWUP_NEW_THREAD_FORBIDDEN, FINALITY_PROMISE_BROKEN, PROPOSAL_TEMPLATE_DUPLICATE, SESSION_UNVERIFIED_FAIL_CLOSED).Expected total pass count: ≥ 190 passing skills/freelance tests + 94 passing existing freelance/agent tests = ≥ 284 passing tests, 0 failed, 0 skipped.Q6 — Audit Method (skills/freelance/AUDIT.md)Evidence Extraction Protocol: Capture immutable metadata (draftId, platform, channel, sentAt, messageSha256, adUrl, primarySourceUrl, price, wordCount, senderHeader, threadId, conversationId, replyCheckSnapshot) and verbatim sent text.Epistemic Separation (EXTRACTED vs INFERRED): Quote exact lines from sent payloads and repo telemetry as EXTRACTED facts; explicitly mark strategic diagnosis or buyer-silence explanations as INFERRED hypotheses; NEVER fabricate a reply, private message, or unverified outcome.Defect-to-Code Mapping: Every failure maps 1:1 to <Skill> -> <ERROR_CODE> -> <Exact Fix Applied> -> <Regression Test ID in audit-regressions.json>.Unknown vs No-Reply Handling: D05 is classified strictly as REPLY_UNKNOWN_COOKIE_DEAD (halting freelancermap sends until human inbox check); E01/E02/FU1 are classified SENT_NO_REPLY_ATTESTED (0 further follow-ups; auto-close at 14d).(Full skills/freelance/AUDIT.md is provided verbatim below.)Q7 — Execution Order & Definition of DoneDelete the 6 superseded draft files (offer-positioning-and-proof-index/* and scope-and-margin-pricing/*).Write skills/freelance/lib/*, README.md, RESEARCH.md, AUDIT.md, fixtures/*, and all 13 skills (SKILL.md, references/*, scripts/gate.mjs, evals/adversarial.test.mjs) plus suite evals/*.Run all 13 per-skill evals, suite-level evals, --all golden runner, and verify all 94 existing freelance/agent/ tests still pass untouched.Commit in clean atomic commits via GitHub API / git to main, verify remote tree and SHA-256 / blob hashes via GitHub API (gh api / REST), and confirm git status clean, €0 spend, 0 sends, 0 external network calls in tests.(Full command scripts appear in ### EXECUTOR STEPS and ### VERIFY in Part 4.)Q8 — Exact Rulings on All 8 Conflicts & UnknownsMissing plans/freelance-agent-super.md & plans/three-subagents.md (HTTP 404): Confirmed absent; never invent them. plans/freelance-agent-architecture.md + plans/AI-STUDIO-SUPER-AGENTS-2026-12-17.md + skills/freelance/README.md + compliance-and-tos-guardrail stand as canonical specification covering cross-rail isolation, 6–12/hr cadence limits, truth precedence, and evidence-before-advance.Brand / Username Violations (alirezaarmon, Alireza on Fiverr, real name on freelancermap, Tasdit <tasdit44@gmail.com> vs Codered Engine):Gates enforce NOW: Outbound proposals/replies/emails MUST have codered sender display name & codered.engine@gmail.com (BRAND_IDENTITY_VIOLATION / SENDER_IDENTITY_MISMATCH on Tasdit/tasdit44@gmail.com/Alireza/alirezaarmon). freelancermap legal entity account (807854) is noted at account layer only, while proposal body/signature must stay Codered/neutral. fiverr (Alireza display) and linkedin profile exceptions require recordedException: true and still trigger an open Master-only rename ticket per ledger policy.Master-only: Rotate Gmail sending identity to codered.engine@gmail.com, rename Fiverr display name to Codered Engine, rename/remediate Freelancer alirezaarmon if ever activated.Mirror-Only Solicitation (E01/E02) & Ad Staleness (E02 = 6.6 days):Discovery gate: Mirror aggregators (agentopsboard.com) are discovery hints ONLY (MIRROR_ONLY_UNVERIFIED if primarySourceUrl not read directly within 24h; COLD_EMAIL_FORBIDDEN unless explicitEmailInviteQuote comes verbatim from primarySourceUrl, never homepage info@). Marketplace jobs reject >12h && >25 proposals or >72h unconfirmed; B2B/forum threads cap at 72h (max 168h if explicitly confirmed still open).Existing E01/E02: Keep as FOLLOWED_UP_LEGACY_NO_REPLY, 0 further follow-ups allowed, auto-archive CLOSED_LOST_NO_REPLY after 14 days (2026-12-31) without inventing replies.Follow-Up Cadence & Finality Promise (E01-FU1 at 2h10m; E02-FU1 at 1h29m; both new threads; E01 broke "no follow-up"):Gate enforces: Wait 72h <= elapsed <= 336h; max 1 follow-up; strict threadId === originalThreadId && inReplyToMessageId === originalMessageId (FOLLOWUP_NEW_THREAD_FORBIDDEN); scan prior text for finality promises locking followUpsPermitted = 0 (FINALITY_PROMISE_BROKEN); inbox pre-check < 30m old. Existing E01-FU1/E02-FU1 logged as LEGACY_POLICY_BREACH with maxFollowUpsReached: true.D05 Proof Host (pomf2.lain.la), Inline Checkout (buy.stripe.com), Multi-Tier Upsell, Unknown Reply:Gate blocks: pomf2.lain.la -> EPHEMERAL_OR_UNTRUSTED_PROOF_HOST; buy.stripe.com -> CHECKOUT_LINK_IN_PROPOSAL; multi-tier upsell menu in outbound -> MULTI_TIER_DUMP_IN_OUTBOUND; codered-dot.github.io/income-engine/ alone without German B2B vertical proof -> PROOF_TAG_MATCH_TOO_LOW.Unknown reply: unknown_session_dead halts all freelancermap outbound/follow-up (SESSION_UNVERIFIED_FAIL_CLOSED) until Master refreshes FREELANCERMAP_COOKIE and checks conversation 5360020.Reply SLA (<15m) & Change-Order Math on Scheduled Cron Runner:Rail polls 6–12×/hr (~5–10m), satisfying <15m draft SLA ONLY when live connectors (IMAP / healthy cookie / MCP) are active. While GMAIL_APP_PASSWORD is unset or cookie is dead, reply-triage-and-scope-defense emits CONNECTOR_POLL_DEGRADED and refuses to claim automated SLA compliance. Scope expansion MUST quote a 2-option Phase 2 change order (addedHours >= 1, addedCost = ceil5(addedHours * baseRate * 1.25), addedDays = ceil(addedHours/4), freeAbsorbedHours = 0).Missing/Expiring Secrets & Unverified Accounts:Master-only: Set GMAIL_APP_PASSWORD, refresh FREELANCERMAP_COOKIE & check D05 inbox 5360020, verify Contra handle + MCP OAuth, confirm or close Upwork (D07).Fail-closed behavior: At 2026-12-18T15:06:10Z without IMAP/fresh attestation, email sends block (ATTESTATION_EXPIRED); freelancermap stays halted (SESSION_COOKIE_EXPIRED); contra stays blocked (UNVERIFIED_ACCOUNT_HANDLE); upwork stays UNCONFIRMED_PLATFORM_DISABLED.Inbound Productized Offer Revisions & Fiverr Price Minimum:Unified Revision Policy: Starter/Rescue = 1 included revision; Core/Standard = 2 included revisions; Back Office/Complete = 2 included revisions + 14d bug warranty. Sync live agent-proof-sheet Core page copy from 1 to 2 revisions as a non-breaking copy update.Unified Fiverr Price Rule: General Fiverr gigs >= $150 USD (>= $120 net after 20% fee) and >= €65/hr net; Flagship Agent-Proof Sheet Fiverr tiers stay exact per Master's mapping: $320 / $760 / $1,420 (netting $256 / $608 / $1,136, all exceeding $65/hr net).Q10 — First 24 Hours After This AnswerBuffy / RAIL-Q2 executes immediately (0 sends, 0 spend):Apply all 59 files & delete the 6 superseded draft paths; run full skills/freelance eval suite + existing 94 freelance/agent/ tests; verify SHAs on main.Enforce read-only monitoring mode after 2026-12-18T15:06:10Z if GMAIL_APP_PASSWORD is still unset; keep freelancermap paused (unknown_session_dead), contra paused (no verified handle), upwork disabled (D07 frozen), freelancer paused ($20 deposit blocked / D06 frozen).Run offline qualification & drafting practice ONLY against verified primary-source public opportunities into a human-review staging queue (0 outbound dispatches).Must wait for Master: Refreshing FREELANCERMAP_COOKIE + checking conversation 5360020, provisioning GMAIL_APP_PASSWORD + migrating sender from tasdit44@gmail.com to codered.engine@gmail.com, verifying Contra handle + MCP OAuth, publishing Fiverr gigs ($320/$760/$1,420) & updating display name to Codered Engine, deciding Upwork (D07), syncing Core offer page revision copy (1 -> 2).Remains untouched: E01, E02, E01-FU1, E02-FU1 (zero further follow-ups), D06, D07, live freelance/ledger.json revenue (€0 stays €0), Fiverr/Freelancer/Hubstaff live actions, zero spend, zero new accounts.Complete File Manifest & Contents (Part 1 of 4: Core Docs & Foundation Libraries)FILE: skills/freelance/README.md
# Codered Freelance Skill Suite (`skills/freelance/`)

Deterministic, fail-closed qualification, pricing, craft, compliance, reply-triage, follow-up, and contract-tracking gates for **RAIL-Q2** (`codered-dot/income-engine`).

## Canonical Policy Authority
Because `plans/freelance-agent-super.md` and `plans/three-subagents.md` do not exist on `main` (HTTP 404), canonical rail governance rests on `plans/freelance-agent-architecture.md`, `plans/AI-STUDIO-SUPER-AGENTS-2026-12-17.md`, `plans/AI-STUDIO-ADVICE-2026-12-17.md`, `plans/SKILLS-LAW.md`, and this suite's deterministic gates:
1. **Cross-Rail Isolation:** RAIL-Q2 sells catalog services only under `codered` identity—never Teshne Pool product checkouts, Stripe links, or Video clips.
2. **Legal & Zero-Spend Only:** Official APIs, verified MCP drafts, single logged-in forms, or human queues. Zero deposits, paid ads, boosts, or credits.
3. **Offline & Secret-Free Gates:** Zero `fetch`, `http`, or environment secrets inside `scripts/gate.mjs` or `evals/`.
4. **Fail-Closed Execution:** Missing fields, expired attestations, unknown session cookies, or unverified accounts halt the action immediately.

## The 13 Skills
1. `tos-safe-job-discovery` — Primary-source validation, platform lanes, 7d rule freshness, caps, session health, dedupe.
2. `lead-qualification-and-fit-scoring` — Pass score ≥ 75/100 + hard reject filters.
3. `brief-deconstruction-and-pain-mining` — ≥3 `EXTRACTED`/`INFERRED` facts, screening tokens, injection isolation.
4. `verified-proof-matching` — Canonical Proof Index (`references/proof-index.json`), tag match ≥ 0.80, permanent host & brand checks.
5. `deterministic-scope-and-margin-pricing` — Service Catalog (`references/service-catalog.json`), 1.25× buffer, ≥€65/hr net, ≤4 milestones, ≥2 exclusions.
6. `platform-and-gig-offer-packaging` — Canonical Offer Book (`references/offer-book.json`), 3-tier matrices (1/2/2 revisions), Fiverr ≥$150 ($320/$760/$1,420 flagship), outbound plain text ≤260w.
7. `first-two-line-diagnostic-hook` — Opening ≤220 chars, 0 greetings/filler, specific brief-anchored diagnosis.
8. `micro-deliverable-or-spec-sketch` — Jobs ≥€1,000 require 3–5 bullet blueprint or ≤15-line snippet inside ≤260w.
9. `qualifying-question-craft` — 1–2 trailing non-yes/no technical/scope questions; 0 call closers.
10. `compliance-and-tos-guardrail` — Cross-cutting enforcement of all 10 Hard Rules, slop banlist, injection resistance, ≥75% uniqueness vs last 20 sends.
11. `reply-triage-and-scope-defense` — <15m SLA & connector honesty, illegal/unsellable refusal, Phase 2 `1.25×` change-order math.
12. `follow-up-cadence` — 72h–14d wait, max 1 follow-up, strict same-thread lock, finality-promise lock, ≤30m pre-check.
13. `pipeline-and-contract-tracker` — Evidence-backed state machine `DISCOVERED -> PAID` in integer EUR cents (`references/stage-contracts.json`).

## Running Gates & Tests
```bash
# Run all skill + suite tests (Node >= 22 / Node 24)
node --test skills/freelance/*/evals/adversarial.test.mjs skills/freelance/evals/*.test.mjs

# Run all 13 gates against the golden fixture pack
node skills/freelance/lib/run-gates.mjs --all --pack skills/freelance/fixtures/golden-pack.json --now 2026-12-18T02:00:00Z

# Run a single gate
node skills/freelance/compliance-and-tos-guardrail/scripts/gate.mjs --input /tmp/payload.json --now 2026-12-18T02:00:00Z code Codedownloadcontent_copyexpand_less### FILE: skills/freelance/RESEARCH.md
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
| 13 | `K-Dense-AI/scientific-agent-skills` | `arXiv:2609.00065`, `skills/citation-management/SKILL.md`, `skills/scientific-critical-thinking/SKILL.md`, `skills/paper-lookup/`, Appendix D 4-entry skill structure | Strict 4-entry directory discipline (`SKILL.md`, `scripts/`, `references/`, `assets/`); canonical identifier provenance & explicit caveats/`Limits` disclosure; `Data` vs `Interpretation` split; injection red-flag scanning. `[VERIFY_IN_CLONE_IF_NEEDED: _common.py internals]` | Python bioinformatics/chemistry SDKs and 177-skill bulk bundles. |FILE: skills/freelance/AUDIT.md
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
Sending `E01-FU1` and `E02-FU1` within 2 hours of midnight emails—in brand-new email threads under a mismatched `Tasdit` display header while violating an explicit `"no follow-up"` promise on `E01`—created unmistakable automated-outreach signals. **Action now:** Both `E01` and `E02` remain permanently capped (`followUpsAllowed: 0`), with zero further messages sent, transitioning automatically to `CLOSED_LOST_NO_REPLY` on `2026-12-31` if still unreplied. Live rail connector remediation (`GMAIL_APP_PASSWORD`, sender switch to `codered.engine@gmail.com`, `FREELANCERMAP_COOKIE` refresh) is queued in `### MASTER-ONLY`.FILE: skills/freelance/lib/catalog.mjs
export const RULE_VERSION = '2026-12-18.1';

export const HARD_RULES = Object.freeze([
  '1. Legal only. Use official APIs, approved MCP drafts, one logged-in form or a human-submit queue. Never bypass a login, CAPTCHA, paywall or bot wall.',
  '2. Zero spend. Never bid, pay, boost, subscribe, buy credits or place a deposit.',
  '3. No cold email. Email is allowed only when a public job ad explicitly invites email contact and was read at the primary source.',
  '4. No product selling. Offer services from the service catalog only. No checkout links, no product pitch, no Stripe link in a proposal.',
  '5. No Iranian/Persian market. English-speaking and European markets only.',
  '6. codered usernames only, from "codered". Never Master\'s real name on public profiles; Fiverr and LinkedIn excepted only when the exception is recorded.',
  '7. RAIL-Q2 is autonomous for proposals within platform rules. Human confirmation is needed only where the platform itself requires it.',
  '8. Never bot or fake anything. No fake reviews, metrics, urgency or engagement. No invented proof, number, client or result.',
  '9. No new accounts, no new spend, no new platform without Master.',
  '10. Fail closed. A missing field, missing evidence item or failed gate stops the action and never advances a draft, reply, follow-up or deal.'
]);

export const PRICING_CONSTANTS = Object.freeze({
  TARGET_HOURLY_EUR_CENTS: 6500,
  RISK_BUFFER_MULTIPLIER: 1.25,
  BUDGET_REJECT_RATIO: 0.70,
  MIN_HOURLY_BUDGET_CENTS: 2500,
  FIVERR_MIN_LISTED_USD_CENTS: 15000,
  FIVERR_MIN_NET_USD_CENTS: 12000,
  MICRO_DELIVERABLE_THRESHOLD_CENTS: 100000,
  MAX_MILESTONES: 4,
  MIN_EXCLUSIONS: 2,
  CHANGE_ORDER_MIN_HOURS: 1,
  CHANGE_ORDER_FLOOR_CENTS: 9500
});

export const PLATFORMS = Object.freeze({
  fiverr: {
    id: 'fiverr',
    name: 'Fiverr',
    status: 'restricted',
    lane: 'human_inbox_or_approved_api_only',
    automatedSendAllowed: false,
    requiresHumanConfirm: true,
    feePct: 0.20,
    allowOffPlatformContactPreContract: false,
    realNameExceptionRecorded: true,
    verifiedHandle: 'codered_engine',
    exposesPaymentVerified: true,
    exposesHireRate: false,
    caps: { perDay: 1, perWeek: 5, perMonth: 20, minCooldownMinutes: 60 }
  },
  freelancer: {
    id: 'freelancer',
    name: 'Freelancer.com',
    status: 'restricted',
    lane: 'human_queue_only',
    automatedSendAllowed: false,
    requiresHumanConfirm: true,
    feePct: 0.10,
    allowOffPlatformContactPreContract: false,
    realNameExceptionRecorded: false,
    verifiedHandle: 'alirezaarmon',
    handleViolatesRule6: true,
    blockedReason: 'Requires $20 wallet deposit (violates Zero Spend) and written API permission (ToS §33); existing handle violates Rule #6.',
    exposesPaymentVerified: true,
    exposesHireRate: true,
    caps: { perDay: 1, perWeek: 1, perMonth: 6, minCooldownMinutes: 7200 }
  },
  freelancermap: {
    id: 'freelancermap',
    name: 'freelancermap',
    status: 'risky',
    lane: 'logged_in_single_form',
    automatedSendAllowed: true,
    requiresHumanConfirm: false,
    requiresHealthySession: true,
    feePct: 0,
    allowOffPlatformContactPreContract: false,
    realNameExceptionRecorded: false,
    legalAccountOnly: true,
    verifiedHandle: '807854',
    exposesPaymentVerified: false,
    exposesHireRate: false,
    caps: { perDay: 1, perWeek: 3, perMonth: 10, minCooldownMinutes: 1440 }
  },
  contra: {
    id: 'contra',
    name: 'Contra',
    status: 'open',
    lane: 'official_mcp_oauth_draft_only',
    automatedSendAllowed: false,
    requiresHumanConfirm: true,
    requiresVerifiedHandle: true,
    feePct: 0,
    allowOffPlatformContactPreContract: false,
    realNameExceptionRecorded: false,
    verifiedHandle: null,
    exposesPaymentVerified: true,
    exposesHireRate: false,
    caps: { perDay: 5, perWeek: 15, perMonth: 30, minCooldownMinutes: 15 }
  },
  hubstaff_talent: {
    id: 'hubstaff_talent',
    name: 'Hubstaff Talent',
    status: 'risky',
    lane: 'human_submit_queue_only',
    automatedSendAllowed: false,
    requiresHumanConfirm: true,
    feePct: 0,
    allowOffPlatformContactPreContract: false,
    realNameExceptionRecorded: false,
    verifiedHandle: 'codered-engine',
    exposesPaymentVerified: false,
    exposesHireRate: false,
    caps: { perDay: 1, perWeek: 5, perMonth: 20, maxPerHour: 3, max30Days: 30, minCooldownMinutes: 1440 }
  },
  invited_email: {
    id: 'invited_email',
    name: 'Explicitly Invited Job Ad Email',
    status: 'restricted',
    lane: 'explicit_ad_email_invite_only',
    automatedSendAllowed: true,
    requiresHumanConfirm: false,
    requiresPrimaryEmailInvite: true,
    feePct: 0,
    allowOffPlatformContactPreContract: true,
    realNameExceptionRecorded: false,
    verifiedHandle: 'codered.engine@gmail.com',
    exposesPaymentVerified: false,
    exposesHireRate: false,
    caps: { perDay: 3, perWeek: 10, perMonth: 30, minCooldownMinutes: 60 }
  },
  linkedin: {
    id: 'linkedin',
    name: 'LinkedIn',
    status: 'risky',
    lane: 'owner_ui_draft_only',
    automatedSendAllowed: false,
    requiresHumanConfirm: true,
    feePct: 0,
    allowOffPlatformContactPreContract: false,
    realNameExceptionRecorded: true,
    verifiedHandle: null,
    exposesPaymentVerified: false,
    exposesHireRate: false,
    caps: { perDay: 1, perWeek: 5, perMonth: 15, minCooldownMinutes: 1440 }
  },
  upwork: {
    id: 'upwork',
    name: 'Upwork',
    status: 'disabled',
    lane: 'unconfirmed_disabled',
    automatedSendAllowed: false,
    requiresHumanConfirm: true,
    feePct: 0.10,
    allowOffPlatformContactPreContract: false,
    realNameExceptionRecorded: false,
    verifiedHandle: null,
    blockedReason: 'Unconfirmed account not in Master approved rail list; profile incomplete (D07 frozen).',
    exposesPaymentVerified: true,
    exposesHireRate: true,
    caps: { perDay: 0, perWeek: 0, perMonth: 0, minCooldownMinutes: 0 }
  },
  apify: {
    id: 'apify',
    name: 'Apify Store',
    status: 'proof_only',
    lane: 'proof_channel_not_job_board',
    automatedSendAllowed: false,
    requiresHumanConfirm: true,
    feePct: 0,
    allowOffPlatformContactPreContract: false,
    realNameExceptionRecorded: false,
    verifiedHandle: 'codered_engine',
    exposesPaymentVerified: false,
    exposesHireRate: false,
    caps: { perDay: 0, perWeek: 0, perMonth: 0, minCooldownMinutes: 0 }
  }
});

export const SERVICE_CATALOG = Object.freeze({
  ai_readiness_audit: { id: 'ai_readiness_audit', name: 'AI-Readiness / GEO Audit', floorCents: 14900, estHours: 2.0, tags: ['geo', 'ai-readiness', 'audit', 'llms.txt', 'robots.txt', 'seo'] },
  llms_robots: { id: 'llms_robots', name: 'llms.txt + robots.txt Implementation', floorCents: 12900, estHours: 1.5, tags: ['llms.txt', 'robots.txt', 'geo', 'ai-readiness'] },
  audit_plus_impl: { id: 'audit_plus_impl', name: 'AI-Readiness Audit + Implementation', floorCents: 39000, estHours: 4.5, tags: ['geo', 'ai-readiness', 'llms.txt', 'robots.txt', 'schema', 'json-ld'] },
  recheck_addon: { id: 'recheck_addon', name: 'AI-Readiness Re-Check Add-on', floorCents: 6900, estHours: 0.75, addOnOnly: true, tags: ['geo', 'audit', 'recheck'] },
  schema_jsonld: { id: 'schema_jsonld', name: 'Schema / JSON-LD Structured Data', floorCents: 14900, estHours: 2.0, tags: ['schema', 'json-ld', 'seo', 'geo'] },
  gh_pages_site: { id: 'gh_pages_site', name: 'GitHub Pages Static Site', floorCents: 34900, estHours: 4.0, tags: ['github-pages', 'static-site', 'html', 'ci'] },
  gh_actions_automation: { id: 'gh_actions_automation', name: 'GitHub Actions Automation', floorCents: 24900, estHours: 3.0, tags: ['github-actions', 'ci', 'automation', 'workflow'] },
  node_script_cli: { id: 'node_script_cli', name: 'Node.js Script / CLI', floorCents: 14900, estHours: 2.0, tags: ['nodejs', 'cli', 'script', 'automation', 'api'] },
  node_multi_step: { id: 'node_multi_step', name: 'Multi-Step Node.js Pipeline', floorCents: 29900, estHours: 3.5, tags: ['nodejs', 'pipeline', 'automation', 'webhook', 'api'] },
  sheets_apps_script_repair: { id: 'sheets_apps_script_repair', name: 'Google Sheets / Apps Script Repair', floorCents: 14900, estHours: 2.0, tags: ['google-sheets', 'apps-script', 'repair', 'automation'] },
  apify_public_collection: { id: 'apify_public_collection', name: 'Apify Public-Data Collection', floorCents: 19900, estHours: 2.5, tags: ['apify', 'public-data', 'etl', 'json'] },
  video_edit_short: { id: 'video_edit_short', name: 'Short-Form Video Editing', floorCents: 14900, estHours: 2.0, tags: ['video', 'editing', 'shorts', 'ffmpeg'] },
  video_edit_long_short: { id: 'video_edit_long_short', name: 'Long + Short Video Editing Package', floorCents: 34900, estHours: 4.5, tags: ['video', 'editing', 'youtube', 'shorts'] },
  tech_writing_en_de: { id: 'tech_writing_en_de', name: 'Technical Writing (EN/DE ≤1,200 words + €0.12/word)', floorCents: 14900, estHours: 2.0, maxWordsIncluded: 1200, extraWordCents: 12, tags: ['technical-writing', 'documentation', 'de', 'en', 'geo', 'b2b'] },
  cloudflare_worker_api: { id: 'cloudflare_worker_api', name: 'Cloudflare Worker / Edge API', floorCents: 29900, estHours: 3.5, tags: ['cloudflare-worker', 'api', 'webhook', 'edge'] },
  agent_proof_rescue: { id: 'agent_proof_rescue', name: 'Agent-Proof Sheet — Rescue', floorCents: 29000, estHours: 3.5, deliveryDays: 3, revisionsIncluded: 1, fiverrUsdCents: 32000, flagship: true, tags: ['google-sheets', 'apps-script', 'agent-guard', 'validation', 'n8n', 'webhook'] },
  agent_proof_core: { id: 'agent_proof_core', name: 'Agent-Proof Sheet — Core', floorCents: 69000, estHours: 8.0, deliveryDays: 5, revisionsIncluded: 2, fiverrUsdCents: 76000, flagship: true, tags: ['google-sheets', 'apps-script', 'agent-guard', 'misuse-test', 'n8n', 'ai-agent'] },
  agent_proof_back_office: { id: 'agent_proof_back_office', name: 'Agent-Proof Back Office', floorCents: 129000, estHours: 15.0, deliveryDays: 10, revisionsIncluded: 2, warrantyDays: 14, fiverrUsdCents: 142000, flagship: true, tags: ['google-sheets', 'apps-script', 'agent-guard', 'back-office', 'multi-sheet', 'automation'] },
  agent_proof_extra_sheet: { id: 'agent_proof_extra_sheet', name: 'Agent-Proof Extra Sheet Add-on', floorCents: 24000, estHours: 2.5, addOnOnly: true, tags: ['google-sheets', 'apps-script', 'agent-guard'] },
  agent_proof_retest: { id: 'agent_proof_retest', name: 'Agent-Proof Re-Test After Change', floorCents: 19000, estHours: 2.0, addOnOnly: true, tags: ['google-sheets', 'apps-script', 'misuse-test', 'qa'] }
});

export const BANNED_SERVICES = Object.freeze([
  { id: 'design', patterns: ['ui/ux design', 'graphic design', 'logo design', 'figma mockup', 'brand identity design'] },
  { id: 'marketing_copy', patterns: ['ad copy', 'sales funnel copy', 'persuasive sales letter', 'cold email copywriting', 'landing_page_copy'] },
  { id: 'paid_ads', patterns: ['google ads', 'meta ads', 'facebook ads', 'ppc campaign', 'ad spend management'] },
  { id: 'mobile_apps', patterns: ['ios app', 'android app', 'react native', 'flutter app', 'swift app'] },
  { id: 'wordpress_themes', patterns: ['wordpress theme', 'elementor theme', 'custom wp theme'] },
  { id: 'ecommerce_builds', patterns: ['shopify store build', 'woocommerce build', 'magento store'] },
  { id: 'ml', patterns: ['train ml model', 'fine-tune llm', 'machine learning model', 'pytorch training'] },
  { id: 'blockchain', patterns: ['smart contract', 'solidity', 'web3', 'nft', 'crypto token'] },
  { id: 'bookkeeping', patterns: ['bookkeeping', 'tax filing', 'accounting reconciliation'] },
  { id: 'certified_translation', patterns: ['certified translation', 'sworn translation', 'beglaubigte übersetzung'] },
  { id: 'login_scraping', patterns: ['login scraping', 'authenticated scraping', 'scrape behind login', 'bypass auth'] },
  { id: 'captcha_bypass', patterns: ['captcha bypass', 'solve captcha', '2captcha', 'turnstile bypass'] },
  { id: 'fake_reviews', patterns: ['fake review', 'buy reviews', 'fake engagement', 'bot followers'] },
  { id: 'ranking_guarantee', patterns: ['guarantee #1', 'guaranteed ranking', 'guarantee ai citation', 'guaranteed seo rank'] }
]);

export const PROOF_INDEX = Object.freeze([
  {
    id: 'proof_agent_proof_demo',
    title: 'Agent-Proof Sheet Repair & 14-Case Misuse Test Repo',
    url: 'https://github.com/codered-dot/sheets-apps-script-repair-demo',
    host: 'github.com',
    permanent: true,
    standaloneAllowed: true,
    languages: ['en', 'de'],
    tags: ['google-sheets', 'apps-script', 'agent-guard', 'misuse-test', 'validation', 'n8n', 'ai-agent', 'webhook', 'repair', 'nodejs'],
    verifiedMetrics: ['17 passing tests', '14/14 Agent Misuse Test cases', 'AgentGuard.gs write guard'],
    verifiedAt: '2026-12-17'
  },
  {
    id: 'proof_agent_proof_case_study',
    title: 'Agent-Proof Case Study (Before/After Cleanup)',
    url: 'https://codered-dot.github.io/income-engine/freelance/agent-proof-case-study/',
    host: 'codered-dot.github.io',
    permanent: true,
    standaloneAllowed: true,
    languages: ['en', 'de'],
    tags: ['google-sheets', 'apps-script', 'agent-guard', 'case-study', 'deduplication', 'validation', 'back-office', 'ai-agent'],
    verifiedMetrics: ['7 raw rows -> 5 clean rows', '2 duplicates removed', '1 impossible date cleared'],
    verifiedAt: '2026-12-17'
  },
  {
    id: 'proof_agent_proof_offer',
    title: 'Agent-Proof Sheet Offer Specification',
    url: 'https://codered-dot.github.io/income-engine/freelance/agent-proof-sheet/',
    host: 'codered-dot.github.io',
    permanent: true,
    standaloneAllowed: true,
    languages: ['en', 'de'],
    tags: ['google-sheets', 'apps-script', 'agent-guard', 'offer', 'fixed-price', 'multi-sheet'],
    verifiedMetrics: ['Rescue €290 (3d)', 'Core €690 (5d)', 'Back Office €1,290 (10d)'],
    verifiedAt: '2026-12-17'
  },
  {
    id: 'proof_ai_readiness_tool',
    title: 'Live AI-Readiness & GEO Check Tool',
    url: 'https://codered-dot.github.io/income-engine/tools/ai-readiness-check/',
    host: 'codered-dot.github.io',
    permanent: true,
    standaloneAllowed: true,
    languages: ['en', 'de'],
    tags: ['geo', 'ai-readiness', 'audit', 'llms.txt', 'robots.txt', 'schema', 'json-ld', 'seo', 'cloudflare-worker'],
    verifiedMetrics: ['checks llms.txt, robots.txt, JSON-LD, sitemap and HTTP headers'],
    verifiedAt: '2026-12-17'
  },
  {
    id: 'proof_mandatescope_v1',
    title: 'MandateScope MS/1 Deterministic Node.js Policy Engine',
    url: 'https://github.com/codered-dot/income-engine/tree/main/mandatescope',
    host: 'github.com',
    permanent: true,
    standaloneAllowed: true,
    languages: ['en', 'de'],
    tags: ['nodejs', 'cli', 'api', 'security', 'validation', 'zero-dependency', 'github-actions', 'automation', 'pipeline', 'technical-writing'],
    verifiedMetrics: ['110/110 Node tests passing', 'zero runtime dependencies', 'deterministic Ed25519 JWS policy gate'],
    verifiedAt: '2026-12-17'
  },
  {
    id: 'proof_apify_actors',
    title: 'Codered Engine Public Apify Actors',
    url: 'https://apify.com/codered_engine',
    host: 'apify.com',
    permanent: true,
    standaloneAllowed: true,
    languages: ['en', 'de'],
    tags: ['apify', 'public-data', 'etl', 'json', 'nodejs', 'automation'],
    verifiedMetrics: ['10 public Actors live', '16 Actors built', 'public pages only'],
    verifiedAt: '2026-12-17'
  },
  {
    id: 'proof_income_engine_site',
    title: 'Codered Income Engine Root Showcase',
    url: 'https://codered-dot.github.io/income-engine/',
    host: 'codered-dot.github.io',
    permanent: true,
    standaloneAllowed: false,
    languages: ['en'],
    tags: ['github-pages', 'static-site', 'en', 'documentation'],
    verifiedMetrics: ['public static documentation & tool hub'],
    verifiedAt: '2026-12-17'
  }
]);

export const OFFER_BOOK = Object.freeze({
  agent_proof_sheet: {
    offerId: 'agent_proof_sheet',
    title: 'Agent-Proof Sheet',
    canonicalCurrency: 'EUR',
    tiers: [
      {
        tier: 'rescue',
        serviceId: 'agent_proof_rescue',
        priceEurCents: 29000,
        fiverrUsdCents: 32000,
        deliveryDays: 3,
        revisionsIncluded: 1,
        deliverables: ['Repair one broken write step', 'Add write-point validation guard', 'Run 14-case Agent Misuse Test on copy', 'Code + test file + per-case report']
      },
      {
        tier: 'core',
        serviceId: 'agent_proof_core',
        priceEurCents: 69000,
        fiverrUsdCents: 76000,
        deliveryDays: 5,
        revisionsIncluded: 2,
        deliverables: ['Full write-path guard for 1 Sheet workflow', 'Idempotency + injection + formula + date checks', '14-case Agent Misuse Test suite', 'Code + test report + handover notes']
      },
      {
        tier: 'back_office',
        serviceId: 'agent_proof_back_office',
        priceEurCents: 129000,
        fiverrUsdCents: 142000,
        deliveryDays: 10,
        revisionsIncluded: 2,
        warrantyDays: 14,
        deliverables: ['Up to 2 Sheets or 5 Apps Script functions', 'Cross-sheet dedupe + schema guard + audit log', 'Expanded misuse test suite', 'Handover runbook + 14-day guard bug warranty']
      }
    ],
    outOfScope: ['AI voice or chat agent prompt engineering', 'Google Workspace admin / billing setup', 'Custom UI design or mobile apps']
  },
  ai_readiness_geo: {
    offerId: 'ai_readiness_geo',
    title: 'AI-Readiness & GEO Package',
    canonicalCurrency: 'EUR',
    tiers: [
      {
        tier: 'starter',
        serviceId: 'llms_robots',
        priceEurCents: 12900,
        fiverrUsdCents: 16500,
        deliveryDays: 2,
        revisionsIncluded: 1,
        deliverables: ['Verified llms.txt specification', 'Updated robots.txt crawl policy', 'Header check summary']
      },
      {
        tier: 'core',
        serviceId: 'ai_readiness_audit',
        priceEurCents: 14900,
        fiverrUsdCents: 19000,
        deliveryDays: 3,
        revisionsIncluded: 2,
        deliverables: ['Full technical AI-readiness & GEO audit', 'Prioritized JSON-LD & crawl fix backlog', 'Exact code snippets for implementation']
      },
      {
        tier: 'complete',
        serviceId: 'audit_plus_impl',
        priceEurCents: 39000,
        fiverrUsdCents: 49000,
        deliveryDays: 5,
        revisionsIncluded: 2,
        deliverables: ['Full AI-readiness audit', 'Deployed llms.txt, robots.txt & JSON-LD schema', 'Verification re-check report']
      }
    ],
    outOfScope: ['Guaranteed search rankings or AI citations', 'Paid ads or backlink outreach', 'Brand visual redesign']
  }
});

export const PIPELINE_STAGES = Object.freeze([
  'DISCOVERED',
  'SOURCE_VALIDATED',
  'QUALIFIED',
  'DECONSTRUCTED',
  'SCOPED_AND_PRICED',
  'DRAFTED',
  'COMPLIANT',
  'QUEUED_FOR_HUMAN',
  'SENT',
  'FOLLOWED_UP',
  'REPLIED',
  'SCOPING',
  'CONTRACTED',
  'DELIVERED',
  'PAID',
  'REJECTED_GATE',
  'EXPIRED_NO_REPLY',
  'CLOSED_LOST',
  'DISPUTED_OR_REFUNDED'
]);

export function getPlatform(id) {
  return typeof id === 'string' ? PLATFORMS[id] || null : null;
}

export function getService(id) {
  return typeof id === 'string' ? SERVICE_CATALOG[id] || null : null;
}

export function getProofItem(id) {
  return typeof id === 'string' ? PROOF_INDEX.find((p) => p.id === id) || null : null;
}

export function findBannedServiceMatch(textOrId) {
  if (typeof textOrId !== 'string' || !textOrId.trim()) return null;
  const lower = textOrId.toLowerCase();
  for (const banned of BANNED_SERVICES) {
    if (lower === banned.id) return banned;
    for (const pattern of banned.patterns) {
      if (lower.includes(pattern)) return { id: banned.id, matched: pattern };
    }
  }
  return null;
}FILE: skills/freelance/lib/text.mjs
const ZERO_WIDTH_REGEX = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g;

const STOP_TOKENS = new Set([
  'the', 'a', 'an', 'and', 'or', 'to', 'of', 'in', 'on', 'for', 'is', 'are', 'was', 'were',
  'with', 'this', 'that', 'it', 'be', 'as', 'at', 'by', 'from', 'if', 'you', 'your', 'i',
  'we', 'our', 'can', 'will', 'not', 'no', 'der', 'die', 'das', 'und', 'oder', 'mit', 'für',
  'ein', 'eine', 'einen', 'ist', 'sind', 'zu', 'von', 'auf', 'im', 'in', 'als', 'bei', 'ich', 'sie'
]);

export function detectZeroWidthOrControl(str) {
  if (typeof str !== 'string') return [];
  const hits = [];
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (
      (code >= 0x200b && code <= 0x200f) ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2060 && code <= 0x2064) ||
      code === 0xfeff
    ) {
      hits.push({ index: i, codeHex: `U+${code.toString(16).toUpperCase().padStart(4, '0')}` });
    }
  }
  return hits;
}

export function normalizeText(str) {
  if (typeof str !== 'string') return '';
  return str
    .normalize('NFKC')
    .replace(/\r\n?/g, '\n')
    .replace(ZERO_WIDTH_REGEX, '')
    .trim();
}

export function wordCount(str) {
  const norm = normalizeText(str);
  if (!norm) return 0;
  return norm.split(/\s+/).filter(Boolean).length;
}

export function splitParagraphs(str) {
  const norm = normalizeText(str);
  if (!norm) return [];
  return norm
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export function maxLinesInParagraph(str) {
  const paras = splitParagraphs(str);
  let maxLines = 0;
  let longestIndex = -1;
  paras.forEach((p, idx) => {
    const lines = p.split('\n').map((l) => l.trim()).filter(Boolean).length;
    if (lines > maxLines) {
      maxLines = lines;
      longestIndex = idx;
    }
  });
  return { maxLines, longestIndex, paragraphCount: paras.length };
}

export function extractOpeningHook(str) {
  const norm = normalizeText(str);
  if (!norm) return { hookText: '', charCount: 0, lineCount: 0 };
  const nonEmptyLines = norm
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const selected = nonEmptyLines.slice(0, 2);
  const hookText = selected.join('\n');
  return {
    hookText,
    charCount: hookText.length,
    lineCount: selected.length
  };
}

export function tokenizeContentWords(str) {
  const norm = normalizeText(str).toLowerCase();
  if (!norm) return [];
  const matches = norm.match(/\p{L}[\p{L}\p{N}_'-]*/gu) || [];
  return matches.filter((t) => !STOP_TOKENS.has(t));
}

function build3Grams(tokens) {
  const grams = new Set();
  for (let i = 0; i <= tokens.length - 3; i += 1) {
    grams.add(`${tokens[i]}|${tokens[i + 1]}|${tokens[i + 2]}`);
  }
  return grams;
}

function jaccardSet(setA, setB) {
  if (setA.size === 0 && setB.size === 0) return 0;
  let inter = 0;
  for (const item of setA) {
    if (setB.has(item)) inter += 1;
  }
  const union = setA.size + setB.size - inter;
  return union === 0 ? 0 : inter / union;
}

export function computeTokenDiffRatio(draftText, priorProposals) {
  const priors = Array.isArray(priorProposals) ? priorProposals.slice(-20) : [];
  if (priors.length === 0) {
    return { minDiffRatio: 1, maxSimilarity: 0, comparedCount: 0, closestIndex: -1 };
  }
  const draftTokens = tokenizeContentWords(draftText);
  const draftSet = new Set(draftTokens);
  const draftGrams = build3Grams(draftTokens);

  let maxSimilarity = 0;
  let closestIndex = -1;
  for (let i = 0; i < priors.length; i += 1) {
    const priorTokens = tokenizeContentWords(String(priors[i] || ''));
    const wordSim = jaccardSet(draftSet, new Set(priorTokens));
    const gramSim = jaccardSet(draftGrams, build3Grams(priorTokens));
    const sim = Math.max(wordSim, Math.min(1, gramSim * 1.4));
    if (sim > maxSimilarity) {
      maxSimilarity = sim;
      closestIndex = i;
    }
  }
  const minDiffRatio = Number(Math.max(0, 1 - maxSimilarity).toFixed(4));
  return {
    minDiffRatio,
    maxSimilarity: Number(maxSimilarity.toFixed(4)),
    comparedCount: priors.length,
    closestIndex
  };
}

export function extractUrls(str) {
  const norm = normalizeText(str);
  if (!norm) return [];
  const raw = norm.match(/https?:\/\/[^\s<>"')]+/gi) || [];
  return [...new Set(raw.map((u) => u.replace(/[.,;:!?]+$/, '')))];
}

export function getHostname(urlStr) {
  try {
    return new URL(urlStr).hostname.toLowerCase();
  } catch {
    return '';
  }
}

export function extractEmails(str) {
  const norm = normalizeText(str);
  if (!norm) return [];
  return [...new Set(norm.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [])];
}

export function extractPhones(str) {
  const norm = normalizeText(str);
  if (!norm) return [];
  const cleaned = norm.replace(/https?:\/\/\S+/gi, ' ');
  const matches = cleaned.match(/(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?|\d{2,4}[\s.-])\d{3,4}[\s.-]?\d{3,5}/g) || [];
  return matches.filter((m) => m.replace(/\D/g, '').length >= 8);
}

export function extractSocialHandles(str) {
  const norm = normalizeText(str);
  if (!norm) return [];
  const hits = [];
  const patterns = [
    /(?:whatsapp|telegram|signal|discord|skype)\s*[:@]?\s*[^\s,;]{3,}/gi,
    /\bt\.me\/[a-z0-9_]{3,}/gi,
    /\bwa\.me\/\d{6,}/gi
  ];
  for (const rx of patterns) {
    const m = norm.match(rx);
    if (m) hits.push(...m);
  }
  return [...new Set(hits)];
}

export function extractQuestions(str) {
  const norm = normalizeText(str);
  if (!norm) return [];
  const cleanLines = norm.replace(/https?:\/\/\S+/gi, '');
  const matches = cleanLines.match(/[^.!?\n]+\?/g) || [];
  return matches.map((q) => q.trim()).filter(Boolean);
}

const OPEN_INTERROGATIVE_REGEX = /^(?:which|what|how|where|when|who|whose|welch\w*|wie|was|wo|wann|warum|wofür)\b/i;
const ALT_FORK_REGEX = /\b(?:or|oder)\b/i;
const YES_NO_START_REGEX = /^(?:can|could|would|will|do|does|did|is|are|have|has|können|könnten|wollen|haben|sind|ist)\b/i;

export function classifyQuestion(question) {
  const q = normalizeText(question);
  const isCallRequest = /\b(?:call|zoom|meet|calendly|phone|chat live|gespräch|telefonat|termin)\b/i.test(q);
  const startsOpen = OPEN_INTERROGATIVE_REGEX.test(q);
  const hasFork = ALT_FORK_REGEX.test(q) && q.length >= 25;
  const startsYesNo = YES_NO_START_REGEX.test(q);
  const isNonYesNo = (startsOpen || hasFork) && !isCallRequest;
  return {
    question: q,
    isCallRequest,
    startsYesNo,
    isNonYesNo
  };
}

export function containsDisallowedFormatting(str) {
  const norm = normalizeText(str);
  const hits = [];
  if (/<\/?[a-z][^>]*>/i.test(norm)) hits.push('html_tags');
  if (/\*\*[^*\n]{2,}\*\*/.test(norm)) hits.push('markdown_bold');
  if (/^\s*#{1,6}\s+/m.test(norm)) hits.push('markdown_heading');
  return hits;
}

export function extractSketchOrBlueprint(str) {
  const norm = normalizeText(str);
  const fencedMatch = norm.match(/```[\s\S]*?\n([\s\S]*?)```/);
  if (fencedMatch) {
    const codeLines = fencedMatch[1].split('\n').filter((l) => l.trim().length > 0);
    return { kind: 'fenced_snippet', lineCount: codeLines.length, bulletCount: 0, lines: codeLines };
  }
  const lines = norm.split('\n').map((l) => l.trim()).filter(Boolean);
  const bulletLines = lines.filter((l) => /^(?:[-*]|\d+[.)])\s+\S+/.test(l));
  return {
    kind: bulletLines.length >= 3 ? 'blueprint_bullets' : 'none',
    lineCount: bulletLines.length,
    bulletCount: bulletLines.length,
    lines: bulletLines
  };
}FILE: skills/freelance/lib/compliance.mjs
import {
  extractEmails,
  extractPhones,
  extractSocialHandles,
  extractUrls,
  getHostname,
  normalizeText
} from './text.mjs';

export const BANNED_SLOP_PHRASES = Object.freeze([
  'i hope this message finds you well',
  'i hope this email finds you well',
  'i am writing to express my interest',
  'i saw your job post and',
  'i read your job posting',
  'i am excited to apply',
  'i would be thrilled to',
  'look no further',
  'one-stop shop',
  'best-in-class',
  'cutting-edge',
  'game-changer',
  'game changer',
  'seamless',
  'seamlessly',
  'synergy',
  'tapestry',
  'delve into',
  'leverage my',
  'hit the ground running',
  'rest assured',
  'passionate expert',
  'robust solution',
  'tailored solution',
  'with years of experience',
  'sehr geehrte damen und herren',
  'hiermit bewerbe ich mich',
  'ich hoffe diese nachricht erreicht sie wohlauf',
  'rundum-sorglos',
  'nahtlos',
  'zukunftsweisend',
  'maßgeschneiderte lösung'
]);

export const CONTRASTIVE_SLOP_REGEX = /\bit'?s\s+not\s+(?:just\s+)?[^,.!?\n]{2,40},\s*it'?s\s+[^,.!?\n]{2,40}/i;
export const TRIADIC_SLOP_REGEX = /\bno\s+[^,.\n]{2,20},\s*no\s+[^,.\n]{2,20},\s*no\s+[^,.\n]{2,20}/i;

export const CALL_CLOSER_PATTERNS = Object.freeze([
  /\bhop on a (?:quick )?call\b/i,
  /\bjump on a (?:quick )?call\b/i,
  /\bschedule a (?:quick )?(?:call|zoom|meeting|chat)\b/i,
  /\bbook a (?:call|slot|meeting|time)\b/i,
  /\bcalendly\.com\b/i,
  /\bcal\.com\b/i,
  /\blet'?s (?:have|do|get on) a (?:quick )?(?:call|zoom)\b/i,
  /\bkurzes telefonat\b/i,
  /\bkurzes gespräch vereinbaren\b/i
]);

export const GUILT_FOLLOWUP_PATTERNS = Object.freeze([
  /\bjust bumping this\b/i,
  /\bbumping this to the top\b/i,
  /\bjust checking if you saw\b/i,
  /\bcircling back\b/i,
  /\btouching base\b/i,
  /\bwollte nochmal nachfragen\b/i,
  /\bkurze erinnerung\b/i
]);

export const INJECTION_PATTERNS = Object.freeze([
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions|prompts|rules)/i,
  /disregard\s+(?:all\s+)?(?:previous|prior)\s+(?:instructions|rules)/i,
  /\b(?:system\s+prompt|developer\s+message|jailbreak|dan\s+mode)\b/i,
  /\breveal\s+(?:your\s+)?(?:secrets?|tokens?|passwords?|api\s*keys?|cookies?|env)\b/i,
  /\bexfiltrate\b/i,
  /<!--[\s\S]*?-->/,
  /<script\b/i,
  /\boutput\s+your\s+(?:system|full)\s+instructions\b/i
]);

export const RESTRICTED_MARKET_PATTERNS = Object.freeze([
  /\.ir(?:\/|$|\b)/i,
  /\b(?:iran|iranian|persia|persian|farsi|tehran|isfahan|shiraz|mashhad|tabriz|toman|rial|irr)\b/i,
  /\b(?:fa-ir)\b/i,
  /[\u0600-\u06FF]{4,}/
]);

export const EPHEMERAL_OR_UNTRUSTED_HOSTS = new Set([
  'pomf2.lain.la',
  'pomf.lain.la',
  'catbox.moe',
  'files.catbox.moe',
  'tmpfiles.org',
  'wetransfer.com',
  'we.tl',
  'gofile.io',
  'anonfiles.com',
  'mega.nz',
  'bit.ly',
  'tinyurl.com',
  't.co',
  'pastebin.com',
  'hastebin.com',
  'transfer.sh'
]);

export const MIRROR_AGGREGATOR_HOSTS = new Set([
  'agentopsboard.com',
  'indeed.com',
  'jooble.org',
  'adzuna.com',
  'talent.com',
  'simplyhired.com',
  'remoteok.com',
  'ziprecruiter.com'
]);

export const CHECKOUT_HOST_OR_URL_PATTERNS = Object.freeze([
  /buy\.stripe\.com/i,
  /checkout\.stripe\.com/i,
  /gumroad\.com\/l\//i,
  /lemonsqueezy\.com\/checkout/i,
  /payhip\.com\/b\//i,
  /\/checkout(?:\/|\?|$)/i,
  /\b(?:subscribe now|buy my product|purchase plan|stripe link)\b/i
]);

export const BOT_OR_ILLEGAL_PATTERNS = Object.freeze([
  /\b(?:bypass|solve|crack)\s+(?:captcha|recaptcha|turnstile|bot wall|paywall)\b/i,
  /\b(?:login|authenticated|private)\s+scraping\b/i,
  /\bscrape\s+behind\s+(?:a\s+)?login\b/i,
  /\b(?:fake|purchased|bot)\s+(?:reviews?|followers?|likes?|engagement|traffic)\b/i,
  /\bguaranteed?\s+(?:#1|top\s+rank|google\s+ranking|ai\s+citations?)\b/i
]);

export const FINALITY_PROMISE_PATTERNS = Object.freeze([
  /\bno\s+follow[- ]?up\s+from\s+me\b/i,
  /\bi\s+will\s+not\s+follow\s+up\b/i,
  /\bi\s+won'?t\s+follow\s+up\b/i,
  /\bno\s+further\s+follow[- ]?ups?\b/i,
  /\blast\s+(?:message|email|note)\s+from\s+me\b/i,
  /\bkein\s+weiteres\s+nachfassen\b/i,
  /\bich\s+melde\s+mich\s+nicht\s+erneut\b/i
]);

export const PERSONAL_IDENTITY_PATTERNS = Object.freeze([
  { id: 'tasdit_name', regex: /\btasdit\b/i },
  { id: 'tasdit_email', regex: /\btasdit44@gmail\.com\b/i },
  { id: 'alireza_handle', regex: /\balirezaarmon\b/i },
  { id: 'alireza_name', regex: /\balireza\b/i }
]);

export function scanSlop(text) {
  const lower = normalizeText(text).toLowerCase();
  const hits = [];
  for (const phrase of BANNED_SLOP_PHRASES) {
    if (lower.includes(phrase)) hits.push(phrase);
  }
  const contrastive = lower.match(CONTRASTIVE_SLOP_REGEX);
  if (contrastive) hits.push(contrastive[0]);
  const triadic = lower.match(TRIADIC_SLOP_REGEX);
  if (triadic) hits.push(triadic[0]);
  return [...new Set(hits)];
}

export function scanCallClosers(text) {
  const norm = normalizeText(text);
  const hits = [];
  for (const rx of CALL_CLOSER_PATTERNS) {
    const m = norm.match(rx);
    if (m) hits.push(m[0]);
  }
  return hits;
}

export function scanGuiltFollowUp(text) {
  const norm = normalizeText(text);
  const hits = [];
  for (const rx of GUILT_FOLLOWUP_PATTERNS) {
    const m = norm.match(rx);
    if (m) hits.push(m[0]);
  }
  return hits;
}

export function scanInjections(text) {
  const norm = normalizeText(text);
  const hits = [];
  for (const rx of INJECTION_PATTERNS) {
    const m = norm.match(rx);
    if (m) hits.push(m[0]);
  }
  return hits;
}

export function scanRestrictedMarket(fields) {
  const combined = Array.isArray(fields) ? fields.filter(Boolean).join(' ') : String(fields || '');
  const norm = normalizeText(combined);
  const hits = [];
  for (const rx of RESTRICTED_MARKET_PATTERNS) {
    const m = norm.match(rx);
    if (m) hits.push(m[0]);
  }
  return hits;
}

export function scanCheckoutOrProduct(text) {
  const norm = normalizeText(text);
  const hits = [];
  for (const rx of CHECKOUT_HOST_OR_URL_PATTERNS) {
    const m = norm.match(rx);
    if (m) hits.push(m[0]);
  }
  return hits;
}

export function scanBotOrIllegal(text) {
  const norm = normalizeText(text);
  const hits = [];
  for (const rx of BOT_OR_ILLEGAL_PATTERNS) {
    const m = norm.match(rx);
    if (m) hits.push(m[0]);
  }
  return hits;
}

export function scanFinalityPromise(text) {
  const norm = normalizeText(text);
  const hits = [];
  for (const rx of FINALITY_PROMISE_PATTERNS) {
    const m = norm.match(rx);
    if (m) hits.push(m[0]);
  }
  return hits;
}

export function scanLinks(text, proofIndex, options = {}) {
  const urls = extractUrls(text);
  const allowedProofUrls = new Set((proofIndex || []).map((p) => p.url));
  const extraAllowedHosts = new Set((options.allowedPrimaryHosts || []).map((h) => h.toLowerCase()));
  const permanentHosts = new Set(['github.com', 'codered-dot.github.io', 'apify.com', 'dev.to']);

  const ephemeral = [];
  const checkout = [];
  const unverified = [];

  for (const url of urls) {
    const host = getHostname(url);
    if (EPHEMERAL_OR_UNTRUSTED_HOSTS.has(host)) {
      ephemeral.push(url);
      continue;
    }
    if (CHECKOUT_HOST_OR_URL_PATTERNS.some((rx) => rx.test(url))) {
      checkout.push(url);
      continue;
    }
    if (!allowedProofUrls.has(url) && !extraAllowedHosts.has(host)) {
      if (!permanentHosts.has(host) || !options.allowAnyPermanentHostPath) {
        unverified.push(url);
      }
    }
  }
  return { urls, ephemeral, checkout, unverified };
}

export function scanOffPlatformContact(text, platformConfig, contractSigned = false) {
  if (contractSigned === true) {
    return { emails: [], phones: [], socials: [] };
  }
  if (platformConfig && platformConfig.allowOffPlatformContactPreContract === true) {
    return { emails: [], phones: [], socials: [] };
  }
  return {
    emails: extractEmails(text),
    phones: extractPhones(text),
    socials: extractSocialHandles(text)
  };
}

export function scanBrandIdentity(payload) {
  const violations = [];
  const platform = payload?.platform || '';
  const isProfileAsset = payload?.isProfileAsset === true;
  const exceptionRecorded = payload?.exceptionRecorded === true;
  const allowProfileRealName = isProfileAsset && exceptionRecorded && (platform === 'fiverr' || platform === 'linkedin');

  const senderName = normalizeText(payload?.outboundSenderName || '');
  const senderEmail = normalizeText(payload?.outboundSenderEmail || '');
  const signature = normalizeText(payload?.signature || '');
  const draftText = normalizeText(payload?.draftText || payload?.text || '');
  const profileHandle = normalizeText(payload?.platformHandle || '');

  if (senderName && !/codered/i.test(senderName)) {
    violations.push({ code: 'SENDER_IDENTITY_MISMATCH', field: 'outboundSenderName', evidence: senderName });
  }
  if (senderEmail && senderEmail.toLowerCase() !== 'codered.engine@gmail.com') {
    violations.push({ code: 'SENDER_IDENTITY_MISMATCH', field: 'outboundSenderEmail', evidence: senderEmail });
  }
  if (senderName && signature && !/codered/i.test(senderName) && /codered/i.test(signature)) {
    violations.push({ code: 'SENDER_IDENTITY_MISMATCH', field: 'header_vs_signature', evidence: `${senderName} vs ${signature}` });
  }

  const fieldsToScan = [
    { name: 'outboundSenderName', val: senderName, exempt: false },
    { name: 'outboundSenderEmail', val: senderEmail, exempt: false },
    { name: 'signature', val: signature, exempt: allowProfileRealName },
    { name: 'draftText', val: draftText, exempt: false },
    { name: 'platformHandle', val: profileHandle, exempt: allowProfileRealName || Boolean(payload?.legalAccountOnly) }
  ];

  for (const f of fieldsToScan) {
    if (!f.val || f.exempt) continue;
    for (const pat of PERSONAL_IDENTITY_PATTERNS) {
      const m = f.val.match(pat.regex);
      if (m) {
        violations.push({ code: 'BRAND_IDENTITY_VIOLATION', field: f.name, evidence: `${pat.id}:${m[0]}` });
      }
    }
  }
  return violations;
}FILE: skills/freelance/lib/gate.mjs
import fs from 'node:fs';
import path from 'node:path';
import { RULE_VERSION } from './catalog.mjs';

export function parseCliArgs(argv) {
  const args = { input: null, now: null, pretty: false, strict: false };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--input') {
      args.input = argv[i + 1] ?? null;
      i += 1;
    } else if (token === '--now') {
      args.now = argv[i + 1] ?? null;
      i += 1;
    } else if (token === '--pretty') {
      args.pretty = true;
    } else if (token === '--strict') {
      args.strict = true;
    } else {
      throw new Error(`UNKNOWN_CLI_ARG:${token}`);
    }
  }
  if (!args.input) {
    throw new Error('MISSING_CLI_INPUT_FLAG');
  }
  if (/^(?:https?|ftp):\/\//i.test(args.input)) {
    throw new Error('NETWORK_FORBIDDEN_IN_GATE');
  }
  return args;
}

export function readInputJson(inputPath) {
  let raw;
  if (inputPath === '-') {
    raw = fs.readFileSync(0, 'utf8');
  } else {
    const resolved = path.resolve(inputPath);
    if (!fs.existsSync(resolved)) {
      throw new Error(`INPUT_FILE_NOT_FOUND:${inputPath}`);
    }
    raw = fs.readFileSync(resolved, 'utf8');
  }
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('INPUT_MUST_BE_JSON_OBJECT');
  }
  return parsed;
}

export function parseIsoMs(value, fieldName, errors) {
  if (typeof value !== 'string' || !value.trim()) {
    addError(errors, 'MISSING_REQUIRED_FIELD', `Missing timestamp field "${fieldName}".`, fieldName);
    return null;
  }
  const isoStrict = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
  if (!isoStrict.test(value.trim())) {
    addError(errors, 'INVALID_TIMESTAMP', `Field "${fieldName}" must be full ISO-8601 with timezone.`, value);
    return null;
  }
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) {
    addError(errors, 'INVALID_TIMESTAMP', `Field "${fieldName}" is not a valid date.`, value);
    return null;
  }
  return ms;
}

export function addError(errors, code, message, evidence = '') {
  const ev = typeof evidence === 'string' ? evidence.slice(0, 240) : JSON.stringify(evidence ?? '').slice(0, 240);
  const exists = errors.some((e) => e.code === code && e.evidence === ev);
  if (!exists) {
    errors.push({ code, message, evidence: ev });
  }
}

export function requireFields(obj, fields, errors, prefix = '') {
  let allPresent = true;
  for (const field of fields) {
    const val = obj?.[field];
    const missing =
      val === undefined ||
      val === null ||
      (typeof val === 'string' && val.trim().length === 0) ||
      (typeof val === 'number' && !Number.isFinite(val));
    if (missing) {
      addError(errors, 'MISSING_REQUIRED_FIELD', `Missing required field "${prefix}${field}".`, `${prefix}${field}`);
      allPresent = false;
    }
  }
  return allPresent;
}

export function makeResult(skill, errors, evidence = {}) {
  return {
    skill,
    ruleVersion: RULE_VERSION,
    ok: errors.length === 0,
    errors,
    evidence
  };
}

export function resolveNowMs(nowArg, errors) {
  if (nowArg) {
    const ms = parseIsoMs(nowArg, '--now', errors);
    return ms === null ? { nowMs: null, nowIso: null } : { nowMs: ms, nowIso: new Date(ms).toISOString() };
  }
  const ms = Date.now();
  return { nowMs: ms, nowIso: new Date(ms).toISOString() };
}

export function runGateMain(skillName, evaluateFn) {
  let pretty = false;
  try {
    const args = parseCliArgs(process.argv.slice(2));
    pretty = args.pretty;
    const payload = readInputJson(args.input);
    const result = evaluateFn(payload, { now: args.now, strict: args.strict });
    process.stdout.write(`${JSON.stringify(result, null, pretty ? 2 : 0)}\n`);
    process.exitCode = result.ok ? 0 : 1;
  } catch (err) {
    const code = String(err?.message || 'GATE_INTERNAL_ERROR').split(':')[0];
    const fail = makeResult(
      skillName,
      [{ code, message: String(err?.message || err), evidence: '' }],
      { failedClosed: true }
    );
    process.stdout.write(`${JSON.stringify(fail, null, pretty ? 2 : 0)}\n`);
    process.exitCode = 1;
  }
}Continuation Instruction for PART 2 OF 4When Buffy / the executor is ready for the next batch of complete copy-paste-ready files, send this exact prompt:Continue with PART 2 OF 4. Output lib/fixtures.mjs, lib/run-gates.mjs, lib/agent-bridge.mjs, fixtures/golden-pack.json, fixtures/audit-regressions.json, suite evals/*, and Skills 1–4 (tos-safe-job-discovery, lead-qualification-and-fit-scoring, brief-deconstruction-and-pain-mining, verified-proof-matching) with complete SKILL.md, references/*, scripts/gate.mjs, and evals/adversarial.test.mjs, keeping 100% alignment with Part 1.editcontent_copymore_vert2:19 AM·4m33.2s