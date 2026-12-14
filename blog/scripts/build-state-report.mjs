#!/usr/bin/env node
// Build the December 2026 snapshot of the AI Readiness Index.
//
// Every number on /state-of-ai-readiness-december-2026 comes from this script.
// It reads the public data API at build time:
//   GET /v1/meta                       the run date, the list size, the reasons
//   GET /v1/scores?limit=50&offset=N   every scored domain, in rank order
//   GET /v1/compare?domains=...        the 11 checks for up to 10 domains
//
// The API needs a free key. The key comes from CODERED_API_KEY, or from
// .scratch/data-api-key inside this pack, which is gitignored. It is never
// printed, never written into the generated file.
//
// A build reuses the previous snapshot for one hour, so running test, gate and
// deploy in a row does not spend the free quota four times. Use --force to pull
// fresh data anyway.
//
// If the API is unreachable, the previous snapshot stays and the build says how
// old it is. If there is no snapshot and no API, the build fails.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const API = "https://data.codered-engine.workers.dev";
const DATASET = "https://huggingface.co/datasets/codered-engine/ai-readiness-index";
const CACHE_MS = 60 * 60 * 1000;
const BATCH = 10; // the Free plan compares at most 10 domains per call

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const target = resolve(root, "src/state-report.generated.js");
// The raw API answer, kept so a build can recompute the summary after a fix
// without spending the free quota again. Gitignored and inside the pack.
const rawCache = resolve(root, ".scratch/state-raw.json");
const force = process.argv.includes("--force");

function readKey() {
  if (process.env.CODERED_API_KEY && process.env.CODERED_API_KEY.trim()) return process.env.CODERED_API_KEY.trim();
  for (const file of [resolve(root, ".scratch/data-api-key")]) {
    try {
      const value = readFileSync(file, "utf8").trim();
      if (value) return value;
    } catch {
      // Try the next place.
    }
  }
  return "";
}

function previous() {
  if (!existsSync(target)) return null;
  try {
    const text = readFileSync(target, "utf8");
    const match = text.match(/export const STATE_REPORT = (\{[\s\S]*\});\n/);
    return match ? JSON.parse(match[1]) : null;
  } catch {
    return null;
  }
}

function percent(part, total) {
  return total > 0 ? Math.round((part / total) * 1000) / 10 : 0;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function nearestRank(sorted, p) {
  return sorted[Math.floor((sorted.length - 1) * p)];
}

const CHECK_LABELS = {
  "robots-ai": "KI-Crawler-Zugriff",
  "llms-txt": "llms.txt-Datei",
  mcp: "MCP-Endpunkt",
  "markdown-negotiation": "Markdown-Aushandlung",
  sitemap: "XML-Sitemap",
  "structured-data": "Strukturierte Daten",
  "semantic-html": "Semantisches HTML",
  extractability: "Inhaltsextraktion",
  "answer-signals": "Antwortsignale",
  "machine-interfaces": "Maschinenschnittstellen",
  "performance-safety": "Performance und Sicherheit",
};

const CATEGORY_LABELS = {
  ai: "KI",
  developer: "Entwickler",
  ecommerce: "E-Commerce",
  education: "Bildung",
  finance: "Finanzen",
  government: "Behörden",
  news: "Nachrichten",
  saas: "SaaS",
  travel: "Reisen",
};

async function call(path, key) {
  const response = await fetch(`${API}${path}`, {
    headers: {
      authorization: `Bearer ${key}`,
      "user-agent": "codered-blog-build/1.0",
    },
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`${path.split("?")[0]} answered HTTP ${response.status}${text ? `: ${text.slice(0, 160)}` : ""}`);
  }
  return response.json();
}

async function pull(key) {
  const meta = await call("/v1/meta", key);
  const dataset = meta?.dataset;
  if (!dataset || typeof dataset.listed !== "number" || typeof dataset.scored !== "number") {
    throw new Error("/v1/meta has no dataset counts");
  }

  // The list is paginated. Ask for the pages until the API says we have them all.
  const rows = [];
  for (let offset = 0; ; offset += 50) {
    const page = await call(`/v1/scores?limit=50&offset=${offset}`, key);
    if (!Array.isArray(page?.results)) throw new Error("/v1/scores returned no results array");
    rows.push(...page.results);
    if (page.results.length === 0 || rows.length >= page.total) break;
    if (offset > 10000) throw new Error("/v1/scores did not finish paginating");
  }

  const seen = new Set();
  for (const row of rows) {
    if (!row?.domain || seen.has(row.domain)) throw new Error(`/v1/scores returned ${row?.domain || "an empty domain"} twice`);
    seen.add(row.domain);
    if (typeof row.score !== "number" || !Number.isFinite(row.score)) throw new Error(`/v1/scores has no score for ${row.domain}`);
  }
  rows.sort((a, b) => a.rank - b.rank);

  // The list row has no checks. /v1/compare returns them, ten sites per call.
  const detail = [];
  for (let index = 0; index < rows.length; index += BATCH) {
    const batch = rows.slice(index, index + BATCH).map((row) => row.domain);
    const body = await call(`/v1/compare?domains=${encodeURIComponent(batch.join(","))}`, key);
    if (body?.missing?.length) throw new Error(`/v1/compare is missing ${body.missing.join(", ")}`);
    if (!Array.isArray(body?.domains)) throw new Error("/v1/compare returned no domains array");
    detail.push(...body.domains);
  }

  return { meta, rows, detail };
}

function summarize({ meta, rows, detail }) {
  const dataset = meta.dataset;
  const unscoredTotal = dataset.last_scan?.unscored ?? dataset.listed - dataset.scored;
  const asOf = dataset.last_scan?.generated_at;
  if (!asOf || Number.isNaN(new Date(asOf).getTime())) throw new Error("/v1/meta has no usable run date");

  const byDomain = new Map(detail.map((entry) => [entry.domain, entry]));
  const scoredRows = rows.filter((row) => byDomain.has(row.domain));
  if (scoredRows.length !== dataset.scored) {
    throw new Error(`/v1/meta says ${dataset.scored} scored, but ${scoredRows.length} rows have checks`);
  }

  // The 11 checks must be the same set on every site, and the status must follow
  // the points: 0 is fail, max is pass, anything between is partial.
  const definitions = new Map();
  for (const entry of detail) {
    if (!Array.isArray(entry.checks) || entry.checks.length !== meta.check_count) {
      throw new Error(`${entry.domain} has ${entry.checks?.length ?? 0} checks, expected ${meta.check_count}`);
    }
    const row = rows.find((candidate) => candidate.domain === entry.domain);
    if (row.score !== entry.score || row.grade !== entry.grade) {
      throw new Error(`${entry.domain}: /v1/scores says ${row.score}/${row.grade}, /v1/compare says ${entry.score}/${entry.grade}`);
    }
    for (const check of entry.checks) {
      if (!definitions.has(check.id)) definitions.set(check.id, { id: check.id, name: check.name, max: check.max });
      const expected = check.score === 0 ? "fail" : check.score === check.max ? "pass" : "partial";
      if (check.status !== expected) throw new Error(`${entry.domain}/${check.id}: ${check.score}/${check.max} labelled ${check.status}`);
    }
  }
  const totalPoints = [...definitions.values()].reduce((sum, check) => sum + check.max, 0);
  if (totalPoints !== meta.total_points) throw new Error(`checks add up to ${totalPoints}, /v1/meta says ${meta.total_points}`);

  const total = scoredRows.length;
  const scores = scoredRows.map((row) => row.score).sort((a, b) => a - b);

  const gradeOrder = ["A+", "A", "B", "C", "D", "F"];
  const gradeCounts = Object.fromEntries(gradeOrder.map((grade) => [grade, 0]));
  for (const row of scoredRows) {
    if (!(row.grade in gradeCounts)) throw new Error(`${row.domain} has grade ${row.grade}`);
    gradeCounts[row.grade] += 1;
  }
  const grades = gradeOrder.map((grade) => ({ key: grade, count: gradeCounts[grade], share: percent(gradeCounts[grade], total) }));

  const bandDefs = [
    ["0-9", 0, 9],
    ["10-19", 10, 19],
    ["20-29", 20, 29],
    ["30-39", 30, 39],
    ["40-49", 40, 49],
    ["50-59", 50, 59],
    ["60-69", 60, 69],
    ["70-79", 70, 79],
    ["80-89", 80, 89],
    ["90-100", 90, 100],
  ];
  const bands = bandDefs.map(([key, low, high]) => {
    const count = scores.filter((score) => score >= low && score <= high).length;
    return { key, label: `${low}–${high}`, count, share: percent(count, total) };
  });

  const checks = [...definitions.values()].map((definition) => {
    let fail = 0;
    let partial = 0;
    let pass = 0;
    let points = 0;
    for (const entry of detail) {
      const check = entry.checks.find((candidate) => candidate.id === definition.id);
      points += check.score;
      if (check.status === "fail") fail += 1;
      else if (check.status === "pass") pass += 1;
      else partial += 1;
    }
    return {
      id: definition.id,
      name: definition.name,
      max: definition.max,
      de: CHECK_LABELS[definition.id] || definition.name,
      fail,
      partial,
      pass,
      any: partial + pass,
      failShare: percent(fail, total),
      partialShare: percent(partial, total),
      passShare: percent(pass, total),
      anyShare: percent(partial + pass, total),
      meanPoints: Math.round((points / total) * 10) / 10,
      meanPointsShare: percent(points / total, definition.max),
    };
  });
  checks.sort((a, b) => b.fail - a.fail || b.partial - a.partial || a.id.localeCompare(b.id));

  const checkById = Object.fromEntries(checks.map((check) => [check.id, check]));
  const llms = checkById["llms-txt"];
  const robots = checkById["robots-ai"];
  const sitemap = checkById.sitemap;
  if (!llms || !robots || !sitemap) throw new Error("the 11 checks are missing llms-txt, robots-ai or sitemap");

  const categories = [...new Set(scoredRows.map((row) => row.category))].map((id) => {
    const values = scoredRows.filter((row) => row.category === id).map((row) => row.score);
    return {
      id,
      de: CATEGORY_LABELS[id] || id,
      count: values.length,
      median: median(values),
      mean: Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10,
      min: Math.min(...values),
      max: Math.max(...values),
      share: percent(values.length, total),
    };
  });
  categories.sort((a, b) => b.median - a.median || a.id.localeCompare(b.id));

  const top = scoredRows.slice(0, 20).map((row) => ({
    rank: row.rank,
    domain: row.domain,
    score: row.score,
    grade: row.grade,
    category: row.category,
    de: CATEGORY_LABELS[row.category] || row.category,
  }));

  const reasons = (dataset.last_scan?.reasons || []).map((reason) => ({
    code: reason.code,
    count: reason.count,
    message: reason.message,
    share: percent(reason.count, dataset.listed),
  }));
  const unscored = reasons.reduce((sum, reason) => sum + reason.count, 0);
  if (unscored !== unscoredTotal) throw new Error(`reasons add up to ${unscored}, /v1/meta says ${unscoredTotal}`);

  return {
    asOf,
    fetchedAt: new Date().toISOString(),
    methodVersion: meta.method_version ?? null,
    source: {
      api: API,
      scores: `${API}/v1/scores`,
      domain: `${API}/v1/domain/{domain}`,
      dataset: DATASET,
      datasetMirror: "https://aiindex.codered-engine.workers.dev/",
    },
    counts: {
      listed: dataset.listed,
      scored: total,
      unscored: unscoredTotal,
      scoredShare: percent(total, dataset.listed),
      unscoredShare: percent(unscoredTotal, dataset.listed),
      checks: checks.length,
      points: totalPoints,
    },
    grades,
    bands,
    scores: {
      median: median(scores),
      mean: Math.round((scores.reduce((sum, value) => sum + value, 0) / total) * 10) / 10,
      min: scores[0],
      max: scores.at(-1),
      q1: nearestRank(scores, 0.25),
      q3: nearestRank(scores, 0.75),
      ge60: scores.filter((score) => score >= 60).length,
      ge60Share: percent(scores.filter((score) => score >= 60).length, total),
      ge80: scores.filter((score) => score >= 80).length,
      ge80Share: percent(scores.filter((score) => score >= 80).length, total),
      best: { domain: scoredRows[0].domain, score: scoredRows[0].score, grade: scoredRows[0].grade },
      worst: { domain: scoredRows.at(-1).domain, score: scoredRows.at(-1).score, grade: scoredRows.at(-1).grade },
    },
    checks,
    llms: {
      complete: llms.pass,
      partial: llms.partial,
      none: llms.fail,
      served: llms.any,
      servedShare: llms.anyShare,
      completeShare: llms.passShare,
    },
    robots: {
      pass: robots.pass,
      partial: robots.partial,
      fail: robots.fail,
      passShare: robots.passShare,
      anyShare: robots.anyShare,
    },
    sitemap: {
      points: sitemap.pass,
      any: sitemap.any,
      fail: sitemap.fail,
      uniform: sitemap.fail === total,
    },
    categories,
    top,
    blocked: {
      total: dataset.listed,
      reasons,
      unscored: unscoredTotal,
      share: percent(unscoredTotal, dataset.listed),
      robots: reasons.find((reason) => reason.code === "robots-blocked")?.count ?? 0,
      robotsShare: percent(reasons.find((reason) => reason.code === "robots-blocked")?.count ?? 0, dataset.listed),
    },
  };
}

const cached = previous();
if (!force && cached?.fetchedAt && Date.now() - new Date(cached.fetchedAt).getTime() < CACHE_MS) {
  console.log(
    `kept src/state-report.generated.js: ${cached.counts.scored} scored of ${cached.counts.listed}, taken ${cached.asOf}, pulled ${cached.fetchedAt}.`,
  );
  process.exit(0);
}

const key = readKey();
let summary = null;
let problem = "";

if (!key) {
  problem = "no API key: set CODERED_API_KEY or put .scratch/data-api-key inside blog/";
} else {
  try {
    const raw = await pull(key);
    writeFileSync(rawCache, JSON.stringify(raw));
    summary = summarize(raw);
  } catch (error) {
    problem = error && error.message ? error.message : String(error);
    // A failed pull must not block a fix to the summary. Recompute from the
    // last raw answer, which carries the same API run date.
    try {
      const cachedRaw = JSON.parse(readFileSync(rawCache, "utf8"));
      summary = summarize(cachedRaw);
      problem += `; recomputed from the raw cache (${cachedRaw.meta?.dataset?.last_scan?.generated_at || "unknown date"})`;
    } catch {
      // No raw cache: the summary snapshot below stays the only fallback.
    }
  }
}

if (!summary) {
  if (cached) {
    console.warn(`WARN  could not read the data API (${problem}); keeping the snapshot from ${cached.asOf}.`);
    process.exit(0);
  }
  console.error(`No snapshot and the data API did not answer: ${problem}`);
  process.exit(1);
}

// A missing API field must stop the build, not reach the page as null or NaN.
function assertFinite(value, path = "snapshot") {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error(`${path} is not a finite number: ${value}`);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertFinite(item, `${path}[${index}]`));
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) assertFinite(child, `${path}.${key}`);
  }
}
assertFinite(summary);

const header = `// Generated by scripts/build-state-report.mjs from ${API}. Do not edit.\n// The numbers are a fixed snapshot: ${summary.asOf}. The API needs a free key.\n`;
writeFileSync(
  target,
  `${header}export const STATE_REPORT = ${JSON.stringify(summary)};\n\nexport const STATE_REPORT_AT = ${JSON.stringify(summary.asOf)};\n`,
);
console.log(
  `Wrote src/state-report.generated.js: ${summary.counts.scored} scored of ${summary.counts.listed}, ` +
    `median ${summary.scores.median}, ${summary.blocked.robots} robots-blocked, taken ${summary.asOf}.`,
);
