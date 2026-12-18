import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parseCliArgs } from '../../os/core/cli-args.mjs';
import { downloadFileStream, cutSegment1080p, verifyAndMeasureSegment } from './download-and-verify.mjs';

const MAX_PER_CREATOR = 11;
const MIN_CREATORS = 12;
const ALLOWED_CC_URL_RE = /creativecommons\.org\/(licenses\/(by|by-sa)\/|publicdomain\/(zero|mark)\/)/i;
const ALLOWED_CC_SHORT_RE = /^(CC[- ]?BY([- ]?SA)?(\s*[0-9.]+)?|CC0(\s*[0-9.]+)?|PD)$/i;

async function fetchWmCategory(title, depth, fetchImpl, out, seenTitles) {
  if (seenTitles.has(title)) return;
  seenTitles.add(title);
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=categorymembers&gcmtitle=${encodeURIComponent(title)}&gcmtype=file|subcat&gcmlimit=50&prop=imageinfo&iiprop=url|size|mime|extmetadata&format=json`;
  const res = await fetchImpl(url, { headers: { 'User-Agent': 'codered-cc-harvester/2.1 (https://github.com/codered-dot/income-engine)' } });
  if (!res.ok) return;
  const json = await res.json();
  for (const page of Object.values(json.query?.pages || {})) {
    if (page.ns === 14 && depth > 0) {
      await fetchWmCategory(page.title, depth - 1, fetchImpl, out, seenTitles);
      continue;
    }
    const ii = page.imageinfo?.[0];
    if (!ii || !/^video\//i.test(ii.mime || '')) continue;
    if (Number(ii.width || 0) < 1920 || Number(ii.height || 0) < 1080) continue;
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
      license_basis: basis,
      license_url: licUrl || 'https://creativecommons.org/licenses/by-sa/4.0/',
      raw_doc: { pageid: page.pageid, title: page.title, licShort, licUrl }
    });
  }
}

export async function discoverCcSources({ gameQuery = 'gameplay', targetVideos = 60, fetchImpl = fetch }) {
  const sources = [];
  // 1. Internet Archive Solr-safe query (no slashes inside wildcards; accept mp4/mkv/webm letting ffprobe enforce >=1080p)
  const iaQueries = [
    'mediatype:movies AND (subject:gameplay OR subject:speedrun OR title:gameplay OR title:longplay) AND licenseurl:*creativecommons*',
    `mediatype:movies AND (${gameQuery}) AND licenseurl:*creativecommons*`
  ];
  const seenIa = new Set();
  for (const q of iaQueries) {
    if (sources.length >= targetVideos) break;
    const iaUrl = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}&fl[]=identifier,title,creator,licenseurl&rows=45&output=json`;
    try {
      const iaRes = await fetchImpl(iaUrl, { headers: { 'User-Agent': 'codered-cc-harvester/2.1' } });
      if (!iaRes.ok) continue;
      const iaJson = await iaRes.json();
      for (const doc of iaJson.response?.docs || []) {
        if (seenIa.has(doc.identifier)) continue;
        seenIa.add(doc.identifier);
        const licUrl = String(doc.licenseurl || '');
        if (!ALLOWED_CC_URL_RE.test(licUrl)) continue;
        const metaUrl = `https://archive.org/metadata/${encodeURIComponent(doc.identifier)}`;
        const mRes = await fetchImpl(metaUrl, { headers: { 'User-Agent': 'codered-cc-harvester/2.1' } });
        if (!mRes.ok) continue;
        const meta = await mRes.json();
        const vidFile = (meta.files || []).find((f) => /\.(mp4|webm|mkv)$/i.test(f.name || '') && (f.width === undefined || Number(f.width) >= 1920));
        if (!vidFile) continue;
        const basis = /by-sa/i.test(licUrl) ? 'CC-BY-SA' : (/zero|mark/i.test(licUrl) ? 'CC0' : 'CC-BY');
        sources.push({
          source_id: `ia_${doc.identifier}`,
          origin_platform: 'internet_archive',
          creator: String(doc.creator || doc.identifier).slice(0, 160),
          source_url: `https://archive.org/details/${encodeURIComponent(doc.identifier)}`,
          evidence_url: metaUrl,
          media_url: `https://archive.org/download/${encodeURIComponent(doc.identifier)}/${encodeURIComponent(vidFile.name)}`,
          license_basis: basis,
          license_url: licUrl,
          raw_doc: doc
        });
      }
    } catch {}
  }

  // 2. Wikimedia Commons gameplay video categories + 1-level subcategories
  const seenCats = new Set();
  for (const cat of ['Category:Videos_of_video_game_gameplay', 'Category:Videos_of_gameplay', 'Category:Videos_of_games', 'Category:Videos_of_gameplay_trailers']) {
    try { await fetchWmCategory(cat, 1, fetchImpl, sources, seenCats); } catch {}
  }

  // 3. PeerTube Global Search (CC-BY=1, CC-BY-SA=2, CC0=7)
  try {
    const ptUrl = `https://sepiasearch.org/api/v1/search/videos?search=${encodeURIComponent(gameQuery + ' gameplay')}&licenceOneOf=1&licenceOneOf=2&licenceOneOf=7&count=30`;
    const ptRes = await fetchImpl(ptUrl, { headers: { 'User-Agent': 'codered-cc-harvester/2.1' } });
    if (ptRes.ok) {
      const ptJson = await ptRes.json();
      for (const v of ptJson.data || []) {
        const detailsUrl = `https://${v.account?.host}/api/v1/videos/${v.uuid}`;
        const dRes = await fetchImpl(detailsUrl, { headers: { 'User-Agent': 'codered-cc-harvester/2.1' } });
        if (!dRes.ok) continue;
        const d = await dRes.json();
        const f = (d.files || []).find((x) => Number(x.resolution?.id || 0) >= 1080 && (x.fileDownloadUrl || x.fileUrl));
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
          license_basis: basis,
          license_url: basis === 'CC0' ? 'https://creativecommons.org/publicdomain/zero/1.0/' : (basis === 'CC-BY-SA' ? 'https://creativecommons.org/licenses/by-sa/4.0/' : 'https://creativecommons.org/licenses/by/4.0/'),
          raw_doc: { uuid: v.uuid, licence: d.licence }
        });
      }
    }
  } catch {}

  return sources;
}

export async function harvestAndVerify80Clips({
  gameQuery = 'gameplay',
  targetCount = 80,
  segmentDurationSec = 12,
  segmentStepSec = 20,
  downloadDir = 'tmp/cc-pool',
  registryPath = 'PROVENANCE_REGISTRY.jsonl',
  outPoolPath = 'stream/pools/cc-verified-pool.json',
  schemaPath = 'os/schemas/provenance_registry.schema.json',
  fetchImpl = fetch,
  videoMetricsRunner = null
}) {
  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  const ajv = new Ajv2020({ allErrors: true });
  addFormats(ajv);
  const validate = ajv.compile(schema);

  const existingKeys = new Set();
  try {
    for (const l of fs.readFileSync(registryPath, 'utf8').split(/\r?\n/).filter(Boolean)) {
      existingKeys.add(JSON.parse(l).clip_key);
    }
  } catch {}

  const sources = await discoverCcSources({ gameQuery, targetVideos: 80, fetchImpl });
  const dhashes = [];
  const creatorCounts = new Map();
  const verifiedRecords = [];
  const poolClips = [];
  await fsp.mkdir(downloadDir, { recursive: true });

  for (const src of sources) {
    if (verifiedRecords.length >= targetCount) break;
    if ((creatorCounts.get(src.creator) || 0) >= MAX_PER_CREATOR) continue;
    const rawPath = path.join(downloadDir, `${src.source_id}_src.mp4`);
    try { await downloadFileStream({ url: src.media_url, destPath: rawPath, fetchImpl }); } catch { continue; }

    for (let s = 0; s < 10 && verifiedRecords.length < targetCount; s += 1) {
      if ((creatorCounts.get(src.creator) || 0) >= MAX_PER_CREATOR) break;
      const clipKey = `${src.source_id}_seg${String(s + 1).padStart(2, '0')}`.replace(/[^A-Za-z0-9_.:-]/g, '_');
      if (existingKeys.has(clipKey)) continue;
      const startSec = s * segmentStepSec;
      const segPath = path.join(downloadDir, `${clipKey}.mp4`);
      try {
        cutSegment1080p({ srcPath: rawPath, outPath: segPath, startSec, durationSec: segmentDurationSec });
        const metrics = await verifyAndMeasureSegment({ segPath, existingDHashes: dhashes, videoMetricsRunner });
        const entry = {
          schema_version: '2026.12.1', clip_key: clipKey, capture_sha256: metrics.capture_sha256,
          origin_platform: src.origin_platform, source_url: src.source_url, license_basis: src.license_basis, license_url: src.license_url,
          commercial_use_allowed: true, derivatives_allowed: true, attribution_required: src.license_basis !== 'CC0',
          attribution: `${src.creator} (${src.source_url}) - ${src.license_basis}`, creator: src.creator,
          evidence_url: src.evidence_url, evidence_sha256: crypto.createHash('sha256').update(JSON.stringify(src.raw_doc)).digest('hex'),
          license_scope_verified: true, registered_at_utc: new Date().toISOString()
        };
        if (!validate(entry)) continue;
        verifiedRecords.push(entry);
        existingKeys.add(clipKey);
        dhashes.push(metrics.keyframe_dhash_hex);
        creatorCounts.set(src.creator, (creatorCounts.get(src.creator) || 0) + 1);
        poolClips.push({ clip_id: clipKey, clip_key: clipKey, broadcaster_id: src.creator, broadcaster_name: src.creator, vod_id: src.source_url, vod_offset_s: startSec, local_path: segPath, source_license: src.license_basis, attribution_text: entry.attribution, ...metrics });
      } catch {
        await fsp.rm(segPath, { force: true });
        if (s === 0) break;
      }
    }
  }

  if (verifiedRecords.length < targetCount) throw new Error(`ERR_HARVEST_INSUFFICIENT_VERIFIED_CLIPS: ${verifiedRecords.length} < ${targetCount}`);
  if (creatorCounts.size < MIN_CREATORS) throw new Error(`ERR_HARVEST_INSUFFICIENT_CREATORS: ${creatorCounts.size} < ${MIN_CREATORS}`);

  await fsp.appendFile(registryPath, verifiedRecords.map((r) => JSON.stringify(r)).join('\n') + '\n', { encoding: 'utf8', flag: 'a' });
  await fsp.mkdir(path.dirname(outPoolPath), { recursive: true });
  await fsp.writeFile(outPoolPath, JSON.stringify({ generated_at_utc: new Date().toISOString(), count: poolClips.length, distinct_creators: creatorCounts.size, clips: poolClips }, null, 2) + '\n', 'utf8');
  return { registered: verifiedRecords.length, distinct_creators: creatorCounts.size, outPoolPath };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { flags } = parseCliArgs(process.argv);
  const out = await harvestAndVerify80Clips({
    gameQuery: String(flags.query || 'gameplay'),
    targetCount: Number(flags.target || 80),
    segmentDurationSec: Number(flags['seg-dur'] || 12),
    segmentStepSec: Number(flags['seg-step'] || 20),
    downloadDir: flags['download-dir'] || 'tmp/cc-pool',
    registryPath: flags.registry || 'PROVENANCE_REGISTRY.jsonl',
    outPoolPath: flags['out-pool'] || 'stream/pools/cc-verified-pool.json'
  });
  console.log(JSON.stringify({ ok: true, ...out }, null, 2));
}
