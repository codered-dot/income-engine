import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  tokenFor,
  plan,
  eligible,
  deliverOne,
  loadLedger,
  emailText,
  reportInput,
  requireEnv,
  siteFrom,
  emailHash,
  main,
  OFFER,
} from "../scripts/fulfil.mjs";
import { TOKEN_RE } from "../scripts/new-report.mjs";
import { buildMessage } from "../scripts/mail.mjs";

const SESSION = {
  id: "cs_test_duplicate",
  object: "checkout.session",
  payment_status: "paid",
  status: "complete",
  payment_link: OFFER.paymentLink,
  amount_total: 14900,
  currency: "usd",
  customer_details: { email: "buyer@example.com", name: "Nora Buyer" },
  custom_fields: [{ key: "siteurl", type: "text", text: { value: "https://example.com" } }],
};

/* ------------------------------------------------------------------ fixtures */

function fakeSite() {
  return async (url) => {
    const u = String(url);
    const headers = { "strict-transport-security": "max-age=1", "x-content-type-options": "nosniff" };
    if (u.endsWith("/robots.txt")) return { ok: true, status: 200, headers, text: async () => "User-agent: GPTBot\nAllow: /\n" };
    if (u.endsWith("/llms.txt")) return { ok: true, status: 200, headers, text: async () => "# Example\n\n- [Home](https://example.com)\n" };
    if (u.endsWith("/sitemap.xml")) return { ok: true, status: 200, headers, text: async () => "<urlset><url><loc>https://example.com/</loc></url></urlset>" };
    return {
      ok: true,
      status: 200,
      headers,
      text: async () => '<!doctype html><html><head><script type="application/ld+json">{"@type":"WebSite"}</script></head><body>hello</body></html>',
    };
  };
}

function fakeStripe(sessions) {
  const site = fakeSite();
  return async (url) => {
    if (String(url).includes("/v1/checkout/sessions")) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ object: "list", data: sessions, has_more: false }) };
    }
    return site(url);
  };
}

/** A tiny SMTP server that records the messages it accepts. */
async function smtpSink() {
  const messages = [];
  const server = createServer((socket) => {
    socket.setEncoding("utf8");
    let buf = "";
    let inData = false;
    let inAuth = 0;
    let msg = "";
    socket.write("220 sink ready\r\n");
    socket.on("data", (chunk) => {
      buf += chunk;
      let idx;
      while ((idx = buf.indexOf("\r\n")) >= 0) {
        const line = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        if (inData) {
          if (line === ".") {
            inData = false;
            messages.push(msg);
            msg = "";
            socket.write("250 2.0.0 queued\r\n");
          } else {
            msg += line + "\n";
          }
          continue;
        }
        const upper = line.toUpperCase();
        if (upper.startsWith("EHLO")) socket.write("250-sink\r\n250 AUTH LOGIN\r\n");
        else if (upper === "AUTH LOGIN") {
          inAuth = 1;
          socket.write("334 VXNlcm5hbWU6\r\n");
        } else if (inAuth === 1) {
          inAuth = 2;
          socket.write("334 UGFzc3dvcmQ6\r\n");
        } else if (inAuth === 2) {
          inAuth = 0;
          socket.write("235 2.7.0 accepted\r\n");
        } else if (upper === "DATA") {
          inData = true;
          socket.write("354 go ahead\r\n");
        } else if (upper === "QUIT") {
          socket.write("221 bye\r\n");
          socket.end();
        } else socket.write("250 ok\r\n");
      }
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, messages, port: server.address().port, close: () => new Promise((r) => server.close(r)) };
}

async function sandbox() {
  const dir = await mkdtemp(join(tmpdir(), "codered-fulfil-"));
  return {
    dir,
    reportsDir: join(dir, "reports"),
    registryPath: join(dir, "registry.json"),
    ledgerPath: join(dir, "delivered.json"),
    cleanup: () => rm(dir, { recursive: true, force: true }),
  };
}

/* --------------------------------------------------------------------- tests */

test("a token is derived from the Stripe id, so one payment has one folder", () => {
  const a = tokenFor(SESSION.id);
  const b = tokenFor(SESSION.id);
  const c = tokenFor("cs_test_other");
  assert.equal(a, b, "same Stripe id, same token");
  assert.notEqual(a, c, "a different payment gets a different folder");
  assert.match(a, TOKEN_RE);
  assert.equal(a.length, 52);
});

test("a duplicate Stripe id cannot produce a second email or a second report", async (t) => {
  const s = await sandbox();
  t.after(s.cleanup);

  const ledger = await loadLedger(s.ledgerPath);
  const sent = [];
  const mailer = async ({ to, subject, text }) => {
    sent.push({ to, subject, text });
    return { accepted: true, messageId: "test-" + sent.length };
  };
  const opts = {
    reportsDir: s.reportsDir,
    registryPath: s.registryPath,
    ledgerPath: s.ledgerPath,
    siteOrigin: "https://codered-dot.github.io/income-engine",
    fetchImpl: fakeSite(),
    from: "tasdit44@gmail.com",
    mailer,
  };

  // First run: one payment, one delivery.
  const first = plan([SESSION], ledger);
  assert.equal(first.queue.length, 1);
  assert.equal(plan([SESSION], ledger).already.length, 0);
  const result = await deliverOne({ entry: first.queue[0], ledger, opts });
  assert.equal(result.sent, true);

  // Second run: the same Stripe id comes back from Stripe again.
  const second = plan([SESSION], ledger);
  assert.equal(second.queue.length, 0, "nothing is queued twice");
  assert.equal(second.already.length, 1, "the id is in the ledger");
  assert.equal(second.already[0].url, result.url);

  // A third pass over the same ledger changes nothing either.
  for (const entry of plan([SESSION], ledger).queue) await deliverOne({ entry, ledger, opts });

  assert.equal(sent.length, 1, "exactly one email, ever");
  assert.equal(sent[0].to, "buyer@example.com");

  const folders = await readdir(s.reportsDir);
  assert.deepEqual(folders, [result.token], "exactly one report folder");

  const stored = JSON.parse(await readFile(s.ledgerPath, "utf8"));
  assert.deepEqual(Object.keys(stored.delivered), [SESSION.id], "one ledger row keyed by the Stripe id");
  assert.equal(stored.delivered[SESSION.id].token, result.token);
  assert.match(stored.delivered[SESSION.id].url, /^https:\/\/codered-dot\.github\.io\/income-engine\/reports\/[a-z2-7]{52}\/$/);
  assert.equal(stored.delivered[SESSION.id].emailHash, emailHash("buyer@example.com"));
  assert.equal(JSON.stringify(stored).includes("buyer@example.com"), false, "the public repo never holds the address");

  const html = await readFile(join(s.reportsDir, result.token, "index.html"), "utf8");
  assert.match(html, /noindex/);
  assert.ok(html.includes(result.url));
});

test("the whole job runs, sends one mail and is safe to run again", async (t) => {
  const s = await sandbox();
  const sink = await smtpSink();
  t.after(async () => {
    await sink.close();
    await s.cleanup();
  });

  Object.assign(process.env, {
    STRIPE_SECRET_KEY: "sk_test_fake",
    GMAIL_USER: "tasdit44@gmail.com",
    GMAIL_APP_PASSWORD: "not-a-real-password",
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: String(sink.port),
    SMTP_SECURE: "0",
    SMTP_STARTTLS: "0",
  });

  const env = {
    STRIPE_SECRET_KEY: "sk_test_fake",
    GMAIL_USER: "tasdit44@gmail.com",
    GMAIL_APP_PASSWORD: "not-a-real-password",
    DELIVERED_LEDGER: s.ledgerPath,
    REPORTS_DIR: s.reportsDir,
    REPORTS_REGISTRY: s.registryPath,
    SITE_ORIGIN: "https://codered-dot.github.io/income-engine",
    FETCH_IMPL: fakeStripe([SESSION]),
  };

  assert.equal(await main([], env), 0, "first run exits clean");
  assert.equal(sink.messages.length, 1, "one email accepted by the mail server");

  assert.equal(await main([], env), 0, "second run exits clean too");
  assert.equal(sink.messages.length, 1, "the second run sends nothing");

  const raw = sink.messages[0];
  assert.match(raw, /^To: buyer@example\.com$/m);
  assert.match(raw, /^From: tasdit44@gmail\.com$/m);
  assert.match(raw, /^Reply-To: tasdit44@gmail\.com$/m);
  assert.match(raw, /^Subject: Your AI-readiness audit: \d+\/100 for example\.com$/m);

  const body = Buffer.from(raw.split("\r?\n\r?\n").pop(), "base64").toString("utf8");
  const token = tokenFor(SESSION.id);
  assert.ok(body.includes("https://codered-dot.github.io/income-engine/reports/" + token + "/"), "the email carries the permanent link");
  assert.match(body, /Score: \d+ of 100, grade [A-E]\./);
  assert.ok(body.includes("What is in it:"));
  assert.ok(body.includes("Reply to this email"), "the buyer is told how to reply");

  const folders = await readdir(s.reportsDir);
  assert.deepEqual(folders, [token]);
});

test("only paid sessions from the audit link are delivered", () => {
  assert.equal(eligible(SESSION).ok, true);
  assert.equal(eligible({ ...SESSION, payment_status: "unpaid" }).ok, false);
  assert.equal(eligible({ ...SESSION, payment_link: "plink_other" }).ok, false);
  assert.equal(eligible({ ...SESSION, amount_total: 500 }).ok, false);
  assert.equal(eligible({ ...SESSION, currency: "eur" }).ok, false);
  assert.equal(eligible({ ...SESSION, customer_details: {} }).ok, false, "no buyer address, no email");
  assert.equal(eligible({ ...SESSION, payment_link: null, metadata: { offer: OFFER.offerTag } }).ok, true);

  const work = plan([SESSION, { ...SESSION, id: "cs_test_2", payment_status: "unpaid" }], { delivered: {} });
  assert.equal(work.queue.length, 1);
  assert.equal(work.skipped.length, 1);
});

test("a paid buyer with no site URL blocks the job instead of faking a delivery", async () => {
  const noSite = { ...SESSION, id: "cs_test_no_site", custom_fields: [], metadata: {} };
  const work = plan([noSite], { delivered: {} });
  assert.equal(work.queue.length, 0);
  assert.equal(work.blocked.length, 1);
  assert.match(work.blocked[0].reason, /no site URL/);
  assert.equal(siteFrom(noSite), "");

  const s = await sandbox();
  try {
    const sent = [];
    const code = await main([], {
      STRIPE_SECRET_KEY: "sk_test_fake",
      GMAIL_USER: "tasdit44@gmail.com",
      GMAIL_APP_PASSWORD: "x",
      DELIVERED_LEDGER: s.ledgerPath,
      REPORTS_DIR: s.reportsDir,
      REPORTS_REGISTRY: s.registryPath,
      FETCH_IMPL: async (url) =>
        String(url).includes("/v1/checkout/sessions")
          ? { ok: true, status: 200, text: async () => JSON.stringify({ data: [noSite], has_more: false }) }
          : { ok: true, status: 200, headers: {}, text: async () => "" },
    });
    assert.equal(code, 1, "the job fails loudly");
    assert.equal(sent.length, 0);
  } finally {
    await s.cleanup();
  }
});

test("a missing secret is named in the error and nothing is sent", async () => {
  assert.throws(() => requireEnv({}, ["STRIPE_SECRET_KEY", "GMAIL_APP_PASSWORD"]), /missing secret\(s\): STRIPE_SECRET_KEY, GMAIL_APP_PASSWORD/);
  assert.throws(() => requireEnv({ STRIPE_SECRET_KEY: "  " }, ["STRIPE_SECRET_KEY"]), /GITHUB -> Settings/);
  await assert.rejects(main([], {}), /missing secret\(s\): STRIPE_SECRET_KEY/);
});

test("the report and the email say the same score in plain words", () => {
  const check = {
    score: 62,
    grade: "C",
    checkedAt: "2026-12-14T10:00:00Z",
    checks: [
      { id: "llms", label: "llms.txt", status: "pass", detail: "/llms.txt present" },
      { id: "headers", label: "security headers", status: "fail", detail: "2 of 6 present" },
    ],
  };
  const report = reportInput({ session: SESSION, check, site: "https://example.com" });
  assert.equal(report.score, 62);
  assert.equal(report.grade, "C");
  assert.equal(report.buyer, "Nora Buyer");
  assert.equal(report.checks.length, 2);
  assert.equal(report.fixes[0].priority, "high", "a failed check is the first fix");

  const url = "https://codered-dot.github.io/income-engine/reports/" + tokenFor(SESSION.id) + "/";
  const text = emailText({ report, url, site: "https://example.com" });
  assert.ok(text.includes("Score: 62 of 100, grade C."));
  assert.ok(text.includes(url));
  assert.ok(text.includes("security headers: FAIL"));
  assert.ok(text.includes("Hi Nora,"));

  const message = buildMessage({ from: "tasdit44@gmail.com", to: "buyer@example.com", subject: "Test", text });
  assert.match(message, /^MIME-Version: 1\.0$/m);
  assert.match(message, /Content-Transfer-Encoding: base64/);
});
