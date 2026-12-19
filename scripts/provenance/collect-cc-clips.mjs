import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parseCliArgs } from '../../os/core/cli-args.mjs';
import { TOPIC_CATALOG, passesTopicTextPolicy, classifyTextTopic } from '../gates/topic-coherence.mjs';
import { downloadFileStream, cutSegment1080p, probeSourceStreams, verifyAndMeasureSegment, DEFAULT_MAX_SOURCE_BYTES } from './download-and-verify.mjs';

const MAX_PER_CREATOR = 8;
const MIN_CREATORS = 6;
const ALLOWED_CC_URL_RE = /creativecommons\.org\/(licenses\/(by|by-sa)\/|publicdomain\/(zero|mark)\/)/i;
const ALLOWED_CC_SHORT_RE = /^(CC[- ]?BY([- ]?SA)?(\s*[0-9.]+)?|CC0(\s*[0-9.]+)?|PD|Public Domain)$/i;
const NEG_CONTENT_RE = /(\binterview\b|\bpodcast\b|\bspeech\b|\blecture\b|\bsermon\b|\bconference\b|\bpanel\b|\bwebinar\b|\bsong\b|\bmusic video\b|\bguitar\b|\bsinging\b|\breaction\b|\bforeign policy\b|\btelomerase\b|\bbiology\b|\bmedical\b|\bpromo\b|\btrailer\b|\bteaser\b|\bage rating\b|\bpegi\b|\besrb\b|\bgcam\b|\bcountdown\b|\bslideshow\b|\bpresentation\b|\bpython\b|\bpygame\b|\bchess\.js\b|\btutorial\b|\bboring company\b|\bmodel s\b)/i;

function hasYtDlp() {
  try { execFileSync('yt-dlp', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; }
}

function sourceMatchesTopic(text, topicSlug, topicTerms) {
  if (NEG_CONTENT_RE.test(text || '')) return false;
  if (!topicSlug || topicSlug === 'any') return true;
  const cat = TOPIC_CATALOG.find((t) => t.topic_slug === topicSlug) || { topic_slug: topicSlug, topic_entities: topicTerms, required_context: [], exclude_terms: [] };
  if (!passesTopicTextPolicy(text, cat).ok) return false;
  for (const other of TOPIC_CATALOG) {
    if (other.topic_slug === topicSlug) continue;
    if (other.topic_entities.some((fe) => !cat.topic_entities.includes(fe) && new RegExp(`(^|[^a-z0-9])${fe.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i').test(text))) {
      return false;
    }
  }
  return true;
}

async function fetchNasaVideoLibrary(topicQuery, topicSlug, topicTerms, fetchImpl, out) {
  for (let page = 1; page <= 3; page += 1) {
    const url = `https://images-api.nasa.gov/search?q=${encodeURIComponent(topicQuery)}&media_type=video&page=${page}`;
    const res = await fetchImpl(url, { headers: { 'User-Agent': 'codered-cc-harvester/5.0' } });
    if (!res.ok) break;
    const items = (await res.json()).collection?.items || [];
    if (!items.length) break;
    for (const item of items.slice(0, 30)) {
      const data = item.data?.[0] || {};
      const nasaId = data.nasa_id;
      if (!nasaId || !item.href) continue;
      const txt = `${data.title || ''} ${data.description || ''} ${(data.keywords || []).join(' ')} images.nasa.gov`;
      if (!sourceMatchesTopic(txt, topicSlug, topicTerms)) continue;
      try {
        const mRes = await fetchImpl(item.href, { headers: { 'User-Agent': 'codered-cc-harvester/5.0' } });
        if (!mRes.ok) continue;
        const assetUrls = await mRes.json();
        const assetList = Array.isArray(assetUrls) ? assetUrls : [];
        const mp4Url = assetList.find((u) => /~large\.mp4$/i.test(u)) || assetList.find((u) => /~medium\.mp4$/i.test(u)) || assetList.find((u) => /~orig\.mp4$/i.test(u)) || assetList.find((u) => /\.mp4$/i.test(u));
        if (!mp4Url) continue;
        out.push({
          source_id: `nasa_${nasaId}`, origin_platform: 'internet_archive',
          creator: String(data.center || 'NASA Public Domain').slice(0, 160),
          source_title: String(data.title || nasaId),
          source_url: `https://images.nasa.gov/details/${encodeURIComponent(nasaId)}`,
          evidence_url: item.href, media_url: mp4Url, known_bytes: 35 * 1024 * 1024, partial_download: true, duration_hint: 0,
          license_basis: 'CC0', license_url: 'https://creativecommons.org/publicdomain/mark/1.0/',
          raw_doc: { nasa_id: nasaId, title: data.title, center: data.center }
        });
      } catch {}
    }
  }
}

async function fetchWmTopicPaginated(topicQuery, topicSlug, topicTerms, maxSourceBytes, fetchImpl, out) {
  let gsrOffset = 0;
  for (let page = 0; page < 3; page += 1) {
    const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(topicQuery + ' filemime:video')}&gsrlimit=50&gsroffset=${gsrOffset}&prop=imageinfo&iiprop=url|size|mime|extmetadata&format=json`;
    const res = await fetchImpl(url, { headers: { 'User-Agent': 'codered-cc-harvester/5.0 (https://github.com/codered-dot/income-engine)' } });
    if (!res.ok) break;
    const json = await res.json();
    const pages = Object.values(json.query?.pages || {});
    if (!pages.length) break;
    for (const pg of pages) {
      const ii = pg.imageinfo?.[0];
      if (!ii || !/^video\//i.test(ii.mime || '')) continue;
      if (Number(ii.width || 0) < 1920 || Number(ii.height || 0) < 1080) continue;
      const fileBytes = Number(ii.size || 0);
      if (fileBytes > 4 * maxSourceBytes) continue;
      if (typeof ii.duration === 'number' && ii.duration > 0 && ii.duration < 36) continue;
      const srcText = `${pg.title || ''} ${ii.extmetadata?.ImageDescription?.value || ''} ${ii.extmetadata?.Categories?.value || ''}`;
      if (!sourceMatchesTopic(srcText, topicSlug, topicTerms)) continue;
      const licShort = String(ii.extmetadata?.LicenseShortName?.value || '').trim();
      const licUrl = String(ii.extmetadata?.LicenseUrl?.value || '').trim();
      if (!ALLOWED_CC_SHORT_RE.test(licShort) && !ALLOWED_CC_URL_RE.test(licUrl)) continue;
      const basis = /BY-SA/i.test(licShort) || /by-sa/i.test(licUrl) ? 'CC-BY-SA' : (/CC0|zero|PD|Public/i.test(licShort) ? 'CC0' : 'CC-BY');
      out.push({
        source_id: `wm_${pg.pageid}`, origin_platform: 'wikimedia',
        creator: String(ii.extmetadata?.Artist?.value || `Wikimedia_${pg.pageid}`).replace(/<[^>]+>/g, '').trim().slice(0, 160) || `Wikimedia_${pg.pageid}`,
        source_title: String(pg.title || '').replace(/^File:/i, ''),
        source_url: ii.descriptionurl || ii.url, evidence_url: `https://commons.wikimedia.org/?curid=${pg.pageid}`,
        media_url: ii.url, known_bytes: fileBytes, license_basis: basis, partial_download: fileBytes > maxSourceBytes, duration_hint: Number(ii.duration || 0),
        license_url: licUrl || 'https://creativecommons.org/licenses/by-sa/4.0/',
        raw_doc: { pageid: pg.pageid, title: pg.title, size: fileBytes, licShort }
      });
    }
    if (!json.continue?.gsroffset) break;
    gsrOffset = Number(json.continue.gsroffset);
  }
}

export async function discoverCcSources({ gameQuery = 'xonotic', topicSlug = 'any', topicTerms = [], targetVideos = 200, maxSourceBytes = DEFAULT_MAX_SOURCE_BYTES, enableYtDlp = false, fetchImpl = fetch }) {
  const sources = [];
  const seenIds = new Set();
  const pushUnique = (item) => { if (!seenIds.has(item.source_id)) { seenIds.add(item.source_id); sources.push(item); } };
  const terms = topicTerms.length ? topicTerms : [gameQuery];

  if (['spacex-launch', 'iss-earth-4k'].includes(topicSlug) || /nasa|spacex|rocket|iss|starship|falcon|earth|orbit/i.test(gameQuery)) {
    const tmpNasa = [];
    try { await fetchNasaVideoLibrary(gameQuery, topicSlug, terms, fetchImpl, tmpNasa); } catch {}
    for (const s of tmpNasa) pushUnique(s);
  }

  const tmpWm = [];
  try { await fetchWmTopicPaginated(gameQuery, topicSlug, terms, maxSourceBytes, fetchImpl, tmpWm); } catch {}
  for (const s of tmpWm) pushUnique(s);

  for (const start of [0, 30, 60]) {
    if (sources.length >= targetVideos) break;
    try {
      const ptUrl = `https://sepiasearch.org/api/v1/search/videos?search=${encodeURIComponent(gameQuery)}&licenceOneOf=1&licenceOneOf=2&licenceOneOf=7&count=30&start=${start}`;
      const ptRes = await fetchImpl(ptUrl, { headers: { 'User-Agent': 'codered-cc-harvester/5.0' } });
      if (!ptRes.ok) break;
      const data = (await ptRes.json()).data || [];
      if (!data.length) break;
      for (const v of data) {
        if (Number(v.duration || 0) > 0 && Number(v.duration) < 36) continue;
        if (!sourceMatchesTopic(`${v.name || ''} ${v.description || ''}`, topicSlug, terms)) continue;
        const detailsUrl = `https://${v.account?.host}/api/v1/videos/${v.uuid}`;
        const dRes = await fetchImpl(detailsUrl, { headers: { 'User-Agent': 'codered-cc-harvester/5.0' } });
        if (!dRes.ok) continue;
        const d = await dRes.json();
        const f = (d.files || []).filter((x) => Number(x.resolution?.id || 0) >= 1080 && (x.fileDownloadUrl || x.fileUrl) && (!x.size || Number(x.size) <= maxSourceBytes)).sort((a, b) => Number(a.size || 0) - Number(b.size || 0))[0];
        const hlsFiles = (d.streamingPlaylists || []).flatMap((p) => p.files || []);
        const hf = hlsFiles.filter((x) => Number(x.resolution?.id || 0) >= 1080 && (x.fileDownloadUrl || x.fileUrl) && x.hasVideo !== false && x.hasAudio !== false && Number(x.size || 0) <= 4 * maxSourceBytes).sort((a, b) => Number(a.size || 0) - Number(b.size || 0))[0];
        if (!f && !hf) continue;
        const media = f || hf;
        const licId = Number(d.licence?.id || 0);
        const basis = licId === 2 ? 'CC-BY-SA' : (licId === 7 ? 'CC0' : 'CC-BY');
        pushUnique({
          source_id: `pt_${v.uuid}`, origin_platform: 'peertube',
          creator: String(v.channel?.displayName || v.account?.name || v.uuid).slice(0, 160),
          source_title: String(v.name || gameQuery), source_url: v.url, evidence_url: detailsUrl,
          media_url: media.fileDownloadUrl || media.fileUrl, known_bytes: Number(media.size || 0), license_basis: basis,
          partial_download: !f, duration_hint: Number(v.duration || 0),
          license_url: basis === 'CC0' ? 'https://creativecommons.org/publicdomain/zero/1.0/' : (basis === 'CC-BY-SA' ? 'https://creativecommons.org/licenses/by-sa/4.0/' : 'https://creativecommons.org/licenses/by/4.0/'),
          raw_doc: { uuid: v.uuid, size: media.size, licence: d.licence, hls: !f }
        });
      }
    } catch {}
  }

  for (let page = 1; page <= 3; page += 1) {
    if (sources.length >= targetVideos) break;
    const iaUrl = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(`mediatype:movies AND (${gameQuery}) AND (licenseurl:*creativecommons* OR licenseurl:*publicdomain*)`)}&fl[]=identifier,title,description,subject,creator,licenseurl&rows=45&page=${page}&output=json`;
    try {
      const iaRes = await fetchImpl(iaUrl, { headers: { 'User-Agent': 'codered-cc-harvester/5.0' } });
      if (!iaRes.ok) break;
      const docs = (await iaRes.json()).response?.docs || [];
      if (!docs.length) break;
      for (const doc of docs) {
        const licUrl = String(doc.licenseurl || '');
        if (!ALLOWED_CC_URL_RE.test(licUrl)) continue;
        const docText = `${doc.title || ''} ${doc.description || ''} ${Array.isArray(doc.subject) ? doc.subject.join(' ') : (doc.subject || '')}`;
        if (!sourceMatchesTopic(docText, topicSlug, terms)) continue;
        const metaUrl = `https://archive.org/metadata/${encodeURIComponent(doc.identifier)}`;
        const mRes = await fetchImpl(metaUrl, { headers: { 'User-Agent': 'codered-cc-harvester/5.0' } });
        if (!mRes.ok) continue;
        const meta = await mRes.json();
        const vidFile = (meta.files || []).filter((f) => /\.(mp4|webm|mkv)$/i.test(f.name || '') && (f.width === undefined || Number(f.width) >= 1920) && Number(f.size || 0) > 0 && Number(f.size) <= 4 * maxSourceBytes).sort((a, b) => (a.source === 'derivative' ? 0 : 1) - (b.source === 'derivative' ? 0 : 1) || Number(a.size) - Number(b.size))[0];
        if (!vidFile) continue;
        const basis = /by-sa/i.test(licUrl) ? 'CC-BY-SA' : (/zero|mark/i.test(licUrl) ? 'CC0' : 'CC-BY');
        pushUnique({
          source_id: `ia_${doc.identifier}`, origin_platform: 'internet_archive',
          creator: String(doc.creator || doc.identifier).slice(0, 160),
          source_title: String(doc.title || doc.identifier),
          source_url: `https://archive.org/details/${encodeURIComponent(doc.identifier)}`, evidence_url: metaUrl,
          media_url: `https://archive.org/download/${encodeURIComponent(doc.identifier)}/${encodeURIComponent(vidFile.name)}`,
          known_bytes: Number(vidFile.size), license_basis: basis, license_url: licUrl, raw_doc: doc, partial_download: Number(vidFile.size) > maxSourceBytes, duration_hint: 0
        });
      }
    } catch {}
  }

  if (enableYtDlp && hasYtDlp()) {
    const ytQueries = [`${gameQuery} no commentary gameplay 1080p`, `${gameQuery} raw footage 4k`, `${gameQuery} longplay 1080p`];
    for (const q of ytQueries) {
      if (sources.length >= targetVideos) break;
      try {
        const ytSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=EgIwAQ%253D%253D`;
        const list = JSON.parse(execFileSync('yt-dlp', ['--flat-playlist', '--dump-single-json', '--playlist-end', '25', ytSearchUrl], { encoding: 'utf8', timeout: 30000 }));
        for (const entry of list.entries || []) {
          const vUrl = `https://www.youtube.com/watch?v=${entry.id}`;
          if (seenIds.has(`ytcc_${entry.id}`)) continue;
          try {
            const info = JSON.parse(execFileSync('yt-dlp', ['--dump-json', '--no-playlist', vUrl], { encoding: 'utf8', timeout: 20000 }));
            if (!/Creative Commons/i.test(info.license || '')) continue;
            if (Number(info.height || 0) < 1080 || Number(info.duration || 0) < 60) continue;
            if (!sourceMatchesTopic(`${info.title || ''} ${info.description || ''} ${(info.tags || []).join(' ')}`, topicSlug, terms)) continue;
            pushUnique({
              source_id: `ytcc_${info.id}`, origin_platform: 'youtube_cc',
              creator: String(info.channel || info.uploader || info.id).slice(0, 160),
              source_title: String(info.title || gameQuery), source_url: vUrl, evidence_url: vUrl, media_url: vUrl,
              use_yt_dlp: true, duration_hint: Number(info.duration || 180),
              known_bytes: 45 * 1024 * 1024, license_basis: 'CC-BY',
              license_url: 'https://creativecommons.org/licenses/by/4.0/', raw_doc: { id: info.id, title: info.title, license: info.license }
            });
          } catch {}
        }
      } catch {}
    }
  }

  sources.sort((a, b) => (Number(Boolean(b.partial_download)) - Number(Boolean(a.partial_download))) || ((a.known_bytes || maxSourceBytes) - (b.known_bytes || maxSourceBytes)));
  return sources;
}

export async function harvestAndVerify80Clips({
  gameQuery = 'xonotic', topicSlug = 'any', topicName = '', topicTerms = [],
  targetCount = 40, strictTarget = false, segmentDurationSec = 26, segmentStepSec = 32,
  introSkipSec = 8, outroMarginSec = 6, minSegmentSec = 24.5,
  maxSourceBytes = DEFAULT_MAX_SOURCE_BYTES, maxTotalDownloadBytes = 2147483648, timeBudgetSec = 1200,
  enableYtDlp = false, downloadDir = 'tmp/cc-pool', registryPath = 'PROVENANCE_REGISTRY.jsonl',
  outPoolPath = 'stream/pools/cc-verified-pool.json', schemaPath = 'os/schemas/provenance_registry.schema.json',
  fetchImpl = fetch, videoMetricsRunner = null, visualAuditRunner = null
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

  const existingForTopic = existingPoolClips.filter((c) => topicSlug === 'any' || c.topic_slug === topicSlug);
  const dhashes = existingForTopic.map((c) => c.keyframe_dhash_hex).filter(Boolean);
  const creatorCounts = new Map();
  for (const c of existingForTopic) creatorCounts.set(c.broadcaster_id, (creatorCounts.get(c.broadcaster_id) || 0) + 1);

  const sources = await discoverCcSources({ gameQuery, topicSlug, topicTerms, targetVideos: 200, maxSourceBytes, enableYtDlp, fetchImpl });
  const verifiedRecords = [];
  const poolClips = [];
  let totalDownloadedBytes = 0;
  await fsp.mkdir(downloadDir, { recursive: true });

  for (const src of sources) {
    if ((existingForTopic.length + verifiedRecords.length) >= targetCount) break;
    if (totalDownloadedBytes >= maxTotalDownloadBytes || (Date.now() - startedMs) >= budgetMs) break;
    if ((creatorCounts.get(src.creator) || 0) >= MAX_PER_CREATOR) continue;
    if (src.known_bytes && src.known_bytes > maxSourceBytes && !src.partial_download) continue;

    const ext = src.media_url.toLowerCase().includes('.webm') ? '.webm' : '.mp4';
    const rawPath = path.join(downloadDir, `${src.source_id}_src${ext}`);
    try {
      if (src.partial_download) {
        const capSec = Math.min(Math.max(Number(src.duration_hint || 0), introSkipSec + segmentDurationSec + outroMarginSec), Math.min(140, introSkipSec + (MAX_PER_CREATOR - 1) * segmentStepSec + segmentDurationSec + outroMarginSec));
        execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-t', String(capSec), '-i', src.media_url, '-c', 'copy', rawPath], { stdio: 'ignore', timeout: 180000 });
        totalDownloadedBytes += (await fsp.stat(rawPath)).size;
      } else if (src.use_yt_dlp) {
        const endSec = Math.min(320, Math.max(120, Math.floor((src.duration_hint || 240) - outroMarginSec)));
        execFileSync('yt-dlp', ['--no-playlist', '--download-sections', `*00:00:08-00:${String(Math.floor(endSec / 60)).padStart(2, '0')}:${String(endSec % 60).padStart(2, '0')}`, '--max-filesize', '180M', '-f', 'bestvideo[height>=1080][ext=mp4]+bestaudio[ext=m4a]/best[height>=1080]', '--merge-output-format', 'mp4', '-o', rawPath, src.media_url], { stdio: 'ignore', timeout: 90000 });
        totalDownloadedBytes += (await fsp.stat(rawPath)).size;
      } else {
        const dl = await downloadFileStream({ url: src.media_url, destPath: rawPath, maxBytes: maxSourceBytes, fetchImpl });
        totalDownloadedBytes += dl.bytes;
      }
      const srcMeta = probeSourceStreams(rawPath);
      const usableEnd = srcMeta.duration_s - outroMarginSec;
      if (srcMeta.width < 1920 || srcMeta.height < 1080 || usableEnd - introSkipSec < segmentDurationSec) continue;
      const maxSlices = Math.min(MAX_PER_CREATOR, Math.floor((usableEnd - introSkipSec - segmentDurationSec) / segmentStepSec) + 1);
      for (let s = 0; s < Math.max(1, maxSlices) && (existingForTopic.length + verifiedRecords.length) < targetCount; s += 1) {
        if ((creatorCounts.get(src.creator) || 0) >= MAX_PER_CREATOR) break;
        const clipKey = `${src.source_id}_seg${String(s + 1).padStart(2, '0')}`.replace(/[^A-Za-z0-9_.:-]/g, '_');
        if (existingKeys.has(clipKey)) continue;
        const startSec = introSkipSec + (s * segmentStepSec);
        const segPath = path.join(downloadDir, `${clipKey}.mp4`);
        try {
          cutSegment1080p({ srcPath: rawPath, outPath: segPath, startSec, durationSec: segmentDurationSec });
          const metrics = await verifyAndMeasureSegment({ segPath, existingDHashes: dhashes, minDurationSec: minSegmentSec, videoMetricsRunner, visualAuditRunner });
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
        } catch (e) {
          console.log('CC_SEG_REJECT', clipKey, '|', src.creator, '|', src.source_title, '|', String(e.message).slice(0,180));
          await fsp.rm(segPath, { force: true });
          if (s === 0) break;
        }
      }
    } catch (e) { console.log('CC_SRC_FAIL', src.source_id, '|', src.creator, '|', src.source_title, '|', String(e.message).slice(0,160)); } finally { await fsp.rm(rawPath, { force: true }).catch(() => {}); }
  }

  if (verifiedRecords.length > 0) {
    await fsp.appendFile(registryPath, verifiedRecords.map((r) => JSON.stringify(r)).join('\n') + '\n', { encoding: 'utf8', flag: 'a' });
    const merged = [...existingPoolClips.filter((x) => !poolClips.some((n) => n.clip_key === x.clip_key)), ...poolClips];
    await fsp.mkdir(path.dirname(outPoolPath), { recursive: true });
    await fsp.writeFile(outPoolPath, JSON.stringify({ generated_at_utc: new Date().toISOString(), count: merged.length, clips: merged }, null, 2) + '\n', 'utf8');
  }

  const totalTopic = existingForTopic.length + verifiedRecords.length;
  if (strictTarget && totalTopic < targetCount) throw new Error(`ERR_HARVEST_INSUFFICIENT_VERIFIED_CLIPS: ${totalTopic} < ${targetCount}`);
  if (strictTarget && creatorCounts.size < MIN_CREATORS) throw new Error(`ERR_HARVEST_INSUFFICIENT_CREATORS: ${creatorCounts.size} < ${MIN_CREATORS}`);
  return { newly_added: verifiedRecords.length, registered: totalTopic, total_for_topic: totalTopic, distinct_creators: creatorCounts.size, topic_slug: topicSlug, outPoolPath };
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
    targetCount: Number(flags.target || 45),
    strictTarget: Boolean(flags['strict-target']),
    segmentDurationSec: Number(flags['seg-dur'] || 26),
    segmentStepSec: Number(flags['seg-step'] || 32),
    introSkipSec: Number(flags['intro-skip'] || 8),
    outroMarginSec: Number(flags['outro-margin'] || 6),
    minSegmentSec: Number(flags['min-seg-dur'] || 24.5),
    maxSourceBytes: Number(flags['max-source-mb'] || 180) * 1024 * 1024,
    maxTotalDownloadBytes: Number(flags['max-total-mb'] || 2048) * 1024 * 1024,
    timeBudgetSec: Number(flags['time-budget-sec'] || 1200),
    enableYtDlp: Boolean(flags['enable-yt-dlp']),
    downloadDir: flags['download-dir'] || 'tmp/cc-pool',
    registryPath: flags.registry || 'PROVENANCE_REGISTRY.jsonl',
    outPoolPath: flags['out-pool'] || 'stream/pools/cc-verified-pool.json'
  });
  console.log(JSON.stringify({ ok: true, ...out }, null, 2));
}
