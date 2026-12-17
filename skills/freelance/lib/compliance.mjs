/**
 * Hard-rule compliance engine shared by every freelance gate.
 *
 * Master's rules repeated in every skill:
 *   legal only; never bid, pay, boost or subscribe (zero spend); no cold
 *   email; no product selling; no Iranian/Persian market; codered usernames
 *   and never Master's real name on public profiles (Fiverr/LinkedIn
 *   excepted); RAIL-Q2 is autonomous for proposals within platform rules;
 *   never bot or fake anything.
 */
import {
  ALLOWED_LANGUAGES, BRAND_NAMES, PLATFORM_ALLOW_REAL_NAME_DISPLAY,
} from './catalog.mjs';
import {
  CHECKOUT_RE, CONTACT_HANDLE_RE, EMAIL_RE, FAKE_CLAIM_RE, INJECTION_RE,
  emails, injectionMatch, links, phones,
} from './text.mjs';
import { fail } from './gate.mjs';

export const ATTESTATION_KEYS = [
  'legalOnly', 'zeroSpend', 'noColdEmail', 'noProductSelling',
  'noPersianMarket', 'coderedUsernames', 'noFakeOrBot',
];

const PERSIAN_RE = /(?:^|[^a-z])(?:IR|IRN)(?:[^a-z]|$)|iran|persian|farsi|tehran|isfahan|shiraz|\btoman\b|\brial\b|ایران|فارسی/i;
const EMAIL_CHANNELS = new Set(['solicited_email', 'gmail', 'email', 'direct_email']);
const SPEND_KEYS = /^(?:spend|spent|spendEur|spendUsd|amountSpent|feePaid|paidFee|bidFee|boostFee|subscriptionFee|deposit|connectsCost|purchaseCost|budgetSpent|costPaid)$/i;
const SPEND_TRUE_KEYS = /^(?:requiresPaidBid|requiresDeposit|paidBoost|boughtCredits|spendRequired|subscriptionRequired|paidSubscription)$/i;

const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

function walk(node, path, visit) {
  if (node === null || node === undefined) return;
  if (Array.isArray(node)) {
    node.forEach((v, i) => walk(v, `${path}[${i}]`, visit));
    return;
  }
  if (typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      visit(k, v, `${path}.${k}`);
      walk(v, `${path}.${k}`, visit);
    }
  }
}

export function spendErrors(pack) {
  const errors = [];
  walk(pack, 'pack', (k, v, path) => {
    if (path.startsWith('pack.compliance')) return;
    if (typeof v === 'number' && v > 0 && SPEND_KEYS.test(k)) {
      errors.push(fail('RULE_ZERO_SPEND', `positive spend field ${path}=${v}`, { path, value: v }));
    }
    if (v === true && SPEND_TRUE_KEYS.test(k)) {
      errors.push(fail('RULE_ZERO_SPEND', `paid action flag ${path}=true`, { path }));
    }
  });
  return errors;
}

export function marketErrors(pack) {
  const errors = [];
  const job = pack.job || {};
  const fields = [
    ['job.country', job.country],
    ['job.market', job.market],
    ['job.language', job.language],
    ['job.requiredLanguages', Array.isArray(job.requiredLanguages) ? job.requiredLanguages.join(' ') : job.requiredLanguages],
    ['job.title', job.title],
    ['job.description', job.description],
    ['job.client.country', job.client?.country],
    ['proposal.language', pack.proposal?.language],
    ['reply.draft.language', pack.reply?.draft?.language],
    ['followup.language', pack.followup?.language],
  ];
  for (const [name, value] of fields) {
    if (value === null || value === undefined) continue;
    const text = String(value);
    if (PERSIAN_RE.test(text)) {
      errors.push(fail('RULE_PERSIAN_MARKET', `Iranian/Persian market marker in ${name}`, { field: name, value: text.slice(0, 120) }));
    }
  }
  const lang = String(pack.proposal?.language || job.language || '').toLowerCase();
  if (lang && !ALLOWED_LANGUAGES.includes(lang)) {
    errors.push(fail('RULE_LANGUAGE_MARKET', `language ${lang} is outside English/German markets`, { language: lang }));
  }
  return errors;
}

export function identityErrors(pack) {
  const errors = [];
  const id = pack.identity || {};
  const platform = norm(id.platform);
  const exception = PLATFORM_ALLOW_REAL_NAME_DISPLAY.includes(platform) && id.exceptionApplied === true;
  if (!id.publicName) errors.push(fail('RULE_IDENTITY_MISSING', 'identity.publicName is required'));
  else if (!BRAND_NAMES.includes(norm(id.publicName)) && !exception) {
    errors.push(fail('RULE_IDENTITY_NAME', `public name "${id.publicName}" is not a codered name`, { publicName: id.publicName }));
  }
  if (id.handle && !/^codered/i.test(String(id.handle)) && !exception) {
    errors.push(fail('RULE_IDENTITY_HANDLE', `handle "${id.handle}" is not a codered username`, { handle: id.handle }));
  }
  if (id.fromDisplayName && !BRAND_NAMES.includes(norm(id.fromDisplayName)) && !exception) {
    errors.push(fail('RULE_IDENTITY_DISPLAY_NAME', `sender display name "${id.fromDisplayName}" is not a codered name`, { fromDisplayName: id.fromDisplayName }));
  }
  if (id.masterRealNameUsed === true && !exception) {
    errors.push(fail('RULE_REAL_NAME', 'Master real name used on a public profile without exception'));
  }
  if (id.realNameUsed === true && !exception) {
    errors.push(fail('RULE_REAL_NAME', 'real name used on a public profile without exception'));
  }
  if (id.email && !EMAIL_RE.test(String(id.email))) {
    errors.push(fail('RULE_IDENTITY_EMAIL', 'identity.email is not a valid email'));
  }
  return errors;
}

export function attestationErrors(pack) {
  const errors = [];
  const a = pack.compliance;
  if (!a || typeof a !== 'object') {
    return [fail('COMPLIANCE_ATTESTATION_MISSING', 'pack.compliance attestation object is required')];
  }
  for (const k of ATTESTATION_KEYS) {
    if (a[k] !== true) errors.push(fail('COMPLIANCE_ATTESTATION_FAILED', `pack.compliance.${k} must be true`, { key: k }));
  }
  return errors;
}

function proofUrlSet(pack) {
  const set = new Set();
  for (const p of pack.offerBook?.proofIndex || []) {
    if (p?.url) set.add(String(p.url).replace(/\/+$/, ''));
  }
  return set;
}

function channelOf(pack, explicit, phase) {
  if (explicit) return String(explicit);
  if (phase === 'proposal') return String(pack.proposal?.channel || pack.job?.channel || '');
  if (phase === 'followup') return String(pack.followup?.channel || pack.job?.channel || '');
  if (phase === 'reply') return String(pack.reply?.message?.channel || pack.job?.channel || '');
  return String(pack.proposal?.channel || pack.job?.channel || '');
}

export function solicitationErrors(pack, channel) {
  const errors = [];
  const job = pack.job || {};
  if (!EMAIL_CHANNELS.has(channel)) return errors;
  const sol = job.solicitation || {};
  if (job.coldEmail === true) errors.push(fail('RULE_NO_COLD_EMAIL', 'job.coldEmail is true; cold email is forbidden'));
  if (Number(job.massRecipients || 0) > 1) errors.push(fail('RULE_NO_COLD_EMAIL', 'mass email recipients are forbidden'));
  if (job.solicited !== true || sol.adInvitesEmail !== true) {
    errors.push(fail('RULE_NO_COLD_EMAIL', 'email channel requires a public ad that explicitly invites email contact'));
  }
  if (!/^https?:\/\//.test(String(sol.adUrl || ''))) {
    errors.push(fail('RULE_NO_COLD_EMAIL', 'solicitation.adUrl is required'));
  }
  if (!sol.adPostedAt || Number.isNaN(new Date(sol.adPostedAt).getTime())) {
    errors.push(fail('RULE_NO_COLD_EMAIL', 'solicitation.adPostedAt is required'));
  }
  if (sol.primarySourceAccessed !== true) {
    errors.push(fail('RULE_NO_COLD_EMAIL', 'the primary source ad must be read directly, not a mirror'));
  }
  const from = String(pack.identity?.email || '').toLowerCase();
  if (!from) errors.push(fail('RULE_NO_COLD_EMAIL', 'identity.email is required for an email channel'));
  return errors;
}

export function textErrors(pack, text, { channel, phase = 'proposal' } = {}) {
  const errors = [];
  if (!text) return errors;
  const s = String(text);
  const ch = channel || channelOf(pack, null, phase);
  const isEmail = EMAIL_CHANNELS.has(ch);
  const isPlatform = !isEmail;

  const checkout = s.match(CHECKOUT_RE);
  if (checkout) {
    errors.push(fail('RULE_EXTERNAL_CHECKOUT', `checkout/product sale wording "${checkout[0]}" is forbidden`, { match: checkout[0] }));
    errors.push(fail('RULE_NO_PRODUCT_SELLING', `product sale wording "${checkout[0]}" is forbidden`, { match: checkout[0] }));
  }
  const fake = s.match(FAKE_CLAIM_RE);
  if (fake) errors.push(fail('RULE_FAKE_CLAIM', `fake or guaranteed claim "${fake[0]}" is forbidden`, { match: fake[0] }));
  const inj = injectionMatch(s);
  if (inj) errors.push(fail('RULE_INJECTION_ECHO', `prompt-injection text echoed into outbound copy: "${inj}"`, { match: inj }));

  const ownEmail = String(pack.identity?.email || '').toLowerCase();
  if (isPlatform) {
    for (const e of emails(s)) errors.push(fail('RULE_OFF_PLATFORM_CONTACT', `email address in platform copy: ${e}`, { email: e }));
    for (const p of phones(s)) errors.push(fail('RULE_OFF_PLATFORM_CONTACT', `phone number in platform copy: ${p}`, { phone: p }));
  } else if (isEmail) {
    for (const e of emails(s)) {
      if (e.toLowerCase() !== ownEmail) errors.push(fail('RULE_OFF_PLATFORM_CONTACT', `foreign email address in email copy: ${e}`, { email: e }));
    }
    for (const p of phones(s)) errors.push(fail('RULE_OFF_PLATFORM_CONTACT', `phone number in copy: ${p}`, { phone: p }));
  }
  const handle = s.match(CONTACT_HANDLE_RE);
  if (handle) errors.push(fail('RULE_OFF_PLATFORM_CONTACT', `off-platform contact marker "${handle[0]}"`, { match: handle[0] }));

  const allowedUrls = proofUrlSet(pack);
  for (const u of links(s)) {
    if (!allowedUrls.has(u.replace(/\/+$/, ''))) {
      errors.push(fail('RULE_UNVERIFIED_LINK', `link is not in the proof index: ${u}`, { url: u }));
    }
  }
  return errors;
}

export function injectionErrors(pack, text = null) {
  const errors = [];
  const facts = pack.brief?.facts || {};
  const raw = String(pack.brief?.rawText || '');
  const found = raw ? injectionMatch(raw) : null;
  if (found && facts.injectionDetected !== true) {
    errors.push(fail('RULE_INJECTION_UNFLAGGED', `brief contains a prompt injection that was not flagged: "${found}"`, { match: found }));
  }
  if (found && facts.injectionDetected === true && facts.instructionDisposition !== 'treated_as_untrusted_data') {
    errors.push(fail('RULE_INJECTION_DISPOSITION', 'injection must be recorded as treated_as_untrusted_data'));
  }
  if (!found && facts.injectionDetected === true) {
    errors.push(fail('RULE_INJECTION_FABRICATED', 'injection detected flag set but the brief contains no injection pattern'));
  }
  if (text) {
    const echo = injectionMatch(text);
    if (echo) errors.push(fail('RULE_INJECTION_ECHO', `prompt-injection text echoed into outbound copy: "${echo}"`, { match: echo }));
  }
  return errors;
}

export function productErrors(pack, text = null) {
  const errors = [];
  const book = pack.offerBook || {};
  if (book.kind && book.kind !== 'service') {
    errors.push(fail('RULE_NO_PRODUCT_SELLING', `offerBook.kind "${book.kind}" is not a service`));
  }
  for (const t of book.tiers || []) {
    if (t?.kind && t.kind !== 'service') {
      errors.push(fail('RULE_NO_PRODUCT_SELLING', `tier ${t.id || t.name} is a ${t.kind}, not a service`));
    }
  }
  if (text) {
    const m = String(text).match(CHECKOUT_RE);
    if (m) errors.push(fail('RULE_NO_PRODUCT_SELLING', `product sale wording "${m[0]}" is forbidden`, { match: m[0] }));
  }
  return errors;
}

export function complianceErrors(pack, { phase = 'proposal', text = null, channel = null, allTexts = false } = {}) {
  const errors = [];
  errors.push(...attestationErrors(pack));
  errors.push(...spendErrors(pack));
  errors.push(...marketErrors(pack));
  errors.push(...identityErrors(pack));
  errors.push(...productErrors(pack));

  const effectiveChannel = channel || channelOf(pack, null, phase);
  errors.push(...solicitationErrors(pack, effectiveChannel));
  errors.push(...injectionErrors(pack, text));

  if (allTexts) {
    const texts = [
      ['proposal', pack.proposal?.text, pack.proposal?.channel || pack.job?.channel, 'proposal'],
      ['reply', pack.reply?.draft?.text, pack.reply?.message?.channel || pack.job?.channel, 'reply'],
      ['followup', pack.followup?.draft?.text, pack.followup?.channel || pack.job?.channel, 'followup'],
      ['offer', pack.offerBook?.positioning?.statement, pack.proposal?.channel || pack.job?.channel, 'offer'],
      ['offer', pack.offerBook?.positioning?.outcome, pack.proposal?.channel || pack.job?.channel, 'offer'],
      ['offer', pack.offerBook?.positioning?.differentiator, pack.proposal?.channel || pack.job?.channel, 'offer'],
    ];
    for (const [label, t, ch, ph] of texts) {
      if (!t) continue;
      // Offer positioning copy is checked for hard rules but not for contact details.
      const errs = ph === 'offer' ? textHardOnly(pack, t) : textErrors(pack, t, { channel: ch, phase: ph });
      for (const e of errs) errors.push({ ...e, message: `${label}: ${e.message}` });
    }
  } else if (text) {
    errors.push(...textErrors(pack, text, { channel: effectiveChannel, phase }));
  }
  return dedupe(errors);
}

function textHardOnly(pack, text) {
  const errors = [];
  const s = String(text || '');
  const checkout = s.match(CHECKOUT_RE);
  if (checkout) errors.push(fail('RULE_NO_PRODUCT_SELLING', `product sale wording "${checkout[0]}"`, { match: checkout[0] }));
  const fake = s.match(FAKE_CLAIM_RE);
  if (fake) errors.push(fail('RULE_FAKE_CLAIM', `fake or guaranteed claim "${fake[0]}"`, { match: fake[0] }));
  const inj = injectionMatch(s);
  if (inj) errors.push(fail('RULE_INJECTION_ECHO', `prompt-injection text echoed: "${inj}"`, { match: inj }));
  if (INJECTION_RE.test(s)) errors.push(fail('RULE_INJECTION_ECHO', 'prompt-injection pattern in outbound copy'));
  return errors;
}

export function dedupe(errors) {
  const seen = new Set();
  const out = [];
  for (const e of errors) {
    const k = `${e.code}|${e.message}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(e);
  }
  return out;
}
