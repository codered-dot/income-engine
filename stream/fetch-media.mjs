/**
 * Fetch episode media (mp4 masters and web copies) from GitHub Releases.
 *
 *   node stream/fetch-media.mjs <episode-id>
 *   node stream/fetch-media.mjs --episode stream/episodes/<episode-id>
 *   node stream/fetch-media.mjs --all
 *
 * The mp4 files are not tracked in git. stream/episodes/manifest.json maps each
 * episode id to its release tag (media/<episode-id>), asset names, sizes and
 * sha256 digests. Every file is downloaded into stream/episodes/<id>/ and checked
 * against the manifest size and sha256 before it is kept.
 *
 * Import it too: ensureEpisodeMedia(dir, { root }) fetches only the files that
 * are missing or have the wrong size. A folder with no manifest entry is left
 * alone (it is a new episode that still has its local files).
 */
import { createHash } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const MANIFEST_PATH = join(ROOT, "stream/episodes/manifest.json");
export const DEFAULT_URL_PATTERN =
  "https://github.com/codered-dot/income-engine/releases/download/{tag}/{asset}";

export function assetNameFor(relPath) {
  return String(relPath).split("/").join("__");
}

export function assetUrl(manifest, tag, assetName) {
  const pattern = manifest?.urlPattern || DEFAULT_URL_PATTERN;
  return pattern
    .replaceAll("{tag}", encodeURIComponent(tag).replaceAll("%2F", "/"))
    .replaceAll("{asset}", encodeURIComponent(assetName));
}

export async function loadManifest(root = ROOT) {
  const path = join(root, "stream/episodes/manifest.json");
  if (!existsSync(path)) return null;
  return JSON.parse(await readFile(path, "utf8"));
}

export function manifestEntry(manifest, episodeId) {
  return manifest?.episodes?.[episodeId] || null;
}

function sha256(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

function safeRel(rel) {
  const norm = String(rel).replaceAll("\\", "/");
  if (norm.startsWith("/") || norm.split("/").includes("..")) {
    throw new Error(`unsafe asset path in manifest: ${rel}`);
  }
  return norm;
}

async function downloadTo(url, dest, expected, { attempts = 3, log = () => {} } = {}) {
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const tmp = `${dest}.part-${process.pid}-${attempt}`;
    try {
      const res = await fetch(url, {
        redirect: "follow",
        headers: { "user-agent": "CodeRed-media-fetch/1.0" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length !== expected.size) {
        throw new Error(`size mismatch for ${url}: got ${buf.length}, manifest says ${expected.size}`);
      }
      const digest = sha256(buf);
      if (expected.sha256 && digest !== expected.sha256) {
        throw new Error(`sha256 mismatch for ${url}: got ${digest}, manifest says ${expected.sha256}`);
      }
      await mkdir(dirname(dest), { recursive: true });
      await writeFile(tmp, buf);
      await rename(tmp, dest);
      return { bytes: buf.length, sha256: digest };
    } catch (err) {
      lastError = err;
      try {
        await unlink(tmp);
      } catch {
        /* temp file may not exist */
      }
      log(`MEDIA_RETRY ${url} attempt ${attempt}/${attempts}: ${err.message}`);
      if (attempt < attempts) await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
  throw lastError;
}

/**
 * Make sure one episode folder has every mp4 listed in the manifest.
 * Existing files with the right size are kept. Missing or wrong-size files
 * are downloaded from the episode's GitHub Release and verified by size and
 * sha256. Does not touch a folder that has no manifest entry.
 */
export async function ensureEpisodeMedia(dir, { root = ROOT, manifest = null, force = false, log = () => {} } = {}) {
  const folder = resolve(dir);
  const episodeId = basename(folder);
  const data = manifest || (await loadManifest(root));
  const entry = manifestEntry(data, episodeId);
  if (!entry) {
    return { ok: true, episode: episodeId, skipped: "NO_MANIFEST_ENTRY", fetched: [], present: [], failed: [] };
  }
  const assets = entry.assets && typeof entry.assets === "object" ? entry.assets : {};
  const fetched = [];
  const present = [];
  const failed = [];
  for (const [relRaw, meta] of Object.entries(assets)) {
    const rel = safeRel(relRaw);
    const dest = join(folder, rel);
    const expected = { size: Number(meta.size), sha256: meta.sha256 || "" };
    let currentSize = -1;
    if (existsSync(dest)) currentSize = statSync(dest).size;
    if (!force && currentSize === expected.size) {
      present.push(rel);
      continue;
    }
    const url = assetUrl(data, entry.releaseTag, meta.name || assetNameFor(rel));
    log(`MEDIA_FETCH ${episodeId} ${rel} (${expected.size} bytes)`);
    try {
      const got = await downloadTo(url, dest, expected, { log });
      fetched.push({ path: rel, bytes: got.bytes, sha256: got.sha256, url });
    } catch (err) {
      failed.push({ path: rel, url, error: String(err?.message || err) });
    }
  }
  return {
    ok: failed.length === 0,
    episode: episodeId,
    releaseTag: entry.releaseTag,
    fetched,
    present,
    failed,
  };
}

async function main() {
  const argv = process.argv.slice(2);
  const flag = (name) => {
    const at = argv.indexOf(`--${name}`);
    return at >= 0 ? argv[at + 1] : null;
  };
  const force = argv.includes("--force");
  const all = argv.includes("--all");
  const asJson = argv.includes("--json");
  const raw = all ? null : flag("episode") || argv.find((a) => !a.startsWith("-"));
  if (!raw && !all) {
    console.error("usage: node stream/fetch-media.mjs <episode-id> | --episode stream/episodes/<id> | --all [--force] [--json]");
    process.exit(2);
  }
  const manifest = await loadManifest(ROOT);
  if (!manifest) {
    console.error(`MEDIA_MANIFEST_MISSING ${join(ROOT, "stream/episodes/manifest.json")}`);
    process.exit(1);
  }
  const ids = all ? Object.keys(manifest.episodes || {}).sort() : [basename(raw)];
  const log = (line) => {
    if (!asJson) console.error(line);
  };
  const results = [];
  for (const id of ids) {
    const result = await ensureEpisodeMedia(join(ROOT, "stream/episodes", id), { root: ROOT, manifest, force, log });
    results.push(result);
  }
  if (asJson) console.log(JSON.stringify(results.length === 1 ? results[0] : results, null, 2));
  else {
    for (const r of results) {
      const status = r.ok ? (r.skipped ? r.skipped : `ok fetched=${r.fetched.length} present=${r.present.length}`) : `FAILED ${r.failed.map((f) => f.path).join(",")}`;
      console.log(`${r.episode}: ${r.releaseTag || "-"} ${status}`);
    }
  }
  if (results.some((r) => !r.ok)) process.exit(1);
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(`MEDIA_FETCH_FAILED ${err?.stack || err}`);
    process.exit(1);
  });
}
