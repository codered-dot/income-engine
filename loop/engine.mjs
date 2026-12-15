/**
 * One episode, end to end, with no human step.
 *
 *   node loop/engine.mjs [--work /tmp/engine] [--clips 5] [--formats short,long]
 *
 * Steps:
 *   1. trend scout -> candidates with evidence URL and date
 *   2. filmable check: a subject is used only when enough never-used, licence-clean
 *      1080p clips exist for it, and the clip title names the subject. Otherwise
 *      the next filmable subject is used and the episode is marked evergreen.
 *   3. intake: download and check the clips (preflight reserves them)
 *   4. script: facts from Wikipedia, our framing and commentary
 *   5. render the short and the long, validate both
 *   6. write the episode folder: script.json, clips.json, credits.txt, description.txt
 *
 * It publishes nothing. The workflow hands the result to preflight, gate, publish.
 * Output: <work>/engine-out.json, written on success and on every stop.
 */
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { START_LINE } from "../stream/seo.mjs";

const UA = "CodeRedEngine/1.0 (https://github.com/codered-dot/income-engine; codered-dot) node-fetch";

const arg = (name, fallback = "") => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : fallback;
};

const work = resolve(arg("work", "/tmp/engine"));
const clipCount = Number(arg("clips", "5")) || 5;
const formats = (arg("formats", "short,long")).split(",").map((s) => s.trim());
const maxCandidates = Number(arg("max-trend", "4")) || 4;
const clipNeed = Math.min(clipCount, 4);

const here = new URL(".", import.meta.url).pathname;
const run = (script, args, options = {}) => {
  try {
    const stdout = execFileSync(process.execPath, [join(here, script), ...args], {
      encoding: "utf8",
      env: process.env,
      maxBuffer: 32 * 1024 * 1024,
      ...options,
    });
    return { code: 0, json: JSON.parse(stdout) };
  } catch (err) {
    let json = null;
    try {
      json = JSON.parse(String(err.stdout || ""));
    } catch {
      json = { raw: String(err.stdout || err.message || "").slice(0, 400) };
    }
    return { code: err.status ?? 1, json };
  }
};

const log = [];
const say = (step, detail) => {
  const row = { at: new Date().toISOString(), step, ...detail };
  log.push(row);
  console.error(`[engine] ${step} ${JSON.stringify(detail)}`);
};

await mkdir(work, { recursive: true });

// Every stop writes the report first, so a failed run still says where it broke.
const die = (step, detail) => {
  const report = { ok: false, step, detail, log };
  writeFileSync(join(work, "engine-out.json"), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
  process.exit(1);
};

// --- 1. trends --------------------------------------------------------------
const trend = run("trend.mjs", ["--limit", "12"]);
if (trend.code !== 0) die("trend", trend.json);
say("trend", { day: trend.json.day, candidates: trend.json.candidates.length });

// --- 2. pick a subject that can actually be filmed --------------------------
// Forty filmable subjects, each with the search terms that find clips for it.
// The engine still refuses a subject that is already in the topic ledger.
const EVERGREEN = [
  { key: "octopus", terms: ["octopus"] },
  { key: "volcano", terms: ["volcano eruption", "volcano lava"] },
  { key: "lighthouse", terms: ["lighthouse"] },
  { key: "glacier", terms: ["glacier ice"] },
  { key: "coral reef", terms: ["coral reef"] },
  { key: "sand dune", terms: ["sand dune"] },
  { key: "cave", terms: ["cave interior"] },
  { key: "aurora", terms: ["aurora borealis"] },
  { key: "waterfall", terms: ["waterfall"] },
  { key: "desert", terms: ["desert sand"] },
  { key: "beehive", terms: ["beehive", "honey bees"] },
  { key: "iceberg", terms: ["iceberg"] },
  { key: "tornado", terms: ["tornado", "funnel cloud"] },
  { key: "geyser", terms: ["geyser"] },
  { key: "penguin", terms: ["penguin colony"] },
  { key: "hummingbird", terms: ["hummingbird"] },
  { key: "bamboo", terms: ["bamboo forest"] },
  { key: "mangrove", terms: ["mangrove"] },
  { key: "salt flat", terms: ["salt flat", "salt lake"] },
  { key: "canyon", terms: ["canyon"] },
  { key: "fjord", terms: ["fjord"] },
  { key: "lightning", terms: ["lightning storm"] },
  { key: "hot spring", terms: ["hot spring"] },
  { key: "tide pool", terms: ["tide pool"] },
  { key: "seaweed", terms: ["seaweed", "kelp"] },
  { key: "seahorse", terms: ["seahorse"] },
  { key: "jellyfish", terms: ["jellyfish"] },
  { key: "sea turtle", terms: ["sea turtle"] },
  { key: "starfish", terms: ["starfish"] },
  { key: "crab", terms: ["crab beach"] },
  { key: "mushroom", terms: ["mushroom forest"] },
  { key: "moss", terms: ["moss forest"] },
  { key: "fern", terms: ["fern"] },
  { key: "baobab", terms: ["baobab tree"] },
  { key: "windmill", terms: ["windmill"] },
  { key: "canal", terms: ["canal boat"] },
  { key: "bridge", terms: ["bridge river"] },
  { key: "harbour", terms: ["harbour boats"] },
  { key: "rice terrace", terms: ["rice terrace"] },
  { key: "cactus", terms: ["cactus desert"] },
];

const topicCheck = (key) => run("topic-ledger.mjs", ["check", "--key", key]);
const filmable = (key, terms, need) => run("intake.mjs", ["--topic", key, "--terms", terms.join(","), "--count", "--need", String(need)]);

let subject = null;
const tried = [];

for (const candidate of trend.json.candidates.slice(0, maxCandidates)) {
  const topicOk = topicCheck(candidate.topic);
  if (topicOk.code !== 0) {
    tried.push({ topic: candidate.topic, why: topicOk.json.reason || "TOPIC_REFUSED" });
    continue;
  }
  const supply = filmable(candidate.topic, [candidate.topic], clipNeed);
  if (supply.code !== 0) {
    tried.push({ topic: candidate.topic, why: "NOT_FILMABLE", fresh: supply.json.fresh ?? 0 });
    continue;
  }
  subject = { kind: "trend", topic: candidate.topic, terms: [candidate.topic], trend: candidate, supply: supply.json };
  break;
}

if (!subject) {
  for (const entry of EVERGREEN) {
    const topicOk = topicCheck(entry.key);
    if (topicOk.code !== 0) {
      tried.push({ topic: entry.key, why: topicOk.json.reason || "TOPIC_REFUSED" });
      continue;
    }
    const supply = filmable(entry.key, entry.terms, clipNeed);
    if (supply.code !== 0) {
      tried.push({ topic: entry.key, why: "NOT_FILMABLE", fresh: supply.json.fresh ?? 0 });
      continue;
    }
    subject = { kind: "evergreen", topic: entry.key, terms: entry.terms, trend: null, supply: supply.json };
    break;
  }
}

if (!subject) die("subject", { reason: "no filmable subject today", tried });
say("subject", { kind: subject.kind, topic: subject.topic, fresh: subject.supply.fresh });

// --- 3. intake --------------------------------------------------------------
const slug = subject.topic.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const day = new Date().toISOString().slice(0, 10);
const episodeId = `${day}-${slug}`;
const episodeDir = join(work, "episode", episodeId);
const clipsDir = join(work, "clips", slug);
await mkdir(episodeDir, { recursive: true });

// One clip is one chance to lose a download. Take what the sources give, and
// only stop when there is too little to cut a short from.
const termList = (subject.terms || [subject.topic]).join(",");
let intake = run("intake.mjs", ["--topic", subject.topic, "--terms", termList, "--need", String(clipCount), "--out", clipsDir]);
if (!intake.json.clips?.length) intake = run("intake.mjs", ["--topic", subject.topic, "--terms", termList, "--need", String(clipCount), "--out", clipsDir]);
const minClips = 3;
if (!intake.json.clips || intake.json.clips.length < minClips) {
  die("intake", { need: minClips, detail: intake.json });
}
const clips = intake.json.clips;
say("intake", { accepted: clips.length, rejected: intake.json.rejected });

// --- 4. script --------------------------------------------------------------
const wikiTitle = encodeURIComponent(subject.topic.replace(/ /g, "_"));
const summaryRes = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${wikiTitle}`, {
  headers: { "user-agent": UA },
});
const summary = summaryRes.ok ? await summaryRes.json() : {};
const title = String(summary.title || subject.topic);

// The summary is one paragraph. A three minute long needs the whole opening
// section, so ask for the plain text extract as well.
let longText = "";
try {
  const fullRes = await fetch(
    `https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&prop=extracts&explaintext=1&redirects=1&titles=${wikiTitle}`,
    { headers: { "user-agent": UA } },
  );
  if (fullRes.ok) {
    const full = await fullRes.json();
    longText = String(full.query?.pages?.[0]?.extract || "");
  }
} catch {
  longText = "";
}

const extract = String(summary.extract || "").replace(/\s+/g, " ").trim();
const source = longText.replace(/\s+/g, " ").trim() || extract;
const sentences = source
  .split(/(?<=[.!?])\s+/)
  .map((s) => s.trim())
  .filter((s) => s.length >= 50 && !s.startsWith("==") && !/^\W*$/.test(s))
  .slice(0, 60);
const leadSentences = extract.split(/(?<=[.!?])\s+/).filter((s) => s.length > 40);

if (!sentences.length) die("script", { reason: "no Wikipedia extract", topic: subject.topic, title });

const cap = (text, words = 7) => {
  const parts = String(text).replace(/\s+/g, " ").trim().split(" ");
  return parts.slice(0, words).join(" ").replace(/[,.;:]$/, "");
};

// Wikipedia's first sentence carries pronunciation brackets and stray punctuation
// ("A glacier (US: ; UK: or ) is a ..."). Anything that becomes a public title
// or a caption goes through this first, so no video ships with junk in its name.
const clean = (text) =>
  String(text)
    .replace(/\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();

// A Short has a hard 45 second ceiling. Speech runs about 2.6 words a second, so
// a beat gets a word budget instead of a character count: 18 words is roughly
// seven seconds of voice, five beats plus the hook card stays near 35s.
const beat = (text, maxWords = 18) => {
  const words = clean(text).split(" ");
  if (words.length <= maxWords) return clean(text);
  const cut = words.slice(0, maxWords).join(" ");
  const comma = cut.lastIndexOf(",");
  const kept = comma > 20 ? cut.slice(0, comma) : cut;
  return clean(kept);
};

// Six beats: a short needs about 24 seconds of voice, and the hook card takes
// the first 1.5. Longer lines make a longer cut, so the count stays fixed.
const shortBeats = [0, 1, 2, 3, 4].map((i) => beat(sentences[Math.min(i, sentences.length - 1)], 18));
const shortLines = [
  ...shortBeats.map((text) => ({ text, caption: cap(text, 7) })),
  { text: `That is what makes ${title} worth a second look.`, caption: "Worth a second look" },
];

// A three to six minute long needs about 600 words of voice: thirty sentences of
// the article, not one paragraph of it.
const longLines = [
  { text: `Most people think they know what ${title} looks like. This is what the record actually shows.`, caption: cap(`Most people think they know ${title}`, 7) },
  ...sentences.slice(0, 30).map((s) => ({ text: s, caption: cap(s, 7) })),
  { text: `Put together, that is the story of ${title}: ordinary looking, and stranger the closer you get.`, caption: "Stranger the closer you get" },
  { text: "If this changed how you see it, the next one looks at another thing everybody thinks they know.", caption: "Next: another thing you think you know" },
];

const clipEntries = clips.map((c, i) => ({ file: resolve(c.localFile), in: 1.0 + (i % 3) * 0.8 }));
// The gate reads these lines: every clip needs title, author, licence name,
// source page and licence URL, split by an em dash. The fact line carries no
// em dash, so it is not read as a clip line.
const credits = [
  `FOOTAGE - ${clips.length} clips`,
  ...clips.map((c) => `${c.title} — ${c.author} — ${c.licence} — ${c.pageUrl} — ${c.licenceUrl}`),
  "",
  `Fact text: Wikipedia, "${title}". Facts page: ${summary.content_urls?.desktop?.page || "https://en.wikipedia.org/"}`,
  "Clips were trimmed, cropped to the frame and colour graded. No music.",
  "Licence for this video: CC BY-SA 4.0",
].join("\n");

const creditBlock = [
  "",
  "FOOTAGE (every clip, with licence, author and link)",
  ...clips.map((c) => `${c.title} — ${c.author} — ${c.licence} — ${c.pageUrl} — ${c.licenceUrl}`),
  `Clips trimmed, cropped and graded. Facts: Wikipedia, "${title}". This video is CC BY-SA 4.0.`,
].join("\n");

const lead = leadSentences[0] || extract.slice(0, 240);
const description = `${lead}\n${creditBlock}\n\n#${slug.replace(/-/g, " ")} #documentary #explainer\n\n${START_LINE}`;

const baseScript = {
  id: episodeId,
  topic: subject.topic,
  title,
  evergreen: subject.kind === "evergreen",
  evidence: subject.trend
    ? { url: subject.trend.evidenceUrl, checkedOn: subject.trend.checkedOn, views: subject.trend.views }
    : { url: `https://en.wikipedia.org/wiki/${wikiTitle}`, checkedOn: day },
  description,
  tags: [subject.topic, "documentary", "explainer", "facts"],
  categoryId: "27",
  clips: clipEntries,
};

// A Short title must carry the phrase people search, then a hook that says what
// the viewer gets. "Waterfall: what the record shows" is a riddle, so the hooks
// below are plain promises. The subject comes first, always.
// Templates were the problem: three videos in a row went out as "X: a 30-second
// guide", which reads as a machine to anyone scrolling the feed. These are all
// plain promises, they say what the viewer gets, and there are enough of them
// that the same hook does not come round for a fortnight on two uploads a day.
const shortHooks = [
  "5 facts in 30 seconds",
  "what the footage actually shows",
  "the facts that matter",
  "how it works, step by step",
  "what it looks like up close",
  "the detail you cannot unsee",
  "why it behaves like that",
  "3 things that surprised me",
  "a closer look, no narration fluff",
  "what the numbers say",
  "the quick facts, straight up",
  "how it survives there",
  "what happens in slow motion",
  "the one detail worth knowing",
  "everything in 30 seconds",
  "what you missed the first time",
];
const hash = (text) => {
  let h = 0;
  for (const ch of String(text)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h;
};

// The subject key is stored lowercase, so the title capitalises its first letter
// and keeps every other character. The gate compares the query without case, so
// the phrase still matches the search it came from.
const phrase = String(subject.topic || title);
const leadPhrase = phrase.charAt(0).toUpperCase() + phrase.slice(1);

const shortScript = {
  ...baseScript,
  mode: "short",
  // A Short title is read before anything else, so it leads with the searched
  // phrase, never a clipped Wikipedia sentence. The pick is stable per topic,
  // and it varies between videos so the channel never looks automated.
  title: `${leadPhrase}: ${shortHooks[hash(phrase) % shortHooks.length]}`,
  hook: cap(shortBeats[0], 5).toUpperCase(),
  lines: shortLines.map((l, i) => ({ ...l, clips: [i % clips.length] })),
};
const longScript = {
  ...baseScript,
  mode: "long",
  title: `${title}: what the record shows`,
  hook: cap(sentences[0], 6).toUpperCase(),
  lines: longLines.map((l, i) => ({ ...l, clips: [i % clips.length] })),
};

const shortsDir = join(episodeDir, "short");
const longDir = join(episodeDir, "long");
await mkdir(shortsDir, { recursive: true });
await mkdir(longDir, { recursive: true });
await writeFile(join(shortsDir, "script.json"), `${JSON.stringify(shortScript, null, 2)}\n`);
await writeFile(join(longDir, "script.json"), `${JSON.stringify(longScript, null, 2)}\n`);
await writeFile(join(episodeDir, "credits.txt"), `${credits}\n`);
await writeFile(join(episodeDir, "description.txt"), `TITLE: ${shortScript.title}\n\nDESCRIPTION:\n${description}\n`);
await writeFile(join(longDir, "description.txt"), `TITLE: ${longScript.title}\n\nDESCRIPTION:\n${description}\n`);
await writeFile(join(episodeDir, "clips.json"), `${JSON.stringify(clips.map((c) => ({
  url: c.pageUrl, author: c.author, licence: c.licence, licenceUrl: c.licenceUrl || "", file: resolve(c.localFile),
})), null, 2)}\n`);
say("script", { title, evergreen: subject.kind === "evergreen", shortLines: shortLines.length, longLines: longLines.length });

// --- 5. render + validate ---------------------------------------------------
const voice = process.env.PIPER_VOICE || "/tmp/voice/en_US-ryan-high.onnx";
const font = process.env.FONT || "/tmp/voice/Inter.ttf";
const out = { ok: true, episodeId, episodeDir, subject, clips: clips.map((c) => ({ title: c.title, author: c.author, licence: c.licence, pageUrl: c.pageUrl })), formats: {} };

for (const format of formats) {
  const dir = format === "long" ? longDir : shortsDir;
  const render = run("render.mjs", ["--episode", dir, "--mode", format, "--voice", voice, "--font", font]);
  let report = null;
  try {
    report = JSON.parse(await readFile(join(dir, "render-report.json"), "utf8"));
  } catch {
    report = null;
  }
  const pass = render.code === 0 && report && report.seconds > 0 && report.audio;
  out.formats[format] = { pass, render: report, exitCode: render.code, error: pass ? null : (render.json?.raw || "render failed") };
  say("render", { format, pass, seconds: report?.seconds, sha256: report?.sha256?.slice(0, 12) });
  if (!pass) out.ok = false;
}

await writeFile(join(work, "engine-out.json"), `${JSON.stringify({ ...out, log }, null, 2)}\n`);
console.log(JSON.stringify({ ...out, log }, null, 2));
// A failed long must not stop a good short from being gated and published.
const anyPass = Object.values(out.formats).some((f) => f && f.pass);
process.exit(anyPass ? 0 : 1);
