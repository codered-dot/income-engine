import { runSkillGate, runStagePipeline } from './run-gates.mjs';

export function validateDiscoveryJob(jobPayload, nowIso = null) {
  return runSkillGate('tos-safe-job-discovery', jobPayload, { now: nowIso });
}

export function validateProposalPacket(packetBySkill, nowIso = null) {
  return runStagePipeline('proposal', packetBySkill, { now: nowIso });
}

export function validateReplyPacket(packetBySkill, nowIso = null) {
  return runStagePipeline('reply', packetBySkill, { now: nowIso });
}

export function validateFollowUpPacket(packetBySkill, nowIso = null) {
  return runStagePipeline('followup', packetBySkill, { now: nowIso });
}

export function validateOfferCatalogPacket(packetBySkill, nowIso = null) {
  return runStagePipeline('offer', packetBySkill, { now: nowIso });
}

export function validatePipelineTransition(transitionPayload, nowIso = null) {
  return runSkillGate('pipeline-and-contract-tracker', transitionPayload, { now: nowIso });
}
