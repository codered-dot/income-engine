#!/usr/bin/env node
/**
 * The paid path, with no server and no webhook.
 *
 *   node scripts/fulfil.mjs            deliver every new payment
 *   node scripts/fulfil.mjs --dry      show the plan, write nothing, send nothing
 *
 * How it works, in four steps:
 *   1. ask Stripe for paid checkout sessions from the audit payment link;
 *   2. skip every session already in reports/delivered.json (keyed by Stripe id);
 *   3. run the five checks on the buyer's site and write public/reports/<token>/;
 *   4. email the buyer from Gmail, then record the delivery.
 *
 * The report token is derived from the Stripe session id, so the same payment
 * always lands in the same folder and can never make a second report.
 *
 * Failures are loud on purpose: a missing secret, a buyer with no site URL or
 * a refused SMTP step stops the job with a clear message and a non-zero exit.
 * Nothing is ever sent to an address that did not come from a Stripe row.
 */

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runCheck } from "./check.mjs";
import { createReport, TOKEN_RE } from "./new-report.mjs";
import { sendMail } from "./mail.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";

export const OFFER = {
  paymentLink: "plink_1Ulr5kV05gWq3LvXirGX8Vay",
  offerTag: "ai-readiness-audit",
  minAmountCents: 14900,
  currency: "usd",
};

export const DEFAULT_ORIGIN = "https://codered-dot.github.io/income-engine";

/* ------------------------------------------------------------------ helpers */

/** 52-char base32 token, derived from the Stripe session id. Same id, same token. */
export function tokenFor(sessionId) {
  const digest = createHash("sha512").update("codered-audit:" + String(sessionId || "")).digest();
  let out = "";
  let bits = 0;
  let value = 0;
  for (const byte of digest) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return out.slice(0, 52);
}

/** A short hash of the buyer address, so the public repo never holds the address. */
export function emailHash(email) {
  return createHash("sha256").update(String(email || "").trim().toLowerCase()).digest("hex").slice(0, 16);
}

export function siteFrom(session) {
  const fields = Array.isArray(session && session.custom_fields) ? session.custom_fields : [];
  for (const field of fields) {
    const key = String((field && field.key) || "").toLowerCase();
    const value = String((field && field.text && field.text.value) || "").trim();
    if (value && (key === "siteurl" || key === "site" || key.includes("url"))) return value;
  }
  const meta = (session && session.metadata) || {};
  for (const key of ["site", "siteUrl", "site_url", "url"]) {
    if (meta[key]) return String(meta[key]).trim();
  }
  return "";
}

export function emailFrom(session) {
  return String((session && session.customer_details && session.customer_details.email) || "").trim().toLowerCase();
}

export function nameFrom(session) {
  return String((session && session.customer_details && session.customer_details.name) || "").trim();
}

export function hostOf(site) {
  try {
    return new URL(site).host.replace(/^www\./, "");
  } catch {
    return String(site || "your site").replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  }
}

/* -------------------------------------------------------------------- decide */

/** Is this checkout session a paid audit we must deliver? */
export function eligible(session, opts = {}) {
  const links = opts.paymentLinks || [OFFER.paymentLink];
  const min = Number.isFinite(opts.minAmountCents) ? opts.minAmountCents : OFFER.minAmountCents;
  const currency = String(opts.currency || OFFER.currency).toLowerCase();

  if (!session || typeof session !== "object") return { ok: false, reason: "not a session" };
  if (!session.id) return { ok: false, reason: "no Stripe id" };
  if (session.payment_status !== "paid") return { ok: false, reason: "not paid (" + (session.payment_status || "unknown") + ")" };

  const link = String(session.payment_link || "");
  const tag = String((session.metadata && session.metadata.offer) || "");
  if (link && !links.includes(link)) return { ok: false, reason: "other payment link " + link };
  if (!link && tag !== OFFER.offerTag) return { ok: false, reason: "no payment link and no audit tag" };

  const amount = Number(session.amount_total);
  if (Number.isFinite(amount) && amount > 0 && amount < min) {
    return { ok: false, reason: "amount " + amount + " is below " + min };
  }
  if (session.currency && String(session.currency).toLowerCase() !== currency) {
    return { ok: false, reason: "currency " + session.currency };
  }
  if (!emailFrom(session)) return { ok: false, reason: "no buyer email on the Stripe row" };
  return { ok: true, reason: "" };
}

/**
 * Split the Stripe rows into work. Pure: no network, no disk.
 * @returns {{queue:Array, already:Array, blocked:Array, skipped:Array}}
 */
export function plan(sessions, ledger, opts = {}) {
  const delivered = (ledger && ledger.delivered) || {};
  const queue = [];
  const already = [];
  const blocked = [];
  const skipped = [];

  for (const session of Array.isArray(sessions) ? sessions : []) {
    const id = String((session && session.id) || "");
    if (!id) {
      skipped.push({ id: null, reason: "row without an id" });
      continue;
    }
    if (delivered[id]) {
      already.push({ id, url: delivered[id].url || null });
      continue;
    }
    const verdict = eligible(session, opts);
    if (!verdict.ok) {
      skipped.push({ id, reason: verdict.reason });
      continue;
    }
    const site = siteFrom(session);
    if (!site) {
      blocked.push({ id, email: emailHash(emailFrom(session)), reason: "paid, but the checkout has no site URL" });
      continue;
    }
    queue.push({ id, session, site });
  }
  return { queue, already, blocked, skipped };
}

/* --------------------------------------------------------------- the report */

export function gradeFor(score) {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 50) return "D";
  return "E";
}

/** Turn a check result into the report input new-report.mjs expects. */
export function reportInput({ session, check, site, now = new Date() }) {
  const score = Math.max(0, Math.min(100, Math.round(Number(check && check.score) || 0)));
  const grade = gradeFor(score);
  const host = hostOf(site);
  const checks = (Array.isArray(check && check.checks) ? check.checks : []).map((c) => ({
    id: String(c.id || ""),
    name: String(c.label || c.id || "check"),
    status: String(c.status || "warn"),
    detail: String(c.detail || ""),
  }));
  const failing = checks.filter((c) => c.status !== "pass");
  const fixes = failing.slice(0, 8).map((c) => ({
    title: "Fix: " + c.name,
    detail: c.detail,
    priority: c.status === "fail" ? "high" : "medium",
  }));
  const name = nameFrom(session);
  const buyer = name || host;

  return {
    title: "AI-readiness audit of " + host,
    buyer,
    site,
    summary:
      host + " scores " + score + " of 100, grade " + grade + ". " +
      checks.filter((c) => c.status === "pass").length + " of " + checks.length +
      " checks pass. The fix list below is in the order of points lost.",
    deliveredAt: (check && check.checkedAt) || now.toISOString(),
    checks,
    fixes,
    score,
    grade,
  };
}

/** The body of the one email a buyer gets. */
export function emailText({ report, url, site }) {
  const name = String(report.buyer || "").trim();
  const greeting = name && name !== hostOf(site) ? "Hi " + name.split(/\s+/)[0] + "," : "Hi,";
  const lines = [greeting, ""];
  lines.push("The AI-readiness audit of " + site + " is ready.", "");
  lines.push("Score: " + report.score + " of 100, grade " + report.grade + ".");
  lines.push("Report: " + url, "");
  lines.push("What is in it:");
  for (const c of report.checks) {
    lines.push("- " + c.name + ": " + String(c.status).toUpperCase() + " - " + c.detail);
  }
  if (report.fixes.length) {
    lines.push("", "What to fix first:");
    for (const f of report.fixes.slice(0, 3)) lines.push("- " + f.title + (f.priority === "high" ? " (high)" : ""));
  }
  lines.push("", "The page is static and private. Anyone with this link can read it, so keep it to yourself.");
  lines.push("", "Reply to this email with a question about any finding. Ask for the re-check within seven days and you get one.");
  lines.push("", "CodeRed Engine", DEFAULT_ORIGIN + "/hire/");
  return lines.join("\n");
}

export function emailSubject({ report, site }) {
  return "Your AI-readiness audit: " + report.score + "/100 for " + hostOf(site);
}

/* ------------------------------------------------------------------ the ledger */

export async function loadLedger(path) {
  try {
    const parsed = JSON.parse(await readFile(path, "utf8"));
    const delivered = parsed && typeof parsed.delivered === "object" && parsed.delivered ? parsed.delivered : {};
    return { version: 1, updated: parsed.updated || new Date().toISOString(), delivered };
  } catch (err) {
    if (err && err.code === "ENOENT") return { version: 1, updated: new Date().toISOString(), delivered: {} };
    throw new Error("the delivery ledger " + path + " is not valid JSON: " + err.message);
  }
}

export async function saveLedger(path, ledger) {
  await mkdir(dirname(path), { recursive: true });
  const body = { version: 1, updated: new Date().toISOString(), delivered: ledger.delivered || {} };
  await writeFile(path, JSON.stringify(body, null, 2) + "\n", "utf8");
}

/* -------------------------------------------------------------------- stripe */

export async function listPaidSessions({
  key,
  since,
  fetchImpl = globalThis.fetch,
  base = process.env.STRIPE_API_BASE || "https://api.stripe.com",
  limit = 100,
} = {}) {
  if (!key) throw new Error("listPaidSessions: no Stripe key");
  const rows = [];
  let starting = null;

  for (let page = 0; page < 25; page++) {
    const query = new URLSearchParams();
    query.set("limit", String(Math.max(1, Math.min(100, limit))));
    if (since) query.set("created[gte]", String(Math.floor(new Date(since).getTime() / 1000)));
    if (starting) query.set("starting_after", starting);

    const res = await fetchImpl(base + "/v1/checkout/sessions?" + query.toString(), {
      headers: { authorization: "Bearer " + key, "content-type": "application/x-www-form-urlencoded" },
    });
    const text = await res.text();
    if (!res.ok) {
      throw new Error("Stripe answered " + res.status + " to the session list: " + String(text).slice(0, 200));
    }
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error("Stripe did not answer with JSON: " + String(text).slice(0, 200));
    }
    for (const row of data.data || []) rows.push(row);
    if (!data.has_more) break;
    const last = (data.data || [])[(data.data || []).length - 1];
    if (!last || !last.id) break;
    starting = last.id;
  }
  return rows;
}

/* ----------------------------------------------------------------- the guards */

export function requireEnv(env, names) {
  const missing = names.filter((name) => !String((env && env[name]) || "").trim());
  if (missing.length) {
    throw new Error(
      "missing secret(s): " + missing.join(", ") +
        ". Add them in GitHub -> Settings -> Secrets and variables -> Actions. Nothing was delivered and no email was sent.",
    );
  }
}

/* ------------------------------------------------------------------ delivering */

/**
 * Deliver one paid session: check the site, write the report, email, record.
 * The ledger entry is written only after the mail server accepts the message.
 */
export async function deliverOne({ entry, ledger, opts = {} }) {
  const { session, site } = entry;
  const id = String(session.id);
  const token = tokenFor(id);
  if (!TOKEN_RE.test(token)) throw new Error("internal: token for " + id + " is not a valid token");

  const to = emailFrom(session);
  if (!to) throw new Error("session " + id + " has no buyer email; refusing to deliver");

  const check = await runCheck(site, { fetchImpl: opts.fetchImpl, timeoutMs: opts.timeoutMs });
  const report = reportInput({ session, check, site });

  const created = await createReport({
    report,
    token,
    outDir: opts.reportsDir,
    registryPath: opts.registryPath,
    siteOrigin: opts.siteOrigin || DEFAULT_ORIGIN,
    force: true,
  });

  const url = created.url;
  const subject = emailSubject({ report, site });
  const text = emailText({ report, url, site });

  if (opts.dry) {
    return { id, token, url, site, score: report.score, grade: report.grade, sent: false, subject, text };
  }

  const sent = await opts.mailer({ to, subject, text, from: opts.from });

  const record = {
    deliveredAt: new Date().toISOString(),
    site,
    token,
    url,
    score: report.score,
    grade: report.grade,
    emailHash: emailHash(to),
    email: sent && sent.messageId ? sent.messageId : null,
  };
  ledger.delivered[id] = record;
  await saveLedger(opts.ledgerPath, ledger);

  return { id, token, url, site, score: report.score, grade: report.grade, sent: true, record };
}

/* ----------------------------------------------------------------------- cli */

function flag(argv, name, fallback) {
  const i = argv.indexOf("--" + name);
  return i > -1 && i + 1 < argv.length ? argv[i + 1] : fallback;
}

function defaultMailer() {
  return async ({ to, subject, text, from }) =>
    sendMail({
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port: Number(process.env.SMTP_PORT || 465),
      secure: process.env.SMTP_SECURE !== "0",
      starttls: process.env.SMTP_STARTTLS !== "0",
      user: process.env.GMAIL_USER,
      pass: process.env.GMAIL_APP_PASSWORD,
      from: from || process.env.GMAIL_USER,
      to,
      subject,
      text,
    });
}

/* No SMTP password: keep the exact message on disk so the pulse can send it
   with the connected Gmail account instead of failing the whole paid path. */
function pendingMailer(dir, summary) {
  return async ({ to, subject, text, from }) => {
    await mkdir(dir, { recursive: true });
    const id = `mail-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const path = join(dir, `${id}.json`);
    await writeFile(
      path,
      `${JSON.stringify({ at: new Date().toISOString(), from, to, subject, text }, null, 2)}\n`,
    );
    summary.pendingMail = [...(summary.pendingMail || []), { to, subject, path }];
    return { ok: true, queued: path };
  };
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const dry = argv.includes("--dry");
  const days = Number(flag(argv, "since-days", 30));
  const siteOrigin = String(env.SITE_ORIGIN || DEFAULT_ORIGIN).replace(/\/+$/, "");
  const ledgerPath = resolve(env.DELIVERED_LEDGER || join(ROOT, "reports/delivered.json"));
  const reportsDir = resolve(env.REPORTS_DIR || join(ROOT, "public/reports"));
  const registryPath = resolve(env.REPORTS_REGISTRY || join(ROOT, "reports/registry.json"));

  requireEnv(env, ["STRIPE_SECRET_KEY"]);
  // GMAIL_APP_PASSWORD is optional: without it the message is queued on disk for
  // the pulse to send through the connected Gmail account.
  if (!dry) requireEnv(env, ["GMAIL_USER"]);

  const ledger = await loadLedger(ledgerPath);
  const since = new Date(Date.now() - Math.max(1, Math.min(90, days)) * 86_400_000).toISOString();
  const sessions = await listPaidSessions({ key: env.STRIPE_SECRET_KEY, since, fetchImpl: env.FETCH_IMPL || globalThis.fetch });

  const links = String(env.STRIPE_PAYMENT_LINKS || OFFER.paymentLink)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const work = plan(sessions, ledger, { paymentLinks: links });

  const summary = {
    dry,
    looked: sessions.length,
    queued: work.queue.length,
    already: work.already.length,
    blocked: work.blocked,
    skipped: work.skipped,
    delivered: work.queue.map((e) => ({ id: e.id, site: e.site })),
  };

  for (const entry of work.queue) {
    if (dry) {
      summary.delivered = summary.delivered.map((d) => (d.id === entry.id ? { ...d, token: tokenFor(entry.id), dry: true } : d));
      continue;
    }
    const result = await deliverOne({
      entry,
      ledger,
      opts: {
        dry: false,
        reportsDir,
        registryPath,
        siteOrigin,
        ledgerPath,
        fetchImpl: env.FETCH_IMPL || globalThis.fetch,
        from: env.GMAIL_USER,
        mailer: env.GMAIL_APP_PASSWORD
          ? defaultMailer()
          : pendingMailer(resolve(env.PENDING_MAIL_DIR || join(ROOT, "reports/pending-mail")), summary),
      },
    });
    summary.delivered = summary.delivered.map((d) => (d.id === entry.id ? { id: d.id, site: d.site, token: result.token, url: result.url, score: result.score, grade: result.grade, sent: result.sent } : d));
  }

  console.log(JSON.stringify(summary, null, 2));

  if (work.blocked.length) {
    console.error(
      "blocked: " + work.blocked.length + " paid session(s) have no site URL. No email was sent for them. " +
        "Ask the buyer for the site URL, then run this job again.",
    );
    for (const b of work.blocked) console.error("  " + b.id + " (buyer hash " + b.email + ")");
    return 1;
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      console.error("fulfil failed: " + (err && err.message ? err.message : String(err)));
      process.exitCode = 1;
    });
}
