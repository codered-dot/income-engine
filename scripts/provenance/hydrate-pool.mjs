import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { downloadReleaseAssetResumable, sha256FileStream } from '../../lib/media/release-store.mjs';
import { parseCliArgs } from '../../os/core/cli-args.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function hydratePoolFromRelease({
  poolPath = 'stream/pools/cc-verified-pool.json',
  releaseTag = 'cc-pool-cache-latest',
  token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN,
  repoSlug = process.env.GITHUB_REPOSITORY || 'codered-dot/income-engine'
} = {}) {
  const pool = JSON.parse(await fsp.readFile(poolPath, 'utf8'));
  const [owner, repo] = repoSlug.split('/');
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'codered-hydrate/2.0' };
  if (token) headers.Authorization = `Bearer ${token}`;

  let relRes;
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    relRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/releases/tags/${encodeURIComponent(releaseTag)}`, { headers });
    if (relRes.ok) break;
    if ((relRes.status === 403 || relRes.status === 429) && attempt < 6) { await sleep(attempt * 15000); continue; }
    throw new Error(`ERR_CC_CACHE_RELEASE_MISSING_${relRes.status}`);
  }
  const rel = await relRes.json();
  const assetMap = new Map((rel.assets || []).map((a) => [a.name, a]));

  let hydrated = 0;
  for (const clip of pool.clips || []) {
    const dest = clip.local_path;
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    if (fs.existsSync(dest)) {
      const { sha256 } = await sha256FileStream(dest);
      if (sha256 === clip.capture_sha256) { hydrated += 1; continue; }
      await fsp.rm(dest, { force: true });
    }
    const asset = assetMap.get(path.basename(dest));
    if (!asset) throw new Error(`ERR_CACHE_ASSET_MISSING: ${path.basename(dest)}`);
    let lastErr;
    for (let attempt = 1; attempt <= 6; attempt += 1) {
      try {
        await downloadReleaseAssetResumable({
          assetApiUrl: asset.url,
          browserDownloadUrl: asset.browser_download_url,
          expectedSha256: clip.capture_sha256,
          expectedBytes: asset.size,
          destPath: dest,
          token: null
        });
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        const msg = String(err && err.message || err);
        if (!/403|429|rate limit/i.test(msg) || attempt === 6) throw err;
        await sleep(attempt * 15000);
      }
    }
    if (lastErr) throw lastErr;
    hydrated += 1;
  }
  return { hydrated, total: (pool.clips || []).length, release_tag: releaseTag };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { flags } = parseCliArgs(process.argv);
  const out = await hydratePoolFromRelease({
    poolPath: flags.pool || 'stream/pools/cc-verified-pool.json',
    releaseTag: flags.tag || 'cc-pool-cache-latest'
  });
  console.log(JSON.stringify({ ok: true, ...out }, null, 2));
}
