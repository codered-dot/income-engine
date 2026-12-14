#!/usr/bin/env node
/**
 * Capture the four live Cloudflare Worker sites into migrate/snapshot/.
 *
 * This is a one-time (re-runnable) archive step. It reads the sitemaps,
 * follows same-host links one level deep, and saves every response
 * byte-for-byte together with a manifest.
 *
 * Usage: node migrate/capture.mjs [--hosts blog,freetools,hire,audit] [--concurrency 6]
 */

import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

const ROOT = new URL("../", import.meta.url).pathname;
const SNAP = join(ROOT, "migrate/snapshot");

const SITES = {
  blog: "https://blog.codered-engine.workers.dev",
  freetools: "https://freetools.codered-engine.workers.dev",
  hire: "https://hire.codered-engine.workers.dev",
  audit: "https://audit-delivery.codered-engine.workers.dev",
};

const SITEMAPS = {
  blog: ["/sitemap.xml", "/sitemap-de.xml"],
  freetools: ["/sitemap.xml"],
  hire: [],
  audit: [],
};

const EXTRAS = {
  blog: ["/", "/rss.xml", "/llms.txt", "/ai.txt", "/robots.txt", "/404.html", "/sitemap-de.xml"],
  freetools: ["/", "/tools", "/guides", "/de/", "/check", "/stats", "/robots.txt", "/llms.txt", "/ai.txt", "/404.html"],
  hire: ["/", "/de/", "/index.md", "/openapi.json", "/feed.xml", "/robots.txt", "/404.html"],
  audit: ["/", "/robots.txt"],
};

const UA = "Mozilla/5.0 (compatible; codered-migrate/1.0; +https://codered-engine.workers.dev)";
const RETRIES = 3;

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
}

const hosts = arg("hosts", "blog,freetools,hire,audit").split(",").map((s) => s.trim());
const concurrency = Number(arg("concurrency", "6"));

function safeName(path) {
  let p = path.replace(/^\/+/, "");
  if (p === "" || p.endsWith("/")) p += "index.html";
  else if (!/\.[a-z0-9]{1,8}$/i.test(p)) p += ".html";
  return p.replace(/[^A-Za-z0-9._/-]/g, (c) => "_" + c.charCodeAt(0).toString(16));
}

async function get(url) {
  let lastErr;
  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "user-agent": UA, accept: "*/*" },
        redirect: "follow",
        signal: AbortSignal.timeout(30_000),
      });
      const buf = Buffer.from(await res.arrayBuffer());
      return { status: res.status, headers: res.headers, body: buf, url: res.url || url };
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }
  throw lastErr;
}

async function pool(items, limit, worker) {
  const out = new Array(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await worker(items[i], i);
    }
  });
  await Promise.all(runners);
  return out;
}

function locs(xml) {
  return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]);
}

function internalLinks(host, html, path) {
  const found = [];
  const base = SITES[host];
  for (const m of html.matchAll(/(?:href|src)\s*=\s*"([^"]+)"/g)) {
    const raw = m[1];
    if (!raw || raw.startsWith("#") || raw.startsWith("mailto:") || raw.startsWith("data:")) continue;
    let abs;
    try {
      abs = new URL(raw, base + path);
    } catch {
      continue;
    }
    if (abs.origin !== base) continue;
    if (/\/(og|api|go|t)\//.test(abs.pathname)) continue;
    if (/\.[a-z0-9]{2,5}$/i.test(abs.pathname) && !/\.(html|xml|txt|md|json)$/i.test(abs.pathname)) continue;
    found.push(abs.pathname);
  }
  return found;
}

const queue = [];
const seen = new Set();

function add(host, path) {
  const key = host + path;
  if (seen.has(key)) return;
  if (!path.startsWith("/")) return;
  seen.add(key);
  queue.push({ host, path });
}

for (const host of hosts) {
  for (const sm of SITEMAPS[host] || []) {
    try {
      const res = await get(SITES[host] + sm);
      if (res.status === 200) {
        const list = locs(res.body.toString("utf8"));
        console.log(`${host}${sm}: ${list.length} urls`);
        for (const u of list) add(host, new URL(u).pathname);
      } else {
        console.log(`${host}${sm}: HTTP ${res.status}`);
      }
    } catch (err) {
      console.error(`${host}${sm} failed: ${err.message}`);
    }
  }
  for (const p of EXTRAS[host] || []) add(host, p);
}

console.log(`queued ${queue.length} pages`);

const manifest = { capturedAt: new Date().toISOString(), sites: {}, pages: [], extras: [] };

async function savePage(host, path) {
  const url = SITES[host] + path;
  try {
    const res = await get(url);
    const rel = `${host}/${safeName(path)}`;
    const file = join(SNAP, rel);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, res.body);
    const type = res.headers.get("content-type") || "";
    const entry = { host, path, url, status: res.status, type, file: rel, bytes: res.body.length, finalUrl: res.url };
    if (type.includes("text/html")) {
      manifest.pages.push(entry);
      return { entry, html: res.body.toString("utf8") };
    }
    manifest.extras.push(entry);
    return { entry, html: null };
  } catch (err) {
    const entry = { host, path, url, status: 0, type: "", error: String(err.message || err), file: null, bytes: 0 };
    manifest.extras.push(entry);
    console.error(`FAIL ${host}${path}: ${err.message}`);
    return { entry, html: null };
  }
}

const first = await pool(queue, concurrency, ({ host, path }) => savePage(host, path));

const follow = [];
for (let i = 0; i < first.length; i++) {
  if (!first[i] || !first[i].html) continue;
  for (const p of internalLinks(queue[i].host, first[i].html, queue[i].path)) {
    const key = queue[i].host + p;
    if (seen.has(key)) continue;
    seen.add(key);
    follow.push({ host: queue[i].host, path: p });
  }
}
console.log(`following ${follow.length} extra internal links`);
const second = await pool(follow, concurrency, ({ host, path }) => savePage(host, path));

const fileLinks = new Set();
for (const { html } of [...first, ...second]) {
  if (!html) continue;
  for (const m of html.matchAll(/(?:href|src)\s*=\s*"([^"]+)"/g)) {
    const raw = m[1];
    if (!/\.(json|pdf|xml|txt|csv|md)(\?|#|$)/i.test(raw)) continue;
    let abs;
    try {
      abs = new URL(raw, SITES.blog);
    } catch {
      continue;
    }
    const host = hosts.find((h) => SITES[h] === abs.origin);
    if (!host) continue;
    const key = host + abs.pathname;
    if (seen.has(key)) continue;
    seen.add(key);
    fileLinks.add(JSON.stringify({ host, path: abs.pathname }));
  }
}
const third = await pool([...fileLinks].map((s) => JSON.parse(s)), concurrency, ({ host, path }) => savePage(host, path));
console.log(`linked files: ${third.length}`);

const ogUrls = new Set();
const altUrls = new Set();
for (const { html } of [...first, ...second, ...third]) {
  if (!html) continue;
  for (const m of html.matchAll(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/g)) ogUrls.add(m[1]);
  for (const m of html.matchAll(/<meta[^>]+content="([^"]+)"[^>]+property="og:image"/g)) ogUrls.add(m[1]);
  for (const m of html.matchAll(/<link[^>]+rel="icon"[^>]+href="([^"]+)"/g)) altUrls.add(m[1]);
  for (const m of html.matchAll(/<link[^>]+href="([^"]+)"[^>]+rel="icon"/g)) altUrls.add(m[1]);
}

for (const host of hosts) {
  for (const p of ["/favicon.svg", "/favicon.ico", "/apple-touch-icon.png"]) {
    try {
      const res = await get(SITES[host] + p);
      if (res.status === 200) altUrls.add(SITES[host] + p);
    } catch { /* optional */ }
  }
}
for (const u of ogUrls) altUrls.add(u);

console.log(`assets: ${altUrls.size} urls`);

const assets = await pool([...altUrls], concurrency, async (u) => {
  const abs = new URL(u, SITES.blog);
  try {
    const res = await get(abs.href);
    if (res.status !== 200) return { url: u, status: res.status, skipped: true };
    const host = hosts.find((h) => SITES[h] === abs.origin) || "external";
    const rel = `_assets/${host}/${safeName(abs.pathname)}`;
    const file = join(SNAP, rel);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, res.body);
    return { url: u, origin: abs.origin, path: abs.pathname, file: rel, bytes: res.body.length, type: res.headers.get("content-type") || "" };
  } catch (err) {
    return { url: u, error: String(err.message || err) };
  }
});

manifest.assets = assets.filter(Boolean);
manifest.stats = {
  pages: manifest.pages.length,
  extras: manifest.extras.length,
  assets: manifest.assets.length,
  byStatus: manifest.pages.reduce((acc, p) => ((acc[p.status] = (acc[p.status] || 0) + 1), acc), {}),
};

await mkdir(SNAP, { recursive: true });
await writeFile(join(SNAP, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

const bad = manifest.pages.filter((p) => p.status !== 200);
console.log(JSON.stringify(manifest.stats, null, 2));
if (bad.length) {
  console.log(`non-200 pages: ${bad.length}`);
  for (const b of bad.slice(0, 20)) console.log(` ${b.status} ${b.host}${b.path}`);
}
console.log(`snapshot written to migrate/snapshot (${existsSync(SNAP) ? "ok" : "missing"})`);
