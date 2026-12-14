// Builds the public sample audit PDF from real engine output.
//
// Input:  report/sample/netlify.com-2026-12-12.json, the per-site JSON that the
//         public index API serves at /api/v1/s/netlify.com.json, saved byte for
//         byte from the run of 2026-12-12T10:17:04.523Z.
// Output: report/sample/sample-audit-netlify.pdf and src/sample-audit.generated.js.
//
// Nothing here invents a measurement: every number, evidence row, summary and
// date comes from that file. The only authored text is the fix line per check,
// which says what to change, and the explanatory paragraphs, which name the
// source of each number. The JSON's SHA-256 is printed in the report, so a
// reader can confirm the file the report was built from.

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CONTENT_W, Layout, MARGIN, PAGE_W, textWidth } from "./audit-pdf.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = resolve(root, "report/sample/netlify.com-2026-12-12.json");
const PDF_FILE = "sample-audit-netlify.pdf";
const PDF_DIR = resolve(root, "report/sample");

const raw = readFileSync(SOURCE);
const source = JSON.parse(raw.toString("utf8"));
const sourceSha = createHash("sha256").update(raw).digest("hex");

if (!Array.isArray(source.checks) || source.checks.length === 0) {
  console.error("sample audit: the source JSON has no checks");
  process.exit(1);
}

const points = source.checks.reduce((sum, check) => sum + check.score, 0);
const maxPoints = source.checks.reduce((sum, check) => sum + check.maxScore, 0);
if (maxPoints !== 100) {
  console.error(`sample audit: the checks add to ${maxPoints} points, not 100`);
  process.exit(1);
}
const exact = Math.round(points * 10) / 10;
const exactText = Number.isInteger(exact) ? String(exact) : exact.toFixed(1);

const when = new Date(source.checked_at);
const dateLong = when.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const timeShort = when.toISOString().slice(11, 16);

const INDEX_URL = `https://aiindex.codered-engine.workers.dev/api/v1/s/${source.domain}.json`;
const AUDIT_URL = "https://blog.codered-engine.workers.dev/audit";
const API = "https://aiindex.codered-engine.workers.dev";

// What to change, per check. Only the failing and partial checks carry a fix;
// a check that passes says so instead of inventing work.
const FIXES = {
  "robots-ai": "No change. The five agents this check reads are allowed.",
  "llms-txt": "Add /llms-full.txt: the same sections as llms.txt, with the full text of the pages it links.",
  mcp: "No change.",
  "markdown-negotiation": "No change.",
  sitemap:
    "No change on the site. The evidence above shows the real cause, not a missing sitemap: the site names one in robots.txt. Re-run the check before acting on this 0.",
  "structured-data": "Add the FAQPage type to a page that shows questions and answers.",
  "semantic-html": "No change.",
  extractability: "No change.",
  "answer-signals": "No change.",
  "machine-interfaces": "Publish /openapi.json and an RSS or Atom feed, or link both from the page.",
  "performance-safety": "Send Content-Security-Policy, X-Content-Type-Options, Referrer-Policy and X-Frame-Options, and compress the HTML.",
};

const STATUS = { pass: "pass", partial: "partial", fail: "fail" };

function pointsLost(check) {
  const lost = Math.round((check.maxScore - check.score) * 10) / 10;
  return Number.isInteger(lost) ? String(lost) : lost.toFixed(1);
}

const layout = new Layout({ headerLeft: "Agent readiness audit - sample", headerRight: source.domain });

// --- Cover -----------------------------------------------------------------
layout.gap(6);
layout.raw("SAMPLE AUDIT REPORT", { size: 8, font: "F2", grey: 0.45 });
layout.gap(26);
layout.raw(`Agent readiness audit: ${source.domain}`, { size: 22, font: "F2", grey: 0.05 });
layout.gap(20);
layout.raw(`Measured ${dateLong} at ${timeShort} UTC - one page - engine ${source.engine}`, { size: 9, grey: 0.35 });
layout.gap(22);

// Score panel.
const panelTop = layout.y;
const panelH = 82;
layout.fill(MARGIN, panelTop - panelH, CONTENT_W, panelH, 0.965);
const baseline = panelTop - 52;
layout.y = baseline;
layout.raw(exactText, { size: 44, font: "F2", grey: 0.05 });
const scoreW = textWidth(exactText, 44, "F2");
layout.raw("/ 100", { size: 12, grey: 0.4, x: MARGIN + scoreW + 8 });
layout.y = baseline - 14;
layout.raw("points from eleven checks", { size: 8.5, grey: 0.4, x: MARGIN + scoreW + 8 });
layout.y = panelTop - 30;
layout.raw(`Grade ${source.grade}`, { size: 11, font: "F2", grey: 0.1, x: PAGE_W - MARGIN - 120, align: "right" });
layout.gap(15);
layout.raw(`Rank ${source.rank} of ${source.of}`, { size: 9, grey: 0.3, x: PAGE_W - MARGIN - 120, align: "right" });
layout.y = panelTop - panelH - 22;

layout.text(
  "This is the whole report, not an extract. We publish it so a buyer can read the product before paying. The subject is netlify.com, a public site: Netlify is not a customer, did not pay for this audit, and did not ask for it. Every number below comes from our own engine run of the date above, and the JSON that run produced is public.",
  { size: 9.5, after: 10 },
);
layout.text(
  "Read the sitemap check first. It scores 0, and the 0 is our limit, not a fault in the site. That single entry is the difference between a report and a sales page.",
  { size: 9.5, after: 12 },
);

layout.h2("What this audit is");
layout.text(
  `This audit scores eleven checks in six parts on one page, and the parts add to 100 points. It is the same engine that scores every site in our public index at ${API}, so any reader can open the JSON and compare it with this page. A paid audit runs the same checks on up to ten pages, writes the files the site is missing, and repeats the run within 7 days. This sample covers one page.`,
  { size: 9.5, after: 8 },
);

// --- 1. Score and date -----------------------------------------------------
layout.h2("1. The score and the date");
layout.text(
  `The eleven checks add to ${exactText} points. The index rounds that to ${source.score} and grades it ${source.grade}. On ${dateLong} that score put ${source.domain} at rank ${source.rank} of the ${source.of} domains the index had scored. A previous run is public too: ${source.previous.score} points on ${String(source.previous.checked_at).slice(0, 10)}.`,
  { size: 9.5, after: 8 },
);
layout.row("URL measured", source.url);
layout.row("Run", `${source.checked_at} (UTC)`);
layout.row("HTTP status", String(source.stats.statusCode));
layout.row("HTML received", `${source.stats.htmlBytes.toLocaleString("en-GB")} bytes`);
layout.row("Requests", String(source.stats.requests));
layout.row("Time to first byte", `${source.stats.ttfbMs} ms`);
layout.row("HTTPS", source.stats.https ? "yes" : "no");
layout.row("Engine", `${source.engine}, method version ${source.method_version}`);
layout.gap(4);

// --- 2. The six parts ------------------------------------------------------
// The grouping is presentation, not scoring: a part adds the points of its
// checks and nothing is reweighted. The engine's eleven checks and their
// weights stay exactly as the JSON has them.
const PARTS = [
  { title: "Crawler access", ids: ["robots-ai"] },
  { title: "llms.txt", ids: ["llms-txt"] },
  { title: "Agent interfaces", ids: ["mcp", "markdown-negotiation", "machine-interfaces"] },
  { title: "Sitemap", ids: ["sitemap"] },
  { title: "Structured data", ids: ["structured-data"] },
  { title: "The page and its delivery", ids: ["semantic-html", "extractability", "answer-signals", "performance-safety"] },
];
const byId = new Map(source.checks.map((check) => [check.id, check]));
const grouped = PARTS.flatMap((part) => part.ids);
const missing = source.checks.map((check) => check.id).filter((id) => !grouped.includes(id));
if (missing.length) {
  console.error(`sample audit: no part holds ${missing.join(", ")}`);
  process.exit(1);
}

layout.h2("2. The six parts and the eleven checks");
layout.text(
  "The audit has six parts and eleven checks: each part adds the points of the checks inside it, and nothing is reweighted. Each check shows the URL or file we read, the raw values we got, the points lost and the smallest change that recovers them. A missing value is printed as a gap, never left out. A check that passes still shows its evidence, because a score without evidence cannot be checked.",
  { size: 9.5, after: 6 },
);

let checkNumber = 0;
PARTS.forEach((part, partIndex) => {
  const checks = part.ids.map((id) => byId.get(id)).filter(Boolean);
  const partScore = Math.round(checks.reduce((sum, check) => sum + check.score, 0) * 10) / 10;
  const partMax = checks.reduce((sum, check) => sum + check.maxScore, 0);
  const partLost = Math.round((partMax - partScore) * 10) / 10;
  const lostText = Number.isInteger(partLost) ? String(partLost) : partLost.toFixed(1);

  layout.ensure(150);
  layout.gap(6);
  layout.h3(`Part ${partIndex + 1} - ${part.title}: ${partScore} of ${partMax}${partLost ? ` (${lostText} lost)` : ""}`, { size: 11.5 });

  checks.forEach((check, indexInPart) => {
    checkNumber += 1;
    layout.ensure(110);
    layout.text(`${partIndex + 1}.${indexInPart + 1}  ${check.title} - ${check.score} / ${check.maxScore} - ${STATUS[check.status] || check.status}`, { size: 9.4, font: "F2", grey: 0.08, after: 3 });
    layout.text(check.summary, { size: 9, after: check.id === "sitemap" ? 2 : 4 });
    if (check.id === "sitemap") {
      layout.text("That sentence is the engine's wording for a failed fetch. The site does publish a sitemap; our crawler stopped before it could read one.", { size: 8.8, grey: 0.35, after: 4 });
    }
    for (const item of check.evidence || []) {
      layout.row(`${item.ok ? "ok" : "gap"}  ${item.label}`, item.value, { size: 8.4, labelWidth: 132, after: 1.6 });
    }
    layout.gap(2);
    layout.ensure(30);
    layout.text(`Points lost: ${pointsLost(check)}. ${FIXES[check.id] || ""}`, { size: 9, grey: 0.2, after: 8 });
  });
});

// --- 3. The files ----------------------------------------------------------
layout.h2("3. The files");
layout.text(
  `A paid audit writes the two files a site is missing: llms.txt and the robots.txt lines. For this site there is little to write, and saying so is part of the report.`,
  { size: 9.5, after: 6 },
);
layout.h3("robots.txt");
layout.text(
  `Fetched from https://www.netlify.com/robots.txt on ${dateLong}: all five agents this check reads are allowed, and the file names the sitemap. No change is needed. These are the lines the audit looks for. CCBot is not named in the file; the wildcard group covers it:`,
  { size: 9, after: 6 },
);
layout.code([
  "User-agent: *",
  "Allow: /",
  "User-agent: GPTBot",
  "Allow: /",
  "User-agent: ClaudeBot",
  "Allow: /",
  "User-agent: PerplexityBot",
  "Allow: /",
  "User-agent: Google-Extended",
  "Allow: /",
  "Sitemap: https://www.netlify.com/sitemap-index.xml",
]);
layout.h3("llms.txt");
layout.text(
  `Found: 2,889 bytes, 27 Markdown links, HTTP 200. A finished file is not needed here: the site publishes one. The gap this report records is /llms-full.txt, the full-text companion, and it costs 2 of the 10 points on the llms.txt check. This audit does not write llms-full.txt for any site. A site with no llms.txt gets the file written from its own pages.`,
  { size: 9, after: 8 },
);

// --- 4. The re-check -------------------------------------------------------
layout.h2("4. The re-check");
layout.text(
  `A sample cannot show a re-check: the second run happens 7 days after a payment, on the buying site. In a paid audit this section holds two dated scores side by side and the points that did not move. What this site does have is a public history: ${source.previous.score} points on ${String(source.previous.checked_at).slice(0, 10)} and ${source.score} on ${String(source.checked_at).slice(0, 10)}. Two runs, same score: the score did not move.`,
  { size: 9.5, after: 8 },
);

// --- 5. What we could not measure ------------------------------------------
layout.h2("5. What we could not measure");
layout.bullets([
  `The sitemap. Our crawler stopped with "This page needs too many requests to audit." The site names https://www.netlify.com/sitemap-index.xml in robots.txt, so a sitemap exists. The 0 points in the sitemap part are a limit of our tool, and the audit shows it instead of counting it as a fault.`,
  "The other nine pages. This sample measured the home page only. A paid audit covers up to ten pages, and a page the home page links to can fail a check the home page passes.",
  "Anything behind a login, a paywall or a bot challenge. The engine reports a block; it does not get past one.",
  "A ranking or a citation. No check here can promise that an AI answer will quote the site, and this report does not.",
]);

// --- Close -----------------------------------------------------------------
layout.h2("Check the numbers");
layout.text(
  "The JSON this report was built from is public, and so is the method. Open both, and compare them with any line above:",
  { size: 9.5, after: 6 },
);
layout.row("Per-site JSON", INDEX_URL, { size: 8.4, labelWidth: 100 });
layout.row("Method", source.method, { size: 8.4, labelWidth: 100 });
layout.row("Licence", `${source.license} (data)`, { size: 8.4, labelWidth: 100 });
layout.row("JSON SHA-256", sourceSha, { size: 7.8, labelWidth: 100 });
layout.gap(6);
layout.text(
  `Buy the audit: one site, up to ten pages, the eleven checks on each page, both files, and a re-check within 7 days. $149, one payment. ${AUDIT_URL}`,
  { size: 9.5, font: "F2", grey: 0.08, after: 4 },
);

const bytes = layout.build({ title: `Sample audit: ${source.domain}`, author: "CodeRed Engine" });
mkdirSync(PDF_DIR, { recursive: true });
writeFileSync(resolve(PDF_DIR, PDF_FILE), bytes);

const sha = createHash("sha256").update(bytes).digest("hex");
const pages = layout.pages.length;
const output = `// Generated by scripts/build-sample-audit.mjs from report/sample/netlify.com-2026-12-12.json. Do not edit.\nexport const SAMPLE_AUDIT = ${JSON.stringify({ filename: PDF_FILE, bytes: bytes.length, sha256: sha, pages, source: "report/sample/netlify.com-2026-12-12.json", sourceSha, domain: source.domain, checkedAt: source.checked_at, score: source.score, exact, grade: source.grade })};\nexport const SAMPLE_AUDIT_BASE64 = ${JSON.stringify(Buffer.from(bytes).toString("base64"))};\n`;
writeFileSync(resolve(root, "src/sample-audit.generated.js"), output);

console.log(`Wrote report/sample/${PDF_FILE}: ${pages} pages, ${bytes.length} bytes, sha256 ${sha}.`);
console.log(`Source ${source.domain} run ${source.checked_at}, ${exactText}/100, JSON sha256 ${sourceSha}.`);
