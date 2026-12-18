import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parseCliArgs } from '../../os/core/cli-args.mjs';
import { TOPIC_CATALOG, containsEntity, classifyTextTopic } from '../gates/topic-coherence.mjs';
import { downloadFileStream, cutSegment1080p, probeSourceStreams, verifyAndMeasureSegment, DEFAULT_MAX_SOURCE_BYTES } from './download-and-verify.mjs';

const MAX_PER_CREATOR = 11;
const MIN_CREATORS = 12;
const ALLOWED_CC_URL_RE = /creativecommons\.org\/(licenses\/(by|by-sa)\/|publicdomain\/(zero|mark)\/)/i;
const ALLOWED_CC_SHORT_RE = /^(CC[- ]?BY([- ]?SA)?(\s*[0-9.]+)?|CC0(\s*[0-9.]+)?|PD)$/i;

function hasYtDlp() {
  try { execFileSync('yt-dlp', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; }
}

function sourceMatchesTopic(text, topicSlug, topicTerms) {
  if (!topicSlug || topicSlug === 'any' || !topicTerms.length) return true;
  if (!topicTerms.some((term) => containsEntity(text, term))) return false;
  for (const other of TOPIC_CATALOG) {
    if (other.topic_slug === topicSlug) continue;
    if (other.topic_entities.some((fe) => !topicTerms.includes(fe) && containsEntity(text, fe))) return false;
  }
  return true;
}

async function fetchWmTopicSearch(topicQuery, topicSlug, topicTerms, maxSourceBytes, fetchImpl, out) {
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(topicQuery + ' filemime:video')}&gsrlimit=40&prop=imageinfo&iiprop=url|size|mime|extmetadata&format=json`;
  const res = await fetchImpl(url, { headers: { 'User-Agent': 'codered-cc-harvester/3.0 (https://github.com/codered-dot/income-engine)' } });
  if (!res.ok) return;
  const json = await res.json();
  for (const page of Object.values(json.query?.pages || {})) {
    const ii = page.imageinfo?.[0];
    if (!ii || !/^video\//i.test(ii.mime || '')) continue;
    if (Number(ii.width || 0) < 1920 || Number(ii.height || 0) < 1080) continue;
    const fileBytes = Number(ii.size || 0);
    if (fileBytes > maxSourceBytes) continue;
    const srcText = `${page.title || ''} ${ii.extmetadata?.ImageDescription?.value || ''} ${ii.extmetadata?.Categories?.value || ''}`;
    if (!sourceMatchesTopic(srcText, topicSlug, topicTerms)) continue;
    const licShort = String(ii.extmetadata?.LicenseShortName?.value || '').trim();
    const licUrl = String(ii.extmetadata?.LicenseUrl?.value || '').trim();
    if (!ALLOWED_CC_SHORT_RE.test(licShort) && !ALLOWED_CC_URL_RE.test(licUrl)) continue;
    const basis = /BY-SA/i.test(licShort) || /by-sa/i.test(licUrl) ? 'CC-BY-SA' : (/CC0|zero|PD/i.test(licShort) ? 'CC0' : 'CC-BY');
    out.push({
      source_id: `wm_${page.pageid}`, origin_platform: 'wikimedia',
      creator: String(ii.extmetadata?.Artist?.value || `Wikimedia_${page.pageid}`).replace(/<[^>]+>/g, '').trim().slice(0, 160) || `Wikimedia_${page.pageid}`,
      source_title: String(page.title || '').replace(/^File:/i, ''),
      source_url: ii.descriptionurl || ii.url, evidence_url: `https://commons.wikimedia.org/?curid=${page.pageid}`,
      media_url: ii.url, known_bytes: fileBytes, license_basis: basis,
      license_url: licUrl || 'https://creativecommons.org/licenses/by-sa/4.0/',
      raw_doc: { pageid: page.pageid, title: page.title, size: fileBytes, licShort }
    });
  }
}

export async function discoverCcSources({ gameQuery = 'gameplay', topicSlug = 'any', topicTerms = [], targetVideos = 120, maxSourceBytes = DEFAULT_MAX_SOURCE_BYTES, enableYtDlp = false, fetchImpl = fetch }) {
  const sources = [];
  const terms = topicTerms.length ? topicTerms : [gameQuery];

  try { await fetchWmTopicSearch(gameQuery, topicSlug, terms, maxSourceBytes, fetchImpl, sources); } catch {}

  try {
    const ptUrl = `https://sepiasearch.org/api/v1/search/videos?search=${encodeURIComponent(gameQuery)}&licenceOneOf=1&licenceOneOf=2&licenceOneOf=7&count=30`;
    const ptRes = await fetchImpl(ptUrl, { headers: { 'User-Agent': 'codered-cc-harvester/3.0' } });
    if (ptRes.ok) {
      const ptJson = await ptRes.json();
      for (const v of ptJson.data || []) {
        if (!sourceMatchesTopic(`${v.name || ''} ${v.description || ''}`, topicSlug, terms)) continue;
        const detailsUrl = `https://${v.account?.host}/api/v1/videos/${v.uuid}`;
        const dRes = await fetchImpl(detailsUrl, { headers: { 'User-Agent': 'codered-cc-harvester/3.0' } });
        if (!dRes.ok) continue;
        const d = await dRes.json();
        const f = (d.files || []).filter((x) => Number(x.resolution?.id || 0) >= 1080 && (x.fileDownloadUrl || x.fileUrl) && (!x.size || Number(x.size) <= maxSourceBytes)).sort((a, b) => Number(a.size || 0) - Number(b.size || 0))[0];
        if (!f) continue;
        const licId = Number(d.licence?.id || 0);
        const basis = licId === 2 ? 'CC-BY-SA' : (licId === 7 ? 'CC0' : 'CC-BY');
        sources.push({
          source_id: `pt_${v.uuid}`, origin_platform: 'peertube',
          creator: String(v.channel?.displayName || v.account?.name || v.uuid).slice(0, 160),
          source_title: String(v.name || gameQuery), source_url: v.url, evidence_url: detailsUrl,
          media_url: f.fileDownloadUrl || f.fileUrl, known_bytes: Number(f.size || 0), license_basis: basis,
          license_url: basis === 'CC0' ? 'https://creativecommons.org/publicdomain/zero/1.0/' : (basis === 'CC-BY-SA' ? 'https://creativecommons.org/licenses/by-sa/4.0/' : 'https://creativecommons.org/licenses/by/4.0/'),
          raw_doc: { uuid: v.uuid, size: f.size, licence: d.licence }
        });
      }
    }
  } catch {}

  const iaUrl = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(`mediatype:movies AND (${gameQuery}) AND licenseurl:*creativecommons*`)}&fl[]=identifier,title,description,subject,creator,licenseurl&rows=45&output=json`;
  try {
    const iaRes = await fetchImpl(iaUrl, { headers: { 'User-Agent': 'codered-cc-harvester/3.0' } });
    if (iaRes.ok) {
      const iaJson = await iaRes.json();
      for (const doc of iaJson.response?.docs || []) {
        const licUrl = String(doc.licenseurl || '');
        if (!ALLOWED_CC_URL_RE.test(licUrl)) continue;
        const docText = `${doc.title || ''} ${doc.description || ''} ${Array.isArray(doc.subject) ? doc.subject.join(' ') : (doc.subject || '')}`;
        if (!sourceMatchesTopic(docText, topicSlug, terms)) continue;
        const metaUrl = `https://archive.org/metadata/${encodeURIComponent(doc.identifier)}`;
        const mRes = await fetchImpl(metaUrl, { headers: { 'User-Agent': 'codered-cc-harvester/3.0' } });
        if (!mRes.ok) continue;
        const meta = await mRes.json();
        const vidFile = (meta.files || []).filter((f) => /\.(mp4|webm|mkv)$/i.test(f.name || '') && (f.width === undefined || Number(f.width) >= 1920) && Number(f.size || 0) > 0 && Number(f.size) <= maxSourceBytes).sort((a, b) => (a.source === 'derivative' ? 0 : 1) - (b.source === 'derivative' ? 0 : 1) || Number(a.size) - Number(b.size))[0];
        if (!vidFile) continue;
        const basis = /by-sa/i.test(licUrl) ? 'CC-BY-SA' : (/zero|mark/i.test(licUrl) ? 'CC0' : 'CC-BY');
        sources.push({
          source_id: `ia_${doc.identifier}`, origin_platform: 'internet_archive',
          creator: String(doc.creator || doc.identifier).slice(0, 160),
          source_title: String(doc.title || doc.identifier),
          source_url: `https://archive.org/details/${encodeURIComponent(doc.identifier)}`, evidence_url: metaUrl,
          media_url: `https://archive.org/download/${encodeURIComponent(doc.identifier)}/${encodeURIComponent(vidFile.name)}`,
          known_bytes: Number(vidFile.size), license_basis: basis, license_url: licUrl, raw_doc: doc
        });
      }
    }
  } catch {}

  if (enableYtDlp && hasYtDlp()) {
    try {
      const ytSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(gameQuery + ' raw 1080p no commentary')}&sp=EgIwAQ%253D%253D`;
      const dump = execFileSync('yt-dlp', ['--flat-playlist', '--dump-single-json', '--playlist-end', '30', ytSearchUrl], { encoding: 'utf8', timeout: 30000 });
      const list = JSON.parse(dump);
      for (const entry of list.entries || []) {
        const vUrl = `https://www.youtube.com/watch?v=${entry.id}`;
        try {
          const info = JSON.parse(execFileSync('yt-dlp', ['--dump-json', '--no-playlist', vUrl], { encoding: 'utf8', timeout: 20000 }));
          if (!/Creative Commons/i.test(info.license || '')) continue;
          if (Number(info.height || 0) < 1080) continue;
          if (!sourceMatchesTopic(`${info.title || ''} ${info.description || ''} ${(info.tags || []).join(' ')}`, topicSlug, terms)) continue;
          sources.push({
            source_id: `ytcc_${info.id}`, origin_platform: 'youtube_cc',
            creator: String(info.channel || info.uploader || info.id).slice(0, 160),
            source_title: String(info.title || gameQuery), source_url: vUrl, evidence_url: vUrl, media_url: vUrl,
            use_yt_dlp: true, known_bytes: 45 * 1024 * 1024, license_basis: 'CC-BY',
            license_url: 'https://creativecommons.org/licenses/by/4.0/', raw_doc: { id: info.id, title: info.title, license: info.license }
          });
        } catch {}
      }
    } catch {}
  }

  sources.sort((a, b) => (a.known_bytes || maxSourceBytes) - (b.known_bytes || maxSourceBytes));
  return sources;
}

export async function harvestAndVerify80Clips({
  gameQuery = 'gameplay', topicSlug = 'any', topicName = '', topicTerms = [],
  targetCount = 80, segmentDurationSec = 12, segmentStepSec = 18, minSegmentSec = 11.5,
  maxSourceBytes = DEFAULT_MAX_SOURCE_BYTES, maxTotalDownloadBytes = 1610612736, timeBudgetSec = 240,
  enableYtDlp = false, downloadDir = 'tmp/cc-pool', registryPath = 'PROVENANCE_REGISTRY.jsonl',
  outPoolPath = 'stream/pools/cc-verified-pool.json', schemaPath = 'os/schemas/provenance_registry.schema.json',
  fetchImpl = fetch, videoMetricsRunner = null
}) {
  const startedMs = Date.now();
  const budgetMs = timeBudgetSec * 1000;
  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  const ajv = new Ajv2020({ allErrors: true });
  addFormats(ajv);
  const validate = ajv.compile(schema);

  const existingKeys = new Set();
  let existingPoolClips = [];
  try { for (const l of fs.readFileSync(registryPath, 'utf8').split(/\r?\n/).filter(Boolean)) existingKeys.add(JSON.parse(l).clip_key); } catch {}
  try { existingPoolClips = JSON.parse(fs.readFileSync(outPoolPath, 'utf8')).clips || []; } catch { existingPoolClips = []; }

  const sources = await discoverCcSources({ gameQuery, topicSlug, topicTerms, targetVideos: 140, maxSourceBytes, enableYtDlp, fetchImpl });
  const dhashes = [];
  const creatorCounts = new Map();
  const verifiedRecords = [];
  const poolClips = [];
  let totalDownloadedBytes = 0;
  await fsp.mkdir(downloadDir, { recursive: true });

  for (const src of sources) {
    if (verifiedRecords.length >= targetCount || totalDownloadedBytes >= maxTotalDownloadBytes || (Date.now() - startedMs) >= budgetMs) break;
    if ((creatorCounts.get(src.creator) || 0) >= MAX_PER_CREATOR) continue;
    if (src.known_bytes && src.known_bytes > maxSourceBytes) continue;
    const ext = src.media_url.toLowerCase().includes('.webm') ? '.webm' : '.mp4';
    const rawPath = path.join(downloadDir, `${src.source_id}_src${ext}`);
    try {
      if (src.use_yt_dlp) {
        execFileSync('yt-dlp', ['--no-playlist', '--download-sections', '*00:00:10-00:02:30', '--max-filesize', '180M', '-f', 'bestvideo[height>=1080][ext=mp4]+bestaudio[ext=m4a]/best[height>=1080]', '--merge-output-format', 'mp4', '-o', rawPath, src.media_url], { stdio: 'ignore', timeout: 60000 });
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
        if (existingKeys.has(clipKey)) continue;
        const startSec = s * segmentStepSec;
        const segPath = path.join(downloadDir, `${clipKey}.mp4`);
        try {
          cutSegment1080p({ srcPath: rawPath, outPath: segPath, startSec, durationSec: segmentDurationSec });
          const metrics = await verifyAndMeasureSegment({ segPath, existingDHashes: dhashes, minDurationSec: minSegmentSec, videoMetricsRunner });
          const cls = topicSlug !== 'any' ? { topic_slug: topicSlug, topic_name: topicName || topicSlug, hits: topicTerms } : classifyTextTopic(src.source_title || '');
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
          poolClips.push({
            clip_id: clipKey, clip_key: clipKey, broadcaster_id: src.creator, broadcaster_name: src.creator,
            vod_id: src.source_url, vod_offset_s: startSec, local_path: segPath, media_url: src.media_url,
            source_title: src.source_title || gameQuery, title: src.source_title || gameQuery,
            topic_slug: cls.topic_slug, topic_name: cls.topic_name, topic_tags: cls.hits || [],
            source_license: src.license_basis, attribution_text: entry.attribution, ...metrics
          });
        } catch {
          await fsp.rm(segPath, { force: true });
          if (s === 0) break;
        }
      }
    } catch {} finally { await fsp.rm(rawPath, { force: true }).catch(() => {}); }
  }

  if (verifiedRecords.length < targetCount) throw new Error(`ERR_HARVEST_INSUFFICIENT_VERIFIED_CLIPS: ${verifiedRecords.length} < ${targetCount}`);
  if (creatorCounts.size < MIN_CREATORS) throw new Error(`ERR_HARVEST_INSUFFICIENT_CREATORS: ${creatorCounts.size} < ${MIN_CREATORS}`);

  await fsp.appendFile(registryPath, verifiedRecords.map((r) => JSON.stringify(r)).join('\n') + '\n', { encoding: 'utf8', flag: 'a' });
  const merged = [...existingPoolClips.filter((x) => !poolClips.some((n) => n.clip_key === x.clip_key)), ...poolClips];
  await fsp.mkdir(path.dirname(outPoolPath), { recursive: true });
  await fsp.writeFile(outPoolPath, JSON.stringify({ generated_at_utc: new Date().toISOString(), count: merged.length, clips: merged }, null, 2) + '\n', 'utf8');
  return { registered: verifiedRecords.length, distinct_creators: creatorCounts.size, topic_slug: topicSlug, total_pool_clips: merged.length, outPoolPath };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { flags } = parseCliArgs(process.argv);
  const terms = flags['topic-terms'] ? String(flags['topic-terms']).split(',').map((s) => s.trim()).filter(Boolean) : [];
  const out = await harvestAndVerify80Clips({
    gameQuery: String(flags.query || 'xonotic'),
    topicSlug: String(flags['topic-slug'] || 'any'),
    topicName: String(flags['topic-name'] || ''),
    topicTerms: terms,
    targetCount: Number(flags.target || 80),
    segmentDurationSec: Number(flags['seg-dur'] || 12),
    segmentStepSec: Number(flags['seg-step'] || 18),
    minSegmentSec: Number(flags['min-seg-dur'] || 11.5),
    maxSourceBytes: Number(flags['max-source-mb'] || 180) * 1024 * 1024,
    maxTotalDownloadBytes: Number(flags['max-total-mb'] || 1536) * 1024 * 1024,
    timeBudgetSec: Number(flags['time-budget-sec'] || 240),
    enableYtDlp: Boolean(flags['enable-yt-dlp']),
    downloadDir: flags['download-dir'] || 'tmp/cc-pool',
    registryPath: flags.registry || 'PROVENANCE_REGISTRY.jsonl',
    outPoolPath: flags['out-pool'] || 'stream/pools/cc-verified-pool.json'
  });
  console.log(JSON.stringify({ ok: true, ...out }, null, 2));
}
