import { PLATFORMS } from '../config/platforms.mjs';

// Draft gate: can this platform prepare a draft in the offline pipeline?
export function evaluateDraftGate(platform) {
  const cfg = PLATFORMS[platform];
  if (!cfg) return { allowedDraft: false, liveSendAllowed: false, reason: 'platform_not_supported', platform };
  if (cfg.caps.daily === 0 || cfg.caps.weekly === 0) {
    return { allowedDraft: false, liveSendAllowed: false, reason: 'platform_skipped_no_free_proposals', platform };
  }
  const railSend = platform === 'freelancermap' && cfg.liveChannel === 'freelancermap_logged_in_application_form';
  const reason = railSend
    ? 'legal_logged_in_send_rail'
    : cfg.sourceType === 'public_job_feed'
      ? 'public_feed_draft_only_human_applies'
      : cfg.manualOnly ? 'manual_only_draft_for_logged_in_session' : 'official_channel_draft_requires_human_confirmation';
  return {
    allowedDraft: true,
    liveSendAllowed: railSend,
    requiresHuman: !railSend,
    draftChannel: cfg.draftChannel,
    liveChannel: cfg.liveChannel || null,
    verdict: cfg.verdict,
    reason,
    note: cfg.notes
  };
}

// Live send guard. The offline stage never calls this to send; tests prove the guard refuses unsafe channels.
export function assertSendAllowed({ platform, channel, approvals = {} }) {
  const cfg = PLATFORMS[platform];
  if (!cfg) return { allowed: false, reason: 'platform_not_supported' };
  if (platform === 'fiverr') return { allowed: false, reason: 'fiverr_has_no_seller_proposal_api; custom offer is manual' };

  if (platform === 'freelancermap') {
    if (channel !== 'freelancermap_logged_in_application_form') return { allowed: false, reason: 'unapproved_channel' };
    return { allowed: true, reason: 'legal_logged_in_application_form' };
  }

  if (platform === 'contra') {
    if (channel !== 'contra_mcp_confirmed') return { allowed: false, reason: 'unapproved_channel' };
    if (!approvals.contraHumanConfirmed) return { allowed: false, reason: 'human_confirmation_required' };
    return { allowed: true, reason: 'approved_mcp_confirmed_write' };
  }
  if (platform === 'upwork') {
    if (channel === 'upwork_mcp_confirmed') {
      if (!approvals.upworkHumanConfirmed) return { allowed: false, reason: 'human_confirmation_required' };
      return { allowed: true, reason: 'approved_mcp_confirmed_write' };
    }
    if (channel === 'upwork_api') {
      if (!approvals.upworkApiApproved) return { allowed: false, reason: 'upwork_api_approval_required' };
      return { allowed: true, reason: 'approved_api_write' };
    }
    return { allowed: false, reason: 'unapproved_channel' };
  }
  if (platform === 'guru') {
    if (channel !== 'guru_approved_api') return { allowed: false, reason: 'unapproved_channel' };
    if (!approvals.guruApiApproved) return { allowed: false, reason: 'guru_api_approval_required' };
    return { allowed: true, reason: 'approved_api_write' };
  }
  if (platform === 'freelancer') {
    if (channel !== 'freelancer_api_or_mcp') return { allowed: false, reason: 'unapproved_channel' };
    if (!approvals.freelancerWrittenPermission) return { allowed: false, reason: 'written_permission_required' };
    return { allowed: true, reason: 'approved_api_write' };
  }
  if (cfg.manualOnly || cfg.verdict === 'risky') return { allowed: false, reason: 'manual_only_no_automated_send' };
  return { allowed: false, reason: 'no_live_send_channel_defined' };
}
