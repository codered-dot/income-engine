// Gate B fetcher. Usage:
//   node fetch.mjs raw-html fetch-meta.json
// Checks robots.txt per host, fetches each sample URL once with the test UA,
// 1 request/second, saves gzipped raw HTML + metadata. No extraction here.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { UA, sleep, nowUtc, isAllowed, stripTags } from "./lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const rawDirArg = process.argv[2] || "raw-html";
const metaOutArg = process.argv[3] || "fetch-meta.json";
const rawDir = path.resolve(here, rawDirArg);
const metaOut = path.resolve(here, metaOutArg);
mkdirSync(rawDir, { recursive: true });
mkdirSync(path.join(rawDir, "robots"), { recursive: true });

const sample = JSON.parse(readFileSync(path.join(here, "sample.json"), "utf8"));
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const sleepMs = 1100;

async function fetchRobots(host) {
  const url = `https://${host}/robots.txt`;
  const rec = { host, url, fetchedAt: null, httpStatus: null, finalUrl: null, bytes: 0, sha256: null, allowedAll: true, error: null };
  try {
    const res = await fetch(url, { headers: { "user-agent": UA }, redirect: "follow", signal: AbortSignal.timeout(30000) });
    const buf = Buffer.from(await res.arrayBuffer());
    rec.fetchedAt = nowUtc();
    rec.httpStatus = res.status;
    rec.finalUrl = res.url;
    rec.bytes = buf.length;
    rec.sha256 = sha256(buf);
    if (res.status === 200) {
      const txt = buf.toString("utf8");
      writeFileSync(path.join(rawDir, "robots", `${host}.txt`), txt);
      rec.txt = txt;
    } else if (res.status === 404 || res.status === 410) {
      rec.txt = "";
      writeFileSync(path.join(rawDir, "robots", `${host}.txt`), "");
    } else {
      // 401/403/5xx/other: treat as disallow-all (conservative).
      rec.txt = null;
      rec.allowedAll = false;
      if (buf.length) writeFileSync(path.join(rawDir, "robots", `${host}.txt`), buf.toString("utf8"));
    }
  } catch (e) {
    rec.error = String(e.message || e);
    rec.txt = null;
    rec.allowedAll = false;
  }
  return rec;
}

const metas = [];
const robotsCache = new Map();

for (const r of sample.records) {
  const host = new URL(r.url).host;
  if (!robotsCache.has(host)) {
    const rob = await fetchRobots(host);
    robotsCache.set(host, rob);
    await sleep(sleepMs);
  }
  const rob = robotsCache.get(host);
  const u = new URL(r.url);
  let decision;
  if (rob.txt === null) decision = { allowed: false, matchedRule: "robots_unavailable_or_error" };
  else decision = isAllowed(rob.txt, "PTPFieldTestBot", u.pathname + u.search);
  const meta = {
    id: r.id, category: r.category, shop: r.shop, url: r.url,
    robots: { url: rob.url, httpStatus: rob.httpStatus, fetchedAt: rob.fetchedAt, sha256: rob.sha256, allowed: decision.allowed, matchedRule: decision.matchedRule },
    fetchedAt: null, finalUrl: null, httpStatus: null, contentType: null, bytes: 0, sha256: null, htmlFile: null, error: null, robotsBlocked: false,
  };
  if (!decision.allowed) {
    meta.robotsBlocked = true;
    meta.error = "robots_disallowed";
    metas.push(meta);
    continue;
  }
  try {
    const res = await fetch(r.url, {
      headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1", "accept-language": "de-DE,de;q=0.9,en;q=0.5" },
      redirect: "follow",
      signal: AbortSignal.timeout(45000),
    });
    const buf = Buffer.from(await res.arrayBuffer());
    meta.fetchedAt = nowUtc();
    meta.finalUrl = res.url;
    meta.httpStatus = res.status;
    meta.contentType = (res.headers.get("content-type") || "").toLowerCase();
    meta.bytes = buf.length;
    meta.sha256 = sha256(buf);
    if (buf.length > 0) {
      const gz = gzipSync(buf, { level: 9 });
      const fn = `${r.id}.html.gz`;
      writeFileSync(path.join(rawDir, fn), gz);
      meta.htmlFile = `${rawDirArg}/${fn}`;
      meta.htmlGzBytes = gz.length;
    }
    if (res.status !== 200) meta.error = `http_${res.status}`;
    await sleep(sleepMs);
  } catch (e) {
    meta.fetchedAt = nowUtc();
    meta.error = String(e.message || e);
    await sleep(sleepMs);
  }
  metas.push(meta);
  console.log(`${r.id} ${meta.httpStatus ?? "ERR"} ${meta.bytes}b robots=${decision.allowed ? "ok" : "BLOCK"} ${meta.url.replace(/^https:\/\/(www\.)?/, "").slice(0, 70)}`);
}

const robotsOut = [...robotsCache.values()].map(({ txt, ...rest }) => rest);
writeFileSync(metaOut, JSON.stringify({ fetchedAt: nowUtc(), userAgent: UA, requestDelayMs: sleepMs, records: metas, robots: robotsOut }, null, 2) + "\n");
console.log(`wrote ${path.basename(metaOut)} (${metas.length} records)`);
