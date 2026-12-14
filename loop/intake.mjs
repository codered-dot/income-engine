/**
 * Footage intake.
 *
 * Pulls licence-clear video from Wikimedia Commons (no key, no spend), checks
 * it, hashes it, and puts it in the clip ledger so it can never be used twice.
 *
 *   node loop/intake.mjs --topic "cheetah" --need 5 --out /tmp/clips [--terms "cheetah,big cat"]
 *
 * Every candidate is rejected when:
 *   - the licence is not on the allow list, or is missing
 *   - the short side is under 1080 px
 *   - the clip is shorter than 6 s or longer than 150 s
 *   - the source URL or a sampled frame is already in the ledger
 *
 * Two more sources are declared and stay off until a key exists:
 *   pixabay  - needs PIXABAY_API_KEY
 *   pexels   - needs PEXELS_API_KEY
 * They are logged with the reason, never silently skipped.
 *
 * Output: <out>/manifest.json and the downloaded clips next to it.
 * Exit 0 when at least one clip was accepted, exit 1 when none was.
 */
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

const FFMPEG = process.env.FFMPEG || "ffmpeg";
const UA = "CodeRed-Engine/1.0 (publish loop; contact: codered-dot on GitHub)";
const COMMONS = "https://commons.wikimedia.org/w/api.php";

const LICENCE_ALLOW = [
  "cc0", "public domain", "pd", "cc by 2.0", "cc by 3.0", "cc by 4.0",
  "cc by-sa 2.0", "cc by-sa 3.0", "cc by-sa 4.0",
];
const LICENCE_URL = {
  cc0: "https://creativecommons.org/publicdomain/zero/1.0/",
  "public domain": "https://creativecommons.org/publicdomain/mark/1.0/",
  pd: "https://creativecommons.org/publicdomain/mark/1.0/",
  "cc by 2.0": "https://creativecommons.org/licenses/by/2.0/",
  "cc by 3.0": "https://creativecommons.org/licenses/by/3.0/",
  "cc by 4.0": "https://creativecommons.org/licenses/by/4.0/",
  "cc by-sa 2.0": "https://creativecommons.org/licenses/by-sa/2.0/",
  "cc by-sa 3.0": "https://creativecommons.org/licenses/by-sa/3.0/",
  "cc by-sa 4.0": "https://creativecommons.org/licenses/by-sa/4.0/",
};

const MIN_SIDE = 1080;
const MIN_SECONDS = 6;
const MAX_SECONDS = 150;
const MAX_BYTES = 120 * 1024 * 1024;

const arg = (name, fallback = "") => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};

const topic = arg("topic");
const need = Number(arg("need", "5")) || 5;
const outDir = arg("out", "/tmp/clips");
const terms = (arg("terms") || topic).split(",").map((s) => s.trim()).filter(Boolean);

if (!topic) {
  console.log(JSON.stringify({ error: "--topic is required" }, null, 2));
  process.exit(1);
}

const stripHtml = (text) =>
  String(text || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

async function commonsCandidates() {
  const results = [];
  for (const term of terms) {
    const params = new URLSearchParams({
      action: "query",
      format: "json",
      formatversion: "2",
      generator: "search",
      gsrsearch: `filetype:video ${term}`,
      gsrnamespace: "6",
      gsrlimit: "40",
      prop: "imageinfo",
      iiprop: "url|size|extmetadata|mediatype",
      iiextmetadatafilter: "LicenseShortName|Artist|LicenseUrl|Credit|AttributionRequired|Restrictions",
    });
    const res = await fetch(`${COMMONS}?${params}`, { headers: { "user-agent": UA } });
    if (!res.ok) continue;
    const json = await res.json();
    for (const page of json.query?.pages || []) {
      const info = page.imageinfo?.[0];
      if (!info?.url) continue;
      if (info.mediatype && info.mediatype !== "VIDEO") continue;
      const meta = info.extmetadata || {};
      const licence = stripHtml(meta.LicenseShortName?.value).toLowerCase();
      results.push({
        source: "wikimedia-commons",
        title: page.title.replace(/^File:/, "").replace(/\.\w+$/, "").replace(/_/g, " "),
        pageUrl: `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title)}`,
        fileUrl: info.url,
        author: stripHtml(meta.Artist?.value) || "Wikimedia Commons contributor",
        licence,
        licenceUrl: stripHtml(meta.LicenseUrl?.value) || LICENCE_URL[licence] || "",
        width: info.width || 0,
        height: info.height || 0,
        duration: Number(info.duration || 0),
        bytes: info.size || 0,
        restrictions: stripHtml(meta.Restrictions?.value),
      });
    }
  }
  return results;
}

function probe(file) {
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

await mkdir(outDir, { recursive: true });

const adapters = [
  { name: "wikimedia-commons", enabled: true, find: commonsCandidates },
  { name: "pixabay", enabled: Boolean(process.env.PIXABAY_API_KEY), reason: "needs PIXABAY_API_KEY" },
  { name: "pexels", enabled: Boolean(process.env.PEXELS_API_KEY), reason: "needs PEXELS_API_KEY" },
];

const log = {
  topic,
  terms,
  startedAt: new Date().toISOString(),
  sources: adapters.map((a) => ({ name: a.name, enabled: a.enabled, reason: a.enabled ? null : a.reason })),
  rejected: {},
  accepted: [],
};

const reject = (why, item) => {
  log.rejected[why] = (log.rejected[why] || 0) + 1;
  if (log.rejected[why] <= 3) {
    log[`rejected_${why}`] = log[`rejected_${why}`] || [];
    log[`rejected_${why}`].push({ title: item.title, licence: item.licence, size: `${item.width}x${item.height}` });
  }
};

for (const adapter of adapters) {
  if (log.accepted.length >= need) break;
  if (!adapter.enabled) continue;
  const candidates = await adapter.find();
  for (const item of candidates) {
    if (log.accepted.length >= need) break;
    if (!LICENCE_ALLOW.includes(item.licence)) { reject("LICENCE_NOT_ALLOWED", item); continue; }
    if (item.restrictions) { reject("HAS_RESTRICTIONS", item); continue; }
    if (!item.licenceUrl) { reject("NO_LICENCE_URL", item); continue; }
    if (Math.min(item.width, item.height) < MIN_SIDE) { reject("UNDER_1080P", item); continue; }
    if (!(item.duration >= MIN_SECONDS && item.duration <= MAX_SECONDS)) { reject("DURATION_OUT_OF_RANGE", item); continue; }
    if (item.bytes > MAX_BYTES) { reject("FILE_TOO_LARGE", item); continue; }

    const safe = item.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40);
    const file = join(outDir, `${safe}-${log.accepted.length}.webm`);

    let res;
    try {
      res = await fetch(item.fileUrl, { headers: { "user-agent": UA } });
    } catch {
      reject("DOWNLOAD_FAILED", item);
      continue;
    }
    if (!res.ok) { reject("DOWNLOAD_FAILED", item); continue; }
    await writeFile(file, Buffer.from(await res.arrayBuffer()));
    if (!existsSync(file)) { reject("DOWNLOAD_FAILED", item); continue; }

    const checked = probe(file);
    if (Math.min(checked.width, checked.height) < MIN_SIDE) { reject("UNDER_1080P_AFTER_DOWNLOAD", item); continue; }
    if (!(checked.seconds >= MIN_SECONDS && checked.seconds <= MAX_SECONDS)) { reject("DURATION_OUT_OF_RANGE_AFTER_DOWNLOAD", item); continue; }

    const added = runLedger([
      "add", "--url", item.pageUrl, "--author", item.author, "--licence", item.licence,
      "--licence-url", item.licenceUrl, "--episode", `intake-${topic.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`,
      "--file", file,
    ]);
    if (added.code !== 0) { reject(added.json.reason || "LEDGER_REFUSED", item); continue; }

    log.accepted.push({
      ...item,
      localFile: file,
      checked: { seconds: Number(checked.seconds.toFixed(2)), width: checked.width, height: checked.height, audio: checked.audio },
      frameHashes: added.json.clip?.frames?.length ?? 0,
      clipId: added.json.clip?.id,
    });
  }
}

log.finishedAt = new Date().toISOString();
await writeFile(join(outDir, "manifest.json"), `${JSON.stringify(log, null, 2)}\n`);
console.log(JSON.stringify({
  topic,
  accepted: log.accepted.length,
  need,
  rejected: log.rejected,
  sources: log.sources,
  clips: log.accepted.map((c) => ({
    title: c.title, author: c.author, licence: c.licence, size: `${c.width}x${c.height}`,
    seconds: c.checked.seconds, pageUrl: c.pageUrl, localFile: c.localFile,
  })),
}, null, 2));

process.exit(log.accepted.length ? 0 : 1);
