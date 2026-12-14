#!/usr/bin/env node
// Submit new URLs to IndexNow, after the deploy answers 200.
//
// The key lives in `src/ownership.js`, the same file the Worker serves at
// /<key>.txt. This script first reads that URL and compares the body, because
// IndexNow rejects a list when the host does not serve the key. Only a 200 or
// 202 from the endpoint counts as accepted.
//
// Usage:
//   node scripts/indexnow.mjs              the URLs in scripts/indexnow-new-urls.json
//   node scripts/indexnow.mjs --all        every URL in the live /sitemap.xml
//   node scripts/indexnow.mjs --dry-run    print the POST body, send nothing
//
// For the GitHub Pages build, set the origin first:
//   INDEXNOW_ORIGIN=https://codered-dot.github.io/income-engine/blog npm run indexnow
// The key file is exported to that path, so keyLocation follows it.
//
// One host per request. The endpoint is https://api.indexnow.org/indexnow.

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { INDEXNOW_KEY } from "../src/ownership.js";
import { SITE } from "../src/catalog.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ORIGIN = (process.env.INDEXNOW_ORIGIN || SITE.origin).replace(/\/+$/, "");
const HOST = new URL(ORIGIN).host;
const KEY_URL = `${ORIGIN}/${INDEXNOW_KEY}.txt`;
const SITEMAP_URL = `${ORIGIN}/sitemap.xml`;
const ENDPOINT = "https://api.indexnow.org/indexnow";
const USER_AGENT = "CodeRedIndexNow/1.0 (+https://blog.codered-engine.workers.dev/)";
const LIST_FILE = resolve(root, "scripts/indexnow-new-urls.json");

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const all = args.includes("--all");

function fail(message) {
  console.error(message);
  process.exit(1);
}

async function getText(url) {
  const response = await fetch(url, {
    headers: { "user-agent": USER_AGENT, "cache-control": "no-cache" },
  });
  return { status: response.status, body: await response.text() };
}

async function urlsFromSitemap() {
  const result = await getText(SITEMAP_URL);
  if (result.status !== 200) fail(`Sitemap answered ${result.status}. Deploy first.`);
  const locs = [...result.body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((match) => match[1]);
  return locs.filter((url) => {
    try {
      return new URL(url).host === HOST;
    } catch {
      return false;
    }
  });
}

function urlsFromList() {
  let list;
  try {
    list = JSON.parse(readFileSync(LIST_FILE, "utf8"));
  } catch (error) {
    fail(`Cannot read ${LIST_FILE}: ${error.message}`);
  }
  if (!Array.isArray(list) || list.length === 0) fail("The URL list is empty.");
  return list.map((value) => (String(value).startsWith("http") ? String(value) : `${ORIGIN}${value}`));
}

async function main() {
  const urls = all ? await urlsFromSitemap() : urlsFromList();
  if (urls.length === 0) fail("No URL to submit.");
  const seen = new Set();
  for (const url of urls) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      fail(`Not a URL: ${url}`);
    }
    if (parsed.protocol !== "https:" || parsed.host !== HOST) {
      fail(`Only https URLs on ${HOST} are allowed: ${url}`);
    }
    if (seen.has(url)) fail(`Duplicate URL in the list: ${url}`);
    seen.add(url);
  }

  const key = await getText(KEY_URL);
  if (key.status !== 200 || key.body.trim() !== INDEXNOW_KEY) {
    fail(`Key file ${KEY_URL} answered ${key.status} or wrong bytes. Deploy the blog first.`);
  }

  const body = { host: HOST, key: INDEXNOW_KEY, keyLocation: KEY_URL, urlList: urls };

  if (dryRun) {
    console.log(JSON.stringify(body, null, 2));
    return;
  }

  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8", "user-agent": USER_AGENT },
    body: JSON.stringify(body),
  });
  const text = (await response.text()).slice(0, 300);
  console.log(`POST ${ENDPOINT} -> ${response.status}${response.status === 202 ? " (accepted, pending)" : ""}`);
  if (response.status !== 200 && response.status !== 202) {
    if (text) console.error(text);
    fail("IndexNow did not accept the list.");
  }
  console.log(`Accepted ${urls.length} URL(s) for ${HOST}.`);
}

main().catch((error) => fail(error.message));
