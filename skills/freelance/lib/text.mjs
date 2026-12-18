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
}
