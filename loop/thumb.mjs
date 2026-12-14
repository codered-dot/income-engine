/**
 * A thumbnail from the episode's own footage, uploaded to the video that this
 * run just published.
 *
 *   node loop/thumb.mjs --video <mp4> --kind short|long [--font <ttf>] \
 *        [--words "coral reef"] [--at 0.4]
 *
 * It reads the newest ok record in loop/ledger.json for that kind, takes one
 * frame from the middle of the episode, crops it to 1280x720, burns the topic
 * in three words over a dark bar, uploads it with thumbnails.set, and writes
 * thumbBytes and thumbAt back into that record.
 *
 * No template: the picture is the film's own frame, so each topic looks like
 * its subject and not like the last one.
 */
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

const FFMPEG = process.env.FFMPEG || "ffmpeg";
const LEDGER = new URL("./ledger.json", import.meta.url);

const arg = (name, fallback = "") => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};

const video = arg("video");
const kind = arg("kind", "short");
const font = arg("font", "/tmp/voice/Inter.ttf");
const givenWords = arg("words");

if (!video || !existsSync(video)) {
  console.error(JSON.stringify({ thumb: "SKIP", code: "VIDEO_MISSING", video }, null, 2));
  process.exit(1);
}

const ledger = JSON.parse(await readFile(LEDGER, "utf8"));
const records = ledger.records || [];
const withKind = records.filter((r) => r.ok && /youtube\.com|youtu\.be/.test(String(r.url || "")));
const row = withKind[withKind.length - 1];

if (!row) {
  console.error(JSON.stringify({ thumb: "SKIP", code: "NO_LEDGER_ROW", kind }, null, 2));
  process.exit(1);
}
if (row.thumbAt) {
  console.log(JSON.stringify({ thumb: "SKIP", code: "ALREADY_HAS_THUMB", id: row.id, thumbAt: row.thumbAt }, null, 2));
  process.exit(0);
}

// three words: what the step passes, else the title, else the topic, else the id
const source = String(givenWords || row.title || row.topic || row.episode || row.id || "").split(":")[0].trim();
const words = source.split(/\s+/).filter(Boolean).slice(0, 3).join(" ");
const label = words.toUpperCase();

// --- one frame, from the middle, cropped to the 16:9 thumbnail ---------------
const out = join(process.env.RUNNER_TEMP || "/tmp", `thumb-${row.id}.jpg`);
let seconds = 0;
try {
  execFileSync(FFMPEG, ["-hide_banner", "-i", video], { encoding: "utf8" });
} catch (err) {
  const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(String(err.stderr || ""));
  if (m) seconds = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}
const at = Math.max(1, seconds * 0.32);

const filters = [
  "scale=1280:720:force_original_aspect_ratio=increase",
  "crop=1280:720",
  "eq=brightness=0.04:saturation=1.18",
];
if (label) {
  const safe = label.replace(/[\\:'\[\]%,;]/g, " ").replace(/\s+/g, " ").trim();
  if (safe) {
    filters.push("drawbox=x=0:y=540:w=1280:h=180:color=black@0.55:t=fill");
    filters.push(`drawtext=fontfile=${font}:text='${safe}':fontcolor=white:fontsize=86:x=64:y=580`);
  }
}

execFileSync(
  FFMPEG,
  ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-ss", String(at.toFixed(2)), "-i", video,
    "-frames:v", "1", "-vf", filters.join(","), "-q:v", "3", out],
  { encoding: "utf8" },
);
const bytes = (await readFile(out)).length;
if (bytes < 8000) throw new Error(`thumbnail too small: ${bytes} bytes`);

// --- upload it onto the video this run published -----------------------------
async function accessToken() {
  const body = new URLSearchParams({
    client_id: process.env.YOUTUBE_CLIENT_ID || "",
    client_secret: process.env.YOUTUBE_CLIENT_SECRET || "",
    refresh_token: process.env.YOUTUBE_REFRESH_TOKEN || "",
    grant_type: "refresh_token",
  });
  const res = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body });
  const json = await res.json();
  if (!res.ok || !json.access_token) throw new Error(`youtube token: ${JSON.stringify(json).slice(0, 200)}`);
  return json.access_token;
}

const token = await accessToken();
const img = await readFile(out);
const res = await fetch(
  `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(row.id)}&uploadType=media`,
  { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "image/jpeg" }, body: img },
);
const answer = await res.json().catch(() => ({}));
if (!res.ok) {
  console.error(JSON.stringify({ thumb: "FAILED", id: row.id, status: res.status, youtube: answer }, null, 2));
  process.exit(1);
}

row.thumbAt = new Date().toISOString();
row.thumbBytes = bytes;
row.thumbWords = label;
await writeFile(LEDGER, `${JSON.stringify(ledger, null, 2)}\n`);

console.log(JSON.stringify({ thumb: "SET", id: row.id, kind, words: label, bytes, file: out, status: res.status, items: answer.items || [], at: row.thumbAt }, null, 2));
