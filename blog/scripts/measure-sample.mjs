// Measure the public site used in the delivered sample report, today.
//
//   node blog/scripts/measure-sample.mjs [url]
//
// Writes report/sample/<host>-<date>.json. The export reads that file and builds
// /sample-report/ from it, so the page never shows an older run than its date.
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
console.log(`${url} -> ${report.score}/100 grade ${report.grade}, ${report.checks.length} checks, ${report.fetchedAt}`);
console.log(`written ${out}`);
