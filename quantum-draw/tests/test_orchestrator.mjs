import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { buildShardPlan, mergeShardManifests } from '../orchestrator/cli.mjs';

test('buildShardPlan groups draws chronologically into year shards', () => {
  const entries = [
    { draw_index: 1, draw_date: '2015-10-07', source_url: 'https://youtu.be/a' },
    { draw_index: 2, draw_date: '2016-05-04', source_url: 'https://youtu.be/b' },
    { draw_index: 3, draw_date: '2017-01-11', source_url: 'https://youtu.be/c' },
    { draw_index: 4, draw_date: '2018-12-29', source_url: 'https://youtu.be/d' },
  ];
  const shards = buildShardPlan(entries, 2);
  assert.equal(shards.length, 2);
  assert.equal(shards[0].shard_id, 'shard_2015_2016');
  assert.equal(shards[0].draw_count, 2);
  assert.equal(shards[1].shard_id, 'shard_2017_2018');
});

test('mergeShardManifests accumulates global offsets and reindexes parts cleanly', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qd-orch-'));
  const m1 = path.join(tmp, 's1_manifest.json');
  const m2 = path.join(tmp, 's2_manifest.json');
  const out = path.join(tmp, 'merged.json');

  fs.writeFileSync(
    m1,
    JSON.stringify({
      parts: [{ part_index: 1, part_file: 'parts/archive_part_0001.mp4', duration_sec: 10.0 }],
      draws: [{ draw_index: 1, draw_date: '2015-10-07', part_file: 'parts/archive_part_0001.mp4', duration_sec: 10.0 }],
    }),
  );
  fs.writeFileSync(
    m2,
    JSON.stringify({
      parts: [{ part_index: 1, part_file: 'parts/archive_part_0001.mp4', duration_sec: 12.5 }],
      draws: [{ draw_index: 2, draw_date: '2017-01-04', part_file: 'parts/archive_part_0001.mp4', duration_sec: 12.5 }],
    }),
  );

  const merged = mergeShardManifests([m2, m1], out);
  assert.equal(merged.total_draws, 2);
  assert.equal(merged.parts.length, 2);
  assert.equal(merged.parts[1].part_file, 'parts/archive_part_0002.mp4');
  assert.equal(merged.draws[1].global_start_sec, 10.0);
  assert.equal(merged.draws[1].global_end_sec, 22.5);
});
