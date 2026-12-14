#!/usr/bin/env node
/**
 * Write one private buyer report as a folder on GitHub Pages.
 *
 *   node scripts/new-report.mjs --input report.json
 *   node scripts/new-report.mjs --input report.json --token <52 chars> --force
 *   node scripts/new-report.mjs --input report.json --dry
 *
 * The token is 32 random bytes as lowercase base32 without padding: 52
 * characters, alphabet a-z2-7. One folder per report. Nothing outside
 * public/reports/<token>/ is published, and that folder holds no index of its
 * own. The page is noindex, carries no script, loads nothing from the network,
 * and every value in it is escaped.
 *
 * The renderer lives in this file on purpose: one module, one page, no import
 * chain that can go missing on a fresh checkout.
 */

import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import { constants as FS } from "node:fs";
import { randomBytes } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "..");

const TOKEN_ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";
const TOKEN_RE = /^[a-z2-7]{52}$/;
const TOKEN_BYTES = 32;

export { TOKEN_RE };
export const BRAND = "CodeRed Engine";
export const DEFAULT_ORIGIN = "https://codered-dot.github.io/income-engine";

/** 32 random bytes as lowercase base32 without padding: 52 characters. */
export function newToken() {
  const bytes = randomBytes(TOKEN_BYTES);
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += TOKEN_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += TOKEN_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function fail(message) {
  const err = new Error(message);
  err.code = "REPORT_INVALID";
  throw err;
}

function text(value, field, { max = 2000, required = false } = {}) {
  if (value == null || value === "") {
    if (required) fail(field + " is required");
    return "";
  }
  if (typeof value !== "string") fail(field + " must be a string");
  const trimmed = value.trim();
  if (required && !trimmed) fail(field + " is required");
  if (trimmed.length > max) fail(field + " is longer than " + max + " characters");
  return trimmed;
}

/** Validate and normalise a report input object. Throws on bad input. */
export function validateReport(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("report must be a JSON object");
  const report = {
    title: text(input.title, "title", { max: 200, required: true }),
    buyer: text(input.buyer, "buyer", { max: 200, required: true }),
    site: text(input.site, "site", { max: 500 }),
    summary: text(input.summary, "summary", { max: 4000 }),
    notes: text(input.notes, "notes", { max: 4000 }),
    deliveredAt: text(input.deliveredAt, "deliveredAt", { max: 40 }),
    slug: text(input.slug, "slug", { max: 80 }),
    checks: [],
    fixes: [],
  };
  if (report.site && !/^https?:\/\/[^\s]+$/i.test(report.site)) fail("site must be an http(s) URL");
  if (report.deliveredAt && Number.isNaN(new Date(report.deliveredAt).getTime())) fail("deliveredAt must be an ISO date");
  if (!report.deliveredAt) report.deliveredAt = new Date().toISOString();

  if (input.checks != null) {
    if (!Array.isArray(input.checks)) fail("checks must be an array");
    if (input.checks.length > 40) fail("checks may hold at most 40 items");
    report.checks = input.checks.map((check, i) => {
      if (!check || typeof check !== "object") fail("checks[" + i + "] must be an object");
      const status = String(check.status || "").toLowerCase();
      if (!["pass", "warn", "fail"].includes(status)) fail("checks[" + i + "].status must be pass, warn or fail");
      return {
        id: text(check.id, "checks[" + i + "].id", { max: 60 }),
        name: text(check.name, "checks[" + i + "].name", { max: 120, required: true }),
        status,
        detail: text(check.detail, "checks[" + i + "].detail", { max: 1000 }),
      };
    });
  }

  if (input.fixes != null) {
    if (!Array.isArray(input.fixes)) fail("fixes must be an array");
    if (input.fixes.length > 20) fail("fixes may hold at most 20 items");
    report.fixes = input.fixes.map((fix, i) => {
      if (!fix || typeof fix !== "object") fail("fixes[" + i + "] must be an object");
      const priority = fix.priority == null || fix.priority === "" ? "" : String(fix.priority).toLowerCase();
      if (priority && !["high", "medium", "low"].includes(priority)) fail("fixes[" + i + "].priority must be high, medium or low");
      return {
        title: text(fix.title, "fixes[" + i + "].title", { max: 200, required: true }),
        detail: text(fix.detail, "fixes[" + i + "].detail", { max: 2000 }),
        priority,
      };
    });
  }

  if (input.score != null) {
    if (typeof input.score !== "number" || !Number.isFinite(input.score)) fail("score must be a number");
    if (input.score < 0 || input.score > 100) fail("score must be between 0 and 100");
    report.score = Math.round(input.score);
  }
  if (input.grade != null) {
    const grade = String(input.grade).toUpperCase();
    if (!/^[A-E]$/.test(grade)) fail("grade must be A, B, C, D or E");
    report.grade = grade;
  }
  return report;
}

async function exists(path) {
  try {
    await access(path, FS.F_OK);
    return true;
  } catch {
    return false;
  }
}

/** Read the private registry. A missing file is an empty registry. */
export async function loadRegistry(registryPath) {
  try {
    const parsed = JSON.parse(await readFile(registryPath, "utf8"));
    if (!parsed || !Array.isArray(parsed.reports)) return { version: 1, updated: new Date().toISOString(), reports: [] };
    return { version: 1, updated: parsed.updated || new Date().toISOString(), reports: parsed.reports };
  } catch (err) {
    if (err && err.code === "ENOENT") return { version: 1, updated: new Date().toISOString(), reports: [] };
    throw err;
  }
}

/* --------------------------------------------------------------------- render */

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Escape a value for HTML text and attribute context. */
export function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

function gradeFor(score) {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 50) return "D";
  return "E";
}

/** Derive a 0-100 score when the report carries none. */
export function deriveScore(checks) {
  const list = Array.isArray(checks) ? checks : [];
  if (!list.length) return 0;
  const sum = list.reduce((total, c) => {
    const status = String(c && c.status ? c.status : "").toLowerCase();
    return total + (status === "pass" ? 100 : status === "warn" ? 50 : 0);
  }, 0);
  return Math.round(sum / list.length);
}

function day(value) {
  const date = value ? new Date(value) : new Date();
  return Number.isNaN(date.getTime()) ? String(value || "") : date.toISOString().slice(0, 10);
}

const STYLE = `
:root{--ink:#12161f;--muted:#5a6474;--line:#e2e8f4;--brand:#0b4bd0;--card:#f7f9ff;--pass:#0c6b3f;--warn:#8a5a00;--fail:#a3160f;--bg:#fff}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;padding:32px 20px 64px}
.wrap{max-width:760px;margin:0 auto}a{color:var(--brand);text-underline-offset:2px}
header.top{display:flex;flex-wrap:wrap;gap:8px;align-items:baseline;justify-content:space-between;margin-bottom:24px}
.brand{font-weight:700;letter-spacing:.02em}.brand a{text-decoration:none}.private{color:var(--muted);font-size:14px}
h1{font-size:28px;line-height:1.25;margin:0 0 6px}h2{font-size:19px;margin:0 0 12px}
.meta{color:var(--muted);margin:0 0 24px;font-size:15px}.meta code{font-size:14px;background:var(--card);padding:1px 5px;border-radius:4px}
.lead{font-size:17px;margin:0 0 24px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:20px;margin:0 0 20px}
.score{display:flex;gap:24px;align-items:center;flex-wrap:wrap}
.ring{--p:0;width:132px;height:132px;border-radius:50%;flex:0 0 auto;background:conic-gradient(var(--brand) calc(var(--p) * 1%),var(--line) 0);display:grid;place-items:center}
.ring-in{width:104px;height:104px;border-radius:50%;background:var(--bg);display:grid;place-items:center;text-align:center;line-height:1.1}
.ring-in strong{display:block;font-size:30px}.ring-in small{display:block;color:var(--muted);font-size:12px}
.grade{font-size:15px;color:var(--muted);margin:0}
table{width:100%;border-collapse:collapse;font-size:15px}caption{text-align:left;color:var(--muted);font-size:14px;padding-bottom:8px}
th,td{text-align:left;padding:10px 8px;border-bottom:1px solid var(--line);vertical-align:top}
th[scope=row]{font-weight:600;width:32%}td.detail{color:var(--muted)}
.badge{display:inline-block;font-size:12px;font-weight:700;letter-spacing:.04em;padding:2px 8px;border-radius:999px;border:1px solid currentColor;white-space:nowrap}
.badge.pass{color:var(--pass)}.badge.warn{color:var(--warn)}.badge.fail{color:var(--fail)}
.fixes{margin:0;padding-left:22px}.fixes li{margin:0 0 14px}.fix-detail{color:var(--muted);font-size:15px}
.prio{font-size:11px;letter-spacing:.05em;border:1px solid var(--line);border-radius:4px;padding:0 5px;color:var(--muted);margin-left:6px}
footer{margin-top:32px;color:var(--muted);font-size:14px;border-top:1px solid var(--line);padding-top:16px}
@media(max-width:520px){h1{font-size:23px}.ring{width:112px;height:112px}.ring-in{width:88px;height:88px}}
@media print{:root{--card:#fff}body{padding:0;font-size:12pt}.card{border:1px solid #ccd4e6;break-inside:avoid}.no-print{display:none}a{color:#000}.badge{border:1px solid #000;color:#000}}
`;

/** Render one report. Pure: same input, same bytes. */
export function renderReport(report, options = {}) {
  const origin = String(options.siteOrigin || DEFAULT_ORIGIN).replace(/\/+$/, "");
  const token = options.token ? String(options.token) : "";
  const canonical = token ? origin + "/reports/" + encodeURIComponent(token) + "/" : origin + "/reports/";
  const data = report || {};
  const checks = Array.isArray(data.checks) ? data.checks.slice(0, 40) : [];
  const fixes = Array.isArray(data.fixes) ? data.fixes.slice(0, 20) : [];
  const score = Math.max(0, Math.min(100, Math.round(typeof data.score === "number" ? data.score : deriveScore(checks))));
  const grade = String(data.grade || gradeFor(score));

  const labels = { pass: "PASS", warn: "WARN", fail: "FAIL" };
  const rows = checks.length
    ? checks
        .map((check) => {
          const status = String(check.status || "warn").toLowerCase();
          const cls = labels[status] ? status : "warn";
          const mark = cls === "pass" ? "&#10003;" : cls === "warn" ? "!" : "&#10007;";
          return (
            "<tr><th scope=\"row\">" + escapeHtml(check.name || check.id) + "</th>" +
            "<td><span class=\"badge " + cls + "\"><span aria-hidden=\"true\">" + mark + "</span> " + labels[cls] + "</span></td>" +
            "<td class=\"detail\">" + escapeHtml(check.detail || "") + "</td></tr>"
          );
        })
        .join("")
    : '<tr><th scope="row">No checks in this report</th><td><span class="badge warn">WARN</span></td><td class="detail"></td></tr>';

  const fixList = fixes.length
    ? "<section class=\"card\"><h2>What to fix, in order</h2><ol class=\"fixes\">" +
      fixes
        .map((fix) => {
          const priority = String(fix.priority || "").toLowerCase();
          const tag = ["high", "medium", "low"].includes(priority) ? ' <span class="prio">' + priority.toUpperCase() + "</span>" : "";
          return (
            "<li><strong>" + escapeHtml(fix.title) + "</strong>" + tag +
            (fix.detail ? '<div class="fix-detail">' + escapeHtml(fix.detail) + "</div>" : "") +
            "</li>"
          );
        })
        .join("") +
      "</ol></section>"
    : "";

  const notes = data.notes ? '<section class="card"><h2>Notes</h2><p>' + escapeHtml(data.notes) + "</p></section>" : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(data.title || "Website report")} - ${BRAND}</title>
<meta name="robots" content="noindex,nofollow,noarchive,nosnippet">
<meta name="referrer" content="no-referrer">
<link rel="canonical" href="${escapeHtml(canonical)}">
<style>${STYLE}</style>
</head>
<body>
<div class="wrap">
<header class="top">
  <div class="brand"><a href="${escapeHtml(origin + "/hire/")}">${BRAND}</a></div>
  <div class="private">Private report &middot; do not share this link</div>
</header>
<main>
  <h1>${escapeHtml(data.title || "Website report")}</h1>
  <p class="meta">Prepared for <strong>${escapeHtml(data.buyer || "Client")}</strong> &middot; ${day(data.deliveredAt)}${data.site ? " &middot; <code>" + escapeHtml(data.site) + "</code>" : ""}</p>
  ${data.summary ? '<p class="lead">' + escapeHtml(data.summary) + "</p>" : ""}
  <section class="card score">
    <div class="ring" style="--p:${score}" role="img" aria-label="Overall score ${score} of 100, grade ${escapeHtml(grade)}">
      <div class="ring-in"><span><strong>${score}</strong><small>of 100</small></span></div>
    </div>
    <div>
      <h2>Overall score</h2>
      <p class="grade">${score} of 100 &middot; grade ${escapeHtml(grade)}</p>
    </div>
  </section>
  <section class="card">
    <h2>Checks</h2>
    <table>
      <caption>Each check is marked pass, warn or fail. The word and the colour both carry the result.</caption>
      <thead><tr><th scope="col">Check</th><th scope="col">Result</th><th scope="col">Detail</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </section>
  ${fixList}
  ${notes}
</main>
<footer>
  <p>${BRAND} &mdash; <a href="${escapeHtml(origin + "/")}">${escapeHtml(origin + "/")}</a></p>
  <p class="no-print">This page is static. Keep the link private. There is no login and no directory listing.</p>
</footer>
</div>
</body>
</html>
`;
}

/* -------------------------------------------------------------------- create */

/**
 * Create the report folder and update the registry.
 *
 * @param {{report:object, outDir:string, registryPath:string, token?:string,
 *          force?:boolean, dry?:boolean, siteOrigin?:string}} opts
 */
export async function createReport(opts) {
  const report = validateReport(opts.report);
  const outDir = resolve(opts.outDir || join(REPO_ROOT, "public/reports"));
  const registryPath = resolve(opts.registryPath || join(REPO_ROOT, "reports/registry.json"));
  const siteOrigin = String(opts.siteOrigin || process.env.SITE_ORIGIN || DEFAULT_ORIGIN).replace(/\/+$/, "");
  const force = Boolean(opts.force);
  const dry = Boolean(opts.dry);

  const token = opts.token ? String(opts.token).trim() : newToken();
  if (!TOKEN_RE.test(token)) fail("token must be 52 characters of a-z and 2-7, with no padding");

  const dir = join(outDir, token);
  const htmlPath = join(dir, "index.html");
  const jsonPath = join(dir, "report.json");
  const url = siteOrigin + "/reports/" + token + "/";

  const registry = await loadRegistry(registryPath);
  const inRegistry = registry.reports.some((row) => row && row.token === token);
  const onDisk = await exists(htmlPath);
  if ((inRegistry || onDisk) && !force) {
    fail("report " + token + " already exists (registry: " + inRegistry + ", disk: " + onDisk + "); pass --force to overwrite");
  }

  const html = renderReport(report, { siteOrigin, token });
  if (html.includes("<script")) throw new Error("report page must not contain a script tag");

  if (dry) return { token, url, html, report, outDir, registryPath, dry: true };

  await mkdir(dir, { recursive: true });
  await writeFile(htmlPath, html, "utf8");
  await writeFile(jsonPath, JSON.stringify({ ...report, token, url }, null, 2) + "\n", "utf8");

  const entry = {
    token,
    slug: report.slug || report.buyer.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60),
    buyer: report.buyer,
    deliveredAt: report.deliveredAt,
    url,
  };
  const index = registry.reports.findIndex((row) => row && row.token === token);
  if (index >= 0) registry.reports[index] = entry;
  else registry.reports.push(entry);
  registry.version = 1;
  registry.updated = new Date().toISOString();

  await mkdir(dirname(registryPath), { recursive: true });
  await writeFile(registryPath, JSON.stringify(registry, null, 2) + "\n", "utf8");

  return { token, url, html, report, outDir, registryPath, htmlPath, jsonPath, dry: false };
}

/* ------------------------------------------------------------------------ cli */

function parseArgs(argv) {
  const args = { force: false, dry: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => (i + 1 < argv.length ? argv[++i] : "");
    if (a === "--input" || a === "-i") args.input = next();
    else if (a === "--token") args.token = next();
    else if (a === "--out") args.out = next();
    else if (a === "--registry") args.registry = next();
    else if (a === "--site-origin") args.siteOrigin = next();
    else if (a === "--force" || a === "-f") args.force = true;
    else if (a === "--dry" || a === "-n") args.dry = true;
    else if (a === "--help" || a === "-h") args.help = true;
    else if (a.startsWith("-")) {
      console.error("unknown flag: " + a);
      process.exit(2);
    }
  }
  return args;
}

const USAGE = `Usage: node scripts/new-report.mjs --input report.json [options]

  --input, -i <file>     report JSON (required)
  --token <token>        reuse a token (52 chars a-z2-7); default: random
  --out <dir>            output folder (default public/reports)
  --registry <file>      registry file (default reports/registry.json)
  --site-origin <url>    site origin for links
  --force, -f            overwrite an existing token
  --dry, -n              validate and render, write nothing
  --help, -h             this text
`;

async function main(argv) {
  const args = parseArgs(argv);
  if (args.help || !args.input) {
    process.stdout.write(USAGE);
    return args.help ? 0 : 2;
  }
  const parsed = JSON.parse(await readFile(resolve(args.input), "utf8"));
  const result = await createReport({
    report: parsed,
    token: args.token,
    outDir: args.out,
    registryPath: args.registry,
    siteOrigin: args.siteOrigin,
    force: args.force,
    dry: args.dry,
  });
  console.log(result.dry ? "dry run, nothing written" : "report written");
  console.log("token: " + result.token);
  console.log("url:   " + result.url);
  if (!result.dry) console.log("file:  " + result.htmlPath);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      console.error(err && err.message ? err.message : String(err));
      process.exitCode = 1;
    });
}
