#!/usr/bin/env node
/**
 * Build the GitHub Pages site from the captured snapshot.
 *
 *   node migrate/build.mjs                  # build into public/
 *   SITE_ORIGIN=https://example.com node migrate/build.mjs
 *
 * Rules:
 *  - every old URL keeps working: same path where it can, redirect stub where it moved
 *  - no request-time compute: everything is a file
 *  - public/data/ and public/reports/ are owned by other jobs and are never deleted
 *  - zero npm dependencies
 */

import { readFile, writeFile, mkdir, rm, readdir, copyFile } from "node:fs/promises";
import { writeProofPages } from "./lib/proof-pages.mjs";
import { existsSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { stubPage, checkPage, statsPage, notFoundPage, relLink } from "./lib/pages.mjs";

const ROOT = new URL("../", import.meta.url).pathname.replace(/\/$/, "");
const SNAP = join(ROOT, "migrate/snapshot");
const OUT = join(ROOT, "public");

const SITE_ORIGIN = (process.env.SITE_ORIGIN || "https://codered-dot.github.io/income-engine").replace(/\/+$/, "");
const CNAME = process.env.SITE_CNAME || "";

const OLD = {
  "blog.codered-engine.workers.dev": "blog",
  "freetools.codered-engine.workers.dev": "freetools",
  "hire.codered-engine.workers.dev": "hire",
  "audit-delivery.codered-engine.workers.dev": "audit",
};

const report = {
  siteOrigin: SITE_ORIGIN,
  builtAt: new Date().toISOString(),
  pages: 0,
  stubs: 0,
  assets: 0,
  redirects: [],
  collisions: [],
  unstubbable: [],
  broken: [],
  oldHostReferencesLeft: [],
  forms: 0,
  goPages: 0,
};

/**
 * Map an old path on an old host to its new site path.
 * Returns a path that always starts with "/". Query is returned separately.
 */
function mapTarget(host, path, search = "") {
  const q = search || "";
  switch (host) {
    case "blog": {
      const go = path.match(/^\/go\/([A-Za-z0-9_-]+)\/?$/);
      if (go) return { path: `/go/${go[1]}/`, search: q };
      if (path === "/health") return { path: "/", search: "" };
      return { path, search: q };
    }
    case "freetools": {
      // Request-time endpoints become static destinations.
      if (path === "/" || path === "") return { path: "/tools/", search: q };
      if (path === "/tools") return { path: "/tools/", search: q };
      if (path === "/check") return { path: "/tools/check/", search: q };
      if (path === "/stats") return { path: "/tools/stats/", search: q };
      if (path.startsWith("/check/")) return { path: "/tools/check/", search: q };
      const t = path.match(/^\/t\/([A-Za-z0-9_-]+)\/?$/);
      if (t) return { path: "/tools/check/", search: "?tool=" + t[1] };
      const go = path.match(/^\/go\/([A-Za-z0-9_-]+)\/?$/);
      if (go) return { path: `/tools/go/${go[1]}/`, search: q };
      if (path.startsWith("/api/check")) return { path: "/tools/check/", search: q };
      if (path === "/sitemap-results.xml") return { path: "/tools/sitemap.xml", search: "" };
      if (path === "/admin") return { path: "/tools/", search: "" };
      if (path.startsWith("/tools/")) return { path, search: q };
      return { path: "/tools" + path, search: q };
    }
    case "hire": {
      if (path === "/" || path === "") return { path: "/hire/", search: q };
      if (path.startsWith("/hire/")) return { path, search: q };
      return { path: "/hire" + path, search: q };
    }
    case "audit": {
      const m = path.match(/^\/r\/([A-Za-z0-9_-]+)\/?$/);
      if (m) return { path: `/reports/${m[1]}/`, search: "" };
      return { path: "/reports/", search: "" };
    }
    default:
      return { path, search: q };
  }
}

/** Where a site path is written on disk. */
function fileFor(sitePath) {
  if (sitePath.endsWith("/")) return sitePath + "index.html";
  if (/\.[A-Za-z0-9]{1,8}$/.test(sitePath)) return sitePath;
  return sitePath + "/index.html";
}

const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const absolute = (sitePath) => SITE_ORIGIN + (sitePath.startsWith("/") ? sitePath : "/" + sitePath);

// ---------------------------------------------------------------- plan

const manifest = JSON.parse(await readFile(join(SNAP, "manifest.json"), "utf8"));
const pages = manifest.pages.filter((p) => p.status === 200 && p.host !== "audit");
const extras = manifest.extras.filter((e) => e.status === 200 && e.file);

const plan = [];
const claimed = new Map(); // sitePath -> {host, path}

for (const p of pages) {
  let oldPath = p.path;
  const target = mapTarget(p.host, oldPath);
  // A page that is not a file is served from a directory, so its site path ends
  // with a slash. That keeps relative links at the right depth.
  const key = target.path.endsWith("/") || /\.[A-Za-z0-9]{1,8}$/.test(target.path) ? target.path : target.path + "/";
  if (claimed.has(key)) {
    report.collisions.push({ newPath: key, kept: claimed.get(key), dropped: { host: p.host, path: oldPath } });
    continue;
  }
  claimed.set(key, { host: p.host, path: oldPath });
  plan.push({ kind: "page", host: p.host, oldPath, sitePath: key, file: fileFor(key), snapFile: p.file, type: p.type });
}

// Redirect stubs for old paths that moved and are not taken by a real page.
const stubs = [];
for (const p of pages) {
  const norm = (x) => (x.endsWith("/") || /\.[A-Za-z0-9]{1,8}$/.test(x) ? x : x + "/");
  const oldSitePath = norm(p.path);
  const target = norm(mapTarget(p.host, p.path).path);
  if (target === oldSitePath) continue;
  if (claimed.has(oldSitePath) || claimed.has(p.path)) {
    report.unstubbable.push({ old: p.host + p.path, would: target, reason: "path already served by another page" });
    continue;
  }
  claimed.set(oldSitePath, { host: p.host, path: p.path, stub: true });
  stubs.push({ oldSitePath, target, from: p.host + p.path });
  report.redirects.push({ from: p.host + p.path, oldUrl: `https://${p.host}.codered-engine.workers.dev${p.path}`, to: target, stub: oldSitePath });
}

// Endpoints that existed but answered a non-200 status (the stats page was behind
// a bearer token) still need a stub, because the URL is public and linked.
for (const f of [{ host: "freetools", path: "/stats", to: "/tools/stats/" }]) {
  const oldSitePath = f.path + "/";
  if (claimed.has(oldSitePath)) continue;
  claimed.set(oldSitePath, { host: f.host, path: f.path, stub: true });
  stubs.push({ oldSitePath, target: f.to, from: f.host + f.path });
  report.redirects.push({ from: f.host + f.path, oldUrl: `https://${f.host}.codered-engine.workers.dev${f.path}`, to: f.to, stub: oldSitePath });
}

// Assets.
const assets = [];
for (const a of manifest.assets || []) {
  if (!a.file || !a.path) continue;
  let target;
  if (a.origin === `https://freetools.codered-engine.workers.dev`) target = "/tools" + a.path;
  else if (a.origin === `https://hire.codered-engine.workers.dev`) target = "/hire" + a.path;
  else if (a.origin === `https://blog.codered-engine.workers.dev`) target = a.path;
  else continue;
  assets.push({ file: a.file, sitePath: target });
}

// The /go/<key> redirect pages: click-counted outbound links, now plain redirects.
const goTargets = JSON.parse(await readFile(join(ROOT, "migrate/go-links.json"), "utf8"));

const specials = [
  { sitePath: "/tools/check/", file: "/tools/check/index.html" },
  { sitePath: "/tools/stats/", file: "/tools/stats/index.html" },
];
for (const s of specials) claimed.set(s.sitePath, { special: true });

const files = new Set();
for (const p of plan) files.add(p.file);
for (const s of stubs) files.add(fileFor(s.oldSitePath));
for (const a of assets) files.add(a.sitePath);
for (const s of specials) files.add(s.file);
// Files written directly at the site root and section roots.
for (const p of [
  "/robots.txt", "/llms.txt", "/ai.txt", "/rss.xml", "/sitemap.xml", "/sitemap-de.xml",
  "/sitemap-index.xml", "/404.html", "/.nojekyll", "/tools/robots.txt", "/tools/llms.txt",
  "/tools/sitemap.xml", "/hire/robots.txt", "/hire/sitemap.xml", "/hire/index.md", "/hire/openapi.json",
]) files.add(p);
for (const key of Object.keys(goTargets)) {
  files.add(`/go/${key}/index.html`);
  files.add(`/tools/go/${key}/index.html`);
}
// Linked non-HTML files captured from the old hosts (JSON evidence, PDFs, feeds).
const copiedExtras = [];
for (const e of extras) {
  if (e.host === "audit") continue;
  if (e.type && /text\/html/.test(e.type)) continue;
  const t = mapTarget(e.host, e.path);
  const sitePath = t.path;
  if (!/\.[A-Za-z0-9]{1,8}$/.test(sitePath)) continue;
  if (files.has(sitePath)) continue;
  files.add(sitePath);
  copiedExtras.push({ from: e.file, sitePath });
}

function exists(sitePath) {
  return files.has(fileFor(sitePath)) || sitePath === "/404.html";
}

// ---------------------------------------------------------------- rewrite

/**
 * Turn one attribute value into a link that works on the new site.
 *
 * Every value is resolved against the OLD url first (so a relative link on a
 * page that used to live at /x/y still means the same thing), then mapped to
 * the new path, then written relative to the new page (or absolute for the
 * tags where an absolute URL is required).
 */
function convert(value, host, pageSitePath, oldPath, { forceAbsolute = false } = {}) {
  const raw = value.trim();
  if (!raw || raw.startsWith("#") || /^(mailto:|tel:|javascript:|data:)/i.test(raw)) return value;

  let path = null;
  let search = "";

  const abs = raw.match(/^https?:\/\/([^/]+)(\/[^?#]*)?(\?[^#]*)?(#.*)?$/i);
  if (abs) {
    const h = abs[1].toLowerCase();
    if (OLD[h]) {
      const t = mapTarget(OLD[h], abs[2] || "/", abs[3] || "");
      path = t.path;
      search = (t.search || "") + (abs[3] && !t.search ? abs[3] : "") + (abs[4] || "");
    } else if (raw === SITE_ORIGIN || raw.startsWith(SITE_ORIGIN + "/")) {
      path = raw.slice(SITE_ORIGIN.length) || "/";
      const qi = path.indexOf("?");
      if (qi > -1) {
        search = path.slice(qi);
        path = path.slice(0, qi);
      }
    } else {
      return value; // external site, untouched
    }
  } else {
    const mm = raw.match(/^(\/[^?#]*|[^?#]*)(\?[^#]*)?(#.*)?$/);
    let p = mm[1] || "";
    search = (mm[2] || "") + (mm[3] || "");
    if (p.startsWith("/")) {
      path = p;
    } else if (p === "") {
      path = oldPath; // "?page=2" or "#top" on the same page
    } else {
      const base = oldPath.endsWith("/") ? oldPath : oldPath.replace(/[^/]*$/, "");
      path = posix.normalize(posix.join(base, p));
      if (p.endsWith("/") && !path.endsWith("/")) path += "/";
    }
    const t = mapTarget(host, path, "");
    path = t.path;
    search = (t.search || "") + search;
  }

  if (path === null) return value;

  let targetPath = path;
  if (!exists(path)) {
    // A root-level shared file (robots.txt, llms.txt, rss.xml, ...) that has no
    // copy inside the section still lives at the site root.
    const asRoot = path.replace(/^\/tools(?=\/)/, "") || "/";
    if (exists(asRoot)) targetPath = asRoot;
    else if (exists("/tools" + path)) targetPath = "/tools" + path;
    else report.broken.push({ host, page: pageSitePath, raw, target: path });
  }

  // A page without a file extension is a directory: give it its slash so the
  // relative link points at the directory, not at a file of that name.
  if (!targetPath.endsWith("/") && !/\.[A-Za-z0-9]{1,8}$/.test(targetPath)) targetPath += "/";

  return (forceAbsolute ? absolute(targetPath) : relLink(pageSitePath, targetPath)) + search;
}

function rewrite(html, host, pageSitePath, oldPath) {
  // 1. Forms: a POST to a Worker becomes a GET to the static check page.
  html = html.replace(/<form\b([^>]*)>/gi, (whole, attrs) => {
    if (!/action\s*=/i.test(attrs)) return whole;
    const action = (attrs.match(/action\s*=\s*"([^"]*)"/i) || [])[1] || "";
    let tool = "";
    const t = action.match(/\/t\/([A-Za-z0-9_-]+)/) || action.match(/[?&]tool=([A-Za-z0-9_-]+)/);
    if (t) tool = t[1];
    let a = attrs.replace(/action\s*=\s*"[^"]*"/i, 'action="/tools/check/"');
    a = a.replace(/method\s*=\s*"post"/i, 'method="get"');
    if (tool && !/name="tool"/.test(a)) a += ` data-tool="${esc(tool)}"`;
    report.forms++;
    const hidden = tool ? `<input type="hidden" name="tool" value="${esc(tool)}">` : "";
    return `<form${a}>${hidden}`;
  });

  // 2. Old absolute worker URLs anywhere in the document (canonical, og:url, JSON-LD).
  html = html.replace(
    /https?:\/\/(blog|freetools|hire|audit-delivery)\.codered-engine\.workers\.dev(\/[^\s"'<>)\\]*)?/gi,
    (whole, hostName, rest) => {
      const key = OLD[`${hostName.toLowerCase()}.codered-engine.workers.dev`];
      if (!key) return whole;
      const m = (rest || "/").match(/^(\/[^?#]*)?(\?[^#]*)?(#.*)?$/);
      const t = mapTarget(key, m[1] || "/", m[2] || "");
      return absolute(t.path + (t.search || "") + (m[3] || ""));
    },
  );

  // 2b. A bare old hostname in visible text (a link label, for example) is
  // confusing after the move, so it is rewritten as well.
  html = html.replace(
    /(?<!https?:\/\/)(blog|freetools|hire|audit-delivery)\.codered-engine\.workers\.dev(\/[^\s"'<>)]*)?/gi,
    (whole, hostName, rest) => {
      const key = OLD[`${hostName.toLowerCase()}.codered-engine.workers.dev`];
      if (!key) return whole;
      const m = (rest || "/").match(/^(\/[^?#]*)?(\?[^#]*)?(#.*)?$/);
      const t = mapTarget(key, m[1] || "/", m[2] || "");
      return absolute(t.path + (t.search || "") + (m[3] || "")).replace(/^https?:\/\//, "");
    },
  );

  // 3. Attributes inside navigational tags become relative links so the site
  //    works at a project-page subpath and on a custom domain, without a rebuild.
  html = html.replace(/<(a|link|img|script|source|form|video|iframe|area)\b[^>]*>/gi, (tag) => {
    // Canonical, hreflang and feed links must stay absolute.
    const forceAbsolute = /rel\s*=\s*"?(canonical|alternate|manifest|sitemap)/i.test(tag);
    return tag.replace(/\b(href|src|action|poster)\s*=\s*"([^"]*)"/gi, (whole, attr, value) => {
      if (value.startsWith("data:")) return whole;
      const converted = convert(value, host, pageSitePath, oldPath, { forceAbsolute });
      if (converted === value) return whole;
      return `${attr}="${converted}"`;
    });
  });

  // 4. Anything left that points at an old worker host is a bug: record it.
  for (const m of html.matchAll(/https?:\/\/([a-z0-9.-]+\.codered-engine\.workers\.dev)/gi)) {
    if (OLD[m[1].toLowerCase()]) report.oldHostReferencesLeft.push({ page: pageSitePath, host: m[1] });
  }
  return html;
}

// ---------------------------------------------------------------- write

// The blog moved to /blog in this repository. The captured home pages do not
// know about it, so one strip goes at the top of each home page. It is the only
// place the old site links to the new one.
const BLOG_STRIP = {
  en: {
    lead: "The rebuilt blog is now live at <a href=\"BLOG\">/blog</a>: 149 pages, the same articles, no server.",
    tool: "Start with the <a href=\"BLOGCHECK\">llms.txt checker</a>.",
  },
  de: {
    lead: "Der neu gebaute Blog läuft jetzt unter <a href=\"BLOG\">/blog</a>: 149 Seiten, dieselben Artikel, ohne Server.",
    tool: "Beginne mit dem <a href=\"BLOGCHECK\">llms.txt-Checker</a>.",
  },
};

function addBlogLink(html, lang) {
  const copy = BLOG_STRIP[lang === "de" ? "de" : "en"];
  const bar = (x) => x.split("BLOGCHECK").join(absolute("/blog/llms-txt-checker/")).split("BLOG").join(absolute("/blog/"));
  const strip =
    '<div style="border-bottom:1px solid #e2e3e7;background:#e7efeb;color:#17181c;' +
    'font:400 15px/1.5 ui-sans-serif,system-ui,sans-serif;padding:.6rem 1.25rem;text-align:center">' +
    bar(copy.lead) + " " + bar(copy.tool) +
    "</div>";
  const body = html.match(/<body[^>]*>/i);
  if (!body) return strip + html;
  const at = body.index + body[0].length;
  return html.slice(0, at) + strip + html.slice(at);
}

// The captured pages carry the old audit CTA: a $149 price and links to the old
// Worker hosts (audit-api pricing, tools scan). Replace that aside with the
// current offer: the live /hire/ page in EUR and the free check on this site.
const OFFER_CTA = {
  en: `<aside class="audit-cta" aria-labelledby="audit-cta-heading">
<h2 id="audit-cta-heading">The scored AI-readiness audit</h2>
<p>For your own site the audit covers up to ten pages: eleven checks, a score out of 100, the evidence behind every finding and a fix list in order. One payment of €149; the report arrives within 24 hours of payment and the site URL.</p>
<p class="audit-cta-links"><a class="audit-cta-buy" href="HIRE">See the €149 audit and what the report includes</a></p>
<p class="audit-cta-free">Not ready to pay? <a href="FREE">The free check</a> runs five checks on one domain in your browser and names each fix.</p>
</aside>`,
  de: `<aside class="audit-cta" aria-labelledby="audit-cta-heading">
<h2 id="audit-cta-heading">Das bewertete Audit zur KI-Lesbarkeit</h2>
<p>Für Ihre eigene Website prüft das Audit bis zu zehn Seiten: elf Prüfungen, eine Punktzahl von 100, den Beleg zu jedem Befund und eine Korrekturliste in der Reihenfolge der Arbeit. Einmalig 149 €; der Bericht kommt innerhalb von 24 Stunden nach Zahlung und Angabe der URL.</p>
<p class="audit-cta-links"><a class="audit-cta-buy" href="HIRE">Das Audit für 149 € ansehen</a></p>
<p class="audit-cta-free">Noch nicht bereit zu zahlen? <a href="FREE">Die kostenlose Prüfung</a> prüft eine Domain auf fünf Punkte in Ihrem Browser und nennt jede Korrektur.</p>
</aside>`,
};
function offerCta(lang, pageSitePath) {
  const hirePath = lang === "de" ? "/hire/de/" : "/hire/";
  const freePath = lang === "de" ? "/tools/" : "/tools/check/";
  return OFFER_CTA[lang === "de" ? "de" : "en"]
    .replace('href="HIRE"', `href="${relLink(pageSitePath, hirePath)}"`)
    .replace('href="FREE"', `href="${relLink(pageSitePath, freePath)}"`);
}
function rewriteOldOffer(html, pageSitePath) {
  if (!html.includes('<aside class="audit-cta"')) return html;
  const lang = pageSitePath === "/de/" || pageSitePath.startsWith("/de/") ? "de" : "en";
  return html.replace(/<aside class="audit-cta"[\s\S]*?<\/aside>/g, () => offerCta(lang, pageSitePath));
}

async function clean() {
  if (!existsSync(OUT)) {
    await mkdir(OUT, { recursive: true });
    return;
  }
  for (const entry of await readdir(OUT)) {
    if (entry === "data" || entry === "reports" || entry === ".git") continue;
    await rm(join(OUT, entry), { recursive: true, force: true });
  }
}

async function write(sitePath, content) {
  const file = join(OUT, fileFor(sitePath));
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content);
}

await clean();
// Stage 8 proof page is written before link rewriting so /hire/ can link to it.
await writeProofPages({ outDir: OUT, origin: SITE_ORIGIN });
files.add("/proof/llms-robots/index.html");
files.add("/proof/llms-robots/llms.txt");
files.add("/proof/llms-robots/robots.txt");

for (const p of plan) {
  const raw = await readFile(join(SNAP, p.snapFile), "utf8");
  let html = rewrite(raw, p.host, p.sitePath, p.oldPath);
  html = rewriteOldOffer(html, p.sitePath);
  // The captured pages name the audit price in dollars. The live offer is in
  // euro on /hire/; update the visible price everywhere except the old offer
  // pages, which stay as published.
  if (!/^\/audit(\/|$)/.test(p.sitePath)) {
    html = html.split("$149").join("€149").split("149 US-Dollar").join("149 €");
  }
  // The two home pages get the one link to the new blog.
  if (p.sitePath === "/" || p.sitePath === "/de/") html = addBlogLink(html, p.sitePath === "/de/" ? "de" : "en");
  if (p.sitePath === "/tools/check/" || p.sitePath === "/tools/stats/") {
    // replaced by the static pages below
    continue;
  }
  await write(p.sitePath, html);
  report.pages++;
}

for (const s of stubs) {
  await write(
    s.oldSitePath,
    stubPage({ fromPath: s.oldSitePath, toPath: s.target, toAbsolute: absolute(s.target) }),
  );
  report.stubs++;
}

for (const a of assets) {
  const dest = join(OUT, a.sitePath);
  await mkdir(dirname(dest), { recursive: true });
  await copyFile(join(SNAP, a.file), dest);
  report.assets++;
}

// Linked non-HTML files from the old hosts. Text files get their URLs mapped;
// binaries are copied byte for byte.
for (const c of copiedExtras) {
  const dest = join(OUT, c.sitePath);
  await mkdir(dirname(dest), { recursive: true });
  if (/\.(xml|txt|json|md|csv|html)$/i.test(c.sitePath)) {
    const text = await readFile(join(SNAP, c.from), "utf8");
    await writeFile(dest, mapUrlsInText(text));
  } else {
    await copyFile(join(SNAP, c.from), dest);
  }
  report.assets++;
}

// /go/<key> redirect pages (tools and blog both had them)
for (const [key, rawTarget] of Object.entries(goTargets)) {
 for (const sitePath of [`/tools/go/${key}/`, `/go/${key}/`]) {
  const target = rawTarget.startsWith("/") ? absolute(rawTarget) : rawTarget;
  await write(
    sitePath,
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Redirect</title>
<meta name="robots" content="noindex,nofollow"><link rel="canonical" href="${absolute(sitePath)}">
<meta http-equiv="refresh" content="0; url=${esc(target)}"></head>
<body><p><a href="${esc(target)}" rel="noopener">Continue</a></p></body></html>
`,
  );
  report.goPages++;
 }
}

// The two new static pages.
await write("/tools/check/", checkPage({ canonical: absolute("/tools/check/"), siteOrigin: SITE_ORIGIN }));
await write("/tools/stats/", statsPage({ canonical: absolute("/tools/stats/") }));
report.pages += 2;

// 404
const notFoundSrc = join(SNAP, "blog/404.html");
if (existsSync(notFoundSrc)) {
  const raw = await readFile(notFoundSrc, "utf8");
  const html = rewrite(raw, "blog", "/404.html", "/404.html");
  await writeFile(join(OUT, "404.html"), html);
} else {
  await writeFile(join(OUT, "404.html"), notFoundPage());
}

/** Map every old worker URL inside a text file (XML, RSS, txt, JSON). */
function mapUrlsInText(text) {
  return text
    .replace(
      /https?:\/\/(blog|freetools|hire|audit-delivery)\.codered-engine\.workers\.dev(\/[^\s"'<>)]*)?/gi,
      (whole, h, rest) => {
        const key = OLD[`${h.toLowerCase()}.codered-engine.workers.dev`];
        if (!key) return whole;
        const m = (rest || "/").match(/^(\/[^?#]*)?(\?[^#]*)?(#.*)?$/);
        const t = mapTarget(key, m[1] || "/", m[2] || "");
        return absolute(t.path + (t.search || "") + (m[3] || ""));
      },
    )
    .replace(
      /(?<!https?:\/\/)(blog|freetools|hire|audit-delivery)\.codered-engine\.workers\.dev(\/[^\s"'<>)]*)?/gi,
      (whole, h, rest) => {
        const key = OLD[`${h.toLowerCase()}.codered-engine.workers.dev`];
        if (!key) return whole;
        const m = (rest || "/").match(/^(\/[^?#]*)?(\?[^#]*)?(#.*)?$/);
        const t = mapTarget(key, m[1] || "/", m[2] || "");
        return absolute(t.path).replace(/^https?:\/\//, "");
      },
    );
}

async function passThrough(snapFile, sitePath, host, extraTail = "") {
  const src = join(SNAP, snapFile);
  if (!existsSync(src)) return false;
  const text = mapUrlsInText(await readFile(src, "utf8"));
  return (await writeFile(join(OUT, sitePath), text + extraTail), true);
}

await passThrough("blog/robots.txt", "robots.txt", "blog",
  "\n# Private buyer reports: no listing, no crawling.\nDisallow: /reports/\n\nSitemap: " + absolute("/sitemap-index.xml") + "\nSitemap: " + absolute("/tools/sitemap.xml") + "\nSitemap: " + absolute("/blog/sitemap.xml") + "\nSitemap: " + absolute("/hire/sitemap.xml") + "\n");
await passThrough("freetools/robots.txt", "tools/robots.txt", "freetools");
await passThrough("hire/robots.txt", "hire/robots.txt", "hire");
await passThrough("blog/llms.txt", "llms.txt", "blog");
await passThrough("blog/ai.txt", "ai.txt", "blog");
await passThrough("freetools/llms.txt", "tools/llms.txt", "freetools");
await passThrough("blog/rss.xml", "rss.xml", "blog");
await passThrough("hire/index.md", "hire/index.md", "hire");
await passThrough("hire/openapi.json", "hire/openapi.json", "hire");

// Sitemaps
const today = new Date().toISOString().slice(0, 10);
const urlEntry = (p) => `  <url>\n    <loc>${absolute(p)}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`;
function sitemap(paths) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map(urlEntry).join("\n")}\n</urlset>\n`;
}
const sitePaths = plan.map((p) => p.sitePath).filter((p) => !p.includes(".html") && p !== "/404.html");
const canon = (p) => (p.endsWith("/") || /\.[a-z]{2,5}$/i.test(p) ? p : p + "/");
const en = [...new Set(sitePaths.filter((p) => !p.startsWith("/de/") && !p.startsWith("/tools/") && !p.startsWith("/hire/")).map(canon))].sort();
const de = [...new Set(sitePaths.filter((p) => p.startsWith("/de/")).map(canon))].sort();
const tools = [...new Set(sitePaths.filter((p) => p.startsWith("/tools/")).map(canon))].sort();
const hirePaths = [...new Set(sitePaths.filter((p) => p.startsWith("/hire/")).map(canon))].sort();

await writeFile(join(OUT, "sitemap.xml"), sitemap(en));
await writeFile(join(OUT, "sitemap-de.xml"), sitemap(de));
await writeFile(join(OUT, "tools/sitemap.xml"), sitemap(tools));
await writeFile(join(OUT, "hire/sitemap.xml"), sitemap(hirePaths));
await writeFile(
  join(OUT, "sitemap-index.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${["sitemap.xml", "sitemap-de.xml", "tools/sitemap.xml", "hire/sitemap.xml", "blog/sitemap.xml"]
    .map((s) => `  <sitemap>\n    <loc>${absolute("/" + s)}</loc>\n    <lastmod>${today}</lastmod>\n  </sitemap>`)
    .join("\n")}\n</sitemapindex>\n`,
);

// Pages plumbing
await writeFile(join(OUT, ".nojekyll"), "");
if (CNAME) await writeFile(join(OUT, "CNAME"), CNAME + "\n");

// The inventory of the build: exact page counts, stubs excluded. The daily job
// reads this instead of guessing from the file tree.
await writeFile(
  join(OUT, "data/inventory.json"),
  JSON.stringify(
    {
      version: 1,
      generatedAt: new Date().toISOString(),
      sections: { blogEn: en.length, blogDe: de.length, tools: tools.length, hire: hirePaths.length, reports: 0 },
      pages: en.length + de.length + tools.length + hirePaths.length + 2,
      stubs: report.stubs,
      articles: { en: en.length, de: de.length },
    },
    null,
    2,
  ) + "\n",
);

// A baseline site.json, only if the daily job has not written one yet.
const siteFile = join(OUT, "data/site.json");
await mkdir(dirname(siteFile), { recursive: true });
if (!existsSync(siteFile)) {
  const sections = { blogEn: en.length, blogDe: de.length, tools: tools.length, hire: hirePaths.length, reports: 0 };
  await writeFile(
    siteFile,
    JSON.stringify({ version: 1, generatedAt: new Date().toISOString(), sections, pages: plan.length, articles: { en: en.length, de: de.length } }, null, 2) + "\n",
  );
}

// ---------------------------------------------------------------- report

report.sitemaps = { en: en.length, de: de.length, tools: tools.length, hire: hirePaths.length };
report.uniqueBroken = [...new Set(report.broken.map((b) => `${b.host} ${b.raw} -> ${b.target}`))];
report.pagesWritten = report.pages;
await writeFile(join(ROOT, "migrate/build-report.json"), JSON.stringify(report, null, 2) + "\n");

console.log(JSON.stringify({
  siteOrigin: SITE_ORIGIN,
  pages: report.pages,
  stubs: report.stubs,
  assets: report.assets,
  goPages: report.goPages,
  forms: report.forms,
  sitemaps: report.sitemaps,
  collisions: report.collisions.length,
  unstubbable: report.unstubbable.length,
  brokenLinks: report.uniqueBroken.length,
  oldHostRefsLeft: report.oldHostReferencesLeft.length,
}, null, 2));
if (report.collisions.length) console.log("collisions:", report.collisions.slice(0, 10));
if (report.unstubbable.length) console.log("unstubbable:", report.unstubbable.slice(0, 10));
if (report.uniqueBroken.length) console.log("broken:", report.uniqueBroken.slice(0, 25));
