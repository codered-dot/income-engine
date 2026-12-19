import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import {
  allocatePerPlatformTopics, assertAllocationReadiness, clipsConflict, triHashMeanDistance,
  deriveSafeCropGeometry, REQUIRED_READINESS_PLATFORMS
} from '../scripts/analyze-clips.mjs';
import { buildRenderPlanFromRequest, emitPlanArtifacts } from '../stream/v3-edit-runner.mjs';
import { emitPublishSamples, CONTACT_FRAMES, CONTACT_COLS, CONTACT_ROWS } from '../scripts/gates/emit-publish-samples.mjs';

const TOPICS = {
  'iss-earth-4k': { name: 'ISS Earth Orbit', entities: ['iss cupola', 'earth orbit'], title: 'ISS Cupola Earth Orbit timelapse' },
  'spacex-launch': { name: 'SpaceX Launches', entities: ['spacex', 'falcon 9'], title: 'SpaceX Falcon 9 rocket launch' },
  'earth-storms-nature': { name: 'Earth Storms & Nature', entities: ['storm', 'clouds'], title: 'Storm clouds timelapse nature' },
  'deep-space-cosmos': { name: 'Deep Space Cosmos', entities: ['james webb', 'mars'], title: 'James Webb Mars cosmos' }
};

function makeClip(id, creator, topicSlug, title, offset = 0) {
  const crops = deriveSafeCropGeometry({ width: 1920, height: 1080 });
  return {
    clip_id: id, clip_key: id, broadcaster_id: creator, broadcaster_name: creator,
    vod_id: `vod_${id}`, vod_offset_s: offset, topic_slug: topicSlug,
    topic_name: TOPICS[topicSlug]?.name || topicSlug, topic_tags: TOPICS[topicSlug]?.entities || [],
    source_title: title, title, duration_s: 26.0, width: 1920, height: 1080, fps: 60,
    visual_audit_passed: true, speech_prob: 0,
    attribution_text: `${creator} (${title}) - CC BY-SA`, motion_peak_sec: 4.0,
    ...crops, keyframe_dhash_hex: crypto.createHash('sha256').update(id).digest('hex').slice(0, 16),
    entry_dhash_hex: null, mid_dhash_hex: null, exit_dhash_hex: null
  };
}

const TODAY = new Date().toISOString().slice(0, 10);

function makeTrendEvidence(platform, slug, entities, date = TODAY) {
  return {
    trend_id: `${platform}:US:${date}:1:${slug}`,
    platform, source_platform: platform, rank: 1, region: 'US',
    captured_date: date, captured_at_utc: `${date}T08:00:00.000Z`,
    raw_title: TOPICS[slug]?.name || slug, subject_slug: slug,
    subject_name: TOPICS[slug]?.name || slug,
    normalized_keywords: entities, evidence_url: `https://example.test/${platform}/trending`,
    source_item_url: `https://example.test/${platform}/item`
  };
}

function makeAlloc(topicSlug, platform, count = 12) {
  const clips = Array.from({ length: count }, (_, i) => makeClip(`${platform}_${topicSlug}_${i}`, `creator_${i % 12}`, topicSlug, `${TOPICS[topicSlug].title} ${i}`, i * 30));
  const cap = (text) => String(text || '').toLowerCase();
  const matches = (c) => (TOPICS[topicSlug].entities).some((e) => cap([c.source_title, c.title, c.attribution_text, ...(c.topic_tags || [])].join(' ')).includes(cap(e)));
  const filtered = clips.filter(matches).slice(0, count);
  return {
    platform,
    topic: { topic_id: topicSlug, topic_slug: topicSlug, topic_name: TOPICS[topicSlug].name, topic_entities: TOPICS[topicSlug].entities, platform_angle: `${TOPICS[topicSlug].name} Raw Breakdown`, heat_score: 70 },
    platform_evidence: [makeTrendEvidence(platform, topicSlug, TOPICS[topicSlug].entities)], short_clips: filtered.slice(0, 4), long_clips: filtered.slice(4, 12),
    all_clips: filtered.slice(0, 12), distinct_broadcasters: new Set(filtered.slice(0, 12).map((c) => c.broadcaster_id)).size
  };
}

function validAllocations() {
  const map = {
    youtube: 'iss-earth-4k', tiktok: 'spacex-launch', rumble: 'earth-storms-nature', odysee: 'deep-space-cosmos'
  };
  return Object.fromEntries(Object.entries(map).map(([p, t]) => [p, makeAlloc(t, p)]));
}

test('allocation readiness passes only with 4 active platforms, 4+8 unique clips and same-day trend evidence', () => {
  const allocations = validAllocations();
  assert.equal(assertAllocationReadiness({ allocations, skipped: {} }), true);
  assert.deepEqual(Object.keys(allocations).sort(), [...REQUIRED_READINESS_PLATFORMS].sort());
  for (const [platform, alloc] of Object.entries(allocations)) {
    assert.equal(alloc.platform_evidence[0].platform, platform);
    assert.equal(alloc.platform_evidence[0].captured_date, TODAY);
    assert.equal(alloc.platform_evidence[0].subject_slug, alloc.topic.topic_slug);
  }
});

test('offline readiness allows skipped platform with a reason, but fails closed on missing reason or no evaluated platform', () => {
  const allocations = validAllocations();
  delete allocations.odysee;
  assert.equal(assertAllocationReadiness({ allocations, skipped: { odysee: { reason: 'ERR_NO_SAME_DAY_LIVE_TREND_ODYSEE' } } }), true);
  assert.throws(
    () => assertAllocationReadiness({ allocations, skipped: { odysee: {} } }),
    /ERR_SKIPPED_PLATFORM_REASON_MISSING_ODYSEE/
  );
  const allSkipped = Object.fromEntries(['youtube', 'tiktok', 'rumble', 'odysee'].map((p) => [p, { reason: `ERR_NO_SAME_DAY_LIVE_TREND_${p.toUpperCase()}` }]));
  assert.throws(
    () => assertAllocationReadiness({ allocations: {}, skipped: allSkipped }),
    /ERR_NO_SAME_DAY_LIVE_TREND_PLATFORMS/
  );
});

test('offline readiness fails closed when active platforms < 4', () => {
  const allocations = validAllocations();
  delete allocations.odysee;
  assert.throws(
    () => assertAllocationReadiness({ allocations, skipped: {} }),
    /ERR_MISSING_PLATFORM_ALLOCATION_ODYSEE/
  );
});

test('offline readiness fails closed when a platform has fewer than 4 short + 8 long unique clips', () => {
  const shortAlloc = validAllocations();
  shortAlloc.youtube.short_clips = shortAlloc.youtube.short_clips.slice(0, 3);
  assert.throws(
    () => assertAllocationReadiness({ allocations: shortAlloc, skipped: {} }),
    /ERR_CLIP_COUNT_YOUTUBE: short=3/
  );

  const longAlloc = validAllocations();
  longAlloc.tiktok.long_clips = longAlloc.tiktok.long_clips.slice(0, 7);
  assert.throws(
    () => assertAllocationReadiness({ allocations: longAlloc, skipped: {} }),
    /ERR_CLIP_COUNT_TIKTOK: short=4 unique_short=4 long=7/
  );

  const dupAlloc = validAllocations();
  dupAlloc.rumble.long_clips[0] = dupAlloc.rumble.short_clips[0];
  dupAlloc.rumble.long_clips = dupAlloc.rumble.long_clips.filter((c, i, arr) => arr.findIndex((x) => x.clip_id === c.clip_id) === i);
  assert.throws(
    () => assertAllocationReadiness({ allocations: dupAlloc, skipped: {} }),
    /ERR_CLIP_COUNT_RUMBLE/
  );
});

test('offline readiness fails closed when same-day trend evidence is missing or stale', () => {
  const stale = validAllocations();
  stale.rumble.platform_evidence[0].captured_date = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  assert.throws(
    () => assertAllocationReadiness({ allocations: stale, skipped: {} }),
    /ERR_NO_SAME_DAY_LIVE_TREND_RUMBLE/
  );

  const missing = validAllocations();
  missing.tiktok.platform_evidence = [];
  assert.throws(
    () => assertAllocationReadiness({ allocations: missing, skipped: {} }),
    /ERR_NO_SAME_DAY_LIVE_TREND_TIKTOK/
  );
});

test('allocatePerPlatformTopics skips platforms with no selected_subject or same-day trend and records reasons', () => {
  const pool = [];
  for (const [t] of Object.entries(TOPICS)) {
    pool.push(...Array.from({ length: 48 }, (_, i) => makeClip(`${t}_${i}`, `c_${i % 12}`, t, `${TOPICS[t].title} ${i}`, i * 30)));
  }
  const briefing = {
    run_meta: { episode_id: 'ep_fail_closed' },
    platform_briefings: {
      youtube_long: { upload_enabled: true, selected_subject: { subject_id: 'iss-earth-4k', subject_slug: 'iss-earth-4k', subject_name: TOPICS['iss-earth-4k'].name, topic_entities: TOPICS['iss-earth-4k'].entities, heat_score: 80 }, evidence: [makeTrendEvidence('youtube', 'iss-earth-4k', TOPICS['iss-earth-4k'].entities)] },
      tiktok: { upload_enabled: true, selected_subject: { subject_id: 'spacex-launch', subject_slug: 'spacex-launch', subject_name: TOPICS['spacex-launch'].name, topic_entities: TOPICS['spacex-launch'].entities, heat_score: 78 }, evidence: [makeTrendEvidence('tiktok', 'spacex-launch', TOPICS['spacex-launch'].entities)] },
      rumble: { upload_enabled: false, selected_subject: null, evidence: [], errorCode: 'ERR_NO_SAME_DAY_LIVE_TREND_RUMBLE' },
      odysee: { upload_enabled: false, selected_subject: null, evidence: [], errorCode: 'ERR_NO_SAME_DAY_LIVE_TREND_ODYSEE' }
    }
  };
  const { allocations, skipped } = allocatePerPlatformTopics({ briefing, normalizedPool: pool, failClosed: true });
  assert.deepEqual(Object.keys(allocations).sort(), ['tiktok', 'youtube']);
  assert.deepEqual(Object.keys(skipped).sort(), ['odysee', 'rumble']);
  assert.equal(skipped.rumble.reason, 'ERR_NO_SAME_DAY_LIVE_TREND_RUMBLE');
  assert.equal(skipped.odysee.reason, 'ERR_NO_SAME_DAY_LIVE_TREND_ODYSEE');

  const none = { run_meta: { episode_id: 'ep_none' }, platform_briefings: { youtube_long: { upload_enabled: false, selected_subject: null, evidence: [] }, tiktok: { upload_enabled: false, selected_subject: null, evidence: [] }, rumble: { upload_enabled: false, selected_subject: null, evidence: [] }, odysee: { upload_enabled: false, selected_subject: null, evidence: [] } } };
  assert.throws(() => allocatePerPlatformTopics({ briefing: none, normalizedPool: pool, failClosed: true }), /ERR_NO_SAME_DAY_LIVE_TREND_PLATFORMS/);
});

test('missing entry/mid/exit tri-hashes are unknown (null), never distance 0, and create no false conflicts or false passes', () => {
  const a = { clip_id: 'a', keyframe_dhash_hex: '0000000000000000', entry_dhash_hex: null, mid_dhash_hex: null, exit_dhash_hex: null };
  const b = { clip_id: 'b', keyframe_dhash_hex: '00000000000001ff', entry_dhash_hex: null, mid_dhash_hex: null, exit_dhash_hex: null };
  // Keyframe Hamming distance = 9 (tiebreak band), tri-hashes absent.
  assert.equal(triHashMeanDistance(a, b), null);
  assert.equal(clipsConflict(a, b), false);

  // Keyframe Hamming distance < 8 still conflicts without tri-hashes (no false pass).
  const c = { clip_id: 'c', keyframe_dhash_hex: '0000000000000001', entry_dhash_hex: null, mid_dhash_hex: null, exit_dhash_hex: null };
  assert.equal(clipsConflict(a, c), true);

  // Valid identical tri-hashes in the tiebreak band conflict (not a false pass).
  const d = { ...a, clip_id: 'd', entry_dhash_hex: '0'.repeat(16), mid_dhash_hex: '0'.repeat(16), exit_dhash_hex: '0'.repeat(16) };
  const e = { ...b, clip_id: 'e', entry_dhash_hex: '0'.repeat(16), mid_dhash_hex: '0'.repeat(16), exit_dhash_hex: '0'.repeat(16) };
  assert.equal(triHashMeanDistance(d, e), 0);
  assert.equal(clipsConflict(d, e), true);

  // Keyframe Hamming >= 10 is not tiebroken by tri-hashes.
  const f = { clip_id: 'f', keyframe_dhash_hex: '00000000000003ff', entry_dhash_hex: '0'.repeat(16), mid_dhash_hex: '0'.repeat(16), exit_dhash_hex: '0'.repeat(16) };
  assert.equal(clipsConflict(d, f), false);
});

test('verify-pipeline-v3 pre-publish cannot report 13/13 when a platform is missing', async () => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'ep_v3_missing_platform_'));
  const episodeDir = path.join(root, 'ep_missing_platform');
  const allocations = validAllocations();
  const briefing = {
    run_meta: { episode_id: 'ep_missing_platform' },
    platform_briefings: {
      youtube_long: { upload_enabled: true, selected_subject: { subject_id: 'iss-earth-4k', subject_slug: 'iss-earth-4k', subject_name: TOPICS['iss-earth-4k'].name, topic_entities: TOPICS['iss-earth-4k'].entities, heat_score: 80 }, evidence: [] },
      tiktok: { upload_enabled: true, selected_subject: { subject_id: 'spacex-launch', subject_slug: 'spacex-launch', subject_name: TOPICS['spacex-launch'].name, topic_entities: TOPICS['spacex-launch'].entities, heat_score: 78 }, evidence: [] },
      rumble: { upload_enabled: true, selected_subject: { subject_id: 'earth-storms-nature', subject_slug: 'earth-storms-nature', subject_name: TOPICS['earth-storms-nature'].name, topic_entities: TOPICS['earth-storms-nature'].entities, heat_score: 76 }, evidence: [] },
      odysee: { upload_enabled: true, selected_subject: { subject_id: 'deep-space-cosmos', subject_slug: 'deep-space-cosmos', subject_name: TOPICS['deep-space-cosmos'].name, topic_entities: TOPICS['deep-space-cosmos'].entities, heat_score: 74 }, evidence: [] }
    }
  };
  const req = {
    protocol_version: '2026.12.4',
    briefing_summary: { episode_id: 'ep_missing_platform', enabled_platforms: Object.keys(allocations), skipped_platforms: {} },
    constraints: { short_clip_count: 4, long_clip_count: 8 },
    platform_allocations: allocations,
    clip_pool: allocations.youtube.all_clips,
    dry_run_fixture_mode: false
  };
  const plan = buildRenderPlanFromRequest(req);
  await emitPlanArtifacts({ req, plan, outDir: episodeDir });
  // Simulate one platform silently missing from both allocation and plan.
  delete req.platform_allocations.odysee;
  delete plan.platform_plans.odysee;
  await fsp.writeFile(path.join(episodeDir, 'prompt-pack-request.json'), JSON.stringify(req, null, 2) + '\n');
  await fsp.writeFile(path.join(episodeDir, 'render-plan.json'), JSON.stringify(plan, null, 2) + '\n');

  const { runVerifyPipeline } = await import('../scripts/gates/verify-pipeline-v3.mjs');
  await assert.rejects(
    () => runVerifyPipeline({ stage: 'pre-publish', episodeDir, dryRun: true, requireRealPool: false }),
    /ERR_VERIFY_PIPELINE_FAILED_pre-publish/
  );
  const proof = JSON.parse(fs.readFileSync(path.join(episodeDir, '05-pre-publish-proof.json'), 'utf8'));
  assert.equal(proof.total_count, 13);
  assert.ok(proof.passed_count < 13, `expected < 13 passed, got ${proof.passed_count}`);
  assert.equal(proof.gates.G2.pass, false);
  assert.ok(proof.gates.G2.errors.some((e) => /ERR_MISSING_PLATFORM_ALLOCATION_ODYSEE/.test(e)));
  assert.equal(proof.gates.G13.pass, false);
});

const FFMPEG = process.env.FFMPEG || ['/tmp/ffbin/ffmpeg', '/tmp/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find((p) => fs.existsSync(p)) || 'ffmpeg';
const FFPROBE = process.env.FFPROBE || FFMPEG.replace(/ffmpeg$/, 'ffprobe');
const HAS_FFMPEG = spawnSync(FFMPEG, ['-version'], { stdio: 'ignore' }).status === 0;

test('pre-publish sample emitter writes 4 contact sheets (4x8 frames), 8 thumbnails and REPORT.md under samples/', { skip: !HAS_FFMPEG }, async () => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'ep_samples_'));
  const episodeDir = path.join(root, 'ep_samples_v2');
  const mediaDir = path.join(root, 'media');
  await fsp.mkdir(episodeDir, { recursive: true });
  await fsp.mkdir(mediaDir, { recursive: true });
  const platformPlans = {};
  for (const p of REQUIRED_READINESS_PLATFORMS) {
    platformPlans[p] = { topic: { topic_slug: 'iss-earth-4k' } };
    const r = spawnSync(FFMPEG, [
      '-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=108x192:d=1:r=30',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', path.join(mediaDir, `${p}_short.mp4`)
    ], { encoding: 'utf8' });
    assert.equal(r.status, 0, `ffmpeg short failed: ${r.stderr}`);
    await fsp.writeFile(path.join(mediaDir, `thumb-${p}-short.jpg`), Buffer.from('fake-jpg-short'));
    await fsp.writeFile(path.join(mediaDir, `thumb-${p}-long.jpg`), Buffer.from('fake-jpg-long'));
  }
  await fsp.writeFile(path.join(episodeDir, 'render-plan.json'), JSON.stringify({ episode_id: 'ep_samples_v2', platform_plans: platformPlans }, null, 2));

  const res = await emitPublishSamples({ episodeDir, mediaDir, ffmpeg: FFMPEG, ffprobe: FFPROBE });
  const samplesDir = path.join(episodeDir, 'samples');
  const files = fs.readdirSync(samplesDir);
  assert.equal(CONTACT_COLS * CONTACT_ROWS, CONTACT_FRAMES);
  assert.equal(CONTACT_FRAMES, 32);
  assert.equal(res.contact_sheets.length, 4);
  assert.equal(res.thumbnails.length, 8);
  assert.equal(files.filter((f) => /^contact-.*\.jpg$/.test(f)).length, 4);
  assert.equal(files.filter((f) => /^thumb-.*\.jpg$/.test(f)).length, 8);
  assert.ok(files.includes('REPORT.md'));
  for (const f of res.contact_sheets) assert.ok(fs.statSync(f).size > 1000, `contact sheet too small: ${f}`);
  const report = fs.readFileSync(path.join(samplesDir, 'REPORT.md'), 'utf8');
  assert.match(report, /Contact sheets: 4/);
  assert.match(report, /Thumbnails: 8/);
  assert.match(report, /HOLD: publishing OFF/);
});
