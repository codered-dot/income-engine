// Every page that fits the paid offer carries one short block with one link to
// the hire page, in the page's own language. Pages that fit neither offer carry
// none: an uptime article, a DMARC article or the EU tenders hub must not turn
// into a sales page for an audit they do not discuss.

import test from "node:test";
import assert from "node:assert/strict";
import { resolve } from "../src/pages.js";
import { ARTICLES, articlePath } from "../src/catalog.js";
import { HIRE } from "../src/hire.js";

const AI_TOPICS = new Set(["agent-readiness", "llms-txt", "mcp", "structured-data"]);

function pathOf(loc) {
  const path = new URL(loc).pathname;
  return path.length > 1 ? path.replace(/\/+$/, "") : "/";
}

function sitemapPaths() {
  return [...resolve("/sitemap.xml").body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => pathOf(match[1]));
}

function mainOf(html) {
  return html.slice(html.indexOf("<main"), html.indexOf("</main>"));
}

// The pages that must stay free of the block, with the reason.
function excluded() {
  const paths = new Set(["/products"]);
  // The buyer pages sell a different product. The free audit tools page is the
  // one exception, and it is not in this list.
  for (const path of sitemapPaths()) {
    if (/^\/(ai-readiness-api|website-change-monitoring|eu-tenders-api)(\/|$)/.test(path)) paths.add(path);
    if (path === "/de/website-ueberwachen") paths.add(path);
    const topic = path.match(/^\/(?:de\/)?topic\/([a-z0-9-]+)$/);
    if (topic && !AI_TOPICS.has(topic[1])) paths.add(path);
  }
  for (const article of ARTICLES) {
    if (!AI_TOPICS.has(article.topic)) paths.add(pathOf(`https://blog.codered-engine.workers.dev${articlePath(article)}`));
  }
  return paths;
}

test("every page that fits the offer carries one hire block with one descriptive link", () => {
  const skip = excluded();
  let blocks = 0;
  for (const path of sitemapPaths()) {
    if (skip.has(path)) continue;
    const res = resolve(path);
    assert.equal(res.status, 200, path);
    const main = mainOf(res.body);
    const lang = res.body.includes('<html lang="de">') ? "de" : "en";
    const start = main.indexOf('<section class="hire-block" data-offer="audit">');
    assert.notEqual(start, -1, `${path}: no hire block`);
    assert.equal((main.match(/<section class="hire-block"/g) || []).length, 1, `${path}: more than one block`);
    const block = main.slice(start, main.indexOf("</section>", start));
    assert.equal((block.match(/<a class="hire-link"/g) || []).length, 1, `${path}: the block must hold exactly one link`);
    assert.ok(block.includes(`href="${HIRE[lang]}" rel="noopener"`), `${path}: wrong target or language`);
    assert.ok(main.indexOf("<h1") < start, `${path}: the block sits above the heading`);
    assert.ok(block.includes(lang === "de" ? "149 €" : "€149"), `${path}: the price is missing`);
    assert.ok(!block.includes("!"), `${path}: exclamation mark in the block`);
    assert.ok(!/click here/i.test(block), `${path}: "click here" anchor`);
    blocks += 1;
  }
  assert.ok(blocks >= 80, `only ${blocks} pages carry the block`);
});

test("pages about another subject are left alone", () => {
  for (const path of [
    "/products",
    "/uptime-monitoring-guide",
    "/check-dmarc-record",
    "/de/uptime-ueberwachen",
    "/topic/uptime",
    "/de/topic/accessibility",
    "/eu-tenders-api",
    "/website-change-monitoring",
    "/de/website-ueberwachen",
  ]) {
    assert.equal(mainOf(resolve(path).body).includes('<section class="hire-block"'), false, `${path}: block on an unrelated page`);
  }
});

test("the block says what the offer is, for whom, and one outcome", () => {
  for (const [path, lang] of [["/llms-txt-guide", "en"], ["/de/llms-txt-erstellen", "de"], ["/audit", "en"], ["/audit/de", "de"]]) {
    const main = mainOf(resolve(path).body);
    const start = main.indexOf('<section class="hire-block"');
    const block = main.slice(start, main.indexOf("</section>", start));
    const sentences = block.replace(/<[^>]+>/g, " ").split(/[.!?]\s/).filter((part) => part.trim().length > 20).length;
    assert.ok(sentences >= 2 && sentences <= 4, `${path}: ${sentences} sentences`);
    assert.ok(block.includes(lang === "de" ? "24 Stunden" : "24 hours"), `${path}: no delivery promise`);
    assert.ok(block.includes(lang === "de" ? "zehn Seiten" : "ten pages"), `${path}: no scope`);
  }
  // The pages that explain the problem, not the offer, say what the audit reads.
  assert.ok(mainOf(resolve("/llms-txt-guide").body).includes("public page"));
  assert.ok(mainOf(resolve("/de/llms-txt-erstellen").body).includes("öffentliche Seite"));
});

test("every post ends with one scored offer, its price and the hire page", () => {
  for (const article of ARTICLES) {
    const html = resolve(articlePath(article)).body;
    const lang = article.lang;
    const label = `${lang}/${article.slug}`;
    assert.equal((html.match(/<aside class="audit-cta"/g) || []).length, 1, `${label}: offer blocks`);
    const start = html.indexOf('<aside class="audit-cta"');
    const block = html.slice(start, html.indexOf("</aside>", start));
    assert.ok(block.includes(`href="${HIRE[lang]}"`), `${label}: no hire link`);
    assert.ok(block.includes(lang === "de" ? "149 €" : "€149"), `${label}: no price`);
    assert.ok(block.includes(lang === "de" ? "24 Stunden" : "24 hours"), `${label}: no delivery time`);
    assert.ok(start > html.indexOf("</article>"), `${label}: the offer sits above the body`);
    const body = html.slice(0, html.indexOf("</article>"));
    const bodyLinks = body.match(/href="(?:https:\/\/hire\.codered-engine\.workers\.dev\/|https:\/\/codered-dot\.github\.io\/income-engine\/hire\/(?:de\/)?|\/audit(?:\/de)?\/?)"/g) || [];
    assert.equal(bodyLinks.length, 1, `${label}: ${bodyLinks.length} offer links in the body`);
  }
});

test("the spreadsheet offer has no page here, so it has no block", () => {
  for (const loc of sitemapPaths()) {
    const body = resolve(loc).body || "";
    assert.equal(body.includes("contra.com"), false, `${loc}: the repair checkout leaked into the blog`);
  }
  const article = ARTICLES.find((item) => item.slug === "json-ld-validation-errors");
  assert.ok(article, "the article that mentions a spreadsheet still exists");
});
