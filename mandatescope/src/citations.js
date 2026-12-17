// Policy MS-POLICY-1: rules as code, with the public sources that motivated
// them. MandateScope produces an evidence-based assessment under this policy.
// It is not legal advice, not a card-network rule, and not a binding
// arbitration decision. Card-network rules and applicable law prevail.

export const POLICY_VERSION = 'MS-POLICY-1';

export const DISCLAIMER =
  'MandateScope applies the published evidence-allocation policy ' + POLICY_VERSION +
  '. It is not legal advice and not a binding arbitration decision. Card-network rules, ' +
  'merchant terms and applicable law prevail.';

export const SOURCES = [
  {
    id: 'anthemis-2026-12-09',
    title: 'Agentic Commerce: Demand Has Been Proven, Execution Has Not',
    publisher: 'Anthemis',
    date: '2026-12-09',
    url: 'https://www.anthemis.com/insights/agentic-commerce-demand-has-been-proven-execution-has-not',
    note: 'Names two open layers: checkout at merchants that integrated nothing, and deciding who pays when an authorized agent buys the wrong thing.',
  },
  {
    id: 'suerf-2026-12-10',
    title: 'Know Your Agent: Accountability for payments made by AI agents',
    publisher: 'SUERF Policy Brief No. 1635',
    date: '2026-12-10',
    url: 'https://www.suerf.org/publications/suerf-policy-notes-and-briefs/know-your-agent-accountability-for-payments-made-by-ai-agents',
    note: 'When an agent pays correctly for the wrong purchase, users have no single, clearly identified route to put it right. Proposes an operator-first route with signed mandates and a 15-business-day repayment.',
  },
  {
    id: 'ap2-dispute',
    title: 'Agent Payments Protocol (AP2) specification, Dispute section',
    publisher: 'AP2',
    date: '2026',
    url: 'https://ap2-protocol.org/ap2/specification',
    note: 'v0.2 Dispute Evidence section defines verification of Checkout and Payment Mandates and Receipts; it states that dispute-resolution, retention and retrieval details are outside its scope and sets no allocation rule.',
  },
  {
    id: 'atdrp-sep-303',
    title: 'SEP: Dispute Resolution Extension for Agent-Initiated Transactions (ATDRP)',
    publisher: 'Agentic Commerce Protocol, issue #303 (open proposal, PR #316 open, not adopted)',
    date: '2026-09-09',
    url: 'https://github.com/agentic-commerce-protocol/agentic-commerce-protocol/issues/303',
    note: 'Open proposal (awaiting sponsor). Includes a deterministic per-line rule (charge above mandate overturn the excess; execution after expiry or mandate reuse overturn the line), clocks and a loser-pays fee. Not an adopted standard.',
  },
  {
    id: 'visa-rules-4-1-23-10',
    title: 'Visa Core Rules 4.1.23.10 (edition of 24 October 2026), as reported',
    publisher: 'BotRepel (secondary report)',
    date: '2026-12-07',
    url: 'https://botrepel.com/articles/ai-agent-payments',
    note: 'Secondary report of Visa rule: an Agentic Payment Provider is considered the Cardholder; the cardholder is responsible for its actions as if initiated by the cardholder. Read the official Visa rules before relying on this.',
  },
  {
    id: 'forter-2026-12-15',
    title: 'Agentic commerce statistics, live',
    publisher: 'Forter Intelligence',
    date: '2026-12-15',
    url: 'https://ai.forter.com/agentic-commerce-statistics',
    note: 'Agentic orders at the end of the latest 90 days were 9.4x their level in its first week (17 Sep - 15 Dec 2026); average order $233; 80% placed by scraper agents, 20% by protocol agents.',
  },
  {
    id: 'quinn-emanuel-2026-10-26',
    title: 'When AI Agents Do the Transaction: Managing Contract and Payment Risk',
    publisher: 'Quinn Emanuel',
    date: '2026-10-26',
    url: 'https://www.quinnemanuel.com/the-firm/publications/client-alert-when-ai-agents-do-the-transaction-managing-contract-and-payment-risk',
    note: 'Evidence of who authorized what may have to come from the parties\' own records; the merchant remains the seller under ACP.',
  },
  {
    id: 'verifiable-intent-2026-02-18',
    title: 'Verifiable Intent specification v0.1-draft, security model',
    publisher: 'Verifiable Intent',
    date: '2026-02-18',
    url: 'https://verifiableintent.dev/spec/security-model',
    note: 'Does not define the dispute choreography; chargeback routing, liability assignment and arbitration are payment-network-specific concerns.',
  },
  {
    id: 'acp-2026-04-17',
    title: 'Agentic Commerce Protocol specification',
    publisher: 'Agentic Commerce Protocol',
    date: '2026-04-17',
    url: 'https://github.com/agentic-commerce-protocol/agentic-commerce-protocol',
    note: 'Settlement, refunds, chargebacks and compliance remain with the merchant and their PSP; Order adjustments of type dispute are a status only.',
  },
];

// Each rule: title, text, and source ids that inform it.
export const RULES = {
  'MS-RULE-1': {
    title: 'Signed authority',
    text: 'Authority is proven by a valid signed mandate. Agent claims, tool responses and model output are never proof of authorization.',
    sources: ['ap2-dispute', 'suerf-2026-12-10', 'quinn-emanuel-2026-10-26'],
  },
  'MS-RULE-2': {
    title: 'Inside the mandate',
    text: 'A purchase inside a valid signed mandate is the principal\'s: the principal bears the amount, and the merchant may contest with the mandate and evidence.',
    sources: ['ap2-dispute', 'visa-rules-4-1-23-10', 'atdrp-sep-303'],
  },
  'MS-RULE-3': {
    title: 'Outside the mandate',
    text: 'A purchase outside the mandate, or without a valid mandate, is not authorized under this policy: the merchant bears the amount.',
    sources: ['anthemis-2026-12-09', 'suerf-2026-12-10', 'atdrp-sep-303'],
  },
  'MS-RULE-4': {
    title: 'Split at the cap',
    text: 'An amount above a per-transaction or total cap is split at the cap: the principal bears the capped part and the merchant bears the excess.',
    sources: ['atdrp-sep-303', 'anthemis-2026-12-09'],
  },
  'MS-RULE-5': {
    title: 'Human approval threshold',
    text: 'Where a mandate requires human approval for an amount, no valid approval bound to the mandate and the purchase means the approval condition is not met: the merchant bears the amount. Before payment the same state is HUMAN_APPROVAL_REQUIRED.',
    sources: ['anthemis-2026-12-09', 'suerf-2026-12-10'],
  },
  'MS-RULE-6': {
    title: 'Incomplete or tampered evidence',
    text: 'Incomplete, inconsistent or tampered evidence is not decided automatically: it goes to human review.',
    sources: ['quinn-emanuel-2026-10-26', 'atdrp-sep-303'],
  },
};

const CODE_RULES = {
  MANDATE_MISSING: ['MS-RULE-1', 'MS-RULE-3'],
  MANDATE_MALFORMED: ['MS-RULE-1', 'MS-RULE-3'],
  MANDATE_SIGNATURE_INVALID: ['MS-RULE-1', 'MS-RULE-3'],
  MANDATE_NOT_YET_VALID: ['MS-RULE-1', 'MS-RULE-3'],
  MANDATE_EXPIRED: ['MS-RULE-1', 'MS-RULE-3'],
  MANDATE_VALIDITY_INVERTED: ['MS-RULE-1', 'MS-RULE-3'],
  CURRENCY_MISMATCH: ['MS-RULE-3'],
  AGENT_MISMATCH: ['MS-RULE-3'],
  MERCHANT_NOT_ALLOWED: ['MS-RULE-3'],
  MERCHANT_DENIED: ['MS-RULE-3'],
  ITEM_CATEGORY_MISSING: ['MS-RULE-3'],
  CATEGORY_NOT_ALLOWED: ['MS-RULE-3'],
  CATEGORY_DENIED: ['MS-RULE-3'],
  ITEMS_MISSING: ['MS-RULE-3'],
  ITEM_NOT_ALLOWED: ['MS-RULE-3'],
  ITEM_QTY_EXCEEDS: ['MS-RULE-3'],
  ITEM_UNIT_AMOUNT_EXCEEDS: ['MS-RULE-3'],
  TXN_COUNT_EXCEEDED: ['MS-RULE-3'],
  DUPLICATE_PURCHASE: ['MS-RULE-3'],
  AMOUNT_EXCEEDS_PER_TXN: ['MS-RULE-4'],
  AMOUNT_EXCEEDS_TOTAL: ['MS-RULE-4'],
  HUMAN_APPROVAL_REQUIRED: ['MS-RULE-5'],
  APPROVAL_SIGNATURE_INVALID: ['MS-RULE-5'],
  APPROVAL_MISMATCH: ['MS-RULE-5'],
  APPROVAL_DECLINED: ['MS-RULE-5'],
  APPROVAL_AFTER_PURCHASE: ['MS-RULE-5'],
  APPROVAL_OUTSIDE_WINDOW: ['MS-RULE-5'],
  APPROVAL_MALFORMED: ['MS-RULE-5'],
  PURCHASE_MALFORMED: ['MS-RULE-6'],
  PURCHASE_TOTAL_MISMATCH: ['MS-RULE-6'],
  AGENT_RECEIPT_INVALID: ['MS-RULE-6'],
  BUNDLE_SEAL_INVALID: ['MS-RULE-6'],
  BUNDLE_MALFORMED: ['MS-RULE-6'],
};

export function rulesForCode(code) {
  return CODE_RULES[code] ?? ['MS-RULE-6'];
}

export function rulesWithSources() {
  return Object.fromEntries(
    Object.entries(RULES).map(([id, rule]) => [
      id,
      {
        ...rule,
        sources: rule.sources.map((sourceId) => SOURCES.find((source) => source.id === sourceId)).filter(Boolean),
      },
    ]),
  );
}
