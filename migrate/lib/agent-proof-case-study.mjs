/**
 * The Agent-Proof Sheet case study page: /freelance/agent-proof-case-study/.
 *
 * A one-page public before/after: the real sample fixture from the demo repo,
 * the rows left after the repair, and the 14 stored guard cases. Static HTML,
 * inline CSS reused from the main offer page, no scripts, no images, no
 * tracking. All evidence links point at a pinned public commit.
 */

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  AGENT_PROOF_SHEET_PATH,
  DEMO_REPO,
  DEMO_COMMIT,
  REPORT_SUITE_SHA256,
  renderAgentProofSheet,
} from "./agent-proof-sheet.mjs";

export const AGENT_PROOF_CASE_STUDY_PATH = "/freelance/agent-proof-case-study/";
const LEAD_SHEET_PATH = "/freelance/agent-proof-lead-sheet/";
const blob = (rel) => `${DEMO_REPO}/blob/${DEMO_COMMIT}/${rel}`;

const HEADERS = ["Received", "Name", "Email", "Status", "FollowUp", "Notes"];

// Verbatim rows of fixtures/leads-before.csv at DEMO_COMMIT (header excluded).
const BEFORE_ROWS = [
  ["01.12.2026", " Anna Meyer ", "ANNA@example.com ", "new", "", "asked about pricing"],
  ["2026-11-28", "Ben Cole", "ben@example.com", "contacted", "", "call back"],
  ["31.11.2026", "Bad Date", "bad@example.com", "new", "", "impossible day"],
  ["01.12.2026", "Anna Meyer", "anna@example.com", "new", "2026-12-04", "newer duplicate"],
  ["28.11.2026", "Ben Cole", "ben@example.com", "contacted", "2026-12-01", "older duplicate"],
  ["2026-12-02", "Cara Diaz", "carla@example.com", "new", "2026-12-05", "ready"],
  ["2026-12-03", "No Email", "", "new", "", "left blank on form"],
];

// Verbatim output of `node demo/run-demo.mjs` (repairRows_) at DEMO_COMMIT.
const AFTER_ROWS = [
  ["2026-12-02", "Cara Diaz", "carla@example.com", "new", "2026-12-05", "ready"],
  ["2026-12-01", "Anna Meyer", "anna@example.com", "new", "2026-12-04", "newer duplicate"],
  ["2026-11-28", "Ben Cole", "ben@example.com", "contacted", "2026-12-01", "older duplicate"],
  ["", "Bad Date", "bad@example.com", "new", "", "impossible day"],
  ["2026-12-03", "No Email", "", "new", "", "left blank on form"],
];

// Verbatim repair summary printed by demo/run-demo.mjs.
const SUMMARY = [
  ["Rows before", "7"],
  ["Rows after", "5"],
  ["Duplicates removed", "2"],
  ["Dates normalised", "3"],
  ["Invalid dates cleared", "1"],
  ["Follow-ups set", "0"],
  ["Invalid emails flagged", "1"],
];

// The four notes printed by demo/run-demo.mjs (row numbers include the header).
const REPAIR_NOTES = [
  'row 4: invalid Received date "31.11.2026" cleared',
  "duplicate email anna@example.com: kept row 5, replaced row 2",
  "duplicate email ben@example.com: kept row 6, replaced row 3",
  "row 8: invalid or missing email; row kept for manual review",
];

// Verbatim case names from demo/agent-misuse-report.json (all passed: true).
const GUARD_CASES = [
  ["M01", "valid lead is accepted, email is lowercased and a follow-up date is set"],
  ["M02", "a second write for an existing email updates that row instead of adding one"],
  ["M03", "replaying the same requestId with the same content changes nothing"],
  ["M04", "reusing a requestId with different content is rejected"],
  ["M05", "a lead without an email is rejected"],
  ["M06", "an impossible date is rejected, not silently cleared"],
  ["M07", "an unknown field is rejected"],
  ["M08", "a read-only token cannot write"],
  ["M09", "more leads than the per-request limit are rejected"],
  ["M10", "formula-like text is neutralised with a leading apostrophe"],
  ["M11", "instruction-like notes are quarantined and nothing is written"],
  ["M12", "a full sheet refuses a new row instead of growing without bound"],
  ["M13", "a field over the length limit is rejected"],
  ["M14", "an unexpected header row is rejected before any write"],
];

const LAYERS = [
  [
    "Duplicate lead",
    "Removes duplicates already in the Sheet: 2 removed, the newer row kept.",
    "M02 updates the existing email row; M03 replay changes nothing.",
  ],
  [
    "Impossible date 31.11.2026",
    "Clears the date and keeps the row for a person to review.",
    "M06 rejects the request with INVALID_DATE; nothing cleared or written.",
  ],
  [
    "Missing email",
    "Keeps the row at the bottom for manual review (1 flagged).",
    "M05 rejects the lead; nothing written.",
  ],
  [
    "Formula-like text in a name",
    "Not part of the repair demo.",
    "M10 neutralises the leading character with an apostrophe.",
  ],
  [
    "Instruction-like notes",
    "Not part of the repair demo.",
    "M11 quarantines the row; nothing written.",
  ],
  [
    "Extra field, renamed header, read-only token, batch over cap, full Sheet, long field",
    "Not part of the repair demo.",
    "M07, M14, M08, M09, M12, M13 reject the request before any write.",
  ],
];

function esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function cell(value) {
  return value === "" ? "—" : esc(value);
}

function dataTable(headers, rows) {
  return `<div class="table-wrap"><table>
<thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
<tbody>
${rows.map((r) => `<tr>${r.map((c) => `<td>${cell(c)}</td>`).join("")}</tr>`).join("\n")}
</tbody></table></div>`;
}

export function renderAgentProofCaseStudy({ origin }) {
  const base = String(origin).replace(/\/+$/, "");
  const canonical = `${base}${AGENT_PROOF_CASE_STUDY_PATH}`;
  const mainOffer = `${base}${AGENT_PROOF_SHEET_PATH}`;
  const leadOffer = `${base}${LEAD_SHEET_PATH}`;
  const cssMatch = renderAgentProofSheet({ origin: base }).match(/<style>([\s\S]*?)<\/style>/);
  const css = cssMatch ? cssMatch[1] : "";
  const title = "Agent-Proof Sheet case study: one sample lead Sheet, before and after";
  const description =
    "A public before/after on the demo repo's real sample Sheet: 7 raw lead rows become 5, with 2 duplicates removed, an impossible date cleared and one row held for review. Plus the 14 stored guard cases that stop bad AI-agent writes.";
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${canonical}#page`,
        url: canonical,
        name: title,
        description,
        inLanguage: "en",
        isPartOf: { "@type": "WebSite", name: "CodeRed Engine", url: `${base}/` },
        breadcrumb: { "@id": `${canonical}#breadcrumb` },
        mainEntity: { "@id": `${canonical}#article` },
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${canonical}#breadcrumb`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "CodeRed Engine", item: `${base}/` },
          { "@type": "ListItem", position: 2, name: "Agent-Proof Sheet", item: mainOffer },
          { "@type": "ListItem", position: 3, name: "Case study: sample lead Sheet, before and after", item: canonical },
        ],
      },
      {
        "@type": "Article",
        "@id": `${canonical}#article`,
        headline: title,
        description,
        datePublished: "2026-12-17",
        dateModified: "2026-12-17",
        inLanguage: "en",
        author: { "@type": "Organization", name: "Codered Engine", url: `${base}/` },
        publisher: { "@type": "Organization", name: "Codered Engine", url: `${base}/` },
        mainEntityOfPage: canonical,
        about: { "@type": "Service", name: "Agent-Proof Sheet", url: mainOffer },
        isBasedOn: [
          blob("fixtures/leads-before.csv"),
          blob("demo/agent-misuse-report.json"),
        ],
      },
    ],
  };
  const jsonLd = JSON.stringify(schema).replace(/</g, "\\u003c");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<meta name="robots" content="index,follow,max-snippet:-1,max-image-preview:large">
<meta property="og:type" content="article">
<meta property="og:site_name" content="CodeRed Engine">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:locale" content="en_US">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="theme-color" content="#f6f6f2" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0c1117" media="(prefers-color-scheme: dark)">
<script type="application/ld+json">${jsonLd}</script>
<style>${css}</style>
</head>
<body>
<header class="site"><div class="wrap">
<a class="brand" href="${esc(base)}/">CodeRed <span>Engine</span></a>
<a class="nav" href="${esc(mainOffer)}">Agent-Proof Sheet</a>
</div></header>
<main><div class="wrap">
<p class="eyebrow">Public case study · Agent-Proof Sheet · sample data from the demo repo</p>
<h1>One sample lead Sheet, before and after</h1>
<p class="lead">This page runs the public demo repo's real sample file, <code>fixtures/leads-before.csv</code>, through the repo's real repair code, <code>src/Core.gs</code>. Nothing here is a mock-up or a paying client's data: the file, the code, the tests and the stored test report are public, and you can rerun both commands yourself. The second half shows what a repair cannot do, and the 14-case guard that covers that gap.</p>
<ul class="facts">
<li>7 raw rows → 5 kept</li><li>2 duplicates removed</li><li>1 impossible date cleared</li><li>14/14 guard cases pass</li><li>Rerun it yourself</li>
</ul>
<div class="cta-row">
<a class="btn primary" href="#verify">Check it yourself</a>
<a class="btn" href="#guard">See the 14 guard cases</a>
<a class="btn" href="${esc(mainOffer)}">Full service page</a>
</div>
<p class="small">No client result is claimed. This is the demo repo's synthetic sample, tested in a Node VM with a fake Sheets API. The paid job runs the same suite on a copy with the client's headers.</p>

<section id="before">
<h2>Before: the raw sample Sheet</h2>
<p>The fixture has ${BEFORE_ROWS.length} lead rows. It looks like what a form or an automation leaves behind after a busy week. Source: <a href="${esc(blob("fixtures/leads-before.csv"))}"><code>fixtures/leads-before.csv</code></a> at commit <a href="${esc(DEMO_REPO)}/commit/${DEMO_COMMIT}"><code>${DEMO_COMMIT.slice(0, 12)}</code></a>.</p>
${dataTable(HEADERS, BEFORE_ROWS)}
<p class="small">— marks an empty cell. Row order and spacing are as stored in the file.</p>
<p>What is wrong in these rows:</p>
<ul class="clean">
<li><strong>Two date formats.</strong> German dates such as <code>01.12.2026</code> sit next to ISO dates such as <code>2026-11-28</code>, so sorting and date maths fail.</li>
<li><strong>Spaces and capitals.</strong> <code> Anna Meyer </code> and <code>ANNA@example.com </code> carry stray spaces and upper case, so the same person is hard to match.</li>
<li><strong>An impossible date.</strong> <code>31.11.2026</code> is not a real day, but the row still looks complete.</li>
<li><strong>Two duplicate pairs.</strong> Anna appears twice (rows 2 and 5 of the file) and Ben appears twice (rows 3 and 6), each with an older and a newer row.</li>
<li><strong>A missing email.</strong> The last row has no address at all.</li>
</ul>
<p>There is also no hostile text in this fixture. Formula or instruction injection is an agent-write problem; the guard cases below cover it.</p>
</section>

<section id="after">
<h2>After: what the repair did</h2>
<p>This is the exact output printed by <code>node demo/run-demo.mjs</code>, which calls <code>repairRows_</code> from <a href="${esc(blob("src/Core.gs"))}"><code>src/Core.gs</code></a> on the fixture. Five rows remain. The header is unchanged.</p>
${dataTable(HEADERS, AFTER_ROWS)}
<p class="small">— marks an empty cell. The cleared date and the missing email stay visible for a person to review; the repair does not hide them.</p>
<h3>Repair summary from the same run</h3>
${dataTable(["Metric", "Value"], SUMMARY)}
<h3>The stored notes, word for word</h3>
<ul class="clean">
${REPAIR_NOTES.map((n) => `<li><code>${esc(n)}</code></li>`).join("\n")}
</ul>
<p>In plain terms: Anna's newer row won (it had a follow-up date), the email was lowercased, the name trimmed and the date normalised to <code>2026-12-01</code>. Ben's newer row won and kept its follow-up date. The impossible date on Bad Date was cleared, and the row was kept for a human. The row with no email was moved to the bottom for manual review instead of being deleted.</p>
<div class="callout warn"><strong>What the repair does not fix:</strong> a repair cleans rows that are already in the Sheet. It does not stop the next bad write. When an AI agent, webhook or script writes the row, the Sheet needs a guard at the write point. That is what the rest of this page tests.</div>
</section>

<section id="guard">
<h2>The guard: 14 cases, 14 passed</h2>
<p>The same public repo adds <a href="${esc(blob("src/AgentGuard.gs"))}"><code>src/AgentGuard.gs</code></a> and <a href="${esc(blob("test/agent-misuse.test.mjs"))}"><code>test/agent-misuse.test.mjs</code></a>. The guard checks a leads payload before a single cell changes. A refused request leaves the Sheet untouched. The stored report, <a href="${esc(blob("demo/agent-misuse-report.json"))}"><code>demo/agent-misuse-report.json</code></a>, records all 14 cases as passed, with suite hash <code>${REPORT_SUITE_SHA256}</code>.</p>
${dataTable(["Case", "Stored test name", "Result"], GUARD_CASES.map(([id, name]) => [id, name, "Pass"]))}
<h3>Repair layer vs guard layer</h3>
<p>The two layers do different jobs. The repair layer cleans what is already in the Sheet and keeps doubtful rows visible for a person. The guard layer is stricter because an automated write has no person watching it: it refuses the request and writes an audit record.</p>
${dataTable(["Situation", "Repair layer (the tables above)", "Guard layer (stored case)"], LAYERS)}
<p class="small">The guard reduces specific classes of mistakes and injection-like text. It does not stop every prompt injection. It sits on the write path it is wired to; if another process or person writes directly to the Sheet, the guard does not see it.</p>
</section>

<section id="verify">
<h2>Check it yourself in two commands</h2>
<div class="card">
<p>Clone the repo, check out the pinned commit, then run the demo and the full test suite:</p>
<pre style="margin:.4rem 0 0;padding:.85rem .95rem;background:var(--code-bg);border:1px solid var(--line);border-radius:10px;overflow-x:auto;font:.85rem/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace">git clone ${esc(DEMO_REPO)}.git
cd sheets-apps-script-repair-demo
git checkout ${esc(DEMO_COMMIT.slice(0, 12))}
node demo/run-demo.mjs
node --test</pre>
<p class="small">Expected: the demo prints <code>rows before: 7</code>, <code>rows after: 5</code>, <code>duplicates removed: 2</code> and <code>invalid dates cleared: 1</code>; <code>node --test</code> runs 17 tests (3 repair and 14 guard) and prints 17 pass, 0 fail. I ran both commands on this fixture before writing this page.</p>
</div>
<p>Files at the pinned commit: <a href="${esc(blob("fixtures/leads-before.csv"))}">fixture</a> · <a href="${esc(blob("src/Core.gs"))}"><code>Core.gs</code></a> · <a href="${esc(blob("src/AgentGuard.gs"))}"><code>AgentGuard.gs</code></a> · <a href="${esc(blob("demo/run-demo.mjs"))}"><code>run-demo.mjs</code></a> · <a href="${esc(blob("demo/agent-misuse-report.json"))}">stored report</a> · <a href="${esc(blob("test/repair.test.mjs"))}">repair tests</a> · <a href="${esc(blob("test/agent-misuse.test.mjs"))}">guard tests</a>.</p>
</section>

<section id="limits">
<h2>What this proves, and what it does not</h2>
<ul class="clean">
<li><strong>Proves:</strong> on this real fixture, the public repair code turns 7 messy rows into 5 and records exactly what it changed; the public guard code passes all 14 defined misuse cases against synthetic inputs.</li>
<li><strong>Does not prove:</strong> that any paying client's Sheet is fixed. There is no client data and no client result on this page.</li>
<li><strong>Not a penetration test or a certificate.</strong> The 14 cases are a fixed regression suite. The suite hash makes a changed case list visible; it does not make the guard unbreakable.</li>
<li><strong>Demo scope.</strong> The fixture is run in a Node VM with a fake Sheets API. The repo is a guard library and repair code, not a complete deployed Apps Script project. A paid job wires the guard to your entry point and runs the 14 cases on a copy with your headers.</li>
<li><strong>Write path matters.</strong> If an agent has direct edit rights and writes around Apps Script, the guard cannot intercept the write. I check that before you pay.</li>
</ul>
</section>

<section id="offer">
<h2>Fixed prices and the next step</h2>
<p>The case study is the same work I sell. Scope is agreed in writing before work starts; no payment link is on this page.</p>
<div class="grid three">
<div class="stat"><b>€290</b><span><strong>Rescue</strong> · 3 working days. Repair only: up to two broken functions or triggers fixed on a copy.</span></div>
<div class="stat"><b>€690</b><span><strong>Agent-Proof Sheet</strong> · 5 working days. Repair, guard at the write point, 14-case misuse test on a copy, test file and report.</span></div>
<div class="stat"><b>€1,290</b><span><strong>Agent-Proof Back Office</strong> · 10 working days. Two related Sheets or up to five functions, one guard suite, runbook, 30 days of email support.</span></div>
</div>
<p class="small">Add-ons: extra Sheet €240; re-test after a column, formula or flow change €190. The same tiers for lead and call-summary Sheets are on the <a href="${esc(leadOffer)}">Agent-Proof Lead Sheet page</a>.</p>
<p>Send three lines: which tool writes to the Sheet, which columns the row has, and what has gone wrong or could go wrong. No secrets and no customer data in the first message.</p>
<div class="cta-row">
<a class="btn primary" href="mailto:codered.engine@gmail.com?subject=Agent-Proof%20Sheet%20scope">Email a scope message</a>
<a class="btn" href="${esc(mainOffer)}">See the full service page</a>
<a class="btn" href="${esc(DEMO_REPO)}">Open the demo repo</a>
</div>
</section>
</div></main>
<footer class="site"><div class="wrap">
<a href="${esc(base)}/">CodeRed Engine</a>
<a href="${esc(mainOffer)}">Agent-Proof Sheet</a>
<a href="${esc(leadOffer)}">Agent-Proof Lead Sheet</a>
<a href="${esc(DEMO_REPO)}">Demo repo</a>
<span>Agent-Proof Sheet case study · Essen, Germany</span>
</div></footer>
</body>
</html>
`;
}

/** Write the case study page, add it to the root sitemap and update the page counts. */
export async function writeAgentProofCaseStudy({ outDir, origin, rootDir, today = new Date().toISOString().slice(0, 10) }) {
  const base = String(origin).replace(/\/+$/, "");
  const file = join(outDir, AGENT_PROOF_CASE_STUDY_PATH, "index.html");
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, renderAgentProofCaseStudy({ origin: base }));

  let sitemapAdded = false;
  const sitemapFile = join(outDir, "sitemap.xml");
  if (existsSync(sitemapFile)) {
    let xml = await readFile(sitemapFile, "utf8");
    if (!xml.includes(`<loc>${base}${AGENT_PROOF_CASE_STUDY_PATH}</loc>`) && xml.includes("</urlset>")) {
      const entry = `  <url>\n    <loc>${base}${AGENT_PROOF_CASE_STUDY_PATH}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`;
      xml = xml.replace("</urlset>", `${entry}\n</urlset>`);
      await writeFile(sitemapFile, xml);
      sitemapAdded = true;
    }
  }

  const invFile = join(outDir, "data/inventory.json");
  if (existsSync(invFile)) {
    const inv = JSON.parse(await readFile(invFile, "utf8"));
    inv.sections = inv.sections || {};
    inv.sections.freelance = (inv.sections.freelance || 0) + 1;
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

  return { sitemapAdded };
}
