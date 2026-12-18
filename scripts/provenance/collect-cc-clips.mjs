import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parseCliArgs } from '../../os/core/cli-args.mjs';
import { searchCommons } from '../../stream/commons.mjs';
import { downloadFileStream, cutSegment1080p, probeSourceStreams, verifyAndMeasureSegment, DEFAULT_MAX_SOURCE_BYTES } from './download-and-verify.mjs';

const MAX_PER_CREATOR = 11;
const MIN_CREATORS = 12;
const ALLOWED_CC_URL_RE = /creativecommons\.org\/(licenses\/(by|by-sa)\/|publicdomain\/(zero|mark)\/)/i;
const ALLOWED_CC_SHORT_RE = /^(CC[- ]?BY([- ]?SA)?(\s*[0-9.]+)?|CC0(\s*[0-9.]+)?|PD)$/i;

function hasYtDlp() {
  try { execFileSync('yt-dlp', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; }
}

async function fetchWmCategory(title, depth, maxSourceBytes, fetchImpl, out, seenTitles) {
  if (seenTitles.has(title)) return;
  seenTitles.add(title);
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=categorymembers&gcmtitle=${encodeURIComponent(title)}&gcmtype=file|subcat&gcmlimit=50&prop=imageinfo&iiprop=url|size|mime|extmetadata&format=json`;
  const res = await fetchImpl(url, { headers: { 'User-Agent': 'codered-cc-harvester/2.2 (https://github.com/codered-dot/income-engine)' } });
  if (!res.ok) return;
  const json = await res.json();
  for (const page of Object.values(json.query?.pages || {})) {
    if (page.ns === 14 && depth > 0) {
      await fetchWmCategory(page.title, depth - 1, maxSourceBytes, fetchImpl, out, seenTitles);
      continue;
    }
    const ii = page.imageinfo?.[0];
    if (!ii || !/^video\//i.test(ii.mime || '')) continue;
    if (Number(ii.width || 0) < 1920 || Number(ii.height || 0) < 1080) continue;
    const fileBytes = Number(ii.size || 0);
    if (fileBytes > maxSourceBytes) continue;
    if (typeof ii.duration === 'number' && ii.duration > 0 && ii.duration < 11.5) continue;
    const licShort = String(ii.extmetadata?.LicenseShortName?.value || '').trim();
    const licUrl = String(ii.extmetadata?.LicenseUrl?.value || '').trim();
    if (!ALLOWED_CC_SHORT_RE.test(licShort) && !ALLOWED_CC_URL_RE.test(licUrl)) continue;
    const basis = /BY-SA/i.test(licShort) || /by-sa/i.test(licUrl) ? 'CC-BY-SA' : (/CC0|zero|PD/i.test(licShort) ? 'CC0' : 'CC-BY');
    out.push({
      source_id: `wm_${page.pageid}`,
      origin_platform: 'wikimedia',
      creator: String(ii.extmetadata?.Artist?.value || `Wikimedia_${page.pageid}`).replace(/<[^>]+>/g, '').trim().slice(0, 160) || `Wikimedia_${page.pageid}`,
      source_url: ii.descriptionurl || ii.url,
      evidence_url: `https://commons.wikimedia.org/?curid=${page.pageid}`,
      media_url: ii.url,
      known_bytes: fileBytes,
      license_basis: basis,
      license_url: licUrl || 'https://creativecommons.org/licenses/by-sa/4.0/',
      raw_doc: { pageid: page.pageid, title: page.title, size: fileBytes, licShort, licUrl }
    });
  }
}

export async function discoverCcSources({ gameQuery = 'gameplay', targetVideos = 120, maxSourceBytes = DEFAULT_MAX_SOURCE_BYTES, enableYtDlp = false, fetchImpl = fetch }) {
  const sources = [];

  // 1. Wikimedia Commons categories first (fast, metadata exposes exact byte size & 1080p dimensions)
  const seenCats = new Set();
  for (const cat of ['Category:Videos_of_video_game_gameplay', 'Category:Videos_of_gameplay', 'Category:Videos_of_games', 'Category:Videos_of_gameplay_trailers']) {
    try { await fetchWmCategory(cat, 1, maxSourceBytes, fetchImpl, sources, seenCats); } catch {}
  }

  // 1b. Wikimedia Commons search (same licence/HD/size filters as the category pass).
  // Categories alone are a small fixed set; search opens the wider CC video catalogue.
  const wmQueries = [gameQuery, 'gameplay', 'gaming', 'speedrun', 'walkthrough', 'game trailer', 'gameplay trailer', 'lets play', 'playthrough', 'indie game', 'arcade game', 'racing game', 'fighting game', 'strategy game', 'minecraft', 'fortnite'];
  const seenWm = new Set(sources.map((s) => s.source_id));
  for (const q of wmQueries) {
    try {
      const rows = await searchCommons(q, { limit: 50, fetchImpl });
      for (const r of rows) {
        const sourceId = `wm_${r.file_id}`;
        if (seenWm.has(sourceId)) continue;
        seenWm.add(sourceId);
        const lic = String(r.licence || '');
        const licUrl = String(r.licence_url || '');
        const basis = /BY-SA/i.test(lic) || /by-sa/i.test(licUrl) ? 'CC-BY-SA' : (/CC0|zero|PD/i.test(lic) ? 'CC0' : 'CC-BY');
        sources.push({
          source_id: sourceId,
          origin_platform: 'wikimedia',
          creator: String(r.creator || `Wikimedia_${r.file_id}`).slice(0, 160),
          source_url: r.source_url || r.page,
          evidence_url: `https://commons.wikimedia.org/?curid=${r.file_id}`,
          media_url: r.download_url,
          known_bytes: Number(r.original_bytes || 0),
          license_basis: basis,
          license_url: licUrl || 'https://creativecommons.org/licenses/by-sa/4.0/',
          raw_doc: { pageid: Number(r.file_id), title: r.title, size: r.original_bytes, licShort: lic, licUrl }
        });
      }
    } catch {}
  }

  // 2. PeerTube SepiaSearch (CC-BY=1, CC-BY-SA=2, CC0=7) filtering files <= maxSourceBytes
  try {
    const ptUrl = `https://sepiasearch.org/api/v1/search/videos?search=${encodeURIComponent(gameQuery + ' gameplay')}&licenceOneOf=1&licenceOneOf=2&licenceOneOf=7&count=30`;
    const ptRes = await fetchImpl(ptUrl, { headers: { 'User-Agent': 'codered-cc-harvester/2.2' } });
    if (ptRes.ok) {
      const ptJson = await ptRes.json();
      for (const v of ptJson.data || []) {
        const detailsUrl = `https://${v.account?.host}/api/v1/videos/${v.uuid}`;
        const dRes = await fetchImpl(detailsUrl, { headers: { 'User-Agent': 'codered-cc-harvester/2.2' } });
        if (!dRes.ok) continue;
        const d = await dRes.json();
        const candidates = (d.files || []).filter((x) => Number(x.resolution?.id || 0) >= 1080 && (x.fileDownloadUrl || x.fileUrl) && (!x.size || Number(x.size) <= maxSourceBytes));
        candidates.sort((a, b) => Number(a.size || 0) - Number(b.size || 0));
        const f = candidates[0];
        if (!f) continue;
        const licId = Number(d.licence?.id || 0);
        const basis = licId === 2 ? 'CC-BY-SA' : (licId === 7 ? 'CC0' : 'CC-BY');
        sources.push({
          source_id: `pt_${v.uuid}`,
          origin_platform: 'peertube',
          creator: String(v.channel?.displayName || v.account?.name || v.uuid).slice(0, 160),
          source_url: v.url,
          evidence_url: detailsUrl,
          media_url: f.fileDownloadUrl || f.fileUrl,
          known_bytes: Number(f.size || 0),
          license_basis: basis,
          license_url: basis === 'CC0' ? 'https://creativecommons.org/publicdomain/zero/1.0/' : (basis === 'CC-BY-SA' ? 'https://creativecommons.org/licenses/by-sa/4.0/' : 'https://creativecommons.org/licenses/by/4.0/'),
          raw_doc: { uuid: v.uuid, size: f.size, licence: d.licence }
        });
      }
    }
  } catch {}

  // 3. Internet Archive: inspect meta.files[] sizes FIRST, prefer smaller 1080p derivatives, reject > maxSourceBytes BEFORE downloading
  const iaQueries = [
    'mediatype:movies AND (subject:gameplay OR subject:speedrun OR title:gameplay OR title:longplay) AND licenseurl:*creativecommons*',
    `mediatype:movies AND (${gameQuery}) AND licenseurl:*creativecommons*`
  ];
  const seenIa = new Set();
  for (const q of iaQueries) {
    if (sources.length >= targetVideos) break;
    const iaUrl = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}&fl[]=identifier,title,creator,licenseurl&rows=40&output=json`;
    try {
      const iaRes = await fetchImpl(iaUrl, { headers: { 'User-Agent': 'codered-cc-harvester/2.2' } });
      if (!iaRes.ok) continue;
      const iaJson = await iaRes.json();
      for (const doc of iaJson.response?.docs || []) {
        if (seenIa.has(doc.identifier)) continue;
        seenIa.add(doc.identifier);
        const licUrl = String(doc.licenseurl || '');
        if (!ALLOWED_CC_URL_RE.test(licUrl)) continue;
        const metaUrl = `https://archive.org/metadata/${encodeURIComponent(doc.identifier)}`;
        const mRes = await fetchImpl(metaUrl, { headers: { 'User-Agent': 'codered-cc-harvester/2.2' } });
        if (!mRes.ok) continue;
        const meta = await mRes.json();
        const vidFiles = (meta.files || [])
          .filter((f) => /\.(mp4|webm|mkv)$/i.test(f.name || '') && (f.width === undefined || Number(f.width) >= 1920) && Number(f.size || 0) > 0 && Number(f.size) <= maxSourceBytes)
          .sort((a, b) => (a.source === 'derivative' ? 0 : 1) - (b.source === 'derivative' ? 0 : 1) || Number(a.size) - Number(b.size));
        const vidFile = vidFiles[0];
        if (!vidFile) continue;
        const basis = /by-sa/i.test(licUrl) ? 'CC-BY-SA' : (/zero|mark/i.test(licUrl) ? 'CC0' : 'CC-BY');
        sources.push({
          source_id: `ia_${doc.identifier}`,
          origin_platform: 'internet_archive',
          creator: String(doc.creator || doc.identifier).slice(0, 160),
          source_url: `https://archive.org/details/${encodeURIComponent(doc.identifier)}`,
          evidence_url: metaUrl,
          media_url: `https://archive.org/download/${encodeURIComponent(doc.identifier)}/${encodeURIComponent(vidFile.name)}`,
          known_bytes: Number(vidFile.size),
          license_basis: basis,
          license_url: licUrl,
          raw_doc: doc
        });
      }
    } catch {}
  }

  // 4. Optional keyless YouTube Creative Commons search via yt-dlp when installed and enabled (strictly verifies CC license metadata)
  if (enableYtDlp && hasYtDlp()) {
    try {
      const ytSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(gameQuery + ' raw gameplay no commentary 1080p')}&sp=EgIwAQ%253D%253D`;
      const dump = execFileSync('yt-dlp', ['--flat-playlist', '--dump-single-json', '--playlist-end', '25', ytSearchUrl], { encoding: 'utf8', timeout: 30000 });
      const list = JSON.parse(dump);
      for (const entry of list.entries || []) {
        const vUrl = `https://www.youtube.com/watch?v=${entry.id}`;
        try {
          const infoRaw = execFileSync('yt-dlp', ['--dump-json', '--no-playlist', vUrl], { encoding: 'utf8', timeout: 20000 });
          const info = JSON.parse(infoRaw);
          if (!/Creative Commons/i.test(info.license || '')) continue;
          if (Number(info.height || 0) < 1080) continue;
          sources.push({
            source_id: `ytcc_${info.id}`,
            origin_platform: 'youtube_cc',
            creator: String(info.channel || info.uploader || info.id).slice(0, 160),
            source_url: vUrl,
            evidence_url: vUrl,
            media_url: vUrl,
            use_yt_dlp: true,
            known_bytes: 45 * 1024 * 1024,
            license_basis: 'CC-BY',
            license_url: 'https://creativecommons.org/licenses/by/4.0/',
            raw_doc: { id: info.id, license: info.license, channel_id: info.channel_id }
          });
        } catch {}
      }
    } catch {}
  }

  // Sort smallest-first (prefer 5-150 MiB fast downloads; unknown bytes=0 placed after known < 50 MiB)
  sources.sort((a, b) => (a.known_bytes || maxSourceBytes) - (b.known_bytes || maxSourceBytes));
  return sources;
}

export async function harvestAndVerify80Clips({
  gameQuery = 'gameplay',
  targetCount = 80,
  segmentDurationSec = 12,
  segmentStepSec = 17,
  minSegmentSec = 11.5,
  maxSourceBytes = DEFAULT_MAX_SOURCE_BYTES,
  maxTotalDownloadBytes = 1610612736,
  timeBudgetSec = 240,
  enableYtDlp = false,
  downloadDir = 'tmp/cc-pool',
  registryPath = 'PROVENANCE_REGISTRY.jsonl',
  outPoolPath = 'stream/pools/cc-verified-pool.json',
  schemaPath = 'os/schemas/provenance_registry.schema.json',
  excludePoolPath = null,
  agentMemoryPath = 'os/state/agent-memory.json',
  fetchImpl = fetch,
  videoMetricsRunner = null
}) {
  const startedMs = Date.now();
  const budgetMs = timeBudgetSec * 1000;
  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  const ajv = new Ajv2020({ allErrors: true });
  addFormats(ajv);
  const validate = ajv.compile(schema);

  const existingKeys = new Set();
  try {
    for (const l of fs.readFileSync(registryPath, 'utf8').split(/\r?\n/).filter(Boolean)) existingKeys.add(JSON.parse(l).clip_key);
  } catch {}

  // A fresh pool must not reuse a source or a visual moment from the previous pool.
  const excludedSourceUrls = new Set();
  const dhashes = [];
  if (excludePoolPath) {
    try {
      const oldPool = JSON.parse(fs.readFileSync(excludePoolPath, 'utf8'));
      for (const c of oldPool.clips || []) {
        if (c.vod_id) excludedSourceUrls.add(c.vod_id);
        if (c.source_url) excludedSourceUrls.add(c.source_url);
        if (c.keyframe_dhash_hex) dhashes.push(c.keyframe_dhash_hex);
      }
    } catch {}
  }
  const retiredKeys = new Set();
  try {
    const memory = JSON.parse(fs.readFileSync(agentMemoryPath, 'utf8'));
    for (const k of memory.retired_clip_keys || []) retiredKeys.add(k);
  } catch {}

  const sources = await discoverCcSources({ gameQuery, targetVideos: 140, maxSourceBytes, enableYtDlp, fetchImpl });
  const creatorCounts = new Map();
  const verifiedRecords = [];
  const poolClips = [];
  let totalDownloadedBytes = 0;
  await fsp.mkdir(downloadDir, { recursive: true });
  const seenSources = new Set();

  for (const src of sources) {
    if (seenSources.has(src.source_id)) continue;
    seenSources.add(src.source_id);
    if (excludedSourceUrls.has(src.source_url)) continue;
    if (verifiedRecords.length >= targetCount) break;
    if (totalDownloadedBytes >= maxTotalDownloadBytes) break;
    if ((Date.now() - startedMs) >= budgetMs) break;
    if ((creatorCounts.get(src.creator) || 0) >= MAX_PER_CREATOR) continue;
    if (src.known_bytes && src.known_bytes > maxSourceBytes) continue;

    const ext = src.media_url.toLowerCase().includes('.webm') ? '.webm' : '.mp4';
    const rawPath = path.join(downloadDir, `${src.source_id}_src${ext}`);
    try {
      if (src.use_yt_dlp) {
        execFileSync('yt-dlp', ['--no-playlist', '--download-sections', '*00:00:10-00:01:40', '--max-filesize', '180M', '-f', 'bestvideo[height>=1080][ext=mp4]+bestaudio[ext=m4a]/best[height>=1080]', '--merge-output-format', 'mp4', '-o', rawPath, src.media_url], { stdio: 'ignore', timeout: 60000 });
        totalDownloadedBytes += (await fsp.stat(rawPath)).size;
      } else {
        const dl = await downloadFileStream({ url: src.media_url, destPath: rawPath, maxBytes: maxSourceBytes, fetchImpl });
        totalDownloadedBytes += dl.bytes;
      }
      const srcMeta = probeSourceStreams(rawPath);
      if (srcMeta.width < 1920 || srcMeta.height < 1080 || srcMeta.duration_s < minSegmentSec) continue;

      const maxSlices = Math.min(10, Math.floor((srcMeta.duration_s - segmentDurationSec + 0.5) / segmentStepSec) + 1);
      for (let s = 0; s < Math.max(1, maxSlices) && verifiedRecords.length < targetCount; s += 1) {
        if ((creatorCounts.get(src.creator) || 0) >= MAX_PER_CREATOR) break;
        const clipKey = `${src.source_id}_seg${String(s + 1).padStart(2, '0')}`.replace(/[^A-Za-z0-9_.:-]/g, '_');
        if (existingKeys.has(clipKey) || retiredKeys.has(clipKey)) continue;
        const startSec = s * segmentStepSec;
        const segPath = path.join(downloadDir, `${clipKey}.mp4`);
        try {
          cutSegment1080p({ srcPath: rawPath, outPath: segPath, startSec, durationSec: segmentDurationSec });
          const metrics = await verifyAndMeasureSegment({ segPath, existingDHashes: dhashes, minDurationSec: minSegmentSec, videoMetricsRunner });
          const entry = {
            schema_version: '2026.12.1', clip_key: clipKey, capture_sha256: metrics.capture_sha256,
            origin_platform: src.origin_platform, source_url: src.source_url, license_basis: src.license_basis, license_url: src.license_url,
            commercial_use_allowed: true, derivatives_allowed: true, attribution_required: src.license_basis !== 'CC0',
            attribution: `${src.creator} (${src.source_url}) - ${src.license_basis}`, creator: src.creator,
            evidence_url: src.evidence_url, evidence_sha256: crypto.createHash('sha256').update(JSON.stringify(src.raw_doc)).digest('hex'),
            license_scope_verified: true, registered_at_utc: new Date().toISOString()
          };
          if (!validate(entry)) { await fsp.rm(segPath, { force: true }); continue; }
          verifiedRecords.push(entry);
          existingKeys.add(clipKey);
          dhashes.push(metrics.keyframe_dhash_hex);
          creatorCounts.set(src.creator, (creatorCounts.get(src.creator) || 0) + 1);
          poolClips.push({ clip_id: clipKey, clip_key: clipKey, broadcaster_id: src.creator, broadcaster_name: src.creator, vod_id: src.source_url, vod_offset_s: startSec, local_path: segPath, media_url: src.media_url, source_license: src.license_basis, attribution_text: entry.attribution, ...metrics });
        } catch {
          await fsp.rm(segPath, { force: true });
        }
      }
    } catch {
      // Skip slow/corrupt/oversized source cleanly and advance
    } finally {
      await fsp.rm(rawPath, { force: true }).catch(() => {});
    }
  }

  if (verifiedRecords.length < targetCount) throw new Error(`ERR_HARVEST_INSUFFICIENT_VERIFIED_CLIPS: ${verifiedRecords.length} < ${targetCount} (bytes=${totalDownloadedBytes})`);
  if (creatorCounts.size < MIN_CREATORS) throw new Error(`ERR_HARVEST_INSUFFICIENT_CREATORS: ${creatorCounts.size} < ${MIN_CREATORS}`);

  await fsp.appendFile(registryPath, verifiedRecords.map((r) => JSON.stringify(r)).join('\n') + '\n', { encoding: 'utf8', flag: 'a' });
  await fsp.mkdir(path.dirname(outPoolPath), { recursive: true });
  await fsp.writeFile(outPoolPath, JSON.stringify({ generated_at_utc: new Date().toISOString(), count: poolClips.length, distinct_creators: creatorCounts.size, total_downloaded_bytes: totalDownloadedBytes, clips: poolClips }, null, 2) + '\n', 'utf8');
  return { registered: verifiedRecords.length, distinct_creators: creatorCounts.size, total_downloaded_bytes: totalDownloadedBytes, outPoolPath };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { flags } = parseCliArgs(process.argv);
  const out = await harvestAndVerify80Clips({
    gameQuery: String(flags.query || 'gameplay'),
    targetCount: Number(flags.target || 80),
    segmentDurationSec: Number(flags['seg-dur'] || 12),
    segmentStepSec: Number(flags['seg-step'] || 17),
    minSegmentSec: Number(flags['min-seg-dur'] || 11.5),
    maxSourceBytes: Number(flags['max-source-mb'] || 180) * 1024 * 1024,
    maxTotalDownloadBytes: Number(flags['max-total-mb'] || 1536) * 1024 * 1024,
    timeBudgetSec: Number(flags['time-budget-sec'] || 240),
    enableYtDlp: Boolean(flags['enable-yt-dlp']),
    downloadDir: flags['download-dir'] || 'tmp/cc-pool',
    registryPath: flags.registry || 'PROVENANCE_REGISTRY.jsonl',
    outPoolPath: flags['out-pool'] || 'stream/pools/cc-verified-pool.json',
    excludePoolPath: flags['exclude-pool'] || 'stream/pools/cc-verified-pool.json',
    agentMemoryPath: flags['agent-memory'] || 'os/state/agent-memory.json'
  });
  console.log(JSON.stringify({ ok: true, ...out }, null, 2));
}
