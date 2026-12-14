// Builds the case-study pages' data from measured evidence.
//
// Input, per site, two files saved byte for byte:
//   report/  <domain>-<date>-report.json   the JSON the live audit service
//                                          (agentready.codered-engine.workers.dev)
//                                          returned for GET /api/report/<hash>
//   checker/ <domain>-<date>-checker.json  one run of the same engine in this
//                                          workspace with a recording fetch, so
//                                          every request has its URL, status,
//                                          headers and UTC time.
//
// Output: src/case-studies.generated.js. Nothing in the pages is authored here:
// scores, evidence, fixes and request rows all come from the two JSON files.
// The build stops if the two runs disagree on anything except the compression
// signal in performance-safety, because the page states that difference.

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE_DIR = resolve(root, "report/case-studies");
const DATE = "2026-12-13";

const SITES = [
  { key: "supabase-com", domain: "supabase.com" },
  { key: "cloudflare-developers", domain: "developers.cloudflare.com" },
  { key: "linear-app", domain: "linear.app" },
];

const HEADER_NAMES = [
  "content-type",
  "content-encoding",
  "strict-transport-security",
  "content-security-policy",
  "x-content-type-options",
  "referrer-policy",
  "permissions-policy",
  "x-frame-options",
];

const HEADER_KEEP = ["content-type", "content-encoding", "cache-control", "location"];

function fail(message) {
  console.error(`case studies: ${message}`);
  process.exit(1);
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function exactText(value) {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

const studies = [];

for (const site of SITES) {
  const reportFile = `${site.domain}-${DATE}-report.json`;
  const logFile = `${site.domain}-${DATE}-checker.json`;
  const reportBytes = readFileSync(resolve(SOURCE_DIR, reportFile));
  const logBytes = readFileSync(resolve(SOURCE_DIR, logFile));
  const report = JSON.parse(reportBytes.toString("utf8"));
  const log = JSON.parse(logBytes.toString("utf8"));
  const local = log.report;

  if (!Array.isArray(report.checks) || report.checks.length !== 11) {
    fail(`${site.domain}: the live report does not carry 11 checks`);
  }
  if (report.checks.reduce((sum, check) => sum + check.maxScore, 0) !== 100) {
    fail(`${site.domain}: the checks do not add to 100 points`);
  }
  if (report.version !== local.version) {
    fail(`${site.domain}: live engine ${report.version}, workspace engine ${local.version}`);
  }
  if (report.fetchedAt !== new Date(report.fetchedAt).toISOString()) {
    fail(`${site.domain}: the live run has no usable UTC timestamp`);
  }
  if (!log.startedAt || !local.fetchedAt) {
    fail(`${site.domain}: the checker log has no UTC timestamp`);
  }
  if (!Array.isArray(log.requests) || log.requests.length < 9) {
    fail(`${site.domain}: the checker log holds ${log.requests?.length ?? 0} requests`);
  }

  // The only difference the pages explain: the live worker's network position
  // saw an uncompressed response, this workspace saw one with content-encoding.
  const differences = [];
  for (const check of report.checks) {
    const other = local.checks.find((item) => item.id === check.id);
    if (!other) fail(`${site.domain}: the workspace run has no ${check.id} check`);
    if (check.status !== other.status || check.score !== other.score) {
      if (check.id !== "performance-safety") {
        fail(
          `${site.domain}: ${check.id} is ${check.score} on the live service and ${other.score} in the workspace; only performance-safety may differ`,
        );
      }
      const liveCompression = check.evidence.find((item) => item.label === "Compression")?.value ?? "";
      const localCompression = other.evidence.find((item) => item.label === "Compression")?.value ?? "";
      if (!liveCompression.startsWith("no ") || localCompression.startsWith("no ")) {
        fail(`${site.domain}: the performance-safety difference is not the compression header`);
      }
      differences.push({
        id: check.id,
        live: check.score,
        workspace: other.score,
        liveValue: liveCompression,
        workspaceValue: localCompression,
      });
    }
  }

  const checks = report.checks.map((check) => ({
    id: check.id,
    title: check.title,
    score: check.score,
    maxScore: check.maxScore,
    status: check.status,
    summary: check.summary,
    evidence: check.evidence.map((item) => ({ label: item.label, value: item.value, ok: item.ok ?? null })),
  }));

  const fixes = report.fixes.map((fix) => ({
    checkId: fix.checkId,
    title: fix.title,
    detail: fix.detail,
    points: fix.points,
    status: fix.status,
  }));

  // The request log, newest last, trimmed to the deciding headers. No cookies,
  // no request bodies, no IP addresses: the runner never recorded them.
  const requests = log.requests
    .slice()
    .sort((a, b) => String(a.at).localeCompare(String(b.at)))
    .map((entry) => {
      const headers = {};
      for (const name of HEADER_KEEP) {
        if (entry.headers && typeof entry.headers[name] === "string") headers[name] = entry.headers[name];
      }
      if (!entry.url || !/^https?:\/\//.test(entry.url)) fail(`${site.domain}: a request row has no URL`);
      if (typeof entry.status !== "number") fail(`${site.domain}: a request row has no status`);
      return { at: entry.at, url: entry.url, status: entry.status, ms: entry.ms, headers };
    });

  // The page response of the workspace run, so the header values behind the
  // delivery and safety check are visible and not only counted.
  const pageRequest = log.requests.find(
    (entry) =>
      String(entry.url).replace(/\/$/, "") === String(local.finalUrl).replace(/\/$/, "") &&
      entry.status === 200 &&
      String(entry.headers?.["content-type"] ?? "").includes("html"),
  );
  if (!pageRequest) fail(`${site.domain}: the checker log has no page response`);
  const pageHeaders = HEADER_NAMES.map((name) => ({
    name,
    value: typeof pageRequest.headers[name] === "string" ? pageRequest.headers[name] : null,
  }));

  const exact = Math.round(checks.reduce((sum, check) => sum + check.score, 0) * 10) / 10;
  if (exact !== report.checks.reduce((sum, check) => sum + check.score, 0)) {
    fail(`${site.domain}: the points do not add up`);
  }

  studies.push({
    key: site.key,
    domain: site.domain,
    url: report.url,
    finalUrl: report.finalUrl,
    host: report.host,
    pageTitle: report.page.title,
    pageDescription: report.page.description,
    fetchedAt: report.fetchedAt,
    date: DATE,
    score: report.score,
    grade: report.grade,
    exactPoints: exact,
    exactText: exactText(exact),
    stats: report.stats,
    limits: report.limits,
    engine: report.version,
    checks,
    fixes,
    requests,
    pageHeaders,
    logStartedAt: log.startedAt,
    logFetchedAt: local.fetchedAt,
    logScore: local.score,
    logRequests: local.stats.requests,
    differences,
    report: {
      file: reportFile,
      bytes: reportBytes.byteLength,
      sha256: sha256(reportBytes),
      text: reportBytes.toString("utf8"),
    },
    checker: {
      file: logFile,
      bytes: logBytes.byteLength,
      sha256: sha256(logBytes),
      text: logBytes.toString("utf8"),
    },
  });

  const pass = checks.filter((check) => check.status === "pass").length;
  const partial = checks.filter((check) => check.status === "partial").length;
  const zero = checks.filter((check) => check.status === "fail").length;
  console.log(
    `${site.domain}: ${report.score}/100 ${report.grade} (checks add to ${exactText(exact)}), ${pass} pass / ${partial} partial / ${zero} zero, ${requests.length} requests, report ${reportBytes.byteLength} B, log ${logBytes.byteLength} B`,
  );
}

const built = studies.map((study) => study.fetchedAt).sort().at(-1);
const output = `// Generated by scripts/build-case-studies.mjs from report/case-studies/*.json. Do not edit.
export const CASE_STUDIES_BUILT = ${JSON.stringify(built)};
export const CASE_STUDIES = ${JSON.stringify(studies, null, 1)};
`;
mkdirSync(resolve(root, "src"), { recursive: true });
writeFileSync(resolve(root, "src/case-studies.generated.js"), output);
console.log(`Wrote src/case-studies.generated.js: ${studies.length} studies, built ${built}.`);
