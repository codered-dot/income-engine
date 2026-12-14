// Measure the public site used in the delivered sample report, today.
//
//   node blog/scripts/measure-sample.mjs [url]
//   node blog/scripts/measure-sample.mjs --from report/sample/netlify.com-2026-12-14.json
//
// `--from` reads a saved run instead of fetching again: the figures module is
// then rebuilt from the exact JSON that /sample-report/ is built from, which is
// how the two pages are kept on the same numbers.
//
// Writes report/sample/<host>-<date>.json. The export reads that file and builds
// /sample-report/ from it, so the page never shows an older run than its date.
// It also writes blog/src/sample-figures.js, the four numbers the order page
// quotes, so /audit/ cannot state a score the sample report does not carry.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { auditSite } from "../../agentready/core/dist/index.js";

const args = process.argv.slice(2);
const fromAt = args.indexOf("--from");
const url = fromAt === -1 ? args[0] || "https://www.netlify.com/" : "";
const here = dirname(fileURLToPath(import.meta.url));
const report = fromAt === -1
  ? await auditSite(url, { timeoutMs: 20000 })
  : JSON.parse(readFileSync(resolve(process.cwd(), args[fromAt + 1]), "utf8"));
const day = new Date(report.fetchedAt || Date.now()).toISOString().slice(0, 10);
const host = new URL(report.url).host.replace(/^www\./, "");
const out = fromAt === -1 ? resolve(here, `../../report/sample/${host}-${day}.json`) : resolve(process.cwd(), args[fromAt + 1]);
if (fromAt === -1) {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
}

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
