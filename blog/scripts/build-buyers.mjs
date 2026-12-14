#!/usr/bin/env node
// Read one real live example for each of the four buyer hubs and write it to
// src/buyers.generated.js.
//
// Four reads, each from a service that is already live:
//   1. Codered Data API  /v1/preview        (no key, real JSON)
//   2. deadline-feed     /v1/notices?limit=3 (no key, real tender rows)
//   3. codered-watch     a real HTTP + TLS + DMARC check of one URL
//   4. freetools         /api/check?url=...  (no key, real check result)
//
// Nothing here is a mock. When a service does not answer, the field stays null
// with the reason in `errors`, and the page says the example was unavailable.
// Never writes KV, never deploys.

import { writeFileSync } from "node:fs";
import { dirname, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";
import { connect } from "node:tls";

const root = resolvePath(dirname(fileURLToPath(import.meta.url)), "..");
const target = resolvePath(root, "src", "buyers.generated.js");
const UA = "codered-blog-buyers/1.0 (+https://blog.codered-engine.workers.dev/)";

const WATCH_URL = "https://www.netlify.com/";
const WATCH_HOST = "www.netlify.com";
// DMARC lives on the registrable domain, not on the host we check.
const DMARC_NAME = WATCH_HOST.replace(/^www\./, "");
const TOOLS_TARGET = "wikipedia.org";

async function getJson(url, timeoutMs = 25000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      headers: { "user-agent": UA, accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`${url} answered HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function pickPreview(payload) {
  const sample = payload && payload.sample;
  if (!sample || !Array.isArray(payload.domains) || payload.domains.length === 0) {
    throw new Error("the preview carried no domains");
  }
  return {
    fetched_at: new Date().toISOString(),
    generated_at: payload.generated_at || null,
    method_version: payload.method_version || null,
    note: sample.note || null,
    pricing_url: sample.pricing_url || null,
    domains_in_index: Number.isFinite(sample.domains_in_index) ? sample.domains_in_index : null,
    domains_listed: Number.isFinite(sample.domains_listed) ? sample.domains_listed : null,
    domains: payload.domains.map((row) => ({
      domain: row.domain,
      score: row.score,
      grade: row.grade,
      rank: row.rank,
      category: row.category || null,
    })),
    record: payload.record
      ? {
          domain: payload.record.domain,
          score: payload.record.score,
          grade: payload.record.grade,
          rank: payload.record.rank,
          of: payload.record.of || null,
          checked_at: payload.record.checked_at || null,
          title: payload.record.page && payload.record.page.title ? payload.record.page.title : null,
          checks: Array.isArray(payload.record.checks)
            ? payload.record.checks.map((check) => ({
                id: check.id,
                title: check.title,
                score: check.score,
                maxScore: check.maxScore,
                status: check.status,
              }))
            : [],
        }
      : null,
  };
}

function pickNotices(payload) {
  const rows = Array.isArray(payload && payload.data) ? payload.data : [];
  // The exhibit should be a notice that carries a deadline and a value: one
  // with nulls proves the nulls rule, one with both proves the shape.
  const withDeadline = rows.find((row) => row.deadline_at && Number.isFinite(row.value_amount)) || rows[0];
  if (!withDeadline) throw new Error("the feed returned no notices");
  return {
    fetched_at: new Date().toISOString(),
    count: rows.length,
    notice: withDeadline,
    null_example: rows.find((row) => !row.deadline_at) || null,
  };
}

async function tlsInfo(host) {
  return new Promise((resolve) => {
    const socket = connect({ host, servername: host, port: 443, timeout: 15000 }, () => {
      const certificate = socket.getPeerCertificate();
      socket.end();
      if (!certificate || !certificate.valid_to) return resolve({ valid_from: null, valid_to: null, issuer: null });
      resolve({
        valid_from: new Date(certificate.valid_from).toISOString(),
        valid_to: new Date(certificate.valid_to).toISOString(),
        issuer: certificate.issuer ? certificate.issuer.O || certificate.issuer.CN || null : null,
      });
    });
    socket.on("error", () => resolve({ valid_from: null, valid_to: null, issuer: null }));
    socket.on("timeout", () => {
      socket.destroy();
      resolve({ valid_from: null, valid_to: null, issuer: null });
    });
  });
}

async function dmarcRecord(name) {
  const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(`_dmarc.${name}`)}&type=TXT`;
  const payload = await getJsonWithHeader(url);
  const answers = Array.isArray(payload.Answer) ? payload.Answer : [];
  const record = answers.map((answer) => answer.data).find((data) => String(data).includes("v=DMARC1"));
  return { name: `_dmarc.${name}`, record: record ? String(record).replace(/^"|"$/g, "") : null, queried_at: new Date().toISOString() };
}

async function getJsonWithHeader(url) {
  const response = await fetch(url, { headers: { "user-agent": UA, accept: "application/dns-json" } });
  if (!response.ok) throw new Error(`${url} answered HTTP ${response.status}`);
  return response.json();
}

async function watchCheck() {
  const started = Date.now();
  const response = await fetch(WATCH_URL, {
    headers: { "user-agent": UA },
    redirect: "follow",
  });
  const ttfb = Date.now() - started;
  const html = await response.text();
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || null;
  const canonical = (html.match(/<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["']/i) || [])[1] || null;
  const robots = (html.match(/<meta[^>]+name=["']robots["'][^>]*content=["']([^"']+)["']/i) || [])[1] || null;
  const tls = await tlsInfo(WATCH_HOST);
  let dmarc = null;
  let dmarcError = null;
  try {
    dmarc = await dmarcRecord(DMARC_NAME);
  } catch (error) {
    dmarcError = String((error && error.message) || error);
  }
  return {
    checked_at: new Date().toISOString(),
    url: WATCH_URL,
    status: response.status,
    ttfb_ms: ttfb,
    title: title ? title.replace(/\s+/g, " ").trim() : null,
    canonical,
    robots,
    tls,
    dmarc,
    dmarc_error: dmarcError,
    bytes: html.length,
  };
}

function pickToolsCheck(payload) {
  if (!payload || !Array.isArray(payload.checks)) throw new Error("the free check carried no checks");
  return {
    fetched_at: payload.fetchedAt || new Date().toISOString(),
    domain: payload.domain,
    score: payload.score,
    grade: payload.grade,
    checks: payload.checks.map((check) => ({
      id: check.id,
      label: check.label,
      score: check.score,
      status: check.status,
      summary: check.summary,
    })),
  };
}

const errors = {};
let dataApi = null;
let tenders = null;
let watch = null;
let tools = null;

try {
  dataApi = pickPreview(await getJson("https://data.codered-engine.workers.dev/v1/preview"));
  console.log(`data api   ${dataApi.domains.length} domains, generated_at ${dataApi.generated_at}`);
} catch (error) {
  errors.data_api = String((error && error.message) || error);
  console.error(`data api   FAIL ${errors.data_api}`);
}

try {
  tenders = pickNotices(await getJson("https://deadline-feed.codered-engine.workers.dev/v1/notices?limit=3"));
  console.log(`tenders    ${tenders.count} notices, exhibit ${tenders.notice.notice_id}`);
} catch (error) {
  errors.tenders = String((error && error.message) || error);
  console.error(`tenders    FAIL ${errors.tenders}`);
}

try {
  watch = await watchCheck();
  console.log(`watch      ${watch.status} in ${watch.ttfb_ms} ms, TLS to ${watch.tls.valid_to}, DMARC ${watch.dmarc && watch.dmarc.record ? "found" : "not found"}`);
} catch (error) {
  errors.watch = String((error && error.message) || error);
  console.error(`watch      FAIL ${errors.watch}`);
}

try {
  tools = pickToolsCheck(await getJson(`https://freetools.codered-engine.workers.dev/api/check?url=${encodeURIComponent(TOOLS_TARGET)}`));
  console.log(`free tools ${tools.domain} ${tools.score} (${tools.grade}) over ${tools.checks.length} checks`);
} catch (error) {
  errors.tools = String((error && error.message) || error);
  console.error(`free tools FAIL ${errors.tools}`);
}

const body = `// Generated by scripts/build-buyers.mjs. Do not edit by hand.
// One real live example for each buyer hub, read on ${new Date().toISOString()}.
// Rebuild with: npm run buyers
export const BUYER_DATA = ${JSON.stringify({ built_at: new Date().toISOString(), data_api: dataApi, tenders, watch, tools, errors }, null, 2)};
`;

writeFileSync(target, body);
console.log(`\nWrote ${target}`);
const missing = Object.keys(errors).length;
if (missing > 0) {
  console.error(`${missing} of 4 examples could not be read. The pages say so.`);
  process.exitCode = 1;
}
