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

async function writeStateAtomically(statePath, payload) {
  await fsp.mkdir(path.dirname(statePath), { recursive: true });
  const tmp = `${statePath}.tmp.${process.pid}`;
  await fsp.writeFile(tmp, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  await fsp.rename(tmp, statePath);
}

export async function readFsmState(statePath = 'os/state/fsm-checkpoint.json') {
  try { return JSON.parse(await fsp.readFile(statePath, 'utf8')); } catch { return { state: 'IDLE', episode_id: null, last_completed_stage: null, history: [] }; }
}

export async function beginEpisodeRun({ episodeId, resume = false, statePath = 'os/state/fsm-checkpoint.json' }) {
  const cur = await readFsmState(statePath);
  if (cur.state === 'COMPLETED' || cur.state === 'HALTED_FAIL_CLOSED' || (cur.episode_id && cur.episode_id !== episodeId && cur.state !== 'IDLE')) {
    const reset = {
      episode_id: episodeId,
      state: 'IDLE',
      last_completed_stage: resume && cur.episode_id === episodeId ? cur.last_completed_stage : null,
      updated_at_utc: new Date().toISOString(),
      metadata: { reset_from: cur.state, resume },
      history: [...(cur.history || []).slice(-29), { from: cur.state, to: 'IDLE', at: new Date().toISOString() }]
    };
    await writeStateAtomically(statePath, reset);
    return reset;
  }
  return cur;
}

export async function transitionState(nextState, { episodeId, lastCompletedStage = null, metadata = {}, statePath = 'os/state/fsm-checkpoint.json' }) {
  const cur = await readFsmState(statePath);
  const allowed = TRANSITIONS[cur.state] || [];
  if (!allowed.includes(nextState) && cur.state !== nextState) {
    throw new Error(`ERR_ILLEGAL_FSM_TRANSITION: ${cur.state} -> ${nextState}`);
  }
  const updated = {
    episode_id: episodeId,
    state: nextState,
    last_completed_stage: lastCompletedStage ?? cur.last_completed_stage,
    updated_at_utc: new Date().toISOString(),
    metadata,
    history: [...(cur.history || []).slice(-29), { from: cur.state, to: nextState, at: new Date().toISOString() }]
  };
  await writeStateAtomically(statePath, updated);
  return updated;
}
