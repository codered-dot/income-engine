import test from "node:test";
import assert from "node:assert/strict";
import { handleFirstCheck } from "../src/first-check.mjs";
import { planForOwner } from "../src/plans.mjs";
import { checkIssue, htmlResponse, htmlTarget, readData, startTarget, stubFetch, tempDataDir, writeData } from "./helpers.mjs";

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;

test("a stranger's issue becomes a real first result in under a minute", async () => {
  const dir = await tempDataDir();
  const target = await startTarget(htmlTarget("First Shop", 200));
  try {
    // The monitor URL is a public name; the real HTTP request goes to the local test server.
    const fetchImpl = (url, init) => fetch(String(url).replace("https://first.test/", target.url), init);
    const issue = checkIssue({ number: 11, login: "alice", url: "https://first.test/", name: "Alice Shop" });
    const result = await handleFirstCheck({ dataDir: dir, issue, now: NOW, fetchImpl, tlsProbe: async () => 55 });

    assert.equal(result.status, "checked");
    assert.match(result.monitor.id, /^first-test-[0-9a-f]{8}$/);
    assert.equal(result.monitor.owner, "alice");
    assert.equal(result.monitor.issue, 11);
    assert.equal(result.monitor.url, "https://first.test/");
    assert.equal(result.monitor.name, "Alice Shop");

    const monitors = await readData(dir, "monitors");
    assert.equal(monitors.monitors.length, 1);
    assert.equal(monitors.monitors[0].id, result.monitor.id);

    const status = await readData(dir, "status");
    const check = status.checks[result.monitor.id];
    assert.equal(check.state, "up");
    assert.equal(check.status_code, 200);
    assert.equal(check.title, "First Shop");
    assert.equal(check.tls_days_left, 55);
    assert.equal(check.checked_at, NOW);
    assert.equal(typeof check.latency_ms, "number");
    assert.equal(status.last_run.kind, "first-check");
    assert.equal(status.last_run.ok, true);

    assert.ok(result.comment.includes("**It is up.**"));
    assert.ok(result.comment.includes("HTTP 200"));
    assert.ok(result.comment.includes("Alice Shop"));
    assert.ok(result.comment.includes("2027-01-15 08:00 UTC"));
    assert.ok(result.comment.includes(`https://codered-dot.github.io/income-engine/watch/status/${result.monitor.id}/`));
    assert.ok(result.comment.includes("Free allows 5 monitors"));
    assert.ok(result.comment.includes("Pro is $9 per month"));
    assert.ok(result.comment.includes("@alice"));
    assert.ok(result.comment.startsWith("<!-- codered-watch:first-check -->"));
  } finally {
    await target.close();
  }
});

test("a down site is recorded and reported as down, not hidden", async () => {
  const dir = await tempDataDir();
  const target = await startTarget(htmlTarget("Broken Shop", 503));
  try {
    const fetchImpl = (url, init) => fetch(String(url).replace("https://down.test/", target.url), init);
    const result = await handleFirstCheck({
      dataDir: dir,
      issue: checkIssue({ number: 12, login: "bob", url: "https://down.test/" }),
      now: NOW,
      fetchImpl,
      tlsProbe: async () => null,
    });
    assert.equal(result.status, "checked");
    assert.equal(result.result.ok, false);
    assert.equal(result.result.status_code, 503);
    assert.ok(result.comment.includes("**It is down.**"));
    assert.ok(result.comment.includes("503"));
    const status = await readData(dir, "status");
    assert.equal(status.checks[result.monitor.id].state, "down");
    assert.match(result.monitor.name, /^down\.test$/);
  } finally {
    await target.close();
  }
});

test("the sixth free monitor is refused with the limit and the Pro price, and nothing is saved", async () => {
  const dir = await tempDataDir();
  const fetchImpl = stubFetch(async () => htmlResponse("Stub"));
  for (let i = 1; i <= 5; i += 1) {
    const ok = await handleFirstCheck({
      dataDir: dir,
      issue: checkIssue({ number: i, login: "carol", url: `https://site${i}.test/` }),
      now: NOW + i * 1000,
      fetchImpl,
      tlsProbe: async () => null,
    });
    assert.equal(ok.status, "checked");
  }
  const blocked = await handleFirstCheck({
    dataDir: dir,
    issue: checkIssue({ number: 6, login: "carol", url: "https://site6.test/" }),
    now: NOW + 6000,
    fetchImpl,
    tlsProbe: async () => null,
  });
  assert.equal(blocked.status, "limit");
  assert.equal(blocked.refusal.code, "monitors");
  assert.equal(blocked.refusal.limit, 5);
  assert.deepEqual(blocked.changed, []);
  assert.match(blocked.comment, /The Free plan allows 5 monitors/);
  assert.match(blocked.comment, /Pro is \$9 per month/);
  assert.match(blocked.comment, /pricing\//);
  const monitors = await readData(dir, "monitors");
  assert.equal(monitors.monitors.length, 5, "the sixth monitor is not saved");
});

test("Pro raises the limit to 50 monitors and the 51st is refused", async () => {
  const dir = await tempDataDir();
  const pro = await readData(dir, "pro");
  pro.grants.push({ owner: "dave", plan: "pro", granted_at: NOW - DAY, period_end: NOW + 10 * DAY, active_until: NOW + 10 * DAY, status: "active", subscription_id: "sub_dave", session_ids: ["cs_live_dave"] });
  await writeData(dir, "pro", pro);
  const fetchImpl = stubFetch(async () => htmlResponse("Stub"));
  for (let i = 1; i <= 50; i += 1) {
    const res = await handleFirstCheck({
      dataDir: dir,
      issue: checkIssue({ number: i, login: "dave", url: `https://pro${i}.test/` }),
      now: NOW + i * 1000,
      fetchImpl,
      tlsProbe: async () => null,
    });
    assert.equal(res.status, "checked", `monitor ${i} should be accepted`);
  }
  const blocked = await handleFirstCheck({
    dataDir: dir,
    issue: checkIssue({ number: 99, login: "dave", url: "https://pro99.test/" }),
    now: NOW + 60_000,
    fetchImpl,
    tlsProbe: async () => null,
  });
  assert.equal(blocked.status, "limit");
  assert.equal(blocked.refusal.limit, 50);
  const monitors = await readData(dir, "monitors");
  assert.equal(monitors.monitors.length, 50);
});

test("the same issue twice and the same URL twice do nothing twice", async () => {
  const dir = await tempDataDir();
  const fetchImpl = stubFetch(async () => htmlResponse("Stub"));
  const issue = checkIssue({ number: 21, login: "erin", url: "https://erin.test/" });
  const first = await handleFirstCheck({ dataDir: dir, issue, now: NOW, fetchImpl, tlsProbe: async () => null });
  assert.equal(first.status, "checked");
  const again = await handleFirstCheck({ dataDir: dir, issue, now: NOW + 1000, fetchImpl, tlsProbe: async () => null });
  assert.equal(again.status, "already");
  assert.deepEqual(again.changed, []);

  const duplicate = await handleFirstCheck({
    dataDir: dir,
    issue: checkIssue({ number: 22, login: "erin", url: "https://erin.test/" }),
    now: NOW + 2000,
    fetchImpl,
    tlsProbe: async () => null,
  });
  assert.equal(duplicate.status, "duplicate");
  assert.match(duplicate.comment, /already watch this URL/);
  const monitors = await readData(dir, "monitors");
  assert.equal(monitors.monitors.length, 1);
});

test("two people can watch the same URL and each gets a separate monitor", async () => {
  const dir = await tempDataDir();
  const fetchImpl = stubFetch(async () => htmlResponse("Stub"));
  const a = await handleFirstCheck({ dataDir: dir, issue: checkIssue({ number: 31, login: "frank", url: "https://shared.test/" }), now: NOW, fetchImpl, tlsProbe: async () => null });
  const b = await handleFirstCheck({ dataDir: dir, issue: checkIssue({ number: 32, login: "grace", url: "https://shared.test/" }), now: NOW + 1000, fetchImpl, tlsProbe: async () => null });
  assert.equal(a.status, "checked");
  assert.equal(b.status, "checked");
  assert.notEqual(a.monitor.id, b.monitor.id);
  const monitors = await readData(dir, "monitors");
  assert.equal(monitors.monitors.length, 2);
});

test("a private URL is refused with one sentence and nothing is saved or fetched", async () => {
  const dir = await tempDataDir();
  let fetched = 0;
  const fetchImpl = async () => {
    fetched += 1;
    return htmlResponse("Stub");
  };
  const result = await handleFirstCheck({
    dataDir: dir,
    issue: checkIssue({ number: 41, login: "heidi", url: "http://127.0.0.1/" }),
    now: NOW,
    fetchImpl,
    tlsProbe: async () => null,
  });
  assert.equal(result.status, "invalid");
  assert.equal(fetched, 0, "a refused URL is never fetched");
  assert.match(result.comment, /That URL cannot be watched/);
  assert.match(result.comment, /public domain name/);
  const monitors = await readData(dir, "monitors");
  assert.equal(monitors.monitors.length, 0);
});

test("an issue without the sign-up form heading is ignored", async () => {
  const dir = await tempDataDir();
  const result = await handleFirstCheck({ dataDir: dir, issue: { number: 1, user: { login: "x" }, body: "hello there" }, now: NOW });
  assert.equal(result.status, "ignored");
  const pro = await readData(dir, "pro");
  assert.equal(planForOwner(pro, "x", NOW).id, "free");
});
