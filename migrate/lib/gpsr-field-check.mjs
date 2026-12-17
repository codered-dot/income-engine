/**
 * The public research brief: /research/gpsr-field-check/.
 *
 * Built at build time from two frozen sources already in the repository:
 *   1. the Gate B first-fetch evidence, research/ptp-field/2026-12-17/
 *      (run.json, score.json, sample.json, review-packet.json), and
 *   2. the dated public source list, research/ptp-gate-c/2026-12-17/sources.json.
 *
 * The generator recomputes the counts from run.json, checks them against
 * score.json, and checks every cited public figure against the facts recorded
 * in sources.json. If the evidence files no longer agree, the build fails so
 * the page cannot drift from the data. Static HTML, inline CSS, one JSON-LD
 * block, no executable script, no external resource, no tracking.
 */

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export const GPSR_FIELD_CHECK_PATH = "/research/gpsr-field-check/";

const FIELD_DIR = "research/ptp-field/2026-12-17";
const SOURCES_FILE = "research/ptp-gate-c/2026-12-17/sources.json";
const GATE_B_RESULT_COMMIT = "0d38b385b536405fa1754d3bb7407dc69b3ddec3";
const GATE_B_EVIDENCE_COMMIT = "e6e18fdbb6dae675e95c12cd61b3984463523d3a";
const GATE_C_PREP_COMMIT = "cbfeac4c4b9b3437aa97b351a29cc071676f29bf";
const REPO = "https://github.com/codered-dot/income-engine";

// Public sources shown in the brief, in display order. Title, publisher, URL
// and date are read from sources.json; these expected values and the fact
// checks below tie the page to the recorded evidence.
const PUBLIC_SOURCES = [
  {
    id: "R1",
    facts: [
      "manufacturer name, trade name or trade mark and postal/electronic address",
      "EU responsible person name and postal/electronic address",
      "product identification",
      "warnings and safety information in a language consumers understand",
    ],
  },
  {
    id: "R2",
    facts: ["18 February 2027", "QR code", "LMT, industrial above 2 kWh and EV batteries", "ISO/IEC 15459"],
  },
  { id: "R3", facts: ["18 Feb 2027", "20 Jul 2026", "DPP Registry live"] },
  {
    id: "E2",
    facts: [
      "1,681 offers on 35 online marketplaces",
      "Only 58%",
      "19%",
      "31%",
      "727 of the 1,681 offers",
      "297 (41%) did not respond within 10 days",
      "91% of marketplaces registered on the Safety Gate Portal",
      "560 orders",
    ],
  },
  {
    id: "E1",
    facts: ["4,671 alerts", "5,794 follow-up actions", "1.6 million websites", "20,800 products", "1,200 online marketplaces"],
  },
  {
    id: "E4",
    facts: ["87 offers", "42 offers (48.3%)", "12 offers (13.8%)", "9 offers (10.3%)", "67 responsible persons", "32 offers (47.8%)"],
  },
  {
    id: "E5",
    facts: ["265 products", "9 of 10 checks", "7 of 10 checks", "32 of 40 electrical products", "104 of 131 products", "6 of 9 toys", "invented"],
  },
];

// Agence Europe, 7 Sep 2026: reports the 560 orders figure cited in E2.
const AGENCE_EUROPE = {
  title: "2026 product safety sweep shows improving compliance with product safety rules while some gaps remain",
  publisher: "Agence Europe",
  published: "7.9.2026",
  url: "https://agenceurope.eu/en/bulletin/article/13932/20/2026-product-safety-sweep-shows-improving-compliance-with-product-safety-rules-while-some-gaps-remain",
};

const OWN_EVIDENCE = [
  {
    title: "Gate B field test — result note (plans/PTP-1-GATE-B-RESULT.md)",
    publisher: "CodeRed Engine",
    published: "17.12.2026",
    url: `${REPO}/blob/${GATE_B_RESULT_COMMIT}/plans/PTP-1-GATE-B-RESULT.md`,
  },
  {
    title: "Gate B field test — evidence folder (summary.md, score.json, run.json, sample.json, review.md, preregistration.md)",
    publisher: "CodeRed Engine",
    published: "17.12.2026",
    url: `${REPO}/tree/${GATE_B_EVIDENCE_COMMIT}/research/ptp-field/2026-12-17`,
  },
  {
    title: "Gate C source list behind the public enforcement figures (sources.json)",
    publisher: "CodeRed Engine",
    published: "17.12.2026",
    url: `${REPO}/blob/${GATE_C_PREP_COMMIT}/research/ptp-gate-c/2026-12-17/sources.json`,
  },
];

function fail(message) {
  throw new Error(`gpsr-field-check: ${message}`);
}

function assertEqual(actual, expected, label) {
  if (actual !== expected) fail(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

async function readJson(rootDir, rel) {
  return JSON.parse(await readFile(join(rootDir, rel), "utf8"));
}

/** Load the evidence files, recompute the counts and verify them. */
export async function loadGpsrBriefData(rootDir) {
  const [run, score, sample, review, sourcesDoc] = await Promise.all([
    readJson(rootDir, `${FIELD_DIR}/run.json`),
    readJson(rootDir, `${FIELD_DIR}/score.json`),
    readJson(rootDir, `${FIELD_DIR}/sample.json`),
    readJson(rootDir, `${FIELD_DIR}/review-packet.json`),
    readJson(rootDir, SOURCES_FILE),
  ]);

  const rows = run.rows;
  if (!Array.isArray(rows) || rows.length === 0) fail("run.json has no rows");
  if (sample.records?.length !== rows.length) fail("sample.json and run.json have different row counts");
  if (!run.generatedAt?.startsWith("2026-12-17")) fail("run.json is not the 2026-12-17 first fetch");

  const assessable = (r) => r.assessable === true;
  const missingOf = (r, field) => assessable(r) && (r.gpsrMissing || []).includes(field);
  const battery = rows.filter((r) => r.category === "battery");
  const footwear = rows.filter((r) => r.category === "footwear_apparel");
  const shops = [...new Set(rows.map((r) => r.shop))];
  const non200 = rows.filter((r) => r.httpStatus !== 200);
  const gtinValid = rows.filter((r) => r.gtinValid === true);
  const gs1Links = rows.filter((r) => r.gs1DigitalLink);
  const gapRows = rows.filter((r) => assessable(r) && (r.gpsrMissing || []).length > 0);
  const rpRequired = rows.filter((r) => r.euResponsiblePersonRequired === true);
  const rpPresent = rpRequired.filter((r) => r.euResponsiblePerson);
  const signed = rows.filter((r) => r.signedAuthority !== null && r.signedAuthority !== undefined && r.signedAuthority !== false && r.signedAuthority !== "");
  const batteryFields = (r) => r.batteryInputs || {};
  const countries = {};
  for (const r of rows) {
    if (r.manufacturerCountry) countries[r.manufacturerCountry] = (countries[r.manufacturerCountry] || 0) + 1;
  }

  const states = { PARTIAL: 0, CONFLICT: 0, UNVERIFIED: 0, VERIFIED: 0 };
  for (const r of rows) states[r.state] = (states[r.state] || 0) + 1;

  const byId = new Map(rows.map((r) => [r.id, r]));
  const reviewedRows = review.rows || [];
  let reviewedMatched = 0;
  let reviewedAssessable = 0;
  let reviewedGapConfirmed = 0;
  for (const rr of reviewedRows) {
    const r = byId.get(rr.id);
    if (!r) fail(`review packet id ${rr.id} is not in run.json`);
    if (rr.state === r.state && JSON.stringify([...rr.reasons].sort()) === JSON.stringify([...(r.reasons || [])].sort())) {
      reviewedMatched++;
    }
    if (assessable(r)) {
      reviewedAssessable++;
      if ((r.gpsrMissing || []).length > 0) reviewedGapConfirmed++;
    }
  }

  const computed = {
    total: rows.length,
    shops: shops.length,
    footwear: footwear.length,
    battery: battery.length,
    loaded: rows.filter((r) => r.httpStatus === 200).length,
    non200,
    non200Bytes: non200.length === 1 ? non200[0].bytes : null,
    non200Status: non200.length === 1 ? non200[0].httpStatus : null,
    robotsBlocked: rows.filter((r) => r.robotsBlocked === true).length,
    gtinValid: gtinValid.length,
    gs1Links: gs1Links.length,
    gapRows: gapRows.length,
    assessable: rows.filter(assessable).length,
    missingSafety: rows.filter((r) => missingOf(r, "safetyInformation")).length,
    missingAddress: rows.filter((r) => missingOf(r, "manufacturerAddress")).length,
    missingName: rows.filter((r) => missingOf(r, "manufacturerName")).length,
    rpRequired: rpRequired.length,
    rpPresent: rpPresent.length,
    countries,
    countryReadable: Object.values(countries).reduce((a, b) => a + b, 0),
    signed: signed.length,
    dppPresent: battery.filter((r) => r.dppPresent === true).length,
    dppResolved: battery.filter((r) => r.dppResolved === true).length,
    batteryFieldSet: battery.filter((r) => r.batteryFieldSet === true).length,
    batteryRecycledOrCarbon: battery.filter((r) => batteryFields(r).recycledOrCarbon).length,
    batterySafetyNotes: battery.filter((r) => batteryFields(r).safetyNotes).length,
    states,
    verified: rows.filter((r) => r.state === "VERIFIED").length,
    authorityReason: rows.filter((r) => (r.reasons || []).includes("authority_record_missing")).length,
    reviewed: reviewedRows.length,
    reviewedMatched,
    reviewedAssessable,
    reviewedGapConfirmed,
    firstFetch: rows.map((r) => r.fetchedAt).sort()[0],
    lastFetch: rows.map((r) => r.fetchedAt).sort().slice(-1)[0],
    delaySeconds: Number(run.requestDelayMs) / 1000,
    sampleGeneratedAt: sample.generatedAt,
  };

  // Cross-check the recomputed counts against the frozen score and sample.
  assertEqual(score.total, computed.total, "score.total");
  assertEqual(score.assessable, computed.assessable, "score.assessable");
  assertEqual(score.G1.measured, computed.gtinValid, "score.G1.measured");
  assertEqual(score.G2.measured, computed.gapRows, "score.G2.measured");
  assertEqual(score.G4.measured, computed.batteryFieldSet, "score.G4.measured");
  assertEqual(score.G5.verifiedCount, computed.verified, "score.G5.verifiedCount");
  assertEqual(score.identity.gtinPresent, computed.gtinValid, "score.identity.gtinPresent");
  assertEqual(score.identity.gtinValid, computed.gtinValid, "score.identity.gtinValid");
  assertEqual(score.identity.gs1DigitalLinkPresent, computed.gs1Links, "score.identity.gs1DigitalLinkPresent");
  assertEqual(score.dpp.batteryPresent, computed.dppPresent, "score.dpp.batteryPresent");
  assertEqual(score.dpp.batteryLinkResolved, computed.dppResolved, "score.dpp.batteryLinkResolved");
  assertEqual(score.dpp.batteryFieldSet, computed.batteryFieldSet, "score.dpp.batteryFieldSet");
  assertEqual(score.gpsrMissingCounts.safetyInformation, computed.missingSafety, "score.gpsrMissingCounts.safetyInformation");
  assertEqual(score.gpsrMissingCounts.manufacturerAddress, computed.missingAddress, "score.gpsrMissingCounts.manufacturerAddress");
  assertEqual(score.gpsrMissingCounts.manufacturerName, computed.missingName, "score.gpsrMissingCounts.manufacturerName");
  assertEqual(score.states.PARTIAL, computed.states.PARTIAL, "score.states.PARTIAL");
  assertEqual(score.states.CONFLICT, computed.states.CONFLICT, "score.states.CONFLICT");
  assertEqual(score.states.UNVERIFIED, computed.states.UNVERIFIED, "score.states.UNVERIFIED");
  assertEqual(score.GateB_overall, "PENDING", "score.GateB_overall");
  assertEqual(score.G3.grade, "PENDING", "score.G3.grade");
  assertEqual(sample.counts.total, computed.total, "sample.counts.total");
  assertEqual(sample.counts.footwear_apparel, computed.footwear, "sample.counts.footwear_apparel");
  assertEqual(sample.counts.battery, computed.battery, "sample.counts.battery");
  assertEqual(computed.total, 50, "row count");
  assertEqual(computed.shops, 10, "shop count");
  assertEqual(computed.footwear, 25, "footwear count");
  assertEqual(computed.battery, 25, "battery count");
  assertEqual(computed.loaded, 49, "loaded pages");
  assertEqual(computed.assessable, 49, "assessable pages");
  if (computed.non200.length !== 1 || computed.non200Status !== 429) fail("expected exactly one HTTP 429 row");
  assertEqual(computed.robotsBlocked, 0, "robots-blocked rows");
  assertEqual(computed.gapRows, computed.missingSafety, "gap rows vs safety-missing rows");
  assertEqual(computed.rpRequired, computed.rpPresent, "EU responsible person present where required");
  assertEqual(computed.signed, 0, "signed authority records");
  assertEqual(computed.verified, 0, "VERIFIED states");
  assertEqual(computed.authorityReason, computed.total, "authority_record_missing reasons");
  assertEqual(computed.reviewed, 10, "reviewed rows");
  assertEqual(computed.reviewedMatched, 10, "reviewed state/reason matches");
  assertEqual(computed.reviewedAssessable, 9, "reviewed assessable rows");
  assertEqual(computed.reviewedGapConfirmed, 9, "reviewed gap confirmations");
  assertEqual(computed.gs1Links, 0, "GS1 Digital Links");
  assertEqual(computed.dppPresent, 0, "battery DPP links");
  assertEqual(computed.dppResolved, 0, "resolved battery DPP links");

  // Public sources: keep the recorded title, publisher, URL and date, and make
  // sure every figure quoted in the brief is present in the recorded facts.
  const sourceById = new Map((sourcesDoc.sources || []).map((s) => [s.id, s]));
  const publicSources = PUBLIC_SOURCES.map((need) => {
    const src = sourceById.get(need.id);
    if (!src) fail(`source ${need.id} is missing from ${SOURCES_FILE}`);
    const text = (src.facts || []).join("\n");
    for (const needle of need.facts) {
      if (!text.includes(needle)) fail(`source ${need.id} no longer states "${needle}"`);
    }
    return src;
  });

  return { run, score, sample, review, sourcesDoc, computed, publicSources, sourceById };
}

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const CSS = `
:root{color-scheme:light dark;--bg:#f6f6f2;--panel:#fff;--ink:#15181c;--muted:#4b5563;--line:#d4d8de;--accent:#0f5b3e;--accent-soft:#e9f2ee;--code-bg:#eef1f4;--warn:#7a3a00;--warn-bg:#fff3df;--warn-line:#d9a35f}
@media (prefers-color-scheme:dark){:root{--bg:#0c1117;--panel:#131b24;--ink:#eef3f9;--muted:#b3bfce;--line:#2c394a;--accent:#7fe0b4;--accent-soft:#0e2a20;--code-bg:#0c141e;--warn:#ffd08a;--warn-bg:#24190a;--warn-line:#7d5720}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.6 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
.wrap{width:100%;max-width:54rem;margin:0 auto;padding:0 1.1rem}
a{color:var(--accent);text-underline-offset:3px}
header.site{border-bottom:1px solid var(--line)}
header.site .wrap{display:flex;align-items:center;justify-content:space-between;gap:1rem;min-height:52px;padding-top:.5rem;padding-bottom:.5rem}
.brand{font-weight:800;letter-spacing:-.01em;color:var(--ink);text-decoration:none}
.brand span{color:var(--accent)}
.header-note{font-size:.78rem;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:var(--muted)}
main{padding:1.5rem 0 2.6rem}
.eyebrow{margin:.2rem 0 0;font-size:.74rem;font-weight:800;letter-spacing:.11em;text-transform:uppercase;color:var(--muted)}
h1{font-size:clamp(1.85rem,5.2vw,2.6rem);line-height:1.1;letter-spacing:-.02em;margin:.4rem 0 .7rem;max-width:24ch}
h2{font-size:clamp(1.28rem,3.2vw,1.55rem);line-height:1.22;letter-spacing:-.01em;margin:2.3rem 0 .5rem;padding-top:1.1rem;border-top:1px solid var(--line)}
h3{font-size:1.04rem;line-height:1.3;margin:1.3rem 0 .35rem}
p{margin:.55rem 0}
.lead{font-size:1.07rem;line-height:1.55;max-width:68ch;margin:0 0 1rem}
.small{font-size:.84rem;line-height:1.5;color:var(--muted)}
ul,ol{padding-left:1.25rem;margin:.5rem 0}
li{margin:.36rem 0}
.glance{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:.85rem 1.1rem .85rem 1.9rem;margin:0 0 1.1rem}
.glance li::marker{color:var(--accent);font-weight:700}
.stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.7rem;margin:.9rem 0 .5rem}
.stat{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:.8rem .9rem}
.stat b{display:block;font-size:clamp(1.5rem,4.5vw,2rem);line-height:1.1;letter-spacing:-.02em;color:var(--accent)}
.stat span{display:block;font-size:.86rem;line-height:1.4;color:var(--muted);margin-top:.25rem}
@media (min-width:720px){.stats{grid-template-columns:repeat(4,minmax(0,1fr))}}
.note{background:var(--accent-soft);border-left:3px solid var(--accent);border-radius:0 10px 10px 0;padding:.7rem .95rem;margin:.9rem 0}
.note p{margin:0;font-size:.95rem}
.warn{background:var(--warn-bg);border-left:3px solid var(--warn-line);border-radius:0 10px 10px 0;padding:.7rem .95rem;margin:.9rem 0;color:var(--warn)}
.warn p{margin:0;font-size:.95rem}
.table-wrap{overflow-x:auto;margin:.75rem 0;border:1px solid var(--line);border-radius:10px;background:var(--panel)}
table{border-collapse:collapse;width:100%;font-size:.9rem;line-height:1.45}
th,td{padding:.55rem .7rem;text-align:left;vertical-align:top;border-bottom:1px solid var(--line)}
th{font-size:.76rem;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);background:var(--bg)}
tr:last-child td{border-bottom:0}
td.num{font-variant-numeric:tabular-nums;white-space:nowrap}
table.sources td.num{white-space:normal;overflow-wrap:anywhere}
table.checks,table.sources{table-layout:fixed;min-width:760px}
table.sources td.url{font-size:.78rem;word-break:break-all}
code{font:.88em/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--code-bg);border:1px solid var(--line);border-radius:4px;padding:.05em .3em}
.foot{border-top:1px solid var(--line);margin-top:2rem;padding-top:1rem}
.foot nav{display:flex;flex-wrap:wrap;gap:.35rem 1rem;margin:.35rem 0 .45rem;font-size:.9rem}
footer{padding-bottom:2rem}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
@media print{body{background:#fff;color:#000}header.site,.foot nav{display:none}.table-wrap{overflow:visible}tr{break-inside:avoid}}
`;

export function renderGpsrFieldCheck({ origin, data }) {
  const base = String(origin).replace(/\/+$/, "");
  const canonical = `${base}${GPSR_FIELD_CHECK_PATH}`;
  const d = data.computed;
  const src = data.sourceById;
  const title = "GPSR safety data on 50 brand product pages: a field check (17 Dec 2026) — CodeRed Engine";
  const description =
    "A field check of 50 public product pages from 10 brand webshops: 49 of 49 loaded pages missed at least one GPSR Article 19 field, and 0 of 50 carried a signed authority record. Method, results, limits and sources.";
  const timeWindow = `${d.firstFetch.slice(11)}–${d.lastFetch.slice(11)} UTC`;
  const fetchDate = d.firstFetch.slice(0, 10);
  const day = "17 December 2026";

  const publicRows = data.publicSources
    .map(
      (s) => `<tr>
<td><strong>${esc(s.title)}</strong><br><span class="small">${esc(s.publisher)}</span></td>
<td class="num">${esc(s.published)}</td>
<td class="url"><a href="${esc(s.url)}" rel="noopener">${esc(s.url)}</a></td>
</tr>`,
    )
    .join("\n");
  const agenceRow = `<tr>
<td><strong>${esc(AGENCE_EUROPE.title)}</strong><br><span class="small">${esc(AGENCE_EUROPE.publisher)} (secondary report; the 560 orders figure)</span></td>
<td class="num">${esc(AGENCE_EUROPE.published)}</td>
<td class="url"><a href="${esc(AGENCE_EUROPE.url)}" rel="noopener">${esc(AGENCE_EUROPE.url)}</a></td>
</tr>`;
  const ownRows = OWN_EVIDENCE.map(
    (s) => `<tr>
<td><strong>${esc(s.title)}</strong><br><span class="small">${esc(s.publisher)}</span></td>
<td class="num">${esc(s.published)}</td>
<td class="url"><a href="${esc(s.url)}" rel="noopener">${esc(s.url)}</a></td>
</tr>`,
  ).join("\n");

  const countriesText = [
    d.countries.DE ? `${d.countries.DE} in Germany` : null,
    d.countries.JP ? `${d.countries.JP} in Japan` : null,
    d.countries.US ? `${d.countries.US} in the United States` : null,
  ]
    .filter(Boolean)
    .join(", ");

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
        datePublished: fetchDate,
        dateModified: fetchDate,
        isPartOf: { "@type": "WebSite", name: "CodeRed Engine", url: `${base}/` },
        breadcrumb: { "@id": `${canonical}#breadcrumb` },
        mainEntity: { "@id": `${canonical}#article` },
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${canonical}#breadcrumb`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "CodeRed Engine", item: `${base}/` },
          { "@type": "ListItem", position: 2, name: "Research brief: GPSR field check", item: canonical },
        ],
      },
      {
        "@type": "Article",
        "@id": `${canonical}#article`,
        headline: "GPSR safety data on 50 brand product pages: a field check",
        description,
        datePublished: fetchDate,
        dateModified: fetchDate,
        inLanguage: "en",
        author: { "@type": "Organization", name: "CodeRed Engine", url: `${base}/` },
        publisher: { "@type": "Organization", name: "CodeRed Engine", url: `${base}/` },
        mainEntityOfPage: canonical,
        about: [
          { "@type": "Legislation", name: "General Product Safety Regulation (EU) 2023/988, Article 19" },
          { "@type": "Legislation", name: "Batteries Regulation (EU) 2023/1542" },
        ],
        isBasedOn: [
          ...data.publicSources.map((s) => s.url),
          AGENCE_EUROPE.url,
          ...OWN_EVIDENCE.map((s) => s.url),
        ],
      },
    ],
  };
  const jsonLd = JSON.stringify(schema).replace(/</g, "\\u003c");

  const html = `<!doctype html>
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
<style>${CSS}</style>
</head>
<body>
<header class="site"><div class="wrap">
<a class="brand" href="${esc(base)}/">CodeRed <span>Engine</span></a>
<span class="header-note">Research note</span>
</div></header>
<main><div class="wrap">
<p class="eyebrow">Research brief · ${day}</p>
<h1>GPSR safety data on 50 brand product pages: what we found</h1>
<p class="lead">On ${day} this project fetched 50 public product detail pages from 10 brand webshops that sell into the EU. On 49 of the 49 pages that loaded, at least one product-safety field required by Article 19 of the EU General Product Safety Regulation (GPSR) was missing. None of the 50 pages carried a signed record of who issued or approved the product data. None of the 25 battery pages linked to a battery passport. This note sets out the method, the counts, the limits and every source behind them. No brand or shop from the sample is named.</p>

<ul class="glance">
<li><strong>Identity was often readable.</strong> ${d.gtinValid} of ${d.total} pages showed a GTIN with a valid check digit.</li>
<li><strong>Complete GPSR fields were not.</strong> ${d.gapRows} of ${d.assessable} loaded pages missed at least one Article 19 field; safety information was missing on all ${d.missingSafety}.</li>
<li><strong>No signed authority record.</strong> ${d.signed} of ${d.total} pages carried a signed authority or licence record.</li>
<li><strong>No battery passport link.</strong> ${d.dppPresent} of ${d.battery} battery pages linked to a battery passport or Digital Product Passport.</li>
</ul>

<div class="stats" aria-label="Key numbers">
<div class="stat"><b>${d.gtinValid} of ${d.total}</b><span>pages with a readable GTIN (valid check digit)</span></div>
<div class="stat"><b>${d.gapRows} of ${d.assessable}</b><span>loaded pages missing at least one GPSR field</span></div>
<div class="stat"><b>${d.signed} of ${d.total}</b><span>pages with a signed authority record</span></div>
<div class="stat"><b>${d.dppPresent} of ${d.battery}</b><span>battery pages with a DPP or battery-passport link</span></div>
</div>
<p class="small">${d.total} product pages · ${d.shops} brand webshops · ${d.footwear} footwear/apparel and ${d.battery} battery products · fetched ${day}, ${timeWindow}.</p>

<h2>1. What EU law requires on the product page</h2>
<p>Article 19 of the General Product Safety Regulation (EU) 2023/988 has applied since 13 December 2024. It says that an online or other distance-sale offer must show:</p>
<ol>
<li>the manufacturer's name, trade name or trade mark, and postal or electronic address;</li>
<li>the name and postal or electronic address of the EU responsible person, where the manufacturer is outside the EU;</li>
<li>product identification, such as a picture, type or other identifier;</li>
<li>warnings and safety information in a language consumers understand.</li>
</ol>
<p class="small">Source: <a href="${esc(src.get("R1").url)}" rel="noopener">[R1]</a>, consolidated text of 29 May 2026. Article 19 was not changed by the 2024 amendment.</p>
<p>For batteries, a second deadline is close. From 18 February 2027, light means of transport (LMT) batteries, industrial batteries above 2 kWh and EV batteries must be accessible through a battery passport: a QR code that leads to a unique identifier. The Commission's Digital Product Passport registry went live on 20 July 2026, and 18 February 2027 is the first mandatory date. <a href="${esc(src.get("R2").url)}" rel="noopener">[R2]</a> <a href="${esc(src.get("R3").url)}" rel="noopener">[R3]</a></p>

<h2>2. What official enforcement checks show</h2>
<p>These checks come from public authorities and cover other samples, product groups and methods. They are not part of our 50-page fetch. They show that the information gap is a live enforcement issue, not only a formatting detail.</p>
<div class="table-wrap"><table class="checks">
<colgroup><col style="width:27%"><col><col style="width:8%"></colgroup>
<thead><tr><th>Check and date</th><th>What it found</th><th>Source</th></tr></thead>
<tbody>
<tr>
<td><strong>EU Consumer Safety Network — 2026 product safety sweep</strong><br><span class="small">Report published 4 Sep 2026; checks 15 May–7 Jul 2026; presented 7 Sep 2026.</span></td>
<td>National authorities checked <strong>1,681 offers on 35 online marketplaces</strong> (1,071 childcare articles, 610 gym offers). <strong>Only 58%</strong> showed manufacturer details, the EU responsible person and product identification together. Manufacturer information was non-compliant on <strong>19%</strong> of offers (81% compliant, up from 52% in 2025); product identification was non-compliant on <strong>31%</strong>. In-depth checks covered <strong>727</strong> listed EU responsible persons: <strong>297 (41%)</strong> did not respond within 10 days and 430 (59%) did. <strong>91%</strong> of marketplaces were registered on the Safety Gate Portal (53% in 2025). Authorities sent <strong>560 orders</strong> to marketplaces (as reported by Commission communications and Agence Europe, 7 Sep 2026).</td>
<td><a href="${esc(src.get("E2").url)}" rel="noopener">[E2]</a></td>
</tr>
<tr>
<td><strong>European Commission — 2025 Safety Gate report</strong><br><span class="small">Press release IP/26/537, 5 Mar 2026.</span></td>
<td><strong>4,671 alerts</strong> in 2025, the highest since 2003 and 13% more than 2024, with <strong>5,794 follow-up actions</strong> (up 35%). The eSurveillance webcrawler scanned more than <strong>1.6 million websites</strong> and found more than <strong>20,800 products</strong> already listed in Safety Gate. More than <strong>1,200 online marketplaces</strong> were registered on the Safety Gate Portal by the end of 2025.</td>
<td><a href="${esc(src.get("E1").url)}" rel="noopener">[E1]</a></td>
</tr>
<tr>
<td><strong>Czech Ministry of Industry and Trade — national sweep</strong><br><span class="small">Published 14 Sep 2026.</span></td>
<td>Authorities checked <strong>87 offers</strong> (36 sports equipment, 51 childcare articles; 67.8% on very large online platforms). <strong>42 offers (48.3%)</strong> were assessed non-compliant. Manufacturer information was insufficient on <strong>12 (13.8%)</strong>, 5 with none; product identification was insufficient on <strong>9 (10.3%)</strong>. Of <strong>67 responsible persons</strong> contacted, <strong>32 offers (47.8%)</strong> failed the responsible-person requirements.</td>
<td><a href="${esc(src.get("E4").url)}" rel="noopener">[E4]</a></td>
</tr>
<tr>
<td><strong>Swedish Consumer Agency with five other authorities</strong><br><span class="small">Press release, 19 Nov 2026.</span></td>
<td>Six authorities checked <strong>265 products</strong> from non-EU sellers on Amazon, AliExpress, CDON, Shein, Temu, Wish and Fyndiq. The sample was risk-selected and not representative; deficiencies were found in <strong>9 of 10 checks</strong>. Correct EU responsible operator details were missing in <strong>7 of 10 checks</strong>, in some cases with invented company names and contacts. Electrical faults were found in <strong>32 of 40</strong> electrical products, banned substances in <strong>104 of 131</strong> products, and faults in <strong>6 of 9</strong> toys.</td>
<td><a href="${esc(src.get("E5").url)}" rel="noopener">[E5]</a></td>
</tr>
</tbody>
</table></div>
<p class="small">Read the official reports for full definitions and sample details. The 560 orders figure is also reported by Agence Europe on 7 Sep 2026 (listed in the sources).</p>

<h2>3. The field check: what we did</h2>
<ol>
<li><strong>Sample.</strong> ${d.total} public product detail pages from ${d.shops} large brand webshops that allow a test user agent: ${d.footwear} footwear/apparel products and ${d.battery} battery products (power-tool battery packs, power banks, e-bike batteries and e-bikes), 5 pages per shop. Pages were picked from each shop's product sitemap with a fixed step. Availability was confirmed with HTTP 200 and an HTML content type before the sample was frozen. No product field was read during selection. No brand or shop from the sample is named in this note.</li>
<li><strong>Fetch.</strong> ${day}, ${timeWindow}, one request at a time with ${d.delaySeconds} s between requests. robots.txt was read for each of the ${d.shops} hosts; no product URL was blocked (${d.robotsBlocked} blocked). No login, no checkout, no purchase. Only the static HTML response was saved. The declared test user agent linked to the public repository.</li>
<li><strong>Reading the fields.</strong> A GTIN counted only when it came from JSON-LD Product/Offer fields or two meta tags, with a valid check digit. A manufacturer name or postal/electronic address counted when it appeared in structured data or a clearly labelled manufacturer block. Product identification was the product name plus image. Safety information counted only when the page itself carried substantive warning or safety text; a generic pointer such as "see the manual" or a footer link did not count. The EU responsible person was checked only where the page identified a manufacturer outside the EU. A <em>signed authority record</em> means a machine-readable signed statement showing who issued or approved the product data: a verifiable credential, a cryptographic proof or a signature. On battery pages we also looked for a DPP or battery-passport link and for six basic battery data points: GTIN, manufacturer, chemistry, capacity or weight, recycled content or carbon footprint, and safety notes.</li>
<li><strong>Rules frozen first.</strong> The field rules, thresholds and state rules were written and committed before the product pages were fetched. The sample was committed before scoring.</li>
<li><strong>Second pass.</strong> ${d.reviewed} records were drawn with a fixed seed and re-read from the saved HTML. State and reason codes matched in ${d.reviewedMatched} of ${d.reviewed}; all ${d.reviewedAssessable} assessable records in that set were confirmed to miss a GPSR field. This was the same operator re-reading the saved files, not an independent person.</li>
</ol>
<p><strong>Run outcome:</strong> ${d.loaded} pages returned HTTP 200 and ${d.assessable} were assessable. One page returned HTTP ${d.non200Status} (${d.non200Bytes} bytes). It stays in the ${d.total}-page denominator with zero fields and was not replaced; it is not counted as a missing-field page.</p>

<h2>4. The field check: what we found</h2>
<div class="table-wrap"><table>
<thead><tr><th>Measure</th><th>Result</th><th>Notes</th></tr></thead>
<tbody>
<tr><td>Pages fetched</td><td class="num">${d.total}</td><td>${d.shops} brand webshops, 5 pages each; ${d.footwear} footwear/apparel, ${d.battery} battery</td></tr>
<tr><td>Pages that loaded</td><td class="num">${d.loaded} of ${d.total}</td><td>One page returned HTTP ${d.non200Status}</td></tr>
<tr><td>Readable GTIN with a valid check digit</td><td class="num">${d.gtinValid} of ${d.total}</td><td>JSON-LD Product/Offer or meta tag only; ${d.gs1Links} of ${d.total} pages used a GS1 Digital Link</td></tr>
<tr><td><strong>Loaded pages missing at least one GPSR field</strong></td><td class="num"><strong>${d.gapRows} of ${d.assessable}</strong></td><td>Base: the ${d.assessable} pages that loaded and carried readable product data</td></tr>
<tr><td>— Safety information missing</td><td class="num">${d.missingSafety} of ${d.assessable}</td><td>No substantive warning or safety text on the page; generic pointers did not count</td></tr>
<tr><td>— Manufacturer postal or electronic address missing</td><td class="num">${d.missingAddress} of ${d.assessable}</td><td>No address or contact in structured data or a labelled manufacturer block</td></tr>
<tr><td>— Manufacturer name missing</td><td class="num">${d.missingName} of ${d.assessable}</td><td>No brand/manufacturer name in the allowed fields</td></tr>
<tr><td>EU responsible person</td><td class="num">${d.rpRequired} required, ${d.rpPresent} present</td><td>Manufacturer country readable on ${d.countryReadable} pages (${esc(countriesText)}); not scored on the other ${d.total - d.countryReadable}</td></tr>
<tr><td><strong>Signed authority record</strong></td><td class="num"><strong>${d.signed} of ${d.total}</strong></td><td>No verifiable credential, proof or signature found on any page</td></tr>
<tr><td><strong>Battery pages with a DPP or battery-passport link</strong></td><td class="num"><strong>${d.dppPresent} of ${d.battery}</strong></td><td>No link or label found; nothing to resolve</td></tr>
<tr><td>Battery pages with at least 3 of 6 battery data points</td><td class="num">${d.batteryFieldSet} of ${d.battery}</td><td>From GTIN, manufacturer, chemistry, capacity/weight, recycled content or carbon footprint, safety notes</td></tr>
<tr><td>— Recycled content or carbon footprint</td><td class="num">${d.batteryRecycledOrCarbon} of ${d.battery}</td><td>Not found on any battery page</td></tr>
<tr><td>— Safety notes</td><td class="num">${d.batterySafetyNotes} of ${d.battery}</td><td>Not found on any battery page</td></tr>
<tr><td>States from the frozen rule</td><td class="num">${d.states.PARTIAL} partial · ${d.states.CONFLICT} conflict · ${d.states.UNVERIFIED} unverified · ${d.verified} verified</td><td>Partial: readable identity, at least one GPSR field missing. Conflict: more than one valid GTIN for variants on one page. Unverified: no readable GTIN in the allowed fields, or the page did not load. No page reached a verified state.</td></tr>
<tr><td>Second-pass re-read</td><td class="num">${d.reviewedMatched} of ${d.reviewed} matched</td><td>${d.reviewedGapConfirmed} of ${d.reviewedAssessable} assessable records confirmed with a gap; same operator</td></tr>
</tbody>
</table></div>
<p>In one sentence: readable product identity was common on this sample (${d.gtinValid} of ${d.total} pages), complete GPSR safety information was not present on any loaded page, and no page carried a signed authority record or, on the battery pages, a passport link.</p>

<h2>5. Limits: what these numbers do not show</h2>
<ul>
<li><strong>Small, non-random sample.</strong> ${d.total} product pages from ${d.shops} large brand webshops that allow our test user agent. Marketplaces and shops that block bots are outside the sample. These counts are not an estimate for the whole EU market.</li>
<li><strong>A missing field is not a finding of non-compliance or an unsafe product.</strong> The information may exist in a manual, a document, another database or content rendered by JavaScript. This note records only what was on the fetched public page at that moment. No brand or product from the sample is named and no claim is made about any product.</li>
<li><strong>Static HTML only.</strong> Fields rendered only after client-side JavaScript ran were not counted.</li>
<li><strong>Safety text was scored strictly.</strong> A general pointer such as "observe the safety instructions" or a footer link to a manual did not count as safety information. That is why safety information is missing on all ${d.missingSafety} loaded pages.</li>
<li><strong>The EU responsible-person duty could be tested on 3 pages only.</strong> The manufacturer's country was readable on ${d.countryReadable} pages (${esc(countriesText)}). All ${d.rpRequired} pages that needed an EU responsible person named one. The other ${d.total - d.countryReadable} pages were not scored on this field.</li>
<li><strong>One live error stays in the denominator.</strong> One page returned HTTP ${d.non200Status} (${d.non200Bytes} bytes) and has zero fields. It is counted in the ${d.total}-page total, not in the ${d.assessable} loaded pages and not as a gap.</li>
<li><strong>The repeat check is not independent.</strong> The second pass was the same operator re-reading the saved HTML with a separate probe script and manual checks, not an independent human review.</li>
<li><strong>One point in time.</strong> All pages were fetched once on ${day} between ${d.firstFetch.slice(11)} and ${d.lastFetch.slice(11)} UTC. A repeat fetch 24 hours later was planned to test stability; it had not run when this note was written, so its numbers are not included here.</li>
<li><strong>A signed authority record may exist somewhere else.</strong> It was simply not on any fetched public page: ${d.signed} of ${d.total}.</li>
<li><strong>Not legal advice and not a product announcement.</strong> This is an independent research note. Nothing is sold on this page and no external party paid for it.</li>
</ul>

<h2 id="sources">6. Sources and evidence</h2>
<p>Every figure in this note comes from the sources below. Public source entries keep the titles, publishers, URLs and dates recorded in <code>research/ptp-gate-c/2026-12-17/sources.json</code> on 17 December 2026; the field-test numbers are recomputed at build time from <code>research/ptp-field/2026-12-17/run.json</code> and checked against <code>score.json</code>.</p>
<div class="table-wrap"><table class="sources">
<colgroup><col style="width:35%"><col style="width:19%"><col></colgroup>
<thead><tr><th>Source</th><th>Date</th><th>URL</th></tr></thead>
<tbody>
${publicRows}
${agenceRow}
${ownRows}
</tbody>
</table></div>
<p class="small">GitHub links point at pinned commits: the Gate B result note, the Gate B evidence folder and the Gate C source list. The field-test evidence folder also holds the raw saved HTML and the robots.txt copies, so anyone can repeat the reading.</p>

<div class="warn"><p><strong>Scope note.</strong> This note is a data brief about public product pages and published official checks. It does not name any brand, shop or product from the sample, makes no claim that any product is unsafe or non-compliant, and is not legal advice.</p></div>

<footer class="foot"><div>
<nav><a href="${esc(base)}/">CodeRed Engine</a><a href="${esc(base)}/tools/">Free tools</a><a href="${esc(REPO)}" rel="noopener">Public repository</a><a href="#sources">Sources</a></nav>
<p class="small">Static page on GitHub Pages. No cookies, no analytics, no tracking, no external scripts, no web fonts. Page built on ${day} from the frozen evidence files.</p>
</div></footer>
</div></main>
</body>
</html>
`;
  return html;
}

/** Write the brief, add it to the root sitemap, inventory and build report. */
export async function writeGpsrFieldCheck({ outDir, origin, rootDir, today = new Date().toISOString().slice(0, 10) }) {
  const base = String(origin).replace(/\/+$/, "");
  if (!rootDir) throw new Error("writeGpsrFieldCheck needs rootDir.");
  const data = await loadGpsrBriefData(rootDir);
  const html = renderGpsrFieldCheck({ origin: base, data });

  const file = join(outDir, GPSR_FIELD_CHECK_PATH, "index.html");
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, html);

  let sitemapAdded = false;
  const sitemapFile = join(outDir, "sitemap.xml");
  if (existsSync(sitemapFile)) {
    let xml = await readFile(sitemapFile, "utf8");
    if (!xml.includes(`<loc>${base}${GPSR_FIELD_CHECK_PATH}</loc>`) && xml.includes("</urlset>")) {
      const entry = `  <url>\n    <loc>${base}${GPSR_FIELD_CHECK_PATH}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`;
      xml = xml.replace("</urlset>", `${entry}\n</urlset>`);
      await writeFile(sitemapFile, xml);
      sitemapAdded = true;
    }
  }

  const invFile = join(outDir, "data/inventory.json");
  if (existsSync(invFile)) {
    const inv = JSON.parse(await readFile(invFile, "utf8"));
    inv.sections = inv.sections || {};
    inv.sections.research = (inv.sections.research || 0) + 1;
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

  const reportFile = join(rootDir, "migrate/build-report.json");
  if (existsSync(reportFile)) {
    const report = JSON.parse(await readFile(reportFile, "utf8"));
    report.pages = (report.pages || 0) + 1;
    report.pagesWritten = (report.pagesWritten || 0) + 1;
    if (report.sitemaps) report.sitemaps.en = (report.sitemaps.en || 0) + (sitemapAdded ? 1 : 0);
    await writeFile(reportFile, JSON.stringify(report, null, 2) + "\n");
  }

  return { sitemapAdded, file, counts: data.computed };
}
