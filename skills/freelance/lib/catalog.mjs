/**
 * Freelance rail catalog: the five platforms we hold accounts on, the legal
 * channel per platform, the service price floors and the allowed markets.
 * Values come from plans/freelance-agent-architecture.md and Master's rules
 * of 2026-12-17. No network, no secrets, no credentials.
 */

export const SERVICE_FLOORS = Object.freeze({
  audit: 149,
  llms_robots: 129,
  schema: 149,
  technical_seo: 149,
  static_site: 349,
  actions: 249,
  node_script: 149,
  sheets_apps_script: 149,
  apify: 199,
  landing_page_copy: 149,
  video: 149,
  writing: 149,
  worker_api: 299,
});

export const ACCOUNT_PLATFORMS = Object.freeze(['fiverr', 'freelancer', 'freelancermap', 'contra', 'hubstaff']);

export const PLATFORM_DOMAINS = Object.freeze({
  freelancermap: ['www.freelancermap.de', 'freelancermap.de', 'www.freelancermap.com', 'freelancermap.com'],
  freelancer: ['www.freelancer.com', 'freelancer.com'],
  fiverr: ['www.fiverr.com', 'fiverr.com'],
  contra: ['contra.com', 'www.contra.com'],
  hubstaff: ['talent.hubstaff.com', 'www.talent.hubstaff.com', 'hubstafftalent.net', 'www.hubstafftalent.net'],
});

export const PLATFORM_CHANNELS = Object.freeze({
  freelancermap: ['platform_logged_in_form'],
  contra: ['official_mcp_draft', 'human_click_queue'],
  freelancer: ['human_click_queue', 'official_api'],
  fiverr: ['human_click_queue', 'approved_api_inbox'],
  hubstaff: ['human_click_queue'],
});

export const CHANNEL_LANES = Object.freeze({
  platform_logged_in_form: 'logged_in_form_single',
  official_mcp_draft: 'official_mcp_draft',
  human_click_queue: 'human_click_queue',
  approved_api_inbox: 'api_reply_only',
  official_api: 'official_api',
  solicited_email: 'solicited_email',
});

// English-speaking + European markets only. No Iranian/Persian market.
export const ALLOWED_MARKETS = Object.freeze([
  'US', 'GB', 'UK', 'CA', 'AU', 'NZ', 'IE',
  'DE', 'AT', 'CH', 'NL', 'BE', 'LU', 'FR', 'ES', 'PT', 'IT', 'MT', 'CY', 'GR',
  'SE', 'NO', 'DK', 'FI', 'IS', 'EE', 'LV', 'LT', 'PL', 'CZ', 'SK', 'HU', 'RO',
  'BG', 'HR', 'SI', 'RS', 'UA', 'MD', 'AL', 'MK', 'BA', 'ME', 'XK',
]);

export const ALLOWED_LANGUAGES = Object.freeze(['en', 'de']);

export const BRAND_NAMES = Object.freeze(['codered', 'codered engine', 'codered_engine', 'codered.engine', 'codered-engine']);

export const PLATFORM_ALLOW_REAL_NAME_DISPLAY = Object.freeze(['fiverr', 'linkedin']);

export const STAGES = Object.freeze([
  'discovered', 'qualified', 'drafted', 'sent', 'replied', 'scoped', 'quoted',
  'contract', 'delivered', 'invoiced', 'paid', 'lost', 'closed_no_reply',
]);

export const TERMINAL_STAGES = Object.freeze(['paid', 'lost', 'closed_no_reply']);
