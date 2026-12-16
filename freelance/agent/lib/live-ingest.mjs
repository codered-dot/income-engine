import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { normalizeUrl, urlKeyFor } from './ledger.mjs';
import { scoreJob } from './scorer.mjs';
import { FX_TO_EUR } from '../config/platforms.mjs';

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
  // Stage 8: a project listing that is still open until a future expiry is
  // not stale, even when its first posting date is older than 36 hours.
  if (job.expiryAt && new Date(job.expiryAt).getTime() > new Date(now).getTime()) return null;
  const ageHours = (new Date(now).getTime() - new Date(job.publishedAt).getTime()) / 3600000;
  if (Number.isNaN(ageHours)) return 'invalid_published_at';
  if (ageHours > maxAgeHours) return `older_than_${maxAgeHours}_hours`;
  if (ageHours < -1) return 'future_published_at';
  return null;
}

export function freshnessRefusal(job, source, now) {
  if (job.closed === true || /^(closed|filled)$/i.test(String(job.status || ''))) return 'job_closed';
  if (job.expiryAt && new Date(job.expiryAt).getTime() < new Date(now).getTime()) return 'expired';
  // Stage 8: freelancermap project listings are live until their own expiry.
  // Do not drop a still-active project only because it was first posted weeks ago.
  if (source?.adapter === 'freelancermap' && job.expiryAt && new Date(job.expiryAt).getTime() > new Date(now).getTime()) return null;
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

async function fetchRaw(url, extraHeaders = {}) {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: {
          'user-agent': USER_AGENT,
          accept: 'application/json, application/rss+xml, application/xml, text/xml, text/html;q=0.8, */*;q=0.5',
          ...extraHeaders
        },
        signal: AbortSignal.timeout(30000)
      });
      const body = await response.text();
      if (!response.ok) {
        const error = new Error(`HTTP ${response.status} for ${url}`);
        if ((response.status === 429 || response.status >= 500) && attempt < 3) {
          lastError = error;
          await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
          continue;
        }
        throw error;
      }
      const fetchedAt = new Date().toISOString();
      return {
        url, status: response.status, contentType: response.headers.get('content-type') || '',
        body, fetchedAt, sha256: crypto.createHash('sha256').update(body).digest('hex'), bytes: Buffer.byteLength(body)
      };
    } catch (error) {
      const retryable = error?.name === 'TimeoutError' || /fetch failed|network|ECONNRESET|ETIMEDOUT/i.test(String(error?.message || ''));
      if (retryable && attempt < 3) {
        lastError = error;
        await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
        continue;
      }
      throw error;
    }
  }
  throw lastError || new Error(`fetch failed for ${url}`);
}

async function cachedFetch({ cacheDir, source, url, label, ttlMs, now, maxRequests, ctx, headers }) {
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
    const raw = await fetchRaw(url, headers);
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

function walkJson(value, visit) {
  if (Array.isArray(value)) {
    for (const item of value) walkJson(item, visit);
  } else if (value && typeof value === 'object') {
    visit(value);
    for (const item of Object.values(value)) walkJson(item, visit);
  }
}

// Twine public jobs pages embed the listing JSON in window.__data.
export function parseTwineJobs(raws, source) {
  const byId = new Map();
  for (const raw of raws) {
    const m = String(raw.body || '').match(/window\.__data\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/);
    if (!m) continue;
    let data;
    try { data = JSON.parse(m[1]); } catch { continue; }
    walkJson(data, (node) => {
      if (!node || node.id == null || !node.text || node.budget == null) return;
      const id = String(node.id);
      const link = node.links?.main || (node.slug ? `https://www.twine.net/projects/${node.slug}` : '');
      if (!/^https?:\/\//i.test(link)) return;
      const publishedAt = isoDate(node.timestamp || node.approved_at || node.created_at);
      if (!publishedAt) return;
      const budgetCents = Number(node.budget);
      let budget = {};
      if (Number.isFinite(budgetCents) && budgetCents > 0) {
        const amount = budgetCents / 100;
        budget = { currency: 'USD', min: amount, max: amount, basis: 'fixed' };
      }
      const roleSkills = [];
      if (node.role) roleSkills.push(String(node.role));
      if (Array.isArray(node.roles)) for (const role of node.roles) roleSkills.push(String(role?.name || role?.title || role));
      if (Array.isArray(node.skills)) roleSkills.push(...node.skills.map(String));
      if (node.remote === true) roleSkills.push('remote');
      const job = {
        source: source.id, platform: source.id, sourceName: source.name,
        ref: id, title: stripHtml(node.text).slice(0, 300), company: node.company?.name || node.company_name || null,
        url: normalizeUrl(link), description: stripHtml(node.spec || '').slice(0, 6000),
        skills: roleSkills, budget,
        publishedAt, expiryAt: isoDate(node.expires_at || node.expiry_at),
        fetchedAt: raw.fetchedAt, sourceHomepage: source.homepage, attribution: source.attribution
      };
      const existing = byId.get(id);
      if (!existing || job.description.length > existing.description.length) byId.set(id, job);
    });
  }
  return [...byId.values()].filter((job) => job.title && job.url);
}

// Stage 7: authenticated source headers. The freelancermap session cookie is
// supplied through FREELANCERMAP_COOKIE and never stored in the repository.
export function sourceHeaders(source, env = process.env) {
  const headers = { ...(source?.headers || {}) };
  if (source?.authEnv && env?.[source.authEnv]) {
    headers.cookie = String(env[source.authEnv]);
    headers['x-requested-with'] = 'XMLHttpRequest';
  }
  return headers;
}

export function hasSourceSession(source, env = process.env) {
  return Boolean(source?.authEnv && env?.[source.authEnv]);
}

// freelancermap.de embeds ProjectSearch JSON in the public or logged-in /projekte page.
export function parseFreelancermapJobs(raws, source) {
  const all = new Map();
  for (const raw of Array.isArray(raws) ? raws : [raws]) {
    if (!raw) continue;
    const m = String(raw.body || '').match(/<script[^>]*data-component-name="ProjectSearch"[^>]*>([\s\S]*?)<\/script>/);
    if (!m) continue;
    let data;
    try { data = JSON.parse(m[1]); } catch { continue; }
    const results = Array.isArray(data.initialResults) ? data.initialResults : [];
    for (const r of results) {
      const slug = String(r.slug || '').trim();
      const title = stripHtml(r.title || '').slice(0, 300);
      if (!slug || !title) continue;
      const type = r.projectContractType?.type || r.contractType || '';
      const skills = [];
      for (const sub of r.subCategories || []) skills.push(String(sub?.name || sub?.nameDe || sub?.title || sub));
      for (const skill of Array.isArray(r.skills?.enabled) ? r.skills.enabled : []) {
        const name = skill?.localizedName || skill?.nameDe || skill?.nameEn;
        if (name) skills.push(String(name));
      }
      if (type === 'employee_leasing') skills.push('Arbeitnehmerüberlassung');
      else if (type) skills.push(type);
      let budget = {};
      if (typeof r.budget === 'string') budget = parseBudget(r.budget);
      else if (r.budget && typeof r.budget === 'object' && (r.budget.currency || r.budget.min || r.budget.max)) budget = r.budget;
      const job = {
        source: source.id, platform: source.id, sourceName: source.name,
        ref: r.id == null ? null : String(r.id),
        title, company: r.company || r.poster?.company || null,
        url: normalizeUrl(`https://www.freelancermap.de/projekt/${slug}`),
        description: stripHtml(r.description || '').slice(0, 6000),
        skills, budget, publishedAt: isoDate(r.created), fetchedAt: raw.fetchedAt,
        expiryAt: isoDate(r.expires) || null,
        contractType: type || null,
        remoteInPercent: r.projectContractType?.remoteInPercent ?? r.remoteInPercent ?? null,
        applicationsPaused: Boolean(r.applicationsPaused),
        closed: Boolean(r.applicationsPaused),
        searchQuery: raw.query || null,
        sourceHomepage: source.homepage, attribution: source.attribution
      };
      const prev = all.get(job.ref || job.url);
      if (!prev) all.set(job.ref || job.url, job);
      else if ((job.description || '').length > (prev.description || '').length) all.set(job.ref || job.url, { ...prev, ...job, skills: [...new Set([...(prev.skills || []), ...(job.skills || [])])] });
    }
  }
  return [...all.values()].filter((job) => job.title && job.url && job.publishedAt);
}

// freelancermap.de project detail pages embed ProjectShow JSON with the real
// budget (amountInCents) and expiry; search results usually carry budget: null.
export function parseFreelancermapDetail(html, job) {
  const m = String(html || '').match(/<script[^>]*data-component-name="ProjectShow"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return job;
  let data;
  try { data = JSON.parse(m[1]); } catch { return job; }
  const p = data?.project || {};
  const cents = Number(p.budget?.amountInCents);
  const code = String(p.budget?.currency?.code || '').toUpperCase();
  if (code && FX_TO_EUR[code] && Number.isFinite(cents) && cents > 0) {
    const amount = Math.round(cents) / 100;
    job.budget = { currency: code, min: amount, max: amount, basis: 'fixed' };
    job.budgetUnconfirmed = false;
  } else if (p.budget == null) {
    // Budget is genuinely hidden or not set; leave whatever the listing had.
  }
  if (p.expires) job.expiryAt = isoDate(p.expires);
  if (p.created) job.publishedAt = isoDate(p.created) || job.publishedAt;
  if (p.title) job.title = stripHtml(p.title).slice(0, 300) || job.title;
  if (p.description) {
    const desc = stripHtml(p.description).slice(0, 6000);
    if (desc.length >= 50) job.description = desc;
  }
  if (p.active === false || p.isArchived === true || p.applicationsPaused === true) job.closed = true;
  const contractType = p.projectContractType?.type || p.contractType?.contractType || p.contractType;
  if (typeof contractType === 'string' && contractType) job.contractType = contractType;
  if (p.projectContractType?.remoteInPercent != null) job.remoteInPercent = p.projectContractType.remoteInPercent;
  if (p.workload != null) job.workload = p.workload;
  job.detailFetched = true;
  return job;
}

export function parseArbeitnowJobs(raws, source) {
  const raw = raws[0];
  if (!raw) return [];
  const data = JSON.parse(raw.body);
  const rows = Array.isArray(data.data) ? data.data : Array.isArray(data) ? data : [];
  return rows.map((j) => {
    const skills = [...(Array.isArray(j.tags) ? j.tags : []), ...(Array.isArray(j.job_types) ? j.job_types : [])];
    if (j.location) skills.push(String(j.location));
    if (j.remote === true) skills.push('remote');
    return {
      source: source.id, platform: source.id, sourceName: source.name,
      ref: j.slug || null, title: decodeEntities(j.title || '').trim().slice(0, 300),
      company: j.company_name || null, url: normalizeUrl(j.url || ''),
      description: stripHtml(decodeEntities(j.description || '')).slice(0, 6000),
      skills, budget: {}, publishedAt: isoDate(j.created_at), fetchedAt: raw.fetchedAt,
      sourceHomepage: source.homepage, attribution: source.attribution
    };
  }).filter((j) => j.title && j.url);
}

export function parsePeoplePerHourFeedJobs(raws, source) {
  const raw = raws.find((r) => r.label === 'feed') || raws[0];
  if (!raw) return [];
  return parseRssBlocks(raw.body).map((block) => {
    const title = decodeEntities(rssTag(block, 'title')).trim();
    const link = normalizeUrl(decodeEntities(rssTag(block, 'link')));
    if (!title || !link) return null;
    const id = (link.match(/-(\d+)$/) || [])[1] || null;
    return {
      source: source.id, platform: source.id, sourceName: source.name,
      ref: id, title, company: null, url: link,
      description: stripHtml(rssTag(block, 'description') || '').slice(0, 6000),
      skills: [], budget: {}, budgetUnconfirmed: true,
      publishedAt: isoDate(rssTag(block, 'pubDate') || rssTag(block, 'dc:date')),
      fetchedAt: raw.fetchedAt, sourceHomepage: source.homepage, attribution: source.attribution
    };
  }).filter((job) => job && job.title && job.url && job.publishedAt);
}

function parsePphPriceLine(line, basis = 'fixed') {
  const raw = String(line || '');
  if (!raw) return {};
  const symbol = raw.match(/[£$€₹]/);
  let currency = null;
  if (symbol) currency = symbol[0] === '£' ? 'GBP' : symbol[0] === '$' ? 'USD' : symbol[0] === '€' ? 'EUR' : 'INR';
  let main = raw.split(/\(approx/i)[0];
  if (!currency) {
    const code = raw.match(/\b(USD|EUR|GBP|INR)\b/i);
    if (!code) return {};
    currency = code[1].toUpperCase();
  }
  const re = currency === 'USD' ? /\$\s*([\d,]+(?:\.\d+)?)\s*(k)?/gi
    : currency === 'GBP' ? /£\s*([\d,]+(?:\.\d+)?)\s*(k)?/gi
      : currency === 'EUR' ? /€\s*([\d,]+(?:\.\d+)?)\s*(k)?/gi
        : /₹\s*([\d,]+(?:\.\d+)?)\s*(k)?/gi;
  const amounts = [];
  for (const m of main.matchAll(re)) {
    const n = Number(m[1].replace(/,/g, '')) * (m[2] ? 1000 : 1);
    if (Number.isFinite(n) && n > 0) amounts.push(n);
  }
  if (!amounts.length) return {};
  return { currency, min: Math.min(...amounts), max: Math.max(...amounts), basis };
}

export function parsePeoplePerHourDetail(markdown, job) {
  const md = String(markdown || '');
  const finalUrl = (md.match(/^Final URL:\s*(https?:\/\/\S+)/mi) || [])[1] || null;
  const afterDesc = md.split(/###\s*Description/i)[1] || '';
  const descSlice = afterDesc.split(/\n(?:###|#####|!\[Image)/i)[0] || '';
  const cleaned = descSlice
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_>#`]/g, '')
    .replace(/^\s*Experience Level:\s*\S+\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const price = {};
  let basis = 'fixed';
  for (const [label, thisBasis] of [['Fixed Price', 'fixed'], ['Hourly', 'hourly']]) {
    const idx = md.search(new RegExp(label, 'i'));
    if (idx < 0) continue;
    const chunk = md.slice(idx, idx + 260);
    const line = (chunk.match(/(?:[£$€₹]|USD|EUR|GBP)\s*\d[\d,.]*\s*k?[^\n]*/i) || [])[0];
    if (line) {
      const parsed = parsePphPriceLine(line, thisBasis);
      if (parsed.currency) { Object.assign(price, parsed); basis = thisBasis; break; }
    }
  }
  job.description = (cleaned.length >= 50 ? cleaned : job.description).slice(0, 6000);
  if (finalUrl && /^https:\/\/www\.peopleperhour\.com\/freelance-jobs\//.test(finalUrl)) job.url = normalizeUrl(finalUrl);
  if (price.currency) {
    job.budget = { ...price, basis };
    job.budgetUnconfirmed = false;
  } else {
    job.budgetUnconfirmed = true;
  }
  job.detailFetched = true;
  return job;
}

export function parseContraJobs(raws, source) {
  const raw = raws[0];
  if (!raw) return [];
  const m = String(raw.body || '').match(/<script id="vike_pageContext" type="application\/json">([\s\S]*?)<\/script>/);
  if (!m) return [];
  let data;
  try { data = JSON.parse(m[1]); } catch { return []; }
  const records = data?.publicAppConfiguration?.relayRecordMap || {};
  const jobs = [];
  const seen = new Set();
  walkJson(data, (node) => {
    if (node.__typename !== 'JobPosting' || !node.slug || !node.title) return;
    const slug = String(node.slug);
    if (seen.has(slug)) return;
    seen.add(slug);
    const jobRef = node.job?.__ref;
    const jobRecord = jobRef ? records[jobRef] : null;
    const status = jobRecord?.status || null;
    const title = stripHtml(node.title).slice(0, 300);
    jobs.push({
      source: source.id, platform: source.id, sourceName: source.name,
      ref: node.analyticsId == null ? node.id : String(node.analyticsId),
      title, company: null, url: normalizeUrl(`https://contra.com/jobs/${slug}`),
      description: `Contra public listing (${status || 'unknown'}). ${title}`,
      skills: [], budget: {}, closed: Boolean(status && status !== 'OPEN'), status,
      publishedAt: isoDate(node.approvedAt), fetchedAt: raw.fetchedAt,
      sourceHomepage: source.homepage, attribution: source.attribution
    });
  });
  return jobs.filter((job) => job.title && job.url && job.publishedAt);
}

export const PARSERS = {
  freelancer_rss: jobsFromFreelancer,
  rss_generic: jobsFromGenericRss,
  remotive: jobsFromRemotive,
  jobicy: jobsFromJobicy,
  remoteok: jobsFromRemoteOk,
  himalayas: jobsFromHimalayas,
  workingnomads: jobsFromWorkingNomads,
  hn: jobsFromHn,
  twine: parseTwineJobs,
  freelancermap: parseFreelancermapJobs,
  arbeitnow: parseArbeitnowJobs,
  peopleperhour: parsePeoplePerHourFeedJobs,
  contra: parseContraJobs
};

export async function collectSource(source, { cacheDir, now, log, maxRequests }) {
  const ttlMs = (source.requestBudget.cacheTtlMinutes || 30) * 60000;
  const ctx = { requestsUsed: 0, errors: [], log: log || (() => {}) };
  const limit = Math.max(0, Math.min(source.requestBudget.perRun, maxRequests ?? source.requestBudget.perRun));
  const raws = [];
  if (source.adapter === 'freelancer_rss') {
    for (const feed of source.feeds || []) {
      if (ctx.requestsUsed >= limit) break;
      const raw = await cachedFetch({ cacheDir, source, url: feed.url, label: feed.id, ttlMs, now, maxRequests: limit, ctx });
      if (raw) raws.push(raw);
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
  } else if (source.adapter === 'twine') {
    const pages = Math.max(1, source.pages || 1);
    for (let page = 1; page <= pages; page += 1) {
      if (ctx.requestsUsed >= limit) break;
      const url = page === 1 ? source.url : `${source.url}?page=${page}`;
      const raw = await cachedFetch({ cacheDir, source, url, label: `jobs-page-${page}`, ttlMs, now, maxRequests: limit, ctx });
      if (raw) raws.push(raw);
    }
  } else if (source.adapter === 'freelancermap') {
    // Stage 8: read the default logged-in feed plus keyword searches that cover
    // the services we actually sell. 1 + queries requests, then detail reads.
    const raw = await cachedFetch({
      cacheDir, source, url: source.url, label: source.id,
      headers: sourceHeaders(source), ttlMs, now, maxRequests: limit, ctx
    });
    if (raw) raws.push({ ...raw, query: null });
    for (const query of source.queries || []) {
      if (ctx.requestsUsed >= limit) break;
      const url = `${source.url}?query=${encodeURIComponent(query)}&sort=1`;
      const result = await cachedFetch({
        cacheDir, source, url, label: `query-${query}`,
        headers: sourceHeaders(source), ttlMs, now, maxRequests: limit, ctx
      });
      if (result) raws.push({ ...result, query });
    }
  } else {
    const raw = await cachedFetch({
      cacheDir, source, url: source.url, label: source.adapter === 'peopleperhour' ? 'feed' : source.id,
      headers: sourceHeaders(source), ttlMs, now, maxRequests: limit, ctx
    });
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
  if (source.adapter === 'peopleperhour' && jobs.length) {
    const ranked = jobs.map((job, index) => {
      let pre = { score: 0, serviceId: null, hardFlags: [] };
      try { pre = scoreJob(job); } catch { /* pre-rank is best effort */ }
      return { job, index, pre };
    }).filter(({ pre }) => pre.serviceId && !(pre.hardFlags || []).length && pre.score >= 38)
      .sort((a, b) => (b.pre.score || 0) - (a.pre.score || 0) || a.index - b.index)
      .slice(0, source.detailLimit || 8);
    for (let index = 0; index < ranked.length; index += 1) {
      const { job } = ranked[index];
      if (ctx.requestsUsed >= limit) break;
      const raw = await cachedFetch({
        cacheDir, source, url: `https://r.jina.ai/${job.url}`,
        label: `detail-${job.ref || crypto.createHash('sha256').update(job.url).digest('hex').slice(0, 10)}`,
        ttlMs, now, maxRequests: limit, ctx
      });
      if (raw) {
        if (/Max challenge attempts exceeded/i.test(raw.body) || raw.body.length < 1000) {
          ctx.errors.push(`detail ${job.ref}: reader got a WAF challenge instead of the job page`);
          continue;
        }
        try { parsePeoplePerHourDetail(raw.body, job); }
        catch (error) { ctx.errors.push(`detail parse ${job.ref}: ${String(error.message || error)}`); }
      }
      // Space detail reads out so the reader proxy and PeoplePerHour do not see a burst.
      if (index < ranked.length - 1) await new Promise((resolve) => setTimeout(resolve, 400));
    }
  }
  if (source.adapter === 'freelancermap' && jobs.length) {
    const ranked = jobs.map((job, index) => {
      let pre = { score: 0, serviceId: null, hardFlags: [] };
      try { pre = scoreJob(job); } catch { /* pre-rank is best effort */ }
      return { job, index, pre };
    }).filter(({ job, pre }) => !job.budget?.currency && pre.serviceId && !(pre.hardFlags || []).length && !(pre.reasons || []).some((r) => /STACK_NOT_OFFERED/.test(r)))
      .sort((a, b) => (b.pre.score || 0) - (a.pre.score || 0) || a.index - b.index)
      .slice(0, source.detailLimit || 8);
    for (const { job } of ranked) {
      if (ctx.requestsUsed >= limit) break;
      const raw = await cachedFetch({
        cacheDir, source, url: job.url,
        label: `detail-${job.ref || crypto.createHash('sha256').update(job.url).digest('hex').slice(0, 10)}`,
        headers: sourceHeaders(source), ttlMs, now, maxRequests: limit, ctx
      });
      if (raw) {
        try { parseFreelancermapDetail(raw.body, job); }
        catch (error) { ctx.errors.push(`detail parse ${job.ref}: ${String(error.message || error)}`); }
      }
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
