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

export const RESTRICTED_ISO_CODES = new Set([
  'ir',
  'irn',
  'fa',
  'fa-ir',
  'pes',
  'prs'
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
  const items = Array.isArray(fields) ? fields : [fields];
  const hits = [];
  for (const item of items) {
    if (item === undefined || item === null) continue;
    const norm = normalizeText(String(item)).trim();
    if (!norm) continue;
    if (RESTRICTED_ISO_CODES.has(norm.toLowerCase())) {
      hits.push(norm);
      continue;
    }
    for (const rx of RESTRICTED_MARKET_PATTERNS) {
      const m = norm.match(rx);
      if (m) hits.push(m[0]);
    }
  }
  return [...new Set(hits)];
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
}
