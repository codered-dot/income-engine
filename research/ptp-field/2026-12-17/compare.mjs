// Gate B G3 comparison. Usage: node compare.mjs run.json recheck-<date>.json compare-<date>.json
// Compares state and reason-code set per record; writes G3 result.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { THRESHOLDS, grade } from "./lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const a = JSON.parse(readFileSync(path.resolve(here, process.argv[2] || "run.json"), "utf8"));
const bPath = process.argv[3];
const outArg = process.argv[4];
if (!bPath) {
  console.error("usage: node compare.mjs run.json recheck-<date>.json [compare-out.json]");
  process.exit(1);
}
const b = JSON.parse(readFileSync(path.resolve(here, bPath), "utf8"));
const byId = new Map(b.rows.map((r) => [r.id, r]));
const norm = (arr) => [...new Set(arr || [])].sort().join(",");
const diffs = [];
let identical = 0;
for (const r of a.rows) {
  const r2 = byId.get(r.id);
  if (!r2) {
    diffs.push({ id: r.id, change: "missing_in_recheck" });
    continue;
  }
  const sameState = r.state === r2.state;
  const sameReasons = norm(r.reasons) === norm(r2.reasons);
  if (sameState && sameReasons) identical++;
  else diffs.push({ id: r.id, before: { state: r.state, reasons: norm(r.reasons) }, after: { state: r2.state, reasons: norm(r2.reasons) }, sameState, sameReasons, httpBefore: r.httpStatus, httpAfter: r2.httpStatus });
}
const out = {
  generatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
  run: path.basename(process.argv[2] || "run.json"),
  recheck: path.basename(bPath),
  total: a.rows.length,
  identical,
  changed: a.rows.length - identical,
  G3: { measured: identical, outOf: 50, grade: grade(identical, THRESHOLDS.G3) },
  firstFetchRange: [a.rows.map((r) => r.fetchedAt).sort()[0], a.rows.map((r) => r.fetchedAt).sort().slice(-1)[0]],
  recheckRange: [b.rows.map((r) => r.fetchedAt).filter(Boolean).sort()[0], b.rows.map((r) => r.fetchedAt).filter(Boolean).sort().slice(-1)[0]],
  diffs,
};
console.log(JSON.stringify(out, null, 2));
if (outArg) writeFileSync(path.resolve(here, outArg), JSON.stringify(out, null, 2) + "\n");
