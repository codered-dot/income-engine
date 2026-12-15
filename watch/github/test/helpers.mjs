import { createServer } from "node:http";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DATA_DIR, loadData } from "../src/store.mjs";

/** A temp copy of the committed data dir, with empty monitors/status/pro. */
export async function tempDataDir() {
  const dir = await mkdtemp(join(tmpdir(), "watch-github-test-"));
  const data = await loadData(DATA_DIR);
  const base = {
    config: data.config,
    monitors: { schema: 1, monitors: [] },
    status: { schema: 1, last_run: null, last_pages_at: 0, checks: {} },
    pro: { schema: 1, grants: [] },
  };
  for (const key of Object.keys(base)) {
    await writeFile(join(dir, `${key}.json`), `${JSON.stringify(base[key], null, 2)}\n`);
  }
  return dir;
}

export async function readData(dir, key) {
  return JSON.parse(await readFile(join(dir, `${key}.json`), "utf8"));
}

export async function writeData(dir, key, value) {
  await writeFile(join(dir, `${key}.json`), `${JSON.stringify(value, null, 2)}\n`);
}

/** A real local HTTP server. `handler(req, res)` answers every request. */
export function startTarget(handler) {
  return new Promise((resolve) => {
    const server = createServer(handler);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}/`,
        port,
        close: () =>
          new Promise((done) => {
            server.closeAllConnections?.();
            server.close(() => done());
          }),
      });
    });
  });
}

export function htmlTarget(title, status = 200, body = "ok") {
  return (req, res) => {
    if (req.url === "/final") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(`<html><head><title>${title}</title></head><body>${body}</body></html>`);
      return;
    }
    res.writeHead(status, { "content-type": "text/html; charset=utf-8" });
    res.end(`<html><head><title>${title}</title></head><body>${body}</body></html>`);
  };
}

/** A fetch stub that records calls and answers with a Response or throws. */
export function stubFetch(routes) {
  const calls = [];
  const fn = async (url, init = {}) => {
    const target = String(url);
    calls.push({ url: target, method: init.method || "GET", body: init.body || null, headers: init.headers || {} });
    const answer = await routes(target, init);
    if (answer instanceof Response) return answer;
    if (answer === undefined) throw new Error(`no stub for ${target}`);
    return answer;
  };
  fn.calls = calls;
  return fn;
}

export function htmlResponse(title = "Stub page", status = 200) {
  return new Response(`<html><head><title>${title}</title></head><body>ok</body></html>`, {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

export function checkIssue({ number = 1, login = "tester", url = "https://example.com", name = "" } = {}) {
  return {
    number,
    user: { login },
    body: `### Website URL\n\n${url}\n\n### Name (optional)\n\n${name || "_No response_"}\n`,
    html_url: `https://github.com/codered-dot/income-engine/issues/${number}`,
  };
}

export function proIssue({ number = 2, login = "buyer", session = "cs_live_test1234567890" } = {}) {
  return {
    number,
    user: { login },
    body: `### Stripe checkout session id\n\n${session}\n`,
    html_url: `https://github.com/codered-dot/income-engine/issues/${number}`,
  };
}

/** Stripe REST stub for a paid Watch Pro subscription session. */
export function stripeRoutes({
  sessionId = "cs_live_test1234567890",
  subscriptionId = "sub_test1234567890",
  paid = "paid",
  mode = "subscription",
  amount = 900,
  currency = "usd",
  priceId = "price_1Ul4LWV05gWq3LvXb6zBzW5p",
  subStatus = "active",
  periodEndSec = 1_900_000_000,
  periodOnItems = false,
  sessionStatus = 200,
  subStatusHttp = 200,
} = {}) {
  const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
  return (url) => {
    if (url.includes(`/v1/checkout/sessions/${sessionId}/line_items`)) {
      return json({ object: "list", data: [{ id: "li_1", price: { id: priceId }, quantity: 1 }] });
    }
    if (url.includes(`/v1/checkout/sessions/${sessionId}`)) {
      if (sessionStatus !== 200) return new Response("{}", { status: sessionStatus });
      return json({
        id: sessionId,
        object: "checkout.session",
        mode,
        payment_status: paid,
        amount_total: amount,
        currency,
        subscription: subscriptionId,
        customer_details: { email: "buyer@example.com" },
      });
    }
    if (url.includes(`/v1/subscriptions/${subscriptionId}`)) {
      if (subStatusHttp !== 200) return new Response("{}", { status: subStatusHttp });
      const base = { id: subscriptionId, object: "subscription", status: subStatus };
      if (periodOnItems) base.items = { data: [{ current_period_end: periodEndSec }] };
      else base.current_period_end = periodEndSec;
      return json(base);
    }
    return undefined;
  };
}
