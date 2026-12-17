#!/usr/bin/env node
// Independent reply check for every channel that works without a human:
//   - Gmail (IMAP read-only, GMAIL_USER + GMAIL_APP_PASSWORD): replies to
//     direct-email applications E01, E02, ...
//   - dev.to public API: comments and reactions on the published article
//   - freelancermap: reported from the D05 reply-watch record as its OWN
//     independent status. A dead freelancermap cookie never fails this check.
// Writes freelance/sent/reply-check.json. Private message text is never stored:
// only From address, Date, Message-ID and the match reason.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { fetchInboxHeaders, extractEmail, parseAddressList } from './lib/imap.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

export const REPLY_CHECK_SCHEMA = 'income-engine/reply-check-v1';
export const GMAIL_ATTESTATION_SCHEMA = 'income-engine/gmail-reply-attestation-v1';
export const DEVTO_ARTICLE_ID = 5288042;
const DEFAULT_D05_CHECK = 'freelance/sent/2026-12-16-D05-reply-check.json';
const DEFAULT_GMAIL_ATTESTATION = 'freelance/sent/gmail-reply-attestation.json';

export function loadSentRecords(sentDir) {
  const records = [];
  for (const name of fs.readdirSync(sentDir).sort()) {
    if (!name.endsWith('.json')) continue;
    if (/reply-check\.json$/.test(name)) continue;
    let data;
    try { data = JSON.parse(fs.readFileSync(path.join(sentDir, name), 'utf8')); } catch { continue; }
    if (!data || data.schema !== 'income-engine/sent-v1') continue;
    if (!data.draftId || !data.platform) continue;
    records.push({ ...data, __file: name });
  }
  return records;
}

function bareMessageId(value) {
  return String(value || '').trim().replace(/^<|>$/g, '').toLowerCase();
}

// Match inbox headers to direct-email sent records. No header subject is stored.
export function evaluateInboxReplies(sentRecords, inboxHeaders, checkedAt) {
  const direct = sentRecords.filter((r) => r.platform === 'direct_email' || r.channel === 'gmail');
  return direct.map((record) => {
    const recipient = String(record.recipient || '').toLowerCase();
    const ownId = bareMessageId(record.messageIdHeader || record.gmailMessageId || '');
    const match = (inboxHeaders || []).find((h) => {
      const fromMatch = (h.fromEmails || []).includes(recipient);
      const refs = `${h.inReplyTo || ''} ${h.references || ''}`.toLowerCase();
      const refMatch = Boolean(ownId) && refs.includes(ownId);
      return fromMatch || refMatch;
    });
    return {
      draftId: record.draftId,
      recipient: record.recipient,
      channel: 'gmail',
      replied: Boolean(match),
      matchedAt: match ? (match.dateIso || checkedAt) : null,
      matchedMessageIdHeader: match ? match.messageId : null,
      matchReason: match ? ((match.fromEmails || []).includes(recipient) ? 'from_recipient' : 'in_reply_to') : null,
      checkedAt
    };
  });
}

// freelancermap is independent: linked, reported, never part of the pass/fail
// result of the channels that work today.
export function classifyFreelancermap(d05Record, checkedAt, sourcePath = DEFAULT_D05_CHECK) {
  const base = {
    channel: 'freelancermap',
    draftId: 'D05',
    independent: true,
    blocksRun: false,
    source: sourcePath,
    reportCheckedAt: checkedAt
  };
  if (!d05Record || typeof d05Record !== 'object') {
    return { ...base, status: 'no_record', replied: null, ok: false, needsHuman: true, lastCheckAt: null, note: 'No D05 reply-check record yet. freelancermap is independent and does not fail this run.' };
  }
  const autoReplyStatus = d05Record.autoReply && typeof d05Record.autoReply === 'object' ? (d05Record.autoReply.status || null) : null;
  if (d05Record.replied === true) {
    return { ...base, status: 'replied', replied: true, ok: true, needsHuman: autoReplyStatus !== 'confirmed', lastCheckAt: d05Record.checkedAt || null, autoReplyStatus, note: autoReplyStatus === 'confirmed' ? 'Client replied; stored German answer confirmed on the platform.' : 'Client replied; German answer needs human delivery or verification.' };
  }
  if (d05Record.replied === false && d05Record.needsHuman !== true) {
    return { ...base, status: 'no_reply_yet', replied: false, ok: true, needsHuman: false, lastCheckAt: d05Record.checkedAt || null, autoReplyStatus, note: 'Reply watch reached freelancermap and saw no client reply.' };
  }
  return {
    ...base,
    status: 'unknown_session_dead',
    replied: null,
    ok: false,
    needsHuman: true,
    lastCheckAt: d05Record.checkedAt || null,
    autoReplyStatus,
    reason: d05Record.reason || 'freelancermap returned no JSON reply state',
    note: 'freelancermap reply state is UNKNOWN (session cookie spent or bot wall). This is its own independent status and does not fail the Gmail + dev.to reply check. Refresh FREELANCERMAP_COOKIE to restore it.'
  };
}

// When GMAIL_APP_PASSWORD is not set in GitHub Actions, the workflow uses a
// fresh attestation written after RAIL-Q2 checked Gmail through the connected
// Gmail account. A stale or missing attestation is reported as an independent
// not_configured status (never blocks dev.to, needs a human to refresh it or
// add the secret). Real IMAP stays the first choice whenever creds exist.
export function evaluateGmailAttestation(attestation, sentRecords, nowDate) {
  const direct = (sentRecords || []).filter((r) => r.platform === 'direct_email' || r.channel === 'gmail');
  if (!attestation || typeof attestation !== 'object') return { ok: false, reason: 'no Gmail attestation file' };
  if (attestation.schema !== GMAIL_ATTESTATION_SCHEMA) return { ok: false, reason: 'attestation schema mismatch' };
  const parsed = Date.parse(attestation.checkedAt || '');
  if (!Number.isFinite(parsed)) return { ok: false, reason: 'attestation has no valid checkedAt' };
  const ageHours = (nowDate.getTime() - parsed) / 3600000;
  const maxAgeHours = Number(attestation.maxAgeHours || 24);
  if (ageHours > maxAgeHours) return { ok: false, reason: `Gmail attestation is stale (${ageHours.toFixed(1)} h old, max ${maxAgeHours} h)` };
  if (ageHours < -0.25) return { ok: false, reason: 'Gmail attestation checkedAt is in the future' };
  const results = Array.isArray(attestation.results) ? attestation.results : [];
  const missing = direct.filter((r) => !results.some((x) => x.draftId === r.draftId));
  if (missing.length) return { ok: false, reason: `Gmail attestation misses sent records: ${missing.map((r) => r.draftId).join(', ')}` };
  return { ok: true, checkedAt: new Date(parsed).toISOString(), ageHours: Math.round(ageHours * 10) / 10, maxAgeHours, results };
}

export function buildReplyCheck({ sentRecords, gmail, devto, freelancermap, checkedAt }) {
  const gmailOk = gmail && gmail.status === 'ok';
  const gmailIndependent = gmail && gmail.independent === true && gmail.blocksRun === false;
  const devtoOk = devto && devto.status === 'ok';
  const sentReplies = [];
  for (const row of (gmail && Array.isArray(gmail.results) ? gmail.results : [])) {
    sentReplies.push({ draftId: row.draftId, recipient: row.recipient, channel: 'gmail', replied: row.replied, matchedAt: row.matchedAt, checkedAt: row.checkedAt });
  }
  sentReplies.push({ draftId: 'D05', channel: 'freelancermap', replied: freelancermap?.replied ?? null, status: freelancermap?.status || 'unknown', checkedAt: freelancermap?.lastCheckAt || checkedAt });
  const unknownChannels = [gmail, devto, freelancermap]
    .filter((c) => c && (['unknown_session_dead', 'no_record', 'unknown'].includes(c.status) || (c.status === 'not_configured' && c.independent === true)))
    .map((c) => c.channel);
  // dev.to is always required. Gmail is required when live IMAP works or fails;
  // an independent not_configured Gmail status does not fail the run.
  const required = [devto, ...(gmailIndependent ? [] : [gmail])];
  const failedChannels = required.filter((c) => !c || c.status !== 'ok').map((c) => (c === gmail ? 'gmail' : 'devto'));
  const ok = Boolean(devtoOk && (gmailOk || gmailIndependent));
  const gmailReplied = sentReplies.filter((r) => r.channel === 'gmail' && r.replied === true).length;
  const gmailCount = sentReplies.filter((r) => r.channel === 'gmail').length;
  return {
    schema: REPLY_CHECK_SCHEMA,
    checkedAt,
    overall: {
      ok,
      status: ok ? 'ok' : 'failed',
      channelsOk: [gmail, devto].filter((c) => c && c.status === 'ok').length,
      channelsRequired: 2,
      failedChannels,
      unknownChannels,
      needsHuman: unknownChannels.length > 0 || sentReplies.some((r) => r.replied === true),
      summary: ok
        ? `Reply check passed. Gmail: ${gmail.status}${gmail.method ? ` (${gmail.method})` : ''}, ${gmailReplied} of ${gmailCount} sent emails replied. dev.to: ${devto.comments} comments. freelancermap: ${freelancermap?.status || 'unknown'} (independent, does not block).${unknownChannels.length ? ` Independent/unknown: ${unknownChannels.join(', ')}.` : ''}`
        : `Reply check failed on: ${failedChannels.join(', ') || 'unknown'}.`
    },
    channels: {
      gmail: gmail || { channel: 'gmail', status: 'not_run' },
      devto: devto || { channel: 'devto', status: 'not_run' },
      freelancermap: freelancermap || { channel: 'freelancermap', status: 'not_run', independent: true, blocksRun: false }
    },
    sentReplies
  };
}

async function fetchJson(url, fetchImpl) {
  const res = await fetchImpl(url, {
    headers: { 'user-agent': 'CodeRedIncomeEngine/1.0 (reply check; github.com/codered-dot/income-engine)', accept: 'application/json' },
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

export async function checkDevto({ fetchImpl = fetch, articleId = DEVTO_ARTICLE_ID, checkedAt }) {
  try {
    const article = await fetchJson(`https://dev.to/api/articles/${articleId}`, fetchImpl);
    let comments = [];
    try {
      const list = await fetchJson(`https://dev.to/api/comments?a_id=${articleId}`, fetchImpl);
      comments = Array.isArray(list) ? list : [];
    } catch { /* article counts still count */ }
    const commentCount = Math.max(Number(article.comments_count || 0), comments.length);
    const reactions = Number(article.public_reactions_count ?? article.positive_reactions_count ?? 0);
    return {
      channel: 'devto',
      status: 'ok',
      ok: true,
      articleId,
      url: article.url || `https://dev.to/codered-engine/14-ways-an-ai-agent-can-break-a-google-sheets-workflow-and-the-guard-that-stops-each-one-pd2`,
      comments: commentCount,
      reactions,
      needsAttention: commentCount > 0,
      checkedAt,
      method: 'dev.to public API: GET /api/articles/:id and /api/comments?a_id=:id'
    };
  } catch (error) {
    return { channel: 'devto', status: 'error', ok: false, error: String(error?.message || error).slice(0, 200), checkedAt };
  }
}

export async function checkGmail({ sentRecords, env = process.env, nowDate, fetchHeaders = fetchInboxHeaders, checkedAt, attestation = null, attestationPath = DEFAULT_GMAIL_ATTESTATION }) {
  const direct = sentRecords.filter((r) => r.platform === 'direct_email' || r.channel === 'gmail');
  if (!direct.length) {
    return { channel: 'gmail', status: 'ok', ok: true, sentChecked: 0, replied: 0, messagesInWindow: 0, results: [], checkedAt, note: 'No direct-email sends recorded yet.' };
  }
  const user = env.GMAIL_USER;
  const pass = env.GMAIL_APP_PASSWORD;
  if (!user || !pass) {
    const evaluated = evaluateGmailAttestation(attestation, direct, nowDate);
    if (evaluated.ok) {
      return {
        channel: 'gmail',
        status: 'ok',
        ok: true,
        method: 'connected_gmail_attestation',
        attestationFile: attestationPath,
        attestationCheckedAt: evaluated.checkedAt,
        attestationAgeHours: evaluated.ageHours,
        attestationMaxAgeHours: evaluated.maxAgeHours,
        note: 'GMAIL_APP_PASSWORD is not set in GitHub Actions. Gmail was checked through the connected Gmail account and attested in this file; add GMAIL_APP_PASSWORD to switch to live IMAP automatically.',
        messagesInWindow: null,
        sentChecked: direct.length,
        replied: evaluated.results.filter((r) => r.replied).length,
        results: direct.map((r) => {
          const m = evaluated.results.find((x) => x.draftId === r.draftId);
          return {
            draftId: r.draftId, recipient: r.recipient, channel: 'gmail', replied: Boolean(m?.replied),
            matchedAt: m?.matchedAt || null, matchedMessageIdHeader: m?.matchedMessageIdHeader || null,
            matchReason: m?.matchReason || (m?.replied ? 'attested' : null), checkedAt: evaluated.checkedAt
          };
        }),
        checkedAt
      };
    }
    return {
      channel: 'gmail',
      status: 'not_configured',
      independent: true,
      blocksRun: false,
      ok: false,
      needsHuman: true,
      error: `GMAIL_USER or GMAIL_APP_PASSWORD is not set in GitHub Actions; ${evaluated.reason}.`,
      masterAction: 'Add GMAIL_APP_PASSWORD (a Google app password for GMAIL_USER) to the repo Actions secrets to enable live IMAP; until then RAIL-Q2 checks Gmail with the connected Gmail account and refreshes freelance/sent/gmail-reply-attestation.json.',
      checkedAt
    };
  }
  const sentTimes = direct.map((r) => Date.parse(r.sentAt)).filter((n) => Number.isFinite(n));
  const earliest = sentTimes.length ? Math.min(...sentTimes) : nowDate.getTime();
  const since = new Date(earliest - 2 * 86400000); // two days of margin for time zones
  try {
    const headers = await fetchHeaders({
      host: env.REPLY_CHECK_IMAP_HOST || 'imap.gmail.com',
      port: Number(env.REPLY_CHECK_IMAP_PORT || 993),
      secure: env.REPLY_CHECK_IMAP_SECURE !== 'false',
      user, pass, since, timeoutMs: Number(env.REPLY_CHECK_TIMEOUT_MS || 20000)
    });
    const results = evaluateInboxReplies(direct, headers, checkedAt);
    return {
      channel: 'gmail',
      status: 'ok',
      ok: true,
      method: 'IMAP EXAMINE INBOX, BODY.PEEK header fields (From, Date, Message-ID, In-Reply-To, References)',
      since: since.toISOString(),
      messagesInWindow: headers.length,
      sentChecked: results.length,
      replied: results.filter((r) => r.replied).length,
      results,
      checkedAt
    };
  } catch (error) {
    return {
      channel: 'gmail',
      status: 'error',
      ok: false,
      error: String(error?.message || error).slice(0, 240),
      sentChecked: direct.length,
      results: evaluateInboxReplies(direct, [], checkedAt),
      checkedAt
    };
  }
}

export async function runReplyCheck(options = {}) {
  const nowDate = options.nowDate ? new Date(options.nowDate) : new Date();
  if (Number.isNaN(nowDate.getTime())) throw new Error('invalid now date');
  const nowIso = nowDate.toISOString();
  const sentDir = path.resolve(options.sentDir || path.join(repoRoot, 'freelance', 'sent'));
  const outFile = path.resolve(options.outFile || path.join(sentDir, 'reply-check.json'));
  const d05File = path.resolve(options.d05CheckFile || path.join(repoRoot, DEFAULT_D05_CHECK));
  const attestationFile = path.resolve(options.attestationFile || path.join(repoRoot, DEFAULT_GMAIL_ATTESTATION));
  const sentRecords = options.sentRecords || loadSentRecords(sentDir);
  let attestation = null;
  try { attestation = JSON.parse(fs.readFileSync(attestationFile, 'utf8')); } catch { attestation = null; }
  const gmail = options.gmail || await checkGmail({
    sentRecords, env: options.env || process.env, nowDate, fetchHeaders: options.fetchHeaders || fetchInboxHeaders, checkedAt: nowIso,
    attestation,
    attestationPath: path.relative(repoRoot, attestationFile).replace(/\\/g, '/')
  });
  const devto = options.devto || await checkDevto({ fetchImpl: options.fetchImpl || fetch, checkedAt: nowIso });

  let d05 = null;
  try { d05 = JSON.parse(fs.readFileSync(d05File, 'utf8')); } catch { d05 = null; }
  const freelancermap = options.freelancermap || classifyFreelancermap(d05, nowIso, path.relative(repoRoot, d05File).replace(/\\/g, '/'));

  const report = buildReplyCheck({ sentRecords, gmail, devto, freelancermap, checkedAt: nowIso });
  report.files = { sentDir: path.relative(repoRoot, sentDir).replace(/\\/g, '/') || '.', report: path.relative(repoRoot, outFile).replace(/\\/g, '/') };
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  const body = JSON.stringify(report, null, 2) + '\n';
  fs.writeFileSync(outFile, body);
  return { report, outFile, body };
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
  const sentDir = takeOption(args, ['--sent-dir'], path.join(repoRoot, 'freelance', 'sent'));
  const outFile = takeOption(args, ['--out'], path.join(repoRoot, 'freelance', 'sent', 'reply-check.json'));
  const d05CheckFile = takeOption(args, ['--d05-check'], path.join(repoRoot, DEFAULT_D05_CHECK));
  const articleId = Number(takeOption(args, ['--article-id'], String(DEVTO_ARTICLE_ID)));
  const { report, outFile: written } = await runReplyCheck({ nowDate: new Date(nowArg), sentDir, outFile, d05CheckFile });
  console.log(JSON.stringify({
    ok: report.overall.ok,
    status: report.overall.status,
    checkedAt: report.checkedAt,
    channels: {
      gmail: { status: report.channels.gmail.status, method: report.channels.gmail.method || null, independent: Boolean(report.channels.gmail.independent), blocksRun: report.channels.gmail.blocksRun === false ? false : true, sentChecked: report.channels.gmail.sentChecked ?? null, replied: report.channels.gmail.replied ?? null, messagesInWindow: report.channels.gmail.messagesInWindow ?? null, error: report.channels.gmail.error || null },
      devto: { status: report.channels.devto.status, articleId: report.channels.devto.articleId || articleId, comments: report.channels.devto.comments ?? null, reactions: report.channels.devto.reactions ?? null, error: report.channels.devto.error || null },
      freelancermap: { status: report.channels.freelancermap.status, independent: true, blocksRun: false, replied: report.channels.freelancermap.replied ?? null, needsHuman: Boolean(report.channels.freelancermap.needsHuman) }
    },
    unknownChannels: report.overall.unknownChannels,
    needsHuman: report.overall.needsHuman,
    sentReplies: report.sentReplies,
    file: path.relative(repoRoot, written).replace(/\\/g, '/')
  }, null, 2));
  if (!report.overall.ok) {
    console.error(`reply-check failed: ${report.overall.summary}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`reply-check error: ${String(error?.stack || error).slice(0, 600)}`);
    process.exitCode = 1;
  });
}
