// Gate B second pass. Usage: node review.mjs run.json raw-html review-packet.json
// Draws 10 records with fixed seed 20261217, independently re-checks extracted fields
// against the raw HTML (separate regex checks, not the extractor functions), and
// writes a packet for the same-operator manual confirmation recorded in review.md.
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stripTags, gtinCheckDigitValid } from "./lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const run = JSON.parse(readFileSync(path.resolve(here, process.argv[2] || "run.json"), "utf8"));
const rawDir = path.resolve(here, process.argv[3] || "raw-html");
const outArg = process.argv[4] || "review-packet.json";
const SEED = 20261217;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(SEED);
const ids = run.rows.map((r) => r.id);
for (let i = ids.length - 1; i > 0; i--) {
  const j = Math.floor(rnd() * (i + 1));
  [ids[i], ids[j]] = [ids[j], ids[i]];
}
const picked = ids.slice(0, 10).sort();
const byId = new Map(run.rows.map((r) => [r.id, r]));

const packet = { seed: SEED, ids: picked, rows: [] };
for (const id of picked) {
  const r = byId.get(id);
  const flags = [];
  let html = "";
  if (r.htmlFile) {
    try { html = gunzipSync(readFileSync(path.join(here, r.htmlFile))).toString("utf8"); } catch (e) { flags.push(`raw_read_error: ${e.message}`); }
  }
  const text = stripTags(html);
  const flatText = text.replace(/\s+/g, " ");
  // Independent JSON-LD GTIN check (regex, no JSON parse of types)
  const ldBlocks = [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const ldText = ldBlocks.join("\n");
  const gtinRegex = [...ldText.matchAll(/"(gtin\d*)"\s*:\s*"?(\d{8,14})"?/g)].map((m) => ({ key: m[1], value: m[2] }));
  const gtinRegexValid = gtinRegex.filter((g) => gtinCheckDigitValid(g.value));
  const extractedGtin = r.fields.gtin;
  if (extractedGtin && !gtinRegex.some((g) => g.value === extractedGtin)) {
    // might come from meta itemprop gtin13 / product:retailer_item_id, check those
    const metaHit = html.match(new RegExp(`(?:retailer_item_id|gtin13)[^>]*content=["']${extractedGtin}["']|content=["']${extractedGtin}["'][^>]*(?:retailer_item_id|gtin13)`, "i"));
    if (!metaHit) flags.push(`gtin_not_found_in_independent_scan: ${extractedGtin}`);
  }
  if (!extractedGtin && gtinRegexValid.length) flags.push(`independent_scan_found_valid_gtin_missed: ${gtinRegexValid.map((g) => g.value).join(",")}`);
  if (extractedGtin && !gtinCheckDigitValid(extractedGtin)) flags.push(`extracted_gtin_invalid_check_digit: ${extractedGtin}`);
  // Independent label probes
  const probes = {
    manufacturerLabel: (text.match(/(Hersteller|Manufacturer|Inverkehrbringer)\s*:?/g) || []).length,
    safetyLabel: (flatText.match(/(Sicherheitshinweise?|Warnhinweise?|Sicherheitsinformationen|Safety information|Safety warnings|\bGPSR\b)/gi) || []).length,
    euRpLabel: (flatText.match(/(EU-Verantwortlicher|Verantwortliche Person|EU responsible person)/gi) || []).length,
    recallLabel: (flatText.match(/(Rückruf|recall|Sicherheitswarnung|Produktwarnung)/gi) || []).length,
    dppLabel: (flatText.match(/(Digital Product Passport|Batteriepass|Battery Passport|\bDPP\b)/gi) || []).length,
    ldBlocks: ldBlocks.length,
    hasOgTitle: /<meta[^>]+property=["']og:title["']/i.test(html),
    hasOgImage: /<meta[^>]+property=["']og:image["']/i.test(html),
  };
  if (r.fields.assessable) {
    if (probes.manufacturerLabel > 0 && !r.fields.manufacturerName && r.fields.gpsrMissing.includes("manufacturerName")) flags.push("label_probe: manufacturer label present but manufacturerName missing");
    if (probes.safetyLabel > 0 && !r.fields.safetyInformation) flags.push("label_probe: safety/GPSR label present but safetyInformation missing");
    if (probes.euRpLabel > 0 && !r.fields.euResponsiblePerson) flags.push("label_probe: EU RP label present but euResponsiblePerson missing");
    if (probes.recallLabel > 0 && !r.fields.recall) flags.push("label_probe: recall label present but recall missing");
    if (probes.dppLabel > 0 && !r.fields.dppPresent) flags.push("label_probe: DPP label present but dppPresent false");
  }
  const ev = r.evidence || {};
  packet.rows.push({
    id: r.id, category: r.category, shop: r.shop, url: r.url, httpStatus: r.httpStatus, fetchedAt: r.fetchedAt, sha256: r.sha256,
    state: r.state, reasons: r.reasons,
    extracted: {
      gtin: r.fields.gtin, gtinValid: r.fields.gtinValid, gtinCandidates: r.fields.gtinCandidates, gs1DigitalLink: r.fields.gs1DigitalLink,
      identityValid: r.fields.identityValid, hasProductLd: r.fields.hasProductLd, hasOfferLd: r.fields.hasOfferLd,
      manufacturerName: r.fields.manufacturerName, manufacturerAddress: r.fields.manufacturerAddress, manufacturerCountry: r.fields.manufacturerCountry,
      euResponsiblePerson: r.fields.euResponsiblePerson, euResponsiblePersonRequired: r.fields.euResponsiblePersonRequired,
      productIdentity: r.fields.productIdentity, safetyInformation: r.fields.safetyInformation, recall: r.fields.recall,
      dppLink: r.fields.dppLink, dppLabel: r.fields.dppLabel, dppPresent: r.fields.dppPresent, dppResolved: r.dppResolved,
      dlResolved: r.dlResolution ? r.dlResolution.resolved : null, batteryInputs: r.fields.batteryInputs, batteryFieldCount: r.fields.batteryFieldCount,
      batteryFieldSet: r.fields.batteryFieldSet, gpsrMissing: r.fields.gpsrMissing,
    },
    evidenceSources: Object.fromEntries(Object.entries(ev).map(([k, v]) => [k, v && v.source ? v.source : typeof v === "object" ? JSON.stringify(v).slice(0, 120) : String(v)])),
    probes, independentGtins: gtinRegex, flags,
  });
}
writeFileSync(path.resolve(here, outArg), JSON.stringify(packet, null, 2) + "\n");
console.log(JSON.stringify({ seed: SEED, ids: picked, rows: packet.rows.map((r) => ({ id: r.id, state: r.state, reasons: r.reasons, flags: r.flags })) }, null, 2));
