import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { TOPIC_CATALOG, passesTopicTextPolicy } from '../gates/topic-coherence.mjs';
import { runVisualAudit, probeSourceStreams } from './download-and-verify.mjs';
import { parseCliArgs } from '../../os/core/cli-args.mjs';

export async function auditExistingPool({
  poolPath = 'stream/pools/cc-verified-pool.json',
  minDurationSec = 24.5
} = {}) {
  const pool = JSON.parse(await fsp.readFile(poolPath, 'utf8'));
  const summary = { kept: {}, quarantined: {} };

  for (const c of pool.clips || []) {
    const cat = TOPIC_CATALOG.find((t) => t.topic_slug === c.topic_slug);
    if (!cat) {
      c.topic_slug = 'unclassified';
      summary.quarantined.unclassified = (summary.quarantined.unclassified || 0) + 1;
      continue;
    }
    const text = [c.source_title, c.title, c.attribution_text, ...(c.topic_tags || [])].join(' ');
    const pol = passesTopicTextPolicy(text, cat);
    if (!pol.ok) {
      c.quarantine_reason = pol.reason;
      c.topic_slug = 'rejected_text_policy';
      summary.quarantined[c.topic_slug] = (summary.quarantined[c.topic_slug] || 0) + 1;
      continue;
    }
    if (c.local_path && fs.existsSync(c.local_path)) {
      const st = probeSourceStreams(c.local_path);
      if (st.duration_s < minDurationSec) {
        c.quarantine_reason = `duration=${st.duration_s} < ${minDurationSec}`;
        c.topic_slug = 'rejected_too_short_no_loop';
        summary.quarantined[c.topic_slug] = (summary.quarantined[c.topic_slug] || 0) + 1;
        continue;
      }
      const vis = runVisualAudit(c.local_path);
      if (!vis.ok) {
        c.quarantine_reason = (vis.reasons || []).join('; ');
        c.topic_slug = 'rejected_visual_audit';
        summary.quarantined[c.topic_slug] = (summary.quarantined[c.topic_slug] || 0) + 1;
        continue;
      }
      c.visual_audit_passed = true;
    } else if (Number(c.duration_s || 0) < minDurationSec) {
      c.quarantine_reason = `duration=${c.duration_s} < ${minDurationSec}`;
      c.topic_slug = 'rejected_too_short_no_loop';
      summary.quarantined[c.topic_slug] = (summary.quarantined[c.topic_slug] || 0) + 1;
      continue;
    }
    summary.kept[c.topic_slug] = (summary.kept[c.topic_slug] || 0) + 1;
  }

  pool.audited_at_utc = new Date().toISOString();
  pool.audit_summary = summary;
  await fsp.writeFile(poolPath, JSON.stringify(pool, null, 2) + '\n', 'utf8');
  return summary;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const { flags } = parseCliArgs(process.argv);
  const res = await auditExistingPool({
    poolPath: flags.pool || 'stream/pools/cc-verified-pool.json',
    minDurationSec: Number(flags['min-dur'] || 24.5)
  });
  console.log(JSON.stringify(res, null, 2));
}
