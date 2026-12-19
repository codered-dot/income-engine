import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { harvestAndVerify80Clips, discoverLiveTrendCcSources, keylessYtDlpLicenseAllowed, botBlockRateExceeded, titleHasEntityTokenOverlap, scoreCandidateVisualSupply } from '../scripts/provenance/collect-cc-clips.mjs';
import { downloadYoutubeVideoWithStrategies, validateDownloadedMediaFile, parseInvidiousInstances, parsePipedInstances } from '../scripts/provenance/free-download-strategies.mjs';
import { resolvePlatformBriefingSubjectsWithHarvest, resolvePlatformBriefingSubjectsSettled } from '../scripts/trends/live-trend-subject-resolver.mjs';

function buildDistinct9x8Pattern(sourceIdx, segCount = 6, segDur = 2) {
  const boxes = [];
  const xs = [0, 213, 427, 640, 853, 1067, 1280, 1493, 1707, 1920];
  for (let s = 0; s < segCount; s += 1) {
    const k = sourceIdx * segCount + s;
    const digest = crypto.createHash('sha256').update(`codered_dhash_grid_${k}`).digest();
    const t0 = s * segDur;
    const t1 = t0 + segDur;
    for (let row = 0; row < 8; row += 1) {
      let p = 128;
      const vals = [p];
      for (let col = 0; col < 8; col += 1) {
        const bit = (digest[row] >> col) & 1;
        p += bit ? -8 : 8;
        vals.push(p);
      }
      for (let col = 0; col < 9; col += 1) {
        const hex = vals[col].toString(16).padStart(2, '0');
        boxes.push(`drawbox=x=${xs[col]}:y=${row * 135}:w=${xs[col + 1] - xs[col]}:h=135:color=0x${hex}${hex}${hex}:t=fill:enable='between(t,${t0},${t1 - 0.05})'`);
      }
    }
  }
  return boxes.join(',');
}

test('brief 38 metadata pre-check marks talking-head/slide supply unclean and game gameplay supply clean', () => {
  const political = scoreCandidateVisualSupply({
    source_title: 'DWeb Virtual Meetup: Decentralized Tech to Resist', creator: 'DWeb SF', duration_hint: 3578,
    raw_doc: { mediatype: 'movies', collection: 'opensource_movies', subject: 'News & Politics', description: 'Talk by organizer at Town Hall' }
  }, { entityKind: 'primary' });
  assert.equal(political.clean_likely, false);
  assert.equal(political.shape, 'talking_head_or_slide_shaped');
  const archiveGame = scoreCandidateVisualSupply({
    source_title: 'Gran Turismo 2 - Castrol Supra GT at the Gran Turismo World League', creator: 'V88 box', duration_hint: 392,
    raw_doc: { mediatype: 'movies', collection: 'opensource_movies', subject: 'Gran Turismo, racing', description: 'Gameplay capture', game_category_search: true }
  }, { entityKind: 'game' });
  assert.equal(archiveGame.clean_likely, true);
  const promo = scoreCandidateVisualSupply({
    source_title: 'Minecraft Trails and Tales Update', creator: 'Xbox MENA', duration_hint: 117,
    raw_doc: { mime: 'video/webm', categories: 'Minecraft', description: 'Official update video' }
  }, { entityKind: 'game' });
  assert.equal(promo.clean_likely, false);
  assert.equal(promo.shape, 'promo_or_announcement');
});

test('harvestAndVerify80Clips skips >maxSourceBytes sources at 0 bytes, normalizes silent streams, and verifies 80 clips', async () => {
  const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'codered-cc-'));
  const mediaFiles = [];
  for (let i = 0; i < 27; i += 1) {
    const mp4 = path.join(tmp, `src_${i}.mp4`);
    const vf = `color=c=gray:s=1920x1080:r=5:d=12,${buildDistinct9x8Pattern(i, 6, 2)},format=yuv420p`;
    // Even-indexed creators emit silent video-only streams (testing silent Wikimedia .webm handling)
    const cmd = ['-y', '-v', 'error', '-f', 'lavfi', '-i', vf];
    if (i % 2 === 1) cmd.push('-f', 'lavfi', '-i', 'anoisesrc=color=pink:amplitude=0.015:sample_rate=48000:d=12');
    cmd.push('-c:v', 'libx264', '-preset', 'ultrafast', '-g', '5', '-crf', '28');
    if (i % 2 === 1) cmd.push('-c:a', 'aac', '-b:a', '128k');
    cmd.push('-shortest', mp4);
    execFileSync('ffmpeg', cmd);
    mediaFiles.push(mp4);
  }

  let hugeDownloadAttempted = false;
  const server = http.createServer(async (req, res) => {
    if (req.url.startsWith('/ia-search')) {
      const docs = [{ identifier: 'huge_8gb_trap', title: '8GB Trap', creator: 'HugeCreator', licenseurl: 'https://creativecommons.org/licenses/by-sa/4.0/' }]
        .concat(mediaFiles.map((_, idx) => ({ identifier: `game_${idx}`, title: `CC Gameplay ${idx}`, creator: `Creator_${idx}`, licenseurl: 'https://creativecommons.org/licenses/by-sa/4.0/' })));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ response: { docs } }));
    }
    if (req.url.includes('huge_8gb_trap') && req.url.startsWith('/ia-meta/')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ files: [{ name: 'huge.mp4', width: 1920, size: String(8.22 * 1024 * 1024 * 1024) }] }));
    }
    if (req.url.includes('huge.mp4')) { hugeDownloadAttempted = true; res.writeHead(500); return res.end(); }
    if (req.url.startsWith('/ia-meta/')) {
      const idx = Number(req.url.split('game_')[1]);
      const st = await fsp.stat(mediaFiles[idx]);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ files: [{ name: `src_${idx}.mp4`, width: 1920, size: String(st.size) }] }));
    }
    if (req.url.startsWith('/dl/')) {
      const idx = Number(req.url.split('src_')[1].replace('.mp4', ''));
      const buf = await fsp.readFile(mediaFiles[idx]);
      res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': String(buf.length) });
      return res.end(buf);
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ query: { pages: {} }, data: [] }));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));

  const stubFetch = (url, opts) => {
    const base = `http://127.0.0.1:${server.address().port}`;
    if (url.includes('archive.org/advancedsearch')) return fetch(`${base}/ia-search`, opts);
    if (url.includes('archive.org/metadata/')) return fetch(`${base}/ia-meta/${url.split('/metadata/')[1]}`, opts);
    if (url.includes('archive.org/download/')) return fetch(`${base}/dl/${url.split('/').pop()}`, opts);
    return fetch(`${base}/empty`, opts);
  };

  try {
    const regPath = path.join(tmp, 'PROVENANCE_REGISTRY.jsonl');
    const res = await harvestAndVerify80Clips({
      gameQuery: 'xonotic', targetCount: 80, segmentDurationSec: 2, segmentStepSec: 2, minSegmentSec: 1.6,
      introSkipSec: 0, outroMarginSec: 0,
      maxSourceBytes: 180 * 1024 * 1024, downloadDir: path.join(tmp, 'segs'), registryPath: regPath,
      outPoolPath: path.join(tmp, 'cc-pool.json'), fetchImpl: stubFetch, videoMetricsRunner: () => 0.01,
      visualAuditRunner: () => ({ ok: true, reasons: [] })
    });
    assert.equal(hugeDownloadAttempted, false);
    assert.equal(res.registered, 80);
    assert.ok(res.distinct_creators >= 12);
  } finally { server.close(); await fsp.rm(tmp, { recursive: true, force: true }); }
});

test('trend resolver tries cache first, harvests the live entity when short, and advances only on shortfall', async () => {
  const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'trend-harvest-'));
  const poolFile = path.join(tmp, 'pool.json');
  const makeClips = (kw, count, offset = 0) => Array.from({ length: count }, (_, i) => ({
    clip_id: `${kw}_${i + offset}`, clip_key: `${kw}_${i + offset}`,
    broadcaster_id: `creator_${(i % 4) + 1}`, source_title: `${kw} raw clip ${i}`, title: `${kw} raw clip ${i}`,
    topic_tags: [kw], width: 1920, height: 1080, duration_s: 26, visual_audit_passed: true, speech_prob: 0,
    crop_area_ratio_9_16: 1, crop_area_ratio_16_9: 1
  }));
  const today = '2026-12-19';
  const evidence = (platform, slug) => ({
    platform, rank: 1, region: 'US', captured_date: today, captured_at_utc: `${today}T08:00:00.000Z`,
    subject_slug: slug, subject_name: slug.replace(/-/g, ' '), normalized_keywords: slug.split('-'),
    evidence_url: `https://${platform}.example/trending`
  });
  fs.writeFileSync(poolFile, JSON.stringify({ clips: [...makeClips('trendwin', 11), ...makeClips('odyseewin', 12)] }));
  const harvestCalls = [];
  const result = await resolvePlatformBriefingSubjectsSettled({
    poolPath: poolFile,
    rootDir: tmp,
    todayUtc: today,
    trendLoader: async ({ platform }) => [evidence(platform, platform === 'youtube' ? 'trendwin' : 'odyseewin')],
    harvestFn: async (req) => {
      harvestCalls.push(req);
      const cur = JSON.parse(fs.readFileSync(poolFile, 'utf8'));
      cur.clips.push(...makeClips('trendwin', 1, 11));
      fs.writeFileSync(poolFile, JSON.stringify(cur));
      return { newly_added: 1, cc_checks_used: ['youtube_videos_list_status.license_contentDetails.licensedContent'], bot_block_aborted: false, download_attempts: 1, bot_block_attempts: 0 };
    },
    allocateFn: (matches) => ({
      short_clips: matches.slice(0, 4), long_clips: matches.slice(4, 12), all_clips: matches.slice(0, 12),
      distinct_broadcasters: new Set(matches.slice(0, 12).map((c) => c.broadcaster_id)).size
    })
  });
  assert.equal(harvestCalls.length, 1);
  assert.equal(harvestCalls[0].topicSlug, 'trendwin');
  assert.equal(harvestCalls[0].targetCount, 12);
  assert.deepEqual(Object.keys(result.resolved).sort(), ['odysee', 'youtube']);
  assert.equal(result.platforms.youtube.status, 'resolved');
  assert.equal(result.platforms.youtube.cache_clips, 11);
  assert.equal(result.platforms.youtube.harvested_clips, 1);
  assert.equal(result.platforms.tiktok.status, 'blocked_source_unreachable_without_login_or_payment');
  assert.equal(result.platforms.rumble.status, 'blocked_source_unreachable_without_login_or_payment');
  await fsp.rm(tmp, { recursive: true, force: true });
});

test('CC-washing guard uses videos.list in batches of 50 and rejects non-creativeCommon or licensedContent!=false', async () => {
  const searches = [];
  const videosCalls = [];
  const fetchImpl = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('/youtube/v3/search')) {
      searches.push(u);
      return { ok: true, status: 200, json: async () => ({ items: Array.from({ length: 52 }, (_, i) => ({ id: { videoId: `vid${i}` } })) }) };
    }
    if (u.includes('/youtube/v3/videos')) {
      videosCalls.push(u);
      const ids = new URL(u).searchParams.get('id').split(',');
      return { ok: true, status: 200, json: async () => ({ items: ids.map((id, i) => ({
        id,
        status: { license: (id === 'vid1' || id === 'vid3' || id === 'vid4') ? 'creativeCommon' : 'standard' },
        contentDetails: { licensedContent: id === 'vid3' ? true : (id === 'vid4' ? undefined : false) },
        snippet: { title: 'GTA gameplay raw', channelTitle: `Creator ${i}`, description: 'GTA gameplay', tags: ['gta'] }
      })) }) };
    }
    if (u.includes('odysee')) {
      return { ok: true, status: 200, json: async () => ({ result: { items: [
        { claim_id: 'c1', name: 'gta-cc', canonical_url: 'https://odysee.com/gta-cc:c1', value: { title: 'GTA gameplay', description: 'GTA', tags: ['gta'], license: 'Creative Commons Attribution 4.0' }, signing_channel: { value: { title: 'Ody Creator' } } },
        { claim_id: 'c2', name: 'gta-none', canonical_url: 'https://odysee.com/gta-none:c2', value: { title: 'GTA gameplay', description: 'GTA', tags: ['gta'], license: 'None' } }
      ] } }) };
    }
    return { ok: false, status: 404, text: async () => '' };
  };
  const live = await discoverLiveTrendCcSources({ entityName: 'GTA', entityTokens: ['gta'], fetchImpl, youtubeApiKey: 'test-key' });
  assert.equal(searches.length, 1);
  assert.match(searches[0], /videoLicense=creativeCommon/);
  assert.equal(videosCalls.length, 2, 'videos.list is batched 50 per call for 52 ids');
  for (const call of videosCalls) {
    const ids = new URL(call).searchParams.get('id').split(',');
    assert.ok(ids.length <= 50);
    assert.match(call, /part=snippet,status,contentDetails/);
  }
  const acceptedYt = live.sources.filter((s) => s.origin_platform === 'youtube_cc');
  assert.equal(acceptedYt.length, 1);
  assert.equal(acceptedYt[0].source_id, 'ytcc_vid1');
  assert.equal(acceptedYt[0].cc_check, 'youtube_videos_list_status.license_contentDetails.licensedContent');
  assert.equal(live.rejected.license_not_creative_common >= 1, true);
  assert.equal(live.rejected.licensed_content_true_or_missing >= 2, true);
  assert.equal(live.sources.some((s) => s.origin_platform === 'odysee_cc' && s.source_id === 'odycc_c1'), true);
  assert.equal(live.sources.some((s) => s.source_id === 'odycc_c2'), false);
  assert.equal(live.rejected.license_not_cc_or_missing, 1);
  assert.equal(live.cc_checks_used.includes('youtube_videos_list_status.license_contentDetails.licensedContent'), true);
  assert.equal(live.cc_checks_used.includes('odysee_claim_search_value.license_cc'), true);
});

test('a candidate kept for harvest must have a title token overlapping the selected entity', async () => {
  const fetchImpl = async (url) => {
    const u = String(url);
    if (u.includes('/youtube/v3/search')) {
      return { ok: true, status: 200, json: async () => ({ items: [
        { id: { videoId: 'vid_unrelated' } },
        { id: { videoId: 'vid_related' } }
      ] }) };
    }
    if (u.includes('/youtube/v3/videos')) {
      return { ok: true, status: 200, json: async () => ({ items: [
        {
          id: 'vid_unrelated', status: { license: 'creativeCommon' }, contentDetails: { licensedContent: false },
          snippet: { title: 'The World Destroyer Was Never Turned Off', channelTitle: 'Unrelated Creator', description: 'Player Minecraft War Nether Overworld clip', tags: ['player', 'minecraft', 'war', 'nether', 'overworld'] }
        },
        {
          id: 'vid_related', status: { license: 'creativeCommon' }, contentDetails: { licensedContent: false },
          snippet: { title: 'Minecraft Nether War Overworld Gameplay', channelTitle: 'Related Creator', description: 'Player Minecraft War Nether Overworld clip', tags: ['player', 'minecraft', 'war', 'nether', 'overworld'] }
        }
      ] }) };
    }
    if (u.includes('odysee')) {
      return { ok: true, status: 200, json: async () => ({ result: { items: [] } }) };
    }
    return { ok: false, status: 404, text: async () => '' };
  };
  const entityName = 'Player Minecraft War Nether Overworld';
  const entityTokens = ['player', 'minecraft', 'war', 'nether', 'overworld'];
  assert.equal(titleHasEntityTokenOverlap('The World Destroyer Was Never Turned Off', entityName, entityTokens), false);
  assert.equal(titleHasEntityTokenOverlap('Minecraft Nether War Overworld Gameplay', entityName, entityTokens), true);
  const live = await discoverLiveTrendCcSources({ entityName, entityTokens, fetchImpl, youtubeApiKey: 'test-key' });
  const ytSources = live.sources.filter((s) => s.origin_platform === 'youtube_cc');
  assert.equal(ytSources.length, 1);
  assert.equal(ytSources[0].source_id, 'ytcc_vid_related');
  assert.equal(live.rejected.title_no_entity_overlap, 1);
  assert.equal(live.sources.some((s) => s.source_id === 'ytcc_vid_unrelated'), false);
  for (const source of live.sources) {
    assert.equal(titleHasEntityTokenOverlap(source.source_title, entityName, entityTokens), true, `candidate ${source.source_id} title lacks entity token overlap`);
  }
});

test('keyless path records the metadata check used and bot-block rate threshold aborts over 30%', () => {
  const cc = keylessYtDlpLicenseAllowed({ license: 'Creative Commons Attribution license (reuse allowed)' });
  assert.equal(cc.ok, true);
  assert.equal(cc.check, 'yt_dlp_search_sp_EgIwAQ_info.license_creativecommons');
  assert.equal(keylessYtDlpLicenseAllowed({ license: 'Standard YouTube License' }).ok, false);
  assert.equal(keylessYtDlpLicenseAllowed({ license: '' }).ok, false);
  assert.equal(botBlockRateExceeded(10, 3), false);
  assert.equal(botBlockRateExceeded(10, 4), true);
  assert.equal(botBlockRateExceeded(1, 1), true);
  assert.equal(botBlockRateExceeded(0, 0), false);
});

test('new free CC sources keep the licence gate: wrong licence rejected, valid CC accepted', async () => {
  const fetchImpl = async (url) => {
    const u = String(url);
    if (u.includes('youtube/v3/search')) return { ok: true, status: 200, json: async () => ({ items: [] }) };
    if (u.includes('odysee')) return { ok: true, status: 200, json: async () => ({ result: { items: [] } }) };
    if (u.includes('archive.org/advancedsearch')) {
      return { ok: true, status: 200, json: async () => ({ response: { docs: [
        { identifier: 'bad_nc', title: 'Minecraft Gameplay NC', description: 'Minecraft gameplay', creator: 'BadCreator', licenseurl: 'https://creativecommons.org/licenses/by-nc/4.0/' },
        { identifier: 'good_by', title: 'Minecraft Gameplay CC', description: 'Minecraft gameplay', creator: 'GoodIACreator', licenseurl: 'https://creativecommons.org/licenses/by/4.0/' }
      ] } }) };
    }
    if (u.includes('archive.org/metadata/good_by')) {
      return { ok: true, status: 200, json: async () => ({ files: [{ name: 'game.mp4', width: 1920, height: 1080, length: '40', size: '1024' }] }) };
    }
    if (u.includes('archive.org/metadata/bad_nc')) return { ok: true, status: 200, json: async () => ({ files: [] }) };
    if (u.includes('commons.wikimedia.org')) {
      return { ok: true, status: 200, json: async () => ({ query: { pages: {
        1: { pageid: 1, title: 'File:Minecraft gameplay closed.webm', imageinfo: [{ url: 'https://commons.wikimedia.org/closed.webm', mime: 'video/webm', width: 1920, height: 1080, duration: 40, size: 1024, descriptionurl: 'https://commons.wikimedia.org/wiki/File:1', extmetadata: { LicenseShortName: { value: 'All rights reserved' }, LicenseUrl: { value: '' }, ImageDescription: { value: 'Minecraft gameplay' } } }] },
        2: { pageid: 2, title: 'File:Minecraft gameplay open.webm', imageinfo: [{ url: 'https://commons.wikimedia.org/open.webm', mime: 'video/webm', width: 1920, height: 1080, duration: 40, size: 1024, descriptionurl: 'https://commons.wikimedia.org/wiki/File:2', extmetadata: { LicenseShortName: { value: 'CC BY-SA 4.0' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0/' }, ImageDescription: { value: 'Minecraft gameplay' } } }] }
      } } }) };
    }
    if (u.includes('sepiasearch.org')) {
      return { ok: true, status: 200, json: async () => ({ data: [
        { uuid: 'pt_bad', name: 'Minecraft Gameplay NC', description: 'Minecraft gameplay', account: { host: 'pt.example' }, duration: 40, url: 'https://pt.example/w/bad' },
        { uuid: 'pt_good', name: 'Minecraft Gameplay CC', description: 'Minecraft gameplay', account: { host: 'pt.example' }, duration: 40, url: 'https://pt.example/w/good' }
      ] }) };
    }
    if (u === 'https://pt.example/api/v1/videos/pt_bad') {
      return { ok: true, status: 200, json: async () => ({ licence: { id: 3 }, files: [{ resolution: { id: 1080 }, fileDownloadUrl: 'https://pt.example/bad.mp4', size: 1024 }] }) };
    }
    if (u === 'https://pt.example/api/v1/videos/pt_good') {
      return { ok: true, status: 200, json: async () => ({ licence: { id: 1 }, files: [{ resolution: { id: 1080 }, fileDownloadUrl: 'https://pt.example/good.mp4', size: 1024 }] }) };
    }
    return { ok: false, status: 404, json: async () => ({}), text: async () => '' };
  };
  const live = await discoverLiveTrendCcSources({
    entityName: 'Minecraft Gameplay', entityTokens: ['minecraft', 'gameplay'], fetchImpl, youtubeApiKey: 'test-key'
  });
  const ids = live.sources.map((s) => s.source_id);
  assert.equal(ids.includes('ia_bad_nc'), false, 'archive.org non-CC licence must be rejected');
  assert.equal(ids.includes('ia_good_by'), true, 'archive.org CC-BY item must be accepted');
  assert.equal(live.sources.some((s) => s.source_id === 'wm_1'), false, 'Wikimedia all-rights item must be rejected');
  assert.equal(live.sources.some((s) => s.source_id === 'wm_2'), true, 'Wikimedia CC-BY-SA item must be accepted');
  assert.equal(ids.includes('pt_pt_bad'), false, 'PeerTube non-CC licence must be rejected');
  assert.equal(ids.includes('pt_pt_good'), true, 'PeerTube CC-BY item must be accepted');
  assert.equal(live.rejected.license_not_cc_or_missing >= 2, true);
  assert.equal(live.candidate_counts_by_source.internet_archive, 1);
  assert.equal(live.candidate_counts_by_source.wikimedia >= 1, true);
  assert.equal(live.candidate_counts_by_source.peertube, 1);
});

test('free download layer falls back from yt-dlp to a working Invidious instance and validates the file', async () => {
  const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'free-dl-'));
  const srcMp4 = path.join(tmp, 'sample.mp4');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=gray:s=1920x1080:r=4:d=3', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', srcMp4]);
  const buf = await fsp.readFile(srcMp4);
  const calls = [];
  const server = http.createServer((req, res) => {
    calls.push(req.url);
    if (req.url === '/inv1/api/v1/videos/vid12345678') { res.writeHead(500); return res.end('down'); }
    if (req.url === '/inv2/api/v1/videos/vid12345678') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      const base = `http://127.0.0.1:${server.address().port}`;
      return res.end(JSON.stringify({ title: 'Minecraft gameplay', formatStreams: [{ url: `${base}/media.mp4`, height: '1080', container: 'mp4' }], adaptiveFormats: [] }));
    }
    if (req.url === '/media.mp4') { res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': String(buf.length) }); return res.end(buf); }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const dest = path.join(tmp, 'out.mp4');
    const stats = {};
    const result = await downloadYoutubeVideoWithStrategies({
      videoId: 'vid12345678', destPath: dest, fetchImpl: fetch,
      ytDlpRunner: () => { const e = new Error('Sign in to confirm you are not a bot'); e.stderr = 'ERROR: bot check'; throw e; },
      invidiousInstances: [`${base}/inv1`, `${base}/inv2`], pipedInstances: [],
      timeoutMs: 3000, mediaTimeoutMs: 10000, minDurationSec: 1, strategyStats: stats
    });
    assert.equal(result.route, 'invidious');
    assert.equal(result.instance, `${base}/inv2`);
    assert.equal(result.media.width, 1920);
    assert.equal(result.media.height, 1080);
    assert.equal(stats.yt_dlp.failures, 1);
    assert.equal(stats.invidious.attempts, 2);
    assert.equal(stats.invidious.successes, 1);
    assert.equal(stats.invidious.failures, 1);
    assert.equal(result.attempts.length, 3);
    assert.match(result.attempts[0].error, /not a bot/);
    const bad = path.join(tmp, 'notvideo.mp4');
    await fsp.writeFile(bad, 'not a video');
    assert.throws(() => validateDownloadedMediaFile(bad), /ERR_MEDIA_/);
    assert.deepEqual(parseInvidiousInstances([['a.example', { uri: 'https://a.example', type: 'https', api: true }]]), ['https://a.example']);
    assert.deepEqual(parsePipedInstances([{ api_url: 'https://p.example' }]), ['https://p.example']);
  } finally { server.close(); await fsp.rm(tmp, { recursive: true, force: true }); }
});
