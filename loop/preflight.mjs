/**
 * Preflight for one episode, run before the publish gate.
 *
 * It refuses an episode when:
 *   - its topic was used before, or is too close to one that was
 *   - it has no clip manifest, so freshness cannot be proven
 *   - any clip source URL was used before, by another episode
 *   - any clip frame matches a frame already in the ledger, from another episode
 *
 * A clip this episode already reserved is not a duplicate: a retry of the same
 * episode uses its own footage. Two cuts from one long source are allowed when
 * their windows do not overlap.
 *
 * It reserves the topic and the clips only when every check passes. Burning a
 * topic is the safe direction: a missed publish is better than a repeat.
 *
 *   node loop/preflight.mjs <episodeDir> "<topic key>"
 *
 * Clip manifest: <episodeDir>/clips.json
 *   [{"url": "...", "author": "...", "licence": "...", "licenceUrl": "...",
 *     "file": "/path/to/downloaded-clip.mp4" (optional but needed for the frame guard),
 *     "window": [start, end] (optional, the part of the source this cut uses)}]
 *
 * Exit 0 = cleared and reserved, exit 1 = refused.
 */
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const out = (v, code = 0) => {
  console.log(JSON.stringify(v, null, 2));
  process.exit(code);
};

const [rawEpisode = "", topicKey = ""] = process.argv.slice(2);
const episodeDir = String(rawEpisode).replace(/\/+$/, "");
const episodeId = episodeDir.split("/").filter(Boolean).pop() || "";

if (!episodeDir || !topicKey) out({ error: "usage: preflight.mjs <episodeDir> <topic key>" }, 1);
if (!episodeId) out({ verdict: "REFUSED", reason: "BAD_EPISODE_DIR", episodeDir }, 1);

const run = (script, args) => {
  try {
    const stdout = execFileSync(process.execPath, [new URL(script, import.meta.url).pathname, ...args], {
      encoding: "utf8",
      env: process.env,
    });
    return { code: 0, json: JSON.parse(stdout) };
  } catch (err) {
    const text = String(err.stdout || "");
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text.slice(0, 400) };
    }
    return { code: err.status ?? 1, json };
  }
};

// 1. topic memory
const topicCheck = run("./topic-ledger.mjs", ["check", "--key", topicKey]);
if (topicCheck.code !== 0) {
  out({ verdict: "REFUSED", stage: "topic", ...topicCheck.json }, 1);
}

// 2. clip manifest
const manifestPath = `${episodeDir}/clips.json`;
if (!existsSync(manifestPath)) {
  out(
    {
      verdict: "REFUSED",
      stage: "clips",
      reason: "CLIPS_MANIFEST_MISSING",
      detail: `${manifestPath} is needed: without it the engine cannot prove the footage is fresh`,
    },
    1,
  );
}

let manifest;
try {
  manifest = JSON.parse(await readFile(manifestPath, "utf8"));
} catch (err) {
  out({ verdict: "REFUSED", stage: "clips", reason: "CLIPS_MANIFEST_INVALID", detail: String(err?.message || err) }, 1);
}
const clips = Array.isArray(manifest) ? manifest : manifest.clips || [];
if (!clips.length) out({ verdict: "REFUSED", stage: "clips", reason: "CLIPS_MANIFEST_EMPTY" }, 1);

const clear = [];
for (const clip of clips) {
  if (!clip.url || !clip.author || !clip.licence) {
    out({ verdict: "REFUSED", stage: "clips", reason: "CLIP_FIELDS_MISSING", clip }, 1);
  }
  const args = ["check", "--url", clip.url, "--episode", episodeId];
  const window = Array.isArray(clip.window) ? clip.window.join(",") : clip.window;
  if (window) args.push("--window", String(window));
  if (clip.file) args.push("--file", clip.file);
  const result = run("./clip-ledger.mjs", args);
  if (result.code !== 0) {
    out({ verdict: "REFUSED", stage: "clips", ...result.json }, 1);
  }
  clear.push({ clip, checked: result.json });
}

// 3. reserve, so the same footage and the same subject can never come back
const added = [];
for (const { clip } of clear) {
  const args = ["add", "--url", clip.url, "--author", clip.author, "--licence", clip.licence,
    "--licence-url", clip.licenceUrl || "", "--episode", episodeId];
  const window = Array.isArray(clip.window) ? clip.window.join(",") : clip.window;
  if (window) args.push("--window", String(window));
  if (clip.file) args.push("--file", clip.file);
  const result = run("./clip-ledger.mjs", args);
  if (result.code !== 0) {
    out({ verdict: "REFUSED", stage: "reserve", ...result.json }, 1);
  }
  added.push(result.json.clip?.id);
}

const topicAdd = run("./topic-ledger.mjs", ["add", "--key", topicKey, "--trend", process.env.TOPIC_TREND || "",
  "--evidence-url", process.env.TOPIC_EVIDENCE_URL || "", "--checked-on",
  new Date().toISOString().slice(0, 10), "--episode", episodeId]);
if (topicAdd.code !== 0) {
  out({ verdict: "REFUSED", stage: "reserve-topic", ...topicAdd.json }, 1);
}

out({
  verdict: "CLEAR",
  episode: episodeId,
  topic: topicAdd.json.topic,
  clipsReserved: added,
  framesChecked: clear.reduce((n, c) => n + (c.checked.framesChecked || 0), 0),
});
