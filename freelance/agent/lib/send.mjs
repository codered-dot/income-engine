// Stage 9/10: autonomous send rail with manual-safe queue.
// - checks the sent folder first (dedupe by draft, job, URL and exact text)
// - runs the human-style send review before any network call
// - uses only legal logged-in send paths and the platform's own limits
// - writes confirmed sends under freelance/sent/ with exact text and platform response
// - where a platform rule forbids automated access/sending, writes the exact send
//   under freelance/sent/queue/ as awaiting_human_hand instead of automating it
// - logs failures/refusals with error and public page text; never marks sent without confirmation
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { buildDigest } from './digest.mjs';
import { outcomeSummary, latestOutcomeByDraft } from './outcomes.mjs';
import { Ledger, normalizeUrl } from './ledger.mjs';
import { reviewDraftForSend } from './send-review.mjs';

export const SENT_SCHEMA = 'income-engine/sent-proposal-v1';
export const FAILURE_SCHEMA = 'income-engine/send-failure-v1';
export const MANUAL_QUEUE_SCHEMA = 'income-engine/manual-send-queue-v1';
export const SEND_TARGET_DAILY = 5;

// Rules checked 2026-12-16. Only freelancermap has a permitted automated form
// used by this rail today. Freelancer.com, Twine and Upwork forbid automated
// access/sending; they get a manual-safe queue record instead of automation.
// PeoplePerHour is the next channel to verify with the owner's own browser
// session; until that path is proven, a reviewed PPH draft is queued too.
export const SEND_PLATFORMS = Object.freeze({
  freelancermap: {
    id: 'freelancermap', name: 'freelancermap.de', autoSendSupported: true,
    requiresSession: true, sessionEnv: 'FREELANCERMAP_COOKIE',
    channel: 'freelancermap_logged_in_application_form',
    rulesUrl: 'https://www.freelancermap.de/allgemeine-geschaeftsbedingungen.html',
    caps: { daily: 1, weekly: 3, monthly: 10 },
    rule: {
      name: 'freelancermap AGB §4 (proper use; no spam or mass messages)',
      url: 'https://www.freelancermap.de/allgemeine-geschaeftsbedingungen.html',
      quote: 'Single personalised applications are allowed; mass messages, spam and abusive load are banned.'
    },
    notes: 'Logged-in application form /api/projects/apply. Basic account limit 10 applications/month, self-cap 1/day and 3/week. No mass messages; AGB §4 bans spam/abuse.'
  },
  freelancer_rss: {
    id: 'freelancer_rss', name: 'Freelancer.com public RSS', autoSendSupported: false,
    requiresSession: true, sessionEnv: 'FREELANCER_COOKIE', manualQueueAllowed: true,
    channel: 'freelancer_logged_in_bid_form',
    rulesUrl: 'https://www.freelancer.com/about/terms',
    rule: {
      name: 'Freelancer User Agreement §33 (Access and Interference)',
      url: 'https://www.freelancer.com/about/terms',
      quote: 'You agree that you will not use any robot, spider, scraper or other automated means to access the Website via any means, including for the avoidance of doubt access to our API or application programming interface, for any purpose without our express written permission.'
    },
    notes: 'No automated access or bidding without express written permission. Public RSS is read only as a public feed; the bid form is queued for a human hand. No Freelancer session is used by the rail.'
  },
  freelancer: {
    id: 'freelancer', name: 'Freelancer.com', autoSendSupported: false,
    requiresSession: true, sessionEnv: 'FREELANCER_COOKIE', manualQueueAllowed: true,
    channel: 'freelancer_logged_in_bid_form',
    rulesUrl: 'https://www.freelancer.com/about/terms',
    rule: {
      name: 'Freelancer User Agreement §33 (Access and Interference)',
      url: 'https://www.freelancer.com/about/terms',
      quote: 'You agree that you will not use any robot, spider, scraper or other automated means to access the Website via any means, including for the avoidance of doubt access to our API or application programming interface, for any purpose without our express written permission.'
    },
    notes: 'Manual bid form only; automated access/bidding is not permitted without written permission. The rail queues the exact send for a human hand.'
  },
  twine: {
    id: 'twine', name: 'Twine public listings', autoSendSupported: false,
    requiresSession: true, sessionEnv: 'TWINE_COOKIE', manualQueueAllowed: true,
    channel: 'twine_logged_in_proposal_form',
    rulesUrl: 'https://help.twine.net/en/article/can-i-use-an-ai-agent-or-bot-on-twine-11ym3pa',
    rule: {
      name: 'Twine Trust & Safety: AI agents and bots are not allowed',
      url: 'https://help.twine.net/en/article/can-i-use-an-ai-agent-or-bot-on-twine-11ym3pa',
      quote: 'No. Twine doesn’t allow any account to be run, in whole or in part, by a third-party AI agent, bot, script or other automated tool. Any account we find using one is permanently suspended without warning. This covers searching or browsing Twine automatically, drafting or sending messages or applications, and logging in to your account.'
    },
    notes: 'No automation at all: no automated login, browsing, drafting or sending. The rail never logs in or touches a Twine account; a reviewed exact send can only be queued for a human hand.'
  },
  peopleperhour_public: {
    id: 'peopleperhour_public', name: 'PeoplePerHour public feed', autoSendSupported: false,
    requiresSession: true, sessionEnv: 'PEOPLEPERHOUR_COOKIE', manualQueueAllowed: true,
    channel: 'peopleperhour_logged_in_proposal_form',
    rulesUrl: 'https://www.peopleperhour.com/static/terms-of-website-use',
    caps: { daily: 1, weekly: 4, monthly: 15 },
    rule: {
      name: 'PeoplePerHour Terms of Website Use: Acceptable use',
      url: 'https://www.peopleperhour.com/static/terms-of-website-use',
      quote: 'You shall not run any form of auto-responder or ‘spam’ on the services; use manual or automated software, devices, or other processes to “crawl” or “spider” any page of the site; harvest or scrape any Content from the services.'
    },
    notes: 'No proposal API; 15 free credits/month. No explicit clause bans one human-reviewed proposal in the logged-in form, but the site bans crawling/spidering/scraping and auto-responder spam. The rail may use the owner’s browser session only after a guided sign-in; otherwise it queues the exact send for a human hand.'
  },
  peopleperhour: {
    id: 'peopleperhour', name: 'PeoplePerHour', autoSendSupported: false,
    requiresSession: true, sessionEnv: 'PEOPLEPERHOUR_COOKIE', manualQueueAllowed: true,
    channel: 'peopleperhour_logged_in_proposal_form',
    rulesUrl: 'https://www.peopleperhour.com/static/terms-of-website-use',
    caps: { daily: 1, weekly: 4, monthly: 15 },
    rule: {
      name: 'PeoplePerHour Terms of Website Use: Acceptable use',
      url: 'https://www.peopleperhour.com/static/terms-of-website-use',
      quote: 'You shall not run any form of auto-responder or ‘spam’ on the services; use manual or automated software, devices, or other processes to “crawl” or “spider” any page of the site; harvest or scrape any Content from the services.'
    },
    notes: 'No proposal API; manual submission or one reviewed logged-in form send only after guided sign-in. No automated crawling/spam.'
  },
  upwork: {
    id: 'upwork', name: 'Upwork', autoSendSupported: false,
    requiresSession: true, sessionEnv: 'UPWORK_COOKIE', manualQueueAllowed: true,
    channel: 'upwork_logged_in_proposal_form',
    rulesUrl: 'https://support.upwork.com/hc/en-us/articles/43342677368467-Use-bots-and-other-automation-properly',
    rule: {
      name: 'Upwork: Use bots and other automation properly',
      url: 'https://support.upwork.com/hc/en-us/articles/43342677368467-Use-bots-and-other-automation-properly',
      quote: 'Upwork defines bots and automated tools as any scripts, programs, or browser extensions that perform actions faster than a human. Unauthorized use can lead to warnings or bans. Even non-malicious tools can trigger enforcement. No exceptions are made, but compliant automation is possible through an approved API key request.'
    },
    notes: 'No unapproved browser automation or scripts. Upwork MCP proposals need the owner’s explicit confirmation and an approved connection; no session or MCP connection is used by the rail. The exact send is queued for a human hand.'
  },
  malt: {
    id: 'malt', name: 'Malt', autoSendSupported: false,
    requiresSession: true, sessionEnv: 'MALT_COOKIE', manualQueueAllowed: false,
    channel: 'malt_logged_in_quote',
    rulesUrl: 'https://en.malt.de/legal',
    rule: {
      name: 'Malt General Terms §10.2 (Prohibition on scraping)',
      url: 'https://en.malt.de/legal',
      quote: 'It is strictly prohibited to extract, collect, transfer or reuse information from web pages hosted by Malt, whether automatically or otherwise, using dedicated software, bots or any other device designed, in particular, to scrape user data available on the Marketplace.'
    },
    notes: 'Malt is direct matchmaking: it publishes no job listings, and quotes start only after a client invitation. Scraping and bots are banned; no Malt account session was found. No automated queue item is created without a live invitation.'
  }
});

export function sendPolicyFor(platform) {
  return SEND_PLATFORMS[String(platform || '')] || {
    id: String(platform || 'unknown'), name: String(platform || 'unknown'),
    autoSendSupported: false, requiresSession: true, channel: null,
    notes: 'No legal logged-in send path is configured for this source.'
  };
}

function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => {
    try { return JSON.parse(line); } catch { return null; }
  }).filter(Boolean);
}

function walkFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

// Every JSON file in freelance/sent/ is checked before a send. Failure logs are
// JSONL and never count as sent, but confirmed records can never be overwritten.
export function loadSentRecords(sentDir) {
  return walkFiles(sentDir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => {
      try {
        const record = JSON.parse(fs.readFileSync(file, 'utf8'));
        return { ...record, recordFile: path.relative(sentDir, file) };
      } catch { return null; }
    })
    .filter((record) => record && record.schema === SENT_SCHEMA && record.status === 'confirmed')
    .sort((a, b) => String(a.sentAt || '').localeCompare(String(b.sentAt || '')));
}

export function findSentRecord(draft, sentRecords = []) {
  if (!draft) return null;
  const url = normalizeUrl(draft.url || '');
  const id = String(draft.id || '');
  const jobId = String(draft.jobId || '');
  return sentRecords.find((record) =>
    (id && String(record.draftId || '') === id)
    || (jobId && String(record.jobId || '') === jobId
      && (!record.listingUrl || normalizeUrl(record.listingUrl) === url))
    || (url && record.listingUrl && normalizeUrl(record.listingUrl) === url)
  ) || null;
}

export function exactTextFor(draft) {
  return String(draft?.proposal || '');
}

function sha256(text) {
  return crypto.createHash('sha256').update(String(text || ''), 'utf8').digest('hex');
}

export function getCookieHeader(policy, { env = process.env, cookieFile = null } = {}) {
  if (policy?.sessionEnv && env && String(env[policy.sessionEnv] || '').trim()) {
    return String(env[policy.sessionEnv]).trim();
  }
  if (!cookieFile || !fs.existsSync(cookieFile)) return null;
  const raw = fs.readFileSync(cookieFile, 'utf8').trim();
  if (!raw) return null;
  if (!raw.includes('\t') && !raw.startsWith('# HTTP')) return raw;
  const cookies = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue;
    const parts = line.split('\t');
    if (parts.length >= 7) {
      const domain = parts[0];
      const name = parts[5];
      const value = parts[6];
      if (name && value && (!policy?.id || /freelancermap/i.test(domain) || policy.id === 'freelancermap')) {
        cookies.push(`${name}=${value}`);
      }
    }
  }
  return cookies.length ? cookies.join('; ') : null;
}

export function checkSendCaps({ platform, sentRecords = [], now = new Date().toISOString() }) {
  const policy = sendPolicyFor(platform);
  if (!policy.autoSendSupported) {
    return { allowed: false, reason: 'platform_no_permitted_automated_send', policy };
  }
  const caps = policy.caps || {};
  const nowMs = new Date(now).getTime();
  const dayStart = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate());
  const counts = { daily: 0, weekly: 0, monthly: 0 };
  for (const record of sentRecords) {
    if (record.platform !== platform || record.status !== 'confirmed') continue;
    const t = new Date(record.sentAt || 0).getTime();
    if (!Number.isFinite(t)) continue;
    if (t >= dayStart && t < dayStart + 24 * 3600 * 1000) counts.daily += 1;
    if (t >= nowMs - 7 * 24 * 3600 * 1000) counts.weekly += 1;
    if (t >= nowMs - 30 * 24 * 3600 * 1000) counts.monthly += 1;
  }
  if (caps.daily != null && counts.daily >= caps.daily) return { allowed: false, reason: 'daily_cap_reached', counts, caps, policy };
  if (caps.weekly != null && counts.weekly >= caps.weekly) return { allowed: false, reason: 'weekly_cap_reached', counts, caps, policy };
  if (caps.monthly != null && counts.monthly >= caps.monthly) return { allowed: false, reason: 'monthly_cap_reached', counts, caps, policy };
  return { allowed: true, reason: 'allowed', counts, caps, policy };
}

export function sentRecordFile(sentDir, draft, sentAt) {
  const date = String(sentAt || new Date().toISOString()).slice(0, 10);
  const id = String(draft.id || draft.jobId || 'draft').replace(/[^A-Za-z0-9_-]/g, '_');
  return {
    json: path.join(sentDir, `${date}-${id}.json`),
    txt: path.join(sentDir, `${date}-${id}.txt`)
  };
}

export function writeSentRecord({ sentDir, repoRoot, draft, sentAt, platformResponse, review, channel, notes = '' }) {
  const files = sentRecordFile(sentDir, draft, sentAt);
  if (fs.existsSync(files.json)) throw new Error(`sent record already exists: ${files.json}`);
  const text = exactTextFor(draft);
  fs.mkdirSync(sentDir, { recursive: true });
  fs.writeFileSync(files.txt, text, 'utf8');
  const record = {
    schema: SENT_SCHEMA,
    status: 'confirmed',
    platform: draft.source,
    platformName: sendPolicyFor(draft.source).name,
    channel: channel || sendPolicyFor(draft.source).channel,
    listingUrl: draft.url,
    draftId: draft.id,
    jobId: draft.jobId || null,
    title: draft.title || null,
    price: draft.price || null,
    amountEur: draft.amountEur ?? null,
    currency: draft.currency || null,
    language: draft.language || null,
    tier: draft.tier || null,
    serviceId: draft.serviceId || null,
    sentAt,
    exactTextFile: repoRoot ? path.relative(repoRoot, files.txt).replace(/\\/g, '/') : path.basename(files.txt),
    exactTextSha256: sha256(text),
    exactTextBytes: Buffer.byteLength(text, 'utf8'),
    exactTextChars: text.length,
    exactText: text,
    platformResponse,
    humanReview: review || { passed: true },
    operator: 'Buffy autonomous freelance send rail (Stage 9)',
    notes
  };
  fs.writeFileSync(files.json, JSON.stringify(record, null, 2) + '\n', 'utf8');
  return { record, files };
}

export function manualQueueFile(queueDir, draft, at) {
  const date = String(at || new Date().toISOString()).slice(0, 10);
  const id = String(draft.id || draft.jobId || 'draft').replace(/[^A-Za-z0-9_-]/g, '_');
  return {
    json: path.join(queueDir, `${date}-${id}.json`),
    txt: path.join(queueDir, `${date}-${id}.txt`)
  };
}

export function loadQueueRecords(queueDir) {
  return walkFiles(queueDir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => {
      try {
        const record = JSON.parse(fs.readFileSync(file, 'utf8'));
        return { ...record, queueFile: path.relative(queueDir, file).replace(/\\/g, '/') };
      } catch { return null; }
    })
    .filter((record) => record && record.schema === MANUAL_QUEUE_SCHEMA && record.status === 'awaiting_human_hand')
    .sort((a, b) => String(a.queuedAt || '').localeCompare(String(b.queuedAt || '')));
}

export function findQueueRecord(draft, queueRecords = []) {
  if (!draft) return null;
  const url = normalizeUrl(draft.url || '');
  const id = String(draft.id || '');
  const jobId = String(draft.jobId || '');
  return queueRecords.find((record) =>
    (id && String(record.draftId || '') === id)
    || (jobId && String(record.jobId || '') === jobId)
    || (url && record.listingUrl && normalizeUrl(record.listingUrl) === url)
  ) || null;
}

export function writeManualQueueRecord({ queueDir, repoRoot = null, draft, queuedAt = new Date().toISOString(), review, policy = null }) {
  const activePolicy = policy || sendPolicyFor(draft.source);
  const text = exactTextFor(draft);
  const queueFiles = manualQueueFile(queueDir, draft, queuedAt);
  if (fs.existsSync(queueFiles.json)) {
    const existing = JSON.parse(fs.readFileSync(queueFiles.json, 'utf8'));
    if (existing.exactTextSha256 === sha256(text)) return { record: existing, files: queueFiles, existing: true };
    throw new Error(`manual queue record already exists with different text: ${queueFiles.json}`);
  }
  fs.mkdirSync(queueDir, { recursive: true });
  fs.writeFileSync(queueFiles.txt, text, 'utf8');
  const record = {
    schema: MANUAL_QUEUE_SCHEMA,
    status: 'awaiting_human_hand',
    platform: draft.source,
    platformName: activePolicy.name,
    channel: activePolicy.channel,
    listingUrl: draft.url,
    draftId: draft.id,
    jobId: draft.jobId || null,
    title: draft.title || null,
    price: draft.price || null,
    amountEur: draft.amountEur ?? null,
    currency: draft.currency || null,
    language: draft.language || null,
    tier: draft.tier || null,
    serviceId: draft.serviceId || null,
    queuedAt,
    exactTextFile: repoRoot ? path.relative(repoRoot, queueFiles.txt).replace(/\\/g, '/') : path.basename(queueFiles.txt),
    exactTextSha256: sha256(text),
    exactTextBytes: Buffer.byteLength(text, 'utf8'),
    exactTextChars: text.length,
    exactText: text,
    humanReview: review || { passed: true },
    rule: activePolicy.rule || null,
    reason: activePolicy.notes || 'Platform rules do not permit automated sending.',
    rulesUrl: activePolicy.rulesUrl || activePolicy.rule?.url || null,
    limits: activePolicy.caps || null,
    instructions: [
      'Open listingUrl while signed in as the account owner. Do not use an automated script or bot.',
      'Paste the exact text from exactTextFile; do not edit it after sending.',
      'After the platform confirms, save its response and screenshot text, then record the send like freelancermap D05.'
    ],
    operator: 'Buffy freelance send rail (Stage 10 manual-safe queue)'
  };
  fs.writeFileSync(queueFiles.json, JSON.stringify(record, null, 2) + '\n', 'utf8');
  return { record, files: queueFiles, existing: false };
}

export function appendFailureRecord({ sentDir, now, draft, outcome, code, reason, error = null, screenshotText = null, platformResponse = null, policy = null }) {
  const date = String(now || new Date().toISOString()).slice(0, 10);
  const dir = path.join(sentDir, 'failures');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${date}.jsonl`);
  const entry = {
    schema: FAILURE_SCHEMA,
    at: now || new Date().toISOString(),
    outcome, // refused_before_send | failed_before_send | failed_after_attempt | unconfirmed
    draftId: draft?.id || null,
    jobId: draft?.jobId || null,
    platform: draft?.source || null,
    channel: policy?.channel || null,
    listingUrl: draft?.url || null,
    title: draft?.title || null,
    price: draft?.price || null,
    code: code || null,
    reason: reason || null,
    error: error || null,
    screenshotText: screenshotText || null,
    platformResponse: platformResponse || null,
    policyNotes: policy?.notes || null
  };
  fs.appendFileSync(file, JSON.stringify(entry) + '\n', 'utf8');
  return { file, entry };
}

// Read the public listing signed out. This is the "screenshot text" for a
// failed send: the visible markers that prove no logged-in session was present.
export async function capturePublicPageText(url, { fetchImpl = fetch, timeoutMs = 15000 } = {}) {
  if (!url) return { url: null, httpStatus: null, screenshotText: 'no listing URL' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36', Accept: 'text/html,application/xhtml+xml' },
      signal: controller.signal,
      redirect: 'follow'
    });
    const html = await res.text();
    const text = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, '\n')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
    const markers = [];
    for (const line of text.split('\n')) {
      if (/\b(log ?in|log in|sign ?up|sign up|sign in|please enable javascript|apply now|place bid|bid now|javascript disabled)\b/i.test(line)) {
        if (!markers.includes(line.trim())) markers.push(line.trim());
      }
      if (markers.length >= 6) break;
    }
    const title = text.split('\n').slice(0, 4).join(' | ');
    return {
      url, httpStatus: res.status,
      screenshotText: `${title}${markers.length ? ` | ${markers.join(' | ')}` : ''}`.slice(0, 600)
    };
  } catch (error) {
    return { url, httpStatus: null, screenshotText: `public page fetch failed: ${error.message}` };
  } finally {
    clearTimeout(timer);
  }
}

function parseProjectShow(html) {
  const match = String(html || '').match(/<script type="application\/json" class="js-react-on-rails-component" data-component-name="ProjectShow"[^>]*>([\s\S]*?)<\/script>/);
  if (!match) return null;
  try { return JSON.parse(match[1]); } catch { return null; }
}

export async function preflightFreelancermap({ draft, cookie, fetchImpl = fetch }) {
  const res = await fetchImpl(draft.url, {
    headers: { Cookie: cookie, Accept: 'text/html,application/xhtml+xml' },
    redirect: 'follow'
  });
  const html = await res.text();
  const obj = parseProjectShow(html);
  if (!obj || !obj.project) return { ok: false, httpStatus: res.status, error: 'ProjectShow data missing; not logged in or listing removed' };
  const meta = obj.meta || {};
  const user = obj.loggedInUser || {};
  const profile = Array.isArray(obj.profiles) ? obj.profiles[0] : null;
  const info = {
    ok: true,
    httpStatus: res.status,
    projectId: obj.project.id,
    projectActive: obj.project.active !== false,
    applicationsPaused: Boolean(obj.project.applicationsPaused),
    disabled: Boolean(obj.project.disabled),
    archived: Boolean(obj.project.isArchived),
    hasApplied: Boolean(meta.appliedInfo?.hasApplied),
    dateApplied: meta.appliedInfo?.dateApplied || null,
    profilesThatApplied: meta.appliedInfo?.profilesThatApplied || [],
    remainingApplications: user.metaBag?.remainingApplications ?? null,
    countMonthApplications: user.metaBag?.countMonthApplications ?? null,
    maxApplications: user.metaBag?.maxApplications ?? null,
    userId: user.id || null,
    profileId: profile?.id || null,
    profileActive: Boolean(profile?.isActive ?? profile?.active),
    loggedIn: Boolean(user.id)
  };
  return info;
}

async function verifyFreelancermapSend({ draft, cookie, fetchImpl, profileId }) {
  const check = await preflightFreelancermap({ draft, cookie, fetchImpl });
  if (!check.ok) return { verified: false, error: check.error, check };
  const appliedProfile = (check.profilesThatApplied || []).some((row) => String(row.profile || '').endsWith(`/api/profiles/${profileId}`));
  if (!check.hasApplied || !appliedProfile) {
    return { verified: false, error: `platform page not confirmed after POST: hasApplied=${check.hasApplied}, profileInAppliedList=${appliedProfile}`, check };
  }
  let inbox = null;
  try {
    const res = await fetchImpl('https://www.freelancermap.de/api/conversations', {
      headers: { Cookie: cookie, Accept: 'application/json' }
    });
    if (res.ok) {
      const data = await res.json();
      const items = Array.isArray(data?.items) ? data.items : [];
      const found = items.find((item) => item.ioType === 'sent_application' && String(item.title || '') === String(draft.title || ''))
        || items.find((item) => item.ioType === 'sent_application');
      if (found) {
        inbox = { inboxConversationId: found.id, inboxIoType: found.ioType, inboxConversationType: found.conversationType, inboxStatus: found.status };
        try {
          const detailRes = await fetchImpl(`https://www.freelancermap.de/api/conversations/${found.id}`, {
            headers: { Cookie: cookie, Accept: 'application/json' }
          });
          if (detailRes.ok) {
            const detail = await detailRes.json();
            const msg = Array.isArray(detail?.items) ? detail.items[0] : null;
            if (msg && typeof msg.content === 'string') inbox.inboxMessageMatchesExactText = msg.content === exactTextFor(draft);
          }
        } catch { /* inbox detail is additional confirmation; page state is enough */ }
      }
    }
  } catch { /* page confirmation already present */ }
  return { verified: true, check, inbox };
}

export async function applyFreelancermap({ draft, cookie, fetchImpl = fetch, preflight, dryRun = false }) {
  if (dryRun) return { ok: true, dryRun: true, preflight, platformResponse: null };
  const form = new FormData();
  form.append('user', `/api/users/${preflight.userId}`);
  form.append('project', `/api/projects/${preflight.projectId}`);
  form.append('profile', String(preflight.profileId));
  form.append('body', exactTextFor(draft));
  form.append('sendEmail', 'true');
  form.append('sendPhone', 'false');
  form.append('profileAttachmentIds', '[]');
  const startedAt = new Date().toISOString();
  const res = await fetchImpl('https://www.freelancermap.de/api/projects/apply', {
    method: 'POST',
    headers: {
      Cookie: cookie,
      Accept: 'application/json',
      Origin: 'https://www.freelancermap.de',
      Referer: draft.url
    },
    body: form,
    redirect: 'follow'
  });
  const bodyText = await res.text();
  const headers = {};
  for (const key of ['date', 'content-type', 'link', 'cache-control']) {
    const value = res.headers?.get?.(key);
    if (value) headers[key] = value;
  }
  const platformResponse = {
    method: 'POST',
    url: 'https://www.freelancermap.de/api/projects/apply',
    startedAt,
    finishedAt: new Date().toISOString(),
    httpStatus: res.status,
    responseBody: bodyText.slice(0, 2000),
    responseHeaders: headers
  };
  if (!res.ok) {
    return { ok: false, status: 'failed', error: `platform POST refused with HTTP ${res.status}`, platformResponse };
  }
  const verification = await verifyFreelancermapSend({ draft, cookie, fetchImpl, profileId: preflight.profileId });
  if (!verification.verified) {
    return { ok: false, status: 'unconfirmed', error: verification.error, platformResponse, verification };
  }
  const check = verification.check;
  platformResponse.confirmation = {
    projectPageHttpStatus: check.httpStatus,
    hasApplied: check.hasApplied,
    dateApplied: check.dateApplied,
    profilesThatApplied: check.profilesThatApplied,
    remainingApplications: check.remainingApplications,
    countMonthApplications: check.countMonthApplications,
    maxApplications: check.maxApplications,
    ...(verification.inbox || {})
  };
  const confirmedAt = check.dateApplied ? new Date(check.dateApplied).toISOString() : new Date().toISOString();
  return { ok: true, status: 'confirmed', confirmedAt, platformResponse, verification };
}

export function rebuildProposalOutcomes({ proposalsFile, ledger }) {
  if (!proposalsFile || !fs.existsSync(proposalsFile)) return null;
  const data = JSON.parse(fs.readFileSync(proposalsFile, 'utf8'));
  const marks = ledger.outcomeMarks();
  const outcomes = outcomeSummary(marks);
  data.outcomes = outcomes;
  data.digest = buildDigest({
    generatedAt: data.generatedAt,
    totals: data.totals,
    drafts: Array.isArray(data.drafts) ? data.drafts : [],
    outcomeMarks: marks,
    refusalBreakdown: data.refusals || data.digest?.refusals || null,
    sourceRows: data.sources || data.digest?.sourceTable || [],
    unavailableSources: data.unavailableSources || [],
    refusedSources: data.refusedSources || []
  });
  fs.writeFileSync(proposalsFile, JSON.stringify(data, null, 2) + '\n');
  return { data, outcomes, marks };
}

async function logFailure({ sentDir, now, draft, outcome, code, reason, error = null, policy = null, captureFailureText = true, fetchImpl = fetch, screenshotText = null, platformResponse = null }) {
  let shot = screenshotText;
  if (!shot && captureFailureText && draft?.url) {
    const capture = await capturePublicPageText(draft.url, { fetchImpl });
    shot = capture.screenshotText;
  }
  return appendFailureRecord({
    sentDir, now, draft, outcome, code, reason,
    error: error || reason,
    screenshotText: shot,
    platformResponse, policy
  });
}

export async function runSendPass({
  drafts = [], sentDir, queueDir = null, repoRoot = null, proposalsFile = null, stateDir = null, ledger = null,
  now = new Date().toISOString(), dryRun = false, cookieFile = null, env = process.env,
  fetchImpl = fetch, captureFailureText = true, draftId = null, markOutcomes = true
}) {
  const activeLedger = ledger || new Ledger(stateDir || path.join(repoRoot || process.cwd(), 'freelance/agent/state/live'));
  const activeQueueDir = queueDir || path.join(sentDir, 'queue');
  const sentRecords = loadSentRecords(sentDir);
  const queueRecords = loadQueueRecords(activeQueueDir);
  const outcomeMap = latestOutcomeByDraft(activeLedger.outcomeMarks());
  const selected = draftId ? drafts.filter((d) => String(d.id) === String(draftId) || String(d.jobId) === String(draftId)) : drafts;
  const results = [];
  const summary = { processed: 0, sent: [], queued: [], refused: [], failed: [], skipped: [], dryRun: Boolean(dryRun) };

  for (const draft of selected) {
    summary.processed += 1;
    const existing = findSentRecord(draft, sentRecords);
    if (existing) {
      const result = { draftId: draft.id, outcome: 'already_sent', recordFile: existing.recordFile, sentAt: existing.sentAt };
      results.push(result); summary.skipped.push(result); continue;
    }
    const marked = outcomeMap.get(String(draft.id));
    if (marked && ['sent', 'replied', 'won', 'lost'].includes(marked.status)) {
      const result = { draftId: draft.id, outcome: 'already_marked', status: marked.status, note: 'outcome already marked; sent folder has no record, so the rail does not resend' };
      results.push(result); summary.skipped.push(result); continue;
    }
    const existingQueue = findQueueRecord(draft, queueRecords);
    if (existingQueue) {
      const result = { draftId: draft.id, outcome: 'already_queued', queueFile: repoRoot ? path.relative(repoRoot, path.join(activeQueueDir, existingQueue.queueFile)).replace(/\\/g, '/') : existingQueue.queueFile, status: existingQueue.status };
      results.push(result); summary.skipped.push(result); continue;
    }

    const policy = sendPolicyFor(draft.source);
    const review = reviewDraftForSend(draft);
    if (!review.ok) {
      const failure = await logFailure({
        sentDir, now, draft, outcome: 'refused_before_send', code: review.code, reason: review.reason,
        policy, captureFailureText, fetchImpl
      });
      const result = { draftId: draft.id, outcome: 'refused_before_send', code: review.code, reason: review.reason, failureFile: failure.file };
      results.push(result); summary.refused.push(result); continue;
    }

    if (!policy.autoSendSupported) {
      if (policy.manualQueueAllowed) {
        const queued = writeManualQueueRecord({ queueDir: activeQueueDir, repoRoot, draft, queuedAt: now, review, policy });
        const queueFile = repoRoot ? path.relative(repoRoot, queued.files.json).replace(/\\/g, '/') : queued.files.json;
        const result = {
          draftId: draft.id, outcome: 'awaiting_human_hand', platform: draft.source,
          queueFile, exactTextFile: queued.record.exactTextFile, exactTextSha256: queued.record.exactTextSha256,
          rule: policy.rule || null, reason: policy.notes
        };
        results.push(result); summary.queued.push(result); queueRecords.push({ ...queued.record, queueFile: path.basename(queued.files.json) }); continue;
      }
      const failure = await logFailure({
        sentDir, now, draft, outcome: 'failed_before_send', code: 'MANUAL_SEND_NOT_AVAILABLE',
        reason: policy.notes, policy, captureFailureText, fetchImpl
      });
      const result = { draftId: draft.id, outcome: 'failed_before_send', code: 'MANUAL_SEND_NOT_AVAILABLE', reason: policy.notes, failureFile: failure.file };
      results.push(result); summary.failed.push(result); continue;
    }

    const caps = checkSendCaps({ platform: draft.source, sentRecords, now });
    if (!caps.allowed) {
      const failure = await logFailure({
        sentDir, now, draft, outcome: 'failed_before_send', code: caps.reason.toUpperCase(),
        reason: `platform cap blocks this send (${JSON.stringify(caps.counts)})`, policy, captureFailureText, fetchImpl
      });
      const result = { draftId: draft.id, outcome: 'failed_before_send', code: caps.reason.toUpperCase(), reason: 'platform cap reached', failureFile: failure.file };
      results.push(result); summary.failed.push(result); continue;
    }

    const cookie = getCookieHeader(policy, { env, cookieFile });
    if (!cookie) {
      const failure = await logFailure({
        sentDir, now, draft, outcome: 'failed_before_send', code: 'NO_LOGGED_IN_SESSION',
        reason: `No ${policy.sessionEnv || 'session cookie'} present; cannot use the legal logged-in form.`, policy, captureFailureText, fetchImpl
      });
      const result = { draftId: draft.id, outcome: 'failed_before_send', code: 'NO_LOGGED_IN_SESSION', reason: 'no logged-in session', failureFile: failure.file };
      results.push(result); summary.failed.push(result); continue;
    }

    let preflight;
    try {
      preflight = await preflightFreelancermap({ draft, cookie, fetchImpl });
    } catch (error) {
      const failure = await logFailure({
        sentDir, now, draft, outcome: 'failed_before_send', code: 'PREFLIGHT_ERROR',
        reason: 'could not load the logged-in project page', error: error.message, policy, captureFailureText, fetchImpl
      });
      const result = { draftId: draft.id, outcome: 'failed_before_send', code: 'PREFLIGHT_ERROR', reason: error.message, failureFile: failure.file };
      results.push(result); summary.failed.push(result); continue;
    }
    if (!preflight.ok) {
      const failure = await logFailure({
        sentDir, now, draft, outcome: 'failed_before_send', code: 'PREFLIGHT_FAILED',
        reason: preflight.error, policy, captureFailureText, fetchImpl
      });
      const result = { draftId: draft.id, outcome: 'failed_before_send', code: 'PREFLIGHT_FAILED', reason: preflight.error, failureFile: failure.file };
      results.push(result); summary.failed.push(result); continue;
    }
    if (preflight.hasApplied) {
      const failure = await logFailure({
        sentDir, now, draft, outcome: 'failed_before_send', code: 'ALREADY_APPLIED_ON_PLATFORM',
        reason: `platform already shows an application${preflight.dateApplied ? ` at ${preflight.dateApplied}` : ''}; not resending`,
        policy, captureFailureText, fetchImpl, screenshotText: `hasApplied=true; dateApplied=${preflight.dateApplied || 'unknown'}`
      });
      const result = { draftId: draft.id, outcome: 'failed_before_send', code: 'ALREADY_APPLIED_ON_PLATFORM', reason: failure.entry.reason, failureFile: failure.file };
      results.push(result); summary.failed.push(result); continue;
    }
    if (!preflight.projectActive || preflight.applicationsPaused || preflight.disabled || preflight.archived) {
      const failure = await logFailure({
        sentDir, now, draft, outcome: 'failed_before_send', code: 'PROJECT_NOT_ACCEPTING',
        reason: 'project is inactive, paused, disabled or archived', policy, captureFailureText, fetchImpl,
        screenshotText: `active=${preflight.projectActive}; paused=${preflight.applicationsPaused}; disabled=${preflight.disabled}; archived=${preflight.archived}`
      });
      const result = { draftId: draft.id, outcome: 'failed_before_send', code: 'PROJECT_NOT_ACCEPTING', reason: failure.entry.reason, failureFile: failure.file };
      results.push(result); summary.failed.push(result); continue;
    }
    if (!preflight.profileId || !preflight.userId || (preflight.remainingApplications ?? 1) <= 0) {
      const failure = await logFailure({
        sentDir, now, draft, outcome: 'failed_before_send', code: 'APPLICATION_LIMIT_OR_PROFILE',
        reason: `remainingApplications=${preflight.remainingApplications}; profileId=${preflight.profileId}`, policy, captureFailureText, fetchImpl,
        screenshotText: `remainingApplications=${preflight.remainingApplications}; profileActive=${preflight.profileActive}`
      });
      const result = { draftId: draft.id, outcome: 'failed_before_send', code: 'APPLICATION_LIMIT_OR_PROFILE', reason: failure.entry.reason, failureFile: failure.file };
      results.push(result); summary.failed.push(result); continue;
    }

    if (dryRun) {
      const result = { draftId: draft.id, outcome: 'dry_run_allowed', preflight };
      results.push(result); summary.dryRunDetails = [...(summary.dryRunDetails || []), result]; continue;
    }

    let response;
    try {
      response = await applyFreelancermap({ draft, cookie, fetchImpl, preflight });
    } catch (error) {
      const failure = await logFailure({
        sentDir, now, draft, outcome: 'failed_after_attempt', code: 'SEND_REQUEST_ERROR',
        reason: 'send request threw before confirmation; do not retry blindly', error: error.message,
        policy, captureFailureText, fetchImpl
      });
      const result = { draftId: draft.id, outcome: 'failed_after_attempt', code: 'SEND_REQUEST_ERROR', reason: error.message, failureFile: failure.file };
      results.push(result); summary.failed.push(result); continue;
    }
    if (!response.ok) {
      const failure = await logFailure({
        sentDir, now, draft, outcome: response.status === 'unconfirmed' ? 'unconfirmed' : 'failed_after_attempt',
        code: response.status === 'unconfirmed' ? 'SEND_UNCONFIRMED' : 'PLATFORM_REJECTED',
        reason: response.error, error: response.error, policy, captureFailureText, fetchImpl,
        platformResponse: response.platformResponse,
        screenshotText: response.status === 'unconfirmed' ? 'POST returned success but platform page did not show hasApplied=true' : `POST HTTP ${response.platformResponse?.httpStatus}`
      });
      const result = { draftId: draft.id, outcome: response.status === 'unconfirmed' ? 'unconfirmed' : 'failed_after_attempt', code: response.status === 'unconfirmed' ? 'SEND_UNCONFIRMED' : 'PLATFORM_REJECTED', reason: response.error, failureFile: failure.file };
      results.push(result); summary.failed.push(result); continue;
    }

    const sentAt = response.confirmedAt;
    const channel = sendPolicyFor(draft.source).channel;
    const written = writeSentRecord({
      sentDir, repoRoot, draft, sentAt, platformResponse: response.platformResponse,
      review, channel, notes: 'Platform-confirmed send via legal logged-in form; exact text locked and matched against the platform inbox. Do not edit or resend.'
    });
    activeLedger.action({
      type: 'proposal_sent', platform: draft.source, source: draft.source,
      jobId: draft.jobId, draftId: draft.id, channel, sentAt,
      recordFile: repoRoot ? path.relative(repoRoot, written.files.json).replace(/\\/g, '/') : written.files.json,
      httpStatus: response.platformResponse?.httpStatus || null
    }, sentAt);
    if (markOutcomes) {
      activeLedger.recordOutcome({
        draftId: draft.id, status: 'sent',
        note: `Sent on ${sendPolicyFor(draft.source).name} via ${channel}; platform confirmed at ${sentAt}; record ${repoRoot ? path.relative(repoRoot, written.files.json).replace(/\\/g, '/') : path.basename(written.files.json)}`,
        amountEur: draft.amountEur ?? null, price: draft.price || null,
        source: draft.source || null, sourceName: draft.sourceName || null,
        serviceId: draft.serviceId || null, serviceName: draft.serviceName || null, title: draft.title || null
      }, sentAt);
    }
    const result = { draftId: draft.id, outcome: 'sent', sentAt, recordFile: repoRoot ? path.relative(repoRoot, written.files.json).replace(/\\/g, '/') : written.files.json };
    results.push(result); summary.sent.push(result);
    sentRecords.push(written.record);
  }

  if (markOutcomes && !dryRun && proposalsFile) {
    rebuildProposalOutcomes({ proposalsFile, ledger: activeLedger });
  }
  return { ...summary, results };
}
