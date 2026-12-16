#!/usr/bin/env node
// Content gate. Fails when an article is too short, misses its H1, JSON-LD or
// product link, links to a page that does not exist, or carries a wrong
// canonical URL. Run from blog/ after scripts/build-content.mjs.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";
import { ARTICLES, PRODUCT_BY_KEY, PRODUCTS, SITE, TOPICS, articlePath, articleUrl, articlesByLang } from "../src/catalog.js";
import { HIRE_URL } from "../src/audit-cta.js";
import { resolve, sitemapEntries } from "../src/pages.js";
import { REPORT_SNAPSHOT } from "../src/report.generated.js";
import { STATE_REPORT } from "../src/state-report.generated.js";
import { STATE_REPORT_API, STATE_REPORT_DATASET, STATE_REPORT_PATHS, stateFigures } from "../src/state-report.js";
import { renderMarkdown, stripFencedBlocks } from "../src/markdown.js";
import { DISCLOSURE, PARTNERS } from "../src/affiliate.js";
import { MONEY_LINE, SCORE_NOTE, SCORE_NOTE_SLUGS } from "../src/site.js";
import { HIRE } from "../src/hire.js";
import { FREE_TOOLS, FREE_TOOLS_ORIGIN } from "../src/free-tools.js";

const root = resolvePath(dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];
const notes = [];

// The exact sentence that every relevant page must carry, unchanged.
const INDEX_P =
  '<p>We also score public sites for how well AI agents can read them: <a href="https://aiindex.codered-engine.workers.dev/">the AI Readiness Index</a> shows the daily ranking and the evidence behind each score.</p>';

function check(condition, message) {
  if (!condition) failures.push(message);
}

function words(text) {
  return String(text).split(/\s+/).filter(Boolean).length;
}

const articlePaths = new Map(
  ARTICLES.map((article) => [articlePath(article).replace(/\/$/, "").toLowerCase(), article]),
);
const coveredProducts = new Set();

// The six distribution articles link the new GitHub Pages tool pages. The
// catalogue still names the old Worker URLs, so both count as the product.
const TOOL_PRODUCT_ALIASES = {
  "tools-llms-txt-generator": ["https://codered-dot.github.io/income-engine/tools/llms-txt-generator/"],
  "freetools-json-ld-checker": ["https://codered-dot.github.io/income-engine/tools/json-ld-checker/"],
  "freetools-security-headers-grader": ["https://codered-dot.github.io/income-engine/tools/security-headers-grader/"],
  "freetools-sitemap-checker": ["https://codered-dot.github.io/income-engine/tools/sitemap-checker/"],
  "tools-sitemap-checker": ["https://codered-dot.github.io/income-engine/tools/sitemap-checker/"],
  "freetools-chatgpt-visibility-checker": ["https://codered-dot.github.io/income-engine/tools/chatgpt-visibility-checker/"],
};

// --- Article checks -------------------------------------------------------
for (const article of ARTICLES) {
  const label = `${article.lang}/${article.slug}`;
  const file = resolvePath(root, "content", article.lang, `${article.slug}.md`);
  if (!existsSync(file)) {
    failures.push(`${label}: body file is missing`);
    continue;
  }
  const markdown = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  const count = words(markdown);
  check(count >= 900, `${label}: ${count} words, under the 900 word minimum`);
  // The new question cluster has a tighter band: 900-1300 words.
  const maximum = article.cluster ? 1300 : 1400;
  check(count <= maximum, `${label}: ${count} words, over the ${maximum} word maximum`);

  const prose = stripFencedBlocks(markdown);
  check(!/^#\s+\S/m.test(prose), `${label}: has an H1 in the body; the title renders the H1`);
  check(
    /^##\s+(How to do it with|So prüfen Sie es mit)\b/im.test(markdown),
    `${label}: misses the "how to do it with a tool" section`,
  );

  const rendered = renderMarkdown(markdown);
  check(rendered.faq.length >= 3, `${label}: has ${rendered.faq.length} FAQ entries, needs 3`);
  check(Boolean(rendered.toc.length >= 3), `${label}: needs a table of contents, has ${rendered.toc.length} sections`);

  const response = resolve(articlePath(article));
  check(response.status === 200, `${label}: page does not render (HTTP ${response.status})`);
  const html = response.body;

  const h1Count = (html.match(/<h1[\s>]/g) || []).length;
  check(h1Count === 1, `${label}: page has ${h1Count} H1 elements, needs exactly 1`);

  const canonical = (html.match(/<link rel="canonical" href="([^"]+)">/) || [])[1];
  check(canonical === articleUrl(article), `${label}: canonical is "${canonical}", expected "${articleUrl(article)}"`);

  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  check(blocks.length > 0, `${label}: page has no JSON-LD`);
  let graph = [];
  if (blocks.length > 0) {
    try {
      const parsed = JSON.parse(blocks[0][1]);
      graph = parsed["@graph"] || [parsed];
    } catch (error) {
      failures.push(`${label}: JSON-LD does not parse: ${error.message}`);
    }
  }
  const types = graph.map((node) => node["@type"]);
  for (const type of ["Article", "FAQPage", "BreadcrumbList"]) {
    check(types.includes(type), `${label}: JSON-LD misses ${type}`);
  }
  const faqNode = graph.find((node) => node["@type"] === "FAQPage");
  check(
    Boolean(faqNode && Array.isArray(faqNode.mainEntity) && faqNode.mainEntity.length >= 3),
    `${label}: FAQPage has fewer than 3 questions`,
  );
  const articleNode = graph.find((node) => node["@type"] === "Article");
  check(articleNode?.headline === article.title, `${label}: Article headline does not match the title`);
  check(articleNode?.datePublished?.startsWith(article.date), `${label}: Article datePublished is wrong`);

  // Links: internal links must resolve, two other articles plus one product.
  const hrefs = [...markdown.matchAll(/\[[^\]]+\]\(([^)\s]+)\)/g)].map((match) => match[1]);
  for (const product of PRODUCTS) {
    const urls = [product.url, product.urlDe, ...(TOOL_PRODUCT_ALIASES[product.key] || [])].filter(Boolean);
    if (urls.some((url) => hrefs.includes(url))) coveredProducts.add(product.key);
  }
  const internal = hrefs.filter((href) => href.startsWith("/"));
  for (const href of internal) {
    const clean = href.split("#")[0] || "/";
    // The sample report is written by the static export from the day's run.
    if (clean === "/sample-report/") continue;
    const target = resolve(clean);
    check(target.status === 200, `${label}: broken internal link ${href} (HTTP ${target.status})`);
  }
  const own = articlePath(article).replace(/\/$/, "").toLowerCase();
  const articleLinks = new Set(
    internal
      .map((href) => href.split("#")[0].replace(/\/$/, "").toLowerCase())
      .filter((href) => articlePaths.has(href) && href !== own),
  );
  check(articleLinks.size >= 2, `${label}: links ${articleLinks.size} other articles, needs 2`);
  for (const slug of article.related) {
    const relatedPath = (article.lang === "de" ? `/de/${slug}` : `/${slug}`).toLowerCase();
    check(articleLinks.has(relatedPath), `${label}: does not link related article ${slug}`);
  }

  const product = PRODUCT_BY_KEY[article.product];
  check(Boolean(product), `${label}: unknown product key ${article.product}`);
  if (product) {
    // The old tool hosts are gone. The static page that replaced the tool counts
    // as its product page, so the check follows the live destination.
    const staticPaths = { "freetools-llms-txt-checker": ["/llms-txt-checker/"] }[article.product] || [];
    const urls = [product.url, product.urlDe, ...staticPaths, ...(TOOL_PRODUCT_ALIASES[article.product] || [])].filter(Boolean);
    check(
      hrefs.some((href) => urls.includes(href.split("#")[0])),
      `${label}: does not link the product page for ${product.name}`,
    );
  }

  // Every article must reach at least two of the three money pages: the $149
  // audit, the hosted watch service and the data API. The template puts all
  // three under the body, so a template edit that drops one fails here.
  const money = [
    html.includes(`href="${HIRE.en}"`) || html.includes(`href="${HIRE.de}"`),
    html.includes('href="https://codered-watch.codered-engine.workers.dev/"'),
    html.includes('href="https://data.codered-engine.workers.dev/"'),
  ];
  check(
    money.filter(Boolean).length >= 2,
    `${label}: reaches ${money.filter(Boolean).length} money pages, needs at least 2 (audit, Codered Watch, Data API)`,
  );
  const expectedMoneyLine = MONEY_LINE[article.lang] || MONEY_LINE.en;
  check(html.includes(expectedMoneyLine), `${label}: the money line is missing or changed`);

  // The question cluster: a table, a free tool, the hub and a real price.
  if (article.cluster) {
    check(/<table[\s>]/.test(html), `${label}: cluster article renders no table`);
    check(
      hrefs.some((href) => href.startsWith("https://tools.codered-engine.workers.dev/")),
      `${label}: does not link a free tool on tools.codered-engine.workers.dev`,
    );
    check(
      internal.some(
        (href) => href === "/ai-readiness/" || href === "/ai-readiness" || href === "/de/ki-sichtbarkeit/" || href === "/de/ki-sichtbarkeit",
      ),
      `${label}: does not link a hub`,
    );
    check(/\$\d|USD/.test(markdown), `${label}: names no price for the paid option`);
  }

  if (article.indexNote) {
    check(html.includes(INDEX_P), `${label}: the AI Readiness Index sentence is missing or changed`);
  }

  // The free-score block: present on the pages it is assigned to, absent
  // everywhere else, and never reworded.
  const wantsScoreNote = article.lang === "en" && SCORE_NOTE_SLUGS.has(article.slug);
  check(
    html.includes(SCORE_NOTE) === wantsScoreNote,
    `${label}: the free AI-readiness score block is ${wantsScoreNote ? "missing" : "present when it should not be"}`,
  );

  // The data API articles must reach the docs, the index site and a free tool.
  if (article.hubApi) {
    check(hrefs.includes("https://data.codered-engine.workers.dev/"), `${label}: does not link the API docs`);
    check(
      hrefs.includes("https://aiindex.codered-engine.workers.dev/"),
      `${label}: does not link the index site`,
    );
    check(
      hrefs.some((href) => href.startsWith("https://tools.codered-engine.workers.dev/")),
      `${label}: does not link a free tool`,
    );
  }

  // Translated pairs carry hreflang in both directions.
  if (article.pair) {
    const otherLang = article.lang === "de" ? "en" : "de";
    const pair = ARTICLES.find((a) => a.lang === otherLang && a.slug === article.pair);
    check(Boolean(pair), `${label}: pair ${article.pair} does not exist`);
    if (pair) {
      check(
        html.includes(`hreflang="${article.lang}" href="${articleUrl(article)}"`),
        `${label}: misses the hreflang tag for its own language`,
      );
      check(
        html.includes(`hreflang="${otherLang}" href="${articleUrl(pair)}"`),
        `${label}: does not point hreflang ${otherLang} at ${articleUrl(pair)}`,
      );
      check(html.includes("hreflang=\"x-default\""), `${label}: misses x-default`);
    }
  }
}

// The hub is the entry point for the cluster. It must list every page.
const hubResponse = resolve("/ai-readiness");
check(hubResponse.status === 200, `/ai-readiness does not render (HTTP ${hubResponse.status})`);
check(hubResponse.body.includes(INDEX_P), "hub: the AI Readiness Index sentence is missing or changed");
for (const article of ARTICLES.filter((a) => a.cluster)) {
  check(hubResponse.body.includes(`href="${articlePath(article)}"`), `hub: misses ${articlePath(article)}`);
}
// The data API pages are not question pages, but the hub is where readers
// enter: both languages must be one click away from it.
for (const article of ARTICLES.filter((a) => a.hubApi)) {
  check(hubResponse.body.includes(`href="${articlePath(article)}"`), `hub: misses ${articlePath(article)}`);
}
// The start-here pages: every one of them must be one click from the hub.
const hubLive = ARTICLES.filter((a) => a.hubLive);
check(hubLive.length === 6, `expected 6 start-here pages, found ${hubLive.length}`);
for (const article of hubLive) {
  check(hubResponse.body.includes(`href="${articlePath(article)}"`), `hub: misses ${articlePath(article)}`);
}
check(
  hubResponse.body.includes("https://tools.codered-engine.workers.dev/"),
  "hub: links no free tool",
);
check(
  hubResponse.body.includes('<link rel="canonical" href="https://blog.codered-engine.workers.dev/ai-readiness">'),
  "hub: wrong canonical URL",
);

// --- The German hub ------------------------------------------------------
// The German set needs one entry point: every German article, the German scan
// and the German report, one line each. Every German article links back to it.
const deHub = resolve("/de/ki-sichtbarkeit");
check(deHub.status === 200, `/de/ki-sichtbarkeit does not render (HTTP ${deHub.status})`);
check(
  deHub.body.includes(`<link rel="canonical" href="${SITE.origin}/de/ki-sichtbarkeit">`),
  "/de/ki-sichtbarkeit: wrong canonical URL",
);
check(deHub.body.includes('<html lang="de">'), "/de/ki-sichtbarkeit: wrong html lang");
for (const article of articlesByLang("de")) {
  check(deHub.body.includes(`href="${articlePath(article)}"`), `/de/ki-sichtbarkeit: misses ${articlePath(article)}`);
  const page = resolve(articlePath(article)).body;
  check(page.includes('href="/de/ki-sichtbarkeit/"'), `${article.lang}/${article.slug}: does not link the German hub`);
}
check(
  deHub.body.includes("https://tools.codered-engine.workers.dev/de/scan"),
  "/de/ki-sichtbarkeit: does not link the German scan",
);
check(deHub.body.includes('href="/de/ai-readiness-report/"'), "/de/ki-sichtbarkeit: does not link the German report");
check(
  resolve("/sitemap.xml").body.includes(`<loc>${SITE.origin}/de/ki-sichtbarkeit</loc>`),
  "sitemap misses the German hub",
);

// --- The living report ---------------------------------------------------
// Both pages must print the numbers the API gave at build time, in the same
// places the live verify script reads them from.
const snapshot = REPORT_SNAPSHOT;
for (const [path, lang] of [["/ai-readiness-report", "en"], ["/de/ai-readiness-report", "de"]]) {
  const response = resolve(path);
  check(response.status === 200, `${path} does not render (HTTP ${response.status})`);
  const html = response.body;
  check((html.match(/<h1[\s>]/g) || []).length === 1, `${path}: needs exactly one H1`);
  check(html.includes(`<html lang="${lang}">`), `${path}: wrong html lang`);
  check(html.includes(`<link rel="canonical" href="${SITE.origin}${path}">`), `${path}: wrong canonical`);
  for (const tag of ['hreflang="en"', 'hreflang="de"', 'hreflang="x-default"']) {
    check(html.includes(tag), `${path}: misses ${tag}`);
  }

  for (const [figure, value] of [
    ["scored", snapshot.counts.scored],
    ["blocked", snapshot.counts.blocked],
    ["unreachable", snapshot.counts.unreachable],
    ["median", snapshot.median],
    ...snapshot.bands.map((band) => [`band-${band.key}`, band.count]),
    [`check-${snapshot.checks[0].name}`, snapshot.checks[0].failing],
  ]) {
    check(html.includes(`data-figure="${figure}">${value}<`), `${path}: ${figure} is not ${value}`);
  }
  check(html.includes(`<time datetime="${snapshot.asOf}">`), `${path}: no date on the numbers`);

  check((html.match(/<svg[\s>]/g) || []).length === 1, `${path}: needs one static SVG chart`);
  check(/<svg[^>]*role="img"/.test(html), `${path}: the chart has no img role`);
  check((html.match(/<rect /g) || []).length >= snapshot.bands.length, `${path}: the chart needs a bar per band`);
  check(!/<script(?![^>]*application\/ld\+json)/.test(html), `${path}: the page needs JavaScript to work`);

  for (const site of [...snapshot.best, ...snapshot.worst]) {
    check(html.includes(`>${site.domain}<`), `${path}: misses ${site.domain}`);
  }
  check(html.includes("CC BY 4.0"), `${path}: misses the licence line`);
  check(
    html.includes("AI Readiness Index, aiindex.codered-engine.workers.dev, checked "),
    `${path}: misses the attribution line`,
  );
  check(html.includes('href="https://aiindex.codered-engine.workers.dev/"'), `${path}: does not link the index`);
  check(html.includes('href="https://tools.codered-engine.workers.dev/scan"'), `${path}: does not link the free scan`);
  check(html.includes('href="/ai-readiness"'), `${path}: does not link the hub`);

  const internal = new Set([...html.matchAll(/href="(\/[^"#?]*)"/g)].map((match) => match[1]));
  const linkedArticles = [...internal].filter((href) => articlePaths.has(href.replace(/\/$/, "").toLowerCase()));
  check(linkedArticles.length >= 2, `${path}: links ${linkedArticles.length} articles, needs 2`);
}

const reportSitemap = resolve("/sitemap.xml").body;
check(reportSitemap.includes(`<loc>${SITE.origin}/ai-readiness-report</loc>`), "sitemap misses the English report");
check(reportSitemap.includes(`<loc>${SITE.origin}/de/ai-readiness-report</loc>`), "sitemap misses the German report");
const hubHtml = resolve("/ai-readiness").body;
check(hubHtml.includes('href="/ai-readiness-report"'), "hub misses the English report");
check(hubHtml.includes('href="/de/ai-readiness-report"'), "hub misses the German report");
for (const [path, expected] of [
  ["/rss.xml", `${SITE.origin}/ai-readiness-report`],
  ["/de/rss.xml", `${SITE.origin}/de/ai-readiness-report`],
]) {
  check(resolve(path).body.includes(`<link>${expected}</link>`), `${path}: misses the report item`);
}

// --- The December 2026 report -------------------------------------------
// A fixed snapshot. Every figure must equal the generated snapshot and sit
// next to the snapshot date; the charts are inline SVG with no library.
const state = STATE_REPORT;
check(state.asOf.startsWith("2026-12-11T"), "/state report: the snapshot date is not the API run date");
for (const [path, lang] of [[STATE_REPORT_PATHS[0], "en"], [STATE_REPORT_PATHS[1], "de"]]) {
  const response = resolve(path);
  check(response.status === 200, `${path} does not render (HTTP ${response.status})`);
  const html = response.body;
  check((html.match(/<h1[\s>]/g) || []).length === 1, `${path}: needs exactly one H1`);
  check(html.includes(`<html lang="${lang}">`), `${path}: wrong html lang`);
  check(html.includes(`<link rel="canonical" href="${SITE.origin}${path}">`), `${path}: wrong canonical`);
  for (const tag of ['hreflang="en"', 'hreflang="de"', 'hreflang="x-default"']) {
    check(html.includes(tag), `${path}: misses ${tag}`);
  }
  for (const [name, value] of Object.entries(stateFigures(state, lang))) {
    check(html.includes(`data-figure="${name}">${value}<`), `${path}: ${name} is not ${value}`);
  }
  for (const section of html.split("<section").slice(1)) {
    if (section.includes("data-figure=")) {
      check(section.includes(`<time datetime="${state.asOf}">`), `${path}: a figure has no date next to it`);
    }
  }
  check((html.match(/<figure class="report-figure">/g) || []).length === 7, `${path}: needs seven charts`);
  const captions = [...html.matchAll(/<figcaption>([\s\S]*?)<\/figcaption>/g)].map((match) => match[1]);
  check(captions.length === 7, `${path}: needs one caption per chart`);
  for (const caption of captions) {
    check(/(Figure|Abbildung) \d\./.test(caption), `${path}: a chart caption has no figure number`);
    check(caption.includes(`<time datetime="${state.asOf}">`), `${path}: a chart caption has no date`);
  }
  check((html.match(/<svg[\s>]/g) || []).length === 7, `${path}: needs seven inline SVG charts`);
  check(!/<script(?![^>]*application\/ld\+json)/.test(html), `${path}: the page needs JavaScript`);
  for (const site of state.top) check(html.includes(site.domain), `${path}: misses ${site.domain}`);
  check(html.includes(STATE_REPORT_DATASET), `${path}: misses the dataset link`);
  check(html.includes(STATE_REPORT_API), `${path}: misses the API name`);
  check(html.includes("CC BY 4.0"), `${path}: misses the licence`);
  check(/sitemap/i.test(html), `${path}: the limits do not mention the sitemap check`);
  check(/(point in time|Momentaufnahme)/i.test(html), `${path}: the limits do not say it is a snapshot`);
  check(/robots\.txt/i.test(html), `${path}: the limits do not mention the robots exclusion`);
}
const stateSitemap = resolve("/sitemap.xml").body;
for (const path of STATE_REPORT_PATHS) check(stateSitemap.includes(`<loc>${SITE.origin}${path}</loc>`), `sitemap misses ${path}`);
check(resolve("/rss.xml").body.includes(`<link>${SITE.origin}${STATE_REPORT_PATHS[0]}</link>`), "English RSS misses the December report");
check(resolve("/de/rss.xml").body.includes(`<link>${SITE.origin}${STATE_REPORT_PATHS[1]}</link>`), "German RSS misses the December report");
const stateLlms = resolve("/llms.txt").body;
for (const path of STATE_REPORT_PATHS) check(stateLlms.includes(`${SITE.origin}${path}`), `llms.txt misses ${path}`);
check(stateLlms.includes(STATE_REPORT_DATASET), "llms.txt misses the dataset link");
check(resolve("/ai-readiness-report").body.includes(`href="${STATE_REPORT_PATHS[0]}"`), "the living report does not link the December report");
check(resolve("/de/ai-readiness-report").body.includes(`href="${STATE_REPORT_PATHS[1]}"`), "the German living report does not link the December report");

// The snapshot must add up before the page can be trusted.
const stateSum = (list) => list.reduce((total, item) => total + item, 0);
check(stateSum(state.grades.map((grade) => grade.count)) === state.counts.scored, "state report: grades do not add up");
check(stateSum(state.bands.map((band) => band.count)) === state.counts.scored, "state report: score bands do not add up");
check(stateSum(state.categories.map((category) => category.count)) === state.counts.scored, "state report: categories do not add up");
check(stateSum(state.blocked.reasons.map((reason) => reason.count)) === state.counts.unscored, "state report: reasons do not add up");
check(state.counts.scored + state.counts.unscored === state.counts.listed, "state report: listed does not equal scored plus unscored");
check(state.top.length === 20, "state report: the top table does not hold 20 sites");
for (const checkRow of state.checks) {
  check(checkRow.fail + checkRow.partial + checkRow.pass === state.counts.scored, `state report: ${checkRow.id} does not add up`);
}

// --- Corpus checks -------------------------------------------------------
check(articlesByLang("en").length >= 60, `expected at least 60 English articles, found ${articlesByLang("en").length}`);
check(ARTICLES.filter((a) => a.lang === "de").length === 31, `expected 31 German articles`);
check(new Set(ARTICLES.map((a) => `${a.lang}/${a.slug}`)).size === ARTICLES.length, "duplicate article slug");

for (const product of PRODUCTS) {
  check(coveredProducts.has(product.key), `product ${product.key} is not linked by any article`);
}

// Navigation and page links must resolve too.
for (const entry of sitemapEntries()) {
  const path = new URL(entry.loc).pathname;
  const response = resolve(path);
  check(response.status === 200, `sitemap URL ${entry.loc} does not resolve (HTTP ${response.status})`);
  check(/^\d{4}-\d{2}-\d{2}$/.test(entry.lastmod), `sitemap URL ${entry.loc} has a bad lastmod`);
}

const sitemapBody = resolve("/sitemap.xml").body;
for (const article of ARTICLES) {
  check(sitemapBody.includes(`<loc>${articleUrl(article)}</loc>`), `sitemap misses ${articleUrl(article)}`);
}

// --- The language sitemaps ------------------------------------------------
// The combined sitemap stays the one robots.txt and IndexNow read. Two more
// files hold the English set and the German set without the other language.
const sitemapLocs = (body) => [...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
const isGermanLoc = (loc) => loc === `${SITE.origin}/de` || loc.startsWith(`${SITE.origin}/de/`) || loc === `${SITE.origin}/audit/de`;
const sitemapEn = resolve("/sitemap-en.xml");
const sitemapDe = resolve("/sitemap-de.xml");
check(sitemapEn.status === 200, `/sitemap-en.xml does not render (HTTP ${sitemapEn.status})`);
check(sitemapDe.status === 200, `/sitemap-de.xml does not render (HTTP ${sitemapDe.status})`);
const enLocs = sitemapLocs(sitemapEn.body);
const deLocs = sitemapLocs(sitemapDe.body);
check(enLocs.length > 0, "/sitemap-en.xml lists no URL");
check(deLocs.length > 0, "/sitemap-de.xml lists no URL");
check(enLocs.every((loc) => !isGermanLoc(loc)), "/sitemap-en.xml carries a German URL");
check(deLocs.every(isGermanLoc), "/sitemap-de.xml carries a non-German URL");
check(
  enLocs.length + deLocs.length === sitemapEntries().length,
  `the language sitemaps hold ${enLocs.length + deLocs.length} URLs, the combined sitemap ${sitemapEntries().length}`,
);
for (const article of ARTICLES) {
  const set = article.lang === "de" ? deLocs : enLocs;
  check(set.includes(articleUrl(article)), `${article.lang} sitemap misses ${articleUrl(article)}`);
}
check(resolve("/llms.txt").body.includes(`${SITE.origin}/sitemap-en.xml`), "llms.txt misses the English sitemap");
check(resolve("/llms.txt").body.includes(`${SITE.origin}/sitemap-de.xml`), "llms.txt misses the German sitemap");
check(resolve("/robots.txt").body.includes(`Sitemap: ${SITE.origin}/sitemap-en.xml`), "robots.txt misses the English sitemap");
check(resolve("/robots.txt").body.includes(`Sitemap: ${SITE.origin}/sitemap-de.xml`), "robots.txt misses the German sitemap");

// --- The IndexNow list ---------------------------------------------------
const indexNowList = JSON.parse(readFileSync(resolvePath(root, "scripts/indexnow-new-urls.json"), "utf8"));
check(Array.isArray(indexNowList) && indexNowList.length > 0, "scripts/indexnow-new-urls.json is not a non-empty array");
for (const value of indexNowList) {
  const url = String(value).startsWith("http") ? String(value) : `${SITE.origin}${value}`;
  check(sitemapBody.includes(`<loc>${url}</loc>`), `IndexNow list: ${url} is not in the sitemap`);
  check(resolve(new URL(url).pathname).status === 200, `IndexNow list: ${url} does not render`);
}

const rssEn = resolve("/rss.xml").body;
const rssDe = resolve("/de/rss.xml").body;
// The feeds carry the two reports, the buyer hubs (four in English, two in
// German) and one item per article. A hub that drops out of a feed fails here.
const rssEnCount = (rssEn.match(/<item>/g) || []).length;
const rssDeCount = (rssDe.match(/<item>/g) || []).length;
// Counted, not fixed: every added article must reach the feed without an edit here.
// Three order pages ride in the English feed (audit, how it works, thanks) and
// two in the German one (audit, danke).
const expectedEn = articlesByLang("en").length + 2 + 4 + 3;
const expectedDe = articlesByLang("de").length + 2 + 2 + 2;
check(rssEnCount === expectedEn, `English RSS has ${rssEnCount} items, expected ${expectedEn} (articles, two reports, four buyer hubs, three order pages)`);
check(rssDeCount === expectedDe, `German RSS has ${rssDeCount} items, expected ${expectedDe} (articles, two reports, two buyer hubs, two order pages)`);
check(
  rssEn.includes(`<link>${articleUrl(ARTICLES.find((a) => a.slug === "chatgpt-not-see-site"))}</link>`),
  "English RSS does not carry the new articles",
);
check(
  rssDe.includes(`<link>${articleUrl(ARTICLES.find((a) => a.slug === "chatgpt-sieht-website-nicht"))}</link>`),
  "German RSS does not carry the new articles",
);
check(rssEn.includes(`<link>${articleUrl(ARTICLES.find((a) => a.slug === "llms-txt-guide"))}</link>`), "RSS misses an article link");

// --- The six guides for the five free checkers ---------------------------
// Each guide answers one checker, links that checker, the December report
// and the other two guides, and must reach the sitemap and llms.txt.
const GUIDE_CONTRACT = [
  {
    lang: "en",
    slug: "can-chatgpt-read-your-website",
    checker: "https://codered-dot.github.io/income-engine/tools/chatgpt-visibility-checker/",
    report: STATE_REPORT_PATHS[0],
    peers: ["sitemap-schema-ai-agents", "can-an-agent-complete-a-task"],
  },
  {
    lang: "en",
    slug: "sitemap-schema-ai-agents",
    checker: "https://freetools.codered-engine.workers.dev/tools/ai-sitemap-schema-checker",
    report: STATE_REPORT_PATHS[0],
    peers: ["can-chatgpt-read-your-website", "can-an-agent-complete-a-task"],
  },
  {
    lang: "en",
    slug: "can-an-agent-complete-a-task",
    checker: "https://freetools.codered-engine.workers.dev/tools/ai-agent-task-checker",
    report: STATE_REPORT_PATHS[0],
    peers: ["can-chatgpt-read-your-website", "sitemap-schema-ai-agents"],
  },
  {
    lang: "de",
    slug: "kann-chatgpt-website-lesen",
    checker: "https://freetools.codered-engine.workers.dev/tools/chatgpt-visibility-checker",
    report: STATE_REPORT_PATHS[1],
    peers: ["sitemap-schema-agenten", "ki-agent-aufgabe-testen"],
  },
  {
    lang: "de",
    slug: "sitemap-schema-agenten",
    checker: "https://freetools.codered-engine.workers.dev/tools/ai-sitemap-schema-checker",
    report: STATE_REPORT_PATHS[1],
    peers: ["kann-chatgpt-website-lesen", "ki-agent-aufgabe-testen"],
  },
  {
    lang: "de",
    slug: "ki-agent-aufgabe-testen",
    checker: "https://freetools.codered-engine.workers.dev/tools/ai-agent-task-checker",
    report: STATE_REPORT_PATHS[1],
    peers: ["kann-chatgpt-website-lesen", "sitemap-schema-agenten"],
  },
];
const guideSitemap = resolve("/sitemap.xml").body;
const guideLlms = resolve("/llms.txt").body;
for (const guide of GUIDE_CONTRACT) {
  const label = `${guide.lang}/${guide.slug}`;
  const article = ARTICLES.find((candidate) => candidate.lang === guide.lang && candidate.slug === guide.slug);
  check(Boolean(article?.guide), `${label}: the article is missing or not marked as a checker guide`);
  if (!article) continue;
  const markdown = readFileSync(resolvePath(root, "content", guide.lang, `${guide.slug}.md`), "utf8");
  check(markdown.includes(guide.checker), `${label}: does not link its free checker ${guide.checker}`);
  check(markdown.includes(guide.report), `${label}: does not link the December report ${guide.report}`);
  for (const peer of guide.peers) {
    const peerPath = guide.lang === "de" ? `/de/${peer}/` : `/${peer}/`;
    check(markdown.includes(`](${peerPath})`), `${label}: does not link the peer guide ${peerPath}`);
  }
  check(guideSitemap.includes(`<loc>${articleUrl(article)}</loc>`), `${label}: sitemap misses ${articleUrl(article)}`);
  check(guideLlms.includes(articleUrl(article)), `${label}: llms.txt misses ${articleUrl(article)}`);
}

// --- The score cluster: the three follow-up articles ---------------------
// Each one answers one question, links the free score once in context, and
// must reach the sitemap and llms.txt. The product box must not link the free
// score a second time, so none of them uses it as its product page.
const SCORE_URL = "https://freetools.codered-engine.workers.dev/score";
const SCORE_FOLLOWUPS = [
  "why-ai-agent-sees-different-page",
  "write-a-page-ai-can-quote",
  "do-ai-crawlers-visit-your-site",
];
const scoreSitemap = resolve("/sitemap.xml").body;
const scoreLlms = resolve("/llms.txt").body;
for (const slug of SCORE_FOLLOWUPS) {
  const article = ARTICLES.find((candidate) => candidate.lang === "en" && candidate.slug === slug);
  check(Boolean(article), `en/${slug}: the article is missing from the catalogue`);
  if (!article) continue;
  const markdown = readFileSync(resolvePath(root, "content", "en", `${slug}.md`), "utf8");
  const scoreLinks = (markdown.match(new RegExp(`${SCORE_URL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g")) || []).length;
  check(scoreLinks === 1, `en/${slug}: links the free score ${scoreLinks} times, expected exactly 1`);
  check(article.product !== "freetools-score", `en/${slug}: the product box would link the free score a second time`);
  check(scoreSitemap.includes(`<loc>${articleUrl(article)}</loc>`), `en/${slug}: sitemap misses ${articleUrl(article)}`);
  check(scoreLlms.includes(articleUrl(article)), `en/${slug}: llms.txt misses ${articleUrl(article)}`);
}

// --- The six articles that link a free tool in context -------------------
// Each one names the tool that matches its subject, adds a short "check it
// yourself" line, drops the old Worker link, and carries an honest update date.
const TOOL_LINK_CONTRACT = [
  {
    slug: "llms-txt-guide",
    path: "/tools/llms-txt-checker/",
    old: ["https://freetools.codered-engine.workers.dev/tools/llms-txt-checker"],
  },
  {
    slug: "can-ai-agents-read-your-site",
    path: "/tools/ai-readiness-check/",
    old: ["https://tools.codered-engine.workers.dev/scan"],
  },
  {
    slug: "json-ld-validation-errors",
    path: "/tools/json-ld-checker/",
    old: ["https://freetools.codered-engine.workers.dev/tools/json-ld-checker"],
  },
  {
    slug: "sitemap-hygiene",
    path: "/tools/sitemap-checker/",
    old: ["https://freetools.codered-engine.workers.dev/tools/sitemap-checker", "https://tools.codered-engine.workers.dev/sitemap-checker"],
  },
  {
    slug: "security-headers-explained",
    path: "/tools/security-headers-grader/",
    old: ["https://freetools.codered-engine.workers.dev/tools/security-headers-grader"],
  },
  {
    slug: "can-chatgpt-read-your-website",
    path: "/tools/chatgpt-visibility-checker/",
    old: ["https://freetools.codered-engine.workers.dev/tools/chatgpt-visibility-checker", "https://freetools.codered-engine.workers.dev/tools/ai-readability-checker"],
  },
];
for (const item of TOOL_LINK_CONTRACT) {
  const label = `en/${item.slug}`;
  const article = ARTICLES.find((candidate) => candidate.lang === "en" && candidate.slug === item.slug);
  check(Boolean(article), `${label}: the article is missing from the catalogue`);
  if (!article) continue;
  check(article.updated === "2026-12-16", `${label}: updated date is not 2026-12-16`);
  const markdown = readFileSync(resolvePath(root, "content", "en", `${item.slug}.md`), "utf8");
  check(markdown.includes(`https://codered-dot.github.io/income-engine${item.path}`), `${label}: does not link ${item.path}`);
  check(markdown.includes("Check it yourself:"), `${label}: misses the check-it-yourself line`);
  for (const old of item.old) check(!markdown.includes(old), `${label}: still links the old Worker tool ${old}`);
  const html = resolve(articlePath(article)).body;
  check(html.includes(`href="https://codered-dot.github.io/income-engine${item.path}"`), `${label}: the rendered page misses ${item.path}`);
  check(html.includes('article:modified_time" content="2026-12-16"'), `${label}: the rendered page misses the modified date`);
  check(html.includes("Updated"), `${label}: the rendered page does not show the update date`);
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  const parsed = blocks.length ? JSON.parse(blocks[0][1]) : {};
  const articleNode = (parsed["@graph"] || [parsed]).find((node) => node["@type"] === "Article");
  check(articleNode?.dateModified?.startsWith("2026-12-16"), `${label}: JSON-LD dateModified is not 2026-12-16`);
}

const llms = resolve("/llms.txt").body;
for (const article of ARTICLES) {
  check(llms.includes(articleUrl(article)), `llms.txt misses ${articleUrl(article)}`);
}
for (const product of PRODUCTS) {
  check(llms.includes(product.url), `llms.txt misses product ${product.url}`);
}
for (const tool of FREE_TOOLS) {
  check(llms.includes(`${FREE_TOOLS_ORIGIN}${tool.path}`), `llms.txt misses free tool ${tool.path}`);
}
check((llms.match(/^- \[/gm) || []).length >= ARTICLES.length + PRODUCTS.length, "llms.txt has too few list entries");

const robots = resolve("/robots.txt").body;
check(/^User-agent: \*$/m.test(robots), "robots.txt misses the wildcard group");
check(/^Allow: \/$/m.test(robots), "robots.txt does not allow crawling");
check(/^User-agent: GPTBot$/m.test(robots), "robots.txt does not name GPTBot");
check(robots.includes(`Sitemap: ${SITE.origin}/sitemap.xml`), "robots.txt misses the sitemap line");

// Every link on every rendered page must resolve, not only article links.
for (const entry of sitemapEntries()) {
  const path = new URL(entry.loc).pathname;
  const html = resolve(path).body;
  for (const match of html.matchAll(/href="(\/[^"#?]*)"/g)) {
    const href = match[1];
    if (href.startsWith("/go/")) {
      check(Boolean(PARTNERS[href.slice(4)]), `${path}: affiliate link ${href} names no known partner`);
      continue;
    }
    // The sample report is written by the static export from the day's
    // measurement, so the Worker router has no route for it.
    if (href === "/sample-report/") continue;
    check(resolve(href).status === 200, `${path}: page links to ${href}, which does not resolve`);
  }

  // A page with an affiliate link must show the disclosure for its language.
  if (html.includes('href="/go/')) {
    const line = path.startsWith("/de") ? DISCLOSURE.de : DISCLOSURE.en;
    check(html.includes(line), `${path}: has an affiliate link but not the disclosure line`);
    check(html.includes('rel="sponsored nofollow'), `${path}: affiliate link is missing rel=sponsored`);
  }
}

// --- The offer on every post ---------------------------------------------
// Each post ends with one offer block: the scored audit, the price, the 24 hour
// delivery and the hire page. The body carries one offer link, never two.
for (const article of ARTICLES) {
  const label = `${article.lang}/${article.slug}`;
  const html = resolve(articlePath(article)).body;
  check(
    (html.match(/<aside class="audit-cta"/g) || []).length === 1,
    `${label}: the offer block must appear exactly once`,
  );
  const block = (html.match(/<aside class="audit-cta"[\s\S]*?<\/aside>/) || [""])[0];
  check(block.includes(`href="${HIRE_URL[article.lang]}"`), `${label}: the offer block does not link the hire page`);
  check(block.includes(article.lang === "de" ? "149 US-Dollar" : "$149"), `${label}: the offer block names no price`);
  check(block.includes(article.lang === "de" ? "24 Stunden" : "24 hours"), `${label}: the offer block names no delivery time`);
  const closing = html.indexOf("</article>");
  check(closing !== -1, `${label}: no article body element`);
  const offerAt = html.indexOf('<aside class="audit-cta"');
  check(offerAt > closing, `${label}: the offer block sits above the article body`);
  const body = html.slice(0, closing);
  const bodyLinks = body.match(/href="(?:https:\/\/hire\.codered-engine\.workers\.dev\/|\/audit(?:\/de)?\/?)"/g) || [];
  check(bodyLinks.length === 1, `${label}: ${bodyLinks.length} offer links in the body, expected 1`);
}

// --- The two offer pages ------------------------------------------------
// The two phrases chosen in research/2026-12-14-ai-search-offer-phrases.md.
const OFFER_PAGES = [
  { slug: "llms-txt-checker", minWords: 1200, from: "llms-txt-guide" },
  { slug: "aeo-audit", minWords: 1200, from: "how-to-check-ai-readability" },
];
for (const entry of OFFER_PAGES) {
  const article = ARTICLES.find((candidate) => candidate.lang === "en" && candidate.slug === entry.slug);
  check(Boolean(article), `en/${entry.slug}: the page is missing from the catalogue`);
  if (!article) continue;
  const markdown = readFileSync(resolvePath(root, "content", "en", `${entry.slug}.md`), "utf8");
  const count = words(markdown);
  check(count >= entry.minWords, `en/${entry.slug}: ${count} words, under the ${entry.minWords} word minimum for this page`);
  check(sitemapBody.includes(`<loc>${articleUrl(article)}</loc>`), `en/${entry.slug}: sitemap misses ${articleUrl(article)}`);
  check(resolve("/llms.txt").body.includes(articleUrl(article)), `en/${entry.slug}: llms.txt misses ${articleUrl(article)}`);
  check(resolve("/llms.txt").body.includes(HIRE_URL.en), `en/${entry.slug}: llms.txt misses the hire page`);
  const source = readFileSync(resolvePath(root, "content", "en", `${entry.from}.md`), "utf8");
  check(source.includes(`](/${entry.slug}/)`), `en/${entry.from}: does not link the new page /${entry.slug}/`);
}

// --- Self-containment -----------------------------------------------------
// The pack must build in an empty folder. Two levels up, an absolute workspace
// path, or a parent read in a build script means a file is missing from the
// pack, and the build would fail for the person who deploys it.
const outside = [];
for (const dir of ["src", "scripts", "test"]) {
  for (const name of readdirSync(resolvePath(root, dir), { recursive: true })) {
    if (!/\.(mjs|js)$/.test(String(name))) continue;
    // The sample report runs the audit engine from the repo root on purpose.
    if (String(name) === "measure-sample.mjs") continue;
    // This one measures the exported llms.txt, which is build output, not source.
    if (String(name) === "measure-llms.mjs") continue;
    const text = readFileSync(resolvePath(root, dir, String(name)), "utf8");
    if (/from\s+["']\.\.\/\.\.\//.test(text) || /\/workspace\//.test(text) || /resolve\([^)\n]*["']\.\.\//.test(text)) {
      outside.push(`${dir}/${name}`);
    }
  }
}
check(outside.length === 0, `files read outside the pack: ${outside.join(", ")}`);

// --- Report --------------------------------------------------------------
const byTopic = TOPICS.map((topic) => `${topic.slug}=${ARTICLES.filter((a) => a.topic === topic.slug).length}`);
notes.push(`articles: ${ARTICLES.length} (en ${ARTICLES.filter((a) => a.lang === "en").length}, de ${ARTICLES.filter((a) => a.lang === "de").length})`);
notes.push(`topics: ${byTopic.join(", ")}`);
notes.push(`products linked: ${coveredProducts.size}/${PRODUCTS.length}`);
notes.push(`sitemap URLs: ${sitemapEntries().length}`);

console.log(notes.map((line) => `INFO  ${line}`).join("\n"));

if (failures.length > 0) {
  console.error(`\nFAIL  ${failures.length} content gate check(s) failed:`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`\nPASS  content gate: ${ARTICLES.length} articles, ${PRODUCTS.length} product pages, no broken internal links.`);
}
