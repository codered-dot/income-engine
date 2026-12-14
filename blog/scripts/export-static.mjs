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

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, rmSync } from "node:fs";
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
import { VIDEO_FEED_PATH } from "../src/video-catalog.js";
import { renderSampleReport } from "./sample-report-page.mjs";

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
// The video files are real files too: without their extensions here the rewrite
// would add a trailing slash and every MP4, VTT and JPG link would answer 404.
const FILE_EXT = /\.(html|txt|xml|pdf|json|ico|png|svg|js|css|webmanifest|mp4|webm|m4a|mp3|vtt|jpg|jpeg|webp|avif|woff2)$/i;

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

// The checker is the one page a stranger will use. It runs in the page: no
// server, no sign-in, no request. The old tool lived on a Worker host that is
// gone, so the three links to it on this page point at this block instead.
const CHECKER_HTML = `<section class="chk" id="checker" aria-labelledby="chk-h">
<style>
.chk{border:1px solid var(--line);background:var(--panel);padding:1.1rem 1.25rem;margin:1.75rem 0}
.chk h2{margin:0 0 .35rem;font:600 1.15rem/1.3 ui-sans-serif,system-ui,sans-serif}
.chk p{margin:.35rem 0;font:400 .95rem/1.5 ui-sans-serif,system-ui,sans-serif;color:var(--muted)}
.chk label{display:block;margin:.8rem 0 .25rem;font:600 .85rem/1.4 ui-sans-serif,system-ui,sans-serif;color:var(--ink)}
.chk input,.chk textarea{width:100%;padding:.5rem .6rem;border:1px solid var(--line);background:#fff;color:var(--ink);font:400 .85rem/1.45 ui-monospace,SFMono-Regular,Menlo,monospace}
.chk button{margin-top:.8rem;padding:.55rem 1rem;border:1px solid var(--accent);background:var(--accent);color:#fff;font:600 .9rem/1.2 ui-sans-serif,system-ui,sans-serif;cursor:pointer}
.chk ul{list-style:none;padding:0;margin:.9rem 0 0;font:400 .92rem/1.5 ui-sans-serif,system-ui,sans-serif}
.chk li{padding:.3rem 0;border-top:1px solid var(--line)}
.chk .ok{color:#1b4d3e;font-weight:600}
.chk .no{color:#7a3b12;font-weight:600}
.chk .next{margin-top:.9rem;font-weight:600;color:var(--ink)}
</style>
<h2 id="chk-h">Check your llms.txt now</h2>
<p>Paste the text of your <code>llms.txt</code> below. The check runs in this page. No sign-in, no upload, no request leaves the browser.</p>
<label for="chk-site">Your site (optional)</label>
<input id="chk-site" type="text" inputmode="url" autocomplete="off" placeholder="example.com">
<label for="chk-text">The file, pasted</label>
<textarea id="chk-text" rows="9" spellcheck="false" placeholder="# Your project

> One line about what the project does.

## Docs
- [Guide](https://example.com/guide)"></textarea>
<button id="chk-run" type="button">Check the file</button>
<p id="chk-status" role="status" aria-live="polite"></p>
<ul id="chk-results"></ul>
<p class="next" id="chk-next" hidden></p>
</section>`;

// No backslash anywhere in this script: a template literal drops the escapes.
const CHECKER_SCRIPT = `<script>
(function () {
  var BASE = "https://codered-dot.github.io/income-engine/blog/";
  var run = document.getElementById("chk-run");
  if (!run) return;
  var box = document.getElementById("chk-text");
  var siteInput = document.getElementById("chk-site");
  var list = document.getElementById("chk-results");
  var status = document.getElementById("chk-status");
  var next = document.getElementById("chk-next");

  function hostOf() {
    var raw = siteInput.value.trim();
    if (!raw) return "";
    var probe = raw.indexOf("://") > -1 ? raw : "https://" + raw;
    var h;
    try { h = new URL(probe).hostname.toLowerCase(); } catch (e) { return ""; }
    if (h.slice(-1) === ".") h = h.slice(0, -1);
    var labels = h.split(".");
    if (labels.length < 2 || h.length > 120) return "";
    for (var i = 0; i < labels.length; i++) {
      if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(labels[i])) return "";
    }
    return h;
  }

  function linesOf(src) { return src.split("\\n").map(function (l) { return l.replace(/\\r$/, ""); }); }

  function linksOf(src) {
    var out = [];
    var at = 0;
    while (true) {
      var open = src.indexOf("](", at);
      if (open === -1) break;
      var close = src.indexOf(")", open + 2);
      if (close === -1) break;
      out.push(src.slice(open + 2, close).trim());
      at = close + 1;
    }
    return out;
  }

  function check(src) {
    var lines = linesOf(src);
    var first = "";
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].trim()) { first = lines[i].trim(); break; }
    }
    var hasH1 = first.slice(0, 2) === "# " && first.length > 2;
    var firstSection = -1;
    for (var j = 0; j < lines.length; j++) {
      if (lines[j].slice(0, 3) === "## ") { firstSection = j; break; }
    }
    var stop = firstSection === -1 ? lines.length : firstSection;
    var hasSummary = false;
    for (var k = 0; k < stop; k++) {
      if (lines[k].slice(0, 2) === "> " && lines[k].trim().length > 2) hasSummary = true;
    }
    var sections = 0;
    for (var s = 0; s < lines.length; s++) if (lines[s].slice(0, 3) === "## ") sections++;
    var links = linksOf(src);
    var relative = [];
    var seen = {};
    var doubles = [];
    for (var l = 0; l < links.length; l++) {
      var u = links[l];
      if (u.slice(0, 8) !== "https://") relative.push(u);
      if (seen[u]) doubles.push(u); else seen[u] = true;
    }
    var hasBom = src.length && src.charCodeAt(0) === 65279;
    var crlf = src.indexOf("\\r") > -1;
    return [
      { ok: hasH1, text: hasH1 ? "The first line is an H1 with the project name." : "The first line is not an H1. It must start with a hash and a space, then the project name." },
      { ok: hasSummary, text: hasSummary ? "A blockquote summary sits above the first section." : "No blockquote summary. Add one line that starts with a greater-than sign under the H1." },
      { ok: sections >= 2, text: sections >= 2 ? "The file has " + sections + " H2 sections." : "Only " + sections + " H2 sections. Group the links under at least two H2 headings." },
      { ok: links.length > 0, text: links.length > 0 ? "The file has " + links.length + " link(s)." : "No links found. A listener needs at least one pointer to a page." },
      { ok: links.length > 0 && relative.length === 0, text: relative.length === 0 ? "Every link is an absolute https URL." : relative.length + " link(s) are not absolute https: " + relative.slice(0, 3).join(", ") },
      { ok: doubles.length === 0, text: doubles.length === 0 ? "No duplicate link." : doubles.length + " duplicate link(s), first: " + doubles[0] },
      { ok: !hasBom && !crlf, text: !hasBom && !crlf ? "No byte order mark and no Windows line endings." : (hasBom ? "A byte order mark sits at the start of the file. Save it as plain UTF-8 without BOM." : "The file uses Windows line endings. Save it with LF.") }
    ];
  }

  function render(rows, dontCount) {
    list.innerHTML = "";
    var passed = 0;
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].ok) passed++;
      var li = document.createElement("li");
      var mark = document.createElement("span");
      mark.className = rows[i].ok ? "ok" : "no";
      mark.textContent = rows[i].ok ? "Pass " : "Fail ";
      li.appendChild(mark);
      li.appendChild(document.createTextNode(rows[i].text));
      list.appendChild(li);
    }
    return passed;
  }

  function showNext() {
    var h = hostOf();
    next.hidden = false;
    next.innerHTML = "";
    var a = document.createElement("a");
    a.href = BASE + "audit/" + (h ? "?site=" + encodeURIComponent(h) : "");
    a.textContent = h ? "Next step: start the $149 audit for " + h : "Next step: see what the $149 audit adds";
    next.appendChild(a);
  }

  run.addEventListener("click", function () {
    var src = box.value;
    if (!src.trim()) {
      list.innerHTML = "";
      status.textContent = "Paste the file first. On most sites the file is at /llms.txt.";
      next.hidden = true;
      return;
    }
    var rows = check(src);
    var passed = render(rows);
    status.textContent = passed + " of " + rows.length + " checks passed on the pasted text.";
    showNext();
  });

  siteInput.addEventListener("change", function () {
    if (!next.hidden) showNext();
  });
})();
</script>`;

// The Cloudflare account is gone, so every *.codered-engine.workers.dev host is
// dead. A link to one of those hosts now points at the closest live page on
// this blog: the matching article where one exists, the offer for the audit
// links, and the catalogue for the rest. No link leaves for a dead host.
const DEAD_LINK = /^https:\/\/([a-z0-9-]+)\.codered-engine\.workers\.dev(\/[^"#?]*)?/i;

// key: "<old host>:<old path>", value: [English target, German target]
const DEAD_TARGETS = {
  "freetools:/tools/llms-txt-checker": ["/llms-txt-checker/", "/de/llms-txt-brauche-ich/"],
  "freetools:/tools/robots-ai-checker": ["/how-to-check-ai-crawler-access/", "/de/ki-crawler-robots-txt/"],
  "freetools:/tools/json-ld-checker": ["/json-ld-validation-errors/", "/de/json-ld-fehler/"],
  "freetools:/tools/ai-readability-checker": ["/how-to-check-ai-readability/", "/de/ist-ihre-website-ki-lesbar/"],
  "freetools:/tools/sitemap-checker": ["/sitemap-hygiene/", "/de/sitemap-pruefen/"],
  "freetools:/tools/ai-sitemap-schema-checker": ["/sitemap-schema-ai-agents/", "/de/sitemap-schema-agenten/"],
  "freetools:/tools/sitemap-schema-checker": ["/sitemap-schema-ai-agents/", "/de/sitemap-schema-agenten/"],
  "freetools:/tools/security-headers-grader": ["/security-headers-explained/", "/de/security-header-setzen/"],
  "freetools:/tools/chatgpt-visibility-checker": ["/can-chatgpt-read-your-website/", "/de/kann-chatgpt-website-lesen/"],
  "freetools:/tools/ai-agent-task-checker": ["/can-an-agent-complete-a-task/", "/de/ki-agent-aufgabe-testen/"],
  "freetools:/tools/competitor-ai-compare": ["/website-audit-tools/", "/de/website-check-kostenlos/"],
  "freetools:/score": ["/ai-readiness/", "/de/ki-sichtbarkeit/"],
  "freetools:/llms.txt": ["/llms.txt", "/llms.txt"],
  "agentready:/llms.txt": ["/llms.txt", "/llms.txt"],
  "freetools:/ai-readiness-leaderboard": ["/ai-readiness-report/", "/de/ai-readiness-report/"],
  "tools:/scan": ["/check-page-ai-readability-60-seconds/", "/de/ist-ihre-website-ki-lesbar/"],
  "tools:/agent-readiness": ["/what-is-agent-readiness/", "/de/agent-readiness-pruefen/"],
  "tools:/llms-txt-generator": ["/llms-txt-guide/", "/de/llms-txt-erstellen/"],
  "tools:/mcp-checker": ["/test-your-mcp-server/", "/de/mcp-server-testen/"],
  "tools:/json-ld-generator": ["/json-ld-article-example/", "/de/article-schema-beispiel/"],
  "tools:/robots-txt-generator": ["/ai-crawler-access-checklist/", "/de/ki-crawler-robots-txt/"],
  "tools:/uptime-badge": ["/uptime-badge-guide/", "/de/uptime-ueberwachen/"],
  "tools:/security-headers": ["/security-headers-explained/", "/de/security-header-setzen/"],
  "tools:/sitemap-checker": ["/sitemap-hygiene/", "/de/sitemap-pruefen/"],
  "tools:/feed-preview": ["/rss-feed-hygiene/", "/de/website-ueberwachen/"],
  "tools:/json-ld-checker": ["/json-ld-validation-errors/", "/de/json-ld-fehler/"],
  "tools:/llms-txt-checker": ["/llms-txt-checker/", "/de/llms-txt-brauche-ich/"],
  "actorlanding:/en/agentready-audit": ["/audit/", "/audit/de/"],
  "actorlanding:/de/agentready-audit": ["/audit/", "/audit/de/"],
  "actorlanding:/en/site-health-audit": ["/site-health-audit-guide/", "/de/website-check-kostenlos/"],
  "actorlanding:/de/site-health-audit": ["/site-health-audit-guide/", "/de/website-check-kostenlos/"],
  "actorlanding:/en/policy-change-watch": ["/terms-of-service-change-monitor/", "/de/agb-aenderungen-ueberwachen/"],
  "actorlanding:/de/policy-change-watch": ["/terms-of-service-change-monitor/", "/de/agb-aenderungen-ueberwachen/"],
  "actorlanding:/en/website-uptime-monitor": ["/uptime-monitoring-guide/", "/de/uptime-ueberwachen/"],
  "actorlanding:/de/website-uptime-monitor": ["/uptime-monitoring-guide/", "/de/uptime-ueberwachen/"],
  "actorlanding:/en/sitemap-broken-link-checker": ["/broken-link-audit/", "/de/sitemap-pruefen/"],
  "actorlanding:/de/sitemap-broken-link-checker": ["/broken-link-audit/", "/de/sitemap-pruefen/"],
  "actorlanding:/en/seo-regression-watch": ["/seo-regression-monitor/", "/de/seo-regression-erkennen/"],
  "actorlanding:/de/seo-regression-watch": ["/seo-regression-monitor/", "/de/seo-regression-erkennen/"],
  "actorlanding:/en/feed-watch": ["/rss-feed-hygiene/", "/de/website-ueberwachen/"],
  "actorlanding:/de/feed-watch": ["/rss-feed-hygiene/", "/de/website-ueberwachen/"],
  "agentready-mcp:/mcp": ["/test-your-mcp-server/", "/de/mcp-server-testen/"],
  "data:/": ["/ai-readiness-api/", "/de/ki-readiness-index-api/"],
  "codered-watch:/": ["/website-change-monitoring/", "/de/website-ueberwachen/"],
  "audit-api:/": ["/audit-api-quickstart/", "/de/audit-api-nutzen/"],
  "agentready:/": ["/what-is-agent-readiness/", "/de/agent-readiness-pruefen/"],
  "aiindex:/": ["/ai-readiness/", "/de/ki-sichtbarkeit/"],
  "deadline-feed:/": ["/eu-tenders-api/", "/de/ki-readiness-index-api/"],
};

// Anything that is not in the table goes to the catalogue, which lists what the
// product was and what replaced it.
const DEAD_DEFAULT = ["/products/", "/de/website-check-kostenlos/"];

function mapDeadLink(url, lang) {
  const hit = url.match(DEAD_LINK);
  if (!hit) return null;
  const host = hit[1].toLowerCase();
  const raw = (hit[2] || "/").replace(/\/+$/, "");
  const path = raw === "" ? "/" : raw.split("/de/")[0] && raw.startsWith("/de/") ? raw.slice(3) : raw;
  const key = `${host}:${path.startsWith("/") ? path : "/" + path}`;
  const target = DEAD_TARGETS[key] || DEAD_TARGETS[`${host}:/`] || DEAD_DEFAULT;
  return BASE + target[lang];
}

function rewriteHtml(html, path) {
  let out = replaceHosts(html);

  // Dead Worker hosts: every href to one moves to a live page on this blog.
  const lang = path.startsWith("/de/") ? 1 : 0;
  out = out.replace(/href="(https:\/\/[^"]*codered-engine\.workers\.dev[^"]*)"/g, (match, url) => {
    const target = mapDeadLink(url, lang);
    return target ? `href="${target}"` : match;
  });

  // A partner hop becomes a plain link to the partner, with the referral tag
  // the Worker used to add. The rel="sponsored nofollow" is already in the markup.
  out = out.replace(/href="\/go\/([a-z0-9-]+)"/g, (match, slug) => {
    const partner = PARTNERS[slug];
    return partner ? `href="${affiliateTarget(partner)}"` : match;
  });

  // Root-relative links and assets get the project path.
  out = out.replace(/(href|src)="(\/[^"]*)"/g, (match, attr, value) => `${attr}="${BASE}${value}"`);
  out = out.replace(BASE_MATCH, (match) => normalizeStatic(match));

  // A dead host can also be written out as text, inside an anchor label or a
  // code block. The visible URL is corrected to the page the link now opens.
  out = out.replace(/(https?:\/\/)?((?:[a-z0-9-]+\.)?codered-engine\.workers\.dev(?:\/[^\s"'<>)]*)?)/gi, (match, scheme, url) => {
    const target = mapDeadLink(`https://${url}`, lang);
    if (!target) return match;
    return match.slice(0, match.length - url.length - (scheme ? scheme.length : 0)) + target.replace(/^https:\/\//, "");
  });

  if (path === "/llms-txt-checker/") {
    // The tool that this page describes no longer has a host. The page now runs
    // the check itself, so the links to it point at the block below.
    out = out.replace(/href="https:\/\/freetools\.codered-engine\.workers\.dev\/tools\/llms-txt-checker"/g, 'href="#checker"');
    out = out.replace(/(<h1[^>]*>[\s\S]*?<\/h1>)/, `$1\n${CHECKER_HTML}`);
    out = out.replace("</body>", `${CHECKER_SCRIPT}\n</body>`);
  }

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
  VIDEO_FEED_PATH,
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

// The delivered sample report: /sample-report/. The numbers come from a run made
// on the day of the build, by scripts/measure-sample.mjs, not from an old file.
const SAMPLE_REPORT_PATH = "/sample-report/";
{
  const sampleFile = resolvePath(root, "../report/sample/netlify.com-2026-12-14.json");
  if (existsSync(sampleFile)) {
    const report = JSON.parse(readFileSync(sampleFile, "utf8"));
    writeFile(fileFor(SAMPLE_REPORT_PATH), renderSampleReport(report, BASE));
    const smFile = fileFor("/sitemap.xml");
    const smAbs = resolvePath(OUT, smFile);
    if (existsSync(smAbs)) {
      const sm = readFileSync(smAbs, "utf8");
      if (!sm.includes("/sample-report/")) {
        const lastmod = new Date(report.fetchedAt || Date.now()).toISOString().slice(0, 10);
        const entry = `  <url>\n    <loc>${BASE}/sample-report/</loc>\n    <lastmod>${lastmod}</lastmod>\n  </url>\n`;
        writeFile(smFile, sm.replace("</urlset>", entry + "</urlset>"));
      }
    }
  }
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

// The video files are not routes. They sit in blog/public/video/<slug>/ and the
// export copies that folder into the site tree at /video/<slug>/, so the page
// and the RSS enclosure point at a real file on the same host.
const videoPublic = resolvePath(root, "public", "video");
function copyTree(from, to) {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const source = resolvePath(from, entry.name);
    const target = resolvePath(to, entry.name);
    if (entry.isDirectory()) copyTree(source, target);
    else copyFileSync(source, target);
  }
}
let videoFiles = 0;
if (existsSync(videoPublic)) {
  copyTree(videoPublic, resolvePath(OUT, "video"));
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).reduce((sum, entry) => sum + (entry.isDirectory() ? walk(resolvePath(dir, entry.name)) : 1), 0);
  videoFiles = walk(videoPublic);
  console.log(`copied ${videoFiles} video file(s) from blog/public/video to ${resolvePath(OUT, "video")}`);
}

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
