#!/usr/bin/env node
// D05 reply watch. Runs on each scheduled pass with the owner's own
// freelancermap session. Reads the sent conversation, records a reply and
// marks D05 replied once when a client answer appears. It never auto-sends a
// message and never stores the client's private message text in the repo.
import fs from 'node:fs';
import path from 'node:path';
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
const checkFile = path.join(repoRoot, 'freelance', 'sent', '2026-12-16-D05-reply-check.json');
const conversationId = 5360020;
const policy = sendPolicyFor('freelancermap');
const cookie = getCookieHeader(policy, { env: process.env, cookieFile });

if (!cookie) {
  console.log(JSON.stringify({ ok: true, skipped: true, reason: 'no freelancermap session cookie; D05 reply not checked', checkFile }));
  process.exit(0);
}

const res = await fetch(`https://www.freelancermap.de/api/conversations/${conversationId}`, {
  headers: { Cookie: cookie, Accept: 'application/json' }
});
if (!res.ok) throw new Error(`freelancermap conversation ${conversationId} returned HTTP ${res.status}`);
const conv = await res.json();
const previous = fs.existsSync(checkFile) ? JSON.parse(fs.readFileSync(checkFile, 'utf8')) : null;
const replied = Boolean(conv.replied);
const hasRejected = Boolean(conv.hasRejected);
const wasReplied = Boolean(previous?.replied);
const stateChange = replied && !wasReplied;
const items = Array.isArray(conv.items) ? conv.items : [];

const record = {
  schema: 'income-engine/reply-check-v1',
  platform: 'freelancermap',
  platformName: 'freelancermap.de',
  draftId: 'D05',
  sentRecord: 'freelance/sent/2026-12-16-D05.json',
  conversationId,
  checkedAt: nowIso,
  source: `GET https://www.freelancermap.de/api/conversations/${conversationId}`,
  httpStatus: res.status,
  replied,
  hasEverReplied: Boolean(conv.hasEverReplied),
  hasRejected,
  itemCount: items.length,
  stateChange,
  firstRepliedAt: replied ? (previous?.firstRepliedAt || nowIso) : null,
  sameDayGermanReplyDue: replied ? `${nowIso.slice(0, 10)}T23:59:59.000Z` : null,
  quoteTier: 'Middle package',
  quotePriceEur: 299,
  note: replied
    ? 'Client reply is present on freelancermap conversation 5360020. Answer in German within the same day, quote the Middle package at €299 EUR, keep the sent text locked, and record the reply/state change. Private message text stays on the platform and is not committed here.'
    : 'No client reply yet. The same-day German reply rule stays armed: if a reply arrives, answer in German, quote the Middle package at €299 EUR, record the reply and state change with cli.mjs mark D05 replied, and keep the sent text locked.',
  nextAction: replied
    ? 'Read the client message in the freelancermap inbox, send a German answer today quoting €299 EUR, then keep D05 marked replied and record any further state change.'
    : 'Check this conversation on every run. If replied becomes true, answer in German within the same day and record the outcome.',
  recordedOutcome: stateChange ? 'replied' : (replied ? (previous?.recordedOutcome || 'replied') : null)
};
fs.mkdirSync(path.dirname(checkFile), { recursive: true });
fs.writeFileSync(checkFile, JSON.stringify(record, null, 2) + '\n');

let marked = false;
if (stateChange) {
  try {
    execFileSync(process.execPath, [
      path.join(here, 'cli.mjs'), 'mark', 'D05', 'replied',
      `client replied on freelancermap conversation ${conversationId}; German answer due today quoting the Middle package at €299 EUR`,
      '--proposals', proposalsFile, '--state-dir', stateDir, '--now', nowIso
    ], { cwd: repoRoot, stdio: 'pipe' });
    marked = true;
  } catch (error) {
    record.markingError = String(error.message || error).slice(0, 300);
    fs.writeFileSync(checkFile, JSON.stringify(record, null, 2) + '\n');
  }
}
console.log(JSON.stringify({ ok: true, checkFile, conversationId, replied, hasRejected, itemCount: items.length, stateChange, markedReplied: marked, sameDayGermanReplyDue: record.sameDayGermanReplyDue }));
