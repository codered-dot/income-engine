#!/usr/bin/env node
/**
 * Send one plain-text email over SMTP with node built-ins only.
 *
 *   await sendMail({ host, port, secure, user, pass, from, to, subject, text })
 *
 * Written for a Gmail app password: implicit TLS on port 465, or STARTTLS on
 * port 587. No dependency, so the workflow needs no npm install.
 * Every step checks the reply code and throws a message that names the step and
 * the code, so a bad app password fails loudly instead of quietly.
 */

import { connect as netConnect } from "node:net";
import { connect as tlsConnect } from "node:tls";
import { randomBytes } from "node:crypto";

function encodeHeader(value) {
  const text = String(value == null ? "" : value);
  if (/^[\x20-\x7e]*$/.test(text)) return text;
  return "=?UTF-8?B?" + Buffer.from(text, "utf8").toString("base64") + "?=";
}

/** Build the DATA payload for one plain-text message. CRLF line ends. */
export function buildMessage({ from, to, subject, text, date = new Date(), messageId }) {
  const body = Buffer.from(String(text == null ? "" : text).replace(/\r?\n/g, "\r\n"), "utf8")
    .toString("base64")
    .replace(/(.{76})/g, "$1\r\n");
  const id = messageId || "codered." + Date.now() + "." + randomBytes(6).toString("hex") + "@codered-engine";
  return [
    "From: " + from,
    "To: " + to,
    "Reply-To: " + from,
    "Subject: " + encodeHeader(subject),
    "Date: " + date.toUTCString(),
    "Message-ID: <" + id + ">",
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="utf-8"',
    "Content-Transfer-Encoding: base64",
    "",
    body,
  ].join("\r\n");
}

/** Wrap a socket in a line reader that understands multi-line SMTP replies. */
function session(socket) {
  let buffer = "";
  let failure = null;
  const waiters = [];

  function takeReply() {
    const parts = buffer.split("\r\n");
    for (let i = 0; i < parts.length - 1; i++) {
      if (/^\d{3} /.test(parts[i])) {
        const reply = { code: Number(parts[i].slice(0, 3)), lines: parts.slice(0, i + 1) };
        buffer = parts.slice(i + 1).join("\r\n");
        return reply;
      }
    }
    return null;
  }

  function flush() {
    while (waiters.length) {
      const reply = takeReply();
      if (reply) {
        waiters.shift().resolve(reply);
        continue;
      }
      if (failure) waiters.shift().reject(failure);
      else return;
    }
  }

  socket.setEncoding("utf8");
  socket.on("data", (chunk) => {
    buffer += chunk;
    flush();
  });
  socket.on("error", (err) => {
    failure = err;
    flush();
  });
  socket.on("close", () => {
    if (!failure) failure = new Error("smtp connection closed by the server");
    flush();
  });

  return {
    read: () =>
      new Promise((resolve, reject) => {
        waiters.push({ resolve, reject });
        flush();
      }),
    write: (line) => socket.write(line + "\r\n"),
    writeRaw: (data) => socket.write(data),
    end: () => socket.end(),
    socket,
  };
}

function expect(reply, codes, step) {
  if (!codes.includes(reply.code)) {
    const text = reply.lines.filter((l) => /^\d{3} /.test(l)).pop() || "";
    throw new Error("smtp " + step + " failed: " + reply.code + " " + text.replace(/^\d{3} /, ""));
  }
  return reply;
}

function once(socket, event) {
  return new Promise((resolve, reject) => {
    socket.once(event, resolve);
    socket.once("error", reject);
  });
}

/**
 * Send one message. Throws on any refused step.
 * @param {{host?:string, port?:number, secure?:boolean, starttls?:boolean,
 *          user:string, pass:string, from:string, to:string, subject:string,
 *          text:string, timeoutMs?:number, connect?:Function}} opts
 */
export async function sendMail(opts) {
  const host = opts.host || "smtp.gmail.com";
  const port = Number(opts.port || (opts.secure === false ? 587 : 465));
  const secure = opts.secure !== false;
  const starttls = opts.starttls !== false && !secure;
  const timeoutMs = Number(opts.timeoutMs || 30_000);
  const helo = opts.helo || "codered-engine";

  if (!opts.user) throw new Error("sendMail: no smtp user");
  if (!opts.pass) throw new Error("sendMail: no smtp password");
  if (!opts.to) throw new Error("sendMail: no recipient");

  let socket = opts.connect
    ? await opts.connect({ host, port, secure })
    : secure
      ? tlsConnect({ host, port, servername: host })
      : netConnect({ host, port });

  socket.setTimeout(timeoutMs, () => socket.destroy(new Error("smtp timeout after " + timeoutMs + " ms")));
  let smtp = session(socket);

  try {
    expect(await smtp.read(), [220], "greeting");
    smtp.write("EHLO " + helo);
    expect(await smtp.read(), [250], "EHLO");

    if (starttls) {
      smtp.write("STARTTLS");
      expect(await smtp.read(), [220], "STARTTLS");
      const upgraded = tlsConnect({ socket, servername: host });
      await once(upgraded, "secureConnect");
      upgraded.setTimeout(timeoutMs, () => upgraded.destroy(new Error("smtp timeout after " + timeoutMs + " ms")));
      socket = upgraded;
      smtp = session(socket);
      smtp.write("EHLO " + helo);
      expect(await smtp.read(), [250], "EHLO after STARTTLS");
    }

    smtp.write("AUTH LOGIN");
    expect(await smtp.read(), [334], "AUTH LOGIN");
    smtp.write(Buffer.from(opts.user, "utf8").toString("base64"));
    expect(await smtp.read(), [334], "AUTH user");
    smtp.write(Buffer.from(opts.pass, "utf8").toString("base64"));
    expect(await smtp.read(), [235], "AUTH password");

    smtp.write("MAIL FROM:<" + opts.from + ">");
    expect(await smtp.read(), [250], "MAIL FROM");
    smtp.write("RCPT TO:<" + opts.to + ">");
    expect(await smtp.read(), [250, 251], "RCPT TO");
    smtp.write("DATA");
    expect(await smtp.read(), [354], "DATA");

    const message = buildMessage(opts);
    smtp.writeRaw(message + "\r\n.\r\n");
    const accepted = expect(await smtp.read(), [250], "end of DATA");

    smtp.write("QUIT");
    try {
      await smtp.read();
    } catch {
      /* the message is already accepted, a failed QUIT changes nothing */
    }
    smtp.end();

    return { accepted: true, code: accepted.code, to: opts.to, messageId: message.match(/Message-ID: <([^>]+)>/)[1] };
  } catch (err) {
    try {
      smtp.end();
    } catch {
      /* already closed */
    }
    throw err;
  }
}
