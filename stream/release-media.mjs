/**
 * Store an episode's mp4 files in GitHub Releases and update the manifest.
 * New masters never go into git history. This script is the write side of
 * stream/fetch-media.mjs.
 *
 *   node stream/release-media.mjs --episode stream/episodes/<id>
 *   node stream/release-media.mjs --all
 *
 * Needs GITHUB_TOKEN with contents: write (in GitHub Actions use
 * secrets.GITHUB_TOKEN). GITHUB_REPOSITORY defaults to codered-dot/income-engine.
 *
 * One release per episode, tag media/<episode-id>. Asset name is the path
 * relative to the episode folder with "/" replaced by "__". Every upload is
 * verified through the releases API (asset exists and size matches the local
 * file) before the manifest records it.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, readdir, rename, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { assetNameFor, loadManifest, MANIFEST_PATH, ROOT } from "./fetch-media.mjs";

const DEFAULT_REPO = "codered-dot/income-engine";
const API = "https://api.github.com";
const UA = "CodeRed-media-release/1.0";

const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";
const REPO = process.env.GITHUB_REPOSITORY || (await loadManifest(ROOT))?.repo || DEFAULT_REPO;

function sha256(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

async function api(method, path, { body = null, headers = {}, raw = false } = {}) {
  const res = await fetch(path.startsWith("http") ? path : `${API}${path}`, {
    method,
    headers: {
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": UA,
      ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}),
      ...headers,
    },
    body: raw ? body : body ? JSON.stringify(body) : undefined,
  });
  return res;
}

function mustToken() {
  if (!TOKEN) throw new Error("GITHUB_TOKEN is not set; cannot create releases or upload assets");
}

async function listMp4(dir) {
  const out = [];
  async function walk(current) {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile() && entry.name.toLowerCase().endsWith(".mp4")) {
        out.push(relative(dir, full).split(sep).join("/"));
      }
    }
  }
  await walk(dir);
  return out.sort();
}

async function findRelease(tag) {
  const res = await api("GET", `/repos/${REPO}/releases/tags/${encodeURIComponent(tag)}`);
  if (res.ok) return res.json();
  if (res.status !== 404) throw new Error(`release lookup ${tag}: HTTP ${res.status} ${await res.text()}`);
  for (let page = 1; page <= 10; page += 1) {
    const list = await api("GET", `/repos/${REPO}/releases?per_page=100&page=${page}`);
    if (!list.ok) throw new Error(`release list: HTTP ${list.status} ${await list.text()}`);
    const rows = await list.json();
    const hit = rows.find((r) => r.tag_name === tag);
    if (hit) return hit;
    if (rows.length < 100) break;
  }
  return null;
}

async function ensureRelease(episodeId, tag) {
  let release = await findRelease(tag);
  if (release) return release;
  const body = {
    tag_name: tag,
    target_commitish: "main",
    name: `Media ${episodeId}`,
    body: `Episode media for ${episodeId}. The mp4 masters and web copies live here, not in git. See stream/episodes/manifest.json for sizes and sha256.`,
    draft: false,
    prerelease: false,
    make_latest: "false",
  };
  const res = await api("POST", `/repos/${REPO}/releases`, { body });
  if (res.ok) return res.json();
  const text = await res.text();
  if (res.status === 422) {
    release = await findRelease(tag);
    if (release) return release;
  }
  throw new Error(`create release ${tag}: HTTP ${res.status} ${text.slice(0, 400)}`);
}

function uploadUrlOf(release) {
  return String(release.upload_url || "").replace(/\{[^}]*\}$/, "");
}

async function deleteAsset(asset) {
  const res = await api("DELETE", `/repos/${REPO}/releases/assets/${asset.id}`);
  if (!res.ok && res.status !== 404) {
    throw new Error(`delete asset ${asset.name}: HTTP ${res.status} ${await res.text()}`);
  }
}

async function uploadAsset(release, assetName, buf, attempts = 3) {
  const url = `${uploadUrlOf(release)}?name=${encodeURIComponent(assetName)}`;
  let last = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const res = await api("POST", url, {
        raw: true,
        body: buf,
        headers: {
          "content-type": "video/mp4",
          "content-length": String(buf.length),
        },
      });
      if (res.ok) return res.json();
      const text = await res.text();
      last = new Error(`upload ${assetName}: HTTP ${res.status} ${text.slice(0, 300)}`);
      if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) break;
    } catch (err) {
      last = err;
    }
    if (attempt < attempts) await new Promise((r) => setTimeout(r, 2000 * attempt));
  }
  throw last;
}

async function verifyReleaseAssets(tag, expected, log) {
  const release = await findRelease(tag);
  if (!release) throw new Error(`release ${tag} not found after upload`);
  const byName = new Map((release.assets || []).map((a) => [a.name, a]));
  const problems = [];
  for (const { name, size } of expected) {
    const asset = byName.get(name);
    if (!asset) problems.push(`${name}: missing`);
    else if (Number(asset.size) !== Number(size)) problems.push(`${name}: size ${asset.size}, expected ${size}`);
  }
  for (const p of problems) log(`MEDIA_VERIFY_FAIL ${tag} ${p}`);
  return problems;
}

export async function publishEpisodeMedia(dir, { root = ROOT, log = console.log } = {}) {
  mustToken();
  const folder = resolve(dir);
  const episodeId = basename(folder);
  const tag = `media/${episodeId}`;
  const rels = await listMp4(folder);
  if (!rels.length) return { ok: false, episode: episodeId, reason: `NO_MP4 ${folder}` };

  const release = await ensureRelease(episodeId, tag);
  const existing = new Map((release.assets || []).map((a) => [a.name, a]));
  const assets = {};
  const expected = [];
  const uploaded = [];
  const reused = [];

  for (const rel of rels) {
    const local = join(folder, rel);
    const buf = await readFile(local);
    const size = (await stat(local)).size;
    const name = assetNameFor(rel);
    const prior = existing.get(name);
    if (prior && Number(prior.size) === size && prior.state === "uploaded") {
      reused.push(name);
    } else {
      if (prior) await deleteAsset(prior);
      log(`MEDIA_UPLOAD ${tag} ${name} ${size} bytes`);
      await uploadAsset(release, name, buf);
      uploaded.push(name);
    }
    assets[rel] = { name, size, sha256: sha256(buf) };
    expected.push({ name, size });
  }

  const problems = await verifyReleaseAssets(tag, expected, log);
  if (problems.length) {
    return { ok: false, episode: episodeId, releaseTag: tag, reason: "ASSET_VERIFY_FAILED", problems };
  }

  const manifest = (await loadManifest(root)) || {
    version: 1,
    repo: REPO,
    urlPattern: `https://github.com/${REPO}/releases/download/{tag}/{asset}`,
    episodes: {},
  };
  manifest.version = manifest.version || 1;
  manifest.repo = manifest.repo || REPO;
  manifest.urlPattern = manifest.urlPattern || `https://github.com/${manifest.repo}/releases/download/{tag}/{asset}`;
  manifest.episodes = manifest.episodes || {};
  manifest.updatedAt = new Date().toISOString();
  manifest.episodes[episodeId] = { releaseTag: tag, assets };
  const sorted = {};
  for (const id of Object.keys(manifest.episodes).sort()) sorted[id] = manifest.episodes[id];
  manifest.episodes = sorted;
  const path = join(root, "stream/episodes/manifest.json");
  const tmp = `${path}.tmp-${process.pid}`;
  await writeFile(tmp, `${JSON.stringify(manifest, null, 2)}\n`);
  await rename(tmp, path);
  log(`MEDIA_OK ${episodeId} tag=${tag} uploaded=${uploaded.length} reused=${reused.length} verified=${expected.length}`);
  return { ok: true, episode: episodeId, releaseTag: tag, uploaded, reused, assets: expected.length };
}

async function discoverEpisodes(root) {
  const base = join(root, "stream/episodes");
  const entries = await readdir(base, { withFileTypes: true });
  const ids = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const rels = await listMp4(join(base, entry.name));
    if (rels.length) ids.push(entry.name);
  }
  return ids.sort();
}

async function main() {
  const argv = process.argv.slice(2);
  const flag = (name) => {
    const at = argv.indexOf(`--${name}`);
    return at >= 0 ? argv[at + 1] : null;
  };
  const all = argv.includes("--all");
  const raw = all ? null : flag("episode") || argv.find((a) => !a.startsWith("-"));
  if (!raw && !all) {
    console.error("usage: node stream/release-media.mjs --episode stream/episodes/<id> | --all");
    process.exit(2);
  }
  const ids = all
    ? await discoverEpisodes(ROOT)
    : [basename(raw)];
  const results = [];
  let failed = 0;
  for (const id of ids) {
    try {
      const res = await publishEpisodeMedia(join(ROOT, "stream/episodes", id));
      results.push(res);
      if (!res.ok) failed += 1;
    } catch (err) {
      failed += 1;
      console.error(`MEDIA_FAILED ${id}: ${err?.message || err}`);
      results.push({ ok: false, episode: id, reason: String(err?.message || err) });
    }
  }
  console.log(JSON.stringify({ ok: failed === 0, episodes: results.length, failed }, null, 2));
  if (failed) process.exit(1);
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(`MEDIA_RELEASE_FAILED ${err?.stack || err}`);
    process.exit(1);
  });
}
