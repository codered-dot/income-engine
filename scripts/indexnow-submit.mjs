#!/usr/bin/env node
/**
 * Submit every URL in the live income-engine sitemaps to IndexNow.
 *
 *   node scripts/indexnow-submit.mjs
 *   node scripts/indexnow-submit.mjs --dry-run
 *
 * The script waits for the key file at the live site root, reads the sitemap
 * index (or sitemap.xml if there is no index), and sends one POST per URL to
 * https://api.indexnow.org/indexnow so every URL has its own real HTTP response.
 * Results are printed one line per URL and stored in traffic/indexnow/.
 *
 * Environment:
 *   INDEXNOW_ORIGIN       default https://codered-dot.github.io/income-engine
 *   INDEXNOW_ENDPOINT     default https://api.indexnow.org/indexnow
 *   INDEXNOW_DELAY_MS     delay between URLs, default 120
 *   INDEXNOW_KEY_WAIT_MS  max wait for the deployed key file, default 600000
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  INDEXNOW_KEY,
  INDEXNOW_KEY_FILE,
  indexNowKeyLocation,
} from "../migrate/lib/indexnow.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ORIGIN = (process.env.INDEXNOW_ORIGIN || "https://codered-dot.github.io/income-engine").replace(/\/+$/, "");
const ENDPOINT = process.env.INDEXNOW_ENDPOINT || "https://api.indexnow.org/indexnow";
const DELAY_MS = Math.max(0, Number(process.env.INDEXNOW_DELAY_MS || 120));
const KEY_WAIT_MS = Math.max(0, Number(process.env.INDEXNOW_KEY_WAIT_MS || 600000));
const HOST = new URL(ORIGIN).host;
const KEY_LOCATION = indexNowKeyLocation(ORIGIN);
const USER_AGENT = "codered-indexnow/1.0 (+https://codered-dot.github.io/income-engine/)";
const SITEMAP_INDEX = `${ORIGIN}/sitemap-index.xml`;
const ROOT_SITEMAP = `${ORIGIN}/sitemap.xml`;
const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchText(url, { timeoutMs = 30000, headers = {} } = {}) {
  const res = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(timeoutMs),
    headers: { "user-agent": USER_AGENT, "cache-control": "no-cache", ...headers },
  });
  return { status: res.status, text: await res.text().catch(() => "") };
}

function locs(xml) {
  return [...String(xml).matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]);
}

async function waitForKey() {
  const started = Date.now();
  let attempt = 0;
  let last = "no response";
  while (Date.now() - started <= KEY_WAIT_MS) {
    attempt += 1;
    try {
      const res = await fetchText(`${KEY_LOCATION}?t=${Date.now()}`, { timeoutMs: 15000 });
      if (res.status === 200 && res.text.trim() === INDEXNOW_KEY) {
        console.log(`key file ok after ${attempt} check(s): ${KEY_LOCATION}`);
        return;
      }
      last = `HTTP ${res.status}, ${res.text.trim().length} bytes`;
    } catch (error) {
      last = String((error && error.message) || error);
    }
    if (dryRun) {
      console.log(`key file not live yet (${last}); continuing because --dry-run is set`);
      return;
    }
    const every = attempt === 1 || attempt % 6 === 0;
    if (every) console.log(`waiting for key file (${attempt}): ${last}`);
    await sleep(5000);
  }
  throw new Error(`Key file did not answer with the key at ${KEY_LOCATION}: ${last}`);
}

async function discoverUrls() {
  const sources = [];
  const childSitemaps = [];
  try {
    const idx = await fetchText(`${SITEMAP_INDEX}?t=${Date.now()}`);
    if (idx.status === 200) {
      const found = locs(idx.text).filter((url) => {
        try {
          return new URL(url).host === HOST;
        } catch {
          return false;
        }
      });
      if (found.length) {
        sources.push({ url: SITEMAP_INDEX, status: idx.status, count: found.length, kind: "index" });
        childSitemaps.push(...found);
      }
    }
  } catch {
    // Fall back to the root sitemap below.
  }
  if (!childSitemaps.length) {
    const root = await fetchText(`${ROOT_SITEMAP}?t=${Date.now()}`);
    if (root.status !== 200) throw new Error(`Sitemap ${ROOT_SITEMAP} answered HTTP ${root.status}`);
    childSitemaps.push(ROOT_SITEMAP);
  }

  const seen = new Set();
  const urls = [];
  for (const sitemapUrl of childSitemaps) {
    const res = await fetchText(`${sitemapUrl}?t=${Date.now()}`);
    if (res.status !== 200) throw new Error(`Sitemap ${sitemapUrl} answered HTTP ${res.status}`);
    const found = locs(res.text);
    let added = 0;
    for (const url of found) {
      let parsed;
      try {
        parsed = new URL(url);
      } catch {
        continue;
      }
      if (parsed.protocol !== "https:" || parsed.host !== HOST) continue;
      if (seen.has(url)) continue;
      seen.add(url);
      urls.push(url);
      added += 1;
    }
    sources.push({ url: sitemapUrl, status: res.status, count: added, kind: "sitemap" });
  }
  return { sources, urls };
}

async function submitOne(url) {
  const payload = {
    host: HOST,
    key: INDEXNOW_KEY,
    keyLocation: KEY_LOCATION,
    urlList: [url],
  };
  let attempts = 0;
  let last = { status: 0, body: "" };
  while (attempts < 4) {
    attempts += 1;
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        signal: AbortSignal.timeout(30000),
        headers: {
          "content-type": "application/json; charset=utf-8",
          "user-agent": USER_AGENT,
        },
        body: JSON.stringify(payload),
      });
      const body = (await res.text().catch(() => "")).replace(/\s+/g, " ").trim().slice(0, 300);
      last = { status: res.status, body };
      if (res.status === 200 || res.status === 202) break;
      if (res.status === 429 || res.status >= 500) {
        const wait = res.headers.get("retry-after");
        await sleep(Math.min(30000, Math.max(2000, Number(wait || 0) * 1000 || 3000)));
        continue;
      }
      break;
    } catch (error) {
      last = { status: 0, body: String((error && error.message) || error).slice(0, 300) };
      if (attempts < 4) await sleep(2000);
    }
  }
  return { url, status: last.status, ok: last.status === 200 || last.status === 202, attempts, response: last.body };
}

async function main() {
  console.log(`IndexNow origin: ${ORIGIN}`);
  console.log(`IndexNow endpoint: ${ENDPOINT}`);
  console.log(`Key location: ${KEY_LOCATION}`);
  await waitForKey();
  const { sources, urls } = await discoverUrls();
  console.log(`sitemaps: ${sources.map((s) => `${s.url} (${s.count})`).join(", ")}`);
  console.log(`URLs to submit: ${urls.length}`);
  if (!urls.length) throw new Error("No URL found in the live sitemaps.");

  if (dryRun) {
    for (const url of urls) console.log(`DRY ${url}`);
    console.log(JSON.stringify({ host: HOST, keyLocation: KEY_LOCATION, sources, urlCount: urls.length, first: urls.slice(0, 5) }, null, 2));
    return;
  }

  const generatedAt = new Date().toISOString();
  const results = [];
  for (let i = 0; i < urls.length; i += 1) {
    const result = await submitOne(urls[i]);
    results.push({ ...result, checkedAt: new Date().toISOString() });
    console.log(`HTTP ${result.status || "ERR"}${result.attempts > 1 ? ` (attempts ${result.attempts})` : ""} ${result.url}`);
    if (i < urls.length - 1 && DELAY_MS) await sleep(DELAY_MS);
  }

  const summary = {};
  for (const r of results) summary[String(r.status)] = (summary[String(r.status)] || 0) + 1;
  const report = {
    version: 1,
    generatedAt,
    origin: ORIGIN,
    host: HOST,
    endpoint: ENDPOINT,
    keyLocation: KEY_LOCATION,
    sitemapIndex: SITEMAP_INDEX,
    sitemaps: sources,
    urlCount: urls.length,
    accepted: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
    summaryByStatus: summary,
    results,
  };
  const outDir = join(ROOT, "traffic/indexnow");
  await mkdir(outDir, { recursive: true });
  const day = generatedAt.slice(0, 10);
  const latest = join(outDir, "latest.json");
  const dated = join(outDir, `${day}.json`);
  const text = JSON.stringify(report, null, 2) + "\n";
  await writeFile(latest, text);
  await writeFile(dated, text);
  console.log(`summary: ${JSON.stringify({ urlCount: report.urlCount, accepted: report.accepted, failed: report.failed, byStatus: summary })}`);
  console.log(`report: traffic/indexnow/latest.json and traffic/indexnow/${day}.json`);
  if (report.failed > 0) {
    console.error(`IndexNow refused ${report.failed} URL(s).`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
