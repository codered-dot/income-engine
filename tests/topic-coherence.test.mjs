import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { verifyTopicCoherence, verifyPerPlatformIndependence, classifyTextTopic } from '../scripts/gates/topic-coherence.mjs';
import { allocatePerPlatformTopics, deriveSafeCropGeometry, runAnalyzeClips } from '../scripts/analyze-clips.mjs';
import { buildRenderPlanFromRequest } from '../stream/v3-edit-runner.mjs';

const TODAY = new Date().toISOString().slice(0, 10);
const YESTERDAY = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

function makeClip(id, creator, topicSlug, topicName, title, vodIdx) {
  const crops = deriveSafeCropGeometry({ width: 1920, height: 1080 });
  return {
    clip_id: id, clip_key: id, broadcaster_id: creator, broadcaster_name: creator,
    vod_id: `vod_${topicSlug}_${vodIdx}`, vod_offset_s: vodIdx * 25,
    topic_slug: topicSlug, topic_name: topicName, topic_tags: [topicName.toLowerCase()],
    source_title: title, title, duration_s: 26.0, width: 1920, height: 1080, fps: 60,
    visual_audit_passed: true, speech_prob: 0,
    attribution_text: `${creator} (${title}) - CC BY-SA`, motion_peak_sec: 4.0,
    ...crops, keyframe_dhash_hex: crypto.createHash('sha256').update(id).digest('hex').slice(0, 16)
  };
}

function makeTrendEvidence(platform, slug, keywords, date = TODAY) {
  const name = slug.replace(/-/g, ' ');
  return {
    top_level: true,
    trend_id: `${platform}:US:${date}:1:${slug}`,
    platform, source_platform: platform, rank: 1, region: 'US',
    captured_date: date, captured_at_utc: `${date}T08:00:00.000Z`,
    raw_title: name, subject_slug: slug, subject_name: name,
    normalized_keywords: keywords,
    evidence_url: `https://${platform}.example/trending`, source_item_url: `https://${platform}.example/item/1`
  };
}

function makeSameDayBriefing({ stalePlatform = null, missingEvidence = null, fixedSlugOnly = null } = {}) {
  const subjects = {
    youtube: { slug: 'starship-flight-16', keywords: ['starship', 'flight'] },
    tiktok: { slug: 'geminid-meteor-shower', keywords: ['geminid', 'meteor', 'shower'] },
    rumble: { slug: 'volcano-lava-eruption', keywords: ['volcano', 'lava', 'eruption'] },
    odysee: { slug: 'solar-flare-aurora', keywords: ['solar', 'flare', 'aurora'] }
  };
  if (fixedSlugOnly) subjects.youtube = { slug: fixedSlugOnly.slug, keywords: fixedSlugOnly.keywords };
  const platform_briefings = {};
  for (const platform of ['youtube', 'tiktok', 'rumble', 'odysee']) {
    const s = subjects[platform];
    const stale = stalePlatform === platform ? YESTERDAY : TODAY;
    const evidence = missingEvidence === platform
      ? []
      : fixedSlugOnly && platform === 'youtube'
        ? [{ source_platform: 'youtube', source_name: 'youtube_suggest', evidence_url: 'https://youtube.example/suggest', checked_at_utc: `${TODAY}T08:00:00.000Z`, http_status: 200 }]
        : [makeTrendEvidence(platform, s.slug, s.keywords, stale)];
    const payload = {
      upload_enabled: true,
      selected_subject: {
        subject_id: `live:${platform}:${s.slug}`, subject_slug: s.slug,
        subject_name: s.slug.replace(/-/g, ' '), topic_entities: s.keywords,
        platform_angle: `${s.slug} Raw Breakdown`, heat_score: 80
      },
      evidence
    };
    if (platform === 'youtube') {
      platform_briefings.youtube_long = payload;
      platform_briefings.youtube_shorts = payload;
    } else {
      platform_briefings[platform] = payload;
    }
  }
  return { run_meta: { episode_id: 'ep_trend_test' }, platform_briefings };
}

function makeTrendPool() {
  const titles = {
    youtube: 'Starship flight raw test',
    tiktok: 'Geminid meteor shower night sky',
    rumble: 'Volcano lava eruption flow',
    odysee: 'Solar flare aurora storm'
  };
  const historical = { youtube: 'spacex-launch', tiktok: 'deep-space-cosmos', rumble: 'earth-storms-nature', odysee: 'deep-space-cosmos' };
  const pool = [];
  for (const [platform, title] of Object.entries(titles)) {
    for (let i = 0; i < 44; i += 1) {
      pool.push(makeClip(`${platform}_trend_${i}`, `cc_${platform}_${i % 12}`, historical[platform], historical[platform], `${title} ${i}`, i));
    }
  }
  return pool;
}

test('ep_20261218_live02 failure reproduced: Valorant title + non-Valorant clips FAILS CLOSED', () => {
  const mixedClips = [
    makeClip('wm_1', 'c1', 'xonotic', 'Xonotic', 'Xonotic Arena Gameplay', 1),
    makeClip('wm_2', 'c2', '0-ad', '0 A.D.', '0 A.D. Siege Battle', 2)
  ];
  const res = verifyTopicCoherence({
    platform: 'youtube', format: 'long',
    topic: { topic_slug: 'valorant', topic_name: 'Valorant', topic_entities: ['valorant'] },
    clips: mixedClips,
    metadata: { title: 'Valorant 5-Act Raw Gameplay Breakdown', description: 'Valorant moments', hashtags: ['#Valorant'], tags: ['valorant'] },
    captions: [{ text: 'VALORANT CLUTCH' }],
    thumbnailSpec: { source_clip_id: 'wm_1' }
  });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes('lacks live trend entities for valorant')));
});

test('mixed-entity clip classification is rejected as mixed_unclassified', () => {
  assert.equal(classifyTextTopic('Xonotic arena gameplay vs SuperTuxKart race track gameplay').topic_slug, 'mixed_unclassified');
  assert.equal(classifyTextTopic('Random unknown clip 123').topic_slug, 'unclassified');
  assert.equal(classifyTextTopic('0 A.D. Siege Battle').topic_slug, '0-ad');
});

test('fixed-slug-only subject without same-day live trend evidence FAILS CLOSED', () => {
  const briefing = makeSameDayBriefing({ fixedSlugOnly: { slug: 'iss-earth-4k', keywords: ['iss cupola', 'earth orbit'] } });
  assert.throws(
    () => allocatePerPlatformTopics({ briefing, normalizedPool: makeTrendPool(), failClosed: true }),
    /ERR_NO_SAME_DAY_LIVE_TREND_YOUTUBE/
  );
});

test('same-day live trend subjects allocate on all 4 platforms using historical topic_slug clips matched by trend keywords', () => {
  const briefing = makeSameDayBriefing();
  const { allocations, skipped } = allocatePerPlatformTopics({ briefing, normalizedPool: makeTrendPool(), failClosed: true });
  assert.deepEqual(skipped, {});
  assert.deepEqual(Object.keys(allocations).sort(), ['odysee', 'rumble', 'tiktok', 'youtube']);
  assert.equal(allocations.youtube.topic.topic_slug, 'starship-flight-16');
  assert.equal(allocations.tiktok.topic.topic_slug, 'geminid-meteor-shower');
  assert.equal(allocations.rumble.topic.topic_slug, 'volcano-lava-eruption');
  assert.equal(allocations.odysee.topic.topic_slug, 'solar-flare-aurora');
  for (const alloc of Object.values(allocations)) {
    assert.equal(alloc.short_clips.length, 4);
    assert.equal(alloc.long_clips.length, 8);
    assert.ok(alloc.distinct_broadcasters >= 4);
    assert.ok(alloc.short_clips.some((c) => c.topic_slug === 'spacex-launch' || c.topic_slug === 'deep-space-cosmos' || c.topic_slug === 'earth-storms-nature'));
  }
  const plan = buildRenderPlanFromRequest({ briefing_summary: { episode_id: 'ep_trend_test' }, platform_allocations: allocations });
  assert.match(plan.platform_plans.youtube.long_plan.metadata.title, /Starship flight 16/i);
  const indep = verifyPerPlatformIndependence({ platformPackages: Object.values(allocations) });
  assert.equal(indep.ok, true);
});

test('per-platform platforms.<p>.subject map drives four distinct subjects downstream', () => {
  const subjects = {
    youtube: ['Alpha Entity', 'alpha-entity'],
    tiktok: ['Beta Entity', 'beta-entity'],
    rumble: ['Gamma Entity', 'gamma-entity'],
    odysee: ['Delta Entity', 'delta-entity']
  };
  const pool = [];
  for (const [platform, [name, slug]] of Object.entries(subjects)) {
    for (let i = 0; i < 44; i += 1) {
      pool.push(makeClip(`${platform}_map_${i}`, `cc_${platform}_${i % 12}`, slug, name, `${name} raw test ${i}`, i));
    }
  }
  const briefing = {
    run_meta: { episode_id: 'ep_map_test' },
    platforms: Object.fromEntries(Object.entries(subjects).map(([platform, [name, slug]]) => [platform, {
      platform, status: 'resolved', subject: name, subject_slug: slug,
      source: `https://${platform}.example/trend/${slug}`, rank: 1,
      checked_at: `${TODAY}T08:00:00.000Z`
    }]))
  };
  const { allocations, skipped } = allocatePerPlatformTopics({ briefing, normalizedPool: pool, failClosed: true });
  assert.deepEqual(skipped, {});
  assert.equal(new Set(Object.values(allocations).map((a) => a.topic.topic_slug)).size, 4);
  for (const [platform, [name, slug]] of Object.entries(subjects)) {
    assert.equal(allocations[platform].topic.topic_slug, slug);
    assert.equal(allocations[platform].topic.topic_name, name);
  }
  const plan = buildRenderPlanFromRequest({ briefing_summary: { episode_id: 'ep_map_test' }, platform_allocations: allocations });
  const planText = JSON.stringify(plan.platform_plans);
  for (const [name] of Object.values(subjects)) assert.ok(planText.includes(name), `render plan must include ${name}`);
});

test('stale trend record throws ERR_NO_SAME_DAY_LIVE_TREND_<PLATFORM>', () => {
  const briefing = makeSameDayBriefing({ stalePlatform: 'rumble' });
  assert.throws(
    () => allocatePerPlatformTopics({ briefing, normalizedPool: makeTrendPool(), failClosed: true }),
    /ERR_NO_SAME_DAY_LIVE_TREND_RUMBLE/
  );
});

test('fewer than 12 keyword-matched clean clips fails closed', () => {
  const pool = makeTrendPool().filter((c) => !(c.clip_id.startsWith('youtube_trend_') && Number(c.clip_id.split('_').pop()) >= 11));
  const briefing = makeSameDayBriefing();
  assert.throws(
    () => allocatePerPlatformTopics({ briefing, normalizedPool: pool, failClosed: true }),
    /ERR_INSUFFICIENT_MATCHING_CLIPS_YOUTUBE: 11 < 12/
  );
});

test('blocked and missing-trend platforms are skipped with reasons while resolved platforms allocate', () => {
  const pool = makeTrendPool();
  const base = makeSameDayBriefing();
  const platform_briefings = base.platform_briefings;
  const resolvedAt = `${TODAY}T08:00:00.000Z`;
  const briefing = {
    run_meta: { episode_id: 'ep_skip_test' },
    platform_briefings,
    platforms: {
      youtube: { platform: 'youtube', status: 'resolved', subject: 'Starship flight 16', subject_slug: 'starship-flight-16', source: 'https://youtube.example/trending', rank: 1, checked_at: resolvedAt },
      tiktok: { platform: 'tiktok', status: 'blocked_source_unreachable_without_login_or_payment', subject: null, subject_slug: null, errorCode: 'ERR_NO_HARVESTABLE_LIVE_TREND_TIKTOK', status_detail: 'source_not_reachable_without_login_or_payment' },
      rumble: { platform: 'rumble', status: 'error', subject: null, subject_slug: null, errorCode: 'ERR_NO_SAME_DAY_LIVE_TREND_RUMBLE' },
      odysee: { platform: 'odysee', status: 'error', subject: null, subject_slug: null, errorCode: 'ERR_NO_HARVESTABLE_LIVE_TREND_ODYSEE' }
    }
  };
  const { allocations, skipped } = allocatePerPlatformTopics({ briefing, normalizedPool: pool, failClosed: true });
  assert.deepEqual(Object.keys(allocations), ['youtube']);
  assert.deepEqual(Object.keys(skipped).sort(), ['odysee', 'rumble', 'tiktok']);
  assert.equal(skipped.tiktok.reason, 'ERR_NO_HARVESTABLE_LIVE_TREND_TIKTOK');
  assert.equal(skipped.tiktok.status, 'blocked_source_unreachable_without_login_or_payment');
  assert.equal(skipped.rumble.reason, 'ERR_NO_SAME_DAY_LIVE_TREND_RUMBLE');
  assert.equal(skipped.odysee.reason, 'ERR_NO_HARVESTABLE_LIVE_TREND_ODYSEE');
  const none = { run_meta: { episode_id: 'ep_all_skipped' }, platform_briefings: {}, platforms: Object.fromEntries(['youtube', 'tiktok', 'rumble', 'odysee'].map((p) => [p, { platform: p, status: 'blocked_source_unreachable_without_login_or_payment', subject: null, subject_slug: null, errorCode: `ERR_NO_HARVESTABLE_LIVE_TREND_${p.toUpperCase()}` }])) };
  assert.throws(() => allocatePerPlatformTopics({ briefing: none, normalizedPool: pool, failClosed: true }), /ERR_NO_SAME_DAY_LIVE_TREND_PLATFORMS/);

  // A resolved subject whose harvest stays under the floor still fails closed with a platform-specific code.
  const shortPool = pool.filter((c) => !(c.clip_id.startsWith('odysee_trend_') && Number(c.clip_id.split('_').pop()) >= 2));
  briefing.platforms.odysee = { platform: 'odysee', status: 'error', subject: 'Solar flare aurora', subject_slug: 'solar-flare-aurora', source: 'https://odysee.example/trending', rank: 1, matches: 3, creators: 2, checked_at: resolvedAt };
  assert.throws(() => allocatePerPlatformTopics({ briefing, normalizedPool: shortPool, failClosed: true }), /ERR_INSUFFICIENT_MATCHING_CLIPS_ODYSEE: 2 < 12/);
});

test('brief 38 prompt-pack-request.json is written before an underfloor abort, with skipped platforms, map and rejection stats', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'analyze-abort-artifact-'));
  const pool = makeTrendPool().filter((c) => c.clip_id.startsWith('youtube_trend_') || (c.clip_id.startsWith('odysee_trend_') && Number(c.clip_id.split('_').pop()) < 2));
  const base = makeSameDayBriefing();
  const resolvedAt = `${TODAY}T08:00:00.000Z`;
  base.platforms = {
    youtube: { platform: 'youtube', status: 'resolved', subject: 'Starship flight 16', subject_slug: 'starship-flight-16', source: 'https://youtube.example/trending', rank: 1, checked_at: resolvedAt, rejection_stats: { visual_static_slide: 1 }, download_attempts: 4, entity_selection: { chosen: { subject: 'Starship flight 16', why: 'pole_position_entity_clean_visual_supply_sufficient' } } },
    odysee: { platform: 'odysee', status: 'error', subject: 'Solar flare aurora', subject_slug: 'solar-flare-aurora', source: 'https://odysee.example/trending', rank: 1, errorCode: 'ERR_NO_HARVESTABLE_LIVE_TREND_ODYSEE', rejection_stats: { visual_face: 6, visual_static_slide: 1, download_or_other: 4 }, download_attempts: 11, entity_selection: { chosen: null, precheck_skipped: [] } },
    tiktok: { platform: 'tiktok', status: 'blocked_source_unreachable_without_login_or_payment', subject: null, subject_slug: null, errorCode: 'ERR_NO_HARVESTABLE_LIVE_TREND_TIKTOK' },
    rumble: { platform: 'rumble', status: 'blocked_source_unreachable_without_login_or_payment', subject: null, subject_slug: null, errorCode: 'ERR_NO_HARVESTABLE_LIVE_TREND_RUMBLE' }
  };
  const briefingPath = path.join(tmp, 'virality-briefing.json');
  const poolPath = path.join(tmp, 'pool.json');
  const registryPath = path.join(tmp, 'registry.jsonl');
  const outPath = path.join(tmp, 'prompt-pack-request.json');
  fs.writeFileSync(briefingPath, JSON.stringify(base));
  fs.writeFileSync(poolPath, JSON.stringify({ clips: pool }));
  fs.writeFileSync(registryPath, pool.map((c) => JSON.stringify({ clip_key: c.clip_key, license_scope_verified: true, commercial_use_allowed: true })).join('\n') + '\n');
  await assert.rejects(
    () => runAnalyzeClips({ briefingPath, poolPath, registryPath, outPath, historyPath: path.join(tmp, 'history.json'), dryRun: false }),
    /ERR_INSUFFICIENT_MATCHING_CLIPS_/ 
  );
  assert.equal(fs.existsSync(outPath), true, 'request artifact must exist after abort');
  const req = JSON.parse(fs.readFileSync(outPath, 'utf8'));
  assert.equal(req.briefing_summary.status, 'aborted');
  assert.match(req.briefing_summary.error_code, /^ERR_INSUFFICIENT_MATCHING_CLIPS_/);
  assert.equal(req.briefing_summary.skipped_platforms.odysee.reason, 'ERR_INSUFFICIENT_MATCHING_CLIPS_ODYSEE');
  assert.equal(req.briefing_summary.skipped_platforms.tiktok.reason, 'ERR_NO_HARVESTABLE_LIVE_TREND_TIKTOK');
  assert.equal(req.briefing_summary.per_platform_map.odysee.subject_slug, 'solar-flare-aurora');
  assert.equal(req.briefing_summary.rejection_stats.odysee.rejection_stats.visual_face, 6);
  assert.equal(req.briefing_summary.rejection_stats.odysee.download_attempts, 11);
  assert.equal(req.briefing_summary.rejection_stats.youtube.entity_selection.chosen.subject, 'Starship flight 16');
  assert.equal(Array.isArray(req.briefing_summary.failed_platforms), true);
  assert.ok(req.briefing_summary.failed_platforms.length >= 1);
  assert.equal(Object.keys(req.platform_allocations).includes('youtube'), true);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('coherence check passes a clip whose keywords match today trend but whose topic_slug is historical', () => {
  const topic = { topic_slug: 'starship-flight-16', topic_name: 'Starship flight 16', topic_entities: ['starship', 'flight'] };
  const clip = makeClip('hist_1', 'c1', 'spacex-launch', 'SpaceX Launches', 'Starship flight 16 raw test', 1);
  const res = verifyTopicCoherence({
    platform: 'youtube', format: 'short', topic, clips: [clip],
    metadata: { title: 'Starship flight 16 raw highlights', description: 'Starship flight raw footage', hashtags: ['#starship'], tags: ['starship'] },
    captions: [{ text: 'STARSHIP FLIGHT' }], thumbnailSpec: { source_clip_id: 'hist_1' }
  });
  assert.equal(res.ok, true, JSON.stringify(res.errors));

  const wrong = makeClip('hist_2', 'c2', 'starship-flight-16', 'Starship flight 16', 'Xonotic arena gameplay', 2);
  wrong.topic_tags = [];
  wrong.attribution_text = 'c2 - CC BY-SA';
  const bad = verifyTopicCoherence({
    platform: 'youtube', format: 'short', topic, clips: [wrong],
    metadata: { title: 'Starship flight 16 raw highlights', description: 'Starship flight raw footage', hashtags: ['#starship'], tags: ['starship'] },
    captions: [], thumbnailSpec: { source_clip_id: 'hist_2' }
  });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => e.includes('lacks live trend entities for starship-flight-16')));
});
