import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';

const MAX_RELEASE_ASSET_BYTES = 1610612736;

export async function sha256FileStream(filePath) {
  const hash = crypto.createHash('sha256');
  let bytes = 0;
  await new Promise((resolve, reject) => {
    const rs = fs.createReadStream(filePath, { highWaterMark: 4 * 1024 * 1024 });
    rs.on('data', (chunk) => {
      bytes += chunk.length;
      hash.update(chunk);
    });
    rs.on('error', reject);
    rs.on('end', resolve);
  });
  return { sha256: hash.digest('hex'), bytes };
}

export async function ensureGitHubRelease({ owner, repo, tag, token, apiBase = 'https://api.github.com' }) {
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'codered-video-superagent/2.0'
  };
  const byTag = await fetch(`${apiBase}/repos/${owner}/${repo}/releases/tags/${encodeURIComponent(tag)}`, { headers });
  if (byTag.ok) return byTag.json();
  const create = await fetch(`${apiBase}/repos/${owner}/${repo}/releases`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ tag_name: tag, name: tag, draft: false, prerelease: false })
  });
  if (!create.ok) throw new Error(`ERR_GH_RELEASE_CREATE_${create.status}: ${await create.text()}`);
  return create.json();
}

export async function uploadReleaseAssetStream({ owner, repo, releaseId, filePath, assetName, token, uploadBase = 'https://uploads.github.com' }) {
  const st = await fsp.stat(filePath);
  if (st.size <= 0 || st.size > MAX_RELEASE_ASSET_BYTES) {
    throw new Error(`ERR_RELEASE_ASSET_SIZE_OUT_OF_BOUNDS: ${st.size}`);
  }
  const { sha256 } = await sha256FileStream(filePath);
  const url = `${uploadBase}/repos/${owner}/${repo}/releases/${releaseId}/assets?name=${encodeURIComponent(assetName)}`;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const rs = fs.createReadStream(filePath, { highWaterMark: 2 * 1024 * 1024 });
    const res = await fetch(url, {
      method: 'POST',
      duplex: 'half',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(st.size),
        'User-Agent': 'codered-video-superagent/2.0'
      },
      body: Readable.toWeb(rs)
    });
    if (res.ok) {
      const asset = await res.json();
      if (Number(asset.size) !== st.size) throw new Error(`ERR_ASSET_SIZE_MISMATCH: ${asset.size} !== ${st.size}`);
      return { asset_id: asset.id, name: asset.name, size: asset.size, sha256, browser_download_url: asset.browser_download_url, api_url: asset.url };
    }
    if (res.status < 500 && res.status !== 429) throw new Error(`ERR_GH_ASSET_UPLOAD_${res.status}: ${await res.text()}`);
    await new Promise((r) => setTimeout(r, Math.min(30000, 1500 * (2 ** attempt))));
  }
  throw new Error('ERR_GH_ASSET_UPLOAD_EXHAUSTED');
}

async function openAssetStream({ assetApiUrl, browserDownloadUrl, token, start }) {
  // Resolve GitHub API 302 presigned CDN redirect WITHOUT forwarding Authorization header to objects.githubusercontent.com
  const apiHeaders = {
    Accept: 'application/octet-stream',
    'User-Agent': 'codered-video-superagent/2.0'
  };
  if (token && assetApiUrl.includes('api.github.com')) apiHeaders.Authorization = `Bearer ${token}`;
  if (!token && browserDownloadUrl) {
    const pubHeaders = { 'User-Agent': 'codered-video-superagent/2.0' };
    if (start > 0) pubHeaders.Range = `bytes=${start}-`;
    return fetch(browserDownloadUrl, { headers: pubHeaders, redirect: 'follow' });
  }
  const probe = await fetch(assetApiUrl, { headers: apiHeaders, redirect: 'manual' });
  if (probe.status >= 300 && probe.status < 400) {
    const signedUrl = probe.headers.get('location');
    if (!signedUrl) throw new Error('ERR_ASSET_REDIRECT_NO_LOCATION');
    const cdnHeaders = { 'User-Agent': 'codered-video-superagent/2.0' };
    if (start > 0) cdnHeaders.Range = `bytes=${start}-`;
    return fetch(signedUrl, { headers: cdnHeaders, redirect: 'follow' });
  }
  if (start > 0 && probe.ok) {
    const directHeaders = { ...apiHeaders, Range: `bytes=${start}-` };
    return fetch(assetApiUrl, { headers: directHeaders, redirect: 'follow' });
  }
  return probe;
}

export async function downloadReleaseAssetResumable({ assetApiUrl, browserDownloadUrl = null, expectedSha256, expectedBytes, destPath, token }) {
  await fsp.mkdir(path.dirname(destPath), { recursive: true });
  const partPath = `${destPath}.part`;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    let start = 0;
    try { start = (await fsp.stat(partPath)).size; } catch { start = 0; }
    if (expectedBytes && start === expectedBytes) break;
    const res = await openAssetStream({ assetApiUrl, browserDownloadUrl, token, start });
    if (!res.ok && res.status !== 206) {
      if (res.status === 416) { await fsp.rm(partPath, { force: true }); continue; }
      if (res.status < 500 && res.status !== 429) throw new Error(`ERR_ASSET_DOWNLOAD_${res.status}`);
      await new Promise((r) => setTimeout(r, Math.min(30000, 1000 * (2 ** attempt))));
      continue;
    }
    const ws = fs.createWriteStream(partPath, { flags: res.status === 206 ? 'a' : 'w' });
    try {
      for await (const chunk of res.body) {
        if (!ws.write(chunk)) await new Promise((r) => ws.once('drain', r));
      }
      await new Promise((r, rej) => ws.end((e) => (e ? rej(e) : r())));
    } catch {
      ws.destroy();
      await new Promise((r) => setTimeout(r, Math.min(30000, 1000 * (2 ** attempt))));
      continue;
    }
    const { bytes } = await sha256FileStream(partPath);
    if (!expectedBytes || bytes === expectedBytes) break;
  }
  const verified = await sha256FileStream(partPath);
  if (expectedBytes && verified.bytes !== expectedBytes) throw new Error(`ERR_DOWNLOAD_SIZE_MISMATCH: ${verified.bytes} !== ${expectedBytes}`);
  if (expectedSha256 && verified.sha256 !== expectedSha256) throw new Error(`ERR_DOWNLOAD_SHA_MISMATCH: ${verified.sha256} !== ${expectedSha256}`);
  await fsp.rename(partPath, destPath);
  return verified;
}

export async function stageEpisodeToGitHubRelease({ episodeId, mediaDir = `tmp/${episodeId}`, runDir = `os/state/runs/${episodeId}` }) {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) throw new Error('ERR_MISSING_GH_TOKEN');
  const [owner, repo] = (process.env.GITHUB_REPOSITORY || 'codered-dot/income-engine').split('/');
  const tag = `media-${episodeId}`;
  const release = await ensureGitHubRelease({ owner, repo, tag, token });
  const filesToStage = [
    ['short', path.join(mediaDir, 'short.mp4'), `${episodeId}-short.mp4`],
    ['long', path.join(mediaDir, 'long.mp4'), `${episodeId}-long.mp4`]
  ];
  const staged = { episode_id: episodeId, release_tag: tag, release_id: release.id, short: null, long: null, thumbnails: {} };
  const sums = [];
  for (const [key, fp, name] of filesToStage) {
    const res = await uploadReleaseAssetStream({ owner, repo, releaseId: release.id, filePath: fp, assetName: name, token });
    staged[key] = res;
    sums.push(`${res.sha256}  ${name}`);
  }
  for (const p of ['youtube_shorts', 'youtube_long', 'tiktok', 'rumble', 'odysee', 'dailymotion']) {
    const tp = path.join(mediaDir, `thumb-${p}.jpg`);
    try {
      await fsp.access(tp);
      const name = `${episodeId}-thumb-${p}.jpg`;
      const res = await uploadReleaseAssetStream({ owner, repo, releaseId: release.id, filePath: tp, assetName: name, token });
      staged.thumbnails[p] = res;
      sums.push(`${res.sha256}  ${name}`);
    } catch {}
  }
  const sumsPath = path.join(mediaDir, 'SHA256SUMS.txt');
  await fsp.writeFile(sumsPath, sums.join('\n') + '\n', 'utf8');
  staged.checksums = await uploadReleaseAssetStream({ owner, repo, releaseId: release.id, filePath: sumsPath, assetName: `${episodeId}-SHA256SUMS.txt`, token });
  await fsp.mkdir(runDir, { recursive: true });
  await fsp.writeFile(path.join(runDir, '06-release-assets.json'), JSON.stringify(staged, null, 2) + '\n', 'utf8');
  return staged;
}

function parseReleaseCli(argv) {
  const out = {};
  for (const a of argv.slice(2)) {
    if (a.startsWith('--')) {
      const [k, ...v] = a.slice(2).split('=');
      out[k] = v.length ? v.join('=') : true;
    }
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = parseReleaseCli(process.argv);
  if (args['stage-episode']) {
    const out = await stageEpisodeToGitHubRelease({
      episodeId: String(args['stage-episode']),
      mediaDir: args['media-dir'] || `tmp/${args['stage-episode']}`,
      runDir: args['run-dir'] || `os/state/runs/${args['stage-episode']}`
    });
    console.log(JSON.stringify(out, null, 2));
  } else {
    console.error('Usage: node lib/media/release-store.mjs --stage-episode=<EP_ID>');
    process.exit(1);
  }
}
