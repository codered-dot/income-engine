// Gate B extractor. Usage:
//   node extract.mjs raw-html fetch-meta.json run.json
// Reads saved raw HTML, extracts the frozen fields, resolves linked GS1 Digital Link / DPP targets
// (one GET each, max 3 redirects, 1 req/sec), applies the frozen state rules, writes rows.
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { UA, sleep, nowUtc, extractPage, evaluateState } from "./lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const rawDir = path.resolve(here, process.argv[2] || "raw-html");
const metaPath = path.resolve(here, process.argv[3] || "fetch-meta.json");
const outPath = path.resolve(here, process.argv[4] || "run.json");
const meta = JSON.parse(readFileSync(metaPath, "utf8"));
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const sleepMs = 1100;

const targetCache = new Map();
async function resolveTarget(startUrl) {
  if (targetCache.has(startUrl)) return targetCache.get(startUrl);
  const rec = { url: startUrl, finalUrl: startUrl, httpStatus: null, redirects: 0, resolved: false, fetchedAt: null, bytes: 0, sha256: null, error: null };
  let cur = startUrl;
  try {
    for (let i = 0; i <= 3; i++) {
      const res = await fetch(cur, {
        headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.1", "accept-language": "de-DE,de;q=0.9,en;q=0.5" },
        redirect: "manual",
        signal: AbortSignal.timeout(30000),
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        if (i === 3) { rec.error = "too_many_redirects"; rec.finalUrl = cur; break; }
        const loc = res.headers.get("location");
        cur = new URL(loc, cur).toString();
        rec.redirects++;
        rec.finalUrl = cur;
        await sleep(sleepMs);
        continue;
      }
      const buf = Buffer.from(await res.arrayBuffer());
      rec.fetchedAt = nowUtc();
      rec.finalUrl = res.url || cur;
      rec.httpStatus = res.status;
      rec.bytes = buf.length;
      rec.sha256 = sha256(buf);
      rec.resolved = res.status === 200;
      break;
    }
  } catch (e) {
    rec.error = String(e.message || e);
    rec.fetchedAt = rec.fetchedAt || nowUtc();
  }
  targetCache.set(startUrl, rec);
  await sleep(sleepMs);
  return rec;
}

function emptyFields() {
  return {
    assessable: false, gtin: null, gtinValid: false, gtinCandidates: [], gs1DigitalLink: null, identityValid: false,
    hasProductLd: false, hasOfferLd: false, offer: null, manufacturerName: null, manufacturerAddress: null, manufacturerCountry: null,
    euResponsiblePerson: null, euResponsiblePersonRequired: null, productIdentity: null, safetyInformation: null, recall: null,
    dppLink: null, dppLabel: null, dppPresent: false, batteryInputs: { gtin: false, manufacturer: false, chemistry: null, capacityOrWeight: null, recycledOrCarbon: null, safetyNotes: false },
    batteryFieldCount: 0, batteryFieldSet: false, signedAuthority: null, gpsrMissing: [],
  };
}

const rows = [];
for (const m of meta.records) {
  const base = {
    id: m.id, category: m.category, shop: m.shop, url: m.url, finalUrl: m.finalUrl, fetchedAt: m.fetchedAt, httpStatus: m.httpStatus,
    contentType: m.contentType, bytes: m.bytes, sha256: m.sha256, htmlFile: m.htmlFile, robots: m.robots, robotsBlocked: m.robotsBlocked, fetchError: m.error || null,
  };
  let fields = emptyFields();
  let evidence = {};
  let pageOk = false;
  if (!m.robotsBlocked && m.httpStatus === 200 && m.htmlFile) {
    try {
      const html = gunzipSync(readFileSync(path.join(here, m.htmlFile))).toString("utf8");
      const ex = extractPage(html, m.finalUrl || m.url);
      fields = { assessable: true, ...ex.fields };
      evidence = ex.ev;
      pageOk = true;
    } catch (e) {
      base.fetchError = base.fetchError || `extract_error: ${e.message || e}`;
    }
  }
  const row = { ...base, ...fields, fields, evidence };
  // Resolve targets for assessable pages only.
  let dlResolution = null;
  if (pageOk && fields.gs1DigitalLink) {
    dlResolution = await resolveTarget(fields.gs1DigitalLink.link);
  }
  let dppResolution = null;
  if (pageOk && fields.dppLink) {
    dppResolution = await resolveTarget(fields.dppLink);
  }
  row.dlResolution = dlResolution;
  row.dppResolution = dppResolution;
  row.dppResolved = !!(dppResolution && dppResolution.resolved);
  // state
  const st = evaluateState({ fields, dppLink: fields.dppLink, dppResolved: row.dppResolved, category: m.category, assessable: pageOk });
  row.state = st.state;
  row.reasons = st.reasons;
  rows.push(row);
  console.log(`${m.id} ${m.httpStatus ?? "ERR"} ${row.state.padEnd(10)} id=${fields.identityValid ? "Y" : "N"} gpsrMissing=${(fields.gpsrMissing || []).length} ${fields.gtin || "-"} ${(st.reasons || []).join(",")}`);
}

writeFileSync(outPath, JSON.stringify({ generatedAt: nowUtc(), userAgent: UA, requestDelayMs: sleepMs, source: { sample: "sample.json", fetchMeta: path.basename(metaPath), rawDir: path.basename(rawDir) }, rows }, null, 2) + "\n");
console.log(`wrote ${path.basename(outPath)} (${rows.length} rows)`);
