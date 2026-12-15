import test from "node:test";
import assert from "node:assert/strict";
import { daysLeftFromValidTo, extractTitle, runCheck } from "../src/check.mjs";
import { htmlTarget, startTarget, stubFetch, htmlResponse } from "./helpers.mjs";

test("a real request to a local server returns the measured result", async () => {
  const server = await startTarget(htmlTarget("Local Shop", 200));
  try {
    const result = await runCheck(server.url, { tlsProbe: async () => null });
    assert.equal(result.ok, true);
    assert.equal(result.state, "up");
    assert.equal(result.status_code, 200);
    assert.equal(result.title, "Local Shop");
    assert.equal(typeof result.latency_ms, "number");
    assert.ok(result.latency_ms >= 0);
    assert.equal(result.tls_days_left, null);
    assert.match(result.summary, /^HTTP 200 in \d+ ms$/);
    assert.equal(result.error, null);
  } finally {
    await server.close();
  }
});

test("a 500 is a down result with the real status, not an exception", async () => {
  const server = await startTarget(htmlTarget("Broken", 503));
  try {
    const result = await runCheck(server.url, { tlsProbe: async () => null });
    assert.equal(result.ok, false);
    assert.equal(result.state, "down");
    assert.equal(result.status_code, 503);
    assert.match(result.summary, /^HTTP 503 in \d+ ms$/);
  } finally {
    await server.close();
  }
});

test("a dead port is a down result with a readable error", async () => {
  const server = await startTarget(htmlTarget("Gone"));
  const url = server.url;
  await server.close();
  const result = await runCheck(url, { tlsProbe: async () => null, timeoutMs: 1500 });
  assert.equal(result.ok, false);
  assert.equal(result.state, "down");
  assert.equal(result.status_code, null);
  assert.match(result.summary, /^Request failed: /);
  assert.ok(result.error);
});

test("a slow target times out as down, within the timeout", async () => {
  const server = await startTarget(() => {
    // never answers
  });
  try {
    const started = Date.now();
    const result = await runCheck(server.url, { tlsProbe: async () => null, timeoutMs: 200 });
    const elapsed = Date.now() - started;
    assert.equal(result.ok, false);
    assert.equal(result.state, "down");
    assert.match(result.summary, /timed out|aborted/i);
    assert.ok(elapsed < 3000, `runCheck took ${elapsed} ms`);
  } finally {
    await server.close();
  }
});

test("redirects are followed and the final URL is recorded", async () => {
  let base = "";
  const server = await new Promise((resolve) => {
    import("node:http").then(({ createServer }) => {
      const s = createServer((req, res) => {
        if (req.url === "/start") {
          res.writeHead(302, { location: `${base}/final` });
          res.end();
          return;
        }
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end("<html><head><title>Final page</title></head></html>");
      });
      s.listen(0, "127.0.0.1", () => {
        const { port } = s.address();
        base = `http://127.0.0.1:${port}`;
        resolve({ url: `${base}/start`, close: () => new Promise((done) => s.close(() => done())) });
      });
    });
  });
  try {
    const result = await runCheck(server.url, { tlsProbe: async () => null });
    assert.equal(result.ok, true);
    assert.equal(result.status_code, 200);
    assert.equal(result.title, "Final page");
    assert.equal(result.final_url, `${base}/final`);
  } finally {
    await server.close();
  }
});

test("a redirect to a non-http scheme fails softly", async () => {
  const fetchImpl = stubFetch(async () => new Response(null, { status: 302, headers: { location: "ftp://example.com/" } }));
  const result = await runCheck("https://example.com/", { fetchImpl, tlsProbe: async () => null });
  assert.equal(result.ok, false);
  assert.match(result.summary, /unsupported address/i);
});

test("TLS days come from the certificate and are shown in the summary", async () => {
  const fetchImpl = stubFetch(async () => htmlResponse("Secure shop", 200));
  const result = await runCheck("https://secure.test/", { fetchImpl, tlsProbe: async () => 42 });
  assert.equal(result.ok, true);
  assert.equal(result.tls_days_left, 42);
  assert.match(result.summary, /TLS certificate valid for 42 more days/);

  const one = await runCheck("https://secure.test/", { fetchImpl, tlsProbe: async () => 1 });
  assert.match(one.summary, /1 more day$/);

  const failedProbe = await runCheck("https://secure.test/", {
    fetchImpl,
    tlsProbe: async () => {
      throw new Error("probe down");
    },
  });
  assert.equal(failedProbe.ok, true, "a TLS probe failure never marks a site down");
  assert.equal(failedProbe.tls_days_left, null);
});

test("daysLeftFromValidTo and extractTitle handle real formats", () => {
  const now = Date.parse("2026-12-15T08:00:00Z");
  assert.equal(daysLeftFromValidTo("2026-12-25T08:00:00Z", now), 10);
  assert.equal(daysLeftFromValidTo("garbage", now), null);
  assert.equal(daysLeftFromValidTo("Dec 25 08:00:00 2026 GMT", now) !== null, true);
  assert.equal(extractTitle("<html><head><title>  A &amp; B&#39;s shop </title></head></html>"), "A & B's shop");
  assert.equal(extractTitle("<html></html>"), null);
});

test("runCheck never throws on nonsense input", async () => {
  const result = await runCheck("not a url at all");
  assert.equal(result.ok, false);
  assert.equal(result.state, "down");
  const scheme = await runCheck("ftp://example.com/");
  assert.equal(scheme.state, "down");
});
