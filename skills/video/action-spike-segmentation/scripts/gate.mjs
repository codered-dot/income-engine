#!/usr/bin/env node
/**
 * Skill 2 — action-spike-segmentation.
 * Zero dead openings: every cut starts within 0.4 s of its primary event
 * anchor and declares a visible state change. Menus, loading screens and idle
 * walking are refused.
 */
import { fail, loadEpisode, result, runGate } from "../../lib/gate.mjs";
import { segmentsOf } from "../../lib/evidence.mjs";

const SKILL = "action-spike-segmentation";
const MAX_LEAD_SECONDS = 0.4;

runGate(SKILL, (args) => check(loadEpisode(args.episode)));

function check(ep) {
  const errors = [];
  const evidence = {};
  for (const kind of ["short", "long"]) {
    const cut = kind === "short" ? ep.cutShort : ep.cutLong;
    if (!cut) {
      errors.push(fail("CUT_MISSING", `${kind}: cut JSON is missing`));
      continue;
    }
    const segs = segmentsOf(cut, kind);
    if (!segs.length) {
      errors.push(fail("SEGMENTS_MISSING", `${kind}: no segments`));
      continue;
    }
    let maxLead = 0;
    let missingState = 0;
    let missingAction = 0;
    for (const seg of segs) {
      const action = seg.action;
      if (!action || typeof action !== "object") {
        missingAction += 1;
        continue;
      }
      const lead = Number(action.lead_seconds);
      const inWindow = action.anchor_in_window === true;
      const leadLimit = inWindow ? Math.max(MAX_LEAD_SECONDS, Number(seg.seconds || 0)) : MAX_LEAD_SECONDS;
      if (!Number.isFinite(lead) || lead < 0 || lead > leadLimit) {
        errors.push(fail("ACTION_LEAD_TOO_LONG", `${kind} cut ${seg.index ?? seg.id}: lead ${action.lead_seconds}s is outside 0..${leadLimit.toFixed(2)}s`, { clip: seg.clip, source_start: seg.source_start }));
      } else {
        maxLead = Math.max(maxLead, lead);
      }
      if (!action.state_change || !String(action.state_change).trim()) missingState += 1;
      if (action.anchor_used !== true) errors.push(fail("ACTION_ANCHOR_NOT_USED", `${kind} cut ${seg.index ?? seg.id}: no measured loud/action anchor was used`));
    }
    if (missingAction) errors.push(fail("ACTION_EVIDENCE_MISSING", `${kind}: ${missingAction} cut(s) have no action evidence block`));
    if (missingState) errors.push(fail("STATE_CHANGE_MISSING", `${kind}: ${missingState} cut(s) have no visible state change`));
    const hook = kind === "short" ? segs.slice(0, 3) : (cut.hook?.length ? cut.hook : segs.slice(0, 1));
    const first = hook[0];
    if (!first?.action) errors.push(fail("HOOK_ACTION_EVIDENCE_MISSING", `${kind}: first hook cut has no action evidence`));
    else if (Number(first.action.lead_seconds) > (first.action.anchor_in_window === true ? Math.max(MAX_LEAD_SECONDS, Number(first.seconds || 0)) : MAX_LEAD_SECONDS)) errors.push(fail("HOOK_DEAD_OPENING", `${kind}: first hook cut starts ${first.action.lead_seconds}s before the event`));
    if (new Set(hook.map((s) => s.clip)).size !== hook.length) errors.push(fail("HOOK_REPEATS_CLIP", `${kind}: hook cuts repeat a source clip`));
    evidence[kind] = { cuts: segs.length, max_lead_seconds: Number(maxLead.toFixed(3)), missing_action: missingAction, missing_state_change: missingState, hook_clips: hook.length };
  }
  return result(SKILL, errors, evidence);
}
