import fsp from 'node:fs/promises';
import path from 'node:path';

export const STATES = ['IDLE', 'PREFLIGHT', 'BRIEFING', 'PROVENANCE_CHECK', 'ALLOCATE', 'PLAN', 'RENDER', 'GATE_VERIFY', 'RELEASE_STAGE', 'UPLOAD', 'READBACK_VERIFY', 'LEDGER_COMMIT', 'SELF_ANALYZE', 'COMPLETED', 'HALTED_FAIL_CLOSED'];

const TRANSITIONS = {
  IDLE: ['PREFLIGHT'],
  PREFLIGHT: ['BRIEFING', 'HALTED_FAIL_CLOSED'],
  BRIEFING: ['PROVENANCE_CHECK', 'HALTED_FAIL_CLOSED'],
  PROVENANCE_CHECK: ['ALLOCATE', 'HALTED_FAIL_CLOSED'],
  ALLOCATE: ['PLAN', 'HALTED_FAIL_CLOSED'],
  PLAN: ['RENDER', 'HALTED_FAIL_CLOSED'],
  RENDER: ['GATE_VERIFY', 'HALTED_FAIL_CLOSED'],
  GATE_VERIFY: ['RELEASE_STAGE', 'HALTED_FAIL_CLOSED'],
  RELEASE_STAGE: ['UPLOAD', 'HALTED_FAIL_CLOSED'],
  UPLOAD: ['READBACK_VERIFY', 'HALTED_FAIL_CLOSED'],
  READBACK_VERIFY: ['LEDGER_COMMIT', 'HALTED_FAIL_CLOSED'],
  LEDGER_COMMIT: ['SELF_ANALYZE', 'HALTED_FAIL_CLOSED'],
  SELF_ANALYZE: ['COMPLETED', 'HALTED_FAIL_CLOSED'],
  COMPLETED: ['IDLE'],
  HALTED_FAIL_CLOSED: ['IDLE']
};

export async function transitionState(nextState, { episodeId, metadata = {}, statePath = 'os/state/fsm-checkpoint.json' }) {
  let cur = { state: 'IDLE', episode_id: episodeId, history: [] };
  try { cur = JSON.parse(await fsp.readFile(statePath, 'utf8')); } catch {}
  const allowed = TRANSITIONS[cur.state] || [];
  if (!allowed.includes(nextState) && cur.state !== nextState) {
    throw new Error(`ERR_ILLEGAL_FSM_TRANSITION: ${cur.state} -> ${nextState}`);
  }
  const updated = {
    episode_id: episodeId,
    state: nextState,
    updated_at_utc: new Date().toISOString(),
    metadata,
    history: [...(cur.history || []).slice(-30), { from: cur.state, to: nextState, at: new Date().toISOString() }]
  };
  await fsp.mkdir(path.dirname(statePath), { recursive: true });
  const tmp = `${statePath}.tmp.${process.pid}`;
  await fsp.writeFile(tmp, JSON.stringify(updated, null, 2) + '\n', 'utf8');
  await fsp.rename(tmp, statePath);
  return updated;
}
