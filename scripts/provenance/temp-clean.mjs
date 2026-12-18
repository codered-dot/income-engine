import fs from 'node:fs';
import { TOPIC_CATALOG, containsEntity } from '../gates/topic-coherence.mjs';

const srcPath = 'scripts/provenance/collect-cc-clips.mjs';
let src = fs.readFileSync(srcPath, 'utf8');
const oldLine = "      if (!sourceMatchesTopic(txt, topicSlug, topicTerms)) continue;";
const newLine = "      if (!sourceMatchesTopic(`${txt} ${data.center || ''} images.nasa.gov`, topicSlug, topicTerms)) continue;";
if (src.includes(oldLine)) src = src.replace(oldLine, newLine);
fs.writeFileSync(srcPath, src);

const poolPath = 'stream/pools/cc-verified-pool.json';
const pool = JSON.parse(fs.readFileSync(poolPath, 'utf8'));
const before = pool.clips.length;
const kept = [];
const removed = [];
for (const c of pool.clips) {
  const topic = TOPIC_CATALOG.find((t) => t.topic_slug === c.topic_slug);
  let bad = false;
  if (topic) {
    const txt = [c.source_title, c.title, c.attribution_text, ...(c.topic_tags || [])].join(' ');
    for (const other of TOPIC_CATALOG) {
      if (other.topic_slug === c.topic_slug) continue;
      for (const e of other.topic_entities) {
        if ((topic.topic_entities || []).includes(e)) continue;
        if (containsEntity(txt, e)) { bad = true; break; }
      }
      if (bad) break;
    }
  }
  if (bad) removed.push(c.clip_key); else kept.push(c);
}
pool.clips = kept;
pool.count = kept.length;
fs.writeFileSync(poolPath, JSON.stringify(pool, null, 2) + '\n');
console.log(JSON.stringify({ before, after: kept.length, removed }));
