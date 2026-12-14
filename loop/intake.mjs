/**
 * Footage intake. Pulls licence-clear clips from every source that is switched
 * on, checks them and passes them to the episode.
 *
 *   node loop/intake.mjs --topic "cheetah" --need 5 --out /tmp/clips [--terms "a,b"]
 *   node loop/intake.mjs --topic "cheetah" --count [--terms "a,b"]   # filmable check
 *
 * Rejections: licence not on the allow list, licence URL missing, restrictions
 * present, short side under 1080 px (checked after download when the source does
 * not say), under 6 s or over 600 s, file over 200 MB, a title that does not name
 * the subject, source URL already in the ledger.
 *
 * The clip list it prints carries title, author, licence name, licence URL and
 * source page. That list becomes clips.json, so the gate and the credits read
 * one set of names.
 *
 * --count only asks the sources. It downloads nothing and writes nothing.
 * The clip ledger is reserved later, by loop/preflight.mjs, not here.
 *
 * Exit 0 when enough clips were found (or accepted), exit 1 when not.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { activeSources, enabledSources } from "./sources.mjs";

const FFMPEG = process.env.FFMPEG || "ffmpeg";
const UA = "CodeRedEngine/1.0 (https://github.com/codered-dot/income-engine; codered-dot) node-fetch";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIN_SIDE = 1080;
const MIN_SECONDS = 6;
const MAX_SECONDS = 600;
const MAX_BYTES = 200 * 1024 * 1024;

const LICENCE_ALLOW = [
  "cc0", "public domain", "pd", "cc by 2.0", "cc by 3.0", "cc by 4.0",
  "cc by-sa 2.0", "cc by-sa 3.0", "cc by-sa 4.0",
  "pixabay content license", "pexels license",
];

const arg = (name, fallback = "") => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : fallback;
};
const has = (name) => process.argv.includes(`--${name}`);

const topic = arg("topic");
const need = Number(arg("need", "5")) || 5;
const outDir = resolve(arg("out", "/tmp/clips"));
const countOnly = has("count");
const terms = (arg("terms") || topic).split(",").map((s) => s.trim()).filter(Boolean);

if (!topic) {
  console.log(JSON.stringify({ error: "--topic is required" }, null, 2));
  process.exit(1);
}

// A search hit is not proof of relevance: "Anthony Joshua" once returned a CDC
// salmonella film. Every word of the subject must be in the clip title.
const words = (text) => String(text).toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length >= 3);
const relevant = (item) => {
  const title = String(item.title).toLowerCase();
  const wanted = words(topic);
  if (!wanted.length) return true;
  return wanted.every((w) => title.includes(w));
};

const eligible = (item) =>
  LICENCE_ALLOW.includes(item.licence) &&
  !item.restrictions &&
  Boolean(item.licenceUrl) &&
  (item.width === 0 || item.height === 0 || Math.min(item.width, item.height) >= MIN_SIDE) &&
  item.duration >= MIN_SECONDS &&
  item.duration <= MAX_SECONDS &&
  item.bytes <= MAX_BYTES &&
  relevant(item);

function probeFile(file) {
  const r = spawnSync(FFMPEG, ["-hide_banner", "-i", file], { encoding: "utf8" });
  const text = `${r.stderr || ""}${r.stdout || ""}`;
  const dur = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text);
  const dims = /,\s(\d{2,5})x(\d{2,5})[,\s]/.exec(text);
  const audio = /\bAudio:\s*([a-zA-Z0-9._]+)/.exec(text);
  return {
    seconds: dur ? Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3]) : 0,
    width: dims ? Number(dims[1]) : 0,
    height: dims ? Number(dims[2]) : 0,
    audio: audio ? audio[1] : null,
  };
}

function runLedger(args) {
  const ledger = new URL("./clip-ledger.mjs", import.meta.url).pathname;
  try {
    const stdout = execFileSync(process.execPath, [ledger, ...args], { encoding: "utf8", env: process.env });
    return { code: 0, json: JSON.parse(stdout) };
  } catch (err) {
    let json = null;
    try {
      json = JSON.parse(String(err.stdout || ""));
    } catch {
      json = { raw: String(err.stdout || "").slice(0, 300) };
    }
    return { code: err.status ?? 1, json };
  }
}

async function gather() {
  const all = [];
  for (const source of activeSources()) {
    try {
      const found = await source.search(terms);
      for (const item of found) all.push(item);
    } catch {
      // one dead source must not stop the others
    }
  }
  return all;
}

const candidates = await gather();
const clean = candidates.filter(eligible);
// A URL already in the ledger cannot be used, so it does not count as supply.
const fresh = [];
for (const item of clean) {
  const check = runLedger(["check", "--url", item.pageUrl]);
  if (check.code === 0) fresh.push(item);
}

if (countOnly) {
  const bySource = {};
  for (const item of fresh) bySource[item.source] = (bySource[item.source] || 0) + 1;
  console.log(JSON.stringify({
    topic,
    terms,
    candidates: candidates.length,
    eligible: clean.length,
    fresh: fresh.length,
    bySource,
    sources: enabledSources(),
    sample: fresh.slice(0, 6).map((c) => ({ title: c.title, source: c.source, licence: c.licence, size: `${c.width}x${c.height}`, seconds: c.duration })),
  }, null, 2));
  process.exit(fresh.length >= need ? 0 : 1);
}

await mkdir(outDir, { recursive: true });

const log = {
  topic,
  terms,
  startedAt: new Date().toISOString(),
  sources: enabledSources(),
  rejected: {},
  accepted: [],
};
const reject = (why) => {
  log.rejected[why] = (log.rejected[why] || 0) + 1;
};

for (const item of fresh) {
  if (log.accepted.length >= need) break;
  const safe = item.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40);
  const file = join(outDir, `${safe}-${log.accepted.length}.mp4`);

  // Wikimedia upload servers answer 429 under load. Wait and try again.
  let res = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      res = await fetch(item.fileUrl, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(120_000) });
    } catch {
      res = null;
    }
    if (res && res.ok) break;
    const wait = res?.status === 429 || res?.status === 503
      ? Number(res.headers.get("retry-after") || 0) * 1000 || (attempt + 1) * 8000
      : (attempt + 1) * 3000;
    await sleep(wait);
  }
  if (!res || !res.ok) { reject(`DOWNLOAD_FAILED_${res?.status || "NETWORK"}`); continue; }
  await writeFile(file, Buffer.from(await res.arrayBuffer()));
  if (!existsSync(file)) { reject("DOWNLOAD_FAILED"); continue; }

  const checked = probeFile(file);
  if (!checked.seconds) { reject("UNREADABLE_FILE"); continue; }
  if (Math.min(checked.width, checked.height) < MIN_SIDE) { reject("UNDER_1080P_AFTER_DOWNLOAD"); continue; }
  if (!(checked.seconds >= MIN_SECONDS && checked.seconds <= MAX_SECONDS)) { reject("DURATION_OUT_OF_RANGE_AFTER_DOWNLOAD"); continue; }

  if (!item.licenceUrl) { reject("LICENCE_URL_MISSING"); continue; }
  const again = runLedger(["check", "--url", item.pageUrl]);
  if (again.code !== 0) { reject(again.json.reason || "LEDGER_REFUSED"); continue; }

  await sleep(1500);
  log.accepted.push({
    ...item,
    localFile: file,
    checked: { seconds: Number(checked.seconds.toFixed(2)), width: checked.width, height: checked.height, audio: checked.audio },
    note: "reserved by loop/preflight.mjs, not here",
  });
}

log.finishedAt = new Date().toISOString();
await writeFile(join(outDir, "manifest.json"), `${JSON.stringify(log, null, 2)}\n`);
console.log(JSON.stringify({
  topic,
  accepted: log.accepted.length,
  need,
  rejected: log.rejected,
  sources: log.sources,
  // The manifest the gate reads is built from this list, so every field the
  // credits need travels with the clip: name, URL, author, source page.
  clips: log.accepted.map((c) => ({
    title: c.title, source: c.source, author: c.author,
    licence: c.licence, licenceUrl: c.licenceUrl,
    size: `${c.width}x${c.height}`, seconds: c.checked.seconds, pageUrl: c.pageUrl,
    localFile: c.localFile,
  })),
}, null, 2));

process.exit(log.accepted.length >= need ? 0 : 1);
