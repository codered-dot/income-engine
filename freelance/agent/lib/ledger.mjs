import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { OUTCOME_STATUSES } from './outcomes.mjs';

export function jobIdFor(job) {
  const key = `${job.platform || ''}|${(job.url || '').trim().toLowerCase()}`;
  return 'job_' + crypto.createHash('sha256').update(key).digest('hex').slice(0, 12);
}

export function normalizeUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  try {
    const u = new URL(raw);
    u.hash = '';
    for (const key of [...u.searchParams.keys()]) {
      if (/^(utm_|ref$|source$|mc_|cmpid$)/i.test(key)) u.searchParams.delete(key);
    }
    let pathname = u.pathname.replace(/\/+$/, '');
    if (/(^|\.)freelancer\.com$/i.test(u.hostname)) pathname = pathname.toLowerCase().replace(/\.html$/i, '');
    if (/(^|\.)weworkremotely\.com$/i.test(u.hostname)) pathname = pathname.toLowerCase();
    // Keep www for hosts whose public pages reject the bare domain (PeoplePerHour WAF, freelancermap links).
    const keepWww = /(^|\.)(peopleperhour\.com|freelancermap\.de)$/i.test(u.hostname);
    const host = keepWww ? u.hostname.toLowerCase() : u.hostname.toLowerCase().replace(/^www\./, '');
    const query = u.searchParams.toString();
    return `${u.protocol}//${host}${pathname}${query ? '?' + query : ''}`;
  } catch {
    return raw.toLowerCase();
  }
}

export function urlKeyFor(url) {
  return crypto.createHash('sha256').update(normalizeUrl(url)).digest('hex').slice(0, 16);
}

export function titleKeyFor(title, company = '') {
  const clean = `${title || ''} ${company || ''}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return clean ? crypto.createHash('sha256').update(clean).digest('hex').slice(0, 16) : null;
}

export function contentHashFor(job) {
  if (job.contentHash) return job.contentHash;
  const text = `${job.title || ''}|${job.company || ''}|${String(job.description || '').replace(/\W+/g, ' ').toLowerCase().slice(0, 800)}`.trim();
  return text ? crypto.createHash('sha256').update(text).digest('hex') : null;
}

function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

function appendJsonl(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(value) + '\n');
}

export class Ledger {
  constructor(dir, options = {}) {
    this.dir = dir;
    this.seedDir = options.seedDir || null;
    this.files = {
      jobs: path.join(dir, 'jobs.jsonl'),
      proposals: path.join(dir, 'proposals.jsonl'),
      actions: path.join(dir, 'actions.jsonl'),
      refusals: path.join(dir, 'refusals.jsonl')
    };
    fs.mkdirSync(dir, { recursive: true });
  }

  jobs() { return readJsonl(this.files.jobs); }
  seedJobs() { return this.seedDir ? readJsonl(path.join(this.seedDir, 'jobs.jsonl')) : []; }
  seedProposals() { return this.seedDir ? readJsonl(path.join(this.seedDir, 'proposals.jsonl')) : []; }
  hasSeedProposal(jobId) { return this.seedProposals().some((row) => row.jobId === jobId); }
  allKnownJobs() { return [...this.jobs(), ...this.seedJobs()]; }
  proposals() { return readJsonl(this.files.proposals); }
  actions() { return readJsonl(this.files.actions); }
  refusals() { return readJsonl(this.files.refusals); }

  hasJob(jobId) {
    return this.allKnownJobs().some((row) => row.jobId === jobId);
  }

  // Stage 5: a job already in the live ledger can be re-checked once when the
  // scorer/services policy changes. Exact job id or URL only, never a fuzzy match.
  findExactLiveJob(job) {
    const jobId = job.jobId || jobIdFor(job);
    const urlKey = job.urlKey || urlKeyFor(job.url);
    return this.jobs().find((row) =>
      row.jobId === jobId || (urlKey && (row.urlKey || urlKeyFor(row.url)) === urlKey)
    ) || null;
  }

  // Seed rows are dry-run examples. A seed row that was refused (not drafted)
  // must not block the real live job with the same URL.
  findExactSeedJob(job) {
    const jobId = job.jobId || jobIdFor(job);
    const urlKey = job.urlKey || urlKeyFor(job.url);
    return this.seedJobs().find((row) =>
      row.jobId === jobId || (urlKey && (row.urlKey || urlKeyFor(row.url)) === urlKey)
    ) || null;
  }

  findDuplicate(job, jobId, options = {}) {
    const urlKey = job.urlKey || urlKeyFor(job.url);
    const contentHash = contentHashFor(job);
    const titleKey = job.titleKey || titleKeyFor(job.title, job.company);
    const rows = options.ignoreSeed ? this.jobs() : this.allKnownJobs();
    for (const row of rows) {
      const rowUrlKey = row.urlKey || urlKeyFor(row.url);
      if (row.jobId === jobId || (urlKey && rowUrlKey === urlKey)) return { jobId: row.jobId, reason: 'url_already_seen' };
      if (contentHash && (row.contentHash === contentHash || (!row.contentHash && contentHashFor(row) === contentHash))) {
        return { jobId: row.jobId, reason: 'content_hash_already_seen' };
      }
      if (titleKey && (row.titleKey || titleKeyFor(row.title, row.company)) === titleKey) {
        return { jobId: row.jobId, reason: 'title_already_seen' };
      }
    }
    return null;
  }

  recordJobSeen(job, extra = {}) {
    const jobId = job.jobId || jobIdFor(job);
    const now = extra.now || new Date().toISOString();
    const duplicate = this.findDuplicate(job, jobId, { ignoreSeed: Boolean(extra.ignoreSeed) });
    if (duplicate) {
      this.action({ type: 'dedupe_skip', platform: job.platform, jobId: duplicate.jobId, reason: duplicate.reason }, now);
      return { jobId: duplicate.jobId, duplicate: true, reason: duplicate.reason };
    }
    appendJsonl(this.files.jobs, {
      jobId, ref: job.ref || null, platform: job.platform || null, source: job.source || extra.source || null,
      title: job.title, company: job.company || null, url: job.url, urlKey: job.urlKey || urlKeyFor(job.url),
      contentHash: contentHashFor(job), titleKey: job.titleKey || titleKeyFor(job.title, job.company),
      publishedAt: job.publishedAt || null, fetchedAt: job.fetchedAt || now, seenAt: now, firstSeenAt: now,
      status: 'seen'
    });
    this.action({ type: 'job_seen', platform: job.platform, source: job.source || null, jobId }, now);
    return { jobId, duplicate: false };
  }

  updateJob(jobId, patch, now = new Date().toISOString()) {
    const rows = this.jobs();
    const i = rows.findIndex((row) => row.jobId === jobId);
    if (i < 0) throw new Error(`job not found: ${jobId}`);
    rows[i] = { ...rows[i], ...patch, updatedAt: now };
    fs.writeFileSync(this.files.jobs, rows.map((row) => JSON.stringify(row)).join('\n') + '\n');
  }

  hasProposal(jobId) {
    return this.proposals().some((row) => row.jobId === jobId);
  }

  recordProposal(jobId, data, now = new Date().toISOString()) {
    if (this.hasProposal(jobId)) {
      this.action({ type: 'dedupe_skip', platform: data.platform, jobId, reason: 'proposal_already_drafted' }, now);
      return { duplicate: true };
    }
    appendJsonl(this.files.proposals, { jobId, ...data, createdAt: now });
    this.action({ type: 'proposal_drafted', platform: data.platform, source: data.source || null, jobId, price: data.price }, now);
    return { duplicate: false };
  }

  action(entry, now = new Date().toISOString()) {
    appendJsonl(this.files.actions, { at: now, ...entry });
  }

  outcomeMarks() {
    return this.actions().filter((row) => row.type === 'draft_outcome');
  }

  recordOutcome({ draftId, status, note = '', amountEur = null, price = null, source = null, sourceName = null, serviceId = null, serviceName = null, title = null }, now = new Date().toISOString()) {
    if (!draftId) throw new Error('draftId is required');
    if (!OUTCOME_STATUSES.includes(status)) throw new Error(`invalid outcome status: ${status}`);
    const entry = {
      at: now, type: 'draft_outcome', draftId: String(draftId), status, note: String(note || ''),
      amountEur: amountEur == null ? null : Number(amountEur), price: price || null,
      source: source || null, sourceName: sourceName || null,
      serviceId: serviceId || null, serviceName: serviceName || null, title: title || null
    };
    appendJsonl(this.files.actions, entry);
    return entry;
  }

  refuse(entry, now = new Date().toISOString()) {
    const record = { at: now, ...entry };
    appendJsonl(this.files.refusals, record);
    appendJsonl(this.files.actions, { at: now, type: 'refusal', ...entry });
    return record;
  }

  countActions({ platform, type = 'proposal_drafted', since }) {
    const sinceMs = new Date(since).getTime();
    return this.actions().filter((row) =>
      (platform == null || row.platform === platform) && row.type === type && new Date(row.at).getTime() >= sinceMs
    ).length;
  }

  lastActionAt({ platform, type = 'proposal_drafted' }) {
    const rows = this.actions().filter((row) => row.platform === platform && row.type === type);
    if (!rows.length) return null;
    return rows.map((row) => row.at).sort().at(-1);
  }

  summary() {
    return {
      jobs: this.jobs().length,
      proposals: this.proposals().length,
      actions: this.actions().length,
      refusals: this.refusals().length
    };
  }
}
