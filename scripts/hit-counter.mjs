#!/usr/bin/env node
/**
 * Read the hit counter from the GitHub release asset download counts and write
 * the snapshot the repository and the static site can read.
 *
 *   node scripts/hit-counter.mjs --snapshot
 *
 * The beacons are seven 1x1 GIFs attached to the release tagged "hits". Each
 * request for a beacon URL increments that asset's download_count. Six count
 * page loads; hire-cta counts clicks on a checkout button on /hire/ or
 * /hire/de/. No third party service and no database are involved: the counts
 * live on GitHub.
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = "codered-dot/income-engine";
const TAG = "hits";
const NAMES = ["hire", "hire-de", "hire-cta", "start", "start-de", "check", "ai-readiness-check"];

export const HIT_KEYS = Object.freeze(NAMES);

/** Turn a GitHub release payload into the counter document. Pure. */
export function countsFromRelease(release, generatedAt = new Date().toISOString()) {
  const assets = Array.isArray(release?.assets) ? release.assets : [];
  const counts = {};
  const urls = {};
  for (const key of NAMES) {
    const asset = assets.find((a) => a && a.name === `${key}.gif`);
    counts[key] = asset && Number.isFinite(Number(asset.download_count)) ? Number(asset.download_count) : 0;
    urls[key] = asset?.browser_download_url || `https://github.com/${REPO}/releases/download/${TAG}/${key}.gif`;
  }
  return {
    version: 1,
    generatedAt,
    source: "github-release-assets",
    repo: REPO,
    tag: TAG,
    releaseUrl: `https://github.com/${REPO}/releases/tag/${TAG}`,
    counts,
    total: Object.values(counts).reduce((a, b) => a + b, 0),
    note: "Counts are GitHub release asset download_count values for the seven beacon GIFs. One page load sends one no-cors GET; hire-cta sends one GET when a checkout button on /hire/ or /hire/de/ is clicked. GitHub updates the count after a delay of about ten minutes and may deduplicate rapid requests from the same IP. No cookie, IP address or user agent is stored.",
    urls,
  };
}

async function fetchRelease() {
  const headers = {
    accept: "application/vnd.github+json",
    "user-agent": "codered-engine-hit-counter/1.0",
  };
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases/tags/${TAG}`, { headers });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub release API answered HTTP ${res.status}`);
  return res.json();
}

async function snapshot() {
  const now = new Date();
  const generatedAt = now.toISOString();
  const release = await fetchRelease();
  const doc = countsFromRelease(release, generatedAt);
  if (!release) doc.note = `Release ${TAG} does not exist yet. All counts are 0. ` + doc.note;
  const written = [];
  const put = async (rel, value) => {
    const file = join(ROOT, rel);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(value, null, 2) + "\n");
    written.push(rel);
  };
  await put("traffic/hits/latest.json", doc);
  await put(`traffic/hits/${generatedAt.slice(0, 10)}.json`, doc);
  await put("public/data/hits.json", doc);
  console.log(JSON.stringify({ written, counts: doc.counts, total: doc.total, release: Boolean(release) }));
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isMain) {
  const args = process.argv.slice(2);
  if (args.includes("--snapshot")) {
    await snapshot();
  } else if (args.includes("--print")) {
    const release = await fetchRelease();
    console.log(JSON.stringify(countsFromRelease(release), null, 2));
  } else {
    console.error("usage: node scripts/hit-counter.mjs --snapshot | --print");
    process.exit(2);
  }
}
