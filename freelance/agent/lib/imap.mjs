// Minimal read-only IMAP client for INBOX headers, using node:net / node:tls
// only. Written for the Gmail app-password secrets the repo already uses for
// SMTP (GMAIL_USER + GMAIL_APP_PASSWORD). It never stores or prints the
// password, never changes message flags (EXAMINE + BODY.PEEK), and returns
// only header fields: From, Subject, Date, Message-ID, In-Reply-To, References.
import net from 'node:net';
import tls from 'node:tls';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function imapDate(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) throw new Error('imapDate: invalid date');
  return `${String(d.getUTCDate()).padStart(2, '0')}-${MONTHS[d.getUTCMonth()]}-${d.getUTCFullYear()}`;
}

export function quoteImap(value) {
  return '"' + String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}

export function parseHeaderBlock(text) {
  const map = {};
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  let current = null;
  for (const line of lines) {
    if (/^[ \t]/.test(line) && current) {
      map[current] = `${map[current]} ${line.trim()}`.trim();
      continue;
    }
    const m = line.match(/^([A-Za-z0-9-]+):\s*(.*)$/);
    if (m) {
      current = m[1].toLowerCase();
      map[current] = m[2].trim();
    }
  }
  return map;
}

export function extractEmail(value) {
  const text = String(value || '').trim();
  const angle = text.match(/<([^>]+)>/);
  const raw = angle ? angle[1] : text;
  if (!/^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(raw.trim())) return null;
  return raw.trim().toLowerCase();
}

export function parseAddressList(value) {
  // Split on commas that are not inside quotes or angle brackets.
  const parts = [];
  let current = '';
  let quote = false;
  let angle = 0;
  for (const ch of String(value || '')) {
    if (ch === '"') quote = !quote;
    if (!quote && ch === '<') angle += 1;
    if (!quote && ch === '>') angle = Math.max(0, angle - 1);
    if (ch === ',' && !quote && angle === 0) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current) parts.push(current);
  return parts.map(extractEmail).filter(Boolean);
}

function createReader(socket, timeoutMs) {
  let buffer = '';
  let failure = null;
  let notify = null;
  socket.setEncoding('latin1');
  socket.on('data', (chunk) => {
    buffer += chunk;
    if (notify) notify();
  });
  socket.on('error', (error) => {
    failure = error;
    if (notify) notify();
  });
  socket.on('close', () => {
    if (!failure) failure = new Error('imap connection closed by the server');
    if (notify) notify();
  });

  const wait = (predicate, label) => new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      const result = predicate(buffer);
      if (result) { resolve(result); return; }
      if (failure) { reject(failure); return; }
      if (Date.now() - started > timeoutMs) {
        reject(new Error(`imap timeout after ${timeoutMs} ms waiting for ${label}`));
        return;
      }
      notify = () => { notify = null; tick(); };
      setTimeout(() => { if (notify) { const fn = notify; notify = null; fn(); } }, 200);
    };
    tick();
  });

  return {
    send(line) { socket.write(`${line}\r\n`); },
    async greeting() {
      await wait((buf) => {
        if (/^\* (OK|PREAUTH)\b[^\r\n]*\r?\n/.test(buf)) return true;
        if (/^\* (BYE|NO)\b[^\r\n]*/.test(buf)) return 'error';
        return false;
      }, 'greeting');
      if (/^\* (BYE|NO)\b/.test(buffer)) throw new Error(`imap refused greeting: ${buffer.split(/\r?\n/)[0].slice(0, 120)}`);
    },
    // Collect everything from the current buffer through the tagged status line.
    async untilTag(tag) {
      const segment = await wait((buf) => {
        const lines = buf.split('\r\n');
        const idx = lines.findIndex((line) => line.startsWith(`${tag} `));
        if (idx < 0) return null;
        return lines.slice(0, idx + 1).join('\r\n');
      }, tag);
      buffer = buffer.slice(segment.length).replace(/^\r\n/, '');
      const statusLine = segment.split('\r\n').pop() || '';
      const status = statusLine.split(' ')[1];
      if (status !== 'OK') {
        throw new Error(`imap ${tag} ${status}: ${statusLine.slice(0, 160)}`);
      }
      return segment;
    },
    drop() { failure = failure || new Error('imap session closed'); }
  };
}

function fetchBlocks(segment) {
  const out = [];
  const pieces = (`\r\n${segment}`).split(/\r\n\* \d+ FETCH /).slice(1);
  for (const piece of pieces) {
    const uidMatch = piece.match(/\bUID (\d+)\b/);
    const literal = piece.match(/\{(\d+)\}\r\n/);
    if (!literal) continue;
    const start = literal.index + literal[0].length;
    const length = Number(literal[1]);
    const headerText = Buffer.from(piece.slice(start, start + length), 'latin1').toString('utf8');
    out.push({ uid: uidMatch ? Number(uidMatch[1]) : null, raw: headerText });
  }
  return out;
}

/**
 * Read INBOX message headers since a date. Returns an array of
 * { uid, from, fromEmails, subject, date, dateIso, messageId, inReplyTo, references }.
 */
export async function fetchInboxHeaders(options = {}) {
  const {
    host = 'imap.gmail.com', port = 993, secure = true,
    user, pass, since, timeoutMs = 20000, maxMessages = 200, connect
  } = options;
  if (!user || !pass) throw new Error('imap: missing user or password');
  if (!since) throw new Error('imap: missing since date');

  const socket = connect
    ? await connect({ host, port, secure })
    : secure
      ? tls.connect({ host, port, servername: host })
      : net.connect({ host, port });

  if (socket.connecting !== false) {
    await new Promise((resolve, reject) => {
      const ready = secure ? 'secureConnect' : 'connect';
      socket.once(ready, resolve);
      socket.once('error', reject);
    });
  }
  socket.setTimeout(timeoutMs, () => socket.destroy(new Error(`imap socket timeout after ${timeoutMs} ms`)));
  const reader = createReader(socket, timeoutMs);
  let tagNo = 0;
  const tag = () => `A${(tagNo += 1)}`;
  const close = () => { try { socket.destroy(); } catch { /* already closed */ } };

  try {
    await reader.greeting();
    let t = tag();
    reader.send(`${t} LOGIN ${quoteImap(user)} ${quoteImap(pass)}`);
    await reader.untilTag(t);

    t = tag();
    reader.send(`${t} EXAMINE "INBOX"`);
    await reader.untilTag(t);

    t = tag();
    reader.send(`${t} UID SEARCH SINCE ${imapDate(since)}`);
    const searchSegment = await reader.untilTag(t);
    const line = (searchSegment.match(/\* SEARCH([^\r\n]*)/) || [])[1] || '';
    let uids = line.trim().split(/\s+/).map(Number).filter((n) => Number.isInteger(n) && n > 0);
    if (uids.length > maxMessages) uids = uids.slice(-maxMessages);

    const headers = [];
    for (const uid of uids) {
      t = tag();
      reader.send(`${t} UID FETCH ${uid} (UID BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE MESSAGE-ID IN-REPLY-TO REFERENCES)])`);
      const segment = await reader.untilTag(t);
      for (const block of fetchBlocks(segment)) {
        const h = parseHeaderBlock(block.raw);
        const dateValue = h.date || null;
        const parsed = dateValue ? new Date(dateValue) : null;
        headers.push({
          uid: block.uid ?? uid,
          from: h.from || null,
          fromEmails: parseAddressList(h.from || ''),
          subject: h.subject || null,
          date: dateValue,
          dateIso: parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : null,
          messageId: h['message-id'] || null,
          inReplyTo: h['in-reply-to'] || null,
          references: h.references || null
        });
      }
    }

    t = tag();
    reader.send(`${t} LOGOUT`);
    try { await reader.untilTag(t); } catch { /* the session is over either way */ }
    close();
    return headers;
  } catch (error) {
    close();
    throw error;
  }
}
