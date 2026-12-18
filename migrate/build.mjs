// The static build lives in build-base.mjs. This entry point runs it and then
// adds one sentence about the paid audit to /tools/, the free tools page, so
// the sentence is written on every build and cannot drift from the snapshot.
// It also writes the two /start/ entry pages and adds them to the root sitemaps
// and the page inventory.
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeStartSite } from "./lib/start.mjs";
import { buildToolPages } from "./lib/tool-pages.mjs";
import { writeInbox } from "./lib/inbox.mjs";
import { writeAgentProofSheet } from "./lib/agent-proof-sheet.mjs";
import { writeAgentProofLeadSheet } from "./lib/agent-proof-lead-sheet.mjs";
import { writeAgentProofCaseStudy } from "./lib/agent-proof-case-study.mjs";
import { writeMandatescopePage, MANDATESCOPE_ANSWER_PATH } from "./lib/mandatescope-page.mjs";
import { writeAgentFiles } from "./lib/agent-files.mjs";
import { writeGpsrFieldCheck } from "./lib/gpsr-field-check.mjs";
import { injectHitBeacons } from "./lib/hit-beacon.mjs";
import { applyConversion } from "./lib/conversion.mjs";
import { INDEXNOW_KEY, INDEXNOW_KEY_FILE } from "./lib/indexnow.mjs";

await import("./build-base.mjs");

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ORIGIN = (process.env.SITE_ORIGIN || "https://codered-dot.github.io/income-engine").replace(/\/+$/, "");
const FILE = join(ROOT, "public/tools/index.html");
const SENTENCE =
  `The free checks read one public file or page in about two seconds; <a href="${ORIGIN}/go/audit/">the $149 audit</a> runs all eleven checks on one site of up to ten pages, writes the <code>llms.txt</code> and the exact <code>robots.txt</code> lines for that site, and emails a scored PDF report with the raw values and the fixes in order within 24 hours of the site being reachable.`;

let html = await readFile(FILE, "utf8");
if (!html.includes(SENTENCE)) {
  const note = `<p class="paid-audit-note" style="margin:14px 0 0;padding:10px 14px;border-left:3px solid #1f6f54;background:#f3f7f5;border-radius:4px;font:400 15px/1.55 ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif">${SENTENCE}</p>`;
  const lead = html.match(/<p class="lead">[\s\S]*?<\/p>/);
  if (lead) {
    const at = lead.index + lead[0].length;
    html = `${html.slice(0, at)}\n${note}${html.slice(at)}`;
  } else {
    const h1 = html.match(/<\/h1>/);
    if (h1) {
      const at = h1.index + h1[0].length;
      html = `${html.slice(0, at)}\n${note}${html.slice(at)}`;
    } else {
      html = `${note}\n${html}`;
    }
  }
  await writeFile(FILE, html);
}

const start = await writeStartSite({
  outDir: join(ROOT, "public"),
  origin: ORIGIN,
  rootDir: ROOT,
});
console.log(`start pages: en sitemap ${start.en ? "added" : "present"}, de sitemap ${start.de ? "added" : "present"}`);

const offerPage = await writeAgentProofSheet({
  outDir: join(ROOT, "public"),
  origin: ORIGIN,
  rootDir: ROOT,
});
console.log(`offer page: /freelance/agent-proof-sheet/ (sitemap ${offerPage.sitemapAdded ? "added" : "present"})`);

const leadSheetPage = await writeAgentProofLeadSheet({
  outDir: join(ROOT, "public"),
  origin: ORIGIN,
  rootDir: ROOT,
});
console.log(`niche offer page: /freelance/agent-proof-lead-sheet/ (sitemap ${leadSheetPage.sitemapAdded ? "added" : "present"})`);

const caseStudyPage = await writeAgentProofCaseStudy({
  outDir: join(ROOT, "public"),
  origin: ORIGIN,
  rootDir: ROOT,
});
console.log(`case study page: /freelance/agent-proof-case-study/ (sitemap ${caseStudyPage.sitemapAdded ? "added" : "present"})`);

// Link the case study from both offer pages. The offer page templates stay
// untouched; the links are written on every build, like the /tools/ note above.
async function addCaseStudyLinks() {
  const caseStudy = `${ORIGIN}/freelance/agent-proof-case-study/`;
  const offerFile = join(ROOT, "public/freelance/agent-proof-sheet/index.html");
  let offer = await readFile(offerFile, "utf8");
  const card = `<div class="card" data-case-study="1">
<h3>Before/after on the demo repo's real sample Sheet</h3>
<p>The fixture <code>fixtures/leads-before.csv</code> runs through the repair code: 7 raw rows become 5, with 2 duplicates removed, an impossible date cleared and one row held for review. The page shows both tables, the exact repair notes and all 14 stored guard cases, and you can rerun it yourself.</p>
<p><a href="${caseStudy}">Open the case study: one sample lead Sheet, before and after</a></p>
</div>`;
  if (!offer.includes('data-case-study="1"')) {
    const proofAnchor = '<div class="card">\n<h3>Public demo repository</h3>';
    const proofAt = offer.indexOf(proofAnchor);
    if (proofAt === -1) throw new Error("agent-proof page: proof card anchor not found");
    offer = offer.slice(0, proofAt) + card + "\n" + offer.slice(proofAt);
    const ctaAnchor = '<a class="btn" href="#proof">Check the proof</a>';
    if (offer.includes(ctaAnchor)) {
      offer = offer.replace(ctaAnchor, `${ctaAnchor}\n<a class="btn" href="${caseStudy}">See before/after</a>`);
    }
    const footAnchor = `<a href="${ORIGIN}/tools/">Free tools</a>`;
    if (offer.includes(footAnchor)) {
      offer = offer.replace(footAnchor, `${footAnchor}\n<a href="${caseStudy}">Case study</a>`);
    }
    await writeFile(offerFile, offer);
  }

  const leadFile = join(ROOT, "public/freelance/agent-proof-lead-sheet/index.html");
  let lead = await readFile(leadFile, "utf8");
  if (!lead.includes('data-case-study="1"')) {
    const anchor = '<p class="small">The demo is a lead-write guard:';
    const at = lead.indexOf(anchor);
    if (at === -1) throw new Error("agent-proof lead page: proof note anchor not found");
    const note = `<p data-case-study="1">Before/after walk-through on the demo repo's sample lead Sheet: <a href="${caseStudy}">case study: one sample Sheet, before and after</a>.</p>\n`;
    lead = lead.slice(0, at) + note + lead.slice(at);
    await writeFile(leadFile, lead);
  }
  return { offer: offer.includes(caseStudy), lead: lead.includes(caseStudy) };
}
const caseStudyLinks = await addCaseStudyLinks();
console.log(`case study links: offer page ${caseStudyLinks.offer ? "ok" : "missing"}, lead-sheet page ${caseStudyLinks.lead ? "ok" : "missing"}`);

const mandatescopePage = await writeMandatescopePage({
  outDir: join(ROOT, "public"),
  origin: ORIGIN,
  rootDir: ROOT,
});
console.log(`mandatescope pages: /mandatescope/ and ${MANDATESCOPE_ANSWER_PATH} (sitemap +${mandatescopePage.sitemapAdded}, llms.txt ${mandatescopePage.llmsListed ? "added" : "present"})`);

const researchBrief = await writeGpsrFieldCheck({
  outDir: join(ROOT, "public"),
  origin: ORIGIN,
  rootDir: ROOT,
});
console.log(`research brief: /research/gpsr-field-check/ (sitemap ${researchBrief.sitemapAdded ? "added" : "present"}, ${researchBrief.counts.total} pages, ${researchBrief.counts.gapRows}/${researchBrief.counts.assessable} gap)`);

// The root sitemap must also list the German entry page and the hire section.
const today = new Date().toISOString().slice(0, 10);
async function addSitemapUrl(rel, sitePath) {
  const file = join(ROOT, "public", rel);
  let xml = await readFile(file, "utf8");
  if (xml.includes(`<loc>${ORIGIN}${sitePath}</loc>`)) return false;
  if (!xml.includes("</urlset>")) return false;
  const entry = `  <url>\n    <loc>${ORIGIN}${sitePath}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`;
  xml = xml.replace("</urlset>", `${entry}\n</urlset>`);
  await writeFile(file, xml);
  return true;
}
async function addRootSitemap(sitePath) {
  return addSitemapUrl("sitemap.xml", sitePath);
}
const sitemapAdded = {
  "/start/de/": await addRootSitemap("/start/de/"),
  "/hire/": await addRootSitemap("/hire/"),
  "/hire/de/": await addSitemapUrl("sitemap-de.xml", "/hire/de/"),
  "/hire/de/terms/": await addSitemapUrl("sitemap-de.xml", "/hire/de/terms/"),
  "/hire/de/privacy/": await addSitemapUrl("sitemap-de.xml", "/hire/de/privacy/"),
  "/proof/llms-robots/": await addRootSitemap("/proof/llms-robots/"),
  "/tools/stats/": await addRootSitemap("/tools/stats/"),
};
const offerInRootSitemap = await addRootSitemap("/freelance/agent-proof-sheet/");
const leadSheetInRootSitemap = await addRootSitemap("/freelance/agent-proof-lead-sheet/");
const caseStudyInRootSitemap = await addRootSitemap("/freelance/agent-proof-case-study/");
const mandatescopeInRootSitemap = await addRootSitemap("/mandatescope/");
const mandatescopeAnswerInRootSitemap = await addRootSitemap(MANDATESCOPE_ANSWER_PATH);
const statsInToolsSitemap = await addSitemapUrl("tools/sitemap.xml", "/tools/stats/");
console.log(`root sitemap: /start/de/ ${sitemapAdded["/start/de/"] ? "added" : "present"}, /hire/ ${sitemapAdded["/hire/"] ? "added" : "present"}, /proof/llms-robots/ ${sitemapAdded["/proof/llms-robots/"] ? "added" : "present"}, /tools/stats/ ${sitemapAdded["/tools/stats/"] ? "added" : "present"}, /freelance/agent-proof-sheet/ ${offerInRootSitemap ? "added" : "present"}, /freelance/agent-proof-lead-sheet/ ${leadSheetInRootSitemap ? "added" : "present"}, /freelance/agent-proof-case-study/ ${caseStudyInRootSitemap ? "added" : "present"}, /mandatescope/ ${mandatescopeInRootSitemap ? "added" : "present"}, ${MANDATESCOPE_ANSWER_PATH} ${mandatescopeAnswerInRootSitemap ? "added" : "present"}${statsInToolsSitemap ? " + added to tools sitemap" : " + present in tools sitemap"}`);

console.log(`german sitemap: /hire/de/ ${sitemapAdded["/hire/de/"] ? "added" : "present"}, /hire/de/terms/ ${sitemapAdded["/hire/de/terms/"] ? "added" : "present"}, /hire/de/privacy/ ${sitemapAdded["/hire/de/privacy/"] ? "added" : "present"}`);

await buildToolPages();
const agentFiles = await writeAgentFiles({ outDir: join(ROOT, "public"), origin: ORIGIN });
console.log(`agent files: llms-full.txt ${agentFiles.bytes} bytes, MCP server card, llms.txt actors ${agentFiles.actorsAdded ? "added" : "present"}`);
await applyConversion({ outDir: join(ROOT, "public"), origin: ORIGIN });
console.log("conversion: home start band, /hire/ and /tools/ next step, hourly offer and JSON-LD written");
await writeFile(join(ROOT, "public", INDEXNOW_KEY_FILE), INDEXNOW_KEY + "\n");
console.log(`indexnow key file: /${INDEXNOW_KEY_FILE}`);

const inbox = await writeInbox({ root: ROOT, outDir: join(ROOT, "public"), origin: ORIGIN });
console.log(`inbox page: /inbox/ (${inbox.drafts} drafts)`);

const hits = await injectHitBeacons({ outDir: join(ROOT, "public") });
console.log(`hit beacons: ${hits.added.length} added${hits.missing.length ? `, missing: ${hits.missing.join(", ")}` : ""}`);
