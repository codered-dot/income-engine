import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

export const GENESIS_HASH = 'sha256:' + '0'.repeat(64);

export function canonicalizeJson(val) {
  if (val === null) return 'null';
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) throw new Error('ERR_LEDGER_NON_FINITE_NUMBER');
    return JSON.stringify(val);
  }
  if (typeof val === 'string') return JSON.stringify(val);
  if (Array.isArray(val)) return '[' + val.map((x) => canonicalizeJson(x)).join(',') + ']';
  if (typeof val === 'object') {
    const keys = Object.keys(val).filter((k) => val[k] !== undefined).sort();
    return '{' + keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(val[k])}`).join(',') + '}';
  }
  throw new Error(`ERR_LEDGER_UNSUPPORTED_TYPE: ${typeof val}`);
}

export function computeEntryHash(entry) {
  const clone = { ...entry };
  delete clone.entry_hash;
  return 'sha256:' + crypto.createHash('sha256').update(canonicalizeJson(clone), 'utf8').digest('hex');
}

export function assertGitAppendOnly({ ledgerPath = 'published_ledger.jsonl', baseRef = 'HEAD' } = {}) {
  try {
    execFileSync('git', ['rev-parse', '--is-inside-work-tree'], { stdio: 'ignore' });
  } catch {
    return { checked: false, reason: 'not_a_git_repo' };
  }
  let diff = '';
  try {
    diff = execFileSync('git', ['diff', '--unified=0', baseRef, '--', ledgerPath], { encoding: 'utf8' });
  } catch {
    return { checked: false, reason: 'no_git_base_ref' };
  }
  for (const line of diff.split(/\r?\n/)) {
    if (line.startsWith('---') || line.startsWith('+++') || line.startsWith('@@')) continue;
    if (line.startsWith('-')) throw new Error(`ERR_HARD_NO_DELETE_LEDGER_MUTATION: ${line.slice(0, 120)}`);
  }
  return { checked: true, deleted_lines: 0 };
}

function loadEntryValidator(schemaPath = 'os/schemas/published_ledger_entry.schema.json') {
  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  const ajv = new Ajv2020({ allErrors: true });
  addFormats(ajv);
  return ajv.compile(schema);
}

export async function verifyLedgerChain({
  ledgerPath = 'published_ledger.jsonl',
  anchorPath = 'os/state/ledger-anchor.json',
  schemaPath = 'os/schemas/published_ledger_entry.schema.json',
  skipGitDiff = false
} = {}) {
  if (!skipGitDiff) assertGitAppendOnly({ ledgerPath });
  const validate = loadEntryValidator(schemaPath);
  let raw = '';
  try { raw = await fsp.readFile(ledgerPath, 'utf8'); } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const retiredClipKeys = new Set();
  const seenSlots = new Set();
  let prevHash = GENESIS_HASH;

  for (let i = 0; i < lines.length; i += 1) {
    let entry;
    try { entry = JSON.parse(lines[i]); } catch (e) {
      throw new Error(`ERR_LEDGER_JSON_PARSE_LINE_${i + 1}: ${e.message}`);
    }
    if (!validate(entry)) {
      throw new Error(`ERR_LEDGER_SCHEMA_LINE_${i + 1}: ${JSON.stringify(validate.errors)}`);
    }
    if (entry.seq !== i + 1) {
      throw new Error(`ERR_LEDGER_SEQ_GAP_LINE_${i + 1}: expected ${i + 1}, got ${entry.seq}`);
    }
    if (entry.prev_hash !== prevHash) {
      throw new Error(`ERR_LEDGER_PREV_HASH_MISMATCH_LINE_${i + 1}: expected ${prevHash}, got ${entry.prev_hash}`);
    }
    const expectedHash = computeEntryHash(entry);
    if (entry.entry_hash !== expectedHash) {
      throw new Error(`ERR_LEDGER_ENTRY_HASH_TAMPER_LINE_${i + 1}: expected ${expectedHash}, got ${entry.entry_hash}`);
    }
    const slotKey = `${entry.episode_id}:${entry.platform}:${entry.format}`;
    if (seenSlots.has(slotKey)) throw new Error(`ERR_LEDGER_DUPLICATE_SLOT: ${slotKey}`);
    seenSlots.add(slotKey);
    for (const ck of entry.clip_keys) retiredClipKeys.add(ck);
    prevHash = entry.entry_hash;
  }

  let anchor = null;
  try { anchor = JSON.parse(await fsp.readFile(anchorPath, 'utf8')); } catch { anchor = null; }
  if (anchor && typeof anchor.head_seq === 'number') {
    if (lines.length < anchor.head_seq) {
      throw new Error(`ERR_LEDGER_TRUNCATED_BELOW_ANCHOR: ${lines.length} < ${anchor.head_seq}`);
    }
    if (anchor.head_seq > 0) {
      const anchoredLine = JSON.parse(lines[anchor.head_seq - 1]);
      if (anchoredLine.entry_hash !== anchor.head_entry_hash) {
        throw new Error(`ERR_LEDGER_ANCHOR_HASH_MISMATCH_AT_SEQ_${anchor.head_seq}`);
      }
    }
  }
  return { line_count: lines.length, head_seq: lines.length, head_entry_hash: prevHash, retired_clip_count: retiredClipKeys.size, seen_slots: seenSlots };
}

export async function appendEpisodeToLedger({
  episodeId,
  runDir = `os/state/runs/${episodeId}`,
  ledgerPath = 'published_ledger.jsonl',
  anchorPath = 'os/state/ledger-anchor.json',
  schemaPath = 'os/schemas/published_ledger_entry.schema.json',
  provenancePath = 'PROVENANCE_REGISTRY.jsonl',
  skipGitDiff = false
}) {
  if (!episodeId) throw new Error('ERR_MISSING_EPISODE_ID');
  const state = await verifyLedgerChain({ ledgerPath, anchorPath, schemaPath, skipGitDiff });
  const validate = loadEntryValidator(schemaPath);

  const receipts = JSON.parse(await fsp.readFile(`${runDir}/07-publish-receipts.json`, 'utf8'));
  const req = JSON.parse(await fsp.readFile(`${runDir}/prompt-pack-request.json`, 'utf8'));
  const rel = JSON.parse(await fsp.readFile(`${runDir}/06-release-assets.json`, 'utf8'));
  const provLines = fs.readFileSync(provenancePath, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
  const provMap = new Map(provLines.map((r) => [r.clip_key, r]));

  const shortKeys = (req.clip_pool || []).filter((c) => (receipts.short_clip_ids || []).includes(c.clip_id)).map((c) => c.clip_key || c.clip_id);
  const longKeys = (req.clip_pool || []).filter((c) => (receipts.long_clip_ids || []).includes(c.clip_id)).map((c) => c.clip_key || c.clip_id);
  const fallbackAll = (req.clip_pool || []).map((c) => c.clip_key || c.clip_id);

  const appendLines = [];
  let seq = state.head_seq;
  let prevHash = state.head_entry_hash;
  const retiredSet = new Set();

  for (const slot of receipts.slots || []) {
    if (!['published', 'verified_live', 'staged_human'].includes(slot.status)) continue;
    const slotKey = `${episodeId}:${slot.platform}:${slot.format}`;
    if (state.seen_slots.has(slotKey)) continue;
    const keys = slot.format === 'short'
      ? (shortKeys.length === 22 ? shortKeys : fallbackAll.slice(0, 22))
      : (longKeys.length === 54 ? longKeys : fallbackAll.slice(22, 76));
    if (keys.length < 22) throw new Error(`ERR_LEDGER_INSUFFICIENT_CLIP_KEYS: ${keys.length}`);
    const provHashes = keys.map((k) => {
      const rec = provMap.get(k);
      if (!rec || !rec.capture_sha256) throw new Error(`ERR_LEDGER_MISSING_PROVENANCE_HASH: ${k}`);
      retiredSet.add(k);
      return rec.capture_sha256;
    });
    const attrib = keys.map((k) => provMap.get(k).attribution).join(' | ').slice(0, 1500);
    seq += 1;
    const draft = {
      schema_version: '2026.12.1',
      seq,
      prev_hash: prevHash,
      episode_id: episodeId,
      run_id: receipts.run_id || process.env.GITHUB_RUN_ID || `local_${episodeId}`,
      platform: slot.platform,
      format: slot.format,
      publish_mode: slot.publish_mode || (slot.status === 'staged_human' ? (slot.platform === 'rumble' ? 'rumble_studio_drop_bundle' : 'odysee_staged_human_upload') : 'api_published'),
      external_video_id: String(slot.external_video_id || slot.queue_id || 'pending_human'),
      external_url: slot.external_url || slot.one_tap_upload_url,
      video_sha256: slot.video_sha256 || (slot.format === 'short' ? rel.short?.sha256 : rel.long?.sha256),
      thumbnail_sha256: slot.thumbnail_sha256 || rel.thumbnails?.[slot.platform]?.sha256 || rel.short?.sha256,
      clip_keys: keys,
      provenance_hashes: provHashes,
      title: slot.title,
      attribution_text: attrib,
      published_at_utc: slot.published_at_utc || new Date().toISOString(),
      status: slot.status
    };
    draft.entry_hash = computeEntryHash(draft);
    if (!validate(draft)) throw new Error(`ERR_LEDGER_NEW_ENTRY_INVALID: ${JSON.stringify(validate.errors)}`);
    appendLines.push(JSON.stringify(draft));
    prevHash = draft.entry_hash;
  }

  if (appendLines.length > 0) {
    await fsp.mkdir(path.dirname(ledgerPath) === '.' ? '.' : path.dirname(ledgerPath), { recursive: true });
    await fsp.appendFile(ledgerPath, appendLines.join('\n') + '\n', { encoding: 'utf8', flag: 'a' });
  }

  let gitParent = 'unknown';
  try { gitParent = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch {}
  const anchorOut = {
    schema_version: '2026.12.1',
    head_seq: seq,
    head_entry_hash: prevHash,
    head_git_commit_parent: gitParent,
    line_count: seq,
    total_clip_keys_retired: state.retired_clip_count + retiredSet.size,
    updated_at_utc: new Date().toISOString()
  };
  await fsp.mkdir(path.dirname(anchorPath), { recursive: true });
  const tmpAnchor = `${anchorPath}.tmp.${process.pid}`;
  await fsp.writeFile(tmpAnchor, JSON.stringify(anchorOut, null, 2) + '\n', 'utf8');
  await fsp.rename(tmpAnchor, anchorPath);
  return { appended: appendLines.length, anchor: anchorOut };
}

function parseArgs(argv) {
  const out = {};
  for (const a of argv.slice(2)) {
    if (a.startsWith('--')) {
      const [k, ...rest] = a.slice(2).split('=');
      out[k] = rest.length ? rest.join('=') : true;
    }
  }
  return out;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const args = parseArgs(process.argv);
  const skipGitDiff = Boolean(args['skip-git-diff']);
  if (args['append-episode']) {
    const res = await appendEpisodeToLedger({ episodeId: String(args['append-episode']), runDir: args['run-dir'] || `os/state/runs/${args['append-episode']}`, skipGitDiff });
    console.log(JSON.stringify(res, null, 2));
  } else {
    const res = await verifyLedgerChain({ skipGitDiff });
    console.log(JSON.stringify({ ok: true, head_seq: res.head_seq, head_entry_hash: res.head_entry_hash, retired_clip_count: res.retired_clip_count }, null, 2));
  }
}
