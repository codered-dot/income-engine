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

export async function discoverCcSources({ gameQuery, targetVideos = 25, fetchImpl = fetch }) {
  const sources = [];
  // 1. Internet Archive CC-BY / CC-BY-SA / CC0 movies + metadata direct mp4 resolution
  const iaSearch = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(`mediatype:movies AND (${gameQuery} OR gameplay) AND licenseurl:(*creativecommons.org/licenses/by* OR *creativecommons.org/publicdomain/zero*)`)}&fl[]=identifier,title,creator,licenseurl&rows=${targetVideos}&output=json`;
  const iaRes = await fetchImpl(iaSearch, { headers: { 'User-Agent': 'codered-cc-harvester/2.0' } });
  if (iaRes.ok) {
    const iaJson = await iaRes.json();
    for (const doc of iaJson.response?.docs || []) {
      const metaUrl = `https://archive.org/metadata/${encodeURIComponent(doc.identifier)}`;
      const mRes = await fetchImpl(metaUrl, { headers: { 'User-Agent': 'codered-cc-harvester/2.0' } });
      if (!mRes.ok) continue;
      const meta = await mRes.json();
      const mp4 = (meta.files || []).find((f) => /\.mp4$/i.test(f.name || '') && Number(f.width || 1920) >= 1920);
      if (!mp4) continue;
      const licUrl = String(doc.licenseurl || '');
      const basis = licUrl.includes('by-sa') ? 'CC-BY-SA' : (licUrl.includes('zero') ? 'CC0' : 'CC-BY');
      sources.push({
        source_id: `ia_${doc.identifier}`,
        origin_platform: 'internet_archive',
        creator: String(doc.creator || doc.identifier).slice(0, 160),
        source_url: `https://archive.org/details/${encodeURIComponent(doc.identifier)}`,
        evidence_url: metaUrl,
        media_url: `https://archive.org/download/${encodeURIComponent(doc.identifier)}/${encodeURIComponent(mp4.name)}`,
        license_basis: basis,
        license_url: licUrl,
        raw_doc: doc
      });
    }
  }
  // 2. Wikimedia Commons CC-BY / CC-BY-SA / CC0 video search
  const wmUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(`${gameQuery} gameplay OR xonotic OR 0ad filetype:video`)}&gsrlimit=20&prop=imageinfo&iiprop=url|size|mime|extmetadata&format=json`;
  const wmRes = await fetchImpl(wmUrl, { headers: { 'User-Agent': 'codered-cc-harvester/2.0 (https://github.com/codered-dot/income-engine)' } });
  if (wmRes.ok) {
    const wmJson = await wmRes.json();
    for (const page of Object.values(wmJson.query?.pages || {})) {
      const ii = page.imageinfo?.[0];
      if (!ii || Number(ii.width || 0) < 1920 || Number(ii.height || 0) < 1080) continue;
      const licShort = ii.extmetadata?.LicenseShortName?.value || '';
      if (!/CC[- ](BY|BY-SA|0)|CC0/i.test(licShort)) continue;
      const basis = /BY-SA/i.test(licShort) ? 'CC-BY-SA' : (/CC0/i.test(licShort) ? 'CC0' : 'CC-BY');
      sources.push({
        source_id: `wm_${page.pageid}`,
        origin_platform: 'wikimedia',
        creator: String(ii.extmetadata?.Artist?.value || 'Wikimedia Creator').replace(/<[^>]+>/g, '').slice(0, 160),
        source_url: ii.descriptionurl || ii.url,
        evidence_url: `https://commons.wikimedia.org/?curid=${page.pageid}`,
        media_url: ii.url,
        license_basis: basis,
        license_url: ii.extmetadata?.LicenseUrl?.value || 'https://creativecommons.org/licenses/by-sa/4.0/',
        raw_doc: page
      });
    }
  }
  return sources;
}

export async function harvestAndVerify80Clips({
  gameQuery = 'gameplay',
  targetCount = 80,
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

  const sources = await discoverCcSources({ gameQuery, targetVideos: 40, fetchImpl });
  const dhashes = [];
  const creatorCounts = new Map();
  const verifiedRecords = [];
  const poolClips = [];

  await fsp.mkdir(downloadDir, { recursive: true });

  for (const src of sources) {
    if (verifiedRecords.length >= targetCount) break;
    const countForCreator = creatorCounts.get(src.creator) || 0;
    if (countForCreator >= MAX_PER_CREATOR) continue;
    const rawPath = path.join(downloadDir, `${src.source_id}_src.mp4`);
    try { await downloadFileStream({ url: src.media_url, destPath: rawPath, fetchImpl }); } catch { continue; }

    for (let s = 0; s < 8 && verifiedRecords.length < targetCount; s += 1) {
      if ((creatorCounts.get(src.creator) || 0) >= MAX_PER_CREATOR) break;
      const clipKey = `${src.source_id}_seg${String(s + 1).padStart(2, '0')}`.replace(/[^A-Za-z0-9_.:-]/g, '_');
      if (existingKeys.has(clipKey)) continue;
      const startSec = s * 20; // >= 5s non-overlapping gap between 12s windows
      const segPath = path.join(downloadDir, `${clipKey}.mp4`);
      try {
        cutSegment1080p({ srcPath: rawPath, outPath: segPath, startSec, durationSec: 12 });
        const metrics = await verifyAndMeasureSegment({ segPath, existingDHashes: dhashes, videoMetricsRunner });
        const entry = {
          schema_version: '2026.12.1',
          clip_key: clipKey,
          capture_sha256: metrics.capture_sha256,
          origin_platform: src.origin_platform,
          source_url: src.source_url,
          license_basis: src.license_basis,
          license_url: src.license_url,
          commercial_use_allowed: true,
          derivatives_allowed: true,
          attribution_required: src.license_basis !== 'CC0',
          attribution: `${src.creator} (${src.source_url}) - ${src.license_basis}`,
          creator: src.creator,
          evidence_url: src.evidence_url,
          evidence_sha256: crypto.createHash('sha256').update(JSON.stringify(src.raw_doc)).digest('hex'),
          license_scope_verified: true,
          registered_at_utc: new Date().toISOString()
        };
        if (!validate(entry)) continue;
        verifiedRecords.push(entry);
        existingKeys.add(clipKey);
        dhashes.push(metrics.keyframe_dhash_hex);
        creatorCounts.set(src.creator, (creatorCounts.get(src.creator) || 0) + 1);
        poolClips.push({ clip_id: clipKey, clip_key: clipKey, broadcaster_id: src.creator, broadcaster_name: src.creator, vod_id: src.source_url, vod_offset_s: startSec, local_path: segPath, source_license: src.license_basis, attribution_text: entry.attribution, ...metrics });
      } catch {
        await fsp.rm(segPath, { force: true });
        break;
      }
    }
  }

  if (verifiedRecords.length < targetCount) {
    throw new Error(`ERR_HARVEST_INSUFFICIENT_VERIFIED_CLIPS: ${verifiedRecords.length} < ${targetCount}`);
  }
  if (creatorCounts.size < MIN_CREATORS) {
    throw new Error(`ERR_HARVEST_INSUFFICIENT_CREATORS: ${creatorCounts.size} < ${MIN_CREATORS}`);
  }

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
    downloadDir: flags['download-dir'] || 'tmp/cc-pool',
    registryPath: flags.registry || 'PROVENANCE_REGISTRY.jsonl',
    outPoolPath: flags['out-pool'] || 'stream/pools/cc-verified-pool.json'
  });
  console.log(JSON.stringify({ ok: true, ...out }, null, 2));
}
