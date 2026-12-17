#!/usr/bin/env node
// D05 reply watch. Runs on each scheduled pass with the owner's own
// freelancermap session. Reads the sent conversation, records a reply, marks
// D05 replied once and sends the stored German answer one time when the client
// replies. The POST is verified by reading the conversation again and finding
// the exact own message. It never stores the client's private message text in
// the repo and never sends the same answer twice.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { getCookieHeader, sendPolicyFor } from './lib/send.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const args = process.argv.slice(2);

function takeOption(names, fallback) {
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

const proposalsFile = path.resolve(takeOption(['--proposals', '--today'], path.join(repoRoot, 'data/proposals/today.json')));
const stateDir = path.resolve(takeOption(['--state-dir'], path.join(here, 'state', 'live')));
const cookieFile = takeOption(['--cookie-file'], null);
const rawNow = takeOption(['--now'], new Date().toISOString());
const nowDate = new Date(rawNow);
if (Number.isNaN(nowDate.getTime())) throw new Error(`invalid --now: ${rawNow}`);
const nowIso = nowDate.toISOString();
const checkFile = path.resolve(takeOption(['--check-file'], path.join(repoRoot, 'freelance', 'sent', '2026-12-16-D05-reply-check.json')));
const templateFile = path.resolve(takeOption(['--template-file'], path.join(here, 'replies', '2026-12-16-D05.de.txt')));
const apiBase = String(takeOption(['--api-base'], 'https://www.freelancermap.de')).replace(/\/$/, '');
const conversationId = 5360020;
const requestTimeoutMs = Number(process.env.REPLY_WATCH_TIMEOUT_MS || 30000);

// A hung request must fail in seconds, not hang the whole job until the runner
// timeout. undici's default headers timeout is 5 minutes.
function fetchWithTimeout(url, options = {}) {
  return fetch(url, { ...options, signal: AbortSignal.timeout(requestTimeoutMs) });
}
const templateRel = path.relative(repoRoot, templateFile).replace(/\\/g, '/');
const policy = sendPolicyFor('freelancermap');
const cookie = getCookieHeader(policy, { env: process.env, cookieFile });
const sha256 = (text) => crypto.createHash('sha256').update(String(text || ''), 'utf8').digest('hex');

if (!cookie) {
  console.log(JSON.stringify({ ok: true, skipped: true, reason: 'no freelancermap session cookie; D05 reply not checked', checkFile }));
  process.exit(0);
}

function sessionProblem(httpStatus, contentType, bodyStartsWith, reason) {
  const error = new Error(reason);
  error.sessionProblem = { httpStatus, contentType, bodyStartsWith, reason };
  return error;
}

function recordSessionProblem(problem) {
  const record = {
    schema: 'income-engine/reply-check-v2',
    platform: 'freelancermap',
    platformName: 'freelancermap.de',
    draftId: 'D05',
    sentRecord: 'freelance/sent/2026-12-16-D05.json',
    conversationId,
    checkedAt: nowIso,
    source: `GET ${apiBase}/api/conversations/${conversationId}`,
    httpStatus: problem.httpStatus,
    contentType: problem.contentType,
    bodyStartsWith: problem.bodyStartsWith,
    replied: null,
    hasRejected: null,
    itemCount: null,
    stateChange: false,
    needsHuman: true,
    reason: problem.reason,
    quoteTier: 'Middle package',
    quotePriceEur: 299,
    autoReply: null,
    autoReplyError: null,
    note: 'No JSON came back from freelancermap, so the reply state is unknown. Refresh FREELANCERMAP_COOKIE with a live session; then this check reads the conversation again. Private message text stays on the platform and is never committed here.',
    nextAction: 'Refresh FREELANCERMAP_COOKIE from a live freelancermap session and rerun this check.'
  };
  fs.mkdirSync(path.dirname(checkFile), { recursive: true });
  fs.writeFileSync(checkFile, JSON.stringify(record, null, 2) + '\n');
  console.log(JSON.stringify({ ok: true, soft: true, needsHuman: true, httpStatus: problem.httpStatus, contentType: problem.contentType, reason: problem.reason, checkFile }));
  process.exit(0);
}

async function fetchConversation() {
  const res = await fetchWithTimeout(`${apiBase}/api/conversations/${conversationId}`, {
    headers: { Cookie: cookie, Accept: 'application/json' }
  });
  const contentType = String(res.headers?.get?.('content-type') || '');
  const bodyText = await res.text();
  const bodyStartsWith = bodyText.slice(0, 40).replace(/\s+/g, ' ');
  if (!res.ok) {
    throw sessionProblem(res.status, contentType, bodyStartsWith, `freelancermap conversation ${conversationId} returned HTTP ${res.status}`);
  }
  let conv;
  try {
    conv = JSON.parse(bodyText);
  } catch {
    throw sessionProblem(res.status, contentType, bodyStartsWith, 'freelancermap answered with HTML, not JSON: the session cookie is spent or the request hit a bot wall');
  }
  if (!conv || typeof conv !== 'object') {
    throw sessionProblem(res.status, contentType, bodyStartsWith, 'freelancermap returned JSON, but not a conversation object');
  }
  return { httpStatus: res.status, conv };
}

async function sendReply(text) {
  const form = new FormData();
  form.append('message', text);
  const startedAt = new Date().toISOString();
  const res = await fetchWithTimeout(`${apiBase}/api/conversations/${conversationId}/reply`, {
    method: 'POST',
    headers: {
      Cookie: cookie,
      Accept: 'application/json',
      Origin: new URL(apiBase).origin,
      Referer: `${apiBase}/app/pobox/main`
    },
    body: form,
    redirect: 'follow'
  });
  const bodyText = await res.text();
  return {
    ok: res.ok,
    httpStatus: res.status,
    startedAt,
    finishedAt: new Date().toISOString(),
    responseType: res.headers?.get?.('content-type') || null,
    responseBody: bodyText.slice(0, 500)
  };
}

function ownReplyPresent(conv, text) {
  const items = Array.isArray(conv?.items) ? conv.items : [];
  return items.some((item) => item?.isMySelf === true && typeof item.content === 'string' && item.content === text);
}

let firstFetch;
try {
  firstFetch = await fetchConversation();
} catch (error) {
  if (error?.sessionProblem) recordSessionProblem(error.sessionProblem);
  // A network error or timeout leaves the reply state unknown. Record that
  // honestly and exit 0: the reviewed send pass later in the same job must not
  // be skipped because the reply check could not reach freelancermap.
  recordSessionProblem({
    httpStatus: null,
    contentType: null,
    bodyStartsWith: '',
    reason: `request failed before any response: ${String(error?.message || error).slice(0, 200)}`
  });
}
const conv = firstFetch.conv;
const previous = fs.existsSync(checkFile) ? JSON.parse(fs.readFileSync(checkFile, 'utf8')) : null;
const replied = Boolean(conv.replied);
const hasRejected = Boolean(conv.hasRejected);
const wasReplied = Boolean(previous?.replied);
const stateChange = replied && !wasReplied;
const items = Array.isArray(conv.items) ? conv.items : [];

const templateText = fs.existsSync(templateFile) ? fs.readFileSync(templateFile, 'utf8').trim() : '';
const previousAutoReply = previous?.autoReply && typeof previous.autoReply === 'object' ? previous.autoReply : null;
let autoReply = previousAutoReply ? { ...previousAutoReply } : null;
let autoReplyError = null;
let replyVerifiedNow = false;

if (replied) {
  if (!templateText) {
    autoReplyError = `reply template missing or empty: ${templateRel}`;
    autoReply = { ...(autoReply || {}), status: 'missing_template', templateFile: templateRel, error: autoReplyError };
  } else if (previousAutoReply?.status === 'confirmed' || ownReplyPresent(conv, templateText)) {
    replyVerifiedNow = true;
    const sentAt = previousAutoReply?.sentAt || nowIso;
    autoReply = {
      ...(previousAutoReply || {}),
      status: 'confirmed',
      templateFile: templateRel,
      exactTextSha256: sha256(templateText),
      exactTextChars: templateText.length,
      conversationId,
      sentAt,
      verifiedAt: nowIso,
      platformConfirmed: true,
      verification: 'conversation GET shows an own message matching the stored German template exactly',
      httpStatus: previousAutoReply?.httpStatus ?? firstFetch.httpStatus
    };
  } else if (previousAutoReply?.status === 'unconfirmed') {
    autoReply = { ...previousAutoReply };
    autoReplyError = 'previous reply POST was not confirmed by the conversation GET; not resending blindly';
  } else {
    let postResult;
    try {
      postResult = await sendReply(templateText);
    } catch (error) {
      postResult = { ok: false, httpStatus: null, error: String(error.message || error), finishedAt: nowIso };
    }
    let verify = null;
    try {
      verify = await fetchConversation();
    } catch (error) {
      autoReplyError = `reply POST finished but verification GET failed: ${error.message}`;
    }
    const verified = Boolean(verify && ownReplyPresent(verify.conv, templateText));
    if (postResult.ok && verified) {
      replyVerifiedNow = true;
      autoReply = {
        status: 'confirmed',
        templateFile: templateRel,
        exactTextSha256: sha256(templateText),
        exactTextChars: templateText.length,
        conversationId,
        sentAt: nowIso,
        verifiedAt: nowIso,
        platformConfirmed: true,
        verification: 'conversation GET shows an own message matching the stored German template exactly',
        httpStatus: postResult.httpStatus,
        platformResponse: postResult
      };
    } else if (!postResult.ok) {
      autoReplyError = autoReplyError || `reply POST failed: HTTP ${postResult.httpStatus}${postResult.error ? ` ${postResult.error}` : ''}`;
      autoReply = {
        status: 'failed_before_confirmation',
        templateFile: templateRel,
        exactTextSha256: sha256(templateText),
        conversationId,
        attemptedAt: nowIso,
        httpStatus: postResult.httpStatus,
        platformResponse: postResult
      };
    } else {
      autoReplyError = autoReplyError || 'reply POST returned success but the conversation GET did not show the own template text';
      autoReply = {
        status: 'unconfirmed',
        templateFile: templateRel,
        exactTextSha256: sha256(templateText),
        conversationId,
        attemptedAt: nowIso,
        httpStatus: postResult.httpStatus,
        platformResponse: postResult
      };
    }
  }
} else if (previousAutoReply?.status === 'confirmed') {
  autoReply = { ...previousAutoReply };
}

const record = {
  schema: 'income-engine/reply-check-v2',
  platform: 'freelancermap',
  platformName: 'freelancermap.de',
  draftId: 'D05',
  sentRecord: 'freelance/sent/2026-12-16-D05.json',
  conversationId,
  checkedAt: nowIso,
  source: `GET ${apiBase}/api/conversations/${conversationId}`,
  httpStatus: firstFetch.httpStatus,
  replied,
  hasEverReplied: Boolean(conv.hasEverReplied),
  hasRejected,
  itemCount: items.length,
  stateChange,
  firstRepliedAt: replied ? (previous?.firstRepliedAt || nowIso) : null,
  sameDayGermanReplyDue: replied ? `${nowIso.slice(0, 10)}T23:59:59.000Z` : null,
  quoteTier: 'Middle package',
  quotePriceEur: 299,
  autoReply,
  autoReplyError,
  note: replied
    ? (autoReply?.status === 'confirmed'
      ? 'Client reply is present on freelancermap conversation 5360020. The stored German answer quoting the €299 Middle package was sent once and confirmed by reading the conversation again. Private message text stays on the platform and is not committed here.'
      : 'Client reply is present on freelancermap conversation 5360020. The stored German answer quoting the €299 Middle package still needs delivery or verification; see autoReplyError. Private message text stays on the platform and is not committed here.')
    : 'No client reply yet. The same-day German reply rule stays armed: if a reply arrives, reply-watch.mjs sends the stored German answer quoting the €299 Middle package once, verifies it in the conversation, records the reply and marks D05 replied. Private message text is not committed.',
  nextAction: replied
    ? (autoReply?.status === 'confirmed'
      ? 'Reply sent and confirmed. Continue the conversation in German; record won with cli.mjs mark D05 won when the client pays.'
      : 'Check autoReplyError and the freelancermap inbox. Send or verify the German answer today quoting €299 EUR; do not resend blindly if status is unconfirmed.')
    : 'Check this conversation on every run. If replied becomes true, reply-watch.mjs sends the stored German answer and records the outcome.',
  recordedOutcome: stateChange ? 'replied' : (replied ? (previous?.recordedOutcome || 'replied') : null)
};
fs.mkdirSync(path.dirname(checkFile), { recursive: true });
fs.writeFileSync(checkFile, JSON.stringify(record, null, 2) + '\n');

let marked = false;
if (stateChange) {
  try {
    execFileSync(process.execPath, [
      path.join(here, 'cli.mjs'), 'mark', 'D05', 'replied',
      `client replied on freelancermap conversation ${conversationId}; German answer quoting the Middle package at €299 EUR ${autoReply?.status === 'confirmed' ? 'sent and confirmed' : 'pending'}`,
      '--proposals', proposalsFile, '--state-dir', stateDir, '--now', nowIso
    ], { cwd: repoRoot, stdio: 'pipe' });
    marked = true;
  } catch (error) {
    record.markingError = String(error.message || error).slice(0, 300);
    fs.writeFileSync(checkFile, JSON.stringify(record, null, 2) + '\n');
  }
}
console.log(JSON.stringify({
  ok: true, checkFile, conversationId, replied, hasRejected, itemCount: items.length,
  stateChange, markedReplied: marked, autoReplyStatus: autoReply?.status || null,
  autoReplySentNow: replyVerifiedNow && !previousAutoReply?.status, sameDayGermanReplyDue: record.sameDayGermanReplyDue,
  autoReplyError
}));
