import test from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { passesTopicTextPolicy } from '../scripts/gates/topic-coherence.mjs';
import { TOPIC_CATALOG } from '../scripts/gates/topic-coherence.mjs';
import { buildRenderPlanFromRequest } from '../stream/v3-edit-runner.mjs';

test('topic policy rejects podcast, guitar, telomerase, gcam, chess.js traps', () => {
  const chess = TOPIC_CATALOG.find((t) => t.topic_slug === 'chess');
  const spacex = TOPIC_CATALOG.find((t) => t.topic_slug === 'spacex-launch');
  const iss = TOPIC_CATALOG.find((t) => t.topic_slug === 'iss-earth-4k');
  const mc = TOPIC_CATALOG.find((t) => t.topic_slug === 'minecraft');

  assert.equal(passesTopicTextPolicy('Chess.js Pygame Minimax Python project', chess).ok, false);
  assert.equal(passesTopicTextPolicy('Chess foreign policy interview podcast', chess).ok, false);
  assert.equal(passesTopicTextPolicy('Chess tournament blitz chessboard match', chess).ok, true);

  assert.equal(passesTopicTextPolicy('IETF acoustic guitar song SpaceX Elon Musk', spacex).ok, false);
  assert.equal(passesTopicTextPolicy('SpaceX Falcon 9 rocket launch liftoff pad 39A', spacex).ok, true);

  assert.equal(passesTopicTextPolicy('Telomerase biology cell division ISS', iss).ok, false);
  assert.equal(passesTopicTextPolicy('International Space Station orbital view Earth from space', iss).ok, true);

  assert.equal(passesTopicTextPolicy('GCAM.GOV.SA age rating 7 Minecraft', mc).ok, false);
  assert.equal(passesTopicTextPolicy('Minecraft longplay survival speedrun gameplay', mc).ok, true);
});

test('visual_audit.py rejects static color rating card & passes textured moving video', async () => {
  const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'codered-vis-test-'));
  const staticCard = path.join(tmp, 'static_green.mp4');
  const movingTex = path.join(tmp, 'moving_tex.mp4');
  try {
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=green:s=640x360:r=10:d=3', '-c:v', 'libx264', staticCard]);
    let failed = false;
    try { execFileSync('python3', ['os/visual_audit.py', '--clip', staticCard], { stdio: 'pipe' }); } catch { failed = true; }
    assert.equal(failed, true);

    execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=15:d=3', '-c:v', 'libx264', movingTex]);
    const out = execFileSync('python3', ['os/visual_audit.py', '--clip', movingTex, '--json'], { encoding: 'utf8' });
    assert.equal(JSON.parse(out).ok, true);
  } finally {
    await fsp.rm(tmp, { recursive: true, force: true });
  }
});

test('buildRenderPlanFromRequest fails closed if Long clip duration < needed window (no loop)', () => {
  const shortClips = Array.from({ length: 12 }, (_, i) => ({
    clip_id: `sc_${i}`, topic_slug: 'xonotic', topic_name: 'Xonotic', topic_tags: ['xonotic'],
    title: 'Xonotic arena gameplay', source_title: 'Xonotic duel match', duration_s: 26,
    attribution_text: 'Creator CC BY-SA', motion_peak_sec: 5
  }));
  const tooShortLongClips = Array.from({ length: 24 }, (_, i) => ({
    clip_id: `lc_${i}`, topic_slug: 'xonotic', topic_name: 'Xonotic', topic_tags: ['xonotic'],
    title: 'Xonotic arena gameplay', source_title: 'Xonotic duel match', duration_s: 12,
    attribution_text: 'Creator CC BY-SA', motion_peak_sec: 5
  }));
  assert.throws(() => buildRenderPlanFromRequest({
    briefing_summary: { episode_id: 'ep_noloop' },
    platform_allocations: {
      youtube: {
        platform: 'youtube',
        topic: { topic_slug: 'xonotic', topic_name: 'Xonotic', topic_entities: ['xonotic'] },
        platform_evidence: [{ platform: 'youtube' }],
        short_clips: shortClips,
        long_clips: tooShortLongClips
      }
    }
  }), /ERR_CLIP_TOO_SHORT_NO_LOOP/);
});
