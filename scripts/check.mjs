#!/usr/bin/env node
/**
 * The free AI-readiness check. Five checks, no key, no paid endpoint.
 *
 *   node scripts/check.mjs https://example.com
 *   node scripts/check.mjs https://example.com --json
 */

import { createHash } from "node:crypto";

const BOTS = ["GPTBot", "ClaudeBot", "PerplexityBot", "CCBot", "Google-Extended"];
const HEADERS = [
  "strict-transport-security",
  "content-security-policy",
  "x-content-type-options",
  "referrer-policy",
  "permissions-policy",
  "x-frame-options",
];

/** Add https:// when missing, drop the trailing slash, keep the query. */
export function normaliseUrl(input) {
  let v = String(input || "").trim();
  if (!v) return "";
  if (!/^https?:\/\//i.test(v)) v = "https://" + v;
  try {
    const u = new URL(v);
    const path = u.pathname.replace(/\/$/, "") || "/";
    return u.origin + path + u.search;
  } catch {
    return "";
  }
}

export function hashUrl(url) {
  return createHash("sha256").update(normaliseUrl(url)).digest("hex").slice(0, 16);
}

export function gradeFor(score) {
  if (score >= 85) return "A";
  if (score >= 70) return "B";
  if (score >= 55) return "C";
  if (score >= 40) return "D";
  return "F";
}

/** Which AI crawlers a robots.txt names, and whether it blocks them. */
export function parseRobots(text) {
  const named = new Map();
  let current = [];
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    const [key, ...rest] = line.split(":");
    const value = rest.join(":").trim();
    const k = key.trim().toLowerCase();
    if (k === "user-agent") current = [value.toLowerCase()];
    else if (k === "user-agent") continue;
    else if (k === "disallow" && value === "/") {
      for (const a of current) named.set(a, true);
    } else if (k === "allow" && value === "/") {
      for (const a of current) if (!named.has(a)) named.set(a, false);
    }
  }
  return named;
}

async function read(url, fetchImpl) {
  try {
    const res = await fetchImpl(url, {
      redirect: "follow",
      headers: { "user-agent": "codered-engine-check/1.0" },
      signal: AbortSignal.timeout(15000),
    });
    const text = await res.text();
    return { ok: res.ok, status: res.status, text, headers: res.headers };
  } catch (err) {
    return { ok: false, status: 0, text: "", headers: null, error: String((err && err.message) || err) };
  }
}

/** Run the five checks against one URL. Never throws. */
export async function runCheck(input, { fetchImpl = globalThis.fetch, now = Date.now() } = {}) {
  const url = normaliseUrl(input);
  const checkedAt = new Date(now).toISOString();
  if (!url) {
    return { url: String(input || ""), hash: "", checkedAt, score: 0, grade: "F", checks: [], error: "not a URL" };
  }
  const base = url.replace(/\/$/, "");
  const [home, robots, llms, sitemap] = await Promise.all([
    read(base + "/", fetchImpl),
    read(base + "/robots.txt", fetchImpl),
    read(base + "/llms.txt", fetchImpl),
    read(base + "/sitemap.xml", fetchImpl),
  ]);
  const checks = [];

  const llmsOk = llms.ok && llms.text.trim().length > 20;
  checks.push({
    id: "llms",
    name: "llms.txt",
    status: llmsOk ? "pass" : "fail",
    points: llmsOk ? 20 : 0,
    detail: llmsOk ? `found, ${llms.text.trim().length} characters` : `HTTP ${llms.status || llms.error || "error"}`,
  });

  const named = robots.ok ? parseRobots(robots.text) : new Map();
  const bots = BOTS.filter((b) => named.has(b.toLowerCase()));
  const blocked = bots.filter((b) => named.get(b.toLowerCase()) === true);
  const robotsStatus = !robots.ok ? "fail" : blocked.length ? "warn" : bots.length ? "pass" : "warn";
  checks.push({
    id: "robots",
    name: "robots.txt for AI crawlers",
    status: robotsStatus,
    points: robotsStatus === "pass" ? 20 : robotsStatus === "warn" ? 10 : 0,
    detail: robots.ok
      ? `${bots.length} of ${BOTS.length} AI crawlers named${blocked.length ? `, ${blocked.length} blocked` : ""}`
      : `HTTP ${robots.status || robots.error || "error"}`,
  });

  const present = home.ok && home.headers ? HEADERS.filter((h) => home.headers.get(h)) : [];
  const headerStatus = present.length >= 5 ? "pass" : present.length >= 3 ? "warn" : "fail";
  checks.push({
    id: "headers",
    name: "security headers",
    status: headerStatus,
    points: headerStatus === "pass" ? 20 : headerStatus === "warn" ? 10 : 0,
    detail: `${present.length} of ${HEADERS.length} present`,
  });

  const ld = home.ok ? (home.text.match(/<script[^>]+application\/ld\+json[^>]*>/gi) || []).length : 0;
  checks.push({
    id: "jsonld",
    name: "structured data (JSON-LD)",
    status: ld ? "pass" : "warn",
    points: ld ? 20 : 10,
    detail: ld ? `${ld} block(s)` : "no JSON-LD block",
  });

  const locs = sitemap.ok ? (sitemap.text.match(/<loc>/g) || []).length : 0;
  checks.push({
    id: "sitemap",
    name: "sitemap",
    status: locs ? "pass" : "warn",
    points: locs ? 20 : 10,
    detail: locs ? `${locs} URLs` : `HTTP ${sitemap.status || sitemap.error || "error"}`,
  });

  const score = Math.min(100, checks.reduce((a, c) => a + c.points, 0));
  const allFailed = !home.ok && !robots.ok && !llms.ok && !sitemap.ok;
  return {
    url,
    hash: hashUrl(url),
    checkedAt,
    score,
    grade: gradeFor(score),
    checks,
    error: allFailed ? "the site could not be reached" : null,
  };
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const target = process.argv[2];
  if (!target) {
    console.error("usage: node scripts/check.mjs <url> [--json]");
    process.exit(2);
  }
  const result = await runCheck(target);
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`${result.url}  score ${result.score}/100 (${result.grade})`);
    for (const c of result.checks) console.log(`  ${c.status.toUpperCase().padEnd(4)} ${c.name}: ${c.detail}`);
    if (result.error) console.log(`  error: ${result.error}`);
  }
  process.exit(result.error ? 1 : 0);
}
