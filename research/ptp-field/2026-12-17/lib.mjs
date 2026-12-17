// Shared helpers for the Gate B field test (frozen rules: ./preregistration.md).
export const UA = "PTPFieldTestBot/1.0 (+https://github.com/codered-dot/income-engine; public field test)";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const nowUtc = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

// ---------- robots.txt ----------
export function parseRobots(txt) {
  const groups = [];
  let cur = null;
  let lastAgent = false;
  for (const rawLine of txt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const val = m[2].trim();
    if (key === "user-agent") {
      if (!lastAgent || !cur) {
        cur = { agents: [], rules: [] };
        groups.push(cur);
      }
      cur.agents.push(val.toLowerCase());
      lastAgent = true;
    } else if (key === "allow" || key === "disallow") {
      lastAgent = false;
      if (cur) cur.rules.push({ allow: key === "allow", path: val });
    }
  }
  return groups;
}
export function isAllowed(robotsTxt, uaToken, pathWithQuery) {
  // RFC 9309 style: pick group matching our product token, else '*'; longest matching rule wins; Allow wins ties.
  const groups = parseRobots(robotsTxt);
  const tok = uaToken.toLowerCase();
  const pick = (pred) => groups.filter((g) => g.agents.some(pred));
  let chosen = pick((a) => a !== "*" && tok.startsWith(a));
  if (chosen.length === 0) chosen = pick((a) => a === "*");
  if (chosen.length === 0) return { allowed: true, matchedRule: null };
  const rules = chosen.flatMap((g) => g.rules).filter((r) => r.path !== "");
  const path = pathWithQuery || "/";
  let best = null;
  for (const r of rules) {
    const p = r.path;
    let match = false;
    if (p.includes("*") || p.endsWith("$")) {
      let re = "^" + p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
      if (re.endsWith("\\$")) re = re.slice(0, -2) + "$";
      match = new RegExp(re).test(path);
    } else {
      match = path.startsWith(p);
    }
    if (match) {
      if (!best || p.length > best.path.length || (p.length === best.path.length && r.allow && !best.allow)) best = r;
    }
  }
  if (!best) return { allowed: true, matchedRule: null };
  return { allowed: best.allow, matchedRule: `${best.allow ? "Allow" : "Disallow"}: ${best.path}` };
}

// ---------- text helpers ----------
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", auml: "ä", ouml: "ö", uuml: "ü", Auml: "Ä", Ouml: "Ö", Uuml: "Ü", szlig: "ß", copy: "©", reg: "®", trade: "™", euro: "€", ndash: "–", mdash: "—", hellip: "…", laquo: "«", raquo: "»", bdquo: "„", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", times: "×", deg: "°", sup2: "²", sup3: "³", middot: "·", bull: "•", shy: "" };
export function decodeEntities(s) {
  return String(s).replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]+);/g, (m, e) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try { return String.fromCodePoint(code); } catch { return m; }
    }
    return Object.prototype.hasOwnProperty.call(NAMED, e) ? NAMED[e] : m;
  });
}
export function stripTags(html) {
  let s = String(html);
  s = s.replace(/<!--[\s\S]*?-->/g, " ");
  s = s.replace(/<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ");
  s = s.replace(/<\s*(br|hr)\b[^>]*>/gi, "\n");
  s = s.replace(/<\/?\s*(p|div|li|ul|ol|tr|td|th|table|thead|tbody|h[1-6]|section|article|header|footer|main|nav|aside|dt|dd|dl|option|label|button|form)\b[^>]*>/gi, "\n");
  s = s.replace(/<[^>]+>/g, " ");
  s = decodeEntities(s);
  s = s.replace(/\u00a0/g, " ");
  s = s.replace(/[ \t\f\v]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{2,}/g, "\n");
  return s.trim();
}
export function flat(text) {
  return String(text).replace(/\s+/g, " ").trim();
}
export function metaTags(html) {
  const out = {};
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    const key = (tag.match(/\b(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i) || [])[1];
    const content = (tag.match(/\bcontent\s*=\s*["']([^"']*)["']/i) || [])[1];
    if (!key) continue;
    const k = key.toLowerCase();
    if (content !== undefined && out[k] === undefined) out[k] = decodeEntities(content);
  }
  return out;
}
export function anchors(html) {
  const out = [];
  for (const m of html.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a\s*>/gi)) {
    out.push({ href: decodeEntities(m[1]).trim(), text: flat(stripTags(m[2])).slice(0, 200) });
  }
  return out;
}

// ---------- GTIN ----------
export function gtinCheckDigitValid(g) {
  if (typeof g !== "string" || !/^\d+$/.test(g)) return false;
  if (![8, 12, 13, 14].includes(g.length)) return false;
  const d = g.split("").map(Number);
  const check = d.pop();
  let sum = 0;
  let w = 3;
  for (let i = d.length - 1; i >= 0; i--) {
    sum += d[i] * w;
    w = w === 3 ? 1 : 3;
  }
  return (10 - (sum % 10)) % 10 === check;
}

// ---------- JSON-LD ----------
export function jsonLdBlocks(html) {
  const blocks = [];
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']?([^"'\s>]+)["']?[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
    const type = m[1].toLowerCase();
    if (type !== "application/ld+json" && type !== "application/vc+ld+json") continue;
    const raw = m[2].trim();
    const blk = { type, raw };
    try {
      blk.data = JSON.parse(raw);
      blk.valid = true;
    } catch (e) {
      blk.valid = false;
      blk.parseError = String(e.message || e);
    }
    blocks.push(blk);
  }
  return blocks;
}
const PRODUCT_TYPES = ["product", "productgroup", "individualproduct"];
function typesOf(node) {
  const t = node["@type"];
  return (Array.isArray(t) ? t : [t]).filter(Boolean).map((x) => String(x).toLowerCase());
}
export function collectNodes(data, pred, out = []) {
  if (Array.isArray(data)) {
    for (const x of data) collectNodes(x, pred, out);
  } else if (data && typeof data === "object") {
    if (pred(data)) out.push(data);
    for (const v of Object.values(data)) collectNodes(v, pred, out);
  }
  return out;
}
export function productNodes(blocks) {
  const out = [];
  for (const b of blocks) {
    if (!b.valid) continue;
    for (const n of collectNodes(b.data, (o) => typesOf(o).some((t) => PRODUCT_TYPES.includes(t)))) {
      out.push({ node: n, raw: b.raw, type: "jsonld" });
    }
  }
  return out;
}
function firstStr(v) {
  if (v == null) return null;
  if (typeof v === "string") return v.trim() || null;
  if (typeof v === "number") return String(v);
  if (Array.isArray(v)) {
    for (const x of v) {
      const r = firstStr(x);
      if (r) return r;
    }
    return null;
  }
  if (typeof v === "object") return firstStr(v.name) || firstStr(v.url) || firstStr(v["@value"]) || null;
  return null;
}
export function jsonLdStrings(data, out = []) {
  if (typeof data === "string") out.push(data);
  else if (Array.isArray(data)) for (const x of data) jsonLdStrings(x, out);
  else if (data && typeof data === "object") for (const v of Object.values(data)) jsonLdStrings(v, out);
  return out;
}

// ---------- country ----------
export const EU_EEA = new Set(["AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE", "IS", "LI", "NO"]);
const COUNTRY_NAMES = [
  ["Deutschland", "DE"], ["Germany", "DE"], ["Österreich", "AT"], ["Oesterreich", "AT"], ["Austria", "AT"], ["Schweiz", "CH"], ["Switzerland", "CH"], ["Niederlande", "NL"], ["Netherlands", "NL"], ["Frankreich", "FR"], ["France", "FR"], ["Italien", "IT"], ["Italy", "IT"], ["Polen", "PL"], ["Poland", "PL"], ["Tschechien", "CZ"], ["Czechia", "CZ"], ["Czech Republic", "CZ"], ["Spanien", "ES"], ["Spain", "ES"], ["Schweden", "SE"], ["Sweden", "SE"], ["Dänemark", "DK"], ["Denmark", "DK"], ["Belgien", "BE"], ["Belgium", "BE"], ["Portugal", "PT"], ["Rumänien", "RO"], ["Romania", "RO"], ["Ungarn", "HU"], ["Hungary", "HU"], ["Slowakei", "SK"], ["Slovakia", "SK"], ["Slowenien", "SI"], ["Slovenia", "SI"], ["Kroatien", "HR"], ["Croatia", "HR"], ["Bulgarien", "BG"], ["Bulgaria", "BG"], ["Griechenland", "GR"], ["Greece", "GR"], ["Finnland", "FI"], ["Finland", "FI"], ["Estland", "EE"], ["Estonia", "EE"], ["Lettland", "LV"], ["Latvia", "LV"], ["Litauen", "LT"], ["Lithuania", "LT"], ["Luxemburg", "LU"], ["Luxembourg", "LU"], ["Malta", "MT"], ["Zypern", "CY"], ["Cyprus", "CY"], ["Irland", "IE"], ["Ireland", "IE"], ["Norwegen", "NO"], ["Norway", "NO"], ["Island", "IS"], ["Iceland", "IS"], ["Liechtenstein", "LI"], ["Vereinigtes Königreich", "GB"], ["United Kingdom", "GB"], ["Großbritannien", "GB"], ["USA", "US"], ["Vereinigte Staaten", "US"], ["United States", "US"], ["China", "CN"], ["Volksrepublik China", "CN"], ["Taiwan", "TW"], ["Vietnam", "VN"], ["Türkei", "TR"], ["Turkey", "TR"], ["Indien", "IN"], ["India", "IN"], ["Japan", "JP"], ["Südkorea", "KR"], ["South Korea", "KR"], ["Korea", "KR"], ["Kambodscha", "KH"], ["Cambodia", "KH"], ["Bangladesch", "BD"], ["Bangladesh", "BD"], ["Pakistan", "PK"], ["Tunesien", "TN"], ["Tunisia", "TN"], ["Marokko", "MA"], ["Morocco", "MA"], ["Mexiko", "MX"], ["Mexico", "MX"], ["Indonesien", "ID"], ["Indonesia", "ID"], ["Philippinen", "PH"], ["Philippines", "PH"], ["Thailand", "TH"], ["Malaysia", "MY"], ["Sri Lanka", "LK"], ["Äthiopien", "ET"], ["Ethiopia", "ET"], ["Tansania", "TZ"], ["Tanzania", "TZ"], ["Peru", "PE"], ["Kolumbien", "CO"], ["Colombia", "CO"], ["Brasilien", "BR"], ["Brazil", "BR"], ["Kanada", "CA"], ["Canada", "CA"], ["Australien", "AU"], ["Australia", "AU"],
];
export function normalizeCountry(c) {
  if (!c) return null;
  let s = typeof c === "object" ? firstStr(c.name) || firstStr(c) : String(c);
  if (!s) return null;
  s = s.trim();
  if (/^[A-Za-z]{2}$/.test(s)) return s.toUpperCase();
  for (const [name, code] of COUNTRY_NAMES) {
    if (new RegExp(`(^|[^A-Za-zÄÖÜäöüß])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-zÄÖÜäöüß]|$)`).test(s)) return code;
  }
  return null;
}
export function countryFromText(win) {
  if (!win) return null;
  let best = null;
  for (const [name, code] of COUNTRY_NAMES) {
    const m = win.match(new RegExp(`(^|[^A-Za-zÄÖÜäöüß])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-zÄÖÜäöüß]|$)`));
    if (m && (best === null || m.index < best.index)) best = { index: m.index, code };
  }
  if (best) return best.code;
  const iso = win.match(/\b(DE|AT|CH|CN|TW|VN|TR|IN|JP|KR|US|GB|NL|FR|IT|PL|CZ|ES|SE|DK|BE|PT|RO|HU|SK|SI|HR|BG|GR|FI|EE|LV|LT|LU|MT|CY|IE|NO|IS|LI)\b/);
  if (iso) return iso[1];
  return null;
}

// ---------- extraction from one saved HTML page ----------
export function extractPage(html, url) {
  const text = stripTags(html);
  const flatText = flat(text);
  const meta = metaTags(html);
  const hrefs = anchors(html);
  const blocks = jsonLdBlocks(html);
  const products = productNodes(blocks);
  const ev = {}; // evidence snippets

  // structured GTIN values
  const gtinCands = [];
  for (const { node } of products) {
    const offerObjs = [];
    const pushOffers = (o) => {
      if (!o) return;
      if (Array.isArray(o)) o.forEach(pushOffers);
      else if (typeof o === "object") offerObjs.push(o);
    };
    pushOffers(node.offers);
    for (const obj of [node, ...offerObjs]) {
      for (const k of ["gtin", "gtin8", "gtin12", "gtin13", "gtin14"]) {
        const v = obj[k];
        const arr = Array.isArray(v) ? v : [v];
        for (const x of arr) {
          if (x == null) continue;
          const s = String(x).trim();
          if (/^\d{8}$|^\d{12}$|^\d{13}$|^\d{14}$/.test(s)) gtinCands.push({ gtin: s, source: "jsonld", key: k });
        }
      }
    }
  }
  // meta GTIN fallback (frozen rules)
  for (const k of ["product:retailer_item_id", "gtin13"]) {
    const v = meta[k];
    if (v && /^\d{8}$|^\d{12}$|^\d{13}$|^\d{14}$/.test(v.trim())) gtinCands.push({ gtin: v.trim(), source: "meta", key: k });
  }
  // dedupe by gtin preserving order
  const structGtins = [];
  for (const c of gtinCands) if (!structGtins.some((x) => x.gtin === c.gtin)) structGtins.push(c);
  const validStructGtins = structGtins.filter((c) => gtinCheckDigitValid(c.gtin));
  const gtin = structGtins.length ? structGtins[0].gtin : null;
  const gtinValid = gtin ? gtinCheckDigitValid(gtin) : false;
  if (gtin) ev.gtin = { value: gtin, valid: gtinValid, source: structGtins[0].source, key: structGtins[0].key };

  // GS1 Digital Link: hrefs + JSON-LD strings
  const dlCands = [];
  const dlRe = /(?:https?:)?\/\/[^\s"'<>]*id\.gs1\.org\/01\/(\d{8,14})(?:[^\s"'<>]*)/i;
  for (const a of hrefs) {
    const m = a.href.match(dlRe);
    if (m) dlCands.push({ link: m[0].startsWith("//") ? "https:" + m[0] : m[0], gtin: m[1], source: "href" });
  }
  for (const b of blocks) {
    if (!b.valid) continue;
    for (const s of jsonLdStrings(b.data)) {
      const m = String(s).match(dlRe);
      if (m) dlCands.push({ link: m[0].startsWith("//") ? "https:" + m[0] : m[0], gtin: m[1], source: "jsonld" });
    }
  }
  const gs1DigitalLink = dlCands.length ? dlCands[0] : null;
  if (gs1DigitalLink) ev.gs1DigitalLink = { link: gs1DigitalLink.link, gtinFromLink: gs1DigitalLink.gtin, source: gs1DigitalLink.source };
  const identityValid = (gtin !== null && gtinValid) || gs1DigitalLink !== null;

  // JSON-LD Product/Offer presence + offer info
  const hasProductLd = products.length > 0;
  let offerInfo = null;
  for (const { node } of products) {
    const offerObjs = [];
    const pushOffers = (o) => {
      if (!o) return;
      if (Array.isArray(o)) o.forEach(pushOffers);
      else if (typeof o === "object") offerObjs.push(o);
    };
    pushOffers(node.offers);
    for (const o of offerObjs) {
      const price = o.price ?? o.lowPrice ?? o.highPrice;
      const availability = o.availability || null;
      if (price != null || availability) {
        offerInfo = { price: price != null ? String(price) : null, priceCurrency: o.priceCurrency || null, availability: availability ? String(availability) : null };
        break;
      }
    }
    if (offerInfo) break;
  }
  const hasOfferLd = !!offerInfo;
  if (hasOfferLd) ev.offer = offerInfo;

  // productIdentity
  let productIdentity = null;
  for (const { node } of products) {
    const name = firstStr(node.name);
    let image = null;
    const im = node.image;
    if (typeof im === "string") image = im;
    else if (Array.isArray(im)) image = firstStr(im);
    else if (im && typeof im === "object") image = firstStr(im.url) || firstStr(im.contentUrl) || firstStr(im);
    if (name && image) {
      productIdentity = { name, image, source: "jsonld" };
      break;
    }
  }
  if (!productIdentity && meta["og:title"] && meta["og:image"]) {
    productIdentity = { name: meta["og:title"], image: meta["og:image"], source: "meta" };
  }
  if (productIdentity) ev.productIdentity = productIdentity;

  // manufacturer / brand structured
  const mans = [];
  const brands = [];
  for (const { node } of products) {
    if (node.manufacturer) mans.push(node.manufacturer);
    if (node.brand) brands.push(node.brand);
  }
  const manNameStruct = mans.map((x) => firstStr(x)).find(Boolean) || null;
  const brandNameStruct = brands.map((x) => firstStr(x)).find(Boolean) || null;
  let manufacturerName = manNameStruct || brandNameStruct || null;
  let manufacturerNameSource = manNameStruct ? "jsonld:manufacturer.name" : brandNameStruct ? "jsonld:brand.name" : null;
  if (manufacturerName) ev.manufacturerName = { value: manufacturerName, source: manufacturerNameSource };
  // labelled text for manufacturer (frozen: labelled `Hersteller:` / `Manufacturer:` / `Inverkehrbringer:`; colon or own-line label)
  const labelManColon = text.match(/(?:Hersteller|Manufacturer|Inverkehrbringer)\s*:\s*([^\n]{2,300})/);
  const labelManLine = text.match(/(?:^|\n)\s*(?:Hersteller|Manufacturer|Inverkehrbringer)\s*\n\s*([^\n]{2,300})/);
  const labelManMatch = labelManColon || labelManLine;
  let labelManVal = labelManMatch ? flat(labelManMatch[1]).trim() : null;
  if (labelManVal) {
    labelManVal = (labelManVal.split(",")[0] || labelManVal).trim().slice(0, 100);
    if (labelManVal.length < 2) labelManVal = null;
  }
  if (!manufacturerName && labelManVal) {
    manufacturerName = labelManVal;
    manufacturerNameSource = "text:label";
    ev.manufacturerName = { value: manufacturerName, source: "text:label", snippet: flat(labelManMatch[0]).slice(0, 220) };
  }

  // manufacturerAddress (structured first)
  let manufacturerAddress = null;
  let addressSource = null;
  let manufacturerCountry = null;
  for (const m of mans) {
    if (!m || typeof m !== "object") continue;
    const a = m.address;
    if (a) {
      if (typeof a === "string" && a.trim()) {
        manufacturerAddress = a.trim();
        addressSource = "jsonld:manufacturer.address";
      } else if (typeof a === "object") {
        const parts = [a.streetAddress, a.postalCode, a.addressLocality, a.addressRegion, a.addressCountry].filter(Boolean).map((x) => (typeof x === "object" ? firstStr(x) : String(x)));
        if (parts.length) {
          manufacturerAddress = parts.join(", ");
          addressSource = "jsonld:manufacturer.address";
        }
        if (a.addressCountry) manufacturerCountry = normalizeCountry(a.addressCountry);
      }
    }
    if (!manufacturerAddress && (m.email || m.url)) {
      manufacturerAddress = String(m.email || m.url);
      addressSource = m.email ? "jsonld:manufacturer.email" : "jsonld:manufacturer.url";
    }
    if (!manufacturerCountry && m.address && typeof m.address === "object" && m.address.addressCountry) manufacturerCountry = normalizeCountry(m.address.addressCountry);
  }
  // labelled text block for address / country (same label match; country read before any responsible-person part)
  let labelCtx = labelManMatch ? text.slice(labelManMatch.index, labelManMatch.index + 320) : null;
  if (labelCtx) {
    const manPart = labelCtx.split(/\b(?:EU-)?Verantwortlich/i)[0];
    const email = manPart.match(/[\w.+-]+@[\w-]+\.[\w.-]+/);
    const url2 = manPart.match(/https?:\/\/[^\s"'<>)]+|www\.[a-z0-9-]+(?:\.[a-z0-9-]+)+/i);
    const postal = /\b\d{4,5}\b/.test(manPart) && /(straße|strasse|str\.|weg|allee|platz|gasse|ring|damm|ufer|street|road|avenue|lane|drive|blvd)/i.test(manPart);
    if (!manufacturerAddress && (email || url2 || postal)) {
      manufacturerAddress = (email && email[0]) || (url2 && url2[0]) || "postal address in labelled text";
      addressSource = "text:label";
    }
    if (!manufacturerCountry) manufacturerCountry = countryFromText(flat(manPart));
    if (manufacturerAddress && addressSource === "text:label") ev.manufacturerAddress = { value: manufacturerAddress, source: "text:label", snippet: manPart.slice(0, 240) };
  }
  if (manufacturerAddress && addressSource && addressSource !== "text:label") ev.manufacturerAddress = { value: manufacturerAddress, source: addressSource };
  if (manufacturerCountry) ev.manufacturerCountry = { value: manufacturerCountry, source: manufacturerCountry ? (mans.length ? "jsonld/text" : "text") : null };

  // safetyInformation (frozen: labelled safety text; generic pointers, nav, cookie or shipping notices do not count)
  let safetyInformation = null;
  const safetyLabel = "(?:Sicherheitshinweise?|Warnhinweise?|Sicherheitsinformationen|Safety information|Safety warnings)";
  const safetyColon = text.match(new RegExp(safetyLabel + "\\s*:\\s*([^\\n]{10,320})", "i"));
  const safetyLine = text.match(new RegExp("(?:^|\\n)\\s*" + safetyLabel + "\\s*\\n\\s*([^\\n]{10,320})", "i"));
  const substantiveSafety = (raw) => {
    const v = flat(String(raw)).replace(/^[:\-–]\s*/, "").trim();
    if (v.length < 20 || v.split(/\s+/).length < 4) return null;
    if (/^(der Betriebsanleitung|beachten|zum Produkt|download|safety instructions|finden Sie|siehe|beachten Sie|in der Betriebsanleitung)/i.test(v)) return null;
    if (/^(cookie|versandkosten|shipping)/i.test(v)) return null;
    return v;
  };
  for (const sm of [safetyColon, safetyLine]) {
    if (!safetyInformation && sm) {
      const val = substantiveSafety(sm[1]);
      if (val) {
        safetyInformation = { text: val.slice(0, 300), source: "text:label" };
        ev.safetyInformation = { source: "text:label", snippet: flat(sm[0]).slice(0, 260) };
      }
    }
  }
  if (!safetyInformation) {
    const gpsrRe = /\bGPSR\b/g;
    let gm;
    while ((gm = gpsrRe.exec(text))) {
      const win = flat(text.slice(gm.index, gm.index + 220));
      if (/sicherheit|warn|safety|warning|produktsicherheit|verordnung|regulation/i.test(win) && win.length > 25) {
        safetyInformation = { text: win.slice(0, 260), source: "text:gpsr" };
        ev.safetyInformation = { source: "text:gpsr", snippet: win.slice(0, 240) };
        break;
      }
    }
  }
  if (!safetyInformation) {
    for (const { node } of products) {
      for (const [k, v] of Object.entries(node)) {
        if (/safety/i.test(k) && v != null && (typeof v === "string" || typeof v === "object")) {
          const s = firstStr(v);
          if (s) {
            safetyInformation = { text: s.slice(0, 300), source: `jsonld:${k}` };
            ev.safetyInformation = { source: `jsonld:${k}`, snippet: s.slice(0, 240) };
            break;
          }
        }
      }
      if (safetyInformation) break;
    }
  }
  function m2clean(x) { return flat(String(x)).replace(/^[:\-–]\s*/, "").trim(); }

  // euResponsiblePerson
  let euResponsiblePerson = null;
  for (const { node } of products) {
    const v = node.euResponsiblePerson || node.responsiblePerson;
    const s = v ? firstStr(v) : null;
    if (s) {
      euResponsiblePerson = { value: s.slice(0, 200), source: "jsonld" };
      break;
    }
  }
  const euRPRe = /(EU-Verantwortlicher|Verantwortliche Person|Verantwortlicher|EU responsible person)\s*:\s*([^\n]{3,220})/i;
  const em = text.match(euRPRe);
  if (!euResponsiblePerson && em) {
    euResponsiblePerson = { value: flat(em[2]).slice(0, 200), source: "text:label", snippet: flat(em[0]).slice(0, 240) };
  }
  if (!euResponsiblePerson) {
    const euRPLine = text.match(/(?:^|\n)\s*(EU-Verantwortlicher|Verantwortliche Person|Verantwortlicher|EU responsible person)\s*\n\s*([^\n]{3,220})/i);
    if (euRPLine) euResponsiblePerson = { value: flat(euRPLine[2]).slice(0, 200), source: "text:label", snippet: flat(euRPLine[0]).slice(0, 240) };
  }
  if (!euResponsiblePerson) {
    const gpsrRe2 = /\bGPSR\b/g;
    let gm2;
    while ((gm2 = gpsrRe2.exec(text))) {
      const win = flat(text.slice(gm2.index, gm2.index + 260));
      if (/(verantwortliche|responsible person)/i.test(win)) {
        euResponsiblePerson = { value: win.slice(0, 200), source: "text:gpsr", snippet: win.slice(0, 220) };
        break;
      }
    }
  }
  if (euResponsiblePerson) ev.euResponsiblePerson = euResponsiblePerson;

  // recall / safety notice
  let recall = null;
  const recallRe = /(?:^|[^\w])(Rückruf|Recall|recall|Sicherheitswarnung|Produktwarnung)\b\s*:?\s*\n?\s*([^\n]{10,260})/;
  const rm = text.match(recallRe);
  if (rm) {
    const val = flat(rm[2]);
    if (val.length >= 10 && val.split(/\s+/).length >= 3 && !/^(cancel order|alle|mehr|hier|zur|zurück|zurueck|jetzt|infos?|informationen?|finden|siehe|download|übersicht|alle produkte)\b/i.test(val)) {
      recall = { text: val.slice(0, 260), source: "text:label", snippet: flat(rm[0]).slice(0, 240) };
    }
  }
  if (recall) ev.recall = recall;

  // DPP / battery passport link
  let dppLink = null;
  let dppLabel = null;
  const dppHrefRe = /(\/dpp(\/|$|[?#._-])|\/passport(\/|$|[?#._-])|digital[-_ ]?product[-_ ]?passport|batteriepass|battery[-_ ]?passport)/i;
  for (const a of hrefs) {
    let pathname = "";
    try { pathname = new URL(a.href, url).pathname.toLowerCase(); } catch { pathname = ""; }
    const hrefPathHit = pathname.includes("/dpp") || pathname.includes("passport");
    const textHit = /digital product passport|batteriepass|battery passport|\bDPP\b/i.test(a.text);
    if (hrefPathHit || textHit) {
      let link = a.href;
      if (link.startsWith("/")) link = new URL(link, url).toString();
      dppLink = { link, text: a.text, matchedBy: hrefPathHit ? "href_path" : "anchor_text" };
      dppLabel = a.text || null;
      break;
    }
  }
  if (!dppLink) {
    const tl = flatText.match(/(Digital Product Passport|Batteriepass|Battery Passport|\bDPP\b)/i);
    if (tl) dppLabel = tl[1];
  }
  const dppPresent = !!(dppLink || dppLabel);
  const evDpp = { present: dppPresent, label: dppLabel };
  if (dppLink) evDpp.link = dppLink.link;
  ev.dpp = evDpp;

  // battery field set inputs
  const chem = flatText.match(/\b(Li-?Ion(?:en)?|Lithium-?Ion(?:en)?|LiFePO4|LFP|LiPo|NiMH|Blei(?:säure|akku)|Lead[- ]acid)\b/i);
  const cap = flatText.match(/\b\d+(?:[.,]\d+)?\s?(Wh|kWh|mAh|Ah)\b/i);
  const weight = flatText.match(/(?:Gewicht|Weight)\s*:?\s*\d+(?:[.,]\d+)?\s?(kg|g)\b/i);
  const recycled = flatText.match(/(Rezyklat|Recyclinganteil|recycled content|Recyclat|CO2|CO₂|Carbon Footprint|Kohlenstofffußabdruck|Treibhauspotential|\bGWP\b)/i);
  const batteryInputs = {
    gtin: !!(gtin && gtinValid),
    manufacturer: !!manufacturerName,
    chemistry: chem ? chem[0] : null,
    capacityOrWeight: cap ? cap[0] : weight ? weight[0] : null,
    recycledOrCarbon: recycled ? recycled[0] : null,
    safetyNotes: !!safetyInformation,
  };
  const batteryFieldCount = Object.values(batteryInputs).filter(Boolean).length;
  const batteryFieldSet = batteryFieldCount >= 3;
  ev.batteryInputs = batteryInputs;

  // signed authority / credential candidates (expected none)
  const signedCands = [];
  for (const b of blocks) {
    if (b.type === "application/vc+ld+json") signedCands.push({ source: "script:vc+ld+json", snippet: b.raw.slice(0, 240) });
    if (b.valid) {
      const creds = collectNodes(b.data, (o) => {
        const ts = typesOf(o);
        if (ts.some((t) => /verifiablecredential|digitalproductpassportcredential/.test(t))) return true;
        if (o.proof && (o.proof.type || o.proof.cryptosuite) && o.issuer) return true;
        return false;
      });
      for (const c of creds) signedCands.push({ source: "jsonld", snippet: JSON.stringify(c).slice(0, 240) });
    }
  }
  if (/DataIntegrityProof|Ed25519Signature|BbsBlsSignature|JsonWebSignature/i.test(html)) {
    signedCands.push({ source: "html_keyword", snippet: (html.match(/.{0,80}(?:DataIntegrityProof|Ed25519Signature|BbsBlsSignature|JsonWebSignature).{0,120}/i) || [""])[0].slice(0, 240) });
  }
  const signedAuthority = signedCands.length ? { candidates: signedCands } : null;
  ev.signedAuthority = signedAuthority;

  // GPSR missing
  const gpsrMissing = [];
  if (!manufacturerName) gpsrMissing.push("manufacturerName");
  if (!manufacturerAddress) gpsrMissing.push("manufacturerAddress");
  if (!productIdentity) gpsrMissing.push("productIdentity");
  if (!safetyInformation) gpsrMissing.push("safetyInformation");
  const euResponsiblePersonRequired = manufacturerCountry ? !EU_EEA.has(manufacturerCountry) : null;
  if (euResponsiblePersonRequired === true && !euResponsiblePerson) gpsrMissing.push("euResponsiblePerson");
  if (euResponsiblePersonRequired === null) ev.euResponsiblePersonStatus = "not_assessable";

  // authenticity wording in our own extraction? (page text is not ours)
  const fields = {
    gtin, gtinValid, gtinCandidates: structGtins.map((c) => c.gtin), gs1DigitalLink, identityValid,
    hasProductLd, hasOfferLd, offer: offerInfo,
    manufacturerName, manufacturerAddress, manufacturerCountry, euResponsiblePerson, euResponsiblePersonRequired,
    productIdentity, safetyInformation, recall, dppLink: dppLink ? dppLink.link : null, dppLabel, dppPresent,
    batteryInputs, batteryFieldCount, batteryFieldSet, signedAuthority, gpsrMissing,
  };
  return { fields, ev };
}

// ---------- state rules (frozen order) ----------
export function evaluateState(rec) {
  // rec: full row with fields + category + dppResolved
  const f = rec.fields;
  const reasons = [];
  const signed = !!(f.signedAuthority && f.signedAuthority.candidates && f.signedAuthority.candidates.length);
  if (signed) reasons.push("signed_authority_candidate_present");

  // 1. CONFLICT
  const conflictReasons = [];
  const validGtins = [...new Set(f.gtinCandidates || [])].filter((g) => gtinCheckDigitValid(g));
  if (validGtins.length > 1) conflictReasons.push("gtin_conflict");
  const linkGtin = f.gs1DigitalLink && f.gs1DigitalLink.gtin;
  if (linkGtin && validGtins.length >= 1 && !validGtins.includes(linkGtin)) conflictReasons.push("gs1_link_gtin_mismatch");
  if (rec.dppLink) {
    const m = String(rec.dppLink).match(/(?:\/01\/|[?&](?:gtin|ean|gtin13)=)(\d{8,14})\b/i);
    if (m && validGtins.length >= 1 && !validGtins.includes(m[1])) conflictReasons.push("dpp_link_gtin_mismatch");
  }
  const instock = f.offer && f.offer.availability && /InStock/i.test(f.offer.availability);
  if (instock && f.recall) conflictReasons.push("recall_instock_conflict");
  if (conflictReasons.length) {
    const rs = [...new Set([...conflictReasons, ...(signed ? [] : ["authority_record_missing"])])];
    return { state: "CONFLICT", reasons: rs };
  }
  // 2. UNVERIFIED identity invalid
  if (!f.identityValid) {
    return { state: "UNVERIFIED", reasons: ["identity_missing_or_invalid", ...(signed ? [] : ["authority_record_missing"])] };
  }
  // 3. PARTIAL
  const isBattery = rec.category === "battery";
  const dppMissing = isBattery && !rec.dppResolved;
  if (f.gpsrMissing.length > 0 || dppMissing) {
    const rs = [];
    for (const x of f.gpsrMissing) rs.push(x);
    if (!signed) rs.push("authority_record_missing");
    if (dppMissing) rs.push("dpp_missing");
    return { state: "PARTIAL", reasons: [...new Set(rs)] };
  }
  // 4. UNVERIFIED complete but no signed record
  if (!signed) return { state: "UNVERIFIED", reasons: ["authority_record_missing"] };
  // 5. VERIFIED
  return { state: "VERIFIED", reasons: ["signed_authority_record_present"] };
}

// ---------- thresholds (frozen, copied from preregistration.md) ----------
export const THRESHOLDS = {
  G1: { pass: 30, marginal: [20, 29], failBelow: 20 },
  G2: { pass: 25, marginal: [15, 24], failBelow: 15 },
  G3: { pass: 45, marginal: [40, 44], failBelow: 40 },
  G4: { pass: 3, marginal: [1, 2], failBelow: 1 },
};
export function grade(value, t) {
  if (value >= t.pass) return "PASS";
  if (value >= t.failBelow) return "MARGINAL";
  return "FAIL";
}
