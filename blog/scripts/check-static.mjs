#!/usr/bin/env node
// Checks the static export from the inside.
//
// Every internal link, canonical, asset path and sitemap entry must map to a
// file in the export, under the GitHub Pages project path. A root-relative
// link, an old Worker URL or a missing file fails here, before a browser sees
// the page.
//
// Usage: node scripts/check-static.mjs [export-dir]

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolvePath(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = resolvePath(process.cwd(), process.argv[2] || resolvePath(root, "static"));
const BASE = (process.env.BLOG_STATIC_ORIGIN || "https://codered-dot.github.io/income-engine/blog").replace(/\/+$/, "");
const BASE_PATH = new URL(BASE).pathname;
const failures = [];
const stats = { pages: 0, links: 0, assets: 0, sitemap: 0 };

function walk(dir) {
  const list = [];
  for (const name of readdirSync(dir)) {
    const full = resolvePath(dir, name);
    if (statSync(full).isDirectory()) list.push(...walk(full));
    else list.push(full);
  }
  return list;
}

// The file inside the export for a URL under the project path. A path outside
// the project path has no file here, by design.
function relativePath(pathname) {
  const decoded = decodeURIComponent(pathname);
  if (decoded === BASE_PATH || decoded === `${BASE_PATH}/`) return "/";
  if (!decoded.startsWith(`${BASE_PATH}/`)) return null;
  return decoded.slice(BASE_PATH.length);
}

function fileForPath(pathname) {
  const path = relativePath(pathname);
  if (path === null) return null;
  const clean = path.replace(/\/+$/, "");
  if (clean === "") return "index.html";
  if (/\.[a-z0-9]{1,5}$/i.test(clean)) return clean.slice(1);
  return `${clean.slice(1)}/index.html`;
}

function existsForPath(pathname) {
  const file = fileForPath(pathname);
  return file !== null && existsSync(resolvePath(OUT, file));
}

function checkUrl(raw, page) {
  if (!raw || raw.startsWith("#") || raw.startsWith("mailto:")) return;
  if (raw.startsWith("//")) {
    failures.push(`${page}: protocol-relative link ${raw}`);
    return;
  }
  if (/^https?:\/\//i.test(raw)) {
    if (raw.startsWith(`${BASE}/`) || raw === BASE) {
      const url = new URL(raw);
      stats.links += 1;
      if (!existsForPath(url.pathname)) failures.push(`${page}: ${raw} has no file`);
    } else if (/blog\.codered-engine\.workers\.dev|hire\.codered-engine\.workers\.dev/.test(raw)) {
      failures.push(`${page}: still points at a Worker: ${raw}`);
    }
    return;
  }
  if (raw.startsWith("/")) {
    failures.push(`${page}: root-relative link ${raw} breaks under ${BASE_PATH}`);
    return;
  }
  failures.push(`${page}: relative link ${raw} has no base`);
}

const files = walk(OUT);
for (const file of files) {
  const ext = extname(file);
  const rel = file.slice(OUT.length + 1).split("\\").join("/");
  if (ext !== ".html") continue;
  const html = readFileSync(file, "utf8");
  // The Google verification file has an .html name and plain text inside. It is
  // not a page, so the page rules do not apply to it.
  if (!html.includes("<html")) continue;
  stats.pages += 1;
  for (const match of html.matchAll(/(?:href|src)="([^"]*)"/g)) checkUrl(match[1], rel);
  const canonical = (html.match(/<link rel="canonical" href="([^"]+)">/) || [])[1];
  if (!canonical) failures.push(`${rel}: no canonical`);
  else if (!canonical.startsWith(`${BASE}/`)) failures.push(`${rel}: canonical is ${canonical}`);
  else {
    const url = new URL(canonical);
    if (!existsForPath(url.pathname)) failures.push(`${rel}: canonical ${canonical} has no file`);
  }
  if ((html.match(/<h1[\s>]/g) || []).length !== 1) failures.push(`${rel}: not exactly one H1`);
  if (!html.includes("<style")) failures.push(`${rel}: no CSS`);
  // Two pages carry a script on purpose: the audit pages (the ?site= carry) and
  // the checker (it runs the check in the page). Anywhere else is a mistake.
  const allowed = html.includes("client_reference_id") || html.includes('id="checker"');
  for (const script of html.matchAll(/<script(?![^>]*application\/ld\+json)[^>]*>/g)) {
    if (!allowed) failures.push(`${rel}: unexpected script ${script[0]}`);
  }
}

const sitemapPath = resolvePath(OUT, "sitemap.xml");
if (!existsSync(sitemapPath)) failures.push("sitemap.xml is missing");
else {
  const sitemap = readFileSync(sitemapPath, "utf8");
  for (const match of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const url = new URL(match[1]);
    stats.sitemap += 1;
    if (!url.href.startsWith(`${BASE}/`)) failures.push(`sitemap: foreign URL ${url.href}`);
    else if (!existsForPath(url.pathname)) failures.push(`sitemap: ${url.href} has no file`);
    stats.links += 1;
  }
}

for (const name of ["robots.txt", "llms.txt", "rss.xml", "de/rss.xml", "sitemap.xml", "sitemap-en.xml", "sitemap-de.xml"]) {
  if (!existsSync(resolvePath(OUT, name))) failures.push(`missing file ${name}`);
}

const llms = existsSync(resolvePath(OUT, "llms.txt")) ? readFileSync(resolvePath(OUT, "llms.txt"), "utf8") : "";
if (llms && !llms.startsWith("# ")) failures.push("llms.txt: no H1");
for (const match of llms.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)) {
  if (match[1].startsWith(`${BASE}/`)) {
    if (!existsForPath(new URL(match[1]).pathname)) failures.push(`llms.txt: ${match[1]} has no file`);
  }
}

const assets = files.filter((file) => /\.(pdf|json)$/.test(file)).length;
stats.assets = assets;

console.log(`static check: ${stats.pages} pages, ${stats.assets} pdf/json assets, ${stats.links} internal URLs, ${stats.sitemap} sitemap entries`);
if (failures.length > 0) {
  console.error(`\nFAIL ${failures.length} problem(s):`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`PASS static export: every internal link, canonical and sitemap entry resolves under ${BASE}/`);
}
