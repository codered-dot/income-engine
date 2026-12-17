#!/usr/bin/env node
/**
 * Pull the owner-only dev.to stats (views, reactions, comments) for every
 * tracked post in traffic/posts/published.json and write a dated snapshot.
 *
 * The token comes from DEVTO_API_KEY (or DEV_TO_API_KEY). It is never printed
 * or written to a file. Public dev.to reads have no page_views_count; only
 * /api/articles/me/* with the key returns it. Counts lag: dev.to updates them
 * after a delay, so a fresh post can show zero for a while.
 *
 *   node scripts/devto-stats.mjs
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API = "https://dev.to/api/articles/me/published";
const TRACKED = "traffic/posts/published.json";
const STATS_DIR = "traffic/posts/stats";

const num = (value) => (typeof value === "number" && Number.isFinite(value) ? value : null);

export function summarize(tracked, articles, fetchedAt = new Date().toISOString()) {
  const byId = new Map(articles.map((a) => [Number(a.id), a]));
  const rows = tracked.map((t) => {
    const a = byId.get(Number(t.devtoId));
    if (!a) {
      return {
        slug: t.slug,
        devtoId: Number(t.devtoId),
        title: t.title,
        url: t.url,
        publishedAt: t.publishedAt,
        views: null,
        reactions: null,
        positiveReactions: null,
        comments: null,
        readingTimeMinutes: null,
        found: false,
      };
    }
    return {
      slug: t.slug,
      devtoId: Number(a.id),
      title: a.title,
      url: a.url || t.url,
      publishedAt: a.published_at || t.publishedAt,
      views: num(a.page_views_count),
      reactions: num(a.public_reactions_count),
      positiveReactions: num(a.positive_reactions_count),
      comments: num(a.comments_count),
      readingTimeMinutes: num(a.reading_time_minutes),
      found: true,
    };
  });
  const totals = rows.reduce(
    (acc, r) => {
      acc.views += r.views || 0;
      acc.reactions += r.reactions || 0;
      acc.comments += r.comments || 0;
      if ((r.views || 0) > 0) acc.withViews += 1;
      return acc;
    },
    { views: 0, reactions: 0, comments: 0, withViews: 0 },
  );
  return {
    version: 1,
    fetchedAt,
    source: "dev.to GET /api/articles/me/published (authenticated)",
    account: "codered-engine",
    tracked: tracked.length,
    accountPublished: articles.length,
    missing: rows.filter((r) => !r.found).map((r) => r.slug),
    totals,
    rows,
  };
}

export function formatTable(stats) {
  const lines = [
    "| Article | Views | Reactions | Comments |",
    "| --- | ---: | ---: | ---: |",
    ...stats.rows.map((r) => `| \`${r.slug}\` | ${r.views ?? "n/a"} | ${r.reactions ?? "n/a"} | ${r.comments ?? "n/a"} |`),
    `| **Total (${stats.tracked} tracked)** | **${stats.totals.views}** | **${stats.totals.reactions}** | **${stats.totals.comments}** |`,
  ];
  return lines.join("\n");
}

async function fetchPublished(token, fetchImpl = fetch) {
  const all = [];
  for (let page = 1; page <= 20; page++) {
    const res = await fetchImpl(`${API}?per_page=100&page=${page}`, {
      headers: {
        "api-key": token,
        accept: "application/vnd.forem.api-v1+json",
        "user-agent": "codered-engine-stats/1.0",
      },
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw new Error(`dev.to answered HTTP ${res.status} on page ${page}`);
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all;
}

export async function snapshotDevtoStats({
  root = ROOT,
  token = process.env.DEVTO_API_KEY || process.env.DEV_TO_API_KEY || "",
  fetchImpl = fetch,
  now = () => new Date().toISOString(),
  log = console.log,
} = {}) {
  if (!token) throw new Error("not fetched: DEVTO_API_KEY is not set");
  const tracked = JSON.parse(await readFile(join(root, TRACKED), "utf8")).posts || [];
  const articles = await fetchPublished(token, fetchImpl);
  const stats = summarize(tracked, articles, now());
  const day = stats.fetchedAt.slice(0, 10);
  const dir = join(root, STATS_DIR);
  await mkdir(dir, { recursive: true });
  const body = JSON.stringify(stats, null, 2) + "\n";
  await writeFile(join(dir, `${day}.json`), body);
  await writeFile(join(dir, "latest.json"), body);
  if (log) {
    log(formatTable(stats));
    log(`\n${stats.tracked} tracked, ${stats.accountPublished} published on the account, ${stats.missing.length} tracked id(s) not found`);
    log(`wrote traffic/posts/stats/${day}.json`);
  }
  return stats;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isMain) {
  snapshotDevtoStats().catch((err) => {
    console.error(String((err && err.message) || err));
    process.exit(1);
  });
}
