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
}
