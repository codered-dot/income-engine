#!/usr/bin/env node
// Live check of the deployed blog. Read-only: fetch, parse, report.
//   1. every URL in /sitemap.xml returns 200 and its canonical matches
//   2. /rss.xml and /de/rss.xml are well-formed and complete
//   3. /llms.txt lists all 40 articles and every product page
//   4. every product link in the corpus resolves
//   5. robots.txt allows AI crawlers and points to the sitemap

import { ARTICLES, PRODUCTS, SITE, articleUrl, articlesByLang } from "../src/catalog.js";
import { REPORT_API, summarizeReport } from "../src/report.js";
import { STATE_REPORT } from "../src/state-report.generated.js";
import { STATE_REPORT_DATASET, STATE_REPORT_PATHS, stateFigures } from "../src/state-report.js";

const base = (process.env.BLOG_BASE_URL || SITE.origin).replace(/\/+$/, "");
const results = [];

function record(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

async function get(path) {
  const res = await fetch(`${base}${path}`, {
    headers: { "user-agent": "codered-blog-verify/1.0", "cache-control": "no-cache" },
    redirect: "follow",
  });
  return res;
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

function parseLocs(xml) {
  return [...String(xml).matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((match) => match[1].replace(/&amp;/g, "&"));
}

async function main() {
  console.log(`Verifying ${base}\n`);

  const health = await get("/health");
  const healthBody = await health.json().catch(() => null);
  record(
    "/health answers",
    health.status === 200 && healthBody?.ok === true && healthBody?.articles === ARTICLES.length,
    healthBody?.service ? `${healthBody.service}, ${healthBody.articles} articles` : `HTTP ${health.status}`,
  );

  const sitemap = await get("/sitemap.xml");
  const sitemapXml = await sitemap.text();
  const locs = parseLocs(sitemapXml);
  const wellFormed = isWellFormedXml(sitemapXml);
  record("sitemap is well-formed XML", sitemap.status === 200 && wellFormed.ok, wellFormed.ok ? `${locs.length} URLs` : wellFormed.reason);
  record(
    "sitemap covers every article and both homes",
    locs.length >= ARTICLES.length + 3 && ARTICLES.every((a) => locs.includes(articleUrl(a))),
    `${locs.length} URLs, ${ARTICLES.length} articles listed`,
  );

  const sitemapFailures = [];
  const canonicalFailures = [];
  for (const loc of locs) {
    let res;
    try {
      res = await fetch(loc, { headers: { "user-agent": "codered-blog-verify/1.0", "cache-control": "no-cache" }, redirect: "follow" });
    } catch (error) {
      sitemapFailures.push(`${loc} (${error.message})`);
      continue;
    }
    if (res.status !== 200) {
      sitemapFailures.push(`${loc} (HTTP ${res.status})`);
      continue;
    }
    const html = await res.text();
    const canonical = (html.match(/<link rel="canonical" href="([^"]+)">/) || [])[1];
    if (canonical !== loc) canonicalFailures.push(`${loc} -> ${canonical || "missing"}`);
  }
  record("every sitemap URL returns 200", sitemapFailures.length === 0, sitemapFailures.length ? sitemapFailures.slice(0, 5).join(", ") : `${locs.length}/${locs.length}`);
  record("every sitemap URL has its own canonical", canonicalFailures.length === 0, canonicalFailures.length ? canonicalFailures.slice(0, 5).join(", ") : `${locs.length} canonicals`);

  for (const [path, lang] of [["/rss.xml", "en"], ["/de/rss.xml", "de"]]) {
    const count = articlesByLang(lang).length + 2;
    const res = await get(path);
    const xml = await res.text();
    const parsed = isWellFormedXml(xml);
    const items = (xml.match(/<item>/g) || []).length;
    const hasChannel = /<rss version="2\.0"/.test(xml) && /<channel>/.test(xml);
    const urlsOk = articlesByLang(lang).every((a) => xml.includes(`<link>${articleUrl(a)}</link>`));
    const datesOk = [...xml.matchAll(/<pubDate>([^<]+)<\/pubDate>/g)].every(([, date]) => !Number.isNaN(Date.parse(date)));
    record(
      `${path} parses and lists all ${count} ${lang} articles`,
      res.status === 200 && parsed.ok && hasChannel && items === count && urlsOk && datesOk,
      parsed.ok ? `${items} items` : parsed.reason,
    );
  }

  const llmsRes = await get("/llms.txt");
  const llms = await llmsRes.text();
  const missingArticles = ARTICLES.filter((a) => !llms.includes(articleUrl(a))).map((a) => a.slug);
  const missingProducts = PRODUCTS.filter((p) => !llms.includes(p.url)).map((p) => p.key);
  record(
    `/llms.txt is plain text and lists all ${ARTICLES.length} articles`,
    llmsRes.status === 200 && (llmsRes.headers.get("content-type") || "").startsWith("text/plain") && missingArticles.length === 0,
    missingArticles.length ? `missing: ${missingArticles.slice(0, 4).join(", ")}` : `${ARTICLES.length} articles`,
  );
  record(
    "/llms.txt lists every product page",
    missingProducts.length === 0,
    missingProducts.length ? `missing: ${missingProducts.join(", ")}` : `${PRODUCTS.length} product pages`,
  );

  const productFailures = [];
  const authNotes = [];
  for (const product of PRODUCTS) {
    for (const url of new Set([product.url, product.urlDe].filter(Boolean))) {
      try {
        // The MCP endpoint is a JSON-RPC transport: GET is not a page, so send
        // the initialize request every MCP client sends. It answers without a
        // key with an auth error, which still proves the endpoint is live.
        const res = product.key === "mcp-server"
          ? await fetch(url, {
              method: "POST",
              headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "user-agent": "codered-blog-verify/1.0" },
              body: JSON.stringify({
                jsonrpc: "2.0",
                id: 1,
                method: "initialize",
                params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "blog-verify", version: "1.0" } },
              }),
              redirect: "follow",
            })
          : await fetch(url, { headers: { "user-agent": "codered-blog-verify/1.0" }, redirect: "follow" });
        if (res.status !== 200) {
          productFailures.push(`${product.key} ${url} (HTTP ${res.status})`);
        } else {
          if (product.key === "mcp-server") authNotes.push("MCP transport answers, Apify key required");
          await res.body?.cancel();
        }
      } catch (error) {
        productFailures.push(`${product.key} ${url} (${error.message})`);
      }
    }
  }
  record(
    "every product link in the corpus resolves",
    productFailures.length === 0,
    productFailures.length ? productFailures.slice(0, 5).join(", ") : `${PRODUCTS.length} product pages${authNotes.length ? `, ${authNotes.join("; ")}` : ""}`,
  );

  const robotsRes = await get("/robots.txt");
  const robots = await robotsRes.text();
  const named = ["GPTBot", "ClaudeBot", "PerplexityBot", "CCBot", "Google-Extended"].every((agent) =>
    robots.includes(`User-agent: ${agent}`),
  );
  record(
    "robots.txt allows AI crawlers and names the sitemap",
    robotsRes.status === 200 && named && /^Allow: \/$/m.test(robots) && robots.includes(`Sitemap: ${base}/sitemap.xml`),
    robots.split("\n").find((line) => line.startsWith("Sitemap:")) || "no sitemap line",
  );

  const article = await get("/");
  record(
    "home is HTML and carries the blog title",
    article.status === 200 && (article.headers.get("content-type") || "").includes("text/html") && (await article.text()).includes("<h1"),
  );

  const hubRes = await get("/ai-readiness");
  const hub = await hubRes.text();
  const cluster = ARTICLES.filter((a) => a.cluster);
  const missingCluster = cluster.filter((a) => !hub.includes(`href="${articleUrl(a).replace(base, "")}"`));
  record(
    "/ai-readiness lists every cluster article and the index",
    hubRes.status === 200 &&
      missingCluster.length === 0 &&
      hub.includes("https://aiindex.codered-engine.workers.dev/") &&
      hub.includes("https://tools.codered-engine.workers.dev/"),
    missingCluster.length ? `missing: ${missingCluster.slice(0, 4).map((a) => a.slug).join(", ")}` : `${cluster.length} articles, tools and index`,
  );

  // The living report must print what the API says now, not what it said at
  // build time. Compare every figure on the page with a fresh API read.
  let liveSummary = null;
  try {
    const api = await fetch(REPORT_API, { headers: { "user-agent": "codered-blog-verify/1.0", "cache-control": "no-cache" } });
    liveSummary = summarizeReport(await api.json());
  } catch (error) {
    record("the index API answers", false, error && error.message ? error.message : String(error));
  }
  if (liveSummary) {
    record("the index API answers", true, `${liveSummary.counts.listed} listed, taken ${liveSummary.asOf}`);
    for (const [path, label] of [["/ai-readiness-report", "English"], ["/de/ai-readiness-report", "German"]]) {
      const res = await get(path);
      const html = await res.text();
      const figure = (name) => (html.match(new RegExp(`data-figure="${name}">([^<]+)<`)) || [])[1];
      const expected = [
        ["scored", liveSummary.counts.scored],
        ["blocked", liveSummary.counts.blocked],
        ["unreachable", liveSummary.counts.unreachable],
        ["median", liveSummary.median],
        ...liveSummary.bands.map((band) => [`band-${band.key}`, band.count]),
        [`check-${liveSummary.checks[0].name}`, liveSummary.checks[0].failing],
      ];
      const wrong = expected.filter(([name, value]) => figure(name) !== String(value));
      record(
        `${label} report matches the live API`,
        res.status === 200 && wrong.length === 0 && res.headers.get("x-report-asof") === liveSummary.asOf,
        wrong.length ? wrong.map(([name, value]) => `${name}: page ${figure(name)}, API ${value}`).join("; ") : `${expected.length} figures, as of ${res.headers.get("x-report-asof")}`,
      );
    }
  }

  // The December 2026 report is a fixed snapshot. The live page must carry the
  // figures and the date of the snapshot that was deployed, not the live API.
  for (const [path, lang] of [[STATE_REPORT_PATHS[0], "en"], [STATE_REPORT_PATHS[1], "de"]]) {
    const res = await get(path);
    const html = await res.text();
    const figures = Object.entries(stateFigures(STATE_REPORT, lang));
    const wrong = figures.filter(([name, value]) => !html.includes(`data-figure="${name}">${value}<`));
    const missingSites = STATE_REPORT.top.filter((site) => !html.includes(site.domain)).map((site) => site.domain);
    const undated = html
      .split("<section")
      .slice(1)
      .filter((section) => section.includes("data-figure=") && !section.includes(`<time datetime="${STATE_REPORT.asOf}">`)).length;
    record(
      `${path} matches the December snapshot`,
      res.status === 200 && wrong.length === 0 && missingSites.length === 0 && res.headers.get("x-state-report-asof") === STATE_REPORT.asOf,
      wrong.length
        ? wrong.slice(0, 4).map(([name, value]) => `${name}: expected ${value}`).join("; ")
        : `${figures.length} figures, 20 sites, as of ${res.headers.get("x-state-report-asof")}`,
    );
    record(
      `${path} has seven charts and dates every figure`,
      (html.match(/<svg[\s>]/g) || []).length === 7 &&
        undated === 0 &&
        html.includes(STATE_REPORT_DATASET) &&
        !/\bNaN\b|\bundefined\b|\bnull\s*%|>\s*null\s*</.test(html),
      `${(html.match(/<svg[\s>]/g) || []).length} charts, ${undated} undated sections`,
    );
  }

  const stateSitemapRes = await get("/sitemap.xml");
  const stateSitemap = await stateSitemapRes.text();
  const sitemapMissing = STATE_REPORT_PATHS.filter((path) => !stateSitemap.includes(`${base}${path}`));
  record("the December report is in the sitemap", stateSitemapRes.status === 200 && sitemapMissing.length === 0, sitemapMissing.join(", ") || "2 URLs");
  const stateFeedEn = await (await get("/rss.xml")).text();
  const stateFeedDe = await (await get("/de/rss.xml")).text();
  const stateLlms = await (await get("/llms.txt")).text();
  record(
    "the December report is in both feeds and llms.txt",
    stateFeedEn.includes(`${base}${STATE_REPORT_PATHS[0]}`) &&
      stateFeedDe.includes(`${base}${STATE_REPORT_PATHS[1]}`) &&
      STATE_REPORT_PATHS.every((path) => stateLlms.includes(`${base}${path}`)) &&
      stateLlms.includes(STATE_REPORT_DATASET),
  );
  const reportEn = await (await get("/ai-readiness-report")).text();
  const reportDe = await (await get("/de/ai-readiness-report")).text();
  record(
    "both living reports link the December report",
    reportEn.includes(`href="${STATE_REPORT_PATHS[0]}"`) && reportDe.includes(`href="${STATE_REPORT_PATHS[1]}"`),
  );

  const failed = results.filter((item) => !item.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
  if (failed.length) {
    console.log("Failed:");
    for (const item of failed) console.log(`  - ${item.name}${item.detail ? `: ${item.detail}` : ""}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`verify failed: ${error && error.message ? error.message : error}`);
  process.exitCode = 1;
});
