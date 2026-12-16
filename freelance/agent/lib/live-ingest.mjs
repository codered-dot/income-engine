import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { normalizeUrl, urlKeyFor } from './ledger.mjs';

const USER_AGENT = 'CodeRedIncomeEngine/1.0 (public job feeds; contact: github.com/codered-dot/income-engine)';

export function decodeEntities(value) {
  return String(value || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(Number(num)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&ndash;/gi, '-')
    .replace(/&mdash;/gi, '-')
    .replace(/&rsquo;/gi, "'")
    .replace(/&lsquo;/gi, "'")
    .replace(/&ldquo;/gi, '"')
    .replace(/&rdquo;/gi, '"')
    .replace(/&hellip;/gi, '...')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/gi, "'");
}

export function htmlLines(value) {
  let text = String(value || '').replace(/<!\[CDATA\[|\]\]>/g, '');
  text = text.replace(/<\s*(br|\/p|\/div|\/li|\/h[1-6]|\/tr)\s*\/?>/gi, '\n');
  text = text.replace(/<[^>]+>/g, ' ');
  text = decodeEntities(text);
  return text.split('\n').map((line) => line.replace(/[ \t]+/g, ' ').trim()).filter(Boolean);
}

export function stripHtml(value) {
  return htmlLines(value).join(' ').replace(/\s+/g, ' ').trim();
}

export function parseBudget(text) {
  const raw = String(text || '');
  if (!raw) return {};
  let currency = (raw.match(/\b(USD|EUR|GBP|INR|CAD|AUD|CHF|NZD|SGD)\b/i) || [])[1]?.toUpperCase() || null;
  if (!currency) {
    if (/₹/.test(raw)) currency = 'INR';
    else if (/€/.test(raw)) currency = 'EUR';
    else if (/£/.test(raw)) currency = 'GBP';
    else if (/\$|USD/i.test(raw)) currency = 'USD';
  }
  const nums = [...raw.replace(/,/g, '').matchAll(/(\d+(?:\.\d+)?)/g)].map((m) => Number(m[1])).filter((n) => n > 0);
  if (!currency || !nums.length) return {};
  return {
    currency,
    min: Math.min(...nums),
    max: Math.max(...nums),
    basis: /hourly|\/\s*hr|per hour/i.test(raw) ? 'hourly' : 'fixed'
  };
}

export function isoDate(value) {
  if (value === null || value === undefined || value === '') return null;
  let date;
  if (typeof value === 'number' || /^\d{9,11}$/.test(String(value))) date = new Date(Number(value) * 1000);
  else date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function draftFreshnessRefusal(job, now, maxAgeHours = 36) {
  if (job.expiryAt && new Date(job.expiryAt).getTime() <= new Date(now).getTime()) return 'job_closed';
  if (job.closed === true || /^(closed|filled)$/i.test(String(job.status || ''))) return 'job_closed';
  const text = `${job.title || ''} ${job.description || ''}`;
  if (/\b(?:applications? (?:are |is )?(?:now )?closed|position (?:has been |is )?filled|no longer (?:accepting|hiring|open)|job (?:is |has been )?closed|this (?:job|position|role) has been closed|vacancy (?:is )?closed)\b/i.test(text)) return 'job_closed';
  if (!job.publishedAt) return 'missing_published_at';
  const ageHours = (new Date(now).getTime() - new Date(job.publishedAt).getTime()) / 3600000;
  if (Number.isNaN(ageHours)) return 'invalid_published_at';
  if (ageHours > maxAgeHours) return `older_than_${maxAgeHours}_hours`;
  if (ageHours < -1) return 'future_published_at';
  return null;
}

export function freshnessRefusal(job, source, now) {
  if (job.expiryAt && new Date(job.expiryAt).getTime() < new Date(now).getTime()) return 'expired';
  if (!job.publishedAt) return 'missing_published_at';
  const ageDays = (new Date(now).getTime() - new Date(job.publishedAt).getTime()) / 86400000;
  if (Number.isNaN(ageDays)) return 'invalid_published_at';
  if (ageDays > (source.maxAgeDays || 30)) return `older_than_${source.maxAgeDays || 30}_days`;
  if (ageDays < -1) return 'future_published_at';
  return null;
}

function cacheFile(cacheDir, sourceId, label) {
  const id = crypto.createHash('sha256').update(`${sourceId}|${label}`).digest('hex').slice(0, 16);
  return path.join(cacheDir, sourceId, `${id}.json`);
}

function readCache(cacheDir, sourceId, label, ttlMs, now) {
  const file = cacheFile(cacheDir, sourceId, label);
  if (!fs.existsSync(file)) return null;
  try {
    const entry = JSON.parse(fs.readFileSync(file, 'utf8'));
    const age = new Date(now).getTime() - new Date(entry.fetchedAt).getTime();
    if (age >= 0 && age <= ttlMs && typeof entry.body === 'string') return entry;
  } catch { /* corrupt cache is refetched */ }
  return null;
}

function writeCache(cacheDir, sourceId, label, entry) {
  const file = cacheFile(cacheDir, sourceId, label);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ sourceId, label, ...entry }));
  return file;
}

async function fetchRaw(url) {
  const response = await fetch(url, {
    headers: { 'user-agent': USER_AGENT, accept: 'application/json, application/rss+xml, application/xml, text/xml, text/html;q=0.8, */*;q=0.5' },
    signal: AbortSignal.timeout(25000)
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  const fetchedAt = new Date().toISOString();
  return {
    url, status: response.status, contentType: response.headers.get('content-type') || '',
    body, fetchedAt, sha256: crypto.createHash('sha256').update(body).digest('hex'), bytes: Buffer.byteLength(body)
  };
}

async function cachedFetch({ cacheDir, source, url, label, ttlMs, now, maxRequests, ctx }) {
  const hit = readCache(cacheDir, source.id, label, ttlMs, now);
  if (hit) {
    ctx.log('source_cache_hit', { source: source.id, label, url, bytes: hit.bytes || Buffer.byteLength(hit.body), sha256: hit.sha256 || null, fetchedAt: hit.fetchedAt });
    return { ...hit, label, fromCache: true };
  }
  if (ctx.requestsUsed >= maxRequests) {
    ctx.log('source_budget_skip', { source: source.id, label, url, reason: 'per_run_request_budget_reached', budget: source.requestBudget.perRun });
    return null;
  }
  ctx.requestsUsed += 1;
  try {
    const raw = await fetchRaw(url);
    writeCache(cacheDir, source.id, label, raw);
    ctx.log('source_fetch', { source: source.id, label, url, status: raw.status, bytes: raw.bytes, sha256: raw.sha256, cached: false, fetchedAt: raw.fetchedAt });
    return { ...raw, label, fromCache: false };
  } catch (error) {
    ctx.log('source_fetch_error', { source: source.id, label, url, error: String(error.message || error) });
    ctx.errors.push(`${label}: ${String(error.message || error)}`);
    return null;
  }
}

function rssTag(block, tag) {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  if (!match) return '';
  return match[1].trim().replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1').trim();
}

function parseRssBlocks(xml) {
  return [...String(xml || '').matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map((m) => m[1]);
}

function jobFromRssItem(block, source, fetchedAt) {
  const rawTitle = decodeEntities(rssTag(block, 'title')).trim();
  const link = normalizeUrl(decodeEntities(rssTag(block, 'link')));
  if (!rawTitle || !link) return null;
  const rawDescription = rssTag(block, 'description') || rssTag(block, 'content:encoded');
  const published = isoDate(rssTag(block, 'pubDate') || rssTag(block, 'dc:date'));
  let title = rawTitle;
  let company = null;
  const descriptionClean = stripHtml(rawDescription);
  let budget = {};
  let skills = [];
  let description = descriptionClean;
  if (source.adapter === 'freelancer_rss') {
    const budgetMatch = rawDescription.match(/\(Budget:\s*([^)]*)\)/i);
    if (budgetMatch) {
      budget = parseBudget(budgetMatch[1]);
      const jobsMatch = budgetMatch[1].match(/\bJobs:\s*(.+)$/i);
      if (jobsMatch) skills = jobsMatch[1].split(',').map((s) => s.trim()).filter(Boolean);
      description = stripHtml(rawDescription.replace(/\(Budget:[\s\S]*$/i, ''));
    }
  } else if (source.id === 'weworkremotely') {
    const split = rawTitle.match(/^(.{1,60}?):\s+(.+)$/);
    if (split) { company = split[1].trim(); title = split[2].trim(); }
  } else if (source.id === 'berlinstartupjobs') {
    const split = rawTitle.match(/^(.+?)\s*\/\/\s*(.+)$/);
    if (split) { title = split[1].trim(); company = split[2].trim(); }
    else {
      const at = rawTitle.match(/^(.+?)\s+(?:at|@)\s+(.+)$/i);
      if (at) { title = at[1].trim(); company = at[2].trim(); }
    }
  }
  return {
    source: source.id, platform: source.id, sourceName: source.name,
    title, company, url: link, description: description.slice(0, 6000), skills, budget,
    publishedAt: published, fetchedAt, sourceHomepage: source.homepage, attribution: source.attribution
  };
}

function jobsFromFreelancer(raws, source) {
  const jobs = [];
  for (const raw of raws) {
    for (const block of parseRssBlocks(raw.body)) {
      const job = jobFromRssItem(block, source, raw.fetchedAt);
      if (job) jobs.push({ ...job, feed: raw.label });
    }
  }
  return jobs;
}

function jobsFromGenericRss(raws, source) {
  const jobs = [];
  for (const raw of raws) {
    for (const block of parseRssBlocks(raw.body)) {
      const job = jobFromRssItem(block, source, raw.fetchedAt);
      if (job) jobs.push(job);
    }
  }
  return jobs;
}

function jobsFromRemotive(raws, source) {
  const raw = raws[0];
  if (!raw) return [];
  const data = JSON.parse(raw.body);
  return (data.jobs || []).map((j) => ({
    source: source.id, platform: source.id, sourceName: source.name,
    title: decodeEntities(j.title || '').trim(), company: j.company_name || null,
    url: normalizeUrl(j.url), description: stripHtml(j.description || '').slice(0, 6000),
    skills: Array.isArray(j.tags) ? j.tags : [], budget: {},
    publishedAt: isoDate(j.publication_date), fetchedAt: raw.fetchedAt, sourceHomepage: source.homepage, attribution: source.attribution
  })).filter((j) => j.title && j.url);
}

function jobsFromJobicy(raws, source) {
  const raw = raws[0];
  if (!raw) return [];
  const data = JSON.parse(raw.body);
  return (data.jobs || []).map((j) => {
    const skills = [];
    if (j.jobIndustry) skills.push(...(Array.isArray(j.jobIndustry) ? j.jobIndustry : [j.jobIndustry]));
    if (j.jobType) skills.push(...(Array.isArray(j.jobType) ? j.jobType : [j.jobType]));
    return {
      source: source.id, platform: source.id, sourceName: source.name,
      title: decodeEntities(j.jobTitle || '').trim(), company: j.companyName || null,
      url: normalizeUrl(j.url), description: stripHtml(j.jobDescription || j.jobExcerpt || '').slice(0, 6000),
      skills, budget: {}, publishedAt: isoDate(j.pubDate), expiryAt: j.expiryDate ? isoDate(j.expiryDate) : null,
      fetchedAt: raw.fetchedAt, sourceHomepage: source.homepage, attribution: source.attribution
    };
  }).filter((j) => j.title && j.url);
}

function jobsFromRemoteOk(raws, source) {
  const raw = raws[0];
  if (!raw) return [];
  const data = JSON.parse(raw.body);
  return (Array.isArray(data) ? data : []).slice(1).map((j) => ({
    source: source.id, platform: source.id, sourceName: source.name,
    title: decodeEntities(j.position || '').trim(), company: j.company || null,
    url: normalizeUrl(j.url || j.apply_url || ''), description: stripHtml(j.description || '').slice(0, 6000),
    skills: Array.isArray(j.tags) ? j.tags : [], budget: {}, publishedAt: isoDate(j.date), expiryAt: j.expiry ? isoDate(j.expiry) : null,
    fetchedAt: raw.fetchedAt, sourceHomepage: source.homepage, attribution: source.attribution
  })).filter((j) => j.title && j.url);
}

function jobsFromHimalayas(raws, source) {
  const raw = raws[0];
  if (!raw) return [];
  const data = JSON.parse(raw.body);
  const jobs = Array.isArray(data.jobs) ? data.jobs : Array.isArray(data) ? data : [];
  return jobs.map((j) => ({
    source: source.id, platform: source.id, sourceName: source.name,
    title: decodeEntities(j.title || '').trim(), company: j.companyName || j.company || null,
    url: normalizeUrl(j.applicationLink || j.guid || j.url || ''),
    description: stripHtml(j.description || j.excerpt || '').slice(0, 6000),
    skills: [...(Array.isArray(j.categories) ? j.categories : []), ...(Array.isArray(j.locationRestrictions) ? j.locationRestrictions : [])],
    budget: {}, publishedAt: isoDate(j.pubDate), expiryAt: j.expiryDate ? isoDate(j.expiryDate) : null,
    fetchedAt: raw.fetchedAt, sourceHomepage: source.homepage, attribution: source.attribution
  })).filter((j) => j.title && j.url);
}

function jobsFromWorkingNomads(raws, source) {
  const raw = raws[0];
  if (!raw) return [];
  const data = JSON.parse(raw.body);
  const jobs = Array.isArray(data) ? data : (data.jobs || []);
  return jobs.map((j) => ({
    source: source.id, platform: source.id, sourceName: source.name,
    title: decodeEntities(j.title || '').trim(), company: j.company_name || j.company || null,
    url: normalizeUrl(j.url || ''), description: stripHtml(j.description || '').slice(0, 6000),
    skills: Array.isArray(j.tags) ? j.tags : (typeof j.tags === 'string' ? j.tags.split(',').map((s) => s.trim()) : []),
    budget: {}, publishedAt: isoDate(j.pub_date || j.published_at), expiryAt: j.expiry_date ? isoDate(j.expiry_date) : null,
    fetchedAt: raw.fetchedAt, sourceHomepage: source.homepage, attribution: source.attribution
  })).filter((j) => j.title && j.url);
}

function jobsFromHn(raws, source) {
  const searchRaw = raws.find((raw) => raw.label === 'who-is-hiring-story');
  const threadRaw = raws.find((raw) => raw.label === 'who-is-hiring-thread');
  if (!searchRaw || !threadRaw) return [];
  const thread = JSON.parse(threadRaw.body);
  const fetchedAt = threadRaw.fetchedAt;
  const jobs = [];
  for (const comment of thread.children || []) {
    if (!comment || comment.type !== 'comment' || !comment.text) continue;
    const lines = htmlLines(comment.text);
    const plain = lines.join(' ').replace(/\s+/g, ' ').trim();
    if (plain.length < 140) continue;
    const firstLine = lines[0] || plain.slice(0, 120);
    const title = firstLine.slice(0, 130).trim();
    const company = firstLine.split('|')[0].replace(/^[-–—\s]+/, '').trim().slice(0, 60) || null;
    jobs.push({
      source: source.id, platform: source.id, sourceName: source.name,
      title, company, url: `https://news.ycombinator.com/item?id=${comment.id}`,
      description: plain.slice(0, 6000), skills: [], budget: {},
      publishedAt: isoDate(comment.created_at), fetchedAt,
      sourceHomepage: source.homepage, attribution: `${source.attribution} Original post: https://news.ycombinator.com/item?id=${comment.id}`
    });
  }
  return jobs;
}

const PARSERS = {
  freelancer_rss: jobsFromFreelancer,
  rss_generic: jobsFromGenericRss,
  remotive: jobsFromRemotive,
  jobicy: jobsFromJobicy,
  remoteok: jobsFromRemoteOk,
  himalayas: jobsFromHimalayas,
  workingnomads: jobsFromWorkingNomads,
  hn: jobsFromHn
};

export async function collectSource(source, { cacheDir, now, log, maxRequests }) {
  const ttlMs = (source.requestBudget.cacheTtlMinutes || 30) * 60000;
  const ctx = { requestsUsed: 0, errors: [], log: log || (() => {}) };
  const limit = Math.max(0, Math.min(source.requestBudget.perRun, maxRequests ?? source.requestBudget.perRun));
  const raws = [];
  if (source.adapter === 'freelancer_rss') {
    for (const feed of source.feeds || []) {
      const raw = await cachedFetch({ cacheDir, source, url: feed.url, label: feed.id, ttlMs, now, maxRequests: limit, ctx });
      if (raw) raws.push(raw);
      if (ctx.requestsUsed >= limit && !raws.length) break;
    }
  } else if (source.adapter === 'hn') {
    const search = await cachedFetch({
      cacheDir, source, url: 'https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=10',
      label: 'who-is-hiring-story', ttlMs, now, maxRequests: limit, ctx
    });
    if (search) {
      raws.push(search);
      let threadId = null;
      try {
        const hits = (JSON.parse(search.body).hits || []).filter((h) => /who is hiring\?/i.test(h.title || ''));
        const recent = hits.filter((h) => (new Date(now).getTime() - new Date(h.created_at).getTime()) / 86400000 <= 45);
        threadId = (recent[0] || hits[0])?.objectID || null;
      } catch (error) { ctx.errors.push(`hn search parse: ${String(error.message || error)}`); }
      if (threadId) {
        const thread = await cachedFetch({
          cacheDir, source, url: `https://hn.algolia.com/api/v1/items/${threadId}`,
          label: 'who-is-hiring-thread', ttlMs, now, maxRequests: limit, ctx
        });
        if (thread) raws.push(thread);
      }
    }
  } else {
    const raw = await cachedFetch({ cacheDir, source, url: source.url, label: source.id, ttlMs, now, maxRequests: limit, ctx });
    if (raw) raws.push(raw);
  }
  let jobs = [];
  if (raws.length) {
    const parser = PARSERS[source.adapter];
    if (!parser) ctx.errors.push(`no parser for adapter ${source.adapter}`);
    else {
      try { jobs = parser(raws, source) || []; }
      catch (error) { ctx.errors.push(`parse error: ${String(error.message || error)}`); }
    }
  }
  const unique = new Map();
  let duplicatesWithinSource = 0;
  for (const job of jobs) {
    const key = urlKeyFor(job.url);
    if (unique.has(key)) { duplicatesWithinSource += 1; continue; }
    unique.set(key, job);
  }
  return {
    jobs: [...unique.values()], rawItems: jobs.length, duplicatesWithinSource,
    requestsUsed: ctx.requestsUsed, errors: ctx.errors
  };
}

export function sourceStatsTemplate() {
  return { seen: 0, raw: 0, downloaded: 0, cached: 0, networkRequests: 0, duplicatesWithinSource: 0, newJobs: 0, ledgerDuplicates: 0, staleRefused: 0, eligible: 0, drafts: 0, refused: 0, errors: [] };
}
