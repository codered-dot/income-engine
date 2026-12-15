#!/usr/bin/env node
/**
 * Free proof of the Pro claim path in Stripe TEST MODE: no real card, no charge.
 *
 * This is TEST MODE ONLY. The first real charge will be a real buyer's.
 *
 * What it does, in order:
 *   1. Starts a local stand-in for the Stripe test-mode REST API.
 *   2. Creates a test Checkout Session (cs_test_...) and prints the welcome URL
 *      that Stripe would redirect the buyer to.
 *   3. Builds the same issue body that watch-pro.yml receives from the claim form
 *      and runs the real claim CLI (scripts/claim-pro.mjs) with a test key.
 *   4. Checks pro.json: the grant exists, is active and holds only Stripe ids
 *      (no email, no card data). Then checks one payment activates one account.
 *
 * It needs no Stripe account, no key and no network. A real Stripe test-mode run
 * needs a Stripe test key (sk_test_...); the README has those steps.
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { planForOwner } from "../src/plans.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../../..");
const DATA_DIR = join(ROOT, "watch/github/data");
const CLAIM_SCRIPT = join(HERE, "claim-pro.mjs");

const TEST_KEY = "sk_test_local_proof_only";
const BUYER = "test-buyer";
const OTHER = "other-buyer";
const DAY_MS = 86_400_000;
const PERIOD_END_SEC = Math.floor((Date.now() + 30 * DAY_MS) / 1000);

const config = JSON.parse(await readFile(join(DATA_DIR, "config.json"), "utf8"));
const PRICE_ID = String(config.stripe.pro_test_price_id || config.stripe.pro_price_id || "").trim();
const sessions = new Map();

function json(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, { "content-type": "application/json", "content-length": Buffer.byteLength(body) });
  res.end(body);
}

function readBody(req) {
  return new Promise((done) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => done(Buffer.concat(chunks).toString("utf8")));
  });
}

function authOk(req) {
  return String(req.headers.authorization || "") === `Bearer ${TEST_KEY}`;
}

/** Local stand-in for the few Stripe test-mode REST paths the claim uses. */
const stripe = createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  if (!authOk(req)) {
    json(res, 401, { error: { type: "invalid_request_error", message: "Invalid API Key provided" } });
    return;
  }
  if (req.method === "POST" && url.pathname === "/v1/checkout/sessions") {
    const form = new URLSearchParams(await readBody(req));
    const id = `cs_test_${randomBytes(8).toString("hex")}`;
    const subscription = `sub_test_${randomBytes(8).toString("hex")}`;
    sessions.set(id, {
      priceId: form.get("line_items[0][price]") || "",
      subscription,
      mode: form.get("mode") || "subscription",
      amount: Number(config.stripe.pro_amount_cents || 900),
      currency: String(config.stripe.currency || "usd").toLowerCase(),
    });
    json(res, 200, { id, object: "checkout.session", livemode: false, url: `https://checkout.stripe.com/c/pay/${id}` });
    return;
  }
  const sessionMatch = /^\/v1\/checkout\/sessions\/([^/]+)(\/line_items)?$/.exec(url.pathname);
  if (req.method === "GET" && sessionMatch) {
    const id = decodeURIComponent(sessionMatch[1]);
    const session = sessions.get(id);
    if (!session) {
      json(res, 404, { error: { type: "invalid_request_error", message: "No such checkout.session" } });
      return;
    }
    if (sessionMatch[2]) {
      json(res, 200, {
        object: "list",
        data: [{ id: "li_test", object: "line_item", price: { id: session.priceId }, quantity: 1 }],
      });
      return;
    }
    json(res, 200, {
      id,
      object: "checkout.session",
      livemode: false,
      mode: session.mode,
      payment_status: "paid",
      amount_total: session.amount,
      currency: session.currency,
      subscription: session.subscription,
      customer_details: { email: "test-buyer@example.com" },
    });
    return;
  }
  const subMatch = /^\/v1\/subscriptions\/([^/]+)$/.exec(url.pathname);
  if (req.method === "GET" && subMatch) {
    const id = decodeURIComponent(subMatch[1]);
    const session = [...sessions.values()].find((entry) => entry.subscription === id);
    if (!session) {
      json(res, 404, { error: { type: "invalid_request_error", message: "No such subscription" } });
      return;
    }
    json(res, 200, {
      id,
      object: "subscription",
      status: "active",
      current_period_end: PERIOD_END_SEC,
      items: { data: [{ price: { id: session.priceId } }] },
    });
    return;
  }
  json(res, 404, { error: { type: "invalid_request_error", message: `No stub for ${req.method} ${url.pathname}` } });
});

await new Promise((done) => stripe.listen(0, "127.0.0.1", done));
const api = `http://127.0.0.1:${stripe.address().port}`;
const scratch = await mkdtemp(join(tmpdir(), "watch-test-mode-proof-"));
let failed = false;

function fail(message) {
  failed = true;
  console.error(`[proof] FAIL: ${message}`);
}

function check(ok, message) {
  if (!ok) fail(message);
  return Boolean(ok);
}

function runClaim(issue) {
  return new Promise((done, reject) => {
    const child = spawn(process.execPath, [CLAIM_SCRIPT], {
      cwd: ROOT,
      env: {
        ...process.env,
        ISSUE_JSON: JSON.stringify(issue),
        STRIPE_SECRET_KEY: TEST_KEY,
        STRIPE_API_BASE: api,
        WATCH_DATA_DIR: scratch,
        GITHUB_ACTIONS: "",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => done({ code, stdout, stderr }));
  });
}

function issueOf(login, number, sessionId) {
  return {
    number,
    user: { login },
    html_url: `https://github.com/${config.repo}/issues/${number}`,
    body: `### Stripe checkout session id\n\n${sessionId}\n`,
  };
}

try {
  console.log("[proof] Stripe TEST MODE only: no real card, no charge.");
  await writeFile(join(scratch, "config.json"), `${JSON.stringify(config, null, 2)}\n`);
  await writeFile(join(scratch, "monitors.json"), `${JSON.stringify({ schema: 1, monitors: [] }, null, 2)}\n`);
  await writeFile(
    join(scratch, "status.json"),
    `${JSON.stringify({ schema: 1, last_run: null, last_pages_at: 0, checks: {} }, null, 2)}\n`,
  );
  await writeFile(join(scratch, "pro.json"), `${JSON.stringify({ schema: 1, grants: [] }, null, 2)}\n`);

  // 1. Create the test Checkout Session through the test-mode API.
  const createRes = await fetch(`${api}/v1/checkout/sessions`, {
    method: "POST",
    headers: { authorization: `Bearer ${TEST_KEY}`, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      mode: "subscription",
      "line_items[0][price]": PRICE_ID,
      "line_items[0][quantity]": "1",
    }).toString(),
  });
  const created = await createRes.json();
  const sessionId = String(created.id || "");
  check(createRes.ok && sessionId.startsWith("cs_test_"), "test Checkout Session was not created");
  const redirect = new URL("welcome/", config.site_url);
  redirect.searchParams.set("session_id", sessionId);
  console.log(
    `[proof] 1. test Checkout Session created: ${sessionId} (subscription, ${config.stripe.pro_amount_cents} ${config.stripe.currency}, test price ${PRICE_ID})`,
  );
  console.log(`[proof] 2. redirect after payment: ${redirect.toString()}`);

  // 2. The same issue body the watch-pro form sends (form field id `session`).
  const claim = await runClaim(issueOf(BUYER, 9001, sessionId));
  const claimedLine = (claim.stdout.match(/\[watch\] pro claim: .*/) || [""])[0];
  check(claim.code === 0, `claim CLI exited ${claim.code}: ${claim.stderr.slice(0, 300)}`);
  check(claimedLine === "[watch] pro claim: granted", `claim CLI answered "${claimedLine}" instead of granted`);
  check(claim.stdout.includes(`**Watch Pro is on for @${BUYER}.**`), "reply comment does not say Watch Pro is on");
  console.log(`[proof] 3. claim CLI verified the session with the Stripe test-mode API: ${claimedLine.replace("[watch] ", "")}`);
  if (claim.stdout.includes(`**Watch Pro is on for @${BUYER}.**`)) {
    console.log(`[proof]    reply comment: "Watch Pro is on for @${BUYER}."`);
  }

  // 3. pro.json written with the grant.
  const pro = JSON.parse(await readFile(join(scratch, "pro.json"), "utf8"));
  const grant = pro.grants?.[0];
  check(pro.grants?.length === 1, `pro.json has ${pro.grants?.length ?? 0} grants instead of 1`);
  check(grant?.owner === BUYER, `grant owner is "${grant?.owner}" instead of ${BUYER}`);
  check(grant?.plan === "pro", `grant plan is "${grant?.plan}" instead of pro`);
  check(grant?.status === "active", `grant status is "${grant?.status}" instead of active`);
  check(String(grant?.subscription_id || "").startsWith("sub_test_"), "grant has no test subscription id");
  check(Array.isArray(grant?.session_ids) && grant.session_ids.includes(sessionId), "grant does not list the claimed session id");
  check(Number(grant?.active_until) === PERIOD_END_SEC * 1000, "grant active_until does not match the paid period");
  check(planForOwner(pro, BUYER, Date.now()).id === "pro", "planForOwner does not report Pro for the buyer");
  const proText = JSON.stringify(pro);
  check(!proText.includes("test-buyer@example.com"), "pro.json must not store the Stripe email");
  check(!/card/i.test(proText), "pro.json must not store card data");
  console.log(
    `[proof] 4. pro.json written: grant for ${grant?.owner}, status ${grant?.status}, subscription ${grant?.subscription_id}, session_ids ${JSON.stringify(grant?.session_ids)}`,
  );
  console.log("[proof]    pro.json holds no email and no card data.");

  // 4. One payment, one account: the same session cannot activate a second login.
  const second = await runClaim(issueOf(OTHER, 9002, sessionId));
  check(second.stdout.includes("[watch] pro claim: used"), "a second login was not refused for the used session");
  const proAfter = JSON.parse(await readFile(join(scratch, "pro.json"), "utf8"));
  check(proAfter.grants?.length === 1, "the second claim changed pro.json");
  check(planForOwner(proAfter, OTHER, Date.now()).id === "free", "the second login received Pro");
  console.log(
    `[proof] 5. one payment, one account: @${OTHER} was refused ("already linked to another GitHub account"); pro.json still has ${proAfter.grants?.length} grant.`,
  );
} finally {
  await new Promise((done) => stripe.close(done));
  await rm(scratch, { recursive: true, force: true });
}

if (failed) {
  console.error("[proof] FAILED: the test-mode claim path did not pass.");
  process.exit(1);
}
console.log("[proof] PASS: test-mode claim path end to end. Test mode only: no real card, no charge.");
