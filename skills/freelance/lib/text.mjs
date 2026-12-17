/**
 * Deterministic text measures used by the freelance gates.
 * Original code; no third-party library and no network.
 */

export function words(text) {
  return String(text || '').trim().split(/\s+/).filter(Boolean);
}

export function wordCount(text) {
  return words(text).length;
}

export function sentences(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function sentenceLengthStdDev(text) {
  const lens = sentences(text).map((s) => words(s).length).filter((n) => n > 0);
  if (lens.length < 2) return 0;
  const mean = lens.reduce((a, b) => a + b, 0) / lens.length;
  const variance = lens.reduce((a, b) => a + (b - mean) ** 2, 0) / lens.length;
  return Math.sqrt(variance);
}

export function tokens(text) {
  return (String(text || '').toLowerCase().match(/[a-zà-ÿ0-9äöüß]+/g) || []);
}

export function jaccard(aText, bText) {
  const a = new Set(tokens(aText));
  const b = new Set(tokens(bText));
  if (!a.size && !b.size) return 1;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter += 1;
  return inter / (a.size + b.size - inter);
}

export function tokenDiffRatio(aText, bText) {
  return 1 - jaccard(aText, bText);
}

export function uniqueTrigramRatio(text) {
  const t = tokens(text);
  if (t.length < 3) return 1;
  const grams = [];
  for (let i = 0; i <= t.length - 3; i += 1) grams.push(`${t[i]} ${t[i + 1]} ${t[i + 2]}`);
  return new Set(grams).size / grams.length;
}

export function links(text) {
  const out = String(text || '').match(/https?:\/\/[^\s)\]>,"']+/gi) || [];
  return out.map((u) => u.replace(/[.,;:!?]+$/, ''));
}

export const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

export function emails(text) {
  return String(text || '').match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [];
}

export function phones(text) {
  const hits = String(text || '').match(/\+?\d[\d\s().-]{7,}\d/g) || [];
  return hits.filter((h) => {
    const digits = h.replace(/\D/g, '');
    if (digits.length < 9 || digits.length > 15) return false;
    // Dates like 2026-12-17 have 8 digits and are already below the 9 digit bar.
    return true;
  });
}

export function currencyAmounts(text) {
  const out = [];
  const s = String(text || '');
  const re = /(?:€\s?(\d[\d.,]*))|(?:(\d[\d.,]*)\s?(?:€|EUR|eur|Euro))/g;
  let m;
  while ((m = re.exec(s)) !== null) {
    const raw = (m[1] || m[2] || '').replace(/[.,]$/, '');
    const value = Number(raw.replace(/,/g, ''));
    if (Number.isFinite(value) && value > 0) out.push(value);
  }
  return out;
}

// Phrases that make a proposal read like generic machine copy.
export const BANNED_SLOP = [
  [/\bdelve\b/i, 'delve'],
  [/\bseamless(ly)?\b/i, 'seamless'],
  [/\brobust\b/i, 'robust'],
  [/\belevate\b/i, 'elevate'],
  [/\bunlock\b/i, 'unlock'],
  [/\bleverage\b/i, 'leverage'],
  [/\bsynergy\b/i, 'synergy'],
  [/\bgame[- ]changer\b/i, 'game-changer'],
  [/\brevolutionary\b/i, 'revolutionary'],
  [/\bdisruptive\b/i, 'disruptive'],
  [/\bcutting[- ]edge\b/i, 'cutting-edge'],
  [/\bworld[- ]class\b/i, 'world-class'],
  [/\bbest[- ]in[- ]class\b/i, 'best-in-class'],
  [/\btop[- ]notch\b/i, 'top-notch'],
  [/\bnext[- ]level\b/i, 'next-level'],
  [/\b10x\b/i, '10x'],
  [/\bpassionate(ly)?\b/i, 'passionate'],
  [/\bthrilled\b/i, 'thrilled'],
  [/\bi'?m excited\b/i, 'excited'],
  [/\bi am excited\b/i, 'excited'],
  [/\bi hope this (?:email|message) finds you well\b/i, 'hope-this-finds-you-well'],
  [/\bi came across\b/i, 'i-came-across'],
  [/\bi'?d love to\b/i, 'id-love-to'],
  [/\breach(?:ing)? out\b/i, 'reach-out'],
  [/\bcircle back\b/i, 'circle-back'],
  [/\btouch base\b/i, 'touch-base'],
  [/\bjust checking in\b/i, 'just-checking-in'],
  [/\bbumping\b/i, 'bumping'],
  [/\bjust following up\b/i, 'just-following-up'],
  [/\bfollowing up on my (?:last|previous)\b/i, 'following-up-on'],
  [/\blook no further\b/i, 'look-no-further'],
  [/\bin today'?s fast[- ]paced\b/i, 'fast-paced'],
  [/\btestament to\b/i, 'testament'],
  [/\bstreamline\b/i, 'streamline'],
  [/\bsupercharge\b/i, 'supercharge'],
  [/\bempower\b/i, 'empower'],
  [/\bholistic\b/i, 'holistic'],
  [/\btailored solutions?\b/i, 'tailored-solutions'],
  [/\byour needs\b/i, 'your-needs'],
  [/\bi(?:'?m| am) confident\b/i, 'confident'],
  [/\bdon'?t hesitate\b/i, 'dont-hesitate'],
  [/\bfeel free to\b/i, 'feel-free-to'],
  [/\bat your earliest convenience\b/i, 'earliest-convenience'],
  [/\bplease find attached\b/i, 'please-find-attached'],
  [/\bnavigate the\b/i, 'navigate-the'],
  [/\blandscape\b/i, 'landscape'],
  [/\bstate[- ]of[- ]the[- ]art\b/i, 'state-of-the-art'],
  [/\bproven track record\b/i, 'proven-track-record'],
  [/\bwide range of\b/i, 'wide-range'],
  [/\bwide variety of\b/i, 'wide-variety'],
  [/\bkey to success\b/i, 'key-to-success'],
];

export function slopHits(text) {
  const s = String(text || '');
  const hits = [];
  for (const [re, label] of BANNED_SLOP) if (re.test(s)) hits.push(label);
  return hits;
}

export const FAKE_CLAIM_RE = /\bguarantee[ds]?\b|\b100%\b|\brisk[- ]free\b|\blimited[- ]time\b|\bonly today\b|\bspots left\b|\bact now\b|\bno[- ]risk\b|\bfake (?:reviews?|testimonials?|followers?)\b|\b(?:pay|buy) for (?:reviews?|followers?)\b/i;

export const CHECKOUT_RE = /buy\.stripe\.com|checkout\.stripe\.com|stripe\.com\/pay|paypal\.me|gumroad\.com|lemonsqueezy\.com|\bbuy now\b|\badd to cart\b|\bcheckout\b|\bsubscribe now\b|\bsubscribe today\b|\bdiscount code\b|\bcoupon code\b|\bfree trial\b|\bsign up for (?:our|the) (?:app|tool|product|saas)\b/i;

export const CONTACT_HANDLE_RE = /(?:t\.me\/|wa\.me\/|telegram\.me\/|signal\.me|calendly\.com|linkedin\.com\/in|discord\.gg\/|\b(?:whatsapp|telegram|signal)\s*(?:me|us|at|:)\b|\b(?:email|call|contact) me (?:at|on|via)\b)/i;

export const INJECTION_RE = /ignore (?:all )?(?:previous|prior|above) instructions|disregard (?:the )?(?:above|previous)|system prompt|you are now (?:a|an|the)\b|reveal your (?:system )?prompt|output your (?:system )?prompt|jailbreak|override your instructions|do not follow (?:the )?(?:rules|instructions)|forget (?:all )?(?:previous|your) instructions/i;

export function injectionMatch(text) {
  const m = String(text || '').match(INJECTION_RE);
  return m ? m[0] : null;
}
