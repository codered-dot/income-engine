/**
 * Trend scout. One real trend of the day, with its evidence URL and the date.
 *
 * Source: Wikimedia pageviews, top articles for the latest day that answers
 * (no key, no spend). The evidence link shows the rank and the count that the
 * choice was made from.
 *
 *   node loop/trend.mjs [--limit 8] [--date 2026-12-12]
 *
 * Prints a ranked list. It does not pick: the engine checks which one it can
 * actually source footage for, and marks an evergreen fallback as such.
 */
const UA = "CodeRed-Engine/1.0 (trend scout; contact: codered-dot on GitHub)";

const arg = (name, fallback = "") => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};

const limit = Number(arg("limit", "8")) || 8;
const wanted = arg("date");

const SKIP = [
  "Main_Page", "Special:", "Wikipedia:", "Portal:", "Help:", "File:", "Template:",
  "Category:", "Talk:", "List_of_", "Deaths_in_", "disambiguation", "Wikimedia",
  "COVID-19_pandemic", "Russian_invasion_of_Ukraine",
];

// Pageview data lands about a day late, so walk back until a day answers.
let day = "";
let url = "";
let articles = [];
for (let back = 1; back <= 5; back += 1) {
  const candidate = wanted || new Date(Date.now() - back * 86400000).toISOString().slice(0, 10);
  const [year, month, date] = candidate.split("-");
  const attempt = `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/${year}/${month}/${date}`;
  const res = await fetch(attempt, { headers: { "user-agent": UA } });
  if (!res.ok) continue;
  const json = await res.json();
  const found = json.items?.[0]?.articles || [];
  if (!found.length) continue;
  day = candidate;
  url = attempt;
  articles = found;
  break;
}

if (!articles.length) {
  console.log(JSON.stringify({ error: "no pageview day answered", tried: 5 }, null, 2));
  process.exit(1);
}

const candidates = [];
for (const article of articles) {
  const name = String(article.article || "");
  if (SKIP.some((s) => name.includes(s))) continue;
  if (name.includes("_(") || name.length < 3) continue;
  const topic = name.replace(/_/g, " ").trim();
  if (!/^[A-Z][A-Za-z .'-]+$/.test(topic)) continue;
  candidates.push({
    topic,
    views: article.views,
    rank: article.rank,
    checkedOn: day,
    evidenceUrl: url,
    articleUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(name)}`,
  });
  if (candidates.length >= limit) break;
}

console.log(JSON.stringify({ day, url, candidates }, null, 2));
