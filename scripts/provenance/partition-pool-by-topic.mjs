import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { classifyTextTopic } from '../gates/topic-coherence.mjs';
import { parseCliArgs } from '../../os/core/cli-args.mjs';

export async function partitionExistingPool({
  poolPath = 'stream/pools/cc-verified-pool.json',
  registryPath = 'PROVENANCE_REGISTRY.jsonl'
} = {}) {
  const pool = JSON.parse(await fsp.readFile(poolPath, 'utf8'));
  const byTopic = {};
  for (const c of pool.clips || []) {
    const rawText = [c.source_title, c.title, c.vod_id, c.source_url, c.attribution_text, c.clip_key, c.clip_id].join(' ');
    const cls = classifyTextTopic(rawText);
    c.topic_slug = cls.topic_slug;
    c.topic_name = cls.topic_name;
    c.topic_tags = cls.hits;
    if (!c.source_title) c.source_title = c.title || c.attribution_text || c.clip_id;
    byTopic[cls.topic_slug] = (byTopic[cls.topic_slug] || 0) + 1;
  }
  pool.topic_counts = byTopic;
  await fsp.writeFile(poolPath, JSON.stringify(pool, null, 2) + '\n', 'utf8');

  if (fs.existsSync(registryPath)) {
    const lines = fs.readFileSync(registryPath, 'utf8').split(/\r?\n/).filter(Boolean);
    const updated = lines.map((l) => {
      const r = JSON.parse(l);
      const cls = classifyTextTopic([r.source_title, r.source_url, r.attribution, r.clip_key].join(' '));
      return JSON.stringify({ ...r, topic_slug: cls.topic_slug, topic_name: cls.topic_name });
    });
    await fsp.writeFile(registryPath, updated.join('\n') + '\n', 'utf8');
  }
  return { total: (pool.clips || []).length, by_topic: byTopic };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { flags } = parseCliArgs(process.argv);
  const res = await partitionExistingPool({ poolPath: flags.pool || 'stream/pools/cc-verified-pool.json', registryPath: flags.registry || 'PROVENANCE_REGISTRY.jsonl' });
  console.log(JSON.stringify(res, null, 2));
}
