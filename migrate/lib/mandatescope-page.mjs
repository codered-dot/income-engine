/**
 * The MandateScope page: /mandatescope/.
 *
 * Reads mandatescope/site/index.html, injects the canonical URL for the
 * income-engine Pages origin, writes public/mandatescope/index.html, and adds
 * the page to the root sitemap, inventory and build report. The page is
 * self-contained: inline CSS, no scripts, no external requests.
 */

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export const MANDATESCOPE_PATH = "/mandatescope/";

const PLACEHOLDER_PATTERNS = [
  /https:\/\/API\//,
  /\{SITE\}/,
  /\{API\}/,
  /\{REPO\}/,
  /\{NPM\}/,
  /\{SPEC\}/,
];

export function renderMandatescopePage(source, { origin }) {
  const base = String(origin).replace(/\/+$/, "");
  const pageUrl = `${base}${MANDATESCOPE_PATH}`;
  let html = String(source);
  if (PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(html))) {
    throw new Error("MandateScope page still contains a placeholder.");
  }
  if (!html.includes(`<link rel="canonical" href="${pageUrl}">`)) {
    const head = `<link rel="canonical" href="${pageUrl}"><meta property="og:url" content="${pageUrl}"></head>`;
    html = html.replace("</head>", head);
  }
  return html;
}

export async function writeMandatescopePage({ outDir, origin, rootDir, today = new Date().toISOString().slice(0, 10) }) {
  const base = String(origin).replace(/\/+$/, "");
  if (!rootDir) throw new Error("writeMandatescopePage needs rootDir.");
  const sourceFile = join(rootDir, "mandatescope/site/index.html");
  const source = await readFile(sourceFile, "utf8");
  const html = renderMandatescopePage(source, { origin: base });

  const file = join(outDir, MANDATESCOPE_PATH, "index.html");
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, html);

  let sitemapAdded = false;
  const sitemapFile = join(outDir, "sitemap.xml");
  if (existsSync(sitemapFile)) {
    let xml = await readFile(sitemapFile, "utf8");
    if (!xml.includes(`<loc>${base}${MANDATESCOPE_PATH}</loc>`) && xml.includes("</urlset>")) {
      const entry = `  <url>\n    <loc>${base}${MANDATESCOPE_PATH}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`;
      xml = xml.replace("</urlset>", `${entry}\n</urlset>`);
      await writeFile(sitemapFile, xml);
      sitemapAdded = true;
    }
  }

  const invFile = join(outDir, "data/inventory.json");
  if (existsSync(invFile)) {
    const inv = JSON.parse(await readFile(invFile, "utf8"));
    inv.sections = inv.sections || {};
    inv.sections.mandatescope = 1;
    inv.pages = (inv.pages || 0) + 1;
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
      report.pages = (report.pages || 0) + 1;
      report.pagesWritten = (report.pagesWritten || 0) + 1;
      if (report.sitemaps) report.sitemaps.en = (report.sitemaps.en || 0) + (sitemapAdded ? 1 : 0);
      await writeFile(reportFile, JSON.stringify(report, null, 2) + "\n");
    }
  }

  return { sitemapAdded, file };
}
