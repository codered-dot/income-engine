import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parseCliArgs } from '../../os/core/cli-args.mjs';
import { TOPIC_CATALOG, passesTopicTextPolicy, classifyTextTopic } from '../gates/topic-coherence.mjs';
import { downloadFileStream, cutSegment1080p, probeSourceStreams, verifyAndMeasureSegment, DEFAULT_MAX_SOURCE_BYTES } from './download-and-verify.mjs';
import { resolveFreeInstanceLists, downloadYoutubeVideoWithStrategies, emptyStrategyStats } from './free-download-strategies.mjs';

// Brief 36 constants: clip lengths in seconds stay SHORT=12 and LONG=24.
export const SHORT_CLIP_SECONDS = 12;
export const LONG_CLIP_SECONDS = 24;
const MAX_PER_CREATOR = 8;
const MAX_SEGMENTS_PER_SOURCE = 3;
const MIN_CREATORS = 6;
const USER_AGENT = 'CoderedVideoEngine/2.0 (https://github.com/codered-dot/income-engine; cc-harvester)';
const ALLOWED_CC_URL_RE = /creativecommons\.org\/(licenses\/(by|by-sa)\/|publicdomain\/(zero|mark)\/)/i;
const ALLOWED_CC_SHORT_RE = /^(CC[- ]?BY([- ]?SA)?(\s*[0-9.]+)?|CC0(\s*[0-9.]+)?|PD|Public Domain|PDM)$/i;
const FORBIDDEN_LIC_RE = /(nc|noncommercial|non-commercial|nd|noderiv|no-deriv|all\s*rights\s*reserved|esa\s*standard)/i;
const NEG_CONTENT_RE = /(\binterview\b|\bpodcast\b|\bspeech\b|\blecture\b|\bkeynote\b|\bsermon\b|\bconference\b|\bpanel\b|\bwebinar\b|\bpress\s+briefing\b|\bpress\s+conference\b|\btown\s+hall\b|\bremarks\b|\bsong\b|\bmusic video\b|\bguitar\b|\bsinging\b|\breaction\b|\bforeign policy\b|\btelomerase\b|\bbiology\b|\bmedical\b|\bpromo\b|\btrailer\b|\bteaser\b|\bage rating\b|\bpegi\b|\besrb\b|\bgcam\b|\bcountdown\b|\bslideshow\b|\bpresentation\b|\bpowerpoint\b|\bpython\b|\bpygame\b|\bchess\.js\b|\btutorial\b|\bboring company\b|\bmodel s\b|\bfacecam\b|\bvlog\b)/i;

const TOPIC_SOURCE_PACKS = {
  'iss-earth-4k': {
    nasaQueries: ['International Space Station Earth', 'ISS cupola Earth', 'aurora space station'],
    wikimediaCategories: ['Category:Videos_of_the_International_Space_Station'],
    wikimediaQueries: ['International Space Station Earth filew:>1919 fileh:>1079 filemime:video/webm'],
    sepiasearchQueries: ['ISS Earth orbit', 'space station Earth']
  },
  'spacex-launch': {
    nasaQueries: ['SpaceX Falcon 9 launch', 'SpaceX Crew Dragon launch', 'rocket liftoff launch pad'],
    wikimediaCategories: ['Category:Falcon_9_Block_5'],
    wikimediaQueries: ['Falcon 9 launch filew:>1919 fileh:>1079 filemime:video/webm', 'rocket launch liftoff filew:>1919 fileh:>1079 filemime:video/webm'],
    sepiasearchQueries: ['Falcon 9 launch', 'rocket launch']
  },
  'earth-storms-nature': {
    nasaQueries: ['hurricane Earth satellite', 'Kilauea volcano lava'],
    wikimediaCategories: [
      'Category:Time-lapse_videos_of_clouds',
      'Category:Time-lapse_videos_of_storms_on_Earth',
      'Category:Time-lapse_videos_of_nature',
      'Category:Time-lapse_videos_of_bodies_of_water',
      'Category:Videos_of_volcanoes',
      'Category:Videos_of_volcanic_eruptions',
      'Category:Videos_of_oceans',
      'Category:Videos_of_nature',
      'Category:Time-lapse_videos_of_animals',
      'Category:Time-lapse_videos_of_plants'
    ],
    wikimediaQueries: ['timelapse clouds mountain ocean filew:>1919 fileh:>1079 filemime:video/webm', 'aurora volcano lava timelapse filew:>1919 fileh:>1079 filemime:video/webm'],
    sepiasearchQueries: ['timelapse nature', 'aurora borealis', 'volcano eruption', 'ocean waves timelapse']
  },
  'deep-space-cosmos': {
    nasaQueries: ['Perseverance Mars rover', 'Solar Dynamics Observatory', 'Moon lunar surface', 'James Webb Space Telescope'],
    wikimediaCategories: ['Category:Videos_of_Mars', 'Category:Videos_of_the_Sun', 'Category:Videos_of_the_Moon'],
    wikimediaQueries: ['solar flare SDO filew:>1919 fileh:>1079', 'Mars Perseverance filew:>1919 fileh:>1079', 'Moon flyover filew:>1919 fileh:>1079'],
    sepiasearchQueries: ['solar flare', 'mars rover', 'lunar surface']
  },
  'aviation-flight-4k': {
    nasaQueries: ['Armstrong Flight Research aircraft', 'supersonic test flight'],
    wikimediaCategories: ['Category:Videos_of_aircraft_landings', 'Category:Videos_of_aircraft_take_offs', 'Category:Videos_of_helicopters', 'Category:Videos_of_aircraft_carriers'],
    wikimediaQueries: ['aircraft landing takeoff filew:>1919 fileh:>1079 filemime:video/webm'],
    sepiasearchQueries: ['aircraft landing', 'fpv drone mountain']
  },
  'open-sandbox-gameplay': {
    nasaQueries: [],
    wikimediaCategories: ['Category:Videos_of_Minetest', 'Category:Videos_of_Minecraft'],
    wikimediaQueries: ['Minetest filew:>1919 fileh:>1079', 'Minecraft filew:>1919 fileh:>1079', 'SuperTuxKart'],
    sepiasearchQueries: ['minetest gameplay', 'luanti gameplay', 'supertuxkart', 'xonotic', '0 a.d. gameplay']
  }
};

function hasYtDlp() {
  try { execFileSync('yt-dlp', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; }
}

function stripHtml(s) {
  return String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function sourceMatchesTopic(text, topicSlug, topicTerms, trustContext = false) {
  if (NEG_CONTENT_RE.test(text || '')) return false;
  if (!topicSlug || topicSlug === 'any') return true;
  const cat = TOPIC_CATALOG.find((t) => t.topic_slug === topicSlug) || { topic_slug: topicSlug, topic_entities: topicTerms, required_context: [], exclude_terms: [] };
  const excludes = cat.exclude_terms || [];
  if (excludes.some((ex) => new RegExp(`(^|[^a-z0-9])${ex.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i').test(text))) {
    return false;
  }
  if (!trustContext && !passesTopicTextPolicy(text, cat).ok) return false;
  for (const other of TOPIC_CATALOG) {
    if (other.topic_slug === topicSlug) continue;
    const fList = other.foreign_block_entities || other.topic_entities || [];
    if (fList.some((fe) => !(cat.topic_entities || []).includes(fe) && new RegExp(`(^|[^a-z0-9])${fe.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i').test(text))) {
      return false;
    }
  }
  return true;
}

async function fetchNasaVideoLibrary(topicQuery, topicSlug, topicTerms, fetchImpl, out) {
  for (let page = 1; page <= 3; page += 1) {
    const url = `https://images-api.nasa.gov/search?q=${encodeURIComponent(topicQuery)}&media_type=video&page=${page}`;
    const res = await fetchImpl(url, { headers: { 'User-Agent': USER_AGENT } });
    if (!res.ok) break;
    const items = (await res.json()).collection?.items || [];
    if (!items.length) break;
    for (const item of items.slice(0, 30)) {
      const data = item.data?.[0] || {};
      const nasaId = data.nasa_id;
      if (!nasaId || !item.href) continue;
      const txt = `${data.title || ''} ${data.description || ''} ${(data.keywords || []).join(' ')} images.nasa.gov`;
      if (!sourceMatchesTopic(txt, topicSlug, topicTerms, true)) continue;
      try {
        const mRes = await fetchImpl(item.href, { headers: { 'User-Agent': USER_AGENT } });
        if (!mRes.ok) continue;
        const assetUrls = await mRes.json();
        const assetList = Array.isArray(assetUrls) ? assetUrls : [];
        const mp4Url = assetList.find((u) => /~large\.mp4$/i.test(u)) || assetList.find((u) => /~medium\.mp4$/i.test(u)) || assetList.find((u) => /~orig\.mp4$/i.test(u)) || assetList.find((u) => /\.mp4$/i.test(u));
        if (!mp4Url) continue;
        const creator = String(data.photographer || data.secondary_creator || `NASA-${data.center || 'HQ'}`).trim().slice(0, 160) || 'NASA Public Domain';
        out.push({
          source_id: `nasa_${nasaId}`, origin_platform: 'internet_archive',
          creator,
          source_title: `${String(data.title || nasaId)} (NASA ${topicSlug})`,
          source_url: `https://images.nasa.gov/details/${encodeURIComponent(nasaId)}`,
          evidence_url: item.href, media_url: mp4Url.replace(/^http:/i, 'https:'), known_bytes: 35 * 1024 * 1024, partial_download: true, duration_hint: 0,
          license_basis: 'CC0', license_url: 'https://creativecommons.org/publicdomain/mark/1.0/',
          raw_doc: { nasa_id: nasaId, title: data.title, center: data.center, photographer: data.photographer || null }
        });
      } catch {}
    }
  }
}

function collectWmPagesIntoOut(pages, topicSlug, topicTerms, maxSourceBytes, out, trustContext = false) {
  for (const pg of Object.values(pages || {})) {
    const ii = pg.imageinfo?.[0];
    if (!ii || !ii.url) continue;
    const mime = String(ii.mime || '');
    if (!/^video\//i.test(mime) && mime !== 'application/ogg') continue;
    if (Number(ii.width || 0) < 1920 || Number(ii.height || 0) < 1080) continue;
    const fileBytes = Number(ii.size || 0);
    if (fileBytes > 4 * maxSourceBytes) continue;
    if (typeof ii.duration === 'number' && ii.duration > 0 && ii.duration < 26.2) continue;

    const cleanDesc = stripHtml(ii.extmetadata?.ImageDescription?.value || '');
    const catMeta = stripHtml(ii.extmetadata?.Categories?.value || '');
    const srcText = `${pg.title || ''} ${cleanDesc} ${catMeta}`;
    if (!sourceMatchesTopic(srcText, topicSlug, topicTerms, trustContext)) continue;

    const licShort = stripHtml(ii.extmetadata?.LicenseShortName?.value || '');
    const licUrl = stripHtml(ii.extmetadata?.LicenseUrl?.value || '');
    if (FORBIDDEN_LIC_RE.test(licShort) || FORBIDDEN_LIC_RE.test(licUrl)) continue;
    if (!ALLOWED_CC_SHORT_RE.test(licShort) && !ALLOWED_CC_URL_RE.test(licUrl)) continue;

    const basis = /BY-SA/i.test(licShort) || /by-sa/i.test(licUrl) ? 'CC-BY-SA' : (/CC0|zero|PD|Public|PDM/i.test(licShort) ? 'CC0' : 'CC-BY');
    const cleanTitle = String(pg.title || '').replace(/^File:/i, '');
    const catInfo = TOPIC_CATALOG.find((t) => t.topic_slug === topicSlug);
    const enrichedTitle = (trustContext && catInfo && !passesTopicTextPolicy(cleanTitle, catInfo).ok)
      ? `${cleanTitle} (${catInfo.topic_name} timelapse)`
      : cleanTitle;

    out.push({
      source_id: `wm_${pg.pageid}`, origin_platform: 'wikimedia',
      creator: stripHtml(ii.extmetadata?.Artist?.value || ii.extmetadata?.Credit?.value || `Wikimedia_${pg.pageid}`).slice(0, 160) || `Wikimedia_${pg.pageid}`,
      source_title: enrichedTitle,
      source_url: ii.descriptionurl || ii.url, evidence_url: `https://commons.wikimedia.org/?curid=${pg.pageid}`,
      media_url: ii.url, known_bytes: fileBytes, license_basis: basis, partial_download: fileBytes > maxSourceBytes, duration_hint: Number(ii.duration || 0),
      license_url: licUrl || 'https://creativecommons.org/licenses/by-sa/4.0/',
      raw_doc: { pageid: pg.pageid, title: pg.title, size: fileBytes, licShort, mime, description: cleanDesc.slice(0, 1000), categories: catMeta.slice(0, 1000) }
    });
  }
}

async function fetchWmTopicPaginated(topicQuery, topicSlug, topicTerms, maxSourceBytes, fetchImpl, out) {
  let gsrOffset = 0;
  const searchQuery = /filemime:/i.test(topicQuery) ? topicQuery : `${topicQuery} filemime:video`;
  for (let page = 0; page < 5; page += 1) {
    const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(searchQuery)}&gsrlimit=50&gsroffset=${gsrOffset}&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiextmetadatafilter=LicenseShortName|LicenseUrl|Artist|Credit|ImageDescription|Categories&format=json`;
    const res = await fetchImpl(url, { headers: { 'User-Agent': USER_AGENT, 'Api-User-Agent': USER_AGENT } });
    if (!res.ok) break;
    const json = await res.json();
    const pages = json.query?.pages;
    if (!pages || !Object.keys(pages).length) break;
    collectWmPagesIntoOut(pages, topicSlug, topicTerms, maxSourceBytes, out, false);
    if (!json.continue?.gsroffset) break;
    gsrOffset = Number(json.continue.gsroffset);
  }
}

async function fetchWmCategories(categories, topicSlug, topicTerms, maxSourceBytes, fetchImpl, out) {
  if (!Array.isArray(categories) || !categories.length) return;
  const apiBase = 'https://commons.wikimedia.org/w/api.php';
  const crawlQueue = [...categories];
  for (const rootCat of categories.slice(0, 6)) {
    try {
      const subUrl = `${apiBase}?${new URLSearchParams({
        action: 'query', format: 'json', list: 'categorymembers', cmtitle: rootCat, cmtype: 'subcat', cmlimit: '12'
      })}`;
      const subRes = await fetchImpl(subUrl, { headers: { 'User-Agent': USER_AGENT, 'Api-User-Agent': USER_AGENT } });
      if (!subRes.ok) continue;
      const subJson = await subRes.json();
      for (const sc of subJson?.query?.categorymembers || []) {
        if (sc.title && !crawlQueue.includes(sc.title)) crawlQueue.push(sc.title);
      }
    } catch {}
  }

  for (const catTitle of crawlQueue.slice(0, 28)) {
    try {
      const catUrl = `${apiBase}?${new URLSearchParams({
        action: 'query', format: 'json', generator: 'categorymembers', gcmtitle: catTitle,
        gcmnamespace: '6', gcmtype: 'file', gcmlimit: '50', prop: 'imageinfo',
        iiprop: 'url|size|mime|extmetadata',
        iiextmetadatafilter: 'LicenseShortName|LicenseUrl|Artist|Credit|ImageDescription|Categories'
      })}`;
      const catRes = await fetchImpl(catUrl, { headers: { 'User-Agent': USER_AGENT, 'Api-User-Agent': USER_AGENT } });
      if (!catRes.ok) continue;
      const catJson = await catRes.json();
      collectWmPagesIntoOut(catJson?.query?.pages, topicSlug, topicTerms, maxSourceBytes, out, true);
    } catch {}
  }
}

const YT_CC_SEARCH_LICENSE_CHECK = 'youtube_videos_list_status.license_contentDetails.licensedContent';
const YT_CC_KEYLESS_CHECK = 'yt_dlp_search_sp_EgIwAQ_info.license_creativecommons';
const ODYSEE_CC_LICENSE_CHECK = 'odysee_claim_search_value.license_cc';
const CC_DIAGNOSTIC_PATH = process.env.CC_DIAGNOSTIC_JSON || '';
const ccDiagnostic = CC_DIAGNOSTIC_PATH ? { generated_at_utc: new Date().toISOString(), queries: [], download_failures: [] } : null;
function redactApiKey(url) { return String(url || '').replace(/([?&]key=)[^&]+/gi, '$1***'); }
function persistCcDiagnostic() {
  if (!ccDiagnostic || !CC_DIAGNOSTIC_PATH) return;
  try {
    const p = path.resolve(CC_DIAGNOSTIC_PATH);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, `${JSON.stringify(ccDiagnostic, null, 2)}\n`);
  } catch {}
}

function sleepMs(ms) { return new Promise((resolve) => setTimeout(resolve, Math.max(0, Number(ms) || 0))); }

function sumRejected(...objs) {
  const out = {};
  for (const obj of objs) {
    for (const [k, v] of Object.entries(obj || {})) {
      if (typeof v === 'number') out[k] = (out[k] || 0) + v;
      else if (v !== undefined && out[k] === undefined) out[k] = v;
    }
  }
  return out;
}

function withTimeout(promise, ms, fallback) {
  return Promise.race([
    Promise.resolve(promise).catch(() => fallback),
    new Promise((resolve) => setTimeout(() => resolve(fallback), ms))
  ]);
}

export function botBlockRateExceeded(attempts, botBlocks) {
  const total = Number(attempts) || 0;
  const blocked = Number(botBlocks) || 0;
  return total > 0 && (blocked / total) > 0.30;
}

export function isBotBlockError(message) {
  return /confirm you.{0,8}re not a bot|sign in to confirm|not a bot|too many requests|HTTP Error 429|\b429\b|captcha|bot challenge|cloudflare|blocked by bot/i.test(String(message || ''));
}

function textHasEntity(text, entityName = '', entityTokens = []) {
  const hay = String(text || '').toLowerCase();
  const name = String(entityName || '').trim().toLowerCase();
  if (name && hay.includes(name)) return true;
  const tokens = (entityTokens || []).map((t) => String(t || '').toLowerCase().trim()).filter(Boolean);
  if (!tokens.length) return Boolean(name && hay.includes(name));
  return tokens.every((t) => new RegExp(`(^|[^a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i').test(hay));
}

export function titleHasEntityTokenOverlap(title, entityName = '', entityTokens = []) {
  const titleTokens = new Set((String(title || '').toLowerCase().match(/[a-z0-9]+/g) || []).filter((t) => t.length >= 2));
  if (!titleTokens.size) return false;
  const tokens = (entityTokens || []).map((t) => String(t || '').toLowerCase().trim()).filter(Boolean);
  const source = tokens.length ? tokens : (String(entityName || '').toLowerCase().match(/[a-z0-9]+/g) || []);
  const entityWords = new Set();
  for (const token of source) for (const word of String(token).match(/[a-z0-9]+/g) || []) if (word.length >= 2) entityWords.add(word);
  if (!entityWords.size) return false;
  for (const word of titleTokens) if (entityWords.has(word)) return true;
  return false;
}

export function titleEntityMatchScore(title, entityName = '', entityTokens = []) {
  const titleLower = String(title || '').toLowerCase();
  const titleTokens = new Set((titleLower.match(/[a-z0-9]+/g) || []).filter((t) => t.length >= 2));
  const tokens = (entityTokens || []).map((t) => String(t || '').toLowerCase().trim()).filter(Boolean);
  const source = tokens.length ? tokens : (String(entityName || '').toLowerCase().match(/[a-z0-9]+/g) || []);
  const entityWords = new Set();
  for (const token of source) for (const word of String(token).match(/[a-z0-9]+/g) || []) if (word.length >= 2) entityWords.add(word);
  let overlap = 0;
  for (const word of titleTokens) if (entityWords.has(word)) overlap += 1;
  const name = String(entityName || '').trim().toLowerCase();
  const exactPhrase = name && titleLower.includes(name) ? 1 : 0;
  return overlap * 10 + exactPhrase * 5;
}

async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(Number(limit) || 1, items.length || 1)) }, async () => {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= items.length) return;
      try { results[index] = await fn(items[index], index); } catch { results[index] = null; }
    }
  });
  await Promise.all(workers);
  return results;
}

export function keylessYtDlpLicenseAllowed(info) {
  const lic = String(info?.license || '').trim();
  const ok = /creative commons/i.test(lic) && !/standard youtube|all rights reserved/i.test(lic);
  return { ok, check: YT_CC_KEYLESS_CHECK, license: lic || null };
}

function hasYtDlpSafe() {
  try { execFileSync('yt-dlp', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; }
}

async function searchYoutubeCreativeCommons({ entity, tokens, fetchImpl, apiKey }) {
  const check = YT_CC_SEARCH_LICENSE_CHECK;
  const sources = [];
  const rejected = { license_not_creative_common: 0, licensed_content_true_or_missing: 0 };
  let searchAttempts = 0;
  let botBlockErrors = 0;
  if (!apiKey) return { sources, check, searchAttempts, botBlockErrors, rejected };
  const searchUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoLicense=creativeCommon&maxResults=25&q=${encodeURIComponent(entity)}&key=${encodeURIComponent(apiKey)}`;
  const diag = ccDiagnostic ? {
    entity, entity_tokens: tokens, q: entity, q_encoded: encodeURIComponent(entity),
    search_url_redacted: redactApiKey(searchUrl), search_status: null, search_items: [],
    videos_responses: [], videos_items: [],
    filter_counts: { total_items: 0, license_not_creative_common: 0, licensed_content_true_or_missing: 0, live_broadcast: 0, negative_content: 0, entity_text_mismatch: 0, kept: 0 },
    rejected, error: null
  } : null;
  if (diag) { ccDiagnostic.queries.push(diag); persistCcDiagnostic(); }
  try {
    searchAttempts += 1;
    const r = await fetchImpl(searchUrl, { headers: { 'User-Agent': USER_AGENT, accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
    if (diag) { diag.search_status = r.status; persistCcDiagnostic(); }
    if (!r.ok) {
      if ([403, 429].includes(r.status)) botBlockErrors += 1;
      if (diag) { diag.error = `youtube search.list HTTP ${r.status}`; persistCcDiagnostic(); }
      return { sources, check, searchAttempts, botBlockErrors, rejected, error: `youtube search.list HTTP ${r.status}` };
    }
    const data = await r.json();
    if (diag) { diag.search_items = Array.isArray(data.items) ? data.items : []; persistCcDiagnostic(); }
    const ids = [...new Set((data.items || []).map((it) => it?.id?.videoId).filter(Boolean))];
    for (let i = 0; i < ids.length; i += 50) {
      const batch = ids.slice(i, i + 50);
      const videosUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,status,contentDetails&id=${batch.join(',')}&key=${encodeURIComponent(apiKey)}`;
      const vr = await fetchImpl(videosUrl, { headers: { 'User-Agent': USER_AGENT, accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
      if (!vr.ok) { if ([403, 429].includes(vr.status)) botBlockErrors += 1; continue; }
      const vd = await vr.json();
      if (diag) {
        const items = Array.isArray(vd.items) ? vd.items : [];
        diag.videos_responses.push({ url_redacted: redactApiKey(videosUrl), status: vr.status, items });
        diag.videos_items.push(...items);
        persistCcDiagnostic();
      }
      for (const item of vd.items || []) {
        const id = item?.id || null;
        if (!id) continue;
        if (diag) diag.filter_counts.total_items += 1;
        // CC-washing guard: reject before any download unless BOTH checks pass.
        if (item?.status?.license !== 'creativeCommon') { rejected.license_not_creative_common += 1; if (diag) diag.filter_counts.license_not_creative_common += 1; continue; }
        if (item?.contentDetails?.licensedContent !== false) { rejected.licensed_content_true_or_missing += 1; if (diag) diag.filter_counts.licensed_content_true_or_missing += 1; continue; }
        const snippet = item.snippet || {};
        if (snippet.liveBroadcastContent && snippet.liveBroadcastContent !== 'none') { if (diag) diag.filter_counts.live_broadcast += 1; continue; }
        const text = `${snippet.title || ''} ${snippet.description || ''} ${(snippet.tags || []).join(' ')}`;
        if (NEG_CONTENT_RE.test(text)) { if (diag) diag.filter_counts.negative_content += 1; continue; }
        if (!textHasEntity(text, entity, tokens)) { if (diag) diag.filter_counts.entity_text_mismatch += 1; continue; }
        const vUrl = `https://www.youtube.com/watch?v=${id}`;
        if (diag) diag.filter_counts.kept += 1;
        sources.push({
          source_id: `ytcc_${id}`, origin_platform: 'youtube_cc',
          creator: String(snippet.channelTitle || snippet.channelId || id).slice(0, 160),
          source_title: String(snippet.title || entity), source_url: vUrl, evidence_url: vUrl, media_url: vUrl,
          use_yt_dlp: true, duration_hint: 240, known_bytes: 45 * 1024 * 1024,
          license_basis: 'CC-BY', license_url: 'https://creativecommons.org/licenses/by/4.0/',
          cc_check: check, raw_doc: { id, title: snippet.title, license: item.status.license, licensedContent: item.contentDetails.licensedContent, publishedAt: snippet.publishedAt || null }
        });
      }
    }
  } catch (error) {
    if (diag) { diag.error = String(error?.message || error); persistCcDiagnostic(); }
    return { sources, check, searchAttempts, botBlockErrors: botBlockErrors + (isBotBlockError(error?.message) ? 1 : 0), rejected, error: String(error?.message || error) };
  }
  if (diag) persistCcDiagnostic();
  return { sources, check, searchAttempts, botBlockErrors, rejected };
}

async function searchYoutubeCreativeCommonsKeyless({ entity, tokens }) {
  const check = YT_CC_KEYLESS_CHECK;
  const sources = [];
  let searchAttempts = 0;
  let botBlockErrors = 0;
  const rejected = { license_not_creative_common: 0, licensed_content_unverifiable: 0 };
  if (!hasYtDlpSafe()) return { sources, check, searchAttempts, botBlockErrors, rejected, note: 'yt-dlp not installed' };
  const query = entity || (tokens || []).join(' ');
  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=EgIwAQ%3D%3D`;
  let entries = [];
  try {
    searchAttempts += 1;
    const flat = JSON.parse(execFileSync('yt-dlp', ['--flat-playlist', '--dump-single-json', '--playlist-end', '12', searchUrl], { encoding: 'utf8', timeout: 25000, maxBuffer: 8 * 1024 * 1024 }));
    entries = Array.isArray(flat.entries) ? flat.entries : [];
  } catch (error) {
    const msg = String(error?.stderr || error?.message || error);
    if (isBotBlockError(msg)) botBlockErrors += 1;
    return { sources, check, searchAttempts, botBlockErrors, rejected, error: msg.slice(0, 240) };
  }
  for (const entry of entries) {
    const id = entry?.id;
    if (!id) continue;
    const vUrl = `https://www.youtube.com/watch?v=${id}`;
    searchAttempts += 1;
    try {
      const info = JSON.parse(execFileSync('yt-dlp', ['--dump-json', '--no-playlist', vUrl], { encoding: 'utf8', timeout: 20000, maxBuffer: 12 * 1024 * 1024 }));
      const lic = keylessYtDlpLicenseAllowed(info);
      if (!lic.ok) { rejected.license_not_creative_common += 1; continue; }
      if (Number(info.height || 0) > 0 && Number(info.height) < 1080) continue;
      if (Number(info.duration || 0) > 0 && Number(info.duration) < 60) continue;
      const text = `${info.title || ''} ${info.description || ''} ${(info.tags || []).join(' ')}`;
      if (NEG_CONTENT_RE.test(text)) continue;
      if (!textHasEntity(text, entity, tokens)) continue;
      sources.push({
        source_id: `ytcc_${id}`, origin_platform: 'youtube_cc',
        creator: String(info.channel || info.uploader || id).slice(0, 160),
        source_title: String(info.title || query), source_url: vUrl, evidence_url: vUrl, media_url: vUrl,
        use_yt_dlp: true, duration_hint: Number(info.duration || 240), known_bytes: 45 * 1024 * 1024,
        license_basis: 'CC-BY', license_url: 'https://creativecommons.org/licenses/by/4.0/',
        cc_check: `${check}; contentDetails.licensedContent=unavailable_keyless`, raw_doc: { id, title: info.title, license: info.license, licensedContent: null, license_check: 'yt_dlp_search_sp_EgIwAQ_info.license_creativecommons' }
      });
    } catch (error) {
      const msg = String(error?.stderr || error?.message || error);
      if (isBotBlockError(msg)) botBlockErrors += 1;
      // Bot-throttle guard: stop the whole platform harvest once the bot-block rate passes 30%.
      if (botBlockRateExceeded(searchAttempts, botBlockErrors)) {
        return { sources, check, searchAttempts, botBlockErrors, rejected, error: 'bot_block_rate_exceeded' };
      }
    }
  }
  return { sources, check, searchAttempts, botBlockErrors, rejected };
}

async function searchOdyseeEntityCc({ entity, tokens, fetchImpl }) {
  const check = ODYSEE_CC_LICENSE_CHECK;
  const url = 'https://api.na-backend.odysee.com/api/v1/proxy?m=claim_search';
  const sources = [];
  const rejected = { license_not_cc_or_missing: 0 };
  let searchAttempts = 0;
  let botBlockErrors = 0;
  try {
    searchAttempts += 1;
    const r = await fetchImpl(url, {
      method: 'POST', headers: { 'User-Agent': USER_AGENT, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'claim_search', params: { text: entity, order_by: ['trending_group'], claim_type: ['stream'], stream_types: ['video'], language: 'en', page_size: 25, no_totals: true } }),
      signal: AbortSignal.timeout(15000)
    });
    if (!r.ok) {
      if ([403, 429].includes(r.status)) botBlockErrors += 1;
      return { sources, check, searchAttempts, botBlockErrors, rejected, error: `odysee claim_search HTTP ${r.status}` };
    }
    const items = (await r.json())?.result?.items || [];
    for (const it of items) {
      const val = it?.value || {};
      const licText = `${val.license || ''} ${val.license_url || ''}`.trim();
      const allowed = (/creative commons|cc[- ]?by|cc0|public domain/i.test(licText) || ALLOWED_CC_URL_RE.test(licText)) && !FORBIDDEN_LIC_RE.test(licText);
      if (!allowed) { rejected.license_not_cc_or_missing += 1; continue; }
      const title = String(val.title || it.name || '').trim();
      const text = `${title} ${val.description || ''} ${(val.tags || []).join(' ')}`;
      if (!title || NEG_CONTENT_RE.test(text) || !textHasEntity(text, entity, tokens)) continue;
      const canonical = it.canonical_url || `https://odysee.com/${it.name}:${it.claim_id}`;
      const basis = /by-sa/i.test(licText) ? 'CC-BY-SA' : (/cc0|zero|public domain/i.test(licText) ? 'CC0' : 'CC-BY');
      sources.push({
        source_id: `odycc_${it.claim_id || it.name}`, origin_platform: 'odysee_cc',
        creator: String(it.signing_channel?.value?.title || it.signing_channel?.name || it.name || 'Odysee Creator').slice(0, 160),
        source_title: title, source_url: canonical, evidence_url: url, media_url: canonical,
        use_yt_dlp: true, duration_hint: Number(val.video?.duration || 240), known_bytes: 45 * 1024 * 1024,
        license_basis: basis,
        license_url: val.license_url || (basis === 'CC0' ? 'https://creativecommons.org/publicdomain/zero/1.0/' : (basis === 'CC-BY-SA' ? 'https://creativecommons.org/licenses/by-sa/4.0/' : 'https://creativecommons.org/licenses/by/4.0/')),
        cc_check: check, raw_doc: { claim_id: it.claim_id, name: it.name, title, license: val.license || null, license_url: val.license_url || null }
      });
    }
  } catch (error) {
    return { sources, check, searchAttempts, botBlockErrors: botBlockErrors + (isBotBlockError(error?.message) ? 1 : 0), rejected, error: String(error?.message || error) };
  }
  return { sources, check, searchAttempts, botBlockErrors, rejected };
}

const ARCHIVE_ORG_CC_CHECK = 'archive_org_licenseurl_creative_commons_or_public_domain';
const WIKIMEDIA_CC_CHECK = 'wikimedia_commons_extmetadata_license_short_url_cc';
const PEERTUBE_CC_CHECK = 'sepiasearch_detail_licence_creative_commons_1_2_7';
const NASA_VIDEO_CC_CHECK = 'nasa_video_library_public_domain_video';

async function searchArchiveOrgEntityCc({ entity, tokens, fetchImpl, maxSourceBytes = DEFAULT_MAX_SOURCE_BYTES, entityKind = 'primary' }) {
  const check = ARCHIVE_ORG_CC_CHECK;
  const sources = [];
  const rejected = { license_not_cc_or_missing: 0, negative_content: 0, entity_text_mismatch: 0, title_no_entity_overlap: 0, no_video_file: 0 };
  let searchAttempts = 0;
  let error = null;
  const words = (tokens.length ? tokens : String(entity).split(/\s+/)).map((w) => String(w || '').replace(/[^a-z0-9]/gi, '')).filter((w) => w.length >= 2).slice(0, 6);
  const titleClause = words.length ? words.map((w) => `title:("${w}")`).join(' OR ') : `title:("${String(entity).replace(/"/g, '').replace(/[()]/g, ' ')}")`;
  // Brief 38: game-title entities also search archive.org game subject categories.
  // Keep the title query first so the expanded category query never crowds out title matches.
  const safeEntity = String(entity).replace(/"/g, '').replace(/[()]/g, ' ').trim();
  const licenceClause = '(licenseurl:*creativecommons* OR licenseurl:*publicdomain*) AND -licenseurl:*nc* AND -licenseurl:*nd*';
  const archiveQueries = [`mediatype:movies AND (${titleClause}) AND ${licenceClause}`];
  if (entityKind === 'game' && safeEntity) {
    archiveQueries.push(`mediatype:movies AND (subject:("${safeEntity}") OR subject:("video games")) AND (${titleClause}) AND ${licenceClause}`);
  }
  const MAX_ARCHIVE_DOCS = 48;
  const candidateDocs = [];
  const seenIds = new Set();
  try {
    for (const q of archiveQueries) {
      for (let page = 1; page <= 3; page += 1) {
        if (candidateDocs.length >= MAX_ARCHIVE_DOCS) break;
        const searchUrl = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}&fl[]=identifier,title,description,subject,creator,licenseurl,collection,mediatype&rows=40&page=${page}&output=json`;
        searchAttempts += 1;
        const res = await fetchImpl(searchUrl, { headers: { 'User-Agent': USER_AGENT, accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
        if (!res.ok) { error = `archive.org advancedsearch HTTP ${res.status}`; break; }
        const docs = (await res.json())?.response?.docs || [];
        if (!docs.length) break;
        for (const doc of docs) {
          if (!doc?.identifier || seenIds.has(doc.identifier)) continue;
          seenIds.add(doc.identifier);
          const licUrl = String(Array.isArray(doc.licenseurl) ? doc.licenseurl[0] : (doc.licenseurl || ''));
          if (!ALLOWED_CC_URL_RE.test(licUrl) || FORBIDDEN_LIC_RE.test(licUrl)) { rejected.license_not_cc_or_missing += 1; continue; }
          const docText = `${doc.title || ''} ${doc.description || ''} ${Array.isArray(doc.subject) ? doc.subject.join(' ') : (doc.subject || '')}`;
          if (NEG_CONTENT_RE.test(docText)) { rejected.negative_content += 1; continue; }
          if (!textHasEntity(docText, entity, tokens)) { rejected.entity_text_mismatch += 1; continue; }
          if (!titleHasEntityTokenOverlap(doc.title || '', entity, tokens)) { rejected.title_no_entity_overlap += 1; continue; }
          candidateDocs.push({ doc, licUrl });
          if (candidateDocs.length >= MAX_ARCHIVE_DOCS) break;
        }
        if (docs.length < 40 || candidateDocs.length >= MAX_ARCHIVE_DOCS) break;
      }
    }
    const metas = await mapWithConcurrency(candidateDocs, 6, async ({ doc, licUrl }) => {
      try {
        const metaUrl = `https://archive.org/metadata/${encodeURIComponent(doc.identifier)}`;
        const mRes = await fetchImpl(metaUrl, { headers: { 'User-Agent': USER_AGENT, accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
        if (!mRes.ok) return null;
        const meta = await mRes.json();
        const vidFile = (meta.files || []).filter((f) => /\.(mp4|webm|mkv)$/i.test(f.name || '') && (f.width === undefined || Number(f.width) >= 1920) && (f.height === undefined || Number(f.height) >= 1080) && (f.length === undefined || Number(f.length) >= 24.5) && Number(f.size || 0) > 0 && Number(f.size) <= 32 * maxSourceBytes)
          .sort((a, b) => (Number(Boolean(Number(b.size) > maxSourceBytes)) - Number(Boolean(Number(a.size) > maxSourceBytes))) || (Number(a.size) - Number(b.size)))[0];
        if (!vidFile) { rejected.no_video_file += 1; return null; }
        const basis = /by-sa/i.test(licUrl) ? 'CC-BY-SA' : (/zero|mark/i.test(licUrl) ? 'CC0' : 'CC-BY');
        return {
          source_id: `ia_${doc.identifier}`, origin_platform: 'internet_archive',
          creator: String(Array.isArray(doc.creator) ? doc.creator[0] : (doc.creator || doc.identifier)).slice(0, 160),
          source_title: String(doc.title || doc.identifier),
          source_url: `https://archive.org/details/${encodeURIComponent(doc.identifier)}`, evidence_url: metaUrl,
          media_url: `https://archive.org/download/${encodeURIComponent(doc.identifier)}/${encodeURIComponent(vidFile.name)}`,
          known_bytes: Number(vidFile.size), license_basis: basis, license_url: licUrl,
          partial_download: true, duration_hint: Number(vidFile.length || 0),
          cc_check: check, raw_doc: {
            identifier: doc.identifier, title: doc.title, licenseurl: licUrl, file: vidFile.name,
            mediatype: Array.isArray(doc.mediatype) ? doc.mediatype.join(' ') : (doc.mediatype || 'movies'),
            collection: Array.isArray(doc.collection) ? doc.collection.join(' ') : (doc.collection || ''),
            subject: Array.isArray(doc.subject) ? doc.subject.join(' ') : (doc.subject || ''),
            description: String(doc.description || '').slice(0, 1000),
            game_category_search: entityKind === 'game'
          }
        };
      } catch { return null; }
    });
    for (const meta of metas) if (meta) sources.push(meta);
  } catch (err) { error = String(err?.message || err).slice(0, 240); }
  return { sources, check, searchAttempts, rejected, error };
}

async function searchWikimediaEntityCc({ entity, tokens, fetchImpl, maxSourceBytes = DEFAULT_MAX_SOURCE_BYTES, entityKind = 'primary' }) {
  const check = WIKIMEDIA_CC_CHECK;
  const raw = [];
  const seenIds = new Set();
  const sources = [];
  const rejected = { negative_content: 0, entity_text_mismatch: 0, title_no_entity_overlap: 0 };
  let searchAttempts = 0;
  let error = null;
  const collectUnique = (items) => {
    for (const s of items) {
      if (!s?.source_id || seenIds.has(s.source_id)) continue;
      seenIds.add(s.source_id);
      raw.push(s);
    }
  };
  try {
    const queries = [...new Set([`${entity} filemime:video`, `intitle:"${entity}" filemime:video`, ...(entityKind === 'game' ? [`${entity} gameplay filemime:video`, `intitle:"${entity}" gameplay filemime:video`] : [])])];
    for (const q of queries) {
      const tmp = [];
      searchAttempts += 1;
      try { await fetchWmTopicPaginated(q, 'any', tokens, maxSourceBytes, fetchImpl, tmp); } catch (err) { error = String(err?.message || err).slice(0, 240); }
      collectUnique(tmp);
    }
    try {
      const catSearchQuery = entityKind === 'game' ? `${entity} video game` : `${entity} video`;
      const catSearchUrl = `https://commons.wikimedia.org/w/api.php?action=query&list=search&srnamespace=14&srsearch=${encodeURIComponent(catSearchQuery)}&srlimit=4&format=json`;
      searchAttempts += 1;
      const catSearchRes = await fetchImpl(catSearchUrl, { headers: { 'User-Agent': USER_AGENT, 'Api-User-Agent': USER_AGENT } });
      if (catSearchRes.ok) {
        const catJson = await catSearchRes.json();
        const categories = (catJson?.query?.search || []).map((x) => x?.title).filter(Boolean).slice(0, 4);
        for (const catTitle of categories) {
          try {
            const catUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=categorymembers&gcmtitle=${encodeURIComponent(catTitle)}&gcmnamespace=6&gcmtype=file&gcmlimit=50&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiextmetadatafilter=LicenseShortName|LicenseUrl|Artist|Credit|ImageDescription|Categories&format=json`;
            searchAttempts += 1;
            const res = await fetchImpl(catUrl, { headers: { 'User-Agent': USER_AGENT, 'Api-User-Agent': USER_AGENT } });
            if (!res.ok) continue;
            const json = await res.json();
            if (!json?.query?.pages) continue;
            const tmp = [];
            collectWmPagesIntoOut(json.query.pages, 'any', tokens, maxSourceBytes, tmp, false);
            collectUnique(tmp);
          } catch {}
        }
      }
    } catch {}
    for (const s of raw) {
      const text = String(s.source_title || '');
      if (NEG_CONTENT_RE.test(text)) { rejected.negative_content += 1; continue; }
      if (!textHasEntity(text, entity, tokens)) { rejected.entity_text_mismatch += 1; continue; }
      if (!titleHasEntityTokenOverlap(text, entity, tokens)) { rejected.title_no_entity_overlap += 1; continue; }
      sources.push({ ...s, cc_check: check });
    }
  } catch (err) { error = String(err?.message || err).slice(0, 240); }
  return { sources, check, searchAttempts, rejected, error };
}

async function searchPeerTubeEntityCc({ entity, tokens, fetchImpl, maxSourceBytes = DEFAULT_MAX_SOURCE_BYTES }) {
  const check = PEERTUBE_CC_CHECK;
  const sources = [];
  const rejected = { license_not_cc_or_missing: 0, negative_content: 0, entity_text_mismatch: 0, no_video_file: 0 };
  let searchAttempts = 0;
  let error = null;
  try {
    const seenUuids = new Set();
    const data = [];
    for (const start of [0, 50]) {
      searchAttempts += 1;
      const params = new URLSearchParams({ search: entity, isLive: 'false', nsfw: 'false', durationMin: '24', count: '50', start: String(start) });
      for (const l of ['1', '2', '7']) params.append('licenceOneOf', l);
      const ptUrl = `https://sepiasearch.org/api/v1/search/videos?${params.toString()}`;
      const res = await fetchImpl(ptUrl, { headers: { 'User-Agent': USER_AGENT, accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
      if (!res.ok) { error = `sepiasearch HTTP ${res.status}`; break; }
      const pageData = (await res.json()).data || [];
      for (const v of pageData) {
        if (v?.uuid && !seenUuids.has(v.uuid)) { seenUuids.add(v.uuid); data.push(v); }
      }
      if (pageData.length < 50) break;
    }
    for (const v of data) {
      if (!v?.uuid || v.isLive || v.nsfw) continue;
      const text = `${v.name || ''} ${v.description || ''}`;
      if (NEG_CONTENT_RE.test(text)) { rejected.negative_content += 1; continue; }
      if (!textHasEntity(text, entity, tokens)) { rejected.entity_text_mismatch += 1; continue; }
      try {
        const detailsUrl = `https://${v.account?.host}/api/v1/videos/${v.uuid}`;
        const dRes = await fetchImpl(detailsUrl, { headers: { 'User-Agent': USER_AGENT, accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
        if (!dRes.ok) continue;
        const d = await dRes.json();
        const licId = Number(d.licence?.id || 0);
        if (![1, 2, 7].includes(licId)) { rejected.license_not_cc_or_missing += 1; continue; }
        const f = (d.files || []).filter((x) => Number(x.resolution?.id || 0) >= 1080 && (x.fileDownloadUrl || x.fileUrl) && (!x.size || Number(x.size) <= 4 * maxSourceBytes))
          .sort((a, b) => Number(a.size || 0) - Number(b.size || 0))[0];
        if (!f) { rejected.no_video_file += 1; continue; }
        const basis = licId === 2 ? 'CC-BY-SA' : (licId === 7 ? 'CC0' : 'CC-BY');
        sources.push({
          source_id: `pt_${v.uuid}`, origin_platform: 'peertube',
          creator: String(v.channel?.displayName || v.account?.name || v.uuid).slice(0, 160),
          source_title: String(v.name || entity), source_url: v.url, evidence_url: detailsUrl,
          media_url: f.fileDownloadUrl || f.fileUrl, known_bytes: Number(f.size || 0), license_basis: basis,
          partial_download: Number(f.size || 0) > maxSourceBytes, duration_hint: Number(v.duration || 0),
          license_url: basis === 'CC0' ? 'https://creativecommons.org/publicdomain/zero/1.0/' : (basis === 'CC-BY-SA' ? 'https://creativecommons.org/licenses/by-sa/4.0/' : 'https://creativecommons.org/licenses/by/4.0/'),
          cc_check: check, raw_doc: { uuid: v.uuid, licence: d.licence, file: f.fileDownloadUrl || f.fileUrl }
        });
      } catch {}
    }
  } catch (err) { error = String(err?.message || err).slice(0, 240); }
  return { sources, check, searchAttempts, rejected, error };
}

async function searchNasaEntityCc({ entity, tokens, fetchImpl }) {
  const check = NASA_VIDEO_CC_CHECK;
  const sources = [];
  const rejected = { negative_content: 0, entity_text_mismatch: 0, title_no_entity_overlap: 0, no_video_file: 0 };
  let searchAttempts = 0;
  let error = null;
  try {
    for (let page = 1; page <= 2; page += 1) {
      const searchUrl = `https://images-api.nasa.gov/search?q=${encodeURIComponent(entity)}&media_type=video&page=${page}`;
      searchAttempts += 1;
      const res = await fetchImpl(searchUrl, { headers: { 'User-Agent': USER_AGENT, accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
      if (!res.ok) { error = `nasa images-api HTTP ${res.status}`; break; }
      const items = (await res.json())?.collection?.items || [];
      if (!items.length) break;
      for (const item of items.slice(0, 30)) {
        const data = item?.data?.[0] || {};
        const nasaId = data.nasa_id;
        if (!nasaId || !item.href) continue;
        const text = `${data.title || ''} ${data.description || ''} ${(data.keywords || []).join(' ')}`;
        if (NEG_CONTENT_RE.test(text)) { rejected.negative_content += 1; continue; }
        if (!textHasEntity(text, entity, tokens)) { rejected.entity_text_mismatch += 1; continue; }
        if (!titleHasEntityTokenOverlap(data.title || '', entity, tokens)) { rejected.title_no_entity_overlap += 1; continue; }
        try {
          const mRes = await fetchImpl(item.href, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(12000) });
          if (!mRes.ok) continue;
          const assetUrls = await mRes.json();
          const assetList = Array.isArray(assetUrls) ? assetUrls : [];
          const mp4Url = assetList.find((u) => /~orig\.mp4$/i.test(u)) || assetList.find((u) => /~large\.mp4$/i.test(u)) || assetList.find((u) => /~medium\.mp4$/i.test(u)) || assetList.find((u) => /\.mp4$/i.test(u));
          if (!mp4Url) { rejected.no_video_file += 1; continue; }
          const creator = String(data.photographer || data.secondary_creator || `NASA-${data.center || 'HQ'}`).trim().slice(0, 160) || 'NASA Public Domain';
          sources.push({
            source_id: `nasa_${nasaId}`, origin_platform: 'nasa_video',
            creator, source_title: String(data.title || nasaId),
            source_url: `https://images.nasa.gov/details/${encodeURIComponent(nasaId)}`, evidence_url: item.href,
            media_url: mp4Url.replace(/^http:/i, 'https:'), known_bytes: 0, partial_download: true, duration_hint: Number(data.duration || 0),
            license_basis: 'CC0', license_url: 'https://creativecommons.org/publicdomain/mark/1.0/',
            cc_check: check, raw_doc: { nasa_id: nasaId, title: data.title || null, center: data.center || null, photographer: data.photographer || null }
          });
        } catch {}
        if (sources.length >= 12) break;
      }
      if (sources.length >= 12) break;
    }
  } catch (err) { error = String(err?.message || err).slice(0, 240); }
  return { sources, check, searchAttempts, rejected, error };
}

const PRECHECK_TALK_SLIDE_RE = /(interview|podcast|podcasting|speech|lecture|keynote|sermon|conference|panel|webinar|meetup|town\s+hall|remarks|council|meeting|symposiums?|pressesymposium|kongress|congress|hearing|testimony|debate|news|politics|political|newsandpublicaffairs|community_media|community\s+affairs|religion|spirituality|church|briefing|explainer|lesson|course|tutorial|reaction|reacts|commentary|facecam|vlog|music\s+video|concert|live\s+performance|stage|talk\s+show|talkshow|slideshow|slides|presentation|training\s+film|demonstration|masterclass|rc3|dweb|town\s+hall)/i;
const PRECHECK_PROMO_RE = /(trailer|tráiler|teaser|promo|promotional|advert|advertisement|announcement|anuncio|anúncio|update|actualización|actualizacion|atualização|atualizacao|mise\s+à\s+jour|marketplace|anniversary|aniversário|aniversario|celebración|celebracion|celebração|celebraceo|full\s+movie|\bmovie\b|\bfilm\b|season|temporada|commercial|masterclass|إعلان|تحديث)/i;
const PRECHECK_GAMEPLAY_RE = /(gameplay|game\s+play|playthrough|let'?s\s+play|walkthrough|speedrun|boss|match|video\s+game|gaming|fps|pvp|multiplayer|racing|race|drift|lap|track|survival|bedwars|mod|mods|how\s+to\s+play|game)/i;
const PRECHECK_GAME_CATEGORY_RE = /(video\s+games|gaming|gameplay|let'?s\s+play|playthrough|minecraft|gran\s+turismo|zelda|doom|fallout|sonic|battlefield|grand\s+theft)/i;

/** Brief 38 metadata pre-check: score expected clean-visual supply before downloading. */
export function scoreCandidateVisualSupply(source = {}, { entityKind = 'primary' } = {}) {
  const raw = source.raw_doc || {};
  const title = String(source.source_title || raw.title || '');
  const description = String(raw.description || '');
  const categories = [raw.categories, raw.collection, raw.subject].map((v) => Array.isArray(v) ? v.join(' ') : String(v || '')).join(' ');
  const mediatype = String(raw.mediatype || raw.mime || raw.licShort || '');
  const text = `${title} ${description} ${categories}`.replace(/\s+/g, ' ');
  const titleDesc = `${title} ${description}`.replace(/\s+/g, ' ');
  const duration = Number(source.duration_hint || 0);
  const hasTalkSlide = PRECHECK_TALK_SLIDE_RE.test(text);
  const hasPromo = PRECHECK_PROMO_RE.test(titleDesc);
  const hasGameCategory = PRECHECK_GAME_CATEGORY_RE.test(categories) || Boolean(raw.game_category_search);
  const hasGameplay = PRECHECK_GAMEPLAY_RE.test(text) || entityKind === 'game';
  const reasons = [];
  let score = 0;
  if (entityKind === 'game') reasons.push('game_title_entity');
  if (/video|movies?/i.test(mediatype)) { score += 1; reasons.push('mediatype_video'); }
  if (duration >= 27 && duration <= 3600) { score += 1; reasons.push('duration_clean_clip_band'); }
  if (hasGameCategory) { score += 2; reasons.push('game_collection_or_category'); }
  if (hasGameplay && !hasPromo && !hasTalkSlide) { score += 2; reasons.push('gameplay_title_or_tag_tokens'); }
  if (hasTalkSlide) { reasons.push('talking_head_or_slide_metadata'); return { score: -10, clean_likely: false, shape: 'talking_head_or_slide_shaped', reasons }; }
  if (hasPromo) { reasons.push('promo_or_announcement_metadata'); return { score: score - 4, clean_likely: false, shape: 'promo_or_announcement', reasons }; }
  const cleanLikely = score >= 2;
  if (!cleanLikely) reasons.push('low_clean_visual_signal');
  return { score, clean_likely: cleanLikely, shape: cleanLikely ? 'expected_clean_gameplay_or_visual' : 'low_clean_visual_supply', reasons };
}

export async function discoverLiveTrendCcSources({ entityName = '', entityTokens = [], fetchImpl = fetch, youtubeApiKey = process.env.YOUTUBE_API_KEY || process.env.YT_API_KEY || process.env.YOUTUBE_DATA_API_KEY || '', platform = '', entityKind = 'primary' } = {}) {
  const entity = String(entityName || (entityTokens || []).join(' ') || '').trim();
  const tokens = (entityTokens || []).map((t) => String(t || '').trim()).filter(Boolean);
  const yt = youtubeApiKey
    ? await searchYoutubeCreativeCommons({ entity, tokens, fetchImpl, apiKey: youtubeApiKey })
    : await searchYoutubeCreativeCommonsKeyless({ entity, tokens });
  const [ody, ia, wm, pt, nasa] = await Promise.all([
    searchOdyseeEntityCc({ entity, tokens, fetchImpl }),
    withTimeout(searchArchiveOrgEntityCc({ entity, tokens, fetchImpl, entityKind }), 45000, { sources: [], check: ARCHIVE_ORG_CC_CHECK, searchAttempts: 1, rejected: { archive_search_timeout: 1 }, error: 'archive.org search timeout' }),
    withTimeout(searchWikimediaEntityCc({ entity, tokens, fetchImpl, entityKind }), 45000, { sources: [], check: WIKIMEDIA_CC_CHECK, searchAttempts: 1, rejected: { wikimedia_search_timeout: 1 }, error: 'wikimedia search timeout' }),
    withTimeout(searchPeerTubeEntityCc({ entity, tokens, fetchImpl }), 12000, { sources: [], check: PEERTUBE_CC_CHECK, searchAttempts: 1, rejected: { peertube_search_timeout: 1 }, error: 'peertube search timeout' }),
    withTimeout(searchNasaEntityCc({ entity, tokens, fetchImpl }), 20000, { sources: [], check: NASA_VIDEO_CC_CHECK, searchAttempts: 1, rejected: { nasa_search_timeout: 1 }, error: 'nasa search timeout' })
  ]);
  const titleOverlapRejected = [];
  const all = [...yt.sources, ...ody.sources, ...ia.sources, ...wm.sources, ...pt.sources, ...nasa.sources];
  const sources = all.filter((s) => {
    if (titleHasEntityTokenOverlap(s.source_title, entity, tokens)) return true;
    titleOverlapRejected.push(s.source_id);
    return false;
  });
  // Rank candidates by title match strength: more entity-token overlap and exact phrase first.
  sources.sort((a, b) => titleEntityMatchScore(b.source_title, entity, tokens) - titleEntityMatchScore(a.source_title, entity, tokens));
  const candidateCountsBySource = { youtube_cc: 0, odysee_cc: 0, internet_archive: 0, wikimedia: 0, peertube: 0, nasa_video: 0 };
  for (const s of sources) candidateCountsBySource[s.origin_platform] = (candidateCountsBySource[s.origin_platform] || 0) + 1;
  const preTitleCountsBySource = {};
  for (const s of all) preTitleCountsBySource[s.origin_platform] = (preTitleCountsBySource[s.origin_platform] || 0) + 1;
  const assessments = sources.map((s) => ({ source_id: s.source_id, origin_platform: s.origin_platform, creator: s.creator || null, title: s.source_title || null, ...scoreCandidateVisualSupply(s, { entityKind }) }));
  const cleanAssessments = assessments.filter((a) => a.clean_likely);
  const precheckBySource = {};
  for (const a of cleanAssessments) precheckBySource[a.origin_platform] = (precheckBySource[a.origin_platform] || 0) + 1;
  const expectedCleanCreators = new Set(cleanAssessments.map((a) => String(a.creator || '').trim().toLowerCase()).filter(Boolean));
  const visualSupply = {
    entity_kind: entityKind || 'primary',
    total_candidates: sources.length,
    expected_clean_candidates: cleanAssessments.length,
    expected_clean_creators: expectedCleanCreators.size,
    expected_clean_creator_names: [...new Set(cleanAssessments.map((a) => String(a.creator || '').trim()).filter(Boolean))].slice(0, 30),
    expected_clean_by_source: precheckBySource,
    talking_head_or_slide_shaped: assessments.filter((a) => a.shape === 'talking_head_or_slide_shaped').length,
    promo_or_announcement: assessments.filter((a) => a.shape === 'promo_or_announcement').length,
    low_clean_visual_supply: assessments.filter((a) => a.shape === 'low_clean_visual_supply').length,
    expected_clean_source_ids: cleanAssessments.map((a) => a.source_id),
    sample: assessments.slice(0, 20)
  };
  const ccChecksUsed = [yt.check, ody.check, ia.check, wm.check, pt.check, nasa.check];
  if (yt.rejected?.licensed_content_unverifiable !== undefined) ccChecksUsed.push('youtube_keyless_contentDetails.licensedContent_unavailable_recorded');
  return {
    sources,
    cc_checks_used: [...new Set(ccChecksUsed.filter(Boolean))],
    cc_check_used: youtubeApiKey ? YT_CC_SEARCH_LICENSE_CHECK : YT_CC_KEYLESS_CHECK,
    youtube_check: youtubeApiKey ? YT_CC_SEARCH_LICENSE_CHECK : YT_CC_KEYLESS_CHECK,
    odysee_check: ODYSEE_CC_LICENSE_CHECK,
    archive_org_check: ARCHIVE_ORG_CC_CHECK,
    wikimedia_check: WIKIMEDIA_CC_CHECK,
    peertube_check: PEERTUBE_CC_CHECK,
    nasa_video_check: NASA_VIDEO_CC_CHECK,
    candidate_counts_by_source: candidateCountsBySource,
    visual_supply: visualSupply,
    pre_title_candidate_counts_by_source: preTitleCountsBySource,
    search_attempts: Number(yt.searchAttempts || 0) + Number(ody.searchAttempts || 0) + Number(ia.searchAttempts || 0) + Number(wm.searchAttempts || 0) + Number(pt.searchAttempts || 0) + Number(nasa.searchAttempts || 0),
    bot_block_search_errors: Number(yt.botBlockErrors || 0) + Number(ody.botBlockErrors || 0),
    rejected: { ...sumRejected(yt.rejected, ody.rejected, ia.rejected, wm.rejected, pt.rejected, nasa.rejected), title_no_entity_overlap: titleOverlapRejected.length },
    title_overlap_rejected_source_ids: titleOverlapRejected,
    errors: [yt.error, ody.error, ia.error, wm.error, pt.error, nasa.error].filter(Boolean),
    platform
  };
}

export async function discoverCcSources({ gameQuery = 'xonotic', topicSlug = 'any', topicTerms = [], targetVideos = 200, maxSourceBytes = DEFAULT_MAX_SOURCE_BYTES, enableYtDlp = false, fetchImpl = fetch }) {
  const sources = [];
  const seenIds = new Set();
  const pushUnique = (item) => { if (!seenIds.has(item.source_id)) { seenIds.add(item.source_id); sources.push(item); } };
  const terms = topicTerms.length ? topicTerms : [gameQuery];
  const pack = TOPIC_SOURCE_PACKS[topicSlug] || null;
  const cliQueries = String(gameQuery || '').split(/[|;]/).map((s) => s.trim()).filter(Boolean);

  const nasaQueries = [...new Set([
    ...((['spacex-launch', 'iss-earth-4k', 'earth-storms-nature', 'deep-space-cosmos', 'aviation-flight-4k'].includes(topicSlug) || /nasa|spacex|rocket|iss|starship|falcon|earth|orbit|mars|moon|solar|volcano|hurricane|flight/i.test(gameQuery)) ? cliQueries : []),
    ...(pack?.nasaQueries || [])
  ])];
  for (const nq of nasaQueries) {
    if (sources.length >= targetVideos) break;
    const tmpNasa = [];
    try { await fetchNasaVideoLibrary(nq, topicSlug, terms, fetchImpl, tmpNasa); } catch {}
    for (const s of tmpNasa) pushUnique(s);
  }

  const wmQueries = [...new Set([...cliQueries, ...(pack?.wikimediaQueries || [])])];
  for (const wq of wmQueries) {
    if (sources.length >= targetVideos) break;
    const tmpWm = [];
    try { await fetchWmTopicPaginated(wq, topicSlug, terms, maxSourceBytes, fetchImpl, tmpWm); } catch {}
    for (const s of tmpWm) pushUnique(s);
  }

  if (pack?.wikimediaCategories?.length && sources.length < targetVideos) {
    const tmpCat = [];
    try { await fetchWmCategories(pack.wikimediaCategories, topicSlug, terms, maxSourceBytes, fetchImpl, tmpCat); } catch {}
    for (const s of tmpCat) pushUnique(s);
  }

  const sepiaQueries = [...new Set([...cliQueries, ...(pack?.sepiasearchQueries || [])])];
  for (const sq of sepiaQueries) {
    if (sources.length >= targetVideos) break;
    for (const start of [0, 30]) {
      if (sources.length >= targetVideos) break;
      try {
        const ptUrl = `https://sepiasearch.org/api/v1/search/videos?search=${encodeURIComponent(sq)}&licenceOneOf=1&licenceOneOf=2&licenceOneOf=7&isLive=false&nsfw=false&durationMin=27&count=30&start=${start}`;
        const ptRes = await fetchImpl(ptUrl, { headers: { 'User-Agent': USER_AGENT } });
        if (!ptRes.ok) break;
        const data = (await ptRes.json()).data || [];
        if (!data.length) break;
        for (const v of data) {
          if (v.isLive || v.nsfw) continue;
          if (Number(v.duration || 0) > 0 && Number(v.duration) < 26.5) continue;
          if (!sourceMatchesTopic(`${v.name || ''} ${v.description || ''}`, topicSlug, terms, false)) continue;
          const detailsUrl = `https://${v.account?.host}/api/v1/videos/${v.uuid}`;
          const dRes = await fetchImpl(detailsUrl, { headers: { 'User-Agent': USER_AGENT } });
          if (!dRes.ok) continue;
          const d = await dRes.json();
          if (d.isLive || d.nsfw) continue;
          const licId = Number(d.licence?.id || 0);
          if (![1, 2, 7].includes(licId)) continue;
          const f = (d.files || []).filter((x) => Number(x.resolution?.id || 0) >= 1080 && (x.fileDownloadUrl || x.fileUrl) && (!x.size || Number(x.size) <= maxSourceBytes)).sort((a, b) => Number(a.size || 0) - Number(b.size || 0))[0];
          const hlsFiles = (d.streamingPlaylists || []).flatMap((p) => p.files || []);
          const hf = hlsFiles.filter((x) => Number(x.resolution?.id || 0) >= 1080 && (x.fileDownloadUrl || x.fileUrl) && x.hasVideo !== false && x.hasAudio !== false && Number(x.size || 0) <= 4 * maxSourceBytes).sort((a, b) => Number(a.size || 0) - Number(b.size || 0))[0];
          if (!f && !hf) continue;
          const media = f || hf;
          const basis = licId === 2 ? 'CC-BY-SA' : (licId === 7 ? 'CC0' : 'CC-BY');
          pushUnique({
            source_id: `pt_${v.uuid}`, origin_platform: 'peertube',
            creator: String(v.channel?.displayName || v.account?.name || v.uuid).slice(0, 160),
            source_title: String(v.name || sq), source_url: v.url, evidence_url: detailsUrl,
            media_url: media.fileDownloadUrl || media.fileUrl, known_bytes: Number(media.size || 0), license_basis: basis,
            partial_download: !f, duration_hint: Number(v.duration || 0),
            license_url: basis === 'CC0' ? 'https://creativecommons.org/publicdomain/zero/1.0/' : (basis === 'CC-BY-SA' ? 'https://creativecommons.org/licenses/by-sa/4.0/' : 'https://creativecommons.org/licenses/by/4.0/'),
            raw_doc: { uuid: v.uuid, size: media.size, licence: d.licence, hls: !f }
          });
        }
      } catch {}
    }
  }

  for (let page = 1; page <= 2; page += 1) {
    if (sources.length >= targetVideos) break;
    const primaryQ = cliQueries[0] || gameQuery;
    const iaUrl = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(`mediatype:movies AND (${primaryQ}) AND (licenseurl:*creativecommons* OR licenseurl:*publicdomain*) AND -licenseurl:*nc* AND -licenseurl:*nd*`)}&fl[]=identifier,title,description,subject,creator,licenseurl&rows=35&page=${page}&output=json`;
    try {
      const iaRes = await fetchImpl(iaUrl, { headers: { 'User-Agent': USER_AGENT } });
      if (!iaRes.ok) break;
      const docs = (await iaRes.json()).response?.docs || [];
      if (!docs.length) break;
      for (const doc of docs) {
        const licUrl = String(doc.licenseurl || '');
        if (!ALLOWED_CC_URL_RE.test(licUrl) || FORBIDDEN_LIC_RE.test(licUrl)) continue;
        const docText = `${doc.title || ''} ${doc.description || ''} ${Array.isArray(doc.subject) ? doc.subject.join(' ') : (doc.subject || '')}`;
        if (!sourceMatchesTopic(docText, topicSlug, terms, false)) continue;
        const metaUrl = `https://archive.org/metadata/${encodeURIComponent(doc.identifier)}`;
        const mRes = await fetchImpl(metaUrl, { headers: { 'User-Agent': USER_AGENT } });
        if (!mRes.ok) continue;
        const meta = await mRes.json();
        const vidFile = (meta.files || []).filter((f) => /\.(mp4|webm|mkv)$/i.test(f.name || '') && (f.width === undefined || Number(f.width) >= 1920) && (f.length === undefined || Number(f.length) >= 26.5) && Number(f.size || 0) > 0 && Number(f.size) <= 4 * maxSourceBytes).sort((a, b) => (a.source === 'derivative' ? 0 : 1) - (b.source === 'derivative' ? 0 : 1) || Number(a.size) - Number(b.size))[0];
        if (!vidFile) continue;
        const basis = /by-sa/i.test(licUrl) ? 'CC-BY-SA' : (/zero|mark/i.test(licUrl) ? 'CC0' : 'CC-BY');
        pushUnique({
          source_id: `ia_${doc.identifier}`, origin_platform: 'internet_archive',
          creator: String(doc.creator || doc.identifier).slice(0, 160),
          source_title: String(doc.title || doc.identifier),
          source_url: `https://archive.org/details/${encodeURIComponent(doc.identifier)}`, evidence_url: metaUrl,
          media_url: `https://archive.org/download/${encodeURIComponent(doc.identifier)}/${encodeURIComponent(vidFile.name)}`,
          known_bytes: Number(vidFile.size), license_basis: basis, license_url: licUrl, raw_doc: doc, partial_download: Number(vidFile.size) > maxSourceBytes, duration_hint: Number(vidFile.length || 0)
        });
      }
    } catch {}
  }

  if (enableYtDlp && hasYtDlp()) {
    const ytQueries = [`${cliQueries[0] || gameQuery} no commentary gameplay 1080p`, `${cliQueries[0] || gameQuery} raw footage 4k`];
    for (const q of ytQueries) {
      if (sources.length >= targetVideos) break;
      try {
        const ytSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=EgIwAQ%253D%253D`;
        const list = JSON.parse(execFileSync('yt-dlp', ['--flat-playlist', '--dump-single-json', '--playlist-end', '20', ytSearchUrl], { encoding: 'utf8', timeout: 30000 }));
        for (const entry of list.entries || []) {
          const vUrl = `https://www.youtube.com/watch?v=${entry.id}`;
          if (seenIds.has(`ytcc_${entry.id}`)) continue;
          try {
            const info = JSON.parse(execFileSync('yt-dlp', ['--dump-json', '--no-playlist', vUrl], { encoding: 'utf8', timeout: 20000 }));
            if (!/Creative Commons/i.test(info.license || '')) continue;
            if (Number(info.height || 0) < 1080 || Number(info.duration || 0) < 60) continue;
            if (!sourceMatchesTopic(`${info.title || ''} ${info.description || ''} ${(info.tags || []).join(' ')}`, topicSlug, terms, false)) continue;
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

  // Prefer creator diversity & direct smaller files first so single-source timeouts don't stall yield
  sources.sort((a, b) => (Number(Boolean(a.partial_download)) - Number(Boolean(b.partial_download))) || ((a.known_bytes || maxSourceBytes) - (b.known_bytes || maxSourceBytes)));
  return sources;
}

function classifyRejectReason(errMsg) {
  const m = String(errMsg || '');
  if (m.includes('TALKING_HEAD_OR_FACE_DETECTED')) return 'visual_face';
  if (m.includes('STATIC_SLIDE_OR_TEXT_CARD')) return 'visual_static_slide';
  if (m.includes('UNIFORM_RATING_OR_SOLID_CARD')) return 'visual_solid_card';
  if (m.includes('DARK_OR_BLOWN_FRAME')) return 'visual_dark_or_blown';
  if (m.includes('STATIC_CORNER_LOGO_OR_LOWER_THIRD')) return 'visual_logo_or_ticker';
  if (m.includes('SPEECH_PROB_HIGH')) return 'audio_speech';
  if (m.includes('BELOW_1080P')) return 'below_1080p';
  if (m.includes('TOO_SHORT')) return 'too_short';
  if (m.includes('DHASH_COLLISION')) return 'dhash_dup';
  if (m.includes('EXCEEDS_SIZE_CAP')) return 'size_cap';
  return 'download_or_other';
}

export async function harvestAndVerify80Clips({
  gameQuery = 'xonotic', topicSlug = 'any', topicName = '', topicTerms = [],
  entityName = '', entityTokens = [], platform = '', entityKind = 'primary', harvestLiveTrend = false, youtubeApiKey = '',
  targetCount = 40, strictTarget = false, segmentDurationSec = 26, segmentStepSec = 42,
  introSkipSec = 8, outroMarginSec = 6, minSegmentSec = 24.5,
  maxSourceBytes = DEFAULT_MAX_SOURCE_BYTES, maxTotalDownloadBytes = 2147483648, timeBudgetSec = 1200,
  enableYtDlp = false, downloadPaceMs = 0, downloadDir = 'tmp/cc-pool', registryPath = 'PROVENANCE_REGISTRY.jsonl',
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

  const rejectCachePath = path.join(path.dirname(outPoolPath), 'rejected-urls-cache.json');
  let rejectCache = {};
  try { rejectCache = JSON.parse(fs.readFileSync(rejectCachePath, 'utf8')); } catch { rejectCache = {}; }

  const existingForTopic = existingPoolClips.filter((c) => topicSlug === 'any' || c.topic_slug === topicSlug);
  const dhashes = existingForTopic.map((c) => c.keyframe_dhash_hex).filter(Boolean);
  const creatorCounts = new Map();
  for (const c of existingForTopic) creatorCounts.set(c.broadcaster_id, (creatorCounts.get(c.broadcaster_id) || 0) + 1);

  let liveDiscovery = null;
  const sources = harvestLiveTrend
    ? ((liveDiscovery = await discoverLiveTrendCcSources({
        entityName: entityName || gameQuery,
        entityTokens: entityTokens.length ? entityTokens : topicTerms,
        entityKind,
        fetchImpl,
        youtubeApiKey: youtubeApiKey || process.env.YOUTUBE_API_KEY || process.env.YT_API_KEY || process.env.YOUTUBE_DATA_API_KEY || '',
        platform
      })).sources || [])
    : await discoverCcSources({ gameQuery, topicSlug, topicTerms, targetVideos: 260, maxSourceBytes, enableYtDlp, fetchImpl });
  const ccChecksUsed = new Set(liveDiscovery?.cc_checks_used || []);
  for (const src of sources) if (src.cc_check) ccChecksUsed.add(src.cc_check);
  let downloadAttempts = 0;
  let botBlockAttempts = Number(liveDiscovery?.bot_block_search_errors || 0);
  let botBlockAborted = false;
  let ytRouteBotAborted = false;
  let botAbortReason = null;
  // Direct CC sources (archive.org, Wikimedia, PeerTube) do not use YouTube or yt-dlp.
  // Try them first so a YouTube bot block cannot abort a harvest that direct routes can fill.
  const sourceVisualScores = new Map(sources.map((s) => [s.source_id, scoreCandidateVisualSupply(s, { entityKind })]));
  const orderedSources = harvestLiveTrend
    ? [...sources].sort((a, b) => (Number(Boolean(a.use_yt_dlp)) - Number(Boolean(b.use_yt_dlp)))
      || (Number(Boolean(sourceVisualScores.get(b.source_id)?.clean_likely)) - Number(Boolean(sourceVisualScores.get(a.source_id)?.clean_likely))))
    : sources;
  const hasDirectSources = orderedSources.some((s) => !s.use_yt_dlp);
  if (liveDiscovery && botBlockRateExceeded(liveDiscovery.search_attempts, liveDiscovery.bot_block_search_errors)) {
    if (hasDirectSources) {
      ytRouteBotAborted = true;
    } else {
      botBlockAborted = true;
      botAbortReason = 'bot_block_rate_exceeded';
    }
  }
  const verifiedRecords = [];
  const poolClips = [];
  const rejectionStats = {};
  let totalDownloadedBytes = 0;
  let rejectCacheDirty = false;
  await fsp.mkdir(downloadDir, { recursive: true });
  const freeInstanceLists = harvestLiveTrend
    ? await resolveFreeInstanceLists({ fetchImpl, timeoutMs: 20000 })
    : { invidious: [], piped: [], sources: {} };
  const downloadStrategyStats = emptyStrategyStats();
  const downloadRoutes = [];
  const downloadAttemptDetails = [];
  if (ccDiagnostic) {
    ccDiagnostic.free_instance_lists = ccDiagnostic.free_instance_lists || [];
    ccDiagnostic.free_instance_lists.push({ platform, entityName, ...freeInstanceLists.sources });
    persistCcDiagnostic();
  }

  for (let srcIndex = 0; srcIndex < orderedSources.length; srcIndex += 1) {
    const src = orderedSources[srcIndex];
    if (botBlockAborted) break;
    if (ytRouteBotAborted && src.use_yt_dlp) {
      rejectionStats.yt_route_bot_aborted_skip = (rejectionStats.yt_route_bot_aborted_skip || 0) + 1;
      continue;
    }
    if ((existingForTopic.length + verifiedRecords.length) >= targetCount) break;
    if (totalDownloadedBytes >= maxTotalDownloadBytes || (Date.now() - startedMs) >= budgetMs) break;
    if ((creatorCounts.get(src.creator) || 0) >= MAX_PER_CREATOR) continue;
    if (rejectCache[src.source_id]) {
      rejectionStats.cached_skip = (rejectionStats.cached_skip || 0) + 1;
      continue;
    }
    if (src.known_bytes && src.known_bytes > maxSourceBytes && !src.partial_download) continue;

    const ext = src.media_url.toLowerCase().includes('.webm') ? '.webm' : '.mp4';
    const rawPath = path.join(downloadDir, `${src.source_id}_src${ext}`);
    if (harvestLiveTrend && downloadPaceMs > 0 && downloadAttempts > 0) {
      const remaining = budgetMs - (Date.now() - startedMs);
      if (remaining <= 0) break;
      await sleepMs(Math.min(downloadPaceMs, remaining));
    }
    downloadAttempts += 1;
    let ytDlpArgv = null;
    let downloadRoute = null;
    let strategyAttempts = [];
    try {
      if (src.partial_download) {
        const capSec = Math.min(Math.max(Number(src.duration_hint || 0), introSkipSec + segmentDurationSec + outroMarginSec), 130);
        execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-user_agent', USER_AGENT, '-t', String(capSec), '-i', src.media_url, '-c', 'copy', rawPath], { stdio: 'ignore', timeout: 180000 });
        totalDownloadedBytes += (await fsp.stat(rawPath)).size;
        downloadRoute = { strategy: 'direct_ffmpeg_partial', instance: null };
      } else if (src.use_yt_dlp) {
        const videoId = src.raw_doc?.id || (/(?:v=|youtu\.be\/|\/shorts\/)([A-Za-z0-9_-]{11})/.exec(String(src.source_url || '')) || [])[1] || null;
        const ytDlpRunner = (outPath) => {
          const endSec = Math.min(320, Math.max(120, Math.floor((src.duration_hint || 240) - outroMarginSec)));
          ytDlpArgv = ['--no-playlist', '--download-sections', `*00:00:08-00:${String(Math.floor(endSec / 60)).padStart(2, '0')}:${String(endSec % 60).padStart(2, '0')}`, '--max-filesize', '180M', '-f', 'bestvideo[height>=1080][ext=mp4]+bestaudio[ext=m4a]/best[height>=1080]', '--merge-output-format', 'mp4', '-o', outPath, src.media_url];
          if (ccDiagnostic) {
            const run = spawnSync('yt-dlp', ytDlpArgv, { encoding: 'utf8', timeout: 90000, maxBuffer: 64 * 1024 * 1024 });
            if (run.error) { run.error.status = run.status; run.error.signal = run.signal; run.error.stdout = run.stdout; run.error.stderr = run.stderr; throw run.error; }
            if (run.status !== 0) {
              const err = new Error(`Command failed: yt-dlp ${ytDlpArgv.join(' ')}`);
              err.status = run.status; err.signal = run.signal; err.stdout = run.stdout; err.stderr = run.stderr;
              throw err;
            }
          } else {
            execFileSync('yt-dlp', ytDlpArgv, { stdio: 'ignore', timeout: 90000 });
          }
          return outPath;
        };
        const dl = await downloadYoutubeVideoWithStrategies({
          videoId, destPath: rawPath, fetchImpl, ytDlpRunner,
          invidiousInstances: freeInstanceLists.invidious, pipedInstances: freeInstanceLists.piped,
          timeoutMs: 20000, mediaTimeoutMs: 90000, maxBytes: maxSourceBytes, minDurationSec: 1,
          strategyStats: downloadStrategyStats
        });
        strategyAttempts = dl.attempts;
        downloadRoute = { strategy: dl.strategy, instance: dl.instance };
        downloadAttemptDetails.push({ source_id: src.source_id, video_id: videoId, attempts: dl.attempts });
        if (ccDiagnostic) {
          ccDiagnostic.download_routes = ccDiagnostic.download_routes || [];
          ccDiagnostic.download_routes.push({ source_id: src.source_id, video_id: videoId, route: dl.route, strategy: dl.strategy, instance: dl.instance, title: src.source_title, creator: src.creator });
          persistCcDiagnostic();
        }
        totalDownloadedBytes += (await fsp.stat(rawPath)).size;
      } else {
        const dl = await downloadFileStream({ url: src.media_url, destPath: rawPath, maxBytes: maxSourceBytes, fetchImpl });
        totalDownloadedBytes += dl.bytes;
        downloadRoute = { strategy: 'direct_http', instance: null };
      }

      const srcMeta = probeSourceStreams(rawPath);
      const dur = Number(srcMeta.duration_s || 0);
      if (srcMeta.width < 1920 || srcMeta.height < 1080 || dur < minSegmentSec) {
        const rKey = srcMeta.width < 1920 || srcMeta.height < 1080 ? 'below_1080p' : 'too_short';
        rejectionStats[rKey] = (rejectionStats[rKey] || 0) + 1;
        rejectCache[src.source_id] = { reason: rKey, at: new Date().toISOString() };
        rejectCacheDirty = true;
        continue;
      }

      // Adaptive intro/outro margin so clean 26.2s..39.9s 4K Wikimedia timelapses are NOT discarded
      let effectiveOutro = outroMarginSec;
      let effectiveIntro = introSkipSec;
      let effectiveSegDur = segmentDurationSec;
      if (dur < introSkipSec + segmentDurationSec + outroMarginSec) {
        effectiveOutro = dur >= 30 ? 1.5 : 0.3;
        effectiveIntro = Math.max(0, Math.min(introSkipSec, Number((dur - segmentDurationSec - effectiveOutro).toFixed(2))));
        effectiveSegDur = Math.min(segmentDurationSec, Number((dur - effectiveIntro - effectiveOutro).toFixed(2)));
      }
      const usableEnd = dur - effectiveOutro;
      if (usableEnd - effectiveIntro < minSegmentSec || effectiveSegDur < minSegmentSec) {
        rejectionStats.too_short = (rejectionStats.too_short || 0) + 1;
        rejectCache[src.source_id] = { reason: 'too_short', at: new Date().toISOString() };
        rejectCacheDirty = true;
        continue;
      }

      const maxSlices = Math.min(
        MAX_SEGMENTS_PER_SOURCE,
        MAX_PER_CREATOR,
        Math.floor((usableEnd - effectiveIntro - effectiveSegDur) / segmentStepSec) + 1
      );
      let passedFromThisSource = 0;
      for (let s = 0; s < Math.max(1, maxSlices) && (existingForTopic.length + verifiedRecords.length) < targetCount; s += 1) {
        if ((creatorCounts.get(src.creator) || 0) >= MAX_PER_CREATOR) break;
        const clipKey = `${src.source_id}_seg${String(s + 1).padStart(2, '0')}`.replace(/[^A-Za-z0-9_.:-]/g, '_');
        if (existingKeys.has(clipKey)) continue;
        const startSec = Number((effectiveIntro + (s * segmentStepSec)).toFixed(2));
        const segPath = path.join(downloadDir, `${clipKey}.mp4`);
        try {
          cutSegment1080p({ srcPath: rawPath, outPath: segPath, startSec, durationSec: effectiveSegDur });
          const metrics = await verifyAndMeasureSegment({ segPath, existingDHashes: dhashes, minDurationSec: minSegmentSec, videoMetricsRunner, visualAuditRunner });
          const cls = topicSlug !== 'any'
            ? { topic_slug: topicSlug, topic_name: topicName || (TOPIC_CATALOG.find((t) => t.topic_slug === topicSlug)?.topic_name) || topicSlug, hits: topicTerms }
            : classifyTextTopic(src.source_title || '');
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
          passedFromThisSource += 1;
          poolClips.push({
            clip_id: clipKey, clip_key: clipKey, broadcaster_id: src.creator, broadcaster_name: src.creator,
            vod_id: src.source_url, vod_offset_s: startSec, local_path: segPath, media_url: src.media_url,
            source_title: src.source_title || gameQuery, title: src.source_title || gameQuery,
            topic_slug: cls.topic_slug, topic_name: cls.topic_name, topic_tags: cls.hits || [],
            source_license: src.license_basis, attribution_text: entry.attribution,
            download_route: downloadRoute?.strategy || null, download_instance: downloadRoute?.instance || null,
            ...metrics
          });
          const routeEntry = { source_id: src.source_id, clip_key: clipKey, strategy: downloadRoute?.strategy || null, instance: downloadRoute?.instance || null };
          downloadRoutes.push(routeEntry);
          if (ccDiagnostic) {
            ccDiagnostic.download_routes = ccDiagnostic.download_routes || [];
            ccDiagnostic.download_routes.push(routeEntry);
            persistCcDiagnostic();
          }
        } catch (e) {
          const rKey = classifyRejectReason(e.message);
          rejectionStats[rKey] = (rejectionStats[rKey] || 0) + 1;
          console.log('CC_SEG_REJECT', clipKey, '|', rKey, '|', src.creator, '|', src.source_title, '|', String(e.message).slice(0, 180));
          await fsp.rm(segPath, { force: true });
          if (s === 0 && passedFromThisSource === 0) {
            rejectCache[src.source_id] = { reason: rKey, at: new Date().toISOString() };
            rejectCacheDirty = true;
            break;
          }
        }
      }
    } catch (e) {
      const rKey = classifyRejectReason(e.message);
      rejectionStats[rKey] = (rejectionStats[rKey] || 0) + 1;
      rejectCache[src.source_id] = { reason: rKey, at: new Date().toISOString() };
      rejectCacheDirty = true;
      const fullMsg = `${e?.message || ''} ${e?.stderr || ''}`;
      if (isBotBlockError(fullMsg)) botBlockAttempts += 1;
      console.log('CC_SRC_FAIL', src.source_id, '|', rKey, '|', src.creator, '|', src.source_title, '|', String(e.message).slice(0, 160));
      if (ccDiagnostic) {
        ccDiagnostic.download_strategy_failures = ccDiagnostic.download_strategy_failures || [];
        if (ccDiagnostic.download_strategy_failures.length < 30) {
          ccDiagnostic.download_strategy_failures.push({
            source_id: src.source_id, source_title: src.source_title, creator: src.creator, media_url: src.media_url,
            attempts: e?.attempts || strategyAttempts || [], classified_reason: rKey, bot_block_detected: isBotBlockError(fullMsg)
          });
        }
      }
      if (ccDiagnostic && ccDiagnostic.download_failures.length < 30) {
        ccDiagnostic.download_failures.push({
          source_id: src.source_id,
          source_title: src.source_title,
          creator: src.creator,
          media_url: src.media_url,
          command: ytDlpArgv ? ['yt-dlp', ...ytDlpArgv] : null,
          exit_code: e?.status ?? null,
          signal: e?.signal ?? null,
          stderr: e?.stderr === undefined || e?.stderr === null ? null : String(e.stderr),
          stdout: e?.stdout === undefined || e?.stdout === null ? null : String(e.stdout),
          error_message: String(e?.message || ''),
          strategy_attempts: e?.attempts || strategyAttempts || [],
          classified_reason: rKey,
          bot_block_detected: isBotBlockError(fullMsg)
        });
        persistCcDiagnostic();
      }
      const totalAttempts = downloadAttempts + Number(liveDiscovery?.search_attempts || 0);
      const totalBot = botBlockAttempts;
      if (botBlockRateExceeded(totalAttempts, totalBot)) {
        const remainingDirect = orderedSources.slice(srcIndex + 1).some((s) => !s.use_yt_dlp);
        if (remainingDirect) {
          ytRouteBotAborted = true;
        } else {
          botBlockAborted = true;
          botAbortReason = 'bot_block_rate_exceeded';
          break;
        }
      }
    } finally {
      await fsp.rm(rawPath, { force: true }).catch(() => {});
    }
  }

  if (rejectCacheDirty) {
    await fsp.mkdir(path.dirname(rejectCachePath), { recursive: true });
    await fsp.writeFile(rejectCachePath, JSON.stringify(rejectCache, null, 2) + '\n', 'utf8').catch(() => {});
  }

  if (ccDiagnostic) {
    ccDiagnostic.harvest_summaries = ccDiagnostic.harvest_summaries || [];
    ccDiagnostic.harvest_summaries.push({
      platform, gameQuery, entityName, entityTokens, topicSlug, topicTerms,
      candidates_found: sources.length, live_rejected: liveDiscovery?.rejected || null,
      download_attempts: downloadAttempts, clean_matches: verifiedRecords.length,
      distinct_creators: creatorCounts.size, newly_added: verifiedRecords.length,
      rejection_stats: rejectionStats, bot_block_attempts: botBlockAttempts,
      bot_block_aborted: botBlockAborted, yt_route_bot_aborted: ytRouteBotAborted, abort_reason: botAbortReason,
      candidate_counts_by_source: liveDiscovery?.candidate_counts_by_source || null,
      visual_supply: liveDiscovery?.visual_supply || null,
      download_strategy_stats: downloadStrategyStats, download_routes: downloadRoutes,
      free_instance_lists: freeInstanceLists.sources
    });
    persistCcDiagnostic();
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
  return {
    newly_added: verifiedRecords.length,
    registered: totalTopic,
    total_for_topic: totalTopic,
    distinct_creators: creatorCounts.size,
    topic_slug: topicSlug,
    discovered_candidates: sources.length,
    rejection_stats: rejectionStats,
    outPoolPath,
    harvest_live_trend: Boolean(harvestLiveTrend),
    cc_checks_used: [...ccChecksUsed],
    cc_check_used: liveDiscovery?.cc_check_used || null,
    youtube_check_used: liveDiscovery?.youtube_check || null,
    odysee_check_used: liveDiscovery?.odysee_check || null,
    cc_rejected: liveDiscovery?.rejected || null,
    search_attempts: Number(liveDiscovery?.search_attempts || 0),
    download_attempts: downloadAttempts,
    bot_block_attempts: botBlockAttempts,
    bot_block_rate: botBlockAborted && (downloadAttempts + Number(liveDiscovery?.search_attempts || 0)) > 0
      ? botBlockAttempts / (downloadAttempts + Number(liveDiscovery?.search_attempts || 0))
      : 0,
    bot_block_aborted: botBlockAborted,
    yt_route_bot_aborted: ytRouteBotAborted,
    abort_reason: botAbortReason,
    discovery_errors: liveDiscovery?.errors || [],
    candidate_counts_by_source: liveDiscovery?.candidate_counts_by_source || null,
    visual_supply: liveDiscovery?.visual_supply || null,
    candidates_found: sources.length,
    download_strategy_stats: downloadStrategyStats,
    download_routes: downloadRoutes,
    download_attempt_details: downloadAttemptDetails,
    free_instance_lists: freeInstanceLists.sources
  };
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
    segmentStepSec: Number(flags['seg-step'] || 42),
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
