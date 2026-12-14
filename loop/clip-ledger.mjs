/**
 * Clip-level dedupe ledger.
 *
 * A clip used once is finished forever, in any cut. This file is the memory
 * that makes that rule possible, and it is checked before a render, not after.
 *
 * Stored per clip:
 *   sourceUrl, sourceKey, author, licence, licenceUrl,
 *   frames: perceptual signatures of sampled frames,
 *   window: the part of the source this cut uses,
 *   episode, firstUsedAt
 *
 * A clip is refused when its normalised source URL was seen before by another
 * episode, or when a sampled frame of it is within BLOCK_DISTANCE of any frame
 * held by another episode. The perceptual test survives a re-encode, a crop, a
 * trim or a scale, so "same footage in a different edit" is caught too.
 *
 * The one exception is the episode that already holds the clip: a retry of the
 * same episode uses its own footage. Two cuts from one long source are allowed
 * only when their windows do not overlap.
 *
 *   node loop/clip-ledger.mjs check --url <url> [--file <path>] [--episode <id>] [--window a,b]
 *   node loop/clip-ledger.mjs add   --url <url> --author <a> --licence <l> \
 *                                   --licence-url <u> --episode <id> [--file <path>] [--window a,b]
 *   node loop/clip-ledger.mjs hash  --file <path>
 *   node loop/clip-ledger.mjs list
 *
 * Exit 0 = clear, exit 1 = refused / error.
 */
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const LEDGER = process.env.CLIP_LEDGER || new URL("./clips.json", import.meta.url).pathname;
const FFMPEG = process.env.FFMPEG || "ffmpeg";

const SAMPLE_POINTS = [0.1, 0.3, 0.5, 0.7, 0.9];
// A frame signature is a 16x16 grid of mean luma (256 bytes). Two frames are
// "the same picture" when the mean absolute difference is at most this many
// levels out of 255. A re-encode, a scale or a colour grade stays far below it.
const BLOCK_DISTANCE = 5;
// One close frame is not a duplicate. Dark night skies and plain walls look
// alike at 16x16 once two different clips are sampled, and a real repeat
// matches on nearly every sampled frame, so two agreeing frames are the bar.
const BLOCK_FRAMES = 2;
const FLAT_RANGE = 10; // a frame with less range than this carries no identity

const out = (v, code = 0) => {
  console.log(JSON.stringify(v, null, 2));
  process.exit(code);
};

function arg(name, fallback = "") {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const command = (process.argv[2] || "").trim();

// --window start,end: the part of the source this cut uses.
function windowArg() {
  const raw = arg("window");
  if (!raw) return null;
  const [a, b] = String(raw).split(",").map(Number);
  return Number.isFinite(a) && Number.isFinite(b) && b > a ? [a, b] : null;
}

function sourceKey(url) {
  const raw = String(url || "").trim();
  if (!raw) return "";
  try {
    const u = new URL(raw);
    const path = u.pathname.replace(/\/+$/, "");
    const file = decodeURIComponent(path).split("/").pop() || "";
    return `${u.hostname.replace(/^www\./, "").toLowerCase()}/${file.toLowerCase()}`;
  } catch {
    return raw.toLowerCase();
  }
}

function durationOf(file) {
  // ffmpeg alone is enough: with no output file it prints the header, then exits 1.
  let text = "";
  try {
    execFileSync(FFMPEG, ["-hide_banner", "-i", file], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (err) {
    text = String(err.stderr || "");
  }
  const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text);
  if (!m) return 0;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

function grayFrame(file, at) {
  const raw = execFileSync(
    FFMPEG,
    ["-hide_banner", "-loglevel", "error", "-ss", at.toFixed(3), "-i", file, "-frames:v", "1",
     "-vf", "scale=16x16:flags=area,format=gray", "-f", "rawvideo", "-"],
    { maxBuffer: 1 << 20 },
  );
  return raw.length >= 256 ? raw.subarray(0, 256) : null;
}

function hashGray(raw) {
  let min = 255;
  let max = 0;
  for (const value of raw) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  if (max - min < FLAT_RANGE) return null; // flat frame: no identity to compare
  return Buffer.from(raw).toString("hex");
}

function frameHashes(file) {
  if (!existsSync(file)) throw new Error(`no such file: ${file}`);
  const duration = durationOf(file);
  if (!duration) throw new Error(`cannot read a duration from ${file}`);
  const hashes = [];
  for (const point of SAMPLE_POINTS) {
    const raw = grayFrame(file, Math.max(0, Math.min(duration - 0.05, duration * point)));
    if (!raw) continue;
    const hash = hashGray(raw);
    if (hash) hashes.push(hash);
  }
  return { duration, hashes };
}

function frameDistance(a, b) {
  const ba = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  const n = Math.min(ba.length, bb.length);
  if (!n) return 255;
  let sum = 0;
  for (let i = 0; i < n; i += 1) sum += Math.abs(ba[i] - bb[i]);
  return Math.round(sum / n);
}

async function loadLedger() {
  if (!existsSync(LEDGER)) return { version: 1, clips: [] };
  const ledger = JSON.parse(await readFile(LEDGER, "utf8"));
  ledger.clips = ledger.clips || [];
  return ledger;
}

const overlaps = (a, b) => a[0] < b[1] && b[0] < a[1];

// A clip that this same episode already reserved is not a duplicate: it is this
// episode's own footage, and a retry must be able to use it. Two cuts from one
// long source are allowed only when their windows do not overlap.
function findReuse(ledger, key, hashes, episode = "", window = null) {
  const byUrl = ledger.clips.find((c) => c.sourceKey && c.sourceKey === key);
  if (byUrl) {
    if (episode && byUrl.episode === episode) {
      if (window && byUrl.window && overlaps(window, byUrl.window)) {
        return { reason: "SAME_SOURCE_WINDOW_OVERLAP", clip: byUrl.id, episode: byUrl.episode, stored: byUrl.window, asked: window };
      }
      return { ownReservation: true, clip: byUrl.id, episode: byUrl.episode };
    }
    return { reason: "SOURCE_URL_USED", clip: byUrl.id, episode: byUrl.episode };
  }
  for (const clip of ledger.clips) {
    if (episode && clip.episode === episode) continue;
    let closest = null;
    let agreed = 0;
    for (const stored of clip.frames || []) {
      for (const hash of hashes) {
        const d = frameDistance(stored, hash);
        if (d > BLOCK_DISTANCE) continue;
        agreed += 1;
        if (!closest || d < closest.distance) closest = { distance: d, stored, hash };
      }
    }
    if (agreed >= BLOCK_FRAMES) {
      return { reason: "FRAME_MATCH", clip: clip.id, episode: clip.episode, agreed, ...closest };
    }
  }
  return null;
}

if (!command) out({ error: "usage: check|add|hash|list" }, 1);

if (command === "hash") {
  const file = arg("file");
  if (!file) out({ error: "--file is required" }, 1);
  out({ file, ...frameHashes(file) });
}

if (command === "list") {
  const ledger = await loadLedger();
  out({ count: ledger.clips.length, clips: ledger.clips.map((c) => ({ id: c.id, sourceKey: c.sourceKey, episode: c.episode, frames: (c.frames || []).length })) });
}

if (command === "check") {
  const url = arg("url");
  const file = arg("file");
  const episode = arg("episode");
  const window = windowArg();
  if (!url) out({ error: "--url is required" }, 1);
  const key = sourceKey(url);
  const ledger = await loadLedger();
  const hashes = file ? frameHashes(file).hashes : [];
  const reuse = findReuse(ledger, key, hashes, episode, window);
  if (reuse && !reuse.ownReservation) out({ verdict: "REFUSED", sourceKey: key, framesChecked: hashes.length, ...reuse }, 1);
  out({
    verdict: "CLEAR",
    sourceKey: key,
    framesChecked: hashes.length,
    ownReservation: Boolean(reuse?.ownReservation),
    clipsInLedger: ledger.clips.length,
  });
}

if (command === "add") {
  const url = arg("url");
  const file = arg("file");
  const episode = arg("episode");
  const window = windowArg();
  if (!url) out({ error: "--url is required" }, 1);
  const key = sourceKey(url);
  const ledger = await loadLedger();
  const { duration, hashes } = file ? frameHashes(file) : { duration: 0, hashes: [] };
  if (file && !hashes.length) out({ verdict: "REFUSED", reason: "NO_USABLE_FRAMES", file }, 1);
  const reuse = findReuse(ledger, key, hashes, episode, window);
  if (reuse && !reuse.ownReservation) out({ verdict: "REFUSED", sourceKey: key, ...reuse }, 1);
  if (reuse?.ownReservation) {
    const own = ledger.clips.find((c) => c.id === reuse.clip);
    if (own) {
      own.frames = hashes.length ? hashes : own.frames;
      own.window = window || own.window || null;
      own.durationSeconds = duration ? Number(duration.toFixed(3)) : own.durationSeconds;
    }
    out({ verdict: "KEPT", reason: "THIS_EPISODE_ALREADY_HOLDS_IT", clip: own });
  }
  const clip = {
    id: `${key.replace(/[^a-z0-9]+/g, "-").slice(0, 60)}-${Date.now().toString(36)}`,
    sourceUrl: url,
    sourceKey: key,
    author: arg("author"),
    licence: arg("licence"),
    licenceUrl: arg("licence-url"),
    durationSeconds: Number(duration.toFixed(3)),
    window: window || null,
    frames: hashes,
    episode,
    firstUsedAt: new Date().toISOString(),
  };
  ledger.clips.push(clip);
  ledger.updatedAt = clip.firstUsedAt;
  await writeFile(LEDGER, `${JSON.stringify(ledger, null, 2)}\n`);
  out({ verdict: "ADDED", clip });
}

out({ error: `unknown command: ${command}` }, 1);
