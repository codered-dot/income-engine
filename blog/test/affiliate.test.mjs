import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { resolve } from "../src/pages.js";
import { ARTICLES, SITE, articlePath } from "../src/catalog.js";
import { DISCLOSURE, PARTNERS, PLACEMENTS } from "../src/affiliate.js";
import { affiliateTarget } from "../src/affiliate.js";
import { flushClicks, record, resetClicks, settle, clickKey } from "../src/clicks.js";

function fakeKV() {
  const store = new Map();
  return {
    store,
    async get(key) {
      return store.get(key) ?? null;
    },
    async put(key, value) {
      store.set(key, value);
    },
  };
}

async function hop(path, headers = {}) {
  return worker.fetch(new Request(`${SITE.origin}${path}`, { headers }), {}, undefined);
}

const PAGE_PATHS = [
  "/",
  "/de/",
  "/topics/",
  "/de/topics/",
  "/products/",
  ...ARTICLES.map((article) => articlePath(article)),
  ...[...new Set(ARTICLES.map((article) => article.topic))].flatMap((topic) => {
    const paths = [`/topic/${topic}/`];
    if (ARTICLES.some((article) => article.topic === topic && article.lang === "de")) paths.push(`/de/topic/${topic}/`);
    return paths;
  }),
];

test("every placement names a known partner and an existing article", () => {
  for (const placement of PLACEMENTS) {
    assert.ok(PARTNERS[placement.partner], placement.partner);
    assert.ok(
      ARTICLES.some((article) => article.lang === placement.lang && article.slug === placement.slug),
      `${placement.lang}/${placement.slug}`,
    );
    for (const field of ["heading", "body", "cta"]) assert.ok(placement[field], `${placement.slug}.${field}`);
  }
  assert.ok(PLACEMENTS.length >= 10);
});

test("every placed page shows the link, the sponsored tag and the disclosure", () => {
  for (const placement of PLACEMENTS) {
    const article = ARTICLES.find((item) => item.lang === placement.lang && item.slug === placement.slug);
    const page = resolve(articlePath(article));
    assert.equal(page.status, 200, placement.slug);
    assert.match(page.body, new RegExp(`href="/go/${placement.partner}" rel="sponsored nofollow noopener"`));
    assert.ok(page.body.includes(DISCLOSURE[placement.lang]), `${placement.slug}: no disclosure`);
    assert.equal((page.body.match(/href="\/go\//g) || []).length, 1, placement.slug);
    // The free advice and our own product box come before the partner block.
    assert.ok(page.body.indexOf('class="notice"') < page.body.indexOf('class="affiliate"'), placement.slug);
  }
});

test("no page carries an affiliate link without a disclosure", () => {
  for (const path of PAGE_PATHS) {
    const html = resolve(path).body;
    if (!html.includes('href="/go/')) continue;
    const line = path.startsWith("/de") ? DISCLOSURE.de : DISCLOSURE.en;
    assert.ok(html.includes(line), `${path}: affiliate link without disclosure`);
    for (const match of html.matchAll(/<a[^>]+href="\/go\/[^>]*>/g)) {
      assert.match(match[0], /rel="sponsored nofollow/, path);
    }
  }
});

test("/go/<partner> answers 302 with the tagged partner URL and counts the click", async () => {
  resetClicks();
  const env = { AFFILIATE_KV: fakeKV() };
  const response = await worker.fetch(new Request(`${SITE.origin}/go/seranking`, { headers: { "user-agent": "Mozilla/5.0" } }), env);
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-robots-tag"), "noindex");
  assert.equal(response.headers.get("x-affiliate"), "counted");
  assert.equal(response.headers.get("location"), affiliateTarget(PARTNERS.seranking, { tag: true }));
  assert.match(response.headers.get("location"), /ref=codered/);
  await settle();
  const day = new Date().toISOString().slice(0, 10);
  assert.equal(env.AFFILIATE_KV.store.get(clickKey("seranking", day)), "1");
});

test("Do Not Track gets the plain URL, no tag and no count", async () => {
  resetClicks();
  const env = { AFFILIATE_KV: fakeKV() };
  const response = await worker.fetch(new Request(`${SITE.origin}/go/scrapingbee`, { headers: { dnt: "1" } }), env);
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), PARTNERS.scrapingbee.target);
  assert.equal(response.headers.get("location").includes("ref=codered"), false);
  assert.equal(response.headers.get("x-affiliate"), "dnt");
  await settle();
  assert.equal(env.AFFILIATE_KV.store.size, 0);
});

test("a live partner link is used exactly as issued and still counts", async () => {
  resetClicks();
  const env = { AFFILIATE_KV: fakeKV() };
  const response = await worker.fetch(
    new Request(`${SITE.origin}/go/uptimerobot`, { headers: { "user-agent": "Mozilla/5.0" } }),
    env,
  );
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), "https://uptimerobot.com/?red=codere");
  assert.equal(new URL(response.headers.get("location")).searchParams.has("ref"), false);
  assert.equal(response.headers.get("x-affiliate"), "counted");
  await settle();
  const day = new Date().toISOString().slice(0, 10);
  assert.equal(env.AFFILIATE_KV.store.get(clickKey("uptimerobot", day)), "1");
});

test("a bot gets the tagged URL but no count", async () => {
  resetClicks();
  const env = { AFFILIATE_KV: fakeKV() };
  const response = await worker.fetch(
    new Request(`${SITE.origin}/go/apify`, { headers: { "user-agent": "curl/8.5.0" } }),
    env,
  );
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("x-affiliate"), "bot");
  assert.match(response.headers.get("location"), /fpr=codered/);
  await settle();
  assert.equal(env.AFFILIATE_KV.store.size, 0);
});

test("an unknown partner is 404 and another method is 405", async () => {
  assert.equal((await hop("/go/not-a-partner")).status, 404);
  const post = await worker.fetch(new Request(`${SITE.origin}/go/seranking`, { method: "POST" }), {});
  assert.equal(post.status, 405);
  assert.equal(post.headers.get("allow"), "GET, HEAD");
});

test("the counter aggregates per partner per day", async () => {
  resetClicks();
  const env = { AFFILIATE_KV: fakeKV() };
  const now = Date.UTC(2026, 11, 10, 10, 0, 0);
  await record(env, "seranking", now);
  await record(env, "seranking", now + 1000);
  await record(env, "seranking", now + 2000);
  await flushClicks(env, now + 3000);
  assert.equal(await env.AFFILIATE_KV.get(clickKey("seranking", "2026-12-10")), "3");

  await record(env, "uptimerobot", now);
  await record(env, "seranking", now + 86400000);
  await flushClicks(env, now + 86400000);
  assert.equal(await env.AFFILIATE_KV.get(clickKey("uptimerobot", "2026-12-10")), "1");
  assert.equal(await env.AFFILIATE_KV.get(clickKey("seranking", "2026-12-11")), "1");
  assert.equal(await env.AFFILIATE_KV.get(clickKey("seranking", "2026-12-10")), "3");
});

test("a click without the KV binding does not break the redirect", async () => {
  resetClicks();
  const response = await worker.fetch(new Request(`${SITE.origin}/go/scrapingbee`), {});
  assert.equal(response.status, 302);
  assert.match(response.headers.get("location"), /^https:\/\/www\.scrapingbee\.com\//);
});
