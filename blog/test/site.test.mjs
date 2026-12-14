import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { resolve } from "../src/pages.js";
import { ARTICLES, PRODUCTS, SITE, articlePath, articleUrl, articlesByLang } from "../src/catalog.js";
import { REPORT_SNAPSHOT } from "../src/report.generated.js";
import { STATE_REPORT } from "../src/state-report.generated.js";
import {
  STATE_REPORT_API,
  STATE_REPORT_DATASET,
  STATE_REPORT_PATH_DE,
  STATE_REPORT_PATH_EN,
  STATE_REPORT_PATHS,
  stateFigures,
} from "../src/state-report.js";
import { FILES, INDEXNOW_KEY } from "../src/ownership.js";
import { AUDIT_STRIPE_URL, sanitizeSite } from "../src/audit.js";
import { SAMPLE_PATH, SAMPLE_PDF_BYTES, SAMPLE_PDF_PAGES, SAMPLE_PDF_PATH, SAMPLE_PDF_SHA256 } from "../src/sample-audit.js";
import {
  CASE_INDEX_PATH,
  CASE_INDEX_PATH_DE,
  CASE_KEYS,
  caseCheckerPath,
  casePath,
  caseReportPath,
} from "../src/case-studies.js";
import { CASE_STUDIES } from "../src/case-studies.generated.js";
import { createHash } from "node:crypto";

async function call(path, method = "GET") {
  const response = await worker.fetch(new Request(`${SITE.origin}${path}`, { method }));
  return { response, body: await response.text() };
}

function jsonLd(html) {
  const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  return match ? JSON.parse(match[1]) : null;
}

test("home page renders one H1 and the article index", async () => {
  const { response, body } = await call("/");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/html/);
  assert.equal((body.match(/<h1[\s>]/g) || []).length, 1);
  assert.equal((body.match(/href="\/what-is-agent-readiness\/"/g) || []).length, 1);
  assert.equal(jsonLd(body)["@type"], undefined);
  assert.ok(jsonLd(body)["@graph"].some((node) => node["@type"] === "Blog"));
});

test("an English article has a canonical URL, Article, FAQPage and BreadcrumbList", async () => {
  const article = ARTICLES.find((item) => item.slug === "llms-txt-guide");
  const { response, body } = await call(articlePath(article));
  assert.equal(response.status, 200);
  assert.match(body, new RegExp(`<link rel="canonical" href="${articleUrl(article)}">`));
  assert.equal((body.match(/<h1[\s>]/g) || []).length, 1);
  const graph = jsonLd(body)["@graph"];
  const types = graph.map((node) => node["@type"]);
  assert.ok(types.includes("Article"));
  assert.ok(types.includes("FAQPage"));
  assert.ok(types.includes("BreadcrumbList"));
  assert.equal(graph.find((node) => node["@type"] === "FAQPage").mainEntity.length, 3);
  assert.match(body, /class="toc"/);
});

test("a German article is served under /de/ with lang=de", async () => {
  const article = ARTICLES.find((item) => item.lang === "de");
  const { response, body } = await call(articlePath(article));
  assert.equal(response.status, 200);
  assert.match(body, /<html lang="de">/);
  assert.match(body, new RegExp(`<link rel="canonical" href="${articleUrl(article)}">`));
  assert.equal((body.match(/<h1[\s>]/g) || []).length, 1);
});

test("an unknown page returns 404 with a helpful page", async () => {
  const { response, body } = await call("/not-a-real-page");
  assert.equal(response.status, 404);
  assert.match(body, /Page not found/);
  assert.match(body, /noindex/);
});

test("every article resolves and keeps one H1", () => {
  for (const article of ARTICLES) {
    const page = resolve(articlePath(article));
    assert.equal(page.status, 200, article.slug);
    assert.equal((page.body.match(/<h1[\s>]/g) || []).length, 1, article.slug);
  }
});

test("sitemap lists every article and every URL resolves", () => {
  const { body } = resolve("/sitemap.xml");
  assert.match(body, /<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/);
  const locs = [...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  assert.ok(locs.length >= ARTICLES.length + 3);
  for (const article of ARTICLES) assert.ok(locs.includes(articleUrl(article)), article.slug);
  // The four paid-audit lines point at another Worker; this site's paths must
  // resolve, and the external lines are asserted in their own test.
  for (const loc of locs.filter((loc) => loc.startsWith(SITE.origin))) {
    const path = new URL(loc).pathname;
    assert.equal(resolve(path).status, 200, loc);
  }
});

test("RSS feeds are well-formed and complete", () => {
  const en = resolve("/rss.xml").body;
  const de = resolve("/de/rss.xml").body;
  assert.match(en, /<rss version="2.0"/);
  // Two report items, then the buyer hubs: four in English, two in German.
  assert.equal((en.match(/<item>/g) || []).length, articlesByLang("en").length + 2 + 4);
  assert.equal((de.match(/<item>/g) || []).length, articlesByLang("de").length + 2 + 2);
  assert.ok(en.includes(`<link>${SITE.origin}/ai-readiness-report</link>`));
  assert.ok(de.includes(`<link>${SITE.origin}/de/ai-readiness-report</link>`));
  assert.ok(en.includes(`<link>${SITE.origin}${STATE_REPORT_PATH_EN}</link>`));
  assert.ok(de.includes(`<link>${SITE.origin}${STATE_REPORT_PATH_DE}</link>`));
  assert.match(en, /<language>en<\/language>/);
  assert.match(de, /<language>de-de<\/language>/);
});

test("llms.txt lists all 40 articles and all product pages", () => {
  const { body } = resolve("/llms.txt");
  for (const article of ARTICLES) assert.ok(body.includes(articleUrl(article)), article.slug);
  for (const product of PRODUCTS) assert.ok(body.includes(product.url), product.key);
});

test("robots.txt allows AI crawlers and names the sitemap", () => {
  const { body } = resolve("/robots.txt");
  for (const agent of ["*", "GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended", "CCBot"]) {
    assert.match(body, new RegExp(`^User-agent: ${agent.replace("*", "\\*")}$`, "m"));
  }
  assert.match(body, new RegExp(`^Sitemap: ${SITE.origin}/sitemap.xml$`, "m"));
});

test("HEAD returns headers without a body, and other methods get 405", async () => {
  const head = await worker.fetch(new Request(`${SITE.origin}/llms.txt`, { method: "HEAD" }));
  assert.equal(head.status, 200);
  assert.ok(Number(head.headers.get("content-length")) > 0);
  assert.equal(await head.text(), "");
  assert.equal(head.headers.get("x-content-type-options"), "nosniff");

  const post = await worker.fetch(new Request(`${SITE.origin}/`, { method: "POST" }));
  assert.equal(post.status, 405);
  assert.equal(post.headers.get("allow"), "GET, HEAD");
});

test("the AI readiness hub lists every cluster article, the tools and the index", async () => {
  const { response, body } = await call("/ai-readiness");
  assert.equal(response.status, 200);
  assert.match(body, /<link rel="canonical" href="https:\/\/blog.codered-engine.workers.dev\/ai-readiness">/);
  const cluster = ARTICLES.filter((article) => article.cluster);
  assert.ok(cluster.length >= 15);
  for (const article of cluster) assert.ok(body.includes(`href="${articlePath(article)}"`), article.slug);
  for (const article of ARTICLES.filter((item) => item.hubApi)) {
    assert.ok(body.includes(`href="${articlePath(article)}"`), article.slug);
  }
  assert.ok(body.includes('href="https://tools.codered-engine.workers.dev/agent-readiness"'));
  assert.ok(
    body.includes(
      '<p>We also score public sites for how well AI agents can read them: <a href="https://aiindex.codered-engine.workers.dev/">the AI Readiness Index</a> shows the daily ranking and the evidence behind each score.</p>',
    ),
  );
  assert.match(resolve("/sitemap.xml").body, /<loc>https:\/\/blog.codered-engine.workers.dev\/ai-readiness<\/loc>/);
});

test("a cluster article renders its table, the hub link and the index sentence", () => {
  const article = ARTICLES.find((item) => item.slug === "chatgpt-not-see-site");
  const body = resolve(articlePath(article)).body;
  assert.match(body, /<table[\s>]/);
  assert.match(body, /<th>/);
  assert.ok(body.includes('href="/ai-readiness/"'));
  assert.ok(
    body.includes(
      '<p>We also score public sites for how well AI agents can read them: <a href="https://aiindex.codered-engine.workers.dev/">the AI Readiness Index</a> shows the daily ranking and the evidence behind each score.</p>',
    ),
  );
});

test("translated pages carry hreflang in both directions", () => {
  const en = ARTICLES.find((item) => item.slug === "chatgpt-not-see-site");
  const de = ARTICLES.find((item) => item.slug === "chatgpt-sieht-website-nicht");
  const enBody = resolve(articlePath(en)).body;
  const deBody = resolve(articlePath(de)).body;
  for (const [body, own, other, otherUrl] of [
    [enBody, "en", "de", articleUrl(de)],
    [deBody, "de", "en", articleUrl(en)],
  ]) {
    assert.ok(body.includes(`hreflang="${own}"`));
    assert.ok(body.includes(`hreflang="${other}" href="${otherUrl}"`));
    assert.ok(body.includes('hreflang="x-default"'));
  }
});

test("the Google verification file answers with its exact bytes", async () => {
  const name = "google64b3e330427bb8db.html";
  const expected = `google-site-verification: ${name}`;
  const { response, body } = await call(`/${name}`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "text/plain; charset=utf-8");
  assert.equal(response.headers.get("content-length"), String(expected.length));
  assert.equal(body, expected, "the whole body is the sentence, with no newline");
  assert.equal(Buffer.byteLength(body), expected.length, "the bytes are the text, not a page");
  assert.equal(FILES[name], expected, "the map holds the same sentence");
});

test("an unknown google verification file answers 404", async () => {
  const { response, body } = await call("/google0000.html");
  assert.equal(response.status, 404);
  assert.match(response.headers.get("content-type"), /^text\/html/);
  assert.ok(!body.includes("google-site-verification"), "a made-up name never looks verified");
});

test("the IndexNow key file is still served, byte for byte", async () => {
  const { response, body } = await call(`/${INDEXNOW_KEY}.txt`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "text/plain; charset=utf-8");
  assert.equal(response.headers.get("content-length"), String(INDEXNOW_KEY.length));
  assert.equal(body, INDEXNOW_KEY, "the whole body is the key, with no newline");
});

test("the IndexNow key file answers with the key as plain text", async () => {
  const key = "b0f3a1c9d4e27658a1c3f5d709be2468";
  const { response, body } = await call(`/${key}.txt`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /^text\/plain/);
  assert.match(response.headers.get("cache-control"), /max-age=\d+/);
  assert.equal(body.trim(), key);
  assert.equal(resolve("/b0f3a1c9d4e27658a1c3f5d709be2468").status, 404);
});

test("/ai.txt states the crawler rules, the machine files and the credit line", async () => {
  const { response, body } = await call("/ai.txt");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /^text\/plain/);
  assert.match(body, /^User-agent: \*$/m);
  assert.match(body, /^Allow: \/$/m);
  assert.match(body, /^Disallow: \/go\/$/m);
  for (const file of ["llms.txt", "sitemap.xml", "robots.txt", "ai.txt"]) {
    assert.ok(body.includes(`${SITE.origin}/${file}`), file);
  }
  assert.ok(body.includes(`"CodeRed Engineering, ${SITE.origin}"`));
  assert.ok(body.includes(SITE.email));
});

test("every page footer links ai.txt, llms.txt and sitemap.xml", () => {
  for (const path of ["/", "/de/", "/chatgpt-not-see-site/", "/ai-readiness"]) {
    const body = resolve(path).body;
    const footer = body.slice(body.lastIndexOf("<footer"));
    assert.ok(footer.includes('href="/ai.txt"'), path);
    assert.ok(footer.includes('href="/llms.txt"'), path);
    assert.ok(footer.includes('href="/sitemap.xml"'), path);
  }
});

const LINKS = ["/ai.txt", "/llms.txt", "/sitemap.xml"];

test("the hub lists ai.txt, llms.txt and sitemap.xml", () => {
  const body = resolve("/ai-readiness").body;
  for (const link of LINKS) assert.ok(body.includes(`href="${link}"`), link);
});

test("the living report prints the API numbers in both languages", () => {
  const s = REPORT_SNAPSHOT;
  for (const [path, lang] of [["/ai-readiness-report", "en"], ["/de/ai-readiness-report", "de"]]) {
    const response = resolve(path);
    assert.equal(response.status, 200, path);
    assert.match(response.body, new RegExp(`<html lang="${lang}">`));
    assert.equal((response.body.match(/<h1[\s>]/g) || []).length, 1, path);
    assert.ok(response.body.includes(`<link rel="canonical" href="${SITE.origin}${path}">`), path);
    assert.equal(response.headers["x-report-asof"], s.asOf, path);

    for (const [figure, value] of [
      ["scored", s.counts.scored],
      ["blocked", s.counts.blocked],
      ["unreachable", s.counts.unreachable],
      ["median", s.median],
      ...s.bands.map((band) => [`band-${band.key}`, band.count]),
    ]) {
      assert.ok(response.body.includes(`data-figure="${figure}">${value}<`), `${path}: ${figure}`);
    }
    assert.equal(s.bands.reduce((sum, band) => sum + band.count, 0), s.counts.scored, `${path}: bands must add up`);

    // The chart is static SVG: a bar for each band and no script.
    assert.equal((response.body.match(/<svg[\s>]/g) || []).length, 1, path);
    assert.match(response.body, /<svg[^>]*role="img"/);
    assert.equal((response.body.match(/<rect /g) || []).length, s.bands.length, path);
    assert.ok(!/<script(?![^>]*application\/ld\+json)/.test(response.body), `${path}: needs JavaScript`);

    for (const site of [...s.best, ...s.worst]) assert.ok(response.body.includes(`>${site.domain}<`), `${path}: ${site.domain}`);
    assert.ok(response.body.includes("CC BY 4.0"), path);
    assert.match(response.body, /AI Readiness Index, aiindex\.codered-engine\.workers\.dev, checked [A-Z][a-z]+ \d{1,2}, \d{4}/);
    assert.ok(response.body.includes('href="https://tools.codered-engine.workers.dev/scan"'), path);
    assert.ok(response.body.includes('href="https://aiindex.codered-engine.workers.dev/"'), path);
    assert.ok(response.body.includes('href="/ai-readiness"'), path);

    const graph = jsonLd(response.body)["@graph"];
    const report = graph.find((node) => node["@type"] === "Article");
    assert.ok(report, path);
    assert.equal(report.license, "https://creativecommons.org/licenses/by/4.0/", path);
    assert.equal(report.isBasedOn.url, "https://aiindex.codered-engine.workers.dev/", path);
  }
});

test("the report pages are a hreflang pair and list two articles", () => {
  const en = resolve("/ai-readiness-report").body;
  const de = resolve("/de/ai-readiness-report").body;
  for (const [body, own, otherLang, otherPath] of [
    [en, "en", "de", "/de/ai-readiness-report"],
    [de, "de", "en", "/ai-readiness-report"],
  ]) {
    assert.ok(body.includes(`hreflang="${own}"`));
    assert.ok(body.includes(`hreflang="${otherLang}" href="${SITE.origin}${otherPath}"`));
    assert.ok(body.includes('hreflang="x-default"'));
  }
  for (const [body, paths] of [
    [en, ["/make-site-readable-by-ai-agents/", "/how-to-check-ai-crawler-access/"]],
    [de, ["/de/website-fuer-ki-agenten/", "/de/chatgpt-sieht-website-nicht/"]] ,
  ]) {
    for (const path of paths) assert.ok(body.includes(`href="${path}"`), path);
  }
});

test("the report is in the sitemap and on the hub", () => {
  const sitemap = resolve("/sitemap.xml").body;
  assert.ok(sitemap.includes(`<loc>${SITE.origin}/ai-readiness-report</loc>`));
  assert.ok(sitemap.includes(`<loc>${SITE.origin}/de/ai-readiness-report</loc>`));
  const hub = resolve("/ai-readiness").body;
  assert.ok(hub.includes('href="/ai-readiness-report"'));
  assert.ok(hub.includes('href="/de/ai-readiness-report"'));
});

test("the worker prefers live index data and falls back to the snapshot", async () => {
  const original = globalThis.fetch;
  const asOf = "2031-01-02T03:04:05.000Z";
  const payload = {
    generated_at: asOf,
    engine: "test-engine",
    method_version: 1,
    scores: [
      {
        domain: "example.com",
        name: "Example",
        status: "scored",
        score: 60,
        grade: "C",
        url: "https://example.com/",
        checks: { "llms-txt": { score: 0, max: 10, status: "fail" } },
      },
      { domain: "blocked.test", name: "Blocked", status: "blocked", score: null, reason: { code: "robots-blocked" } },
    ],
  };
  try {
    // A bad answer must not reach the page: the snapshot stays.
    globalThis.fetch = async () => ({ ok: false, status: 500, json: async () => ({}) });
    const failed = await call("/ai-readiness-report");
    assert.equal(failed.response.status, 200);
    assert.equal(failed.response.headers.get("x-report-asof"), REPORT_SNAPSHOT.asOf);

    globalThis.fetch = async () => ({ ok: true, json: async () => payload });
    const served = await call("/ai-readiness-report");
    assert.equal(served.response.headers.get("x-report-asof"), asOf);
    assert.match(served.body, /data-figure="scored">1</);
    assert.match(served.body, /data-figure="blocked">1</);
    assert.match(served.body, /data-figure="median">60</);
  } finally {
    globalThis.fetch = original;
  }
});

test("the German hub lists every German article, the scan and the report", () => {
  const response = resolve("/de/ki-sichtbarkeit");
  assert.equal(response.status, 200);
  assert.match(response.body, /<html lang="de">/);
  assert.ok(response.body.includes(`<link rel="canonical" href="${SITE.origin}/de/ki-sichtbarkeit">`));
  for (const article of articlesByLang("de")) {
    assert.ok(response.body.includes(`href="${articlePath(article)}"`), article.slug);
    assert.ok(resolve(articlePath(article)).body.includes('href="/de/ki-sichtbarkeit/"'), article.slug);
  }
  assert.ok(response.body.includes("https://tools.codered-engine.workers.dev/de/scan"));
  assert.ok(response.body.includes('href="/de/ai-readiness-report/"'));
});

test("the new German articles keep hreflang in both directions", () => {
  for (const slug of ["faq-schema-beispiel", "article-schema-beispiel", "json-ld-fehler", "dmarc-eintrag-pruefen", "agb-aenderungen-ueberwachen", "seo-regression-erkennen", "ki-readiness-index-api", "ist-ihre-website-ki-lesbar", "barrierefreiheit-ueberwachen"]) {
    const de = ARTICLES.find((item) => item.lang === "de" && item.slug === slug);
    const en = ARTICLES.find((item) => item.lang === "en" && item.slug === de.pair);
    for (const [article, otherLang, other] of [
      [de, "en", en],
      [en, "de", de],
    ]) {
      const body = resolve(articlePath(article)).body;
      assert.ok(body.includes(`hreflang="${otherLang}" href="${articleUrl(other)}"`), `${article.lang}/${article.slug}`);
      assert.ok(body.includes('hreflang="x-default"'), `${article.lang}/${article.slug}`);
    }
  }
});

test("every internal link in the built site resolves", () => {
  const sitemap = resolve("/sitemap.xml").body;
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((match) => match[1])
    .filter((loc) => loc.startsWith(SITE.origin));
  const seen = new Set();
  for (const loc of locs) {
    const path = new URL(loc).pathname;
    const html = resolve(path).body;
    for (const match of html.matchAll(/href="(\/[^"#?]*)"/g)) {
      const href = match[1];
      // Affiliate redirects are checked by test/affiliate.test.mjs.
      if (href.startsWith("/go/")) continue;
      const key = `${path} -> ${href}`;
      if (seen.has(key)) continue;
      seen.add(key);
      assert.equal(resolve(href).status, 200, `${path} links ${href}`);
    }
  }
  assert.ok(seen.size > 100, `checked only ${seen.size} internal links`);
});

test("the six start-here pages are in the sitemap, both feeds and llms.txt", () => {
  const sitemap = resolve("/sitemap.xml").body;
  const feedEn = resolve("/rss.xml").body;
  const feedDe = resolve("/de/rss.xml").body;
  const llms = resolve("/llms.txt").body;
  const pages = ARTICLES.filter((article) => article.hubLive);
  assert.equal(pages.length, 6);
  for (const article of pages) {
    const path = articlePath(article);
    assert.equal(resolve(path).status, 200, article.slug);
    assert.ok(sitemap.includes(`<loc>${articleUrl(article)}</loc>`), article.slug);
    assert.ok((article.lang === "de" ? feedDe : feedEn).includes(`<link>${articleUrl(article)}</link>`), article.slug);
    assert.ok(llms.includes(articleUrl(article)), article.slug);
    assert.ok(resolve("/ai-readiness").body.includes(`href="${path}"`), article.slug);
  }
  assert.ok(resolve("/products/").body.includes("https://codered-watch.codered-engine.workers.dev/"));
});

// A named site's score moves too. The index API is read at build time into
// REPORT_SNAPSHOT, so a page may print a score next to a named site only when
// it is the score the API returned, and a grade only when it is the grade the
// API returned. Otherwise the page must use words, not a number.
test("a named site carries no score that the index API does not return", () => {
  const sites = new Map(
    [...REPORT_SNAPSHOT.best, ...REPORT_SNAPSHOT.worst].map((site) => [site.domain, site]),
  );
  const locs = [...resolve("/sitemap.xml").body.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    (match) => new URL(match[1]).pathname,
  );
  const problems = [];
  for (const path of locs) {
    const html = resolve(path).body;
    // A JSON record: the score must be the API score of that domain, or a placeholder.
    for (const match of html.matchAll(/"domain"\s*:\s*"([^"]+)"[\s\S]{0,400}?"score"\s*:\s*(\d+)/g)) {
      const site = sites.get(match[1]);
      if (!site) problems.push(`${path}: ${match[1]} prints ${match[2]}, domain not in the API snapshot`);
      else if (Number(match[2]) !== site.score) problems.push(`${path}: ${match[1]} prints ${match[2]}, API ${site.score}`);
    }
    for (const [domain, site] of sites) {
      const escaped = domain.replace(/\./g, "\\.");
      // Prose inside one sentence: "<domain> ... score of 85" or "mit 85 Punkten".
      for (const match of html.matchAll(
        new RegExp(`${escaped}[^.<]{0,80}?(?:score of|score|Punkte|Punktzahl)\\s*:?\\s*(\\d{1,3})\\b`, "gi"),
      )) {
        if (Number(match[1]) !== site.score) problems.push(`${path}: ${domain} prints ${match[1]}, API ${site.score}`);
      }
      // A grade next to the domain must be the API grade: "grade B" or "Note B".
      for (const match of html.matchAll(new RegExp(`${escaped}[^.<]{0,80}?(?:grade|Note)\\s+([A-F][+-]?)`, "g"))) {
        if (match[1] !== site.grade) problems.push(`${path}: ${domain} prints grade ${match[1]}, API ${site.grade}`);
      }
    }
  }
  assert.deepEqual(problems, []);
});

test("topic index pages exist in both languages", () => {
  const topics = [...new Set(ARTICLES.map((article) => article.topic))];
  for (const topic of topics) {
    if (ARTICLES.some((article) => article.topic === topic && article.lang === "en")) {
      assert.equal(resolve(`/topic/${topic}/`).status, 200, topic);
    }
    if (ARTICLES.some((article) => article.topic === topic && article.lang === "de")) {
      assert.equal(resolve(`/de/topic/${topic}/`).status, 200, topic);
    }
  }
});

// The scored count moves with every daily crawl, so no page may print a fixed
// number. The living report is the one page that shows a count, and it may only
// do so next to the date of the API answer. This test fails as soon as a second
// page prints a different count.
test("a page that prints a scored count also prints the date of that count", () => {
  const locs = [...resolve("/sitemap.xml").body.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    (match) => new URL(match[1]).pathname,
  );
  const patterns = [
    /data-figure="scored">(\d+)</g,
    /data-figure="state-scored">(\d+)</g,
    /\b(\d+)\s+(?:of\s+\d+\s+)?scored (?:domains|sites)\b/gi,
    /\b(\d+)\s+were scored\b/gi,
    /\b(\d+)\s+eine Bewertung\b/gi,
    /\b(\d+)\s+Seiten erhielten eine Bewertung\b/gi,
    /\b(\d+)\s+bewertete Domains\b/gi,
    /\b(\d+)\s+bewerteten Seiten\b/gi,
    /"domains_in_index"\s*:\s*(\d+)/g,
    /\bdomain_count:\s*(\d+)/g,
  ];
  const byDate = new Map();
  for (const path of locs) {
    const html = resolve(path).body;
    const seen = new Set();
    for (const pattern of patterns) {
      for (const match of html.matchAll(pattern)) seen.add(match[1]);
    }
    if (seen.size === 0) continue;
    const dates = [...html.matchAll(/<time datetime="([^"]+)"/g)].map((match) => match[1]);
    assert.ok(dates.length > 0, `${path} prints a scored count without a date`);
    const date = dates[0];
    if (!byDate.has(date)) byDate.set(date, { counts: new Set(), paths: new Set() });
    byDate.get(date).paths.add(path);
    for (const count of seen) byDate.get(date).counts.add(count);
  }
  for (const [date, entry] of byDate) {
    assert.equal(
      entry.counts.size,
      1,
      `${date} carries ${[...entry.counts].join(" and ")} scored counts on ${[...entry.paths].join(", ")}`,
    );
  }
});

test("the December 2026 report prints the snapshot figures with their date", () => {
  const s = STATE_REPORT;
  assert.equal(STATE_REPORT_PATHS.length, 2);
  assert.match(s.asOf, /^\d{4}-\d{2}-\d{2}T/);
  for (const [path, lang] of [
    [STATE_REPORT_PATH_EN, "en"],
    [STATE_REPORT_PATH_DE, "de"],
  ]) {
    const response = resolve(path);
    assert.equal(response.status, 200, path);
    assert.match(response.body, new RegExp(`<html lang="${lang}">`), path);
    assert.equal((response.body.match(/<h1[\s>]/g) || []).length, 1, path);
    assert.ok(response.body.includes(`<link rel="canonical" href="${SITE.origin}${path}">`), path);
    assert.equal(response.headers["x-state-report-asof"], s.asOf, path);

    const figures = stateFigures(s, lang);
    // The figure map must follow the snapshot, not a hardcoded number. These
    // values come straight from the generated snapshot, not from the helper.
    const localize = (value) => (lang === "de" ? String(value).replace(".", ",") : String(value));
    const fromSnapshot = {
      "state-median": s.scores.median,
      "state-scored": s.counts.scored,
      "state-unscored": s.counts.unscored,
      "state-grade-F": s.grades.find((grade) => grade.key === "F").count,
      "state-llms-served": s.llms.served,
      "state-check-markdown-negotiation-fail": s.checks.find((check) => check.id === "markdown-negotiation").fail,
      "state-category-saas-median": s.categories.find((category) => category.id === "saas").median,
      "state-blocked-unscored": s.blocked.unscored,
      "state-reason-robots-blocked": s.blocked.reasons.find((reason) => reason.code === "robots-blocked").count,
    };
    for (const [name, value] of Object.entries(fromSnapshot)) {
      assert.equal(figures[name], localize(value), `${path}: ${name} does not follow the snapshot`);
    }
    for (const [name, value] of Object.entries(figures)) {
      assert.ok(response.body.includes(`data-figure="${name}">${value}<`), `${path}: ${name}`);
    }
    for (const section of response.body.split("<section").slice(1)) {
      if (section.includes("data-figure=")) {
        assert.ok(section.includes(`<time datetime="${s.asOf}">`), `${path}: a figure has no date next to it`);
      }
    }

    assert.equal((response.body.match(/<figure class="report-figure">/g) || []).length, 7, path);
    const captions = [...response.body.matchAll(/<figcaption>([\s\S]*?)<\/figcaption>/g)].map((match) => match[1]);
    assert.equal(captions.length, 7, path);
    for (const caption of captions) {
      assert.match(caption, /(Figure|Abbildung) \d\./, path);
      assert.ok(caption.includes(`<time datetime="${s.asOf}">`), `${path}: a chart caption has no date`);
    }
    assert.equal((response.body.match(/<svg[\s>]/g) || []).length, 7, path);
    assert.ok(!/<script(?![^>]*application\/ld\+json)/.test(response.body), `${path}: needs JavaScript`);
    assert.ok(!/\bNaN\b|\bundefined\b|\bnull\s*%|>\s*null\s*</.test(response.body), `${path}: prints a missing value`);

    for (const site of s.top) assert.ok(response.body.includes(site.domain), `${path}: ${site.domain}`);
    assert.ok(response.body.includes(STATE_REPORT_DATASET), path);
    assert.ok(response.body.includes(STATE_REPORT_API), path);
    assert.ok(response.body.includes("CC BY 4.0"), path);
    for (const tag of ['hreflang="en"', 'hreflang="de"', 'hreflang="x-default"']) {
      assert.ok(response.body.includes(tag), `${path}: ${tag}`);
    }

    const graph = jsonLd(response.body)["@graph"];
    const entry = graph.find((node) => node["@type"] === "Article");
    assert.ok(entry, path);
    assert.equal(entry.dateModified, s.asOf, path);
    assert.equal(entry.isBasedOn.url, STATE_REPORT_DATASET, path);
  }
});

test("the December 2026 report adds up", () => {
  const s = STATE_REPORT;
  const sum = (list) => list.reduce((total, item) => total + item, 0);
  assert.equal(sum(s.grades.map((grade) => grade.count)), s.counts.scored);
  assert.equal(sum(s.bands.map((band) => band.count)), s.counts.scored);
  assert.equal(sum(s.categories.map((category) => category.count)), s.counts.scored);
  assert.equal(sum(s.blocked.reasons.map((reason) => reason.count)), s.counts.unscored);
  assert.equal(s.counts.scored + s.counts.unscored, s.counts.listed);
  assert.equal(s.top.length, 20);
  assert.equal(s.checks.length, s.counts.checks);
  assert.equal(sum(s.checks.map((check) => check.max)), s.counts.points);
  for (const check of s.checks) {
    assert.equal(check.fail + check.partial + check.pass, s.counts.scored, check.id);
  }
  assert.equal(s.sitemap.uniform, true, "the sitemap finding must stay marked as a rule limit");
});

test("a changed snapshot changes the report, so no figure is hardcoded", () => {
  const before = resolve(STATE_REPORT_PATH_EN).body;
  assert.ok(before.includes('data-figure="state-median">49<'));

  const shifted = structuredClone(STATE_REPORT);
  shifted.scores.median = 77;
  shifted.grades.find((grade) => grade.key === "F").count = 3;
  shifted.llms.served = 1;
  const after = resolve(STATE_REPORT_PATH_EN, { state: shifted }).body;
  assert.match(after, /data-figure="state-median">77</);
  assert.ok(!after.includes('data-figure="state-median">49<'), "the old median survived a snapshot change");
  assert.match(after, /data-figure="state-grade-F">3</);
  assert.match(after, /data-figure="state-llms-served">1</);

  const later = structuredClone(STATE_REPORT);
  later.asOf = "2031-02-03T04:05:06.000Z";
  assert.ok(
    resolve(STATE_REPORT_PATH_DE, { state: later }).body.includes('<time datetime="2031-02-03T04:05:06.000Z">'),
    "a new snapshot date must reach the page",
  );
});

test("the December 2026 report is in the sitemap, both feeds, llms.txt and both report pages", () => {
  const sitemap = resolve("/sitemap.xml").body;
  for (const path of STATE_REPORT_PATHS) assert.ok(sitemap.includes(`<loc>${SITE.origin}${path}</loc>`), path);
  assert.ok(resolve("/rss.xml").body.includes(`<link>${SITE.origin}${STATE_REPORT_PATH_EN}</link>`));
  assert.ok(resolve("/de/rss.xml").body.includes(`<link>${SITE.origin}${STATE_REPORT_PATH_DE}</link>`));
  const llms = resolve("/llms.txt").body;
  for (const path of STATE_REPORT_PATHS) assert.ok(llms.includes(`${SITE.origin}${path}`), path);
  assert.ok(llms.includes(STATE_REPORT_DATASET));
  assert.ok(resolve("/ai-readiness-report").body.includes(`href="${STATE_REPORT_PATH_EN}"`));
  assert.ok(resolve("/de/ai-readiness-report").body.includes(`href="${STATE_REPORT_PATH_DE}"`));
});

test("the December 2026 report states its limits, including the sitemap check", () => {
  for (const [path, lang] of [
    [STATE_REPORT_PATH_EN, "en"],
    [STATE_REPORT_PATH_DE, "de"],
  ]) {
    const html = resolve(path).body;
    assert.match(html, /home page|Startseite/i, path);
    assert.match(html, /robots\.txt/i, path);
    assert.match(html, /sitemap/i, path);
    assert.match(html, /(point in time|Momentaufnahme)/i, path);
    assert.match(html, /(causal|Kausalit\u00e4t)/i, path);
    assert.match(html, /(fixed rules|Feste Regeln)/i, path);
    assert.ok(html.includes(String(STATE_REPORT.blocked.unscored)), path);
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, path);
  }
});

// The free tools send the domain a visitor just checked with ?site=. The value
// becomes one line in the buy box and nothing else: no title, no description,
// no canonical, no JSON-LD, no second price.
test("a checked domain appears in the buy box on both audit pages and nowhere else", async () => {
  const query = "&utm_source=freetools&utm_medium=result&utm_campaign=check";
  for (const [path, line] of [
    ["/audit", "Audit for neverssl.com"],
    ["/audit/de", "Audit für neverssl.com"],
  ]) {
    const clean = (await call(path)).body;
    for (const value of ["neverssl.com", "https://Neverssl.com:443/path?x=1"]) {
      const { response, body } = await call(`${path}?site=${encodeURIComponent(value)}${query}`);
      assert.equal(response.status, 200, path);
      assert.ok(body.includes(`<p class="buy-site">${line}</p>`), `${path}: buy line for ${value}`);
      assert.equal((body.match(/class="buy-site"/g) || []).length, 1, `${path}: one line only`);
      const box = body.slice(body.indexOf('<div class="buy">'));
      assert.ok(box.indexOf('class="buy-site"') > -1 && box.indexOf('class="buy-site"') < box.indexOf("<a href="), `${path}: the line sits above the button`);
      assert.ok(!/neverssl/i.test(body.slice(0, body.indexOf("<body"))), `${path}: the domain reached the head`);
      assert.ok(!JSON.stringify(jsonLd(body)).includes("neverssl"), `${path}: the domain reached the JSON-LD`);
      assert.equal(jsonLd(body).offers.url, AUDIT_STRIPE_URL, `${path}: the offer URL must stay clean`);
      assert.ok(body.includes(`<link rel="canonical" href="${SITE.origin}${path}">`), `${path}: canonical must stay clean`);
      assert.ok(body.includes(`<a href="${AUDIT_STRIPE_URL}?client_reference_id=neverssl.com"`), `${path}: the site is not carried into the payment link`);
      assert.equal((body.match(/\$149|149 US-Dollar/g) || []).length, (clean.match(/\$149|149 US-Dollar/g) || []).length, `${path}: the price count changed`);
    }
  }
});

// A value that is not a host name must leave the page byte for byte as it is.
test("a junk ?site= value leaves both audit pages unchanged", async () => {
  const junk = ["../../etc/passwd", "a".repeat(500), "", "%20", "https://", "javascript:alert(1)", "münchen.de", "neverssl.com".repeat(12)];
  for (const path of ["/audit", "/audit/de"]) {
    const clean = (await call(path)).body;
    assert.equal((clean.match(/class="buy-site"/g) || []).length, 0, `${path}: a line without ?site=`);
    for (const value of junk) {
      const { body } = await call(`${path}?site=${encodeURIComponent(value)}`);
      assert.equal(body, clean, `${path} ?site=${value.slice(0, 24)} changed the page`);
    }
  }
  // The sanitiser on its own, for the shape the free tools send.
  assert.equal(sanitizeSite("https://Neverssl.com:443/path?x=1"), "neverssl.com");
  assert.equal(sanitizeSite("NEVERSSL.COM."), "neverssl.com");
  assert.equal(sanitizeSite(" http://user:pw@example.co.uk:8080/a?b=c "), "example.co.uk");
  assert.equal(sanitizeSite("a".repeat(500)), "");
});

// The sample is the only audit a stranger can read before paying, so it must
// stay public, whole and unchanged, and each audit page links it once beside
// the buy box.
// The case studies are the only place where the blog names a site and prints a
// score for it. Every number must come from the saved JSON, every evidence row
// must be on the page, and the page must say in plain words that the site is
// not a customer.
const CASE_BANNED = /\b(vulnerable|insecure|broken|fails?|failed|failing|defekt|kaputt|verwundbar|unsicher)\b/i;

function mainOf(html) {
  return html.slice(html.indexOf("<main"), html.indexOf("</main>"));
}

function escaped(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

test("the three case studies print the measured report in both languages", () => {
  assert.equal(CASE_STUDIES.length, 3);
  assert.deepEqual(CASE_KEYS, ["supabase-com", "cloudflare-developers", "linear-app"]);
  for (const study of CASE_STUDIES) {
    assert.equal(study.checks.length, 11, study.domain);
    assert.equal(study.checks.reduce((sum, check) => sum + check.maxScore, 0), 100, study.domain);
    const sum = study.checks.reduce((total, check) => total + check.score, 0);
    assert.equal(Math.round(sum), study.score, `${study.domain}: the printed score is not the sum of the checks`);
    assert.equal(study.exactPoints, Math.round(sum * 10) / 10, study.domain);
    assert.match(study.fetchedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/, study.domain);

    for (const lang of ["en", "de"]) {
      const path = casePath(study.key, lang);
      const page = resolve(path);
      assert.equal(page.status, 200, path);
      const html = page.body;
      assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, `${path}: H1`);
      assert.equal((html.match(/<script type="application\/ld\+json">/g) || []).length, 1, `${path}: JSON-LD`);
      assert.ok(html.includes(`<html lang="${lang}">`), path);
      assert.ok(html.includes(`<link rel="canonical" href="${SITE.origin}${path}">`), `${path}: canonical`);
      for (const other of ["en", "de"]) {
        assert.ok(html.includes(`hreflang="${other}" href="${SITE.origin}${casePath(study.key, other)}"`), `${path}: hreflang ${other}`);
      }
      assert.ok(html.includes('hreflang="x-default"'), `${path}: x-default`);

      const main = mainOf(html);
      const sentence =
        lang === "de"
          ? "Dies ist eine unangeforderte, öffentliche Prüfung einer Website, für die wir nicht arbeiten."
          : "This is an unsolicited, public check on a site we do not work for.";
      assert.ok(main.includes(sentence), `${path}: the non-client sentence`);
      assert.ok(main.includes("did not pay" ) || main.includes("hat nicht bezahlt"), `${path}: no payment sentence`);
      assert.ok(main.includes(SITE.email), `${path}: no removal contact`);
      assert.ok(main.includes(lang === "de" ? "Bittet ein Website-Betreiber um Entfernung" : "If a site owner asks us to remove a page"), `${path}: no removal line`);
      assert.ok(!CASE_BANNED.test(main), `${path}: carries a banned word`);
      // The study itself names no price. The paid blocks at the end do: the
      // audit block and the hire block are the paid doors, and each names its
      // price. Everything above them is the measurement, and stays price-free.
      const studyContent = main
        .replace(/<aside class="audit-cta"[\s\S]*?<\/aside>/g, "")
        .replace(/<section class="hire-block"[\s\S]*?<\/section>/g, "");
      assert.ok(!/\$\d|\b149\b|€/.test(studyContent), `${path}: carries a price claim`);

      const auditPath = lang === "de" ? "/audit/de" : "/audit";
      assert.equal((html.match(new RegExp(`href="${auditPath}"`, "g")) || []).length, 1, `${path}: one audit call to action`);
      assert.ok(main.includes(`<strong>${study.score}</strong>`), `${path}: the score panel`);
      assert.ok(main.includes(`<time datetime="${study.fetchedAt}">`), `${path}: the UTC run time`);

      for (const check of study.checks) {
        assert.ok(main.includes(`${check.score} ${lang === "de" ? "von" : "of"} ${check.maxScore}`), `${path}: ${check.id} points`);
        for (const row of check.evidence) {
          assert.ok(main.includes(escaped(row.value)), `${path}: ${check.id} evidence ${row.label}`);
        }
      }
      for (const request of study.requests) {
        assert.ok(main.includes(escaped(request.url)), `${path}: request ${request.url}`);
      }
      // One probe line per check, so every finding names the URL it read.
      assert.equal((main.match(/<p class="probe">/g) || []).length, 11, `${path}: probe lines`);
      assert.ok(main.includes(study.report.sha256), `${path}: report hash`);
      assert.ok(main.includes(study.checker.sha256), `${path}: checker hash`);

      const graph = jsonLd(html)["@graph"];
      const article = graph.find((node) => node["@type"] === "Article");
      assert.ok(article, `${path}: no Article`);
      assert.equal(article.datePublished, study.fetchedAt, path);
      const faq = graph.find((node) => node["@type"] === "FAQPage");
      assert.ok(faq, `${path}: no FAQPage`);
      assert.equal(faq.mainEntity.length, 3, path);
      for (const entry of faq.mainEntity) assert.ok(main.includes(`<h3>${escaped(entry.name)}</h3>`), `${path}: FAQ not on the page: ${entry.name}`);
    }
  }
});

test("the case-study evidence files answer with the exact saved bytes", () => {
  for (const study of CASE_STUDIES) {
    for (const [path, file] of [
      [caseReportPath(study), study.report],
      [caseCheckerPath(study), study.checker],
    ]) {
      const response = resolve(path);
      assert.equal(response.status, 200, path);
      assert.equal(response.type, "application/json; charset=utf-8", path);
      assert.equal(response.body, file.text, `${path}: body changed`);
      assert.equal(createHash("sha256").update(Buffer.from(response.body)).digest("hex"), file.sha256, `${path}: hash`);
      assert.equal(response.headers["content-length"], String(Buffer.byteLength(file.text)), `${path}: content-length`);
      assert.equal(response.headers.etag, `"${file.sha256}"`, `${path}: etag`);
    }
  }
  assert.equal(resolve("/case-studies/evidence/not-a-site-report.json").status, 404);
  assert.equal(resolve("/case-studies/evidence/supabase-com-note.json").status, 404);
});

test("the case studies are in the sitemap, llms.txt and both blog indexes", () => {
  const sitemap = resolve("/sitemap.xml").body;
  const llms = resolve("/llms.txt").body;
  const home = resolve("/").body;
  const homeDe = resolve("/de/").body;
  for (const study of CASE_STUDIES) {
    for (const lang of ["en", "de"]) {
      const path = casePath(study.key, lang);
      assert.equal(resolve(path).status, 200, path);
      assert.ok(sitemap.includes(`<loc>${SITE.origin}${path}</loc>`), `sitemap misses ${path}`);
      assert.ok(llms.includes(`${SITE.origin}${path}`), `llms.txt misses ${path}`);
    }
    assert.ok(home.includes(`href="${casePath(study.key, "en")}"`), `the English index misses ${study.key}`);
    assert.ok(homeDe.includes(`href="${casePath(study.key, "de")}"`), `der deutsche Index verpasst ${study.key}`);
  }
  for (const path of [CASE_INDEX_PATH, CASE_INDEX_PATH_DE]) {
    assert.equal(resolve(path).status, 200, path);
    assert.ok(sitemap.includes(`<loc>${SITE.origin}${path}</loc>`), `sitemap misses ${path}`);
    assert.ok(llms.includes(`${SITE.origin}${path}`), `llms.txt misses ${path}`);
  }
  for (const [html, otherPath] of [
    [resolve(CASE_INDEX_PATH).body, CASE_INDEX_PATH_DE],
    [resolve(CASE_INDEX_PATH_DE).body, CASE_INDEX_PATH],
  ]) {
    assert.ok(html.includes('hreflang="x-default"'), "index: x-default");
    assert.ok(html.includes(`href="${otherPath}"`), `index: no link to ${otherPath}`);
    assert.ok(html.includes(SITE.email), "index: no removal contact");
  }
  // The index pages link every case from the table and again from its own
  // paragraph. At least one link per case, and no case missing.
  for (const [path, lang] of [[CASE_INDEX_PATH, "en"], [CASE_INDEX_PATH_DE, "de"]]) {
    const html = resolve(path).body;
    for (const study of CASE_STUDIES) {
      assert.ok((html.match(new RegExp(`href="${casePath(study.key, lang)}"`, "g")) || []).length >= 1, `${path}: ${study.key} is not linked`);
    }
  }
});

test("the sample audit is public and whole, and each audit page links it once", async () => {
  const page = resolve(SAMPLE_PATH);
  assert.equal(page.status, 200);
  assert.equal(page.body.match(/<h1[\s>]/g).length, 1);
  assert.match(page.body, /Netlify is not a customer, did not pay for this audit, and did not ask for it/);
  assert.match(page.body, /This is the whole document, not an extract/);
  assert.ok(page.body.includes(`data="${SAMPLE_PDF_PATH}#view=FitH"`));

  const pdf = resolve(SAMPLE_PDF_PATH);
  assert.equal(pdf.status, 200);
  assert.equal(pdf.type, "application/pdf");
  assert.equal(pdf.body.byteLength, SAMPLE_PDF_BYTES);
  assert.equal(Buffer.from(pdf.body.subarray(0, 5)).toString("latin1"), "%PDF-");
  assert.equal(pdf.headers.etag, `"${SAMPLE_PDF_SHA256}"`);
  const latin = Buffer.from(pdf.body).toString("latin1");
  assert.equal((latin.match(/\/Type \/Page\b/g) || []).length, SAMPLE_PDF_PAGES);
  assert.ok(latin.trimEnd().endsWith("%%EOF"));

  for (const path of ["/audit", "/audit/de"]) {
    const { body } = await call(path);
    assert.equal((body.match(new RegExp(`href="${SAMPLE_PATH}"`, "g")) || []).length, 1, `${path}: one link to the sample`);
    const box = body.slice(body.indexOf('<div class="buy">'), body.indexOf("</div>", body.indexOf('<div class="buy">')));
    assert.ok(box.includes(`href="${SAMPLE_PATH}"`), `${path}: the sample link sits in the buy box`);
  }
});

test("every page ends with the paid audit, its price and its proof", () => {
  const PRICING = { en: "https://audit-api.codered-engine.workers.dev/pricing", de: "https://audit-api.codered-engine.workers.dev/pricing/de" };
  const PROOF = { en: "https://audit-api.codered-engine.workers.dev/proof", de: "https://audit-api.codered-engine.workers.dev/proof/de" };
  // The sitemap lists one host only. The paid audit sits on audit-api, so
  // llms.txt is where an agent finds those two doors.
  const sitemap = resolve("/sitemap.xml").body;
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  for (const url of [PRICING.en, PRICING.de, PROOF.en, PROOF.de]) {
    assert.ok(!locs.includes(url), `sitemap mixes another host: ${url}`);
  }
  const llms = resolve("/llms.txt").body;
  for (const url of [PRICING.en, PRICING.de, PROOF.en, PROOF.de]) {
    assert.ok(llms.includes(url), `llms.txt misses ${url}`);
  }
  for (const loc of locs.filter((loc) => loc.startsWith(SITE.origin))) {
    const path = new URL(loc).pathname;
    const html = resolve(path).body;
    const lang = html.includes('<html lang="de">') ? "de" : "en";
    assert.equal(resolve(path).status, 200, path);
    assert.ok(html.includes(`href="${PRICING[lang]}"`), `${path}: no ${lang} pricing link`);
    assert.ok(html.includes(`href="${PROOF[lang]}"`), `${path}: no ${lang} proof link`);
    assert.ok(html.includes('rel="noopener"'), `${path}: external link without rel=noopener`);
  }
});
