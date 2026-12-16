// Caps and channels from plans/freelance-agent-architecture.md (checked 2026-12-16).
// Caps count proposal drafts in this offline stage. No live send is implemented.
import { LIVE_SOURCES, livePlatformEntry } from './sources.mjs';

export const FX_TO_EUR = Object.freeze({ EUR: 1, USD: 1, GBP: 1.15, INR: 0.011, CHF: 1.05, CAD: 0.68, AUD: 0.6 });
export const FX_NOTE = 'EUR/USD at 1:1. GBP/INR/CHF/CAD/AUD rates are conservative working rates; recheck before quoting.';

export const PLATFORMS = {
  contra: {
    name: 'Contra', verdict: 'open', manualOnly: false,
    draftChannel: 'contra_mcp_draft', liveChannel: 'contra_mcp_confirmed',
    requiresHumanConfirmation: true, approvalRequired: false,
    caps: { daily: 5, weekly: 25 },
    notes: 'Official MCP via OAuth; draft/preview then human confirm. Free plan job opportunities are limited; 5/day warm-up.'
  },
  upwork: {
    name: 'Upwork', verdict: 'restricted', manualOnly: false,
    draftChannel: 'upwork_mcp_draft', liveChannel: 'upwork_mcp_confirmed',
    requiresHumanConfirmation: true, approvalRequired: false,
    caps: { daily: 3, weekly: 10 }, minIntervalHours: 1,
    notes: 'Official MCP or approved API only. MCP drafts need human confirm; no polling more than hourly.'
  },
  freelancer: {
    name: 'Freelancer.com', verdict: 'restricted', manualOnly: true,
    draftChannel: 'freelancer_manual_draft', liveChannel: 'freelancer_api_or_mcp',
    requiresHumanConfirmation: true, approvalRequired: true, approvalKey: 'freelancerWrittenPermission',
    caps: { daily: 1, weekly: 2, monthly: 6 }, minIntervalHours: 120,
    notes: 'API/MCP needs express written permission. Free tier is 1 bid/120h; manual draft only until approved.'
  },
  fiverr: {
    name: 'Fiverr', verdict: 'restricted', manualOnly: true,
    draftChannel: 'fiverr_manual_offer_draft', liveChannel: null,
    requiresHumanConfirmation: true, approvalRequired: true, approvalKey: 'fiverrAuthorisedApp',
    caps: { daily: 5, weekly: 25 },
    notes: 'No seller proposal API. Custom offers are manual; authorised API replies in existing inbox only.'
  },
  guru: {
    name: 'Guru', verdict: 'restricted', manualOnly: true,
    draftChannel: 'guru_manual_or_approved_api_draft', liveChannel: 'guru_approved_api',
    requiresHumanConfirmation: true, approvalRequired: true, approvalKey: 'guruApiApproved',
    caps: { daily: 1, weekly: 3, monthly: 10 },
    notes: 'Approved API app + ID verification required. Basic plan has 10 quotes/month; manual draft until approved.'
  },
  peopleperhour: {
    name: 'PeoplePerHour', verdict: 'risky', manualOnly: true,
    draftChannel: 'peopleperhour_manual_draft', liveChannel: null,
    requiresHumanConfirmation: true, approvalRequired: false,
    caps: { daily: 1, weekly: 4, monthly: 15 },
    notes: 'No proposal API; 15 free credits/month. Human submits in the logged-in form; no auto-responders.'
  },
  workana: {
    name: 'Workana', verdict: 'risky', manualOnly: true,
    draftChannel: 'workana_manual_draft', liveChannel: null,
    requiresHumanConfirmation: true, approvalRequired: false,
    caps: { daily: 1, weekly: 3 },
    notes: 'No public API; scraping and automated proposals banned. Human submits manual draft.'
  },
  freelancermap: {
    name: 'freelancermap', verdict: 'risky', manualOnly: true,
    draftChannel: 'freelancermap_manual_draft', liveChannel: null,
    requiresHumanConfirmation: true, approvalRequired: false,
    caps: { daily: 1, weekly: 3, monthly: 10 },
    notes: 'No freelancer proposal API; Basic free 10 applications/month. Human submits; no scraper.'
  },
  linkedin: {
    name: 'LinkedIn', verdict: 'risky', manualOnly: true,
    draftChannel: 'linkedin_manual_draft', liveChannel: null,
    requiresHumanConfirmation: true, approvalRequired: false,
    caps: { daily: 1, weekly: 3 },
    notes: 'Third-party automation banned. Owner posts/replies manually; draft only.'
  },
  malt: {
    name: 'Malt', verdict: 'risky', manualOnly: true,
    draftChannel: 'malt_manual_draft', liveChannel: null,
    requiresHumanConfirmation: true, approvalRequired: false,
    caps: { daily: 1, weekly: 3 },
    notes: 'No application API; scraping banned. Reply to invitations manually.'
  },
  toptal: {
    name: 'Toptal', verdict: 'risky', manualOnly: true,
    draftChannel: 'toptal_manual_draft', liveChannel: null,
    requiresHumanConfirmation: true, approvalRequired: false,
    caps: { daily: 1, weekly: 3 },
    notes: 'No bidding; screening/matching only. Manual profile work.'
  },
  codeable: {
    name: 'Codeable', verdict: 'risky', manualOnly: true,
    draftChannel: 'codeable_manual_draft', liveChannel: null,
    requiresHumanConfirmation: true, approvalRequired: false,
    caps: { daily: 1, weekly: 3 },
    notes: 'No bidding; estimates after vetting. Manual only.'
  },
  hubstaff: {
    name: 'Hubstaff Talent', verdict: 'risky', manualOnly: true,
    draftChannel: 'hubstaff_manual_draft', liveChannel: null,
    requiresHumanConfirmation: true, approvalRequired: false,
    caps: { daily: 1, weekly: 7, monthly: 30 },
    notes: 'Automated contact banned. Platform max 3 applications/hour, 30/30 days; human submits.'
  },
  golance: {
    name: 'goLance', verdict: 'risky', manualOnly: true,
    draftChannel: 'golance_manual_draft', liveChannel: null,
    requiresHumanConfirmation: true, approvalRequired: false,
    caps: { daily: 3, weekly: 10 },
    notes: 'No proposal API; automated extraction/access banned. Human submits.'
  },
  jobbers: {
    name: 'Jobbers', verdict: 'risky', manualOnly: true,
    draftChannel: 'jobbers_manual_draft', liveChannel: null,
    requiresHumanConfirmation: true, approvalRequired: false,
    caps: { daily: 0, weekly: 0 },
    notes: 'Proposals cost paid credits; no free allocation. Skip.'
  },
  ...Object.fromEntries(Object.values(LIVE_SOURCES).map((source) => [source.id, livePlatformEntry(source)]))
};

export const PLATFORM_IDS = Object.keys(PLATFORMS);
