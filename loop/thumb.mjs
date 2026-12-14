/**
 * A thumbnail from the episode's own footage, uploaded to the video that this
 * run just published.
 *
 *   node loop/thumb.mjs --video <mp4> --kind short|long [--font <ttf>] \
 *        [--words "coral reef"]
 *
 * It reads the newest ok record in loop/ledger.json for that kind, takes one
 * frame from the middle of the episode, crops it to 1280x720, burns the topic
 * in three words over a dark bar, uploads it with thumbnails.set, and writes
 * thumbBytes and thumbAt back into that record.
 *
 * A thumbnail must never be the reason a video is lost. Every failure path
 * prints its reason and exits 0: a missing video, no ledger row, a frame that
 * ffmpeg could not cut, a YouTube token error, a rejected upload. When the
 * upload is refused, the reason and the YouTube answer are written to the row
 * as thumbError, and the run report says so.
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

// Only a row from this run may get a thumbnail: an older video is never touched.
const FRESH_MS = 45 * 60 * 1000;

const arg = (name, fallback = "") => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};

const video = arg("video");
const kind = arg("kind", "short");
const font = arg("font", "/tmp/voice/Inter.ttf");
const givenWords = arg("words");

// No row yet: say why and leave the run green.
const skip = (reason, detail = {}) => {
  console.log(JSON.stringify({ thumb: "SKIPPED", reason, ...detail }, null, 2));
  process.exit(0);
};

if (!video || !existsSync(video)) skip("VIDEO_MISSING", { video });

let ledger = null;
try {
  ledger = JSON.parse(await readFile(LEDGER, "utf8"));
} catch (err) {
  skip("LEDGER_UNREADABLE", { error: String(err?.message || err).slice(0, 200) });
}
const records = ledger.records || [];
const rows = records.filter((r) => r.ok && /youtube\.com|youtu\.be/.test(String(r.url || "")));
const ofKind = rows.filter((r) => String(r.item || "").includes(`-${kind}-`));
const row = ofKind[ofKind.length - 1];

if (!row) skip("NO_LEDGER_ROW", { kind });

// The reason the thumbnail was not set, kept on the row so the repository says
// what happened even when the job log is too large to read.
const note = async (reason, detail = {}) => {
  const at = new Date().toISOString();
  row.thumbError = reason;
  row.thumbTriedAt = at;
  row.thumbDetail = detail;
  ledger.updatedAt = at;
  try {
    await writeFile(LEDGER, `${JSON.stringify(ledger, null, 2)}\n`);
  } catch {
    // The print below still carries the reason.
  }
  console.log(JSON.stringify({ thumb: "SKIPPED", reason, id: row.id, ...detail }, null, 2));
  process.exit(0);
};

if (row.thumbAt) skip("ALREADY_HAS_THUMB", { id: row.id, thumbAt: row.thumbAt });
const age = Date.now() - Date.parse(String(row.at || ""));
if (!Number.isFinite(age) || age < 0 || age > FRESH_MS) skip("NOT_FROM_THIS_RUN", { id: row.id, at: row.at });

// three words: what the step passes, else the topic, else the title, else the
// slug the row was published under ("2026-12-14-coral-reef-short-1").
const fromItem = String(row.item || "")
  .replace(/^\d{4}-\d{2}-\d{2}-/, "")
  .replace(/-(short|long)(-\d+)?$/, "")
  .replace(/[-_]+/g, " ");
const source = String(givenWords || row.topic || row.title || fromItem || row.id || "").split(":")[0].trim();
const label = source.split(/\s+/).filter(Boolean).slice(0, 3).join(" ").toUpperCase();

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
  if (safe && existsSync(font)) {
    filters.push("drawbox=x=0:y=540:w=1280:h=180:color=black@0.55:t=fill");
    filters.push(`drawtext=fontfile=${font}:text='${safe}':fontcolor=white:fontsize=86:x=64:y=580`);
  }
}

try {
  execFileSync(
    FFMPEG,
    ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-ss", String(at.toFixed(2)), "-i", video,
      "-frames:v", "1", "-vf", filters.join(","), "-q:v", "3", out],
    { encoding: "utf8" },
  );
} catch (err) {
  await note("FRAME_FAILED", { at, stderr: String(err?.stderr || err?.message || err).slice(-500) });
}

let bytes = 0;
try {
  bytes = (await readFile(out)).length;
} catch {
  bytes = 0;
}
if (bytes < 8000) await note("FRAME_TOO_SMALL", { bytes, at, file: out });

// --- upload it onto the video this run published -----------------------------
async function accessToken() {
  const body = new URLSearchParams({
    client_id: process.env.YOUTUBE_CLIENT_ID || "",
    client_secret: process.env.YOUTUBE_CLIENT_SECRET || "",
    refresh_token: process.env.YOUTUBE_REFRESH_TOKEN || "",
    grant_type: "refresh_token",
  });
  const res = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) throw new Error(JSON.stringify(json).slice(0, 300));
  return json.access_token;
}

let token = "";
try {
  token = await accessToken();
} catch (err) {
  await note("TOKEN_FAILED", { error: String(err?.message || err).slice(0, 300) });
}

const img = await readFile(out);
let res = null;
try {
  res = await fetch(
    `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(row.id)}&uploadType=media`,
    { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "image/jpeg" }, body: img },
  );
} catch (err) {
  await note("UPLOAD_FAILED", { bytes, error: String(err?.message || err).slice(0, 300) });
}
const answer = await res.json().catch(() => ({}));
if (!res.ok) {
  // Report the exact YouTube answer, do not throw: the video stays published.
  await note("API_REJECTED", {
    bytes,
    status: res.status,
    error: answer?.error?.message || "",
    youtube: JSON.stringify(answer).slice(0, 600),
  });
}

row.thumbAt = new Date().toISOString();
row.thumbBytes = bytes;
row.thumbWords = label;
delete row.thumbError;
delete row.thumbDetail;
delete row.thumbTriedAt;
ledger.updatedAt = row.thumbAt;
await writeFile(LEDGER, `${JSON.stringify(ledger, null, 2)}\n`);

console.log(JSON.stringify({ thumb: "SET", id: row.id, kind, words: label, bytes, file: out, status: res.status, items: answer.items || [], at: row.thumbAt }, null, 2));
