import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function jobIdFor(job) {
  const key = `${job.platform || ''}|${(job.url || '').trim().toLowerCase()}`;
  return 'job_' + crypto.createHash('sha256').update(key).digest('hex').slice(0, 12);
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
  constructor(dir) {
    this.dir = dir;
    this.files = {
      jobs: path.join(dir, 'jobs.jsonl'),
      proposals: path.join(dir, 'proposals.jsonl'),
      actions: path.join(dir, 'actions.jsonl'),
      refusals: path.join(dir, 'refusals.jsonl')
    };
    fs.mkdirSync(dir, { recursive: true });
  }

  jobs() { return readJsonl(this.files.jobs); }
  proposals() { return readJsonl(this.files.proposals); }
  actions() { return readJsonl(this.files.actions); }
  refusals() { return readJsonl(this.files.refusals); }

  hasJob(jobId) {
    return this.jobs().some((row) => row.jobId === jobId);
  }

  recordJobSeen(job, extra = {}) {
    const jobId = job.jobId || jobIdFor(job);
    const now = extra.now || new Date().toISOString();
    if (this.hasJob(jobId)) {
      this.action({ type: 'dedupe_skip', platform: job.platform, jobId, reason: 'job_already_seen' }, now);
      return { jobId, duplicate: true };
    }
    appendJsonl(this.files.jobs, {
      jobId, ref: job.id || null, platform: job.platform, title: job.title,
      url: job.url, seenAt: now, status: 'seen'
    });
    this.action({ type: 'job_seen', platform: job.platform, jobId }, now);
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
    this.action({ type: 'proposal_drafted', platform: data.platform, jobId, price: data.price }, now);
    return { duplicate: false };
  }

  action(entry, now = new Date().toISOString()) {
    appendJsonl(this.files.actions, { at: now, ...entry });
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
      row.platform === platform && row.type === type && new Date(row.at).getTime() >= sinceMs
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
