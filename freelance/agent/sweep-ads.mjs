#!/usr/bin/env node
// Public ad sweep: every new client ad in the last 7 days that states a budget
// and invites a contact channel, ranked by fit for the service offers.
// Sources are public pages/APIs read-only. No login, no posting, no scraping
// behind bot walls: a blocked source is reported, never bypassed.
// Output: freelance/ads/latest.json (no private data).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

export const SWEEP_SCHEMA = 'income-engine/ad-sweep-v1';
export const SWEEP_DAYS = 7;
export const UA = 'CodeRedIncomeEngine/1.0 (public ad sweep; github.com/codered-dot/income-engine)';
const DAY_MS = 86400000;

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const EXCLUDED_EMAIL_RE = /^(?:privacy|dpo|dataprotection|gdpr|abuse|security|legal|press|unsubscribe|noreply|no-reply|accommodations?|accessibility|applicantsupport|talent|careers|recruiting)@|^accommodations-/i;
const EUR_RATE = { USD: 0.92, EUR: 1, GBP: 1.17, CAD: 0.67, AUD: 0.61, INR: 0.011, BRL: 0.16 };

export function decodeEntities(value) {
  return String(value || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

export function cleanText(html) {
  return decodeEntities(String(html || '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|br)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+/g, ' ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

export function toIso(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function extractEmails(text) {
  const found = String(text || '').match(EMAIL_RE) || [];
  const clean = found.map((e) => e.replace(/^[.'"]+|[.'",;:]+$/g, '').toLowerCase()).filter((e) => !EXCLUDED_EMAIL_RE.test(e));
  return [...new Set(clean)];
}

export function extractBudget(text) {
  const t = cleanText(text);
  if (/\b(revenue[- ]shar\w*|commission[- ]only|equity[- ]only|unpaid|pro bono|no budget)\b/i.test(t)) {
    return { stated: false, note: 'no fixed budget wording' };
  }
  const re = /(US\$|USD|\$|EUR|€|GBP|£|CAD|C\$|AUD|A\$|INR|₹)\s?(\d[\d,]*(?:\.\d+)?)\s?(k\b)?/gi;
  const found = [];
  let m;
  while ((m = re.exec(t))) {
    let n = Number(m[2].replace(/,/g, ''));
    if (!Number.isFinite(n)) continue;
    if (m[3]) n *= 1000;
    const cur = /^(US\$|USD|\$)$/i.test(m[1]) ? 'USD' : /^(EUR|€)$/i.test(m[1]) ? 'EUR' : /^(GBP|£)$/i.test(m[1]) ? 'GBP' : /^(CAD|C\$)$/i.test(m[1]) ? 'CAD' : /^(AUD|A\$)$/i.test(m[1]) ? 'AUD' : 'INR';
    const before = t.slice(Math.max(0, m.index - 6), m.index);
    let currency = cur;
    if (cur === 'USD' && /\bCAD\s*$/i.test(before)) currency = 'CAD';
    if (cur === 'USD' && /\bAUD\s*$/i.test(before)) currency = 'AUD';
    if (cur === 'USD' && /\bR\s*$/i.test(before)) currency = 'BRL';
    found.push({ cur: currency, n, raw: m[0].trim(), index: m.index, length: m[0].length });
  }
  if (!found.length) {
    if (/\b(fixed[- ]price|budget|hourly|per project|per hour|rate|stipend)\b/i.test(t)) {
      return { stated: false, note: 'budget words without a number' };
    }
    return { stated: false };
  }
  const first = found[0];
  const second = found.slice(1).find((x) => x.cur === first.cur && x.index - (first.index + first.length) < 30);
  const min = second ? Math.min(first.n, second.n) : first.n;
  const max = second ? Math.max(first.n, second.n) : first.n;
  const hourly = /\b(\/hr|per hour|hourly|an hour)\b/i.test(t);
  const salary = !hourly && /\b(salary|per month|monthly|\/mo|per year|annual|annually|\/yr|per annum)\b/i.test(t);
  const rawEnd = second ? second.index + second.length : first.index + first.length;
  return {
    stated: true,
    currency: first.cur,
    min,
    max,
    basis: hourly ? 'hourly' : salary ? 'salary_or_monthly' : 'fixed',
    raw: t.slice(first.index, rawEnd).replace(/\s+/g, ' ').slice(0, 80).trim()
  };
}

export function extractContact(text, applyUrl) {
  const t = cleanText(text);
  const emails = extractEmails(t);
  if (emails.length) {
    const at = t.toLowerCase().indexOf(emails[0]);
    return { channel: 'email', email: emails[0], url: applyUrl || null, raw: t.slice(Math.max(0, at - 40), at + emails[0].length + 20).replace(/\s+/g, ' ').trim().slice(0, 120) };
  }
  if (/\b(dm me|direct message|message me|send me a (?:dm|message|pm)|pm me|private message)\b/i.test(t)) {
    return { channel: 'forum_dm', email: null, url: applyUrl || null, raw: 'direct message invited' };
  }
  if (/\b(application form|apply (?:here|now|via|at|online)|fill (?:out|in) the form|apply link|apply through)\b/i.test(t)) {
    return { channel: 'application_form', email: null, url: applyUrl || null, raw: 'application form/link invited' };
  }
  if (applyUrl) return { channel: 'apply_link', email: null, url: applyUrl, raw: 'apply via ad link' };
  return { channel: 'none', email: null, url: null, raw: null };
}

export function detectProviderAd(title, text) {
  const titleText = String(title || '').trim();
  const t = `${titleText}\n${text || ''}`;
  // Monthly HN freelancer threads use "SEEKING WORK" for providers and
  // "SEEKING FREELANCER" for clients.
  if (/^\s*(?:\*|-)?\s*seeking\s+work\b/i.test(titleText)) return true;
  if (/\[?\bfor hire\b\]?|\boffer(?:ing)? help\b|\bavailable for (?:work|projects|hire)\b|\bhire me\b/i.test(titleText)) return true;
  if (/\[(?:for hire|offering|offer|available)\]/i.test(t)) return true;
  if (/^(?:\[?(?:hiring|we are hiring|looking for|need(?:ed)?)\b)/i.test(titleText)) return false;
  const client = /\b(?:we|i)(?:'re| are| am)? looking for\b|\blooking to hire\b|\b(?:we|i) need\b|\bneed (?:an?|some|help|someone)\b|\bhiring\b|\bseeking (?:a|an) (?:freelanc|developer|expert|specialist|agency|consultant)/i;
  if (client.test(titleText)) return false;
  // One-person practices and "I reconcile/audit/build..." posts are providers
  // selling their own service, not clients buying one.
  if (/\b(?:one-person|one-man|one-woman|solo|independent)\b[^.\n]{0,50}\b(?:practice|consultancy|studio|agency|freelance)\b/i.test(t)) return true;
  const provider = /\b(?:i|we) (?:build|design|help|run|automate|fix|deliver|lead|own) (?:[a-z0-9 &+.-]{0,40}(?:builds?|workflows?|automations?|systems?|software|at|business|agency|studio|clients?))?\b|\bi (?:reconcile|audit|review)\b|\bi can (?:build|fix|help|check|design|automate|set ?up|deploy|integrate)\b|\bservices offered\b|\b(?:i(?:'m| am)|we(?:'re| are)) (?:offering|available)\b|\bavailable for (?:work|projects|freelance|small|paid)\b|\bmy services\b|\bour services\b|\bhire me\b|\bfreelancer based\b|\b(?:automation|web|make\.com|n8n) (?:studio|agency)\b|\bi(?:'m| am) (?:a|an) (?:freelance|make|n8n|automation|web|python|data|systems|solutions|software|ai)?\s*(?:architect|consultant|developer|engineer|designer|expert|specialist|builder|freelancer)\b|\bwhat i (?:do|build|offer) differently\b|\bsmall fixed[- ]scope builds?\b|\bproof recording before you pay\b/i;
  return provider.test(t);
}

export function contactBucket(contactChannel) {
  if (contactChannel === 'apply_link' || contactChannel === 'application_form') return 'apply_link';
  if (contactChannel === 'forum_dm' || contactChannel === 'platform_dm' || contactChannel === 'platform_comment') return 'platform_reply';
  if (contactChannel === 'email') return 'invited_email';
  if (contactChannel === 'none') return 'cold_email';
  return 'other';
}

export function detectEmployment(title, text, budget) {
  if (budget && budget.stated && budget.basis === 'salary_or_monthly') return true;
  return /\b(full[- ]time|permanent|w-?2|employee|on-?site|hybrid|401\(k\)|health insurance|willing to relocate|annual salary|salary range|benefits)\b/i.test(`${title || ''}\n${text || ''}`);
}

const FAMILIES = [
  {
    id: 'sheet_guard',
    label: 'Agent-Proof Sheet / spreadsheet guard (Rescue €290, core €690)',
    strong: /google sheets?|google apps script|apps script|spreadsheet|\bairtable\b|\bexcel\b/i,
    test: /google sheets?|google apps script|apps script|spreadsheet|google workspace|google forms?|\bairtable\b|\bexcel\b|\bcsv\b|dedup\w*|duplicate (?:rows?|entries|leads)|data validation|formulas?\b|reporting dashboard/i
  },
  {
    id: 'ai_readiness',
    label: 'AI-readiness / llms.txt / GEO (audit from €290)',
    strong: /\bllms\.txt\b|ai visibility|generative engine|answer engine|\baeo\b|\bgeo\b|ai overviews|ai crawler|llm citation/i,
    test: /\bllms\.txt\b|ai visibility|ai search|generative engine|answer engine|\baeo\b|\bgeo\b|ai overviews|ai crawler|llm citation|chatgpt.{0,30}(?:cite|recommend|rank|visible)|perplexity.{0,30}(?:cite|recommend|rank|visible)/i
  },
  {
    id: 'automation',
    label: 'n8n / Make / workflow automation with Sheets (core €690)',
    strong: /\bn8n\b|make\.com|\bzapier\b/i,
    test: /\bn8n\b|make\.com|\bzapier\b|workflow automation|business automation|automation (?:workflow|specialist|developer|engineer|consultant)|api integration|webhook/i
  },
  {
    id: 'copy_web',
    label: 'Landing page copy / static site rebuild (€290-€690)',
    strong: /landing page copy|website copy|sales copy|static site|website rebuild/i,
    test: /landing page copy|website copy|sales copy|copywrit|static site|website rebuild|wordpress|webflow/i
  }
];

export function suggestTier(budget) {
  if (!budget || !budget.stated) return 'No stated budget: ask for scope or skip';
  if (budget.basis === 'hourly') return 'Hourly rate: not a fixed-tier fit';
  if (budget.basis === 'salary_or_monthly') return 'Salary/monthly role: not a fixed-tier fit';
  const eur = budget.max * (EUR_RATE[budget.currency] || 1);
  if (eur >= 1290) return 'Back Office €1,290 (or Agent-Proof Sheet €690 if scope is one sheet + guard)';
  if (eur >= 690) return 'Agent-Proof Sheet €690';
  if (eur >= 290) return 'Agent-Proof Sheet Rescue €290';
  if (eur >= 240) return 'Extra sheet €240 (only as add-on to a live Agent-Proof Sheet)';
  return `Below €240 floor (~€${Math.round(eur)}): only if scope genuinely fits Rescue, else skip`;
}

export function scoreFit({ title, text, budget, contact, employment, ageDays, provider }) {
  const t = `${title || ''}\n${text || ''}`;
  const hits = FAMILIES.map((f) => ({ ...f, strongHit: f.strong.test(t), hit: f.test.test(t) })).filter((f) => f.hit);
  hits.sort((a, b) => Number(b.strongHit) - Number(a.strongHit));
  const top = hits[0] || null;
  const reasons = [];
  let score = 0;
  if (top) {
    score += top.strongHit ? 40 : 24;
    reasons.push(`fit:${top.id}${top.strongHit ? ' (strong)' : ' (related)'}`);
    if (hits.length > 1) { score += 8; reasons.push(`second family:${hits[1].id}`); }
    const matched = [...new Set((t.match(top.strong) || t.match(top.test) || []).map((x) => x.toLowerCase()))].slice(0, 3);
    if (matched.length) reasons.push(`keywords:${matched.join(', ')}`);
  }
  if (budget && budget.stated) { score += 15; reasons.push(`budget:${budget.currency} ${budget.min}${budget.max !== budget.min ? `-${budget.max}` : ''}${budget.basis !== 'fixed' ? `/${budget.basis}` : ''}`); }
  if (contact && contact.channel === 'email') { score += 10; reasons.push('email invite'); }
  else if (contact && contact.channel !== 'none') { score += 3; reasons.push(`contact:${contact.channel}`); }
  if (Number.isFinite(ageDays)) {
    if (ageDays <= 3) score += 8; else if (ageDays <= 5) score += 5; else score += 2;
  }
  if (/\b(quote|fixed[- ]price|fixed price|one[- ]time|project[- ]based|freelance|contract|hourly|budget|paid|scope)\b/i.test(t)) { score += 5; reasons.push('freelance/project wording'); }
  const devopsHits = (t.match(/\b(docker|kubernetes|k8s|vps|ubuntu|ssh|nginx|postgres|postgresql|redis|playwright|lighthouse|devops|infrastructure|reverse proxy)\b/gi) || []).length;
  if (devopsHits >= 2) { score -= 25; reasons.push('penalty: devops/infrastructure scope'); }
  if (employment) { score -= 45; reasons.push('penalty: full-time/salary role'); }
  if (provider) { score -= 60; reasons.push('penalty: provider self-promo'); }
  score = Math.max(0, Math.min(100, Math.round(score)));
  // A full-time or salary role is never a fit for a fixed-tier freelance offer.
  if (employment && score > 34) score = 34;
  return {
    score,
    band: score >= 55 ? 'high' : score >= 35 ? 'medium' : 'low',
    family: top ? top.id : 'none',
    label: top ? top.label : 'No direct fit keyword',
    suggestedTier: suggestTier(budget),
    reasons
  };
}

export function parseRss(xml) {
  const items = [];
  const blocks = String(xml || '').split(/<item[\s>]/i).slice(1);
  for (const block of blocks) {
    const body = block.split(/<\/item>/i)[0];
    const pick = (tag) => {
      const m = body.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
      if (!m) return '';
      return cleanText(m[1].replace(/^<!\[CDATA\[|\]\]>$/g, ''));
    };
    const linkMatch = body.match(/<link[^>]*>([\s\S]*?)<\/link>/i) || body.match(/<guid[^>]*>([\s\S]*?)<\/guid>/i);
    const link = linkMatch ? cleanText(linkMatch[1]) : '';
    items.push({
      title: pick('title'),
      link,
      pubDate: pick('pubDate') || pick('published') || pick('updated'),
      description: pick('description') || pick('content:encoded'),
      creator: pick('dc:creator') || pick('author')
    });
  }
  return items;
}

async function fetchText(url, { timeoutMs = 12000, accept = 'application/json, application/rss+xml, application/xml, text/xml, text/html;q=0.8, */*;q=0.5' } = {}) {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept }, signal: AbortSignal.timeout(timeoutMs) });
  const text = await res.text();
  if (!res.ok) {
    const error = new Error(`HTTP ${res.status}`);
    error.httpStatus = res.status;
    error.body = text.slice(0, 160);
    throw error;
  }
  return text;
}

async function fetchJsonText(url, opts) {
  const text = await fetchText(url, opts);
  return JSON.parse(text);
}

function topicIdFromLink(link) {
  const m = String(link || '').match(/\/t\/(?:[^/]+\/)?(\d+)/);
  return m ? m[1] : null;
}

function stripQuery(link) {
  return String(link || '').split('#')[0].split('?')[0];
}

async function enrichDiscoursePost(base, topicId) {
  try {
    const j = await fetchJsonText(`${base}/t/${topicId}.json`);
    const post = j?.post_stream?.posts?.[0];
    if (!post) return null;
    const text = cleanText(post.cooked || '');
    return {
      title: j.title || null,
      text,
      poster: post.username || j?.details?.created_by?.username || null,
      postedAt: toIso(j.created_at) || toIso(post.created_at)
    };
  } catch { return null; }
}

async function sourceN8nJobs({ cutoff }) {
  const base = 'https://community.n8n.io';
  const rss = await fetchText(`${base}/c/jobs/13.rss`);
  const items = parseRss(rss);
  const ads = [];
  let recent = 0;
  for (const item of items) {
    const postedAt = toIso(item.pubDate);
    if (!postedAt) continue;
    const topicId = topicIdFromLink(item.link);
    const url = stripQuery(item.link);
    let raw = {
      source: 'n8n_jobs', title: item.title, url, postedAt, poster: item.creator || null,
      company: null, text: item.description || item.title, applyUrl: null
    };
    if (topicId && new Date(postedAt) >= cutoff) {
      recent += 1;
      const full = await enrichDiscoursePost(base, topicId);
      if (full) raw = { ...raw, ...full, title: full.title || raw.title, postedAt: full.postedAt || postedAt };
    }
    ads.push(raw);
  }
  return { status: 'ok', ads, items: items.length, recent, note: 'n8n Community Jobs category RSS + first post JSON per recent topic' };
}

async function sourceMakeHireAPro({ cutoff }) {
  const base = 'https://community.make.com';
  const rss = await fetchText(`${base}/c/hire-a-pro/50.rss`);
  const items = parseRss(rss);
  const ads = [];
  let recent = 0;
  for (const item of items) {
    const postedAt = toIso(item.pubDate);
    if (!postedAt) continue;
    const topicId = topicIdFromLink(item.link);
    const url = stripQuery(item.link);
    let raw = {
      source: 'make_hire_a_pro', title: item.title, url, postedAt, poster: item.creator || null,
      company: null, text: item.description || item.title, applyUrl: null
    };
    if (topicId && new Date(postedAt) >= cutoff && !detectProviderAd(item.title, item.description)) {
      recent += 1;
      const full = await enrichDiscoursePost(base, topicId);
      if (full) raw = { ...raw, ...full, title: full.title || raw.title, postedAt: full.postedAt || postedAt };
    }
    ads.push(raw);
  }
  return { status: 'ok', ads, items: items.length, recent, note: 'Make Community Hire-a-Pro RSS; recent non-provider topics enriched from topic JSON' };
}

async function sourceHn({ titlePattern, source, note, ctx, query = null }) {
  // The monthly "Freelancer? Seeking freelancer?" thread is posted by community
  // member jon_north, not by author_whoishiring, so that thread is found with
  // an Algolia story search instead of the author tag.
  const listUrl = query
    ? `https://hn.algolia.com/api/v1/search_by_date?tags=story&query=${encodeURIComponent(query)}&hitsPerPage=30`
    : 'https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=40';
  const list = await fetchJsonText(listUrl);
  const stories = (list.hits || []).filter((h) => titlePattern.test(h.title || ''));
  if (!stories.length) return { status: 'inactive', ads: [], items: 0, recent: 0, note, lastThreadAt: null };
  stories.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const story = stories[0];
  const storyAt = toIso(story.created_at);
  const nowMs = ctx?.nowDate ? new Date(ctx.nowDate).getTime() : Date.now();
  const threadInfo = { id: story.objectID, title: story.title, author: story.author || null, url: `https://news.ycombinator.com/item?id=${story.objectID}`, postedAt: storyAt };
  if (nowMs - Date.parse(storyAt) > 45 * DAY_MS) {
    return { status: 'inactive', ads: [], items: 0, recent: 0, thread: threadInfo, lastThreadAt: storyAt, note: `${note} Latest matching thread is older than 45 days (${storyAt.slice(0, 10)}); reported inactive, not refreshed.` };
  }
  const item = await fetchJsonText(`https://hn.algolia.com/api/v1/items/${story.objectID}`);
  const comments = Array.isArray(item.children) ? item.children : [];
  const ads = comments.map((c) => ({
    source,
    title: cleanText(c.text || '').split('\n')[0].slice(0, 110) || `comment ${c.id}`,
    url: `https://news.ycombinator.com/item?id=${c.id}`,
    postedAt: toIso(c.created_at),
    poster: c.author || null,
    company: null,
    text: cleanText(c.text || ''),
    applyUrl: null
  })).filter((a) => a.postedAt);
  return { status: 'ok', ads, items: comments.length, recent: 0, thread: threadInfo, note };
}

async function sourceHnSeekingFreelancer({ nowDate }) {
  const nowMs = nowDate ? new Date(nowDate).getTime() : Date.now();
  const cutoffSec = Math.floor(nowMs / 1000) - SWEEP_DAYS * 86400;
  const url = `https://hn.algolia.com/api/v1/search_by_date?tags=comment&query=${encodeURIComponent('seeking freelancer')}&numericFilters=created_at_i%3E${cutoffSec}&hitsPerPage=100`;
  const data = await fetchJsonText(url);
  const hits = Array.isArray(data?.hits) ? data.hits : [];
  const ads = hits.filter((h) => h.objectID && /\bseeking\s+freelancer\b/i.test(cleanText(h.comment_text))).map((h) => ({
    source: 'hn_seeking_freelancer_comments',
    title: cleanText(h.comment_text).split('\n')[0].slice(0, 110) || `comment ${h.objectID}`,
    url: `https://news.ycombinator.com/item?id=${h.objectID}`,
    postedAt: toIso(h.created_at),
    poster: h.author || null,
    company: null,
    text: cleanText(h.comment_text),
    applyUrl: null,
    providerOverride: false
  })).filter((a) => a.postedAt);
  return { status: 'ok', ads, items: hits.length, recent: 0, note: 'Algolia HN comment search for "seeking freelancer" in the last 7 days (public API). Catches client posts outside the monthly thread; no HN posting.' };
}

async function sourceRemoteOk() {
  const data = await fetchJsonText('https://remoteok.com/api');
  const jobs = (Array.isArray(data) ? data : []).filter((j) => j && j.id && j.date);
  const ads = jobs.map((j) => {
    const description = cleanText(j.description || '');
    const hasSalary = Number(j.salary_min || 0) > 0 || Number(j.salary_max || 0) > 0;
    return {
      source: 'remoteok',
      title: `${j.company || 'Unknown'}: ${j.position || 'Role'}`,
      url: j.url || `https://remoteok.com/remote-jobs/${j.id}`,
      postedAt: toIso(j.date),
      poster: j.company || null,
      company: j.company || null,
      text: `${j.position || ''}\n${description}\nTags: ${(j.tags || []).join(', ')}`,
      applyUrl: j.apply_url || j.url || null,
      budgetOverride: hasSalary ? { stated: true, currency: 'USD', min: Number(j.salary_min || j.salary_max || 0), max: Number(j.salary_max || j.salary_min || 0), basis: 'salary_or_monthly', raw: `$${j.salary_min || '?'}-$${j.salary_max || '?'} (listed salary)` } : null,
      employmentOverride: true
    };
  }).filter((a) => a.postedAt);
  return { status: 'ok', ads, items: jobs.length, recent: 0, note: 'RemoteOK public JSON API (remoteok.com/api)' };
}

async function sourceWwr() {
  const rss = await fetchText('https://weworkremotely.com/remote-jobs.rss');
  const items = parseRss(rss);
  const ads = items.map((item) => ({
    source: 'weworkremotely',
    title: item.title,
    url: stripQuery(item.link),
    postedAt: toIso(item.pubDate),
    poster: item.creator || null,
    company: null,
    text: `${item.title}\n${item.description || ''}`,
    applyUrl: stripQuery(item.link) || null,
    // WWR's main feed is mostly full-time roles; only explicit contract/
    // freelance/part-time titles escape the full-time penalty.
    employmentOverride: !/\b(contract|freelanc|part[- ]time|hourly|temporary)\b/i.test(item.title)
  })).filter((a) => a.postedAt);
  return { status: 'ok', ads, items: items.length, recent: 0, note: 'We Work Remotely main RSS (remote-jobs.rss)' };
}

async function sourceJobicy() {
  const data = await fetchJsonText('https://jobicy.com/api/v2/remote-jobs?count=100');
  const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
  const ads = jobs.map((j) => {
    const typeText = Array.isArray(j.jobType) ? j.jobType.join(', ') : String(j.jobType || '');
    const isContract = /contract|freelanc|part[- ]time|temporary/i.test(typeText);
    const min = Number(j.salaryMin || 0), max = Number(j.salaryMax || 0);
    const period = String(j.salaryPeriod || '').toLowerCase();
    return {
      source: 'jobicy',
      title: `${j.companyName || 'Unknown'}: ${j.jobTitle || 'Role'}`,
      url: j.url || null,
      postedAt: toIso(j.pubDate),
      poster: j.companyName || null,
      company: j.companyName || null,
      text: `${j.jobTitle || ''}\n${j.jobExcerpt || ''}\n${cleanText(j.jobDescription || '')}\nType: ${typeText}${j.jobGeo ? `\nLocation: ${j.jobGeo}` : ''}`,
      applyUrl: j.url || null,
      budgetOverride: (min > 0 || max > 0) ? { stated: true, currency: j.salaryCurrency || 'USD', min: min || max, max: max || min, basis: /hour|day/i.test(period) ? 'hourly' : 'salary_or_monthly', raw: `${j.salaryCurrency || 'USD'} ${min || '?'}-${max || '?'} (${period || 'listed salary'})` } : null,
      employmentOverride: !isContract
    };
  }).filter((a) => a.postedAt);
  return { status: 'ok', ads, items: jobs.length, recent: 0, note: 'Jobicy public API (jobicy.com/api/v2/remote-jobs?count=100); credit Jobicy with the stored job URL. Full-time roles are penalised; contract/freelance roles are not.' };
}

async function sourceHimalayas() {
  // Two cursor pages = 40 of the newest listings (the API returns 20 per page).
  const first = await fetchJsonText('https://himalayas.app/jobs/api?limit=20');
  const jobs = Array.isArray(first?.jobs) ? [...first.jobs] : [];
  const cursor = first?.nextCursor;
  if (cursor) {
    try {
      const second = await fetchJsonText(`https://himalayas.app/jobs/api?limit=20&cursor=${encodeURIComponent(cursor)}`);
      if (Array.isArray(second?.jobs)) jobs.push(...second.jobs);
    } catch { /* keep the first page if page 2 fails */ }
  }
  const ads = jobs.map((j) => {
    const type = String(j.employmentType || '');
    const contract = /contract|freelanc|part[- ]time|temporary/i.test(type);
    const raw = j.pubDate;
    const numeric = typeof raw === 'number' || /^\d+$/.test(String(raw || ''));
    const postedAt = numeric ? toIso(Number(raw) * (Number(raw) > 1e12 ? 1 : 1000)) : toIso(raw);
    const min = Number(j.minSalary || 0), max = Number(j.maxSalary || 0);
    return {
      source: 'himalayas',
      title: `${j.companyName || 'Unknown'}: ${j.title || 'Role'}`,
      url: j.guid || j.applicationLink || null,
      postedAt,
      poster: j.companyName || null,
      company: j.companyName || null,
      text: `${j.title || ''}\n${j.excerpt || ''}\n${cleanText(j.description || '')}\nType: ${type}\nLocation: ${(j.locationRestrictions || []).join(', ')}`,
      applyUrl: j.applicationLink || j.guid || null,
      budgetOverride: (min > 0 || max > 0) ? { stated: true, currency: j.currency || 'USD', min: min || max, max: max || min, basis: /hour/i.test(String(j.salaryPeriod || '')) ? 'hourly' : 'salary_or_monthly', raw: `${j.currency || 'USD'} ${min || '?'}-${max || '?'}${j.salaryPeriod ? ` (${j.salaryPeriod})` : ''}` } : null,
      employmentOverride: !contract
    };
  }).filter((a) => a.postedAt);
  return { status: 'ok', ads, items: jobs.length, recent: 0, note: 'Himalayas public jobs API (himalayas.app/jobs/api, two cursor pages = 40 newest); link back to the stored listing. Full-time roles are penalised; contract/freelance roles are not.' };
}

async function sourceWorkingNomads() {
  const data = await fetchJsonText('https://www.workingnomads.com/api/exposed_jobs/');
  const jobs = Array.isArray(data) ? data : [];
  const ads = jobs.map((j) => {
    const desc = cleanText(j.description || '');
    const title = j.title || 'Role';
    const contract = /\b(contract|contractor|freelanc\w*|part[- ]time|hourly|temporary)\b/i.test(`${title}\n${desc.slice(0, 500)}`);
    return {
      source: 'workingnomads',
      title: `${j.company_name || 'Unknown'}: ${title}`,
      url: j.url || null,
      postedAt: toIso(j.pub_date || j.pubDate || j.date),
      poster: j.company_name || null,
      company: j.company_name || null,
      text: `${title}\n${desc}\nCategory: ${j.category_name || ''}\nLocation: ${j.location || ''}\nTags: ${j.tags || ''}`,
      applyUrl: j.url || null,
      employmentOverride: !contract
    };
  }).filter((a) => a.postedAt);
  return { status: 'ok', ads, items: jobs.length, recent: 0, note: 'Working Nomads public JSON feed (workingnomads.com/api/exposed_jobs/); explicitly contract/freelance roles stay non-employment.' };
}

async function sourceBubbleJobs({ cutoff }) {
  const base = 'https://forum.bubble.io';
  const rss = await fetchText(`${base}/c/jobs-freelance/13.rss`);
  const items = parseRss(rss);
  const ads = [];
  let recent = 0;
  for (const item of items) {
    const postedAt = toIso(item.pubDate);
    if (!postedAt) continue;
    const topicId = topicIdFromLink(item.link);
    const url = stripQuery(item.link);
    let raw = {
      source: 'bubble_jobs', title: item.title, url, postedAt, poster: item.creator || null,
      company: null, text: item.description || item.title, applyUrl: null
    };
    if (topicId && new Date(postedAt) >= cutoff && !detectProviderAd(item.title, item.description)) {
      recent += 1;
      const full = await enrichDiscoursePost(base, topicId);
      if (full) raw = { ...raw, ...full, title: full.title || raw.title, postedAt: full.postedAt || postedAt };
    }
    ads.push(raw);
  }
  return { status: 'ok', ads, items: items.length, recent, note: 'Bubble Forum Jobs / Freelance category RSS (Discourse); recent non-provider topics enriched from topic JSON. Public page, no login.' };
}

async function sourceAgentOpsBoard() {
  try {
    const html = await fetchText('https://agentopsboard.com/jobs/', { accept: 'text/html' });
    const links = [...new Set([...html.matchAll(/href="([^"]*\/jobs\/[^"#?]+)"/g)].map((m) => m[1].startsWith('http') ? m[1] : `https://agentopsboard.com${m[1]}`))];
    return { status: 'ok', ads: [], items: links.length, recent: 0, note: 'AgentOpsBoard /jobs/ HTML index; no per-ad dates parsed' };
  } catch (error) {
    const status = error?.httpStatus || 0;
    return {
      status: status === 403 ? 'blocked' : 'error',
      httpStatus: status || undefined,
      ads: [], items: 0, recent: 0,
      note: status === 403
        ? 'AgentOpsBoard returns HTTP 403 (Cloudflare bot wall) to this runner; pages are reachable only in a browser, so the sweep reports the block and does not bypass it.'
        : `AgentOpsBoard fetch failed: ${String(error?.message || error).slice(0, 120)}`
    };
  }
}

async function sourceDevtoListings() {
  try {
    const data = await fetchJsonText('https://dev.to/api/listings?per_page=30');
    const list = Array.isArray(data) ? data : [];
    const ads = list.map((l) => ({
      source: 'devto_listings',
      title: l.title || 'Listing',
      url: l.url || `https://dev.to${l.path || ''}`,
      postedAt: toIso(l.published_at),
      poster: l.user?.name || null,
      company: null,
      text: `${l.title || ''}\n${l.body_markdown || l.description || ''}`,
      applyUrl: null
    })).filter((a) => a.postedAt);
    return {
      status: list.length ? 'ok' : 'empty', ads, items: list.length, recent: 0,
      note: list.length ? 'dev.to public listings API' : 'dev.to listings API returns [] and dev.to/listings says "Listings have been removed"; dev.to comments still work and are checked by reply-check.'
    };
  } catch (error) {
    return { status: 'error', ads: [], items: 0, recent: 0, error: String(error?.message || error).slice(0, 140) };
  }
}

async function sourceRedditForhire() {
  try {
    const text = await fetchText('https://old.reddit.com/r/forhire/new/.rss', { accept: 'application/rss+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5' });
    if (!/<rss|<feed/i.test(text)) {
      return { status: 'blocked', ads: [], items: 0, recent: 0, note: 'Reddit returned an HTML wall instead of RSS from this runner; sweep reports the block and does not bypass it. r/forhire also asks for PM replies rather than email.' };
    }
    const items = parseRss(text);
    const ads = items.map((item) => ({
      source: 'reddit_forhire',
      title: item.title,
      url: stripQuery(item.link),
      postedAt: toIso(item.pubDate),
      poster: item.creator || null,
      company: null,
      text: item.description || item.title,
      applyUrl: null
    })).filter((a) => a.postedAt);
    return { status: 'ok', ads, items: items.length, recent: 0, note: 'old.reddit.com/r/forhire/new/.rss' };
  } catch (error) {
    const status = error?.httpStatus || 0;
    return {
      status: status === 403 || status === 429 ? 'blocked' : 'error',
      httpStatus: status || undefined,
      ads: [], items: 0, recent: 0,
      note: status === 403 || status === 429
        ? `Reddit returned HTTP ${status} from this runner (public feeds blocked); sweep reports the block and does not bypass it.`
        : `Reddit fetch failed: ${String(error?.message || error).slice(0, 120)}`
    };
  }
}

export const SOURCE_DEFS = [
  { id: 'n8n_jobs', label: 'n8n Community Jobs', url: 'https://community.n8n.io/c/jobs/13.rss', run: sourceN8nJobs },
  { id: 'make_hire_a_pro', label: 'Make Community Hire a Pro', url: 'https://community.make.com/c/hire-a-pro/50.rss', run: sourceMakeHireAPro },
  { id: 'bubble_jobs', label: 'Bubble Forum Jobs / Freelance', url: 'https://forum.bubble.io/c/jobs-freelance/13.rss', run: sourceBubbleJobs },
  {
    id: 'hn_who_is_hiring', label: 'Hacker News Who is Hiring', url: 'https://news.ycombinator.com/item?id=50716606',
    run: (ctx) => sourceHn({
      source: 'hn_who_is_hiring',
      titlePattern: /Who is hiring\?/i,
      note: 'Latest HN "Who is hiring?" thread comments (public Algolia API). Client reply by email only; no HN posting.',
      ctx
    })
  },
  {
    id: 'hn_freelancer_thread', label: 'Hacker News "Freelancer? Seeking freelancer?"', url: 'https://hn.algolia.com/api/v1/search_by_date?tags=story&query=Freelancer%3F+Seeking+freelancer',
    run: (ctx) => sourceHn({
      source: 'hn_freelancer_thread',
      titlePattern: /Freelancer\?\s*Seeking freelancer/i,
      query: 'Freelancer? Seeking freelancer',
      note: 'Latest monthly HN "Freelancer? Seeking freelancer?" thread via Algolia story search (posted by community member jon_north, not author_whoishiring); comments are public. Client reply by email only; no HN posting.',
      ctx
    })
  },
  {
    id: 'hn_seeking_freelancer_comments', label: 'Hacker News "Seeking freelancer" comments (last 7 days)', url: 'https://hn.algolia.com/api/v1/search_by_date?tags=comment&query=seeking+freelancer',
    run: sourceHnSeekingFreelancer
  },
  { id: 'remoteok', label: 'RemoteOK', url: 'https://remoteok.com/api', run: sourceRemoteOk },
  { id: 'weworkremotely', label: 'We Work Remotely', url: 'https://weworkremotely.com/remote-jobs.rss', run: sourceWwr },
  { id: 'jobicy', label: 'Jobicy', url: 'https://jobicy.com/api/v2/remote-jobs?count=100', run: sourceJobicy },
  { id: 'himalayas', label: 'Himalayas', url: 'https://himalayas.app/jobs/api?limit=20', run: sourceHimalayas },
  { id: 'workingnomads', label: 'Working Nomads', url: 'https://www.workingnomads.com/api/exposed_jobs/', run: sourceWorkingNomads },
  { id: 'agentopsboard', label: 'AgentOpsBoard', url: 'https://agentopsboard.com/jobs/', run: sourceAgentOpsBoard },
  { id: 'devto_listings', label: 'dev.to listings', url: 'https://dev.to/api/listings', run: sourceDevtoListings },
  { id: 'reddit_forhire', label: 'Reddit r/forhire', url: 'https://old.reddit.com/r/forhire/new/.rss', run: sourceRedditForhire }
];

export function classifyRawAd(raw, nowDate) {
  const text = cleanText(raw.text || '');
  const title = cleanText(raw.title || '').slice(0, 160);
  const postedAt = toIso(raw.postedAt);
  if (!postedAt) return null;
  const postedMs = Date.parse(postedAt);
  const ageDays = Math.max(0, Math.round(((nowDate.getTime() - postedMs) / DAY_MS) * 10) / 10);
  const budget = raw.budgetOverride || extractBudget(`${title}\n${text}`);
  let contact = extractContact(text, raw.applyUrl || null);
  const jobBoard = ['remoteok', 'weworkremotely', 'himalayas', 'workingnomads', 'jobicy'].includes(raw.source);
  if (jobBoard && contact.channel === 'email') {
    // Job-board descriptions often carry HR/compliance mailboxes, not an invite
    // to apply by email. Only keep email when the ad explicitly invites it.
    const emailApply = /(?:send|email|submit|forward)[^.\n]{0,40}\b(?:resume|cv|application|portfolio|cover letter)\b[^.\n]{0,40}@|@[^.\n]{0,50}\b(?:to apply|for consideration|applications?)\b/i.test(text);
    if (!emailApply) {
      contact = { channel: raw.applyUrl || raw.url ? 'apply_link' : 'none', email: null, url: raw.applyUrl || raw.url || null, raw: 'apply via job link (not an email invite)' };
    }
  }
  const provider = raw.providerOverride === false ? false : detectProviderAd(title, text);
  const seeker = !provider && /\b(willing to relocate|remote: yes|open to (?:work|opportunities)|looking for (?:a )?(?:full[- ]time|new|remote) (?:role|position)|available immediately|for hire|seeking work)\b/i.test(title) && !/\b(hiring|looking for a (?:freelancer|developer|expert|contractor)|we need|i need)\b/i.test(title);
  // Explicit contract/part-time source types win over salary words in the body.
  const employment = raw.employmentOverride === false ? false : (raw.employmentOverride === true || detectEmployment(title, text, budget));
  const fit = scoreFit({ title, text, budget, contact, employment, ageDays, provider });
  if (provider) fit.score = Math.min(fit.score, 10);
  const id = crypto.createHash('sha1').update(`${raw.source}|${raw.url}|${postedAt}`).digest('hex').slice(0, 12);
  return {
    id,
    source: raw.source,
    title: title || '(untitled)',
    url: raw.url || null,
    postedAt,
    ageDays,
    poster: raw.poster || null,
    company: raw.company || null,
    budget,
    budgetStated: Boolean(budget && budget.stated),
    contactChannel: contact.channel,
    contactEmail: contact.email,
    contactUrl: contact.url,
    contactRaw: contact.raw,
    employment,
    provider,
    seeker,
    fit,
    summary: text.slice(0, 420)
  };
}

export function assembleReport(rawAds, sourceRuns, { nowDate, days = SWEEP_DAYS } = {}) {
  const now = nowDate ? new Date(nowDate) : new Date();
  const cutoff = new Date(now.getTime() - days * DAY_MS);
  const generatedAt = now.toISOString();
  const all = [];
  for (const raw of rawAds) {
    const ad = classifyRawAd(raw, now);
    if (ad) all.push({ ...ad, inWindow: Date.parse(ad.postedAt) >= cutoff.getTime() && Date.parse(ad.postedAt) <= now.getTime() + 3600000 });
  }
  const recent = all.filter((a) => a.inWindow);
  const recentClientAds = recent.filter((a) => !a.provider && !a.seeker);
  const listed = recentClientAds
    .filter((a) => a.budgetStated && a.contactChannel !== 'none')
    .sort((a, b) => b.fit.score - a.fit.score || Date.parse(b.postedAt) - Date.parse(a.postedAt) || String(a.source).localeCompare(String(b.source)));
  const listedIds = new Set(listed.map((a) => a.id));
  const communitySources = new Set(['n8n_jobs', 'make_hire_a_pro', 'bubble_jobs', 'hn_who_is_hiring', 'hn_freelancer_thread', 'hn_seeking_freelancer_comments']);
  const notListedCommunity = recentClientAds
    .filter((a) => !listedIds.has(a.id) && communitySources.has(a.source))
    .map((a) => ({
      source: a.source, title: a.title, url: a.url, postedAt: a.postedAt, poster: a.poster, fitScore: a.fit.score,
      missing: [...(a.budgetStated ? [] : ['stated budget']), ...(a.contactChannel === 'none' ? ['invited contact channel'] : [])],
      budgetRaw: a.budget?.raw || null, contactChannel: a.contactChannel, contactEmail: a.contactEmail
    }));
  const emailApplyCandidates = listed.filter((a) => a.contactChannel === 'email' && !a.employment && a.fit.score >= 35);
  const bucketCounts = { applyLink: 0, platformReply: 0, invitedEmail: 0, coldEmail: 0 };
  for (const a of listed) {
    const bucket = contactBucket(a.contactChannel);
    if (bucket === 'apply_link') bucketCounts.applyLink += 1;
    else if (bucket === 'platform_reply') bucketCounts.platformReply += 1;
    else if (bucket === 'invited_email') bucketCounts.invitedEmail += 1;
    else if (bucket === 'cold_email') bucketCounts.coldEmail += 1;
  }
  const sources = sourceRuns.map((s) => ({
    id: s.id, label: s.label, url: s.url, status: s.status,
    httpStatus: s.httpStatus || undefined,
    items: s.items ?? null, recentInWindow: recent.filter((a) => a.source === s.id).length,
    durationMs: s.durationMs,
    note: s.note || undefined,
    error: s.error || undefined,
    thread: s.thread || undefined
  }));
  const countBy = (fn) => recent.filter(fn).length;
  const compact = (a) => ({
    id: a.id, source: a.source, title: a.title, url: a.url, postedAt: a.postedAt, ageDays: a.ageDays,
    poster: a.poster, company: a.company,
    budget: a.budget, budgetStated: a.budgetStated,
    contactChannel: a.contactChannel, contactBucket: contactBucket(a.contactChannel), contactEmail: a.contactEmail, contactUrl: a.contactUrl, contactRaw: a.contactRaw,
    employment: a.employment, fit: a.fit, summary: a.summary
  });
  return {
    schema: SWEEP_SCHEMA,
    generatedAt,
    windowDays: days,
    cutoff: cutoff.toISOString(),
    rules: {
      listing: 'posted in last 7 days AND client-side ad AND stated budget (number) AND invited contact channel (email, form, DM or apply link)',
      buckets: 'contactBuckets splits listed ads: apply_link = ad gives an apply link/form; platform_reply = reply/comment/DM through the platform account; invited_email = ad publishes and invites an email (not cold email); cold_email = no invited contact (never touched)',
      ranking: 'fit score 0-100: strong keyword family 40, related 24, second family 8, stated budget 15, email invite 10, recency up to 8, freelance/project wording 5, minus 45 full-time/salary (capped at 34), minus 60 provider self-promo (capped at 10)',
      never: 'no cold email; only ads that publish a contact channel; no posting where rules forbid it; no login or bot-wall bypass'
    },
    summary: {
      sourcesChecked: sources.length,
      sourcesOk: sources.filter((s) => s.status === 'ok').length,
      sourcesBlockedOrEmpty: sources.filter((s) => ['blocked', 'empty', 'inactive'].includes(s.status)).length,
      sourcesError: sources.filter((s) => s.status === 'error').length,
      recentAds: recent.length,
      recentClientAds: recentClientAds.length,
      listedAds: listed.length,
      nonEmploymentListed: listed.filter((a) => !a.employment).length,
      contactBuckets: bucketCounts,
      emailApplyCandidates: emailApplyCandidates.length,
      excluded: {
        providerSelfPromo: countBy((a) => a.provider),
        jobSeeker: countBy((a) => a.seeker),
        missingStatedBudget: countBy((a) => !a.provider && !a.seeker && !a.budgetStated),
        missingInvitedContact: countBy((a) => !a.provider && !a.seeker && a.contactChannel === 'none'),
        fullTimeOrSalary: listed.filter((a) => a.employment).length
      }
    },
    sources,
    listedAds: listed.map(compact),
    emailApplyCandidates: emailApplyCandidates.map(compact),
    notListedCommunity
  };
}

export async function runSweep(options = {}) {
  const nowDate = options.nowDate ? new Date(options.nowDate) : new Date();
  if (Number.isNaN(nowDate.getTime())) throw new Error('invalid now date');
  const days = options.days || SWEEP_DAYS;
  const cutoff = new Date(nowDate.getTime() - days * DAY_MS);
  const only = options.only ? new Set(options.only) : null;
  const sourceRuns = [];
  const rawAds = [];
  for (const def of SOURCE_DEFS) {
    if (only && !only.has(def.id)) continue;
    const started = Date.now();
    try {
      const result = await def.run({ nowDate, cutoff });
      const run = { ...result, id: def.id, label: def.label, url: def.url, durationMs: Date.now() - started };
      sourceRuns.push(run);
      for (const ad of (result.ads || [])) rawAds.push(ad);
    } catch (error) {
      const status = error?.httpStatus === 403 || error?.httpStatus === 429 ? 'blocked' : 'error';
      sourceRuns.push({
        id: def.id, label: def.label, url: def.url, status,
        httpStatus: error?.httpStatus || undefined,
        items: 0, recent: 0, ads: [],
        error: status === 'error' ? String(error?.message || error).slice(0, 160) : undefined,
        note: status === 'blocked' ? `${def.label} returned HTTP ${error.httpStatus} to this runner; reported as blocked, not bypassed.` : undefined,
        durationMs: Date.now() - started
      });
    }
  }
  return assembleReport(rawAds, sourceRuns, { nowDate, days });
}

function takeOption(args, names, fallback) {
  for (let i = 0; i < args.length; i += 1) {
    if (names.includes(args[i])) {
      const value = args[i + 1];
      if (!value || value.startsWith('--')) throw new Error(`missing value for ${args[i]}`);
      args.splice(i, 2);
      return value;
    }
  }
  return fallback;
}

async function main() {
  const args = process.argv.slice(2);
  const nowArg = takeOption(args, ['--now'], new Date().toISOString());
  const outFile = path.resolve(takeOption(args, ['--out'], path.join(repoRoot, 'freelance', 'ads', 'latest.json')));
  const days = Number(takeOption(args, ['--days'], String(SWEEP_DAYS)));
  const onlyArg = takeOption(args, ['--only'], '');
  const report = await runSweep({ nowDate: new Date(nowArg), days, only: onlyArg ? onlyArg.split(',').map((s) => s.trim()).filter(Boolean) : null });
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({
    schema: report.schema,
    generatedAt: report.generatedAt,
    cutoff: report.cutoff,
    summary: report.summary,
    sources: report.sources.map((s) => ({ id: s.id, status: s.status, httpStatus: s.httpStatus || null, recentInWindow: s.recentInWindow, note: s.note || s.error || null })),
    listedAds: report.listedAds.map((a) => ({ source: a.source, title: a.title, score: a.fit.score, band: a.fit.band, budget: a.budget.raw || null, channel: a.contactChannel, bucket: a.contactBucket, email: a.contactEmail, url: a.url })),
    emailApplyCandidates: report.emailApplyCandidates.map((a) => ({ source: a.source, title: a.title, score: a.fit.score, email: a.contactEmail, budget: a.budget.raw || null, url: a.url })),
    notListedCommunity: report.notListedCommunity,
    file: path.relative(repoRoot, outFile).replace(/\\/g, '/')
  }, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`sweep-ads error: ${String(error?.stack || error).slice(0, 600)}`);
    process.exitCode = 1;
  });
}
