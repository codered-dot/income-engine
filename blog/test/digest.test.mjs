import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { resolve } from "../src/pages.js";
import { SITE } from "../src/catalog.js";
import {
  buildEdition,
  editionSummary,
  isoWeekOf,
  parseWeekId,
  weekFromPath,
  weekIdOf,
  weekRange,
  weekStart,
} from "../src/digest-core.js";
import { handleDigestBuild, loadDigestContext } from "../src/digest.js";

// A small payload with known answers. The edition is built from it, so the test
// checks the renderer and the maths, not a number typed twice.
const PAYLOAD = {
  schema: 1,
  generated_at: "2026-12-11T21:17:08.111Z",
  method_version: 1,
  engine: "agentready-core",
  counts: { listed: 6, scored: 5, blocked: 1, unreachable: 0, median: 50, mean: 50 },
  scores: [
    { domain: "a.com", name: "A", category: "news", status: "scored", score: 50, grade: "C", checked_at: "2026-12-11T04:00:00.000Z", checks: { sitemap: { status: "fail" }, "llms-txt": { status: "pass" } } },
    { domain: "b.com", name: "B", category: "news", status: "scored", score: 40, grade: "D", checked_at: "2026-12-11T04:01:00.000Z", checks: { sitemap: { status: "fail" }, "llms-txt": { status: "fail" } } },
    { domain: "c.com", name: "C", category: "travel", status: "scored", score: 70, grade: "B", checked_at: "2026-12-11T04:02:00.000Z", checks: { sitemap: { status: "partial" }, "llms-txt": { status: "pass" } } },
    { domain: "d.com", name: "D", category: "travel", status: "scored", score: 60, grade: "C", checked_at: "2026-12-11T04:03:00.000Z", checks: { sitemap: { status: "fail" }, "llms-txt": { status: "pass" } } },
    { domain: "e.com", name: "E", category: "news", status: "scored", score: 30, grade: "F", checked_at: "2026-12-11T04:04:00.000Z", checks: { sitemap: { status: "fail" }, "llms-txt": { status: "fail" } } },
    { domain: "z.com", name: "Z", category: "news", status: "blocked", score: null, grade: null, checked_at: "2026-12-11T04:05:00.000Z", reason: { code: "robots-blocked" } },
  ],
};

const REFERENCE = {
  kind: "edition",
  week: "2026-W49",
  at: "2026-12-04T09:00:00.000Z",
  scores: { "a.com": 45, "b.com": 44, "c.com": 66, "e.com": 32, "z.com": 55 },
};

const EDITION = buildEdition(PAYLOAD, { week: "2026-W50", builtAt: "2026-12-11T22:00:00.000Z", reference: REFERENCE });
const SUMMARY = editionSummary(EDITION);

function call(path, options) {
  return resolve(path, options);
}

function isWellFormedXml(xml) {
  const body = String(xml)
    .replace(/<\?xml[^>]*\?>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "");
  const stack = [];
  for (const match of body.matchAll(/<(\/?)([A-Za-z_][\w:.-]*)([^>]*?)(\/?)>/g)) {
    const [, closing, name, , selfClosing] = match;
    if (selfClosing) continue;
    if (closing) {
      if (stack.pop() !== name) return { ok: false, reason: `unexpected </${name}>` };
    } else {
      stack.push(name);
    }
  }
  return stack.length === 0 ? { ok: true } : { ok: false, reason: `unclosed <${stack.at(-1)}>` };
}

function fakeKv() {
  const store = new Map();
  return {
    store,
    async get(key, type) {
      if (!store.has(key)) return null;
      const value = store.get(key);
      return type === "json" ? JSON.parse(value) : value;
    },
    async put(key, value) {
      store.set(key, value);
    },
  };
}

test("an edition renders with its own numbers, movers and the paid line", () => {
  const { status, body } = call("/digest/2026-W50", { digestEdition: EDITION, digestEditions: [SUMMARY] });
  assert.equal(status, 200);
  assert.equal((body.match(/<h1[\s>]/g) || []).length, 1);
  assert.match(body, new RegExp(`<link rel="canonical" href="${SITE.origin}/digest/2026-W50">`));
  for (const tag of ['hreflang="en"', 'hreflang="de"', 'hreflang="x-default"']) assert.ok(body.includes(tag), tag);
  assert.match(body, /data-figure="scored">5</);
  assert.match(body, /data-figure="median">50</);
  assert.match(body, /data-figure="blocked">1</);
  assert.match(body, /data-figure="entered">1</);
  assert.match(body, /data-figure="left">1</);
  assert.match(body, /data-figure="weakest">News</);
  // a.com 45 -> 50 and c.com 66 -> 70 went up; b.com 44 -> 40 went down.
  assert.ok(body.includes("https://aiindex.codered-engine.workers.dev/s/a.com"));
  assert.ok(body.includes(">45<"));
  assert.ok(body.includes(">50<"));
  assert.ok(body.includes(">+5<"));
  assert.ok(body.includes(">-4<"));
  // The comparison is named, so a reader can check it.
  assert.ok(body.includes("edition 2026-W49"));
  assert.ok(body.includes("Codered Data API"));
  assert.ok(body.includes("$19 a month"));
  assert.ok(body.includes("https://aiindex.codered-engine.workers.dev/method"));
  // The page is server-rendered: only the JSON-LD block is a script.
  assert.ok(!/<script(?![^>]*application\/ld\+json)/.test(body));
  assert.equal((body.match(/<time datetime="2026-12-11T21:17:08.111Z">/g) || []).length >= 1, true);
});

test("the German edition is written, carries hreflang both ways and its own canonical", () => {
  const { status, body } = call("/de/digest/2026-W50", { digestEdition: EDITION, digestEditions: [SUMMARY] });
  assert.equal(status, 200);
  assert.match(body, /<html lang="de">/);
  assert.match(body, new RegExp(`<link rel="canonical" href="${SITE.origin}/de/digest/2026-W50">`));
  assert.ok(body.includes(`hreflang="en" href="${SITE.origin}/digest/2026-W50"`));
  assert.ok(body.includes(`hreflang="de" href="${SITE.origin}/de/digest/2026-W50"`));
  assert.ok(body.includes("Wochenrückblick"));
  assert.ok(body.includes("19 US-Dollar pro Monat"));
  assert.match(body, /data-figure="scored">5</);
});

test("the archive lists every edition, newest first", () => {
  const older = editionSummary(
    buildEdition(PAYLOAD, { week: "2026-W49", builtAt: "2026-12-04T22:00:00.000Z", reference: { kind: "none" } }),
  );
  const en = call("/digest", { digestEditions: [older, SUMMARY] });
  assert.equal(en.status, 200);
  const order = [...en.body.matchAll(/href="\/digest\/2026-W(\d\d)"/g)].map((match) => match[1]);
  assert.deepEqual(order.slice(0, 2), ["50", "49"]);
  assert.ok(en.body.includes(`href="/digest/2026-W50"`));
  assert.ok(en.body.includes(`href="/digest/rss.xml"`));

  const de = call("/de/digest", { digestEditions: [older, SUMMARY] });
  assert.equal(de.status, 200);
  assert.match(de.body, /<html lang="de">/);
  assert.ok(de.body.includes(`href="/de/digest/2026-W50"`));
});

test("the digest feed is valid XML with one item per edition", () => {
  const { status, body } = call("/digest/rss.xml", { digestEditions: [SUMMARY] });
  assert.equal(status, 200);
  assert.match(body, /^<\?xml version="1.0" encoding="UTF-8"\?>/);
  assert.match(body, /<rss version="2.0"/);
  const wellFormed = isWellFormedXml(body);
  assert.equal(wellFormed.ok, true, wellFormed.reason);
  assert.equal((body.match(/<item>/g) || []).length, 1);
  assert.ok(body.includes(`<link>${SITE.origin}/digest/2026-W50</link>`));
  assert.match(body, /<pubDate>[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT<\/pubDate>/);
});

test("the ISO week maths is right across a year boundary", () => {
  assert.equal(weekIdOf("2027-01-01T00:00:00Z"), "2026-W53");
  assert.equal(weekIdOf("2026-12-31T00:00:00Z"), "2026-W53");
  assert.equal(weekIdOf("2026-12-11T00:00:00Z"), "2026-W50");
  assert.equal(weekIdOf("2025-12-29T00:00:00Z"), "2026-W01");
  assert.equal(weekIdOf("2026-12-28T00:00:00Z"), "2026-W53");
  assert.deepEqual(isoWeekOf("2027-01-01T00:00:00Z"), { year: 2026, week: 53 });
  assert.equal(weekStart(2026, 53).toISOString().slice(0, 10), "2026-12-28");
  assert.deepEqual(weekRange(2026, 53), { start: "2026-12-28", end: "2027-01-03" });
  assert.deepEqual(weekRange(2026, 1), { start: "2025-12-29", end: "2026-01-04" });
  assert.equal(parseWeekId("2026-W50").id, "2026-W50");
  assert.equal(parseWeekId("2026-w50").id, "2026-W50");
  assert.equal(parseWeekId("2026-W54"), null);
  assert.equal(parseWeekId("2026-W00"), null);
  assert.equal(parseWeekId("2026"), null);
  assert.equal(weekFromPath("/digest/2026-w53"), "2026-W53");
  assert.equal(weekFromPath("/de/digest/2026-w01"), "2026-W01");
  assert.equal(weekFromPath("/digest/rss.xml"), null);
});

test("an unbuilt week answers 404 with a link to the archive", () => {
  const { status, body } = call("/digest/1999-W01");
  assert.equal(status, 404);
  assert.match(body, /<meta name="robots" content="noindex">/);
  assert.ok(body.includes(`href="/digest"`));
  assert.ok(body.includes("1999-W01"));

  const de = call("/de/digest/1999-W01");
  assert.equal(de.status, 404);
  assert.ok(de.body.includes(`href="/de/digest"`));
});

test("the build call is the only writer, it needs the token and it is idempotent", async () => {
  const kv = fakeKv();
  const env = { ADMIN_TOKEN: "test-token", AFFILIATE_KV: kv };
  const deps = { fetchIndex: async () => PAYLOAD };
  const build = (headers = {}, method = "POST", query = "") =>
    handleDigestBuild(
      new Request(`https://blog.codered-engine.workers.dev/admin/digest/build${query}`, { method, headers }),
      env,
      deps,
    );

  assert.equal((await build({}, "GET")).status, 405);
  assert.equal((await build({})).status, 401);
  assert.equal((await build({ "x-admin-token": "wrong" })).status, 401);
  assert.equal((await handleDigestBuild(
    new Request("https://blog.codered-engine.workers.dev/admin/digest/build", { method: "POST", headers: { "x-admin-token": "x" } }),
    { AFFILIATE_KV: kv },
    deps,
  )).status, 500);

  const first = await build({ "x-admin-token": "test-token" }, "POST", "?week=2026-W50");
  const firstBody = await first.json();
  assert.equal(first.status, 200);
  assert.equal(firstBody.action, "created");
  assert.equal(firstBody.keys_written, 2);
  assert.equal(firstBody.week, "2026-W50");
  assert.equal(firstBody.counts.scored, 5);
  assert.equal(kv.store.size, 2);

  const second = await build({ "x-admin-token": "test-token" }, "POST", "?week=2026-W50");
  const secondBody = await second.json();
  assert.equal(secondBody.skipped, true);
  assert.equal(secondBody.keys_written, 0);
  assert.equal(kv.store.size, 2);

  const forced = await build({ "x-admin-token": "test-token" }, "POST", "?week=2026-W50&force=1");
  const forcedBody = await forced.json();
  assert.equal(forcedBody.action, "refreshed");
  assert.equal(forcedBody.keys_written, 2);

  assert.equal((await build({ "x-admin-token": "test-token" }, "POST", "?week=2026-W54")).status, 400);

  // The stored edition is what a page view then renders.
  const context = await loadDigestContext(env, "/digest/2026-W50");
  assert.equal(context.edition.week, "2026-W50");
  const rendered = call("/digest/2026-W50", { digestEdition: context.edition, digestEditions: context.editions });
  assert.equal(rendered.status, 200);
  assert.match(rendered.body, /data-figure="scored">5</);
});

test("refreshing the same week keeps the comparison it was built with", async () => {
  const kv = fakeKv();
  const env = { ADMIN_TOKEN: "test-token", AFFILIATE_KV: kv };
  const seeded = buildEdition(PAYLOAD, { week: "2026-W50", builtAt: "2026-12-11T22:00:00.000Z", reference: REFERENCE });
  await kv.put("digest:edition:2026-W50", JSON.stringify(seeded));
  await kv.put("digest:editions", JSON.stringify([editionSummary(seeded)]));

  const response = await handleDigestBuild(
    new Request("https://blog.codered-engine.workers.dev/admin/digest/build?week=2026-W50&force=1", {
      method: "POST",
      headers: { "x-admin-token": "test-token" },
    }),
    env,
    { fetchIndex: async () => PAYLOAD },
  );
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.reference.kind, "edition");
  const stored = JSON.parse(kv.store.get("digest:edition:2026-W50"));
  assert.equal(stored.reference.kind, "edition");
  assert.equal(stored.movement.up, 2);
  assert.equal(stored.movement.down, 2);
  assert.equal(stored.movers.up[0].domain, "a.com");
});

test("a page view reads KV and never writes it", async () => {
  const env = {
    AFFILIATE_KV: {
      async get() {
        return null;
      },
      async put() {
        throw new Error("a page view must not write");
      },
    },
  };
  const response = await worker.fetch(new Request(`${SITE.origin}/digest`, { method: "GET" }), env, {});
  assert.equal(response.status, 200);
  const edition = await worker.fetch(new Request(`${SITE.origin}/digest/2026-W50`, { method: "GET" }), env, {});
  assert.equal(edition.status, 200);
});

test("the first edition is baked from the live API and is in the sitemap and llms.txt", async () => {
  const context = await loadDigestContext({}, "/digest");
  assert.ok(context.editions.length >= 1, "no edition in src/digest.generated.js");
  const newest = context.editions[0];
  assert.match(newest.week, /^\d{4}-W\d{2}$/);
  assert.ok(Number.isInteger(newest.scored) && newest.scored > 0);
  assert.ok(newest.median !== null);
  assert.ok(newest.built_at.startsWith("20"));

  const sitemap = call("/sitemap.xml").body;
  assert.ok(sitemap.includes(`<loc>${SITE.origin}/digest</loc>`));
  assert.ok(sitemap.includes(`<loc>${SITE.origin}/de/digest</loc>`));
  assert.ok(sitemap.includes(`<loc>${SITE.origin}/digest/${newest.week}</loc>`));
  assert.ok(sitemap.includes(`<loc>${SITE.origin}/de/digest/${newest.week}</loc>`));

  const llms = call("/llms.txt").body;
  assert.ok(llms.includes(`${SITE.origin}/digest`));
  assert.ok(llms.includes(`${SITE.origin}/digest/${newest.week}`));
  assert.ok(llms.includes(`${SITE.origin}/digest/rss.xml`));

  // Every sitemap URL on this Worker still resolves, including the digest
  // ones. The four paid-audit lines point at audit-api and are asserted in
  // test/site.test.mjs, which does not resolve them against this Worker.
  for (const loc of [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((match) => match[1])
    .filter((loc) => loc.startsWith(SITE.origin))) {
    assert.equal(call(new URL(loc).pathname).status, 200, loc);
  }
});
