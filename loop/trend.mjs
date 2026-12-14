/**
 * Trend scout: the filmable subject that the most people looked up yesterday.
 *
 * Source: Wikimedia pageviews (no key, no spend). That same API serves the
 * evidence, so the link shows the number the choice was made from.
 *
 *   1. find the newest day that answers (pageview data lands about a day late)
 *   2. read the views of every filmable subject's Wikipedia article that day
 *   3. keep only subjects with never-used, licence-clear footage available
 *   4. print the strongest ones, with the evidence URL and the date checked
 *
 *   node loop/trend.mjs [--limit 4] [--date 2026-12-13] [--need 4] [--probe 8]
 *
 * The engine tries these first, so a real trend with footage beats an evergreen
 * subject. Evergreen is the fallback, used only when the list comes back empty.
 * A candidate carries topic, views, rank, checkedOn and evidenceUrl; the engine
 * writes evidenceUrl and checkedOn into the episode file.
 *
 * Exit 0 with an empty candidate list when no subject has a trend number today:
 * the engine then uses evergreen, and says so.
 */
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const UA = "CodeRedEngine/1.0 (https://github.com/codered-dot/income-engine; codered-dot) trend";
const here = new URL(".", import.meta.url).pathname;

const arg = (name, fallback = "") => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : fallback;
};

// The engine tries at most four candidates, so four is all it needs.
const limit = Math.min(Number(arg("limit", "4")) || 4, 4);
const need = Number(arg("need", "4")) || 4;
const probeCap = Number(arg("probe", "8")) || 8;
const wanted = arg("date");

// The same forty subjects the engine can film. Each one is also a search term,
// so the engine can look for footage of it by name.
const SUBJECTS = (
  "octopus|volcano|lighthouse|glacier|coral reef|sand dune|cave|aurora|waterfall|desert|" +
  "beehive|iceberg|tornado|geyser|penguin|hummingbird|bamboo|mangrove|salt flat|canyon|" +
  "fjord|lightning|hot spring|tide pool|seaweed|seahorse|jellyfish|sea turtle|starfish|crab|" +
  "mushroom|moss|fern|baobab|windmill|canal|bridge|harbour|rice terrace|cactus|" +
  "rainbow|hailstorm|dust storm|meteor shower|solar eclipse|lunar eclipse|comet|nebula|galaxy|" +
  "black hole|supernova|asteroid|meteorite|planet|Saturn|Jupiter|Mars|Moon|satellite|" +
  "space station|rocket launch|observatory|telescope|river delta|estuary|swamp|rainforest|" +
  "orchard|vineyard|sequoia|redwood|orchid|lotus|Venus flytrap|dam|aqueduct|tunnel|viaduct|" +
  "skyscraper|cathedral|castle|fortress|monastery|pyramid|temple|amphitheatre|colosseum|" +
  "Stonehenge|Machu Picchu|Petra|sphinx|Great Wall of China|Eiffel Tower|Statue of Liberty"
).split("|");

const articleOf = (topic) =>
  topic.split(" ").map((w, i) => (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join("_");

// --- 1. the day that answers ------------------------------------------------
let day = "";
let dayUrl = "";
for (let back = 1; back <= 5; back += 1) {
  const candidate = wanted || new Date(Date.now() - back * 86400000).toISOString().slice(0, 10);
  const [year, month, date] = candidate.split("-");
  const attempt = `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/${year}/${month}/${date}`;
  let res = null;
  try {
    res = await fetch(attempt, { headers: { "user-agent": UA } });
  } catch {
    res = null;
  }
  if (!res || !res.ok) continue;
  const json = await res.json().catch(() => ({}));
  if (!json.items?.[0]?.articles?.length) continue;
  day = candidate;
  dayUrl = attempt;
  break;
}

if (!day) {
  console.log(JSON.stringify({
    day: "",
    url: "",
    candidates: [],
    note: "no pageview day answered; the engine uses an evergreen subject",
  }, null, 2));
  process.exit(0);
}

// --- 2. views per filmable subject ------------------------------------------
const [y, m, d] = day.split("-");
const stamp = `${y}${m}${d}`;

async function viewsOf(topic) {
  const article = articleOf(topic);
  const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${encodeURIComponent(article)}/daily/${stamp}/${stamp}`;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(20_000) });
      if (res.status === 404) return null;
      if (!res.ok) continue;
      const json = await res.json();
      const views = (json.items || []).reduce((sum, item) => sum + Number(item.views || 0), 0);
      if (!views) return null;
      return { topic, views, checkedOn: day, evidenceUrl: url, articleUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(article)}` };
    } catch {
      // one slow answer is not a reason to drop the day
    }
  }
  return null;
}

const ranked = [];
for (let i = 0; i < SUBJECTS.length; i += 8) {
  const batch = SUBJECTS.slice(i, i + 8);
  const answers = await Promise.all(batch.map((topic) => viewsOf(topic)));
  for (const answer of answers) if (answer) ranked.push(answer);
}
ranked.sort((a, b) => b.views - a.views);
console.error(`[trend] ${day}: ${ranked.length} filmable subjects had views, top ${ranked[0]?.topic || "none"} ${ranked[0]?.views || 0}`);

// --- 3. licence-clear footage, and never a subject already used --------------
const run = (script, args) => {
  try {
    const stdout = execFileSync(process.execPath, [join(here, script), ...args], {
      encoding: "utf8",
      env: process.env,
      maxBuffer: 32 * 1024 * 1024,
    });
    return { code: 0, json: JSON.parse(stdout) };
  } catch (err) {
    let json = null;
    try {
      json = JSON.parse(String(err.stdout || ""));
    } catch {
      json = { raw: String(err.stdout || err.message || "").slice(0, 300) };
    }
    return { code: err.status ?? 1, json };
  }
};

// --- 3a. is anyone actually looking for this on YouTube today? ---------------
// Wikipedia pageviews measure curiosity about an article. A Short travels only
// when people are searching YouTube for the subject right now, so the gate below
// reads YouTube's own search results, with no key and no spend, and asks two
// things: is the topic being covered in the last three days, and does the
// coverage have an audience. A topic that fails both is not published.
// --- 3b. what people are searching today, from Google Trends ---------------
// A filmable subject that also appears in a live trending search is the best
// kind of episode: real footage and real demand on the same day.
let trendingNow = [];
async function readTrends(geo) {
  try {
    const res = await fetch(`https://trends.google.com/trending/rss?geo=${geo}`, {
      headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124 Safari/537.36" },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    return [...xml.matchAll(/<title>([^<]+)<\/title>/g)].map((m) => m[1].trim()).slice(1);
  } catch {
    return [];
  }
}
for (const geo of ["US", "GB", "DE"]) trendingNow.push(...(await readTrends(geo)));
trendingNow = [...new Set(trendingNow.map((q) => q.toLowerCase()))];
console.error(`[trend] ${trendingNow.length} live trending searches read`);

const demandCache = new Map();

// One YouTube search page, parsed. A page that parses but carries no view
// count is not evidence of "no demand": YouTube answers a burst of untrusted
// scrapes with a page whose counters are missing. That used to read as zero
// demand for every topic, so the engine fell back to evergreen subjects and
// the channel lost the trend tie the whole rail depends on.
function parseSearchPage(text) {
  const match = String(text || "").match(/var ytInitialData = (\{.*?\});<\/script>/s);
  if (!match) return { why: "NO_PAGE", videos: [] };
  let data = null;
  try {
    data = JSON.parse(match[1]);
  } catch {
    return { why: "BAD_PAGE", videos: [] };
  }
  const videos = [];
  const walk = (node) => {
    if (!node || videos.length >= 24) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (typeof node !== "object") return;
    if (node.videoRenderer) videos.push(node.videoRenderer);
    if (node.reelItemRenderer) videos.push(node.reelItemRenderer);
    if (node.shortsLockupViewModel) videos.push(node.shortsLockupViewModel);
    for (const value of Object.values(node)) walk(value);
  };
  walk(data);
  return { why: "", videos };
}

const viewsIn = (renderer) => {
  const text = renderer.viewCountText?.simpleText || (renderer.viewCountText?.runs || []).map((r) => r.text).join("")
    || renderer.viewCountText?.content || renderer.overlayMetadata?.secondaryText?.content || "";
  const digits = String(text).replace(/[^0-9]/g, "");
  return digits ? Number(digits) : 0;
};

const ageIn = (renderer) => {
  const text = String(renderer.publishedTimeText?.simpleText || "").toLowerCase();
  const n = Number((text.match(/(\d+)/) || [])[1] || 0);
  if (!n) return 9999;
  if (/second|minute|hour/.test(text)) return 0;
  if (/day/.test(text)) return n;
  if (/week/.test(text)) return n * 7;
  if (/month/.test(text)) return n * 30;
  if (/year/.test(text)) return n * 365;
  return 9999;
};

async function searchPage(url) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt) await new Promise((r) => setTimeout(r, 2500 * attempt));
    try {
      const res = await fetch(url, {
        headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124 Safari/537.36", "accept-language": "en-US,en" },
        signal: AbortSignal.timeout(25_000),
      });
      if (res.ok) return await res.text();
    } catch {
      // one slow answer is not a reason to drop the topic; try once more
    }
  }
  return "";
}

// Public Piped instances answer the same question as JSON: titles, view
// counts and upload dates. GitHub's addresses are refused counters by YouTube
// far more often than a home address is, so this is the second pair of eyes.
const PIPED_HOSTS = [
  "https://api.piped.private.coffee",
  "https://pipedapi.drgns.space",
  "https://pipedapi.leptons.xyz",
  "https://pipedapi.ducks.party",
];

async function pipedRows(topic) {
  for (const host of PIPED_HOSTS) {
    try {
      const res = await fetch(`${host}/search?q=${encodeURIComponent(topic)}&filter=videos`, {
        headers: { accept: "application/json", "user-agent": "codered-engine/1.0" },
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) continue;
      const json = await res.json();
      const rows = (json.items || [])
        .filter((item) => item && item.type === "stream")
        .slice(0, 12)
        .map((item) => ({
          views: Number(item.views) || 0,
          ageDays: ageIn({ publishedTimeText: { simpleText: item.uploadedDate || "" } }),
        }));
      if (rows.some((row) => row.views > 0)) return rows;
    } catch {
      // one dead instance is not a reason to drop the topic
    }
  }
  return null;
}

async function demandOf(topic) {
  if (demandCache.has(topic)) return demandCache.get(topic);
  const q = encodeURIComponent(topic);
  const url = `https://www.youtube.com/results?search_query=${q}&sp=CAI%253D&hl=en&gl=US`;
  const answer = { topic, checkedOn: day, evidenceUrl: url, fresh72h: 0, topViews: 0, freshViews: 0, pass: false, why: "NO_ANSWER" };

  // Ask again whenever an answer carries no view counter. A topic only counts
  // as quiet when every read comes back empty. Two page shapes are tried: the
  // upload-date sort (best for freshness) and plain relevance, because YouTube
  // often serves counters on one and not the other.
  const shapes = [url, url.replace("&sp=CAI%253D", "")];
  let parsed = { why: "NO_ANSWER", videos: [] };
  for (let round = 0; round < 4; round += 1) {
    if (round) await new Promise((r) => setTimeout(r, [15_000, 35_000, 70_000][round - 1] || 70_000));
    parsed = parseSearchPage(await searchPage(shapes[round % shapes.length]));
    if (parsed.videos.some((v) => viewsIn(v) > 0)) break;
    if (!parsed.why) parsed.why = "NO_COUNTERS";
  }
  let rows = parsed.videos.slice(0, 12).map((v) => ({ views: viewsIn(v), ageDays: ageIn(v) }));
  if (!rows.some((row) => row.views > 0)) {
    const piped = await pipedRows(topic);
    if (!piped || !piped.some((row) => row.views > 0)) {
      answer.why = parsed.why || "NO_COUNTERS";
      demandCache.set(topic, answer);
      return answer;
    }
    rows = piped;
    answer.source = "piped";
  }
  answer.topViews = rows[0]?.views || 0;
  answer.fresh72h = rows.filter((r) => r.ageDays <= 3).length;
  answer.freshViews = rows.filter((r) => r.ageDays <= 3).reduce((sum, r) => sum + r.views, 0);
  answer.medianViews = rows.length ? rows.map((r) => r.views).sort((a, b) => a - b)[Math.floor(rows.length / 2)] : 0;

  // Live demand: someone published about this in the last three days and that
  // coverage drew a real audience. Evergreen help: the topic has a big audience
  // overall, which can carry a Short on a quiet day.
  const words = String(topic).toLowerCase().split(/\s+/);
  answer.trendingQuery = trendingNow.find((t) => words.every((w) => t.includes(w))) || null;
  if (answer.trendingQuery) {
    answer.pass = true;
    answer.why = "TRENDING_NOW";
  } else if (answer.fresh72h >= 2 && answer.freshViews >= 20_000) {
    answer.pass = true;
    answer.why = "LIVE";
  } else if (answer.medianViews >= 100_000) {
    answer.pass = true;
    answer.why = "EVERGREEN_AUDIENCE";
  } else {
    answer.why = answer.fresh72h >= 1 ? "THIN_FRESH_DEMAND" : "NO_LIVE_DEMAND";
  }
  demandCache.set(topic, answer);
  return answer;
}

const candidates = [];
const skipped = [];

for (const entry of ranked.slice(0, probeCap)) {
  if (candidates.length >= limit) break;
  const topicOk = run("topic-ledger.mjs", ["check", "--key", entry.topic]);
  if (topicOk.code !== 0) {
    skipped.push({ topic: entry.topic, why: topicOk.json.reason || "TOPIC_REFUSED" });
    continue;
  }
  const demand = await demandOf(entry.topic);
  // Space the searches out: a burst of them is what makes YouTube drop the
  // view counters in the first place.
  await new Promise((r) => setTimeout(r, 5_000));
  if (!demand.pass) {
    skipped.push({ topic: entry.topic, why: demand.why, fresh72h: demand.fresh72h, freshViews: demand.freshViews, medianViews: demand.medianViews });
    continue;
  }
  const supply = run("intake.mjs", ["--topic", entry.topic, "--terms", entry.topic, "--count", "--need", String(need)]);
  if (supply.code !== 0) {
    skipped.push({ topic: entry.topic, why: "NOT_FILMABLE", fresh: supply.json.fresh ?? 0 });
    continue;
  }
  candidates.push({ ...entry, rank: candidates.length + 1, fresh: supply.json.fresh, demand });
}

console.log(JSON.stringify({
  day,
  url: dayUrl,
  source: "wikimedia pageviews, per article, daily",
  candidates,
  skipped,
  note: candidates.length ? "" : "no filmable subject had a trend number; the engine uses evergreen",
}, null, 2));
