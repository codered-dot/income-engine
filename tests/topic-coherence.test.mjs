import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { verifyTopicCoherence, verifyPerPlatformIndependence, classifyTextTopic } from '../scripts/gates/topic-coherence.mjs';
import { allocatePerPlatformTopics, deriveSafeCropGeometry } from '../scripts/analyze-clips.mjs';
import { buildRenderPlanFromRequest } from '../stream/v3-edit-runner.mjs';

function makeClip(id, creator, topicSlug, topicName, title, vodIdx) {
  const crops = deriveSafeCropGeometry({ width: 1920, height: 1080 });
  return {
    clip_id: id, clip_key: id, broadcaster_id: creator, broadcaster_name: creator,
    vod_id: `vod_${topicSlug}_${vodIdx}`, vod_offset_s: vodIdx * 25,
    topic_slug: topicSlug, topic_name: topicName, topic_tags: [topicName.toLowerCase()],
    source_title: title, title, duration_s: 26.0, width: 1920, height: 1080, fps: 60,
    attribution_text: `${creator} (${title}) - CC BY-SA`, motion_peak_sec: 4.0,
    ...crops, keyframe_dhash_hex: crypto.createHash('sha256').update(id).digest('hex').slice(0, 16)
  };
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
  assert.ok(res.errors.some((e) => e.includes('topic_slug=xonotic !== valorant')));
});

test('mixed-entity clip classification is rejected as mixed_unclassified', () => {
  assert.equal(classifyTextTopic('Xonotic arena gameplay vs SuperTuxKart race track gameplay').topic_slug, 'mixed_unclassified');
  assert.equal(classifyTextTopic('Random unknown clip 123').topic_slug, 'unclassified');
  assert.equal(classifyTextTopic('0 A.D. 1080p Alpha 26 Siege').topic_slug, '0-ad');
});

test('per-platform independent topics (YT=Xonotic, TikTok=0 A.D.) allocate disjoint clips and pass coherence', () => {
  const pool = [
    ...Array.from({ length: 80 }, (_, i) => makeClip(`x_${i}`, `xc_${i % 14}`, 'xonotic', 'Xonotic', `Xonotic Duel ${i}`, i)),
    ...Array.from({ length: 80 }, (_, i) => makeClip(`z_${i}`, `zc_${i % 14}`, '0-ad', '0 A.D.', `0 A.D. RTS Siege ${i}`, i))
  ];
  const briefing = {
    run_meta: { episode_id: 'ep_coherent_test' },
    platform_briefings: {
      youtube_long: { upload_enabled: true, selected_subject: { subject_id: 'xonotic', subject_slug: 'xonotic', subject_name: 'Xonotic', topic_entities: ['xonotic'], heat_score: 80 }, evidence: [{ source_platform: 'youtube' }] },
      tiktok: { upload_enabled: true, selected_subject: { subject_id: '0-ad', subject_slug: '0-ad', subject_name: '0 A.D.', topic_entities: ['0 a.d.', '0ad'], heat_score: 78 }, evidence: [{ source_platform: 'tiktok' }] },
      rumble: { upload_enabled: false, selected_subject: null, evidence: [] },
      odysee: { upload_enabled: false, selected_subject: null, evidence: [] }
    }
  };
  const { allocations } = allocatePerPlatformTopics({ briefing, normalizedPool: pool });
  const plan = buildRenderPlanFromRequest({ briefing_summary: { episode_id: 'ep_coherent_test' }, platform_allocations: allocations });

  assert.equal(plan.platform_plans.youtube.topic.topic_slug, 'xonotic');
  assert.equal(plan.platform_plans.tiktok.topic.topic_slug, '0-ad');
  assert.match(plan.platform_plans.youtube.long_plan.metadata.title, /Xonotic/);
  assert.match(plan.platform_plans.tiktok.short_plan.metadata.title, /0 A\.D\./);

  const indep = verifyPerPlatformIndependence({ platformPackages: Object.values(allocations) });
  assert.equal(indep.ok, true);
});
