// Gate B sample selection (run BEFORE any field fetch/scoring).
// Rule (pre-registered): 50 public product detail URLs, 25 footwear/apparel + 25 battery products.
// Each URL enters only if a plain GET with the test UA returns HTTP 200 + HTML.
// No product fields are read here. Outputs sample.json + selection-log.json.
import { writeFileSync } from "node:fs";

const UA = "PTPFieldTestBot/1.0 (+https://github.com/codered-dot/income-engine; public field test)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const QUOTA = 5;

async function get(url, accept) {
  const res = await fetch(url, {
    headers: { "user-agent": UA, accept: accept || "*/*", "accept-language": "de-DE,de;q=0.9,en;q=0.5" },
    redirect: "follow",
    signal: AbortSignal.timeout(30000),
  });
  // Read and discard body. Only status/content-type are inspected.
  await res.arrayBuffer().catch(() => {});
  return { status: res.status, type: (res.headers.get("content-type") || "").toLowerCase() };
}

async function locs(url) {
  const res = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`sitemap ${url} HTTP ${res.status}`);
  const t = await res.text();
  return [...t.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));
}

const shops = [
  // Footwear / apparel
  { shop: "hessnatur.com", category: "footwear_apparel", sitemaps: ["https://www.hessnatur.com/de/sitemap/Product-de-EUR.xml"], include: /^https:\/\/www\.hessnatur\.com\/de\/.+\/p\/\d+$/, exclude: null },
  { shop: "vaude.com", category: "footwear_apparel", sitemaps: ["https://www.vaude.com/media/sitemap/vaude_de_de.xml"], include: /^https:\/\/www\.vaude\.com\/de\/de\/\d{5}-[^/]+\.html$/, exclude: /(rucksack|packsack|pack-|tasche|gurt|beutel|huelle|schlafsack|zelt|isomatte|matte|stuhl|tisch|flasche|becher|geschirr|besteck|tarp|hammock)/i },
  { shop: "skechers.de", category: "footwear_apparel", sitemaps: ["https://www.skechers.de/sitemap_0-product.xml"], include: /^https:\/\/www\.skechers\.de\/.+\/\d+\.html$/, exclude: null },
  { shop: "grundstoff.net", category: "footwear_apparel", sitemaps: ["https://www.grundstoff.net/web/sitemap/shop-1/sitemap-1.xml.gz"], include: /^https:\/\/www\.grundstoff\.net\/[a-z0-9-]+\/[a-z0-9-]+\/\d+\/[a-z0-9-]+$/, exclude: /\/accessoires\//i },
  { shop: "camper.com", category: "footwear_apparel", sitemaps: ["https://www.camper.com/de_DE/products.xml"], include: /^https:\/\/www\.camper\.com\/de_DE\/.+\/camper-[A-Za-z0-9_-]+$/, exclude: null },
  // Battery products
  { shop: "bosch-professional.com", category: "battery", sitemaps: ["https://www.bosch-professional.com/de/de/sitemaps/products-sitemaps.xml"], include: /^https:\/\/www\.bosch-professional\.com\/de\/de\/products\/.*(gba|procore|pack-akku).*/i, exclude: /(adapter|protektor|klinge|schere|set|gal-|tasche|werkzeug)/i },
  { shop: "anker.com", category: "battery", sitemaps: ["https://www.anker.com/server-sitemap-index-products.xml"], include: /^https:\/\/www\.anker\.com\/eu-en\/products\/.*(power-bank|powerbank|solix|battery)/i, exclude: null },
  { shop: "rosebikes.de", category: "battery", sitemaps: ["https://www.rosebikes.de/sitemap.xml"], include: /^https:\/\/www\.rosebikes\.de\/p\/.*(akkupack|akku-intern|btr1-akku|power-pack|powerpack|powertube|bt-dn300).*/i, exclude: /(kabel|halter|abdeck|huelle|schutzhuelle|tasche|cover|bag|kit|set|stirnlampe)/i },
  { shop: "canyon.com", category: "battery", sitemaps: ["https://www.canyon.com/sitemap-de_DE.xml"], include: /^https:\/\/www\.canyon\.com\/de-de\/e-bikes\/.+\.html$/, exclude: null },
  { shop: "kalkhoff-bikes.com", category: "battery", sitemaps: ["https://www.kalkhoff-bikes.com/media/sitemaps/location_0_sitemap_de_de.xml"], include: /^https:\/\/www\.kalkhoff-bikes\.com\/de_de\/[a-z0-9-]+$/, exclude: /(e-bikes|lightweight|storyblok|bedienungsanleitungen|tour-registration|front-carrier|vertrag|dein-|barrierefreiheit|data-act|bedingungen|moves-your|no-route|agb|nutzungsbedingungen|instagram|service|impressum|datenschutz|leichtes|all-about|beratung|mach-das)/i },
];

const out = [];
const log = { generatedAt: null, userAgent: UA, shops: [] };
let fN = 0;
let bN = 0;
const used = new Set();

for (const s of shops) {
  const entry = { shop: s.shop, category: s.category, sitemaps: s.sitemaps, matched: 0, tried: [], picked: [] };
  let urls = [];
  try {
    for (const sm of s.sitemaps) {
      const all = await locs(sm);
      await sleep(1100);
      let f = all.filter((u) => s.include.test(u));
      if (s.exclude) f = f.filter((u) => !s.exclude.test(u));
      urls.push(...f);
    }
  } catch (e) {
    entry.error = String(e.message || e);
    log.shops.push(entry);
    continue;
  }
  urls = [...new Set(urls)];
  entry.matched = urls.length;
  if (urls.length < QUOTA) {
    entry.error = `only ${urls.length} matching URLs`;
    log.shops.push(entry);
    continue;
  }
  // Evenly spaced deterministic pick with next-nearest fallback if availability fails.
  const n = urls.length;
  const usedIdx = new Set();
  const pickIdx = (k) => {
    const target = Math.floor(((k + 0.5) * n) / QUOTA);
    for (let d = 0; d < n; d++) {
      for (const cand of d === 0 ? [target] : [target + d, target - d]) {
        if (cand >= 0 && cand < n && !usedIdx.has(cand)) return cand;
      }
    }
    return -1;
  };
  let got = 0;
  let k = 0;
  await sleep(2000);
  while (got < QUOTA && k < QUOTA * 4) {
    const idx = pickIdx(k);
    k++;
    if (idx < 0) break;
    usedIdx.add(idx);
    const url = urls[idx];
    if (used.has(url)) continue;
    let ok = false;
    try {
      const r = await get(url, "text/html,application/xhtml+xml");
      await sleep(1100);
      ok = r.status === 200 && r.type.includes("text/html");
      entry.tried.push({ url, sitemapIndex: idx, httpStatus: r.status, contentType: r.type, accepted: ok });
    } catch (e) {
      entry.tried.push({ url, sitemapIndex: idx, error: String(e.message || e) });
    }
    if (ok) {
      used.add(url);
      const id = s.category === "footwear_apparel" ? `F${String(++fN).padStart(2, "0")}` : `B${String(++bN).padStart(2, "0")}`;
      out.push({ id, category: s.category, shop: s.shop, url, availabilityCheck: entry.tried[entry.tried.length - 1] });
      entry.picked.push(id);
      got++;
    }
  }
  entry.pickedCount = got;
  log.shops.push(entry);
}

log.generatedAt = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
log.counts = { total: out.length, footwear_apparel: fN, battery: bN };
writeFileSync(new URL("./sample.json", import.meta.url), JSON.stringify({ generatedAt: log.generatedAt, userAgent: UA, counts: log.counts, records: out }, null, 2) + "\n");
writeFileSync(new URL("./selection-log.json", import.meta.url), JSON.stringify(log, null, 2) + "\n");
console.log(JSON.stringify({ counts: log.counts, shops: log.shops.map((s) => ({ shop: s.shop, matched: s.matched, picked: s.pickedCount, tried: s.tried.length, error: s.error })) }, null, 2));
