#!/usr/bin/env node
// Static export of the blog for GitHub Pages.
//
// Every route the Worker answers from memory is written as a file: articles,
// topics, product pages, the two offer pages, the reports, the case studies,
// the digest, the feeds, the sitemaps, llms.txt, robots.txt and the PDFs. No
// server, no KV, no runtime fetch.
//
// Usage:
//   node scripts/export-static.mjs [output-dir]
//
// The output directory defaults to `static` inside blog/. The repo deploy
// passes `public/blog`. The base URL defaults to the GitHub Pages project path
// and can be changed with BLOG_STATIC_ORIGIN.

import { mkdirSync, readFileSync, readdirSync, writeFileSync, rmSync } from "node:fs";
import { dirname, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";
import { resolve, sitemapEntries } from "../src/pages.js";
import { SITE } from "../src/catalog.js";
import { FILES } from "../src/ownership.js";
import { PARTNERS, affiliateTarget } from "../src/affiliate.js";
import { caseCheckerPath, caseReportPath } from "../src/case-studies.js";
import { CASE_STUDIES } from "../src/case-studies.generated.js";
import { SAMPLE_PATH, SAMPLE_PDF_PATH } from "../src/sample-audit.js";
import { REPORT_PDF_PATH } from "../src/report-pdf.js";
import { DIGEST_RSS_PATH } from "../src/digest.js";
import { AUDIT_PATH_DE, AUDIT_PATH_EN } from "../src/audit.js";

const root = resolvePath(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = resolvePath(process.cwd(), process.argv[2] || resolvePath(root, "static"));
const BASE = (process.env.BLOG_STATIC_ORIGIN || "https://codered-dot.github.io/income-engine/blog").replace(/\/+$/, "");
const WORKER_ORIGIN = SITE.origin;
const AUDIT_PAGES = new Set([AUDIT_PATH_EN, AUDIT_PATH_DE]);

// The Worker-only hosts, mapped to the static page that does the same job.
// Longest path first, so /de/ and /sample/ are not caught by the root rule.
const HOST_MAP = [
  ["https://hire.codered-engine.workers.dev/de/", `${BASE}/audit/de/`],
  ["https://hire.codered-engine.workers.dev/sample/", `${BASE}/audit/sample/`],
  ["https://hire.codered-engine.workers.dev/", `${BASE}/audit/`],
  ["https://audit-api.codered-engine.workers.dev/pricing/de", `${BASE}/audit/de/`],
  ["https://audit-api.codered-engine.workers.dev/pricing", `${BASE}/audit/`],
  ["https://audit-api.codered-engine.workers.dev/proof/de", `${BASE}/case-studies/`],
  ["https://audit-api.codered-engine.workers.dev/proof", `${BASE}/case-studies/`],
  // The Worker health endpoint has no equivalent without a server: it becomes
  // one static JSON snapshot with the same fields.
  [`${WORKER_ORIGIN}/health`, `${BASE}/health.json`],
  [WORKER_ORIGIN, BASE],
];

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const BASE_MATCH = new RegExp(`${escapeRegExp(BASE)}(/[^\\s"'<>)\\]\\\\]*)?`, "g");
const FILE_EXT = /\.(html|txt|xml|pdf|json|ico|png|svg|js|css|webmanifest)$/i;

function normalizeStatic(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  if (!parsed.href.startsWith(BASE)) return url;
  let path = parsed.pathname;
  if (!FILE_EXT.test(path) && !path.endsWith("/")) path += "/";
  return `${parsed.origin}${path}${parsed.search}${parsed.hash}`;
}

function replaceHosts(text) {
  let out = text;
  for (const [from, to] of HOST_MAP) out = out.split(from).join(to);
  // Link text that names a Worker page. The href is already the static page, so
  // the visible words must match it instead of showing a host that will go away.
  out = out
    .split("audit-api.codered-engine.workers.dev/pricing/de")
    .join("the audit page")
    .split("audit-api.codered-engine.workers.dev/pricing")
    .join("the audit page")
    .split("blog.codered-engine.workers.dev")
    .join("codered-dot.github.io/income-engine/blog");
  return out;
}

function rewriteText(text) {
  return replaceHosts(text).replace(BASE_MATCH, (match) => normalizeStatic(match));
}

// The click path: the free checker sends ?site=<domain>. The static page reads
// it here, prints it above the button, and puts it in the Stripe link as
// client_reference_id. No cookie, no storage, no network call.
// No backslash escapes in this string: a template literal drops them, and a
// half-broken script is worse than no script. The host check uses split() and a
// label pattern with no dot in it.
const SITE_SCRIPT = `<script>
(function () {
  var raw = new URLSearchParams(location.search).get("site");
  if (!raw) return;
  var probe = raw.indexOf("://") > -1 ? raw : "https://" + raw;
  var host = "";
  try {
    host = new URL(probe).hostname;
  } catch (error) {
    return;
  }
  host = host.toLowerCase().replace(/[.]$/, "");
  var labels = host.split(".");
  if (labels.length < 2 || host.length > 120) return;
  for (var i = 0; i < labels.length; i++) {
    if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(labels[i])) return;
  }
  var buy = document.querySelector('a[href^="https://buy.stripe.com/"]');
  if (buy) {
    var url = new URL(buy.href);
    url.searchParams.set("client_reference_id", host);
    buy.href = url.href;
  }
  var box = document.querySelector(".buy");
  if (box && !document.querySelector(".buy-site")) {
    var line = document.createElement("p");
    line.className = "buy-site";
    line.textContent = (document.documentElement.lang === "de" ? "Audit für " : "Audit for ") + host;
    box.insertBefore(line, box.firstChild);
  }
})();
</script>`;

function rewriteHtml(html, path) {
  let out = replaceHosts(html);

  // A partner hop becomes a plain link to the partner, with the referral tag
  // the Worker used to add. The rel="sponsored nofollow" is already in the markup.
  out = out.replace(/href="\/go\/([a-z0-9-]+)"/g, (match, slug) => {
    const partner = PARTNERS[slug];
    return partner ? `href="${affiliateTarget(partner)}"` : match;
  });

  // Root-relative links and assets get the project path.
  out = out.replace(/(href|src)="(\/[^"]*)"/g, (match, attr, value) => `${attr}="${BASE}${value}"`);
  out = out.replace(BASE_MATCH, (match) => normalizeStatic(match));

  if (AUDIT_PAGES.has(path)) {
    // The page is the offer, so its own hire block is a self-link.
    out = out.replace(/<section class="hire-block" data-offer="audit">[\s\S]*?<\/section>\n?/, "");
    out = out.replace("</body>", `${SITE_SCRIPT}\n</body>`);
  }
  return out;
}

function fileFor(path) {
  if (path === "/") return "index.html";
  const clean = path.replace(/\/+$/, "");
  if (FILE_EXT.test(clean)) return clean.slice(1);
  return `${clean.slice(1)}/index.html`;
}

function writeFile(relPath, body) {
  const target = resolvePath(OUT, relPath);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, body);
}

const paths = new Set(sitemapEntries().map((entry) => new URL(entry.loc).pathname));
for (const extra of [
  "/sitemap.xml",
  "/sitemap-en.xml",
  "/sitemap-de.xml",
  "/rss.xml",
  "/de/rss.xml",
  DIGEST_RSS_PATH,
  "/llms.txt",
  "/robots.txt",
  "/ai.txt",
  SAMPLE_PATH,
  SAMPLE_PDF_PATH,
  REPORT_PDF_PATH,
]) {
  paths.add(extra);
}
for (const study of CASE_STUDIES) {
  paths.add(caseReportPath(study));
  paths.add(caseCheckerPath(study));
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

let written = 0;
const failures = [];
for (const path of [...paths].sort()) {
  const response = resolve(path);
  if (!response || response.status !== 200) {
    failures.push(`${path} answered ${response ? response.status : "nothing"}`);
    continue;
  }
  const type = response.type || "application/octet-stream";
  let body = response.body;
  if (type.includes("text/html")) body = rewriteHtml(String(body), path);
  else if (type.includes("xml") || type.includes("text/plain")) body = rewriteText(String(body));
  // JSON (the case-study evidence) and PDFs stay byte for byte: their hashes
  // are printed on the pages and must not move.
  writeFile(fileFor(path), body);
  written += 1;
}

// The key file and the Google verification file answer from one map, outside
// the router. They are plain files here.
for (const [name, body] of Object.entries(FILES)) {
  writeFile(name, body);
  written += 1;
}

// /health answers from the Worker's counters. Here it is a fixed snapshot of
// the same fields, written at export time.
writeFile("health.json", String(resolve("/health").body));
written += 1;

// The affiliate data as static files. No counters run without a server, so the
// placements are plain links and the counts are a stated snapshot.
const placements = Object.entries(PARTNERS).map(([slug, partner]) => ({
  slug,
  name: partner.name,
  url: affiliateTarget(partner),
  target: partner.target,
  tag: partner.tag || null,
}));
writeFile(
  "affiliate/links.json",
  `${JSON.stringify(
    {
      generated_at: new Date().toISOString(),
      source: "blog/affiliate/links.json",
      note: "Plain partner links with the referral tag the Worker used to add. The static pages link these URLs directly.",
      placements,
    },
    null,
    2,
  )}\n`,
);
writeFile(
  "affiliate/counters.json",
  `${JSON.stringify(
    {
      generated_at: new Date().toISOString(),
      note: "Static snapshot. The GitHub Pages build has no server, so no link click is counted. The Worker counted one key per partner per day in KV.",
      counts: {},
    },
    null,
    2,
  )}\n`,
);

// A short readme inside the tree, so the folder explains itself on Pages.
writeFile(
  "README.txt",
  `CodeRed Engineering blog, static build.\n\nGenerated from the blog pack by scripts/export-static.mjs.\nBase URL: ${BASE}/\nDo not edit these files by hand. Edit blog/content and blog/src, then run the export again.\n`,
);

if (failures.length > 0) {
  console.error(`export failed for ${failures.length} path(s):`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exitCode = 1;
}
function countFiles(dir) {
  let count = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) count += countFiles(resolvePath(dir, entry.name));
    else count += 1;
  }
  return count;
}
console.log(`exported ${countFiles(OUT)} files to ${OUT} (${written} from routes)`);
console.log(`base URL: ${BASE}/`);
console.log(`sitemap: ${BASE}/sitemap.xml`);
