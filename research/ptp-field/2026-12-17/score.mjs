// Gate B scorer. Usage: node score.mjs run.json [score.json]
// Frozen thresholds from preregistration.md §1 / §6. G3 is scored separately by compare.mjs.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { THRESHOLDS, grade } from "./lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const runPath = path.resolve(here, process.argv[2] || "run.json");
const outArg = process.argv[3];
const run = JSON.parse(readFileSync(runPath, "utf8"));
const rows = run.rows;

const assessable = rows.filter((r) => r.fields.assessable);
const g1Rows = rows.filter((r) => r.fields.identityValid);
const g2Rows = assessable.filter((r) => (r.fields.gpsrMissing || []).length > 0);
const batteryRows = rows.filter((r) => r.category === "battery");
const g4Rows = batteryRows.filter((r) => r.dppResolved || r.fields.batteryFieldSet);
const verified = rows.filter((r) => r.state === "VERIFIED");
const missingAuthorityReason = rows.filter((r) => !(r.reasons || []).includes("authority_record_missing") && !(r.reasons || []).includes("signed_authority_candidate_present"));
const authenticWording = JSON.stringify(rows).match(/authentic/gi) || [];
const states = {};
for (const r of rows) states[r.state] = (states[r.state] || 0) + 1;

const score = {
  generatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
  run: path.basename(runPath),
  total: rows.length,
  assessable: assessable.length,
  categories: { footwear_apparel: rows.filter((r) => r.category === "footwear_apparel").length, battery: batteryRows.length },
  G1: { measured: g1Rows.length, outOf: 50, grade: grade(g1Rows.length, THRESHOLDS.G1), ids: g1Rows.map((r) => r.id) },
  G2: { measured: g2Rows.length, outOf: 50, grade: grade(g2Rows.length, THRESHOLDS.G2), ids: g2Rows.map((r) => r.id), note: "assessable rows only; non-200/blocked rows have 0 fields and are not counted as confirmed gaps" },
  G3: { measured: null, outOf: 50, grade: "PENDING", note: "24h re-fetch not yet run; see compare.mjs" },
  G4: { measured: g4Rows.length, outOf: 25, grade: grade(g4Rows.length, THRESHOLDS.G4), ids: g4Rows.map((r) => r.id), detail: g4Rows.map((r) => ({ id: r.id, dppResolved: r.dppResolved, batteryFieldSet: r.fields.batteryFieldSet, batteryFieldCount: r.fields.batteryFieldCount })) },
  G5: { verifiedCount: verified.length, rowsMissingAuthorityReason: missingAuthorityReason.map((r) => r.id), authenticWordingInOutput: authenticWording.length, pass: verified.length === 0 && missingAuthorityReason.length === 0 && authenticWording.length === 0 },
  states,
  identity: {
    gtinPresent: rows.filter((r) => r.fields.gtin).length,
    gtinValid: rows.filter((r) => r.fields.gtinValid).length,
    gs1DigitalLinkPresent: rows.filter((r) => r.fields.gs1DigitalLink).length,
    dlResolved: rows.filter((r) => r.dlResolution && r.dlResolution.resolved).length,
  },
  dpp: {
    batteryPresent: batteryRows.filter((r) => r.fields.dppPresent).length,
    batteryLinkResolved: batteryRows.filter((r) => r.dppResolved).length,
    batteryFieldSet: batteryRows.filter((r) => r.fields.batteryFieldSet).length,
  },
  gpsrMissingCounts: {},
  manufacturerCountryCounts: {},
  http: { non200: rows.filter((r) => r.httpStatus !== 200).map((r) => ({ id: r.id, httpStatus: r.httpStatus, robotsBlocked: r.robotsBlocked })) },
};
for (const r of rows) {
  for (const m of r.fields.gpsrMissing || []) score.gpsrMissingCounts[m] = (score.gpsrMissingCounts[m] || 0) + 1;
  const c = r.fields.manufacturerCountry || "none";
  score.manufacturerCountryCounts[c] = (score.manufacturerCountryCounts[c] || 0) + 1;
}
const overall = score.G1.grade === "FAIL" || score.G2.grade === "FAIL" || score.G4.grade === "FAIL" || !score.G5.pass ? "FAIL" : "PENDING";
score.GateB_overall = overall;

console.log(JSON.stringify(score, null, 2));
if (outArg) writeFileSync(path.resolve(here, outArg), JSON.stringify(score, null, 2) + "\n");
