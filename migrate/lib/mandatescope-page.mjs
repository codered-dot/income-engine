/**
 * The MandateScope pages: /mandatescope/ and
 * /mandatescope/ai-agent-purchase-dispute/.
 *
 * Reads the source HTML from mandatescope/site/, fills the canonical origin,
 * writes both pages into public/, adds them to the root sitemap, inventory and
 * build report, and lists them in llms.txt for answer engines. The pages are
 * self-contained: inline CSS, no scripts except JSON-LD, no external requests.
 */

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export const MANDATESCOPE_PATH = "/mandatescope/";
export const MANDATESCOPE_ANSWER_PATH = "/mandatescope/ai-agent-purchase-dispute/";

export const MANDATESCOPE_PAGES = [
  { sitePath: MANDATESCOPE_PATH, source: "mandatescope/site/index.html" },
  { sitePath: MANDATESCOPE_ANSWER_PATH, source: "mandatescope/site/ai-agent-purchase-dispute/index.html" },
];

const PLACEHOLDER_PATTERNS = [
  /https:\/\/API\//,
  /\{SITE\}/,
  /\{API\}/,
  /\{REPO\}/,
  /\{NPM\}/,
  /\{SPEC\}/,
];

export function renderMandatescopePage(source, { origin, sitePath = MANDATESCOPE_PATH }) {
  const base = String(origin).replace(/\/+$/, "");
  const pageUrl = `${base}${sitePath}`;
  let html = String(source).split("__ORIGIN__").join(base);
  if (html.includes("__ORIGIN__")) {
    throw new Error(`MandateScope page ${sitePath} still contains the origin token.`);
  }
  if (PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(html))) {
    throw new Error(`MandateScope page ${sitePath} still contains a placeholder.`);
  }
  if (!html.includes(`<link rel="canonical" href="${pageUrl}">`)) {
    const head = `<link rel="canonical" href="${pageUrl}"><meta property="og:url" content="${pageUrl}"></head>`;
    html = html.replace("</head>", head);
  }
  return html;
}

/** Add the MandateScope pages to llms.txt so answer engines see them. */
async function listInLlms(outDir, base) {
  const llmsFile = join(outDir, "llms.txt");
  if (!existsSync(llmsFile)) return false;
  let txt = await readFile(llmsFile, "utf8");
  if (txt.includes(`${base}${MANDATESCOPE_ANSWER_PATH}`)) return false;
  const section = [
    "## MandateScope: AI-agent purchase disputes",
    "",
    `- [MandateScope — Prove what the human allowed](${base}${MANDATESCOPE_PATH}): Open evidence standard MS/1, deterministic scope verifier, policy MS-POLICY-1 and anonymised precedent register for AI-agent purchase disputes. MIT, Node 20+, no model in the decision path. Hosted API not open; self-host free.`,
    `- [Who pays when an AI agent buys the wrong thing?](${base}${MANDATESCOPE_ANSWER_PATH}): Direct answer under MS-POLICY-1: inside the mandate the principal bears the amount; outside it the merchant bears it; above a cap the amount splits at the cap; without a valid approval the merchant bears it; incomplete or tampered evidence goes to human review. Six-rule table, worked cap-split example, FAQ and one-minute quickstart.`,
    "- [MS/1 specification](https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md): Normative text for signed envelopes, canonical JSON, evaluation and dispute review.",
    "- [MandateScope v1.0.0 release](https://github.com/codered-dot/income-engine/releases/tag/v1.0.0): Run the engine from the release tag: git clone --depth 1 --branch v1.0.0 https://github.com/codered-dot/income-engine.git mandatescope-v1, then node mandatescope-v1/mandatescope/src/cli.js demo.",
    "",
  ].join("\n");
  const marker = "\n## Reports";
  txt = txt.includes(marker) ? txt.replace(marker, `\n${section}${marker}`) : `${txt.replace(/\s*$/, "\n")}\n${section}`;
  await writeFile(llmsFile, txt);
  return true;
}

export async function writeMandatescopePage({ outDir, origin, rootDir, today = new Date().toISOString().slice(0, 10) }) {
  const base = String(origin).replace(/\/+$/, "");
  if (!rootDir) throw new Error("writeMandatescopePage needs rootDir.");

  const sitemapFile = join(outDir, "sitemap.xml");
  let sitemapAdded = 0;
  let sitemapXml = existsSync(sitemapFile) ? await readFile(sitemapFile, "utf8") : null;

  for (const page of MANDATESCOPE_PAGES) {
    const source = await readFile(join(rootDir, page.source), "utf8");
    const html = renderMandatescopePage(source, { origin: base, sitePath: page.sitePath });
    const file = join(outDir, page.sitePath, "index.html");
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, html);

    if (sitemapXml && !sitemapXml.includes(`<loc>${base}${page.sitePath}</loc>`) && sitemapXml.includes("</urlset>")) {
      const entry = `  <url>\n    <loc>${base}${page.sitePath}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`;
      sitemapXml = sitemapXml.replace("</urlset>", `${entry}\n</urlset>`);
      sitemapAdded++;
    }
  }
  if (sitemapXml) await writeFile(sitemapFile, sitemapXml);

  const invFile = join(outDir, "data/inventory.json");
  if (existsSync(invFile)) {
    const inv = JSON.parse(await readFile(invFile, "utf8"));
    inv.sections = inv.sections || {};
    inv.sections.mandatescope = MANDATESCOPE_PAGES.length;
    inv.pages = (inv.pages || 0) + MANDATESCOPE_PAGES.length;
    inv.generatedAt = new Date().toISOString();
    await writeFile(invFile, JSON.stringify(inv, null, 2) + "\n");
    const siteFile = join(outDir, "data/site.json");
    if (existsSync(siteFile)) {
      const site = JSON.parse(await readFile(siteFile, "utf8"));
      site.generatedAt = inv.generatedAt;
      site.sections = { ...inv.sections };
      site.pages = inv.pages;
      site.articles = { ...inv.articles };
      await writeFile(siteFile, JSON.stringify(site, null, 2) + "\n");
    }
  }

  if (rootDir) {
    const reportFile = join(rootDir, "migrate/build-report.json");
    if (existsSync(reportFile)) {
      const report = JSON.parse(await readFile(reportFile, "utf8"));
      report.pages = (report.pages || 0) + MANDATESCOPE_PAGES.length;
      report.pagesWritten = (report.pagesWritten || 0) + MANDATESCOPE_PAGES.length;
      if (report.sitemaps) report.sitemaps.en = (report.sitemaps.en || 0) + sitemapAdded;
      await writeFile(reportFile, JSON.stringify(report, null, 2) + "\n");
    }
  }

  const llmsListed = await listInLlms(outDir, base);

  return {
    sitemapAdded,
    llmsListed,
    file: join(outDir, MANDATESCOPE_PATH, "index.html"),
    answerFile: join(outDir, MANDATESCOPE_ANSWER_PATH, "index.html"),
  };
}
