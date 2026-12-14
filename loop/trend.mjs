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
// Filled by the footage check, reported at the end of the subject stage.
// Filled by the footage check, read at the end of the subject stage.
const footageMissed = [];
const here = new URL(".", import.meta.url).pathname;

const arg = (name, fallback = "") => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : fallback;
};

// The engine tries at most four candidates, so four is all it needs.
const limit = Math.min(Number(arg("limit", "4")) || 4, 4);
const need = Number(arg("need", "4")) || 4;
const probeCap = Number(arg("probe", "14")) || 14;
const wanted = arg("date");

// The same forty subjects the engine can film. Each one is also a search term,
// so the engine can look for footage of it by name.
const SUBJECTS = (
  // The floor, not the ceiling: these are the subjects the engine can always
  // film, so a quiet day never stops the rail. Everything above this in the file
  // is a better reason to publish (a real pageview or a real anniversary).
  "octopus|volcano|lighthouse|glacier|coral reef|sand dune|cave|aurora|waterfall|desert|" +
  "beehive|iceberg|tornado|geyser|penguin|hummingbird|bamboo|mangrove|salt flat|canyon|" +
  "fjord|lightning|hot spring|tide pool|seaweed|seahorse|jellyfish|sea turtle|starfish|crab|" +
  "mushroom|moss|fern|baobab|windmill|canal|bridge|harbour|rice terrace|cactus|" +
  "rainbow|hailstorm|dust storm|meteor shower|solar eclipse|lunar eclipse|comet|nebula|galaxy|" +
  "black hole|supernova|asteroid|meteorite|planet|Saturn|Jupiter|Mars|Moon|satellite|" +
  "space station|rocket launch|observatory|telescope|river delta|estuary|swamp|rainforest|" +
  "orchard|vineyard|sequoia|redwood|orchid|lotus|Venus flytrap|dam|aqueduct|tunnel|viaduct|" +
  "skyscraper|cathedral|castle|fortress|monastery|pyramid|temple|amphitheatre|colosseum|" +
  "Stonehenge|Machu Picchu|Petra|sphinx|Great Wall of China|Eiffel Tower|Statue of Liberty|" +
  // added 2026-12-14: the floor was thin, and one word more is one episode more
  "albatross|flamingo|puffin|pelican|ostrich|peacock|kingfisher|woodpecker|owl|eagle|" +
  "falcon|vulture|toucan|parrot|swan|heron|crane bird|stork|king penguin|arctic fox|" +
  "polar bear|brown bear|grizzly|wolf|lynx|snow leopard|leopard|cheetah|tiger|lion|" +
  "elephant|rhinoceros|hippopotamus|giraffe|zebra|bison|moose|reindeer|camel|llama|" +
  "kangaroo|koala|wombat|sloth|armadillo|anteater|meerkat|mongoose|otter|beaver|" +
  "raccoon|badger|hedgehog|squirrel|chimpanzee|gorilla|orangutan|gibbon|lemur|baboon|" +
  "dolphin|orca|humpback whale|blue whale|sperm whale|narwhal|walrus|seal|manatee|" +
  "shark|whale shark|manta ray|stingray|eel|salmon|piranha|clownfish|cuttlefish|nautilus|" +
  "king crab|lobster|barnacle|anemone|plankton|kelp|seagrass|sponge|" +
  "butterfly|moth|dragonfly|damselfly|beetle|ladybird|praying mantis|grasshopper|locust|" +
  "ant colony|termite|honey bee|wasp|firefly|cicada|scorpion|spider|tarantula|centipede|" +
  "snail|slug|earthworm|frog|toad|tree frog|salamander|newt|chameleon|iguana|gecko|" +
  "cobra|python|anaconda|rattlesnake|sea snake|tortoise|alligator|crocodile|" +
  "bamboo forest|boreal forest|cloud forest|mangrove swamp|peat bog|tundra|steppe|savanna|" +
  "prairie|meadow|hedgerow|wildflower meadow|lavender field|sunflower field|tea plantation|" +
  "coffee plantation|salt marsh|mudflat|delta plain|alluvial fan|moraine|cirque|" +
  "karst|sinkhole|stalactite cave|limestone cliff|chalk cliff|sea arch|sea stack|" +
  "spit|atoll|lagoon|barrier reef|tidal island|volcanic island|archipelago|" +
  "table mountain|mesa|butte|plateau|ridge|escarpment|canyonlands|slot canyon|" +
  "dry lake|salt pan|oasis|hot desert|frozen lake|thermokarst|permafrost|" +
  "waterfall cascade|rapids|whirlpool|spring|artesian well|reservoir|" +
  "hydroelectric dam|tidal barrage|wind farm|solar farm|geothermal plant|" +
  "nuclear reactor|smokestack|gas holder|water tower|ferris wheel|suspension bridge|" +
  "cable-stayed bridge|bascule bridge|stone arch bridge|railway viaduct|" +
  "canal lock|ship lift|dry dock|container terminal|bulk carrier|icebreaker|" +
  "submarine|hovercraft|hydrofoil|glider|airship|helicopter|seaplane|" +
  "funicular|tram|metro train|steam locomotive|monorail|" +
  "radio telescope|satellite dish|spaceport|launch pad|mission control|" +
  "space suit|rover|probe|capsule|space telescope|ion thruster|" +
  "exoplanet|pulsar|quasar|globular cluster|open cluster|spiral galaxy|" +
  "aurora australis|noctilucent cloud|light pillar|sun dog|halo|" +
  "ball lightning|fire whirl|waterspout|dust devil|ice fog|" +
  "mammatus cloud|cirrus cloud|cumulonimbus|thunderstorm|squall line|" +
  "typhoon|monsoon|flood|mudslide|avalanche|rockslide|sinkhole collapse|" +
  "glacier calving|ice shelf|ice field|crevasse|serac|snow cornice|"
).split("|");

const articleOf = (topic) =>
  topic.split(" ").map((w, i) => (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join("_");

// --- 1. the day that answers ------------------------------------------------
let day = "";
let dayUrl = "";
let topArticles = [];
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
  topArticles = json.items[0].articles;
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

// The daily top list is mostly people, and nobody has filmed them. So the
// footage question comes first, asked in parallel down the list until enough
// filmable subjects exist, and only those cost a YouTube probe (the slow part).
const footageCache = new Map();
async function hasFootage(topic) {
  if (footageCache.has(topic)) return footageCache.get(topic);
  const params = new URLSearchParams({
    action: "query", format: "json", formatversion: "2", generator: "search",
    gsrsearch: `filetype:video ${topic}`, gsrnamespace: "6", gsrlimit: "3",
    prop: "imageinfo", iiprop: "mediatype",
  });
  let answer = false;
  try {
    const res = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, {
      headers: { "user-agent": UA }, signal: AbortSignal.timeout(20_000),
    });
    if (res.ok) {
      const json = await res.json();
      // A hit is not proof: a search for "Kelsey Grammer" also returns unrelated
      // videos. So the file's own name has to carry the subject's words, and
      // Commons answers mediatype in capitals ("VIDEO").
      const words = topic.toLowerCase().split(/\s+/).filter((w) => w.length > 2).slice(0, 4);
      const needed = Math.min(words.length, 2) || 1;
      answer = (json.query?.pages || []).some((page) => {
        const isVideo = String(page.imageinfo?.[0]?.mediatype || "").toLowerCase().startsWith("video");
        if (!isVideo) return false;
        const name = String(page.title || "").toLowerCase();
        return words.filter((w) => name.includes(w)).length >= needed;
      });
    }
  } catch {
    answer = false;
  }
  footageCache.set(topic, answer);
  return answer;
}

// Walk the day's biggest subjects in order, twelve at a time, and stop as soon
// as `want` of them can be filmed. On a day of celebrity news that means a
// hundred lookups and no episode from the trend list, which is honest: the
// engine then uses evergreen. On an ordinary day it finds subjects in seconds.
async function filmableFrom(entries, want, limit = 240) {
  const found = [];
  const batch = 12;
  for (let i = 0; i < Math.min(entries.length, limit) && found.length < want; i += batch) {
    const slice = entries.slice(i, i + batch);
    const verdicts = await Promise.all(slice.map((entry) => hasFootage(entry.topic)));
    slice.forEach((entry, j) => {
      if (verdicts[j]) found.push(entry);
      else footageMissed.push(entry.topic);
    });
  }
  return found.sort((a, b) => b.views - a.views);
}

// --- 2. the day's biggest subjects ------------------------------------------
// This used to look only at forty hand-picked subjects, so the rail could run
// dry. Every article on Wikipedia's daily top list is fair game now: a subject
// qualifies when footage exists (intake.mjs proves that) and people are searching
// it today (demandOf). That is the endless supply of subjects Master asked for.
const NOT_FILMABLE = /^(Main Page|Special:|Wikipedia:|Portal:|Help:|File:|Template:|Category:|Talk:|-)$|^Deaths in |List of |\(.*\)|disambiguation|^\d{4}$/i;
// Never the subject of an episode: crime, death of a named person, abuse, adult
// material and politics. Footage exists for some of these, and that is exactly why
// the filter cannot be the footage check alone.
const NOT_OURS = /\b(killing|murder|murdered|rape|suicide|shooting|shooter|massacre|terror|terrorist|bombing|abuse|assault|kidnap|death of|porn|\.xxx|nude|nsfw|election|president|minister|senator|governor|parliament)\b/i;

function subjectsFromTop(articles) {
  const seen = new Set();
  const out = [];
  for (const article of articles || []) {
    const raw = String(article.article || "");
    const topic = raw.replace(/_/g, " ").trim();
    if (!topic || NOT_FILMABLE.test(topic) || NOT_OURS.test(topic) || topic.length > 42) continue;
    const key = topic.toLowerCase();
    if (seen.has(key)) continue;
    const views = Number(article.views) || 0;
    if (views < 5_000) continue; // below this nobody is really looking
    seen.add(key);
    out.push({
      topic,
      views,
      checkedOn: day,
      evidenceUrl: dayUrl,
      articleUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(raw)}`,
    });
  }
  out.sort((a, b) => b.views - a.views);
  return out;
}

// The chosen day as the pageview API wants it, plus views of one named article
// on that day. Only the fallback list needs the second one.
const stamp = day.replace(/-/g, "");
async function viewsOf(topic) {
  const article = articleOf(topic);
  const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${encodeURIComponent(article)}/daily/${stamp}/${stamp}`;
  try {
    const res = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(20_000) });
    if (res.status === 404 || !res.ok) return null;
    const json = await res.json();
    const views = (json.items || []).reduce((sum, item) => sum + Number(item.views || 0), 0);
    if (!views) return null;
    return { topic, views, checkedOn: day, evidenceUrl: url, articleUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(article)}` };
  } catch {
    return null;
  }
}

let ranked = subjectsFromTop(topArticles);
if (!ranked.length) {
  // If the top list ever comes back in an unexpected shape, the fixed list is
  // still a floor: an episode is always possible.
  const answers = await Promise.all(SUBJECTS.slice(0, 16).map((topic) => viewsOf(topic)));
  ranked = answers.filter(Boolean).sort((a, b) => b.views - a.views);
  console.error("[trend] top list unusable, fell back to the fixed subject list");
}
console.error(`[trend] ${day}: ${ranked.length} subjects above 5k views, top ${ranked[0]?.topic || "none"} ${ranked[0]?.views || 0}`);

// --- 2c. today's hooks: what actually happened on this day --------------------
// A top-views list is news about people. The date itself is the other half of a
// real-world tie: on this day a thing happened, and that is a reason to publish
// about the place or the animal in it today. The events come keyless from the
// Wikimedia feed, and the pages they point at are the candidate subjects; the
// same relevance and footage checks apply, so an actor in the news is still out.
async function onThisDaySubjects() {
  const now = new Date();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(now.getUTCDate()).padStart(2, "0");
  const feed = `https://api.wikimedia.org/feed/v1/wikipedia/en/onthisday/selected/${mm}/${dd}`;
  try {
    const res = await fetch(feed, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return [];
    const json = await res.json();
    const seen = new Set();
    const out = [];
    for (const event of json.selected || []) {
      const text = String(event.text || "").replace(/\s+/g, " ").trim();
      if (NOT_OURS.test(text)) continue;
      for (const page of event.pages || []) {
        const topic = String(page.title || "").replace(/_/g, " ").trim();
        if (!topic || NOT_FILMABLE.test(topic) || NOT_OURS.test(topic) || topic.length > 42) continue;
        const key = topic.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          topic,
          views: 0,
          checkedOn: day,
          evidenceUrl: feed,
          articleUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title)}`,
          onThisDay: text.slice(0, 200),
          year: event.year || null,
        });
      }
    }
    console.error(`[trend] ${out.length} subjects from what happened on ${mm}/${dd}`);
    return out;
  } catch {
    return [];
  }
}

const dated = await onThisDaySubjects();
ranked = [...dated, ...ranked];
// --- 2d. the free scrapers -----------------------------------------------------
// supply.mjs reads YouTube trending through public Piped instances, Google Trends,
// the on-this-day feed and Hacker News, all keyless. Whatever it brings is a real
// trend of the day with an evidence link, so those subjects are tried first, and
// the same filters apply: a live stream, a podcast or a politician is dropped and
// only a filmable subject survives.
// Called directly: the shared run() helper is declared further down the file.
let supplyJson = null;
try {
  const stdout = execFileSync(process.execPath, [join(here, "supply.mjs"), "--json", "--limit", "40"], {
    encoding: "utf8", env: process.env, maxBuffer: 16 * 1024 * 1024, timeout: 90_000,
  });
  supplyJson = JSON.parse(stdout);
} catch {
  supplyJson = null;
}
const supplied = ((supplyJson && supplyJson.items) || [])
  .filter((item) => item.topic && !/#/.test(item.topic) && !/\b(live|stream|podcast|highlights|full match)\b/i.test(item.topic))
  .map((item) => ({
    topic: String(item.topic).replace(/\s*\|.*$/, "").replace(/\s*\(.*$/, "").trim(),
    views: Number(item.views) || 0,
    checkedOn: day,
    evidenceUrl: item.evidenceUrl || "",
    suppliedBy: item.sources || [],
  }))
  .filter((item) => item.topic.length >= 4 && item.topic.length <= 42 && !NOT_FILMABLE.test(item.topic) && !NOT_OURS.test(item.topic));
if (supplied.length) {
  const seenTopics = new Set(ranked.map((entry) => entry.topic.toLowerCase()));
  const fresh = supplied.filter((item) => !seenTopics.has(item.topic.toLowerCase()));
  ranked = [...fresh, ...ranked];
  console.error(`[trend] ${fresh.length} trending subjects from supply.mjs (${(supplyJson?.items || []).length} raw)`);
}

const relevant = await relevantSubjects(ranked.slice(0, 260));
console.error(`[trend] ${relevant.length} of ${Math.min(ranked.length, 260)} top subjects are our kind of subject`);
const shortlist = await filmableFrom(relevant, Math.max(limit, 6));
console.error(`[trend] ${shortlist.length} of ${relevant.length} relevant subjects have footage (${footageMissed.length} checked without), top ${shortlist[0]?.topic || "none"}`);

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

// --- 2b. is this our kind of subject at all? ----------------------------------
// A daily top list is people, films, brands and politics. One short line from
// Wikidata says what the article is ("American actor", "order of molluscs",
// "1990 film directed by Chris Columbus"), which is a far better test than the
// title can ever be. Only subjects that read like something filmable pass.
async function relevantSubjects(entries) {
  // Kept inside the function: these must exist before the first call, and the
  // call happens earlier in the file than the section below.
  const OUR_KIND = /(species|subspecies|genus|order of|family of|bird|fish|mammal|insect|reptile|amphibian|mollusc|crustacean|arachnid|animal|plant|tree|flower|fungus|mountain|volcano|river|lake|island|glacier|desert|canyon|waterfall|cave|reef|forest|valley|dune|geyser|hot spring|lagoon|delta|peninsula|bay|strait|ocean|sea |tower|bridge|lighthouse|castle|monument|cathedral|temple|pyramid|ruin|building|dam|canal|tunnel|observatory|planet|star|galaxy|nebula|comet|asteroid|moon of|spacecraft|satellite|natural phenomenon|natural light|storm|hurricane|cyclone|earthquake|eclipse|meteor)/i;
  const NOT_OUR_KIND = /(actor|actress|singer|rapper|musician|politician|president|prime minister|footballer|basketball|baseball|player|coach|film|television|series|album|song|video game|company|brand|businessman|model|presenter|journalist|author|writer|novel|website|software|chatbot|organization|club|municipality|city in|town in|village in|human|killing|murder|episode)/i;
  const kept = [];
  const batch = 40;
  for (let i = 0; i < entries.length; i += batch) {
    const slice = entries.slice(i, i + batch);
    const titleParams = new URLSearchParams({
      action: "query", format: "json", formatversion: "2", prop: "pageprops",
      ppprop: "wikibase_item", titles: slice.map((e) => e.topic).join("|"),
    });
    let ids = {};
    try {
      const res = await fetch(`https://en.wikipedia.org/w/api.php?${titleParams}`, {
        headers: { "user-agent": UA }, signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) continue;
      const json = await res.json();
      for (const page of json.query?.pages || []) {
        if (page.pageprops?.wikibase_item) ids[page.title] = page.pageprops.wikibase_item;
      }
    } catch {
      continue;
    }
    const qids = Object.values(ids);
    if (!qids.length) continue;
    const entityParams = new URLSearchParams({
      action: "wbgetentities", format: "json", ids: qids.join("|"),
      props: "descriptions", languages: "en",
    });
    let descriptions = {};
    try {
      const res = await fetch(`https://www.wikidata.org/w/api.php?${entityParams}`, {
        headers: { "user-agent": UA }, signal: AbortSignal.timeout(20_000),
      });
      if (res.ok) {
        const json = await res.json();
        for (const [qid, entity] of Object.entries(json.entities || {})) {
          descriptions[qid] = entity?.descriptions?.en?.value || "";
        }
      }
    } catch {
      continue;
    }
    for (const entry of slice) {
      const description = descriptions[ids[entry.topic]] || "";
      if (OUR_KIND.test(description) && !NOT_OUR_KIND.test(description)) kept.push({ ...entry, description });
    }
  }
  return kept;
}

const candidates = [];
const skipped = [];

for (const entry of shortlist.slice(0, probeCap)) {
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
