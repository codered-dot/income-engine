// Measure the public site used in the delivered sample report, today.
//
//   node blog/scripts/measure-sample.mjs [url]
//
// Writes report/sample/<host>-<date>.json. The export reads that file and builds
// /sample-report/ from it, so the page never shows an older run than its date.
// It also writes blog/src/sample-figures.js, the four numbers the order page
// quotes, so /audit/ cannot state a score the sample report does not carry.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { auditSite } from "../../agentready/core/dist/index.js";

const url = process.argv[2] || "https://www.netlify.com/";
const here = dirname(fileURLToPath(import.meta.url));
const report = await auditSite(url, { timeoutMs: 20000 });
const day = new Date(report.fetchedAt || Date.now()).toISOString().slice(0, 10);
const host = new URL(url).host.replace(/^www\./, "");
const out = resolve(here, `../../report/sample/${host}-${day}.json`);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);

const points = (list) => list.reduce((sum, item) => sum + (item.score || 0), 0);
const figures = {
  url: report.url,
  host: host,
  score: report.score,
  grade: report.grade,
  points: Math.round(points(report.checks) * 10) / 10,
  maxPoints: report.checks.reduce((sum, item) => sum + (item.maxScore || 0), 0),
  checks: report.checks.length,
  fixes: (report.fixes || []).length,
  fetchedAt: report.fetchedAt,
};
writeFileSync(
  resolve(here, "../src/sample-figures.js"),
  `// The measured run behind /sample-report/ and the numbers the order page\n// quotes. Written by scripts/measure-sample.mjs on ${day}; never edited by hand.\n\nexport const SAMPLE_FIGURES = Object.freeze(${JSON.stringify(figures, null, 2)});\n`,
);
console.log(`${url} -> ${report.score}/100 grade ${report.grade}, ${report.checks.length} checks, ${report.fetchedAt}`);
console.log(`written ${out}`);
