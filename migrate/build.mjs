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
  "/proof/llms-robots/": await addRootSitemap("/proof/llms-robots/"),
  "/tools/stats/": await addRootSitemap("/tools/stats/"),
};
const offerInRootSitemap = await addRootSitemap("/freelance/agent-proof-sheet/");
const leadSheetInRootSitemap = await addRootSitemap("/freelance/agent-proof-lead-sheet/");
const statsInToolsSitemap = await addSitemapUrl("tools/sitemap.xml", "/tools/stats/");
console.log(`root sitemap: /start/de/ ${sitemapAdded["/start/de/"] ? "added" : "present"}, /hire/ ${sitemapAdded["/hire/"] ? "added" : "present"}, /proof/llms-robots/ ${sitemapAdded["/proof/llms-robots/"] ? "added" : "present"}, /tools/stats/ ${sitemapAdded["/tools/stats/"] ? "added" : "present"}, /freelance/agent-proof-sheet/ ${offerInRootSitemap ? "added" : "present"}, /freelance/agent-proof-lead-sheet/ ${leadSheetInRootSitemap ? "added" : "present"}${statsInToolsSitemap ? " + added to tools sitemap" : " + present in tools sitemap"}`);

await buildToolPages();
await applyConversion({ outDir: join(ROOT, "public"), origin: ORIGIN });
console.log("conversion: /hire/ and /tools/ next step, hourly offer and JSON-LD written");
await writeFile(join(ROOT, "public", INDEXNOW_KEY_FILE), INDEXNOW_KEY + "\n");
console.log(`indexnow key file: /${INDEXNOW_KEY_FILE}`);

const inbox = await writeInbox({ root: ROOT, outDir: join(ROOT, "public"), origin: ORIGIN });
console.log(`inbox page: /inbox/ (${inbox.drafts} drafts)`);

const hits = await injectHitBeacons({ outDir: join(ROOT, "public") });
console.log(`hit beacons: ${hits.added.length} added${hits.missing.length ? `, missing: ${hits.missing.join(", ")}` : ""}`);
