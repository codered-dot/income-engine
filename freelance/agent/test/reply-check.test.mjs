import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fetchInboxHeaders, imapDate, parseHeaderBlock, parseAddressList, extractEmail } from '../lib/imap.mjs';
import { evaluateInboxReplies, classifyFreelancermap, buildReplyCheck, runReplyCheck, checkGmail, evaluateGmailAttestation, REPLY_CHECK_SCHEMA, GMAIL_ATTESTATION_SCHEMA } from '../reply-check.mjs';

const SENT = [
  {
    schema: 'income-engine/sent-v1', draftId: 'E01', platform: 'direct_email', recipient: 'info@speedtoleadsites.com',
    sentAt: '2026-12-17T01:27:57Z', messageIdHeader: '<e01-abc@mail.example>', gmailMessageId: 'g1'
  },
  {
    schema: 'income-engine/sent-v1', draftId: 'E02', platform: 'direct_email', recipient: 'peria@eventai.fun',
    sentAt: '2026-12-17T02:09:20Z', messageIdHeader: '<e02-def@mail.example>', gmailMessageId: 'g2'
  }
];

function headerText(fields) {
  return Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join('\r\n') + '\r\n\r\n';
}

// Tiny plain-TCP IMAP server good enough for the read-only flow.
function startMockImap(messages) {
  const server = net.createServer((socket) => {
    let buf = '';
    socket.write('* OK [CAPABILITY IMAP4rev1] mock ready\r\n');
    socket.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      let idx;
      while ((idx = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        const parts = line.split(' ');
        const tag = parts[0];
        const cmd = parts[1] || '';
        if (/^LOGIN$/i.test(cmd)) {
          socket.write(`${tag} OK LOGIN completed\r\n`);
        } else if (/^EXAMINE$/i.test(cmd)) {
          socket.write(`* ${messages.length} EXISTS\r\n${tag} OK [READ-ONLY] EXAMINE completed\r\n`);
        } else if (/^UID$/i.test(cmd) && /^SEARCH$/i.test(parts[2] || '')) {
          socket.write(`* SEARCH ${messages.map((m) => m.uid).join(' ')}\r\n${tag} OK SEARCH completed\r\n`);
        } else if (/^UID$/i.test(cmd) && /^FETCH$/i.test(parts[2] || '')) {
          const uid = Number(parts[3]);
          const msg = messages.find((m) => m.uid === uid);
          const literal = Buffer.byteLength(msg.header, 'utf8');
          socket.write(`* ${messages.indexOf(msg) + 1} FETCH (UID ${uid} BODY[HEADER.FIELDS (FROM SUBJECT DATE MESSAGE-ID IN-REPLY-TO REFERENCES)] {${literal}}\r\n${msg.header}\r\n)\r\n${tag} OK FETCH completed\r\n`);
        } else if (/^LOGOUT$/i.test(cmd)) {
          socket.write(`* BYE\r\n${tag} OK LOGOUT completed\r\n`);
          socket.end();
        } else {
          socket.write(`${tag} BAD unknown command\r\n`);
        }
      }
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}

test('IMAP helpers: date, address parsing, header unfolding', () => {
  assert.equal(imapDate('2026-12-17T02:00:00Z'), '17-Dec-2026');
  assert.equal(extractEmail('"Tasdit" <tasdit44@gmail.com>'), 'tasdit44@gmail.com');
  assert.deepEqual(parseAddressList('"Evan, STL" <info@speedtoleadsites.com>, other@example.com'), ['info@speedtoleadsites.com', 'other@example.com']);
  const h = parseHeaderBlock('From: A <a@b.co>\r\nSubject: Re: your note\r\n\tcontinued\r\nDate: Wed, 17 Dec 2026 03:00:00 +0000\r\nMessage-ID: <r1@x>\r\nIn-Reply-To: <s1@x>\r\nReferences: <s1@x> <s0@x>\r\n\r\n');
  assert.equal(h.from, 'A <a@b.co>');
  assert.equal(h.subject, 'Re: your note continued');
  assert.equal(h['in-reply-to'], '<s1@x>');
});

test('IMAP client reads INBOX headers over the mock server', async () => {
  const messages = [
    { uid: 101, header: headerText({ From: 'Evan <info@speedtoleadsites.com>', Subject: 'Re: Agent-Proof Sheet for STL Sites', Date: 'Wed, 17 Dec 2026 03:00:00 +0000', 'Message-ID': '<reply1@x>', 'In-Reply-To': '<e01-abc@mail.example>' }) },
    { uid: 102, header: headerText({ From: 'Other Person <someone@example.com>', Subject: 'Re: Agent-Proof Sheet', Date: 'Wed, 17 Dec 2026 03:10:00 +0000', 'Message-ID': '<reply2@x>', References: '<e02-def@mail.example>' }) }
  ];
  const { server, port } = await startMockImap(messages);
  try {
    const headers = await fetchInboxHeaders({
      host: '127.0.0.1', port, secure: false, user: 'tasdit44@gmail.com', pass: 'app password with spaces',
      since: new Date('2026-12-15T00:00:00Z'), timeoutMs: 3000
    });
    assert.equal(headers.length, 2);
    assert.deepEqual(headers[0].fromEmails, ['info@speedtoleadsites.com']);
    assert.equal(headers[0].inReplyTo, '<e01-abc@mail.example>');
    assert.equal(headers[0].dateIso, '2026-12-17T03:00:00.000Z');
    assert.equal(headers[1].references, '<e02-def@mail.example>');
  } finally {
    server.close();
  }
});

test('reply matching uses From address or In-Reply-To/References, and never stores message bodies', () => {
  const headers = [
    { uid: 1, fromEmails: ['info@speedtoleadsites.com'], dateIso: '2026-12-17T03:00:00.000Z', messageId: '<reply1@x>', inReplyTo: null, references: null },
    { uid: 2, fromEmails: ['other@example.com'], dateIso: '2026-12-17T03:10:00.000Z', messageId: '<reply2@x>', inReplyTo: '<e02-def@mail.example>', references: null }
  ];
  const rows = evaluateInboxReplies(SENT, headers, '2026-12-17T03:20:00Z');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].replied, true);
  assert.equal(rows[0].matchReason, 'from_recipient');
  assert.equal(rows[1].draftId, 'E02');
  assert.equal(rows[1].replied, true);
  assert.equal(rows[1].matchReason, 'in_reply_to');
  assert.equal('subject' in rows[0], false);
  assert.equal('body' in rows[0], false);
  const none = evaluateInboxReplies(SENT, [], '2026-12-17T03:20:00Z');
  assert.equal(none.every((r) => r.replied === false), true);
});

test('freelancermap dead session is independent and never fails the Gmail + dev.to check', () => {
  const fm = classifyFreelancermap({ replied: null, needsHuman: true, reason: 'HTTP 200 text/html no JSON state', checkedAt: '2026-12-17T00:37:59Z' }, '2026-12-17T03:20:00Z');
  assert.equal(fm.status, 'unknown_session_dead');
  assert.equal(fm.independent, true);
  assert.equal(fm.blocksRun, false);
  assert.equal(fm.needsHuman, true);
  const report = buildReplyCheck({
    sentRecords: SENT,
    gmail: { channel: 'gmail', status: 'ok', ok: true, sentChecked: 2, replied: 0, results: evaluateInboxReplies(SENT, [], '2026-12-17T03:20:00Z') },
    devto: { channel: 'devto', status: 'ok', ok: true, comments: 0, reactions: 4 },
    freelancermap: fm,
    checkedAt: '2026-12-17T03:20:00Z'
  });
  assert.equal(report.schema, REPLY_CHECK_SCHEMA);
  assert.equal(report.overall.ok, true);
  assert.deepEqual(report.overall.failedChannels, []);
  assert.deepEqual(report.overall.unknownChannels, ['freelancermap']);
  assert.equal(report.sentReplies.find((r) => r.channel === 'freelancermap').status, 'unknown_session_dead');
  assert.equal(report.sentReplies.find((r) => r.channel === 'freelancermap').replied, null);
});

test('a Gmail failure does fail the reply check, and a freelancermap reply still surfaces', () => {
  const failed = buildReplyCheck({
    sentRecords: SENT,
    gmail: { channel: 'gmail', status: 'error', ok: false, error: 'imap A1 NO [AUTHENTICATIONFAILED]' },
    devto: { channel: 'devto', status: 'ok', ok: true, comments: 0 },
    freelancermap: classifyFreelancermap({ replied: null, needsHuman: true }, '2026-12-17T03:20:00Z'),
    checkedAt: '2026-12-17T03:20:00Z'
  });
  assert.equal(failed.overall.ok, false);
  assert.deepEqual(failed.overall.failedChannels, ['gmail']);

  const fmReplied = classifyFreelancermap({
    replied: true, checkedAt: '2026-12-17T04:00:00Z', autoReply: { status: 'confirmed' }
  }, '2026-12-17T04:05:00Z');
  assert.equal(fmReplied.status, 'replied');
  assert.equal(fmReplied.replied, true);
  assert.equal(fmReplied.needsHuman, false);
});

test('missing GMAIL_APP_PASSWORD uses a fresh connected-Gmail attestation; stale attestation is independent and never blocks dev.to', async () => {
  const att = {
    schema: GMAIL_ATTESTATION_SCHEMA, checkedAt: '2026-12-17T03:00:00Z', maxAgeHours: 24,
    results: [{ draftId: 'E01', replied: false }, { draftId: 'E02', replied: false }]
  };
  const now = new Date('2026-12-17T03:20:00Z');
  const fresh = await checkGmail({ sentRecords: SENT, env: {}, nowDate: now, checkedAt: now.toISOString(), attestation: att });
  assert.equal(fresh.status, 'ok');
  assert.equal(fresh.method, 'connected_gmail_attestation');
  assert.equal(fresh.sentChecked, 2);
  assert.equal(fresh.replied, 0);
  assert.equal(fresh.attestationAgeHours, 0.3);
  assert.equal(evaluateGmailAttestation({ ...att, results: [{ draftId: 'E01', replied: false }] }, SENT, now).ok, false);

  const later = new Date('2026-12-18T12:00:00Z');
  const stale = await checkGmail({ sentRecords: SENT, env: {}, nowDate: later, checkedAt: later.toISOString(), attestation: att });
  assert.equal(stale.status, 'not_configured');
  assert.equal(stale.independent, true);
  assert.equal(stale.blocksRun, false);
  assert.equal(stale.ok, false);
  assert.match(stale.error, /stale/i);
  assert.match(stale.masterAction, /GMAIL_APP_PASSWORD/);

  const report = buildReplyCheck({
    sentRecords: SENT, gmail: stale,
    devto: { channel: 'devto', status: 'ok', ok: true, comments: 0, reactions: 4 },
    freelancermap: classifyFreelancermap({ replied: null, needsHuman: true }, later.toISOString()),
    checkedAt: later.toISOString()
  });
  assert.equal(report.overall.ok, true, 'independent not_configured Gmail does not fail the dev.to check');
  assert.deepEqual(report.overall.failedChannels, []);
  assert.ok(report.overall.unknownChannels.includes('gmail'));
  assert.ok(report.overall.unknownChannels.includes('freelancermap'));
  assert.equal(report.overall.needsHuman, true);

  const freshReport = buildReplyCheck({
    sentRecords: SENT, gmail: fresh,
    devto: { channel: 'devto', status: 'ok', ok: true, comments: 0, reactions: 4 },
    freelancermap: classifyFreelancermap({ replied: null, needsHuman: true }, now.toISOString()),
    checkedAt: now.toISOString()
  });
  assert.equal(freshReport.overall.ok, true);
  assert.match(freshReport.overall.summary, /connected_gmail_attestation/);
  assert.deepEqual(freshReport.overall.unknownChannels, ['freelancermap']);
});

test('runReplyCheck writes the report and keeps an unknown freelancermap out of the exit status', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reply-check-'));
  const sentDir = path.join(dir, 'sent');
  fs.mkdirSync(sentDir);
  fs.writeFileSync(path.join(sentDir, 'E01.json'), JSON.stringify(SENT[0]));
  fs.writeFileSync(path.join(sentDir, 'E02.json'), JSON.stringify(SENT[1]));
  fs.writeFileSync(path.join(sentDir, '2026-12-16-D05-reply-check.json'), JSON.stringify({ replied: null, needsHuman: true, reason: 'HTTP 200 text/html', checkedAt: '2026-12-17T00:37:59Z' }));
  const { report, outFile } = await runReplyCheck({
    nowDate: '2026-12-17T03:20:00Z',
    sentDir,
    outFile: path.join(sentDir, 'reply-check.json'),
    d05CheckFile: path.join(sentDir, '2026-12-16-D05-reply-check.json'),
    gmail: { channel: 'gmail', status: 'ok', ok: true, sentChecked: 2, replied: 0, messagesInWindow: 0, results: evaluateInboxReplies(SENT, [], '2026-12-17T03:20:00Z') },
    devto: { channel: 'devto', status: 'ok', ok: true, articleId: 5288042, comments: 0, reactions: 4 }
  });
  assert.equal(report.overall.ok, true);
  assert.equal(report.channels.freelancermap.status, 'unknown_session_dead');
  assert.equal(fs.existsSync(outFile), true);
  const text = fs.readFileSync(outFile, 'utf8');
  assert.equal(text.includes('Subject'), false);
  assert.equal(JSON.parse(text).schema, REPLY_CHECK_SCHEMA);
});
