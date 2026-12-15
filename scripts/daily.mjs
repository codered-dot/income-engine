#!/usr/bin/env node
/**
 * The daily aggregate job: the replacement for Cloudflare compute and KV.
 *
 *   node scripts/daily.mjs            # full run, writes public/data and data/counters
 *   node scripts/daily.mjs --dry      # print the plan, write nothing
 *   node scripts/daily.mjs --date 2026-12-14
 *
 * One run a day, at most one commit, no request-time work.
 */

import { readFile, writeFile, mkdir, readdir, appendFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { runCheck } from "./check.mjs";

const ROOT = new URL("../", import.meta.url).pathname.replace(/\/$/, "");
const PUB = join(ROOT, "public");
const DATA = join(PUB, "data");
const INBOX = join(ROOT, "data/counters/inbox.jsonl");
const ARCHIVE = join(ROOT, "data/counters/archive");
const TARGETS = join(ROOT, "data/check-targets.json");
const ORIGIN = (process.env.SITE_ORIGIN || "https://codered-dot.github.io/income-engine").replace(/\/+$/, "");
const VERSION = 1;

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i > -1 ? args[i + 1] : null;
};
const DRY = args.includes("--dry");
const DATE = flag("date") || new Date().toISOString().slice(0, 10);

function emptyCounters() {
  return { visits: 0, checks: 0, clicks: 0, pages: 0 };
}

/** Fold JSONL events into per-day totals. Pure. */
export function aggregateLines(lines) {
  const byDate = {};
  let invalid = 0;
  for (const line of lines) {
    if (!line || !line.trim()) continue;
    let ev;
    try {
      ev = JSON.parse(line);
    } catch {
      invalid++;
      continue;
    }
    if (!ev || typeof ev !== "object") { invalid++; continue; }
    const day = typeof ev.at === "string" && /^\d{4}-\d{2}-\d{2}/.test(ev.at) ? ev.at.slice(0, 10) : DATE;
    const kind = ev.event === "visit" || ev.event === "check" || ev.event === "click" ? ev.event : null;
    if (!kind) { invalid++; continue; }
    const d = (byDate[day] = byDate[day] || { byPage: new Map(), byTool: new Map() });
    const path = typeof ev.path === "string" && ev.path.startsWith("/") ? ev.path : "/";
    const row = d.byPage.get(path) || { path, visits: 0, checks: 0, clicks: 0 };
    if (kind === "visit") row.visits++;
    if (kind === "check") row.checks++;
    if (kind === "click") row.clicks++;
    d.byPage.set(path, row);
    if (typeof ev.tool === "string" && ev.tool) {
      d.byTool.set(ev.tool, (d.byTool.get(ev.tool) || 0) + 1);
    }
  }
  return { byDate, invalid };
}

/** Build one day's counter document. Pure. */
export function buildCounters({ date, generatedAt, source, rows }) {
  const list = [...(rows ? rows.byPage.values() : [])].sort(
    (a, b) => b.visits + b.checks + b.clicks - (a.visits + a.checks + a.clicks),
  );
  const totals = list.reduce(
    (a, r) => ({ visits: a.visits + r.visits, checks: a.checks + r.checks, clicks: a.clicks + r.clicks }),
    { visits: 0, checks: 0, clicks: 0 },
  );
  return {
    version: VERSION,
    date,
    generatedAt,
    source,
    counts: { ...totals, pages: list.length },
    byPage: list.slice(0, 40),
    byTool: rows ? [...rows.byTool.entries()].map(([tool, runs]) => ({ tool, runs })).sort((a, b) => b.runs - a.runs) : [],
    note: "Aggregated once a day from data/counters/inbox.jsonl. Events only, never personal data.",
  };
}

/** Count the built pages, using the exact counts the build writes. */
export async function readInventory() {
  try {
    const d = JSON.parse(await readFile(join(DATA, "inventory.json"), "utf8"));
    if (d && d.sections) return d;
  } catch { /* fall through */ }
  const sections = { blogEn: 0, blogDe: 0, start: 0, tools: 0, hire: 0, reports: 0 };
  async function walk(dir, rel = "") {
    let out = 0;
    if (!existsSync(dir)) return 0;
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const r = rel + "/" + e.name;
      if (e.isDirectory()) out += await walk(join(dir, e.name), r);
      else if (e.name.endsWith(".html") && r !== "/404.html" && !r.startsWith("/data/")) {
        if (r.startsWith("/tools/")) sections.tools++;
        else if (r.startsWith("/hire/")) sections.hire++;
        else if (r.startsWith("/reports/")) sections.reports++;
        else if (r.startsWith("/start/")) sections.start++;
        else if (r.startsWith("/de/")) sections.blogDe++;
        else sections.blogEn++;
        out++;
      }
    }
    return out;
  }
  const pages = await walk(PUB);
  return { version: VERSION, sections, pages, articles: { en: sections.blogEn, de: sections.blogDe } };
}

async function traffic() {
  const repo = process.env.GITHUB_REPOSITORY;
  const token = process.env.GITHUB_TOKEN;
  const empty = { views: 0, uniques: 0, windowDays: 14, source: "unavailable" };
  if (!repo || !token) return empty;
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/traffic/views`, {
      headers: { accept: "application/vnd.github+json", authorization: `Bearer ${token}`, "user-agent": "codered-engine-daily" },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return empty;
    const d = await res.json();
    return { views: d.count || 0, uniques: d.uniques || 0, windowDays: 14, source: "github-traffic" };
  } catch {
    return empty;
  }
}

async function writeIfChanged(path, data) {
  const body = typeof data === "string" ? data : JSON.stringify(data, null, 2) + "\n";
  let old = null;
  try { old = await readFile(path, "utf8"); } catch { /* new file */ }
  if (old === body) return false;
  if (!DRY) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, body);
  }
  return true;
}

const generatedAt = new Date().toISOString();
const inventory = await readInventory();

// 1. Counters: rotate the inbox into the monthly ledger, then fold ledger + inbox.
let inboxLines = [];
if (existsSync(INBOX)) inboxLines = (await readFile(INBOX, "utf8")).split("\n");
const folded = aggregateLines(inboxLines);
const validLines = inboxLines.filter((l) => l.trim() && /^\{/.test(l.trim()));
if (validLines.length && !DRY) {
  await mkdir(ARCHIVE, { recursive: true });
  await appendFile(join(ARCHIVE, `${DATE.slice(0, 7)}.jsonl`), validLines.join("\n") + "\n");
  await writeFile(INBOX, "\n");
}

let archiveLines = [];
if (existsSync(ARCHIVE)) {
  for (const f of await readdir(ARCHIVE)) {
    if (f.endsWith(".jsonl")) archiveLines = archiveLines.concat((await readFile(join(ARCHIVE, f), "utf8")).split("\n"));
  }
}
const ledger = aggregateLines(archiveLines);

/** Visits for one path across every recorded day, from the same inbox events as the counters. */
function pageViewsFrom(byDate, path) {
  let total = 0;
  for (const day of Object.values(byDate)) {
    const row = day.byPage.get(path);
    if (row) total += row.visits;
  }
  return total;
}

/** Visit events in the last `days` days ending on `date`, from the same inbox ledger. */
function visitsInWindow(byDate, date, days = 14) {
  const end = Date.parse(`${date}T00:00:00Z`);
  const start = end - (days - 1) * 86400000;
  let total = 0;
  for (const [day, row] of Object.entries(byDate)) {
    const t = Date.parse(`${day}T00:00:00Z`);
    if (Number.isNaN(t) || t < start || t > end) continue;
    for (const r of row.byPage.values()) total += r.visits;
  }
  return total;
}

const todayRows = ledger.byDate[DATE] || null;
const todayDoc = buildCounters({ date: DATE, generatedAt, source: todayRows ? "inbox" : "none", rows: todayRows });
const newest = [...Object.keys(ledger.byDate), DATE].sort().at(-1) || DATE;
const latestDoc = newest === DATE ? todayDoc : buildCounters({ date: newest, generatedAt, source: "inbox", rows: ledger.byDate[newest] });

// 2. Checks for the fixed target list.
const targets = JSON.parse(await readFile(TARGETS, "utf8")).targets.slice(0, 30);
const results = [];
for (const t of targets) {
  try {
    results.push(await runCheck(t));
  } catch (err) {
    results.push({ url: t, hash: "", checkedAt: generatedAt, score: 0, grade: "F", checks: [], error: String((err && err.message) || err) });
  }
}

let trafficDoc = await traffic();
// The GitHub traffic API is not readable with the workflow's built-in token.
// When first-party visit events exist, report those views instead of unavailable.
if (trafficDoc.source === "unavailable") {
  const inboxViews = visitsInWindow(ledger.byDate, DATE, 14);
  if (inboxViews > 0) {
    trafficDoc = {
      views: inboxViews,
      uniques: 0,
      windowDays: 14,
      source: "inbox",
      note: "Counted from visit events in data/counters/inbox.jsonl over the last 14 days.",
    };
  }
}

const siteDoc = {
  version: VERSION,
  generatedAt,
  sections: inventory.sections,
  pages: inventory.pages,
  articles: inventory.articles,
};
const statsDoc = {
  version: VERSION,
  generatedAt,
  date: DATE,
  counts: {
    articles: { en: inventory.articles.en, de: inventory.articles.de, total: inventory.articles.en + inventory.articles.de },
    tools: inventory.sections.tools,
    pages: inventory.pages,
    sections: inventory.sections,
  },
  traffic: trafficDoc,
  counters: { visits: todayDoc.counts.visits, checks: todayDoc.counts.checks, clicks: todayDoc.counts.clicks },
  pageViews: {
    source: "data/counters/inbox.jsonl",
    note: "Visit counts for the /start/ entry pages, folded from the same inbox events as the page counters. The pages are static and load no tracking script, so a visit counts only when an event is written to the inbox.",
    pages: {
      "/start/": pageViewsFrom(ledger.byDate, "/start/"),
      "/start/de/": pageViewsFrom(ledger.byDate, "/start/de/"),
    },
  },
  checks: { count: results.length, generatedAt },
  build: { site: ORIGIN },
};
const indexDoc = { version: VERSION, generatedAt, count: results.length, results };

const written = [];
const put = async (path, doc) => {
  if (await writeIfChanged(path, doc)) written.push(path.replace(ROOT + "/", ""));
};

await put(join(DATA, "site.json"), siteDoc);
await put(join(DATA, "stats.json"), statsDoc);
await put(join(DATA, "counters", `${DATE}.json`), todayDoc);
await put(join(DATA, "counters", "latest.json"), latestDoc);
for (const r of results) {
  if (r.hash) await put(join(DATA, "check", `${r.hash}.json`), r);
}
await put(join(DATA, "check", "index.json"), indexDoc);

console.log(JSON.stringify({ date: DATE, dry: DRY, inventory: { pages: inventory.pages, sections: inventory.sections }, counters: todayDoc.counts, checks: results.length, traffic: trafficDoc.source, written: written.length, invalidInboxLines: folded.invalid, files: written }, null, 2));
