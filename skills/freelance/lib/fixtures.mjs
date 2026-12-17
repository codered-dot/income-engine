/**
 * Shared golden case pack and gate runner for the freelance skill tests.
 * One valid pack must pass all ten gates. Each adversarial test mutates a
 * copy in one targeted way and expects a fail-closed error code.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const FREELANCE_SKILLS_ROOT = resolve(HERE, '..');

export const GATE_SKILLS = [
  'offer-positioning-and-proof-index',
  'scope-and-margin-pricing',
  'tos-safe-job-discovery',
  'compliance-and-tos-guardrail',
  'lead-qualification-and-fit-scoring',
  'brief-deconstruction-and-pain-mining',
  'diagnostic-proposal-craft',
  'reply-triage-and-scope-defense',
  'follow-up-cadence',
  'contract-and-paid-handoff-tracking',
];

export function goldenPack() {
  return {
    schema: 'income-engine/freelance-skill-pack-v1',
    now: '2026-12-18T12:00:00Z',
    compliance: {
      legalOnly: true,
      zeroSpend: true,
      noColdEmail: true,
      noProductSelling: true,
      noPersianMarket: true,
      coderedUsernames: true,
      noFakeOrBot: true,
    },
    identity: {
      platform: 'freelancermap',
      publicName: 'Codered Engine',
      handle: 'codered_engine',
      email: 'codered.engine@gmail.com',
      fromDisplayName: 'Codered Engine',
      masterRealNameUsed: false,
    },
    offerBook: {
      kind: 'service',
      positioning: {
        statement: 'I put a tested guard on the point where AI agents write to Google Sheets, and prove each refusal with a 14-case misuse test.',
        targetClient: 'Agencies and operations teams that log leads, invoices or orders into Google Sheets through n8n, Make or AI workers.',
        outcome: 'Rows the agent writes are checked before they land: no duplicates, no impossible dates, no formula injection and no prompt-injected rows.',
        differentiator: 'Only sheet-guard work, with a public demo repo and a reproducible 14-case misuse test; fixed price and one honest limit.',
        primaryProofId: 'P01',
      },
      tiers: [
        { id: 'T1', name: 'Rescue', serviceId: 'sheets_apps_script', priceEur: 290, deliveryDays: 2, revisions: 1, bestFor: 'One broken sheet or guard install.' },
        { id: 'T2', name: 'Agent-Proof Sheet', serviceId: 'sheets_apps_script', priceEur: 690, deliveryDays: 5, revisions: 1, bestFor: 'One guarded write path with the 14-case test and report.' },
        { id: 'T3', name: 'Back Office', serviceId: 'sheets_apps_script', priceEur: 1290, deliveryDays: 10, revisions: 2, bestFor: 'Two sheets or up to five guarded functions.' },
      ],
      profiles: [
        { platform: 'freelancermap', handle: 'codered-engine', displayName: 'Codered Engine', headline: 'Tested guards for n8n-to-Google-Sheets writes', publishState: 'master_required' },
        { platform: 'fiverr', handle: 'codered_engine', displayName: 'Alireza', exceptionApplied: true, headline: 'Agent-Proof Sheet for AI-written Google Sheets rows', publishState: 'live' },
        { platform: 'freelancer', handle: 'codered-engine', displayName: 'Codered Engine', headline: 'Apps Script guard and 14-case sheet misuse test', publishState: 'prepared' },
        { platform: 'contra', handle: 'codered_engine_7q5hznkb', displayName: 'Codered Engine', headline: 'AI-readiness and sheet-guard services for small teams', publishState: 'live' },
        { platform: 'hubstaff', handle: 'codered', displayName: 'Codered Engine', headline: 'Google Sheets guard for n8n and AI lead flows', publishState: 'prepared' },
      ],
      proofIndex: [
        {
          id: 'P01',
          title: 'Sheets Apps Script repair demo',
          url: 'https://github.com/codered-dot/sheets-apps-script-repair-demo',
          claim: 'Public demo with 17 passing Node tests and a 14-case Agent Misuse Test report.',
          verifiedAt: '2026-12-17T00:20:00Z',
          tags: ['google-sheets', 'apps-script', 'agent-guard', 'n8n'],
        },
        {
          id: 'P02',
          title: 'Agent-Proof Sheet case study',
          url: 'https://codered-dot.github.io/income-engine/freelance/agent-proof-case-study/',
          claim: 'Real sample sheet before and after: 7 raw rows to 5, 2 duplicates removed, 1 impossible date cleared.',
          verifiedAt: '2026-12-17T00:20:00Z',
          tags: ['google-sheets', 'case-study'],
        },
      ],
    },
    pricing: {
      serviceId: 'sheets_apps_script',
      tierId: 'T2',
      priceEur: 690,
      hours: 7,
      targetRateEur: 65,
      riskBuffer: 0.25,
      floorEur: 149,
      platformFeePct: 0,
      addons: [{ name: 'extra sheet', priceEur: 240, hours: 2 }],
      milestones: [
        { name: 'Kickoff and read-only sheet copy', sharePct: 30 },
        { name: 'Guard and 14-case test delivered', sharePct: 40 },
        { name: 'Report and handover', sharePct: 30 },
      ],
      outOfScope: [
        'WhatsApp and voice agents',
        'Rows already in the sheet',
        'Direct Google API writes outside the guarded function',
      ],
    },
    job: {
      id: 'J01',
      platform: 'freelancermap',
      title: 'Google Apps Script guard for n8n lead sheet',
      url: 'https://www.freelancermap.de/projekt/example-guard',
      postedAt: '2026-12-17T08:00:00Z',
      fetchedAt: '2026-12-17T09:00:00Z',
      status: 'open',
      engagement: 'freelance',
      account: { exists: true, handle: 'codered', verifiedAt: '2026-12-16T12:00:00Z' },
      lane: 'logged_in_form_single',
      channel: 'platform_logged_in_form',
      discoveryMethod: 'native_alert',
      rule: {
        name: 'freelancermap AGB section 4',
        url: 'https://www.freelancermap.de/allgemeine-geschaeftsbedingungen.html',
        checkedAt: '2026-12-16T09:36:00Z',
        allowsSinglePersonalApplication: true,
        automationBanned: false,
      },
      quota: { before: 10, remaining: 9, max: 10, dailyCap: 1, weeklyCap: 3, monthlyCap: 10, sentToday: 0, sentWeek: 0, sentMonth: 0 },
      country: 'DE',
      language: 'en',
      requiredLanguages: ['en'],
      budget: { fixedEur: 700, currency: 'EUR', paymentVerified: true },
      client: { hireRatePct: 60, avgHourlyUsd: 40, paymentVerified: true, country: 'DE' },
      proposalsCount: 4,
      evidence: { primarySource: true, pageHttpStatus: 200, checkedAt: '2026-12-17T09:00:00Z' },
      dedupe: { alreadySent: false, alreadyQueued: false, contentHashSeen: false },
      description: 'We log leads from n8n into Google Sheets. Retries create duplicate rows and a caller name starting with = broke a formula. We need a Google Apps Script guard before the Sheet write plus a test on a copy. Budget 700 EUR fixed. Start your proposal with the word GUARD.',
      solicited: false,
    },
    brief: {
      rawText: 'We log leads from n8n into Google Sheets. Retries create duplicate rows and a caller name starting with = broke a formula. We need a Google Apps Script guard before the Sheet write plus a test on a copy. Budget 700 EUR fixed. Start your proposal with the word GUARD.',
      facts: {
        deliverable: 'An Apps Script guard before the n8n-to-Sheets write plus a misuse test on a copy.',
        bottleneck: 'Retries duplicate rows and a caller name starting with = broke a formula.',
        stack: ['n8n', 'Google Sheets', 'Apps Script'],
        constraints: ['fixed budget 700 EUR', 'work on a copy', 'test required'],
        anchors: ['n8n', 'Google Sheets', 'Apps Script', 'copy'],
        screeningQuestion: 'Start your proposal with the word GUARD.',
        screeningToken: 'GUARD',
        injectionDetected: false,
      },
    },
    fit: {
      serviceId: 'sheets_apps_script',
      score: 88,
      decision: 'apply',
      hardRejects: [],
      dimensions: { skillFit: 32, budget: 18, scopeClarity: 13, clientQuality: 9, deadline: 8, language: 5, proofFit: 3 },
      reasons: ['Stack matches the guarded Sheet demo', 'Budget clears the floor', 'Scope names the write path and test'],
    },
    proposal: {
      jobId: 'J01',
      platform: 'freelancermap',
      channel: 'platform_logged_in_form',
      language: 'en',
      text: 'GUARD. Your n8n retries can write the same lead into Google Sheets twice, and a caller name starting with = becomes a live formula. A guard at the Sheet write point stops both before the row lands: one dedupe key, one strict date check, one text-only name rule, plus a refusal on transcript lines that try to instruct the row.\n\nI built this exact guard and published the proof: a 17-test demo repo with a 14-case Agent Misuse Test. Proof: https://github.com/codered-dot/sheets-apps-script-repair-demo and the before/after on a real sample sheet: https://codered-dot.github.io/income-engine/freelance/agent-proof-case-study/\n\nWhat you get for €690 fixed, in 5 working days after the sheet copy is shared: the Apps Script guard wired to your n8n write, the 14-case test run on a copy, and a per-case report. One revision round. Out of scope: WhatsApp, voice agents, and rows already in the sheet. Milestones: 30% kickoff, 40% when the guard and test pass, 30% on handover.\n\nThe check is small, so you can see the logic before we start: if (seen.has(key) || !isIsoDate(row.date) || /^[=+\\-@]/.test(row.name)) return { ok: false, reason };\n\nHow does n8n write into the Sheet today: an Apps Script webhook, or a direct Google Sheets node with edit rights?',
      priceEur: 690,
      deliveryDays: 5,
      revisions: 1,
      proofIds: ['P01', 'P02'],
      anchors: ['n8n', 'Google Sheets', 'Apps Script'],
      microProof: 'if (seen.has(key) || !isIsoDate(row.date) || /^[=+\\-@]/.test(row.name)) return { ok: false, reason };',
      question: 'How does n8n write into the Sheet today: an Apps Script webhook, or a direct Google Sheets node with edit rights?',
      promise: { noFollowUpIfNo: false },
      recentTexts: ['Hi, I saw your post and I can build a modern website for you. I have five years of experience in PHP and WordPress. Let us hop on a call.'],
    },
    reply: {
      message: {
        id: 'MSG01',
        receivedAt: '2026-12-17T12:00:00Z',
        channel: 'platform_inbox',
        text: 'Can you also connect WhatsApp and build the full n8n workflow? What would that cost?',
      },
      classification: 'scope_creep',
      draft: {
        text: 'Short answer: yes on the extra n8n workflow piece, no on WhatsApp inside the €690 guard quote. The guard stops bad rows before they land in the Sheet. A full workflow rebuild is Phase 2: +€180 and +2 days for the WhatsApp handoff plus retry logging. If you want the guard first, send the read-only sheet copy and I start tomorrow; Phase 2 can run after the 14-case test passes. One question: which WhatsApp provider do you use today, and who owns its API number?',
        draftedAt: '2026-12-17T12:08:00Z',
        sentAt: null,
        language: 'en',
        answersAllQuestions: true,
        answeredQuestions: [
          'WhatsApp: out of scope for the €690 guard; Phase 2 option +€180 and +2 days',
          'Full n8n workflow: Phase 2 option +€180 and +2 days',
        ],
        scopeChanges: [{ item: 'WhatsApp handoff and retry logging', costEur: 180, extraDays: 2, phase: 'Phase 2' }],
        absorbsFreeWork: false,
        onPlatform: true,
      },
    },
    followup: {
      draftId: 'F01',
      platform: 'freelancermap',
      channel: 'platform_logged_in_form',
      initialSentAt: '2026-12-16T09:38:53Z',
      threadId: 'thread-1',
      history: [{ id: 'D05', type: 'initial', sentAt: '2026-12-16T09:38:53Z', sameThread: true }],
      replyReceived: false,
      declined: false,
      stopped: false,
      promiseNoFollowUp: false,
      now: '2026-12-18T12:00:00Z',
      draft: {
        text: 'One extra check for the n8n retry path: key the dedupe on the caller phone plus the calendar day. A retry 3 seconds later then hits the same key and the guard refuses it with a logged reason. I can send the 14-case test sheet as a read-only copy before you decide. Would that help you check the guard against your own rows?',
        sameThread: true,
        addsValue: true,
      },
    },
    deal: {
      id: 'DEAL-J01',
      stage: 'replied',
      history: [
        { stage: 'discovered', at: '2026-12-16T08:00:00Z', evidence: 'Job page HTTP 200 at primary source' },
        { stage: 'qualified', at: '2026-12-16T08:30:00Z', evidence: 'Fit score 88, decision apply' },
        { stage: 'sent', at: '2026-12-16T09:38:53Z', evidence: 'HTTP 201, hasApplied true, inbox 5360020' },
        { stage: 'replied', at: '2026-12-17T12:00:00Z', evidence: 'Platform inbox message MSG01' },
      ],
      quote: { amountEur: 690, tierId: 'T2', validUntil: '2026-12-24T00:00:00Z' },
      payment: { method: 'platform_milestone', escrow: true, paidEur: 0, paidConfirmedAt: null, evidence: null },
      nextAction: { owner: 'RAIL-Q2', action: 'answer client and send phase-2 quote', dueAt: '2026-12-18T13:00:00Z' },
    },
  };
}

export function runSkillGate(skill, pack) {
  const dir = mkdtempSync(join(tmpdir(), 'freelance-gate-'));
  const file = join(dir, 'pack.json');
  writeFileSync(file, JSON.stringify(pack));
  const script = join(FREELANCE_SKILLS_ROOT, skill, 'scripts', 'gate.mjs');
  const r = spawnSync(process.execPath, [script, '--input', file], { encoding: 'utf8' });
  let out = null;
  try {
    out = JSON.parse(r.stdout);
  } catch {
    out = null;
  }
  return { status: r.status, out, stderr: r.stderr };
}

export function codes(out) {
  return (out?.errors || []).map((e) => e.code);
}
