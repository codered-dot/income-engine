// The buyer hubs: one test per promise the pages make.
//
// These tests read the built pages and the generated data file. A page that
// drops its price, its live example, its FAQ markup or its outbound tool links
// fails here before it can be packed.

import test from "node:test";
import assert from "node:assert/strict";
import { resolve } from "../src/pages.js";
import { ARTICLES, SITE } from "../src/catalog.js";
import { BUYER_PAGES, HUB_PAGES, hubLinkFor } from "../src/buyers-core.js";
import { BUYER_DATA } from "../src/buyers.generated.js";

function jsonLd(html) {
  const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  return match ? JSON.parse(match[1]) : null;
}

function graph(html) {
  return jsonLd(html)["@graph"];
}

test("every buyer page answers 200 with one H1, a canonical and the right language", () => {
  assert.equal(BUYER_PAGES.length, 10);
  for (const page of BUYER_PAGES) {
    const response = resolve(page.path);
    assert.equal(response.status, 200, page.path);
    assert.match(response.type, /text\/html/, page.path);
    assert.equal((response.body.match(/<h1[\s>]/g) || []).length, 1, page.path);
    assert.ok(response.body.includes(`<link rel="canonical" href="${SITE.origin}${page.path}">`), page.path);
    assert.ok(response.body.includes(`<html lang="${page.lang}">`), page.path);
  }
});

test("every price on a buyer page is the price the product page publishes", () => {
  const expected = [
    ["/ai-readiness-api", ["$19 a month", "$190 a year"]],
    ["/ai-readiness-api/free-or-pro", ["$19 a month"]],
    ["/website-change-monitoring", ["$9 a month", "$29 a month"]],
    ["/website-change-monitoring/uptimerobot-alternative", ["$9 a month", "$29 a month"]],
    ["/eu-tenders-api", ["$15 per 1,000 matched notices"]],
    ["/eu-tenders-api/ted-or-feed", ["$15 per 1,000 matched notices"]],
    ["/website-audit-tools", ["$19 a month", "$9 a month"]],
    ["/website-audit-tools/vs-lighthouse", []],
    ["/de/website-ueberwachen", ["9 US-Dollar", "29 US-Dollar"]],
    ["/de/website-check-kostenlos", ["19 US-Dollar", "9 US-Dollar"]],
  ];
  for (const [path, prices] of expected) {
    const { body } = resolve(path);
    for (const price of prices) assert.ok(body.includes(price), `${path} must print ${price}`);
  }
});

test("each paid door carries Product and Offer markup with the exact number", () => {
  const cases = [
    ["/ai-readiness-api", ["19.00", "190.00", "0.00"]],
    ["/website-change-monitoring", ["9.00", "29.00"]],
    ["/eu-tenders-api", ["15.00"]],
    ["/website-audit-tools", ["0.00", "19.00", "9.00"]],
    ["/de/website-ueberwachen", ["9.00", "29.00"]],
  ];
  for (const [path, prices] of cases) {
    const nodes = graph(resolve(path).body);
    const products = nodes.filter((node) => node["@type"] === "Product");
    assert.ok(products.length > 0, `${path} has no Product`);
    const offers = products.flatMap((product) => product.offers || []);
    assert.ok(offers.length > 0, `${path} has no Offer`);
    for (const offer of offers) {
      assert.equal(offer.priceCurrency, "USD", `${path} ${offer.name}`);
      assert.ok(typeof offer.price === "string" && /^\d+\.\d{2}$/.test(offer.price), `${path} price ${offer.price}`);
    }
    const found = new Set(offers.map((offer) => offer.price));
    for (const price of prices) assert.ok(found.has(price), `${path} is missing an offer at ${price}`);
  }
});

test("every FAQ block is visible text and FAQPage markup with the same questions", () => {
  for (const page of BUYER_PAGES) {
    const { body } = resolve(page.path);
    const faq = graph(body).find((node) => node["@type"] === "FAQPage");
    assert.ok(faq, `${page.path} has no FAQPage`);
    assert.ok(faq.mainEntity.length >= 3, `${page.path} has ${faq.mainEntity.length} questions`);
    for (const question of faq.mainEntity) {
      assert.ok(body.includes(question.name.replace(/&/g, "&amp;").replace(/</g, "&lt;")), `${page.path} hides ${question.name}`);
      assert.ok(question.acceptedAnswer.text.length > 40, `${page.path} answer too short for ${question.name}`);
    }
  }
});

test("each hub prints a live example that the generated file also holds", () => {
  const api = resolve("/ai-readiness-api").body;
  assert.ok(BUYER_DATA.data_api, "no data API example was built");
  assert.ok(api.includes(BUYER_DATA.data_api.domains[0].domain), "the preview domain is missing");
  assert.ok(api.includes(String(BUYER_DATA.data_api.domains[0].score)), "the preview score is missing");
  assert.ok(api.includes(BUYER_DATA.data_api.generated_at), "the preview generated_at is missing");

  const tenders = resolve("/eu-tenders-api").body;
  assert.ok(tenders.includes(BUYER_DATA.tenders.notice.notice_id), "the notice id is missing");
  assert.ok(tenders.includes(BUYER_DATA.tenders.notice.buyer_name), "the buyer is missing");
  assert.ok(tenders.includes(BUYER_DATA.tenders.notice.deadline_at), "the deadline is missing");
  assert.ok(tenders.includes("ted.europa.eu"), "the source link is missing");

  const watch = resolve("/website-change-monitoring").body;
  assert.ok(watch.includes(String(BUYER_DATA.watch.status)), "the check status is missing");
  assert.ok(watch.includes(BUYER_DATA.watch.dmarc.record), "the DMARC record is missing");

  const tools = resolve("/website-audit-tools").body;
  assert.ok(tools.includes(BUYER_DATA.tools.domain), "the checked domain is missing");
  assert.ok(tools.includes(BUYER_DATA.tools.fetched_at), "the check timestamp is missing");
});

test("each hub links its comparison page and two or three tools that qualify the visitor", () => {
  const expected = {
    "/ai-readiness-api": "/ai-readiness-api/free-or-pro",
    "/website-change-monitoring": "/website-change-monitoring/uptimerobot-alternative",
    "/eu-tenders-api": "/eu-tenders-api/ted-or-feed",
    "/website-audit-tools": "/website-audit-tools/vs-lighthouse",
  };
  for (const [hub, compare] of Object.entries(expected)) {
    const { body } = resolve(hub);
    assert.ok(body.includes(`href="${compare}"`), `${hub} does not link ${compare}`);
    const outbound = [...body.matchAll(/<li><a href="(https:\/\/[^"]+)" rel="noopener">/g)].length;
    assert.ok(outbound >= 2, `${hub} links ${outbound} product pages`);
  }
});

test("the buyer pages are in the sitemap, llms.txt and the feeds", () => {
  const sitemap = resolve("/sitemap.xml").body;
  const llms = resolve("/llms.txt").body;
  const feedEn = resolve("/rss.xml").body;
  const feedDe = resolve("/de/rss.xml").body;
  for (const page of BUYER_PAGES) {
    assert.ok(sitemap.includes(`<loc>${SITE.origin}${page.path}</loc>`), `${page.path} missing from sitemap`);
    assert.ok(llms.includes(`${SITE.origin}${page.path}`), `${page.path} missing from llms.txt`);
    if (page.kind === "hub") {
      const feed = page.lang === "de" ? feedDe : feedEn;
      assert.ok(feed.includes(`<link>${SITE.origin}${page.path}</link>`), `${page.path} missing from the feed`);
    }
  }
  assert.equal(HUB_PAGES.length, 6);
});

test("every article that touches the four subjects links one hub, and no article links two", () => {
  let linked = 0;
  for (const article of ARTICLES) {
    const body = resolve(`/${article.lang === "de" ? "de/" : ""}${article.slug}`).body;
    const hubs = ["/ai-readiness-api", "/website-change-monitoring", "/eu-tenders-api", "/website-audit-tools", "/de/website-ueberwachen", "/de/website-check-kostenlos"].filter(
      (href) => body.includes(`class="meta hub-link"`) && body.includes(`href="${href}"`),
    );
    const expected = hubLinkFor(article);
    if (expected) {
      linked += 1;
      assert.ok(hubs.includes(expected.href), `${article.slug} should link ${expected.href}`);
      assert.equal((body.match(/class="meta hub-link"/g) || []).length, 1, `${article.slug} prints more than one hub link`);
    }
  }
  assert.ok(linked >= 60, `only ${linked} articles carry a hub link`);
});

test("a path below a hub that does not exist answers 404 and not a hub", () => {
  const response = resolve("/ai-readiness-api/not-a-page");
  assert.equal(response.status, 404);
  assert.match(response.body, /noindex/);
  assert.equal(resolve("/website-change-monitoring/uptimerobot-alternative").status, 200);
});
