/**
 * What each published video did after it went out.
 *
 * The publish log says why a video went out. This script says what happened
 * next, with a number: it reads the public watch page of every video in
 * loop/ledger.json and writes loop/views.json. No key, no scope, no spend, and
 * nothing is uploaded or changed.
 *
 *   node loop/views.mjs [--limit 20]
 *
 * A page that cannot be read is recorded as unreadable with the reason, never
 * guessed. Exit 0 always: a missing number is information, not a failed run.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const here = new URL(".", import.meta.url).pathname;
const LEDGER = `${here}ledger.json`;
const OUT = `${here}views.json`;
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const limit = Number(arg("limit", "20")) || 20;
const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

const ledger = existsSync(LEDGER) ? JSON.parse(readFileSync(LEDGER, "utf8")) : { records: [] };
const rows = (ledger.records || [])
  .filter((r) => r.ok && r.platform === "youtube" && r.id)
  .slice(-limit);

async function readVideo(id) {
  const url = `https://www.youtube.com/watch?v=${id}&hl=en&gl=US`;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt) await new Promise((r) => setTimeout(r, 2500));
    try {
      const res = await fetch(url, {
        headers: { "user-agent": UA, "accept-language": "en-US,en" },
        signal: AbortSignal.timeout(25_000),
      });
      if (!res.ok) continue;
      const html = await res.text();
      const views = Number((html.match(/"viewCount":"(\d+)"/) || [])[1] || NaN);
      const title = (html.match(/<meta name="title" content="([^"]*)"/) || [])[1] || null;
      const published = (html.match(/"publishDate":"([^"]*)"/) || [])[1] || null;
      if (Number.isFinite(views)) return { url, title, views, publishedAt: published, ok: true };
      return { url, title, ok: false, why: "NO_COUNT_ON_PAGE" };
    } catch (err) {
      if (attempt === 1) return { url, ok: false, why: `FETCH_FAILED:${String(err.message).slice(0, 80)}` };
    }
  }
  return { url, ok: false, why: "NO_ANSWER" };
}

const videos = [];
for (const row of rows) {
  const answer = await readVideo(row.id);
  videos.push({ item: row.item, id: row.id, at: row.at, ...answer });
  await new Promise((r) => setTimeout(r, 900));
}

const readable = videos.filter((v) => v.ok);
const ranked = [...readable].sort((a, b) => b.views - a.views);
const total = readable.reduce((sum, v) => sum + v.views, 0);
const report = {
  checkedAt: new Date().toISOString(),
  count: videos.length,
  readable: readable.length,
  totalViews: total,
  medianViews: ranked.length ? ranked[Math.floor(ranked.length / 2)].views : 0,
  best: ranked[0] ? { item: ranked[0].item, views: ranked[0].views } : null,
  worst: ranked.length ? { item: ranked[ranked.length - 1].item, views: ranked[ranked.length - 1].views } : null,
  videos,
};
writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`);
console.log(`views: ${readable.length}/${videos.length} read, ${total} views in total, best ${report.best ? `${report.best.item} ${report.best.views}` : "none"}`);
for (const v of ranked.slice(0, 5)) console.log(`  ${String(v.views).padStart(6)}  ${v.item}`);
