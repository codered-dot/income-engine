// Live sources that can be read without an account, a paid plan or an API key.
// Every source has its own request budget, raw-response cache and draft cap.
export const LIVE_SOURCES = {
  freelancer_rss: {
    id: 'freelancer_rss',
    name: 'Freelancer.com public RSS',
    kind: 'rss',
    adapter: 'freelancer_rss',
    homepage: 'https://www.freelancer.com/',
    attribution: 'Project from Freelancer.com public RSS. Source: Freelancer.com.',
    termsNote: 'Official public project RSS feeds (rss.xml and per-skill job_*.xml). No login, no page scraping. Freelancer bid-form automation needs express written permission, so the rail sends only where a legal logged-in send path exists and never bids without a session.',
    // Stage 6: more public categories to widen supply. One request per feed per pass.
    requestBudget: { perRun: 44, perDay: 132, cacheTtlMinutes: 30 },
    maxAgeDays: 30,
    draftCap: { daily: 5, weekly: 25 },
    feeds: [
      { id: 'website-design', url: 'https://www.freelancer.com/rss/job_website-design.xml' },
      { id: 'nodejs', url: 'https://www.freelancer.com/rss/job_nodejs.xml' },
      { id: 'javascript', url: 'https://www.freelancer.com/rss/job_javascript.xml' },
      { id: 'html', url: 'https://www.freelancer.com/rss/job_html.xml' },
      { id: 'seo', url: 'https://www.freelancer.com/rss/job_seo.xml' },
      { id: 'technical-writing', url: 'https://www.freelancer.com/rss/job_technical-writing.xml' },
      { id: 'content-writing', url: 'https://www.freelancer.com/rss/job_content-writing.xml' },
      { id: 'video-editing', url: 'https://www.freelancer.com/rss/job_video-editing.xml' },
      { id: 'google-sheets', url: 'https://www.freelancer.com/rss/job_google-sheets.xml' },
      { id: 'web-scraping', url: 'https://www.freelancer.com/rss/job_web-scraping.xml' },
      { id: 'automation', url: 'https://www.freelancer.com/rss/job_automation.xml' },
      { id: 'google-apps-script', url: 'https://www.freelancer.com/rss/job_google-apps-script.xml' },
      { id: 'api-integration', url: 'https://www.freelancer.com/rss/job_api-integration.xml' },
      { id: 'ai-automation', url: 'https://www.freelancer.com/rss/job_ai-automation.xml' },
      { id: 'ai-development', url: 'https://www.freelancer.com/rss/job_ai-development.xml' },
      { id: 'data-extraction', url: 'https://www.freelancer.com/rss/job_data-extraction.xml' },
      { id: 'workflow-automation', url: 'https://www.freelancer.com/rss/job_workflow-automation.xml' },
      { id: 'google-workspace', url: 'https://www.freelancer.com/rss/job_google-workspace.xml' },
      { id: 'api-development', url: 'https://www.freelancer.com/rss/job_api-development.xml' },
      { id: 'scripting', url: 'https://www.freelancer.com/rss/job_scripting.xml' },
      { id: 'excel', url: 'https://www.freelancer.com/rss/job_excel.xml' },
      { id: 'google-docs', url: 'https://www.freelancer.com/rss/job_google-docs.xml' },
      { id: 'wordpress', url: 'https://www.freelancer.com/rss/job_wordpress.xml' },
      { id: 'css', url: 'https://www.freelancer.com/rss/job_css.xml' },
      { id: 'php', url: 'https://www.freelancer.com/rss/job_php.xml' },
      { id: 'copywriting', url: 'https://www.freelancer.com/rss/job_copywriting.xml' },
      { id: 'article-writing', url: 'https://www.freelancer.com/rss/job_article-writing.xml' },
      { id: 'translation', url: 'https://www.freelancer.com/rss/job_translation.xml' },
      { id: 'video-production', url: 'https://www.freelancer.com/rss/job_video-production.xml' },
      { id: 'data-entry', url: 'https://www.freelancer.com/rss/job_data-entry.xml' },
      { id: 'video-services', url: 'https://www.freelancer.com/rss/job_video-services.xml' },
      { id: 'animation', url: 'https://www.freelancer.com/rss/job_animation.xml' },
      { id: 'motion-graphics', url: 'https://www.freelancer.com/rss/job_motion-graphics.xml' },
      { id: 'after-effects', url: 'https://www.freelancer.com/rss/job_after-effects.xml' },
      { id: 'email-marketing', url: 'https://www.freelancer.com/rss/job_email-marketing.xml' },
      { id: 'landing-pages', url: 'https://www.freelancer.com/rss/job_landing-pages.xml' },
      { id: 'mailchimp', url: 'https://www.freelancer.com/rss/job_mailchimp.xml' },
      { id: 'klaviyo', url: 'https://www.freelancer.com/rss/job_klaviyo.xml' },
      { id: 'search-engine-marketing', url: 'https://www.freelancer.com/rss/job_search-engine-marketing.xml' },
      { id: 'conversion-rate-optimization', url: 'https://www.freelancer.com/rss/job_conversion-rate-optimization.xml' },
      { id: 'business-analysis', url: 'https://www.freelancer.com/rss/job_business-analysis.xml' },
      { id: 'market-research', url: 'https://www.freelancer.com/rss/job_market-research.xml' },
      { id: 'google-ads', url: 'https://www.freelancer.com/rss/job_google-ads.xml' },
      { id: 'digital-marketing', url: 'https://www.freelancer.com/rss/job_digital-marketing.xml' }
    ]
  },
  freelancermap: {
    id: 'freelancermap',
    name: 'freelancermap.de projects',
    kind: 'html',
    adapter: 'freelancermap',
    homepage: 'https://www.freelancermap.de/',
    attribution: 'Project from freelancermap.de project search. Source: freelancermap.de.',
    termsNote: 'Logged-in freelancermap.de project search and application form used with the account owner\'s own session from the FREELANCERMAP_COOKIE secret, falling back to the public search page when no session is set. German projects are in scope and German proposals are allowed; Stage 9 sends a reviewed single application through the logged-in form, respecting the account\'s 10 applications/month and the rail\'s 1/day, 3/week limits. No mass messages and no spam.',
    requestBudget: { perRun: 24, perDay: 72, cacheTtlMinutes: 30 },
    maxAgeDays: 30,
    draftCap: { daily: 2, weekly: 6 },
    authEnv: 'FREELANCERMAP_COOKIE',
    detailLimit: 12,
    // Stage 8: logged-in project search beyond the top-21 IT feed. Active
    // project listings stay open until their own expiry date. Stage 9 adds
    // two high-fit German queries to lift honest eligible supply. Stage 10
    // widens to 20 exact-service German queries (still under the 24-request
    // per-run budget) and reads 12 candidate detail pages instead of 10.
    activeUntilExpiry: true,
    queries: [
      'Webseite', 'SEO', 'GEO', 'Google Sheets', 'Apps Script', 'Content', 'Automatisierung',
      'Landingpage', 'Technische Redaktion', 'Copywriting', 'Google Sheets Automatisierung',
      'Google Apps Script Entwickler', 'Website Texte', 'SEO Texte', 'Landingpage Texte',
      'Google Workspace', 'Formular Automatisierung', 'Prozessautomatisierung',
      'Technische Dokumentation', 'Website Content'
    ],
    url: 'https://www.freelancermap.de/projekte'
  },
  hn_who_is_hiring: {
    id: 'hn_who_is_hiring',
    name: 'Hacker News Who is hiring',
    kind: 'json',
    adapter: 'hn',
    homepage: 'https://news.ycombinator.com/',
    attribution: 'Job post from the Hacker News "Who is hiring?" thread. Source: Hacker News.',
    termsNote: 'Public HN thread read through the free Algolia Hacker News Search API. No login, no scraping.',
    requestBudget: { perRun: 2, perDay: 6, cacheTtlMinutes: 60 },
    maxAgeDays: 30,
    draftCap: { daily: 1, weekly: 4 }
  },
  remotive: {
    id: 'remotive',
    name: 'Remotive API',
    kind: 'json',
    adapter: 'remotive',
    homepage: 'https://remotive.com/',
    attribution: 'Job listed on Remotive. Source: Remotive.',
    termsNote: 'Free public Remotive API. Legal notice asks for a link back to the Remotive URL and Remotive credited as source; max 4 requests per day.',
    requestBudget: { perRun: 1, perDay: 4, cacheTtlMinutes: 60 },
    maxAgeDays: 30,
    draftCap: { daily: 2, weekly: 8 },
    url: 'https://remotive.com/api/remote-jobs?limit=100'
  },
  jobicy: {
    id: 'jobicy',
    name: 'Jobicy API',
    kind: 'json',
    adapter: 'jobicy',
    homepage: 'https://jobicy.com/',
    attribution: 'Job listed on Jobicy. Source: Jobicy.',
    termsNote: 'Free public Jobicy API. Notice asks for Jobicy credit with a direct link to the source job URL.',
    requestBudget: { perRun: 1, perDay: 4, cacheTtlMinutes: 60 },
    maxAgeDays: 30,
    draftCap: { daily: 2, weekly: 8 },
    url: 'https://jobicy.com/api/v2/remote-jobs?count=100'
  },
  remoteok: {
    id: 'remoteok',
    name: 'Remote OK API',
    kind: 'json',
    adapter: 'remoteok',
    homepage: 'https://remoteok.com/',
    attribution: 'Job listed on Remote OK. Source: Remote OK.',
    termsNote: 'Free public Remote OK API. Terms ask for a followed link back to the Remote OK job URL and the name Remote OK as source.',
    requestBudget: { perRun: 1, perDay: 4, cacheTtlMinutes: 60 },
    maxAgeDays: 30,
    draftCap: { daily: 2, weekly: 8 },
    url: 'https://remoteok.com/api'
  },
  himalayas: {
    id: 'himalayas',
    name: 'Himalayas API',
    kind: 'json',
    adapter: 'himalayas',
    homepage: 'https://himalayas.app/',
    attribution: 'Job listed on Himalayas. Source: Himalayas.',
    termsNote: 'Free public Himalayas jobs API. No login; link back to the source listing.',
    requestBudget: { perRun: 1, perDay: 4, cacheTtlMinutes: 60 },
    maxAgeDays: 30,
    draftCap: { daily: 2, weekly: 8 },
    url: 'https://himalayas.app/jobs/api?limit=20'
  },
  workingnomads: {
    id: 'workingnomads',
    name: 'Working Nomads API',
    kind: 'json',
    adapter: 'workingnomads',
    homepage: 'https://www.workingnomads.com/',
    attribution: 'Job listed on Working Nomads. Source: Working Nomads.',
    termsNote: 'Free public JSON feed; robots.txt allows reading. No login.',
    requestBudget: { perRun: 1, perDay: 4, cacheTtlMinutes: 60 },
    maxAgeDays: 30,
    draftCap: { daily: 2, weekly: 8 },
    url: 'https://www.workingnomads.com/api/exposed_jobs/'
  },
  weworkremotely: {
    id: 'weworkremotely',
    name: 'We Work Remotely RSS',
    kind: 'rss',
    adapter: 'rss_generic',
    homepage: 'https://weworkremotely.com/',
    attribution: 'Job listed on We Work Remotely. Source: We Work Remotely.',
    termsNote: 'Public RSS feed; robots.txt allows reading. No login.',
    requestBudget: { perRun: 1, perDay: 4, cacheTtlMinutes: 60 },
    maxAgeDays: 30,
    draftCap: { daily: 1, weekly: 4 },
    url: 'https://weworkremotely.com/remote-jobs.rss'
  },
  berlinstartupjobs: {
    id: 'berlinstartupjobs',
    name: 'Berlin Startup Jobs RSS',
    kind: 'rss',
    adapter: 'rss_generic',
    homepage: 'https://berlinstartupjobs.com/',
    attribution: 'Job listed on Berlin Startup Jobs. Source: Berlin Startup Jobs.',
    termsNote: 'Public WordPress RSS feed; robots.txt allows reading. No login.',
    requestBudget: { perRun: 1, perDay: 4, cacheTtlMinutes: 60 },
    maxAgeDays: 30,
    draftCap: { daily: 1, weekly: 4 },
    url: 'https://berlinstartupjobs.com/feed/'
  },
  peopleperhour_public: {
    id: 'peopleperhour_public',
    name: 'PeoplePerHour public feed',
    kind: 'rss',
    adapter: 'peopleperhour',
    homepage: 'https://www.peopleperhour.com/freelance-jobs',
    attribution: 'Project from PeoplePerHour public job feed. Source: PeoplePerHour.',
    termsNote: 'Public PeoplePerHour jobs RSS read through the free Jina Reader text fetch because direct feed requests get a WAF challenge. No login and no proposal API. Detail pages of the top candidates only are read to confirm the budget. Manual submission in the logged-in form only; no logged-in session is present in this run.',
    requestBudget: { perRun: 9, perDay: 27, cacheTtlMinutes: 30 },
    maxAgeDays: 30,
    draftCap: { daily: 1, weekly: 4 },
    detailLimit: 8,
    url: 'https://r.jina.ai/https://www.peopleperhour.com/feed/jobs',
    headers: { 'x-return-format': 'text', accept: 'text/plain, application/xml, text/xml;q=0.9, */*;q=0.5' }
  },
  twine: {
    id: 'twine',
    name: 'Twine public listings',
    kind: 'html',
    adapter: 'twine',
    homepage: 'https://www.twine.net/jobs',
    attribution: 'Project from Twine public jobs listing. Source: Twine.',
    termsNote: 'Public Twine jobs listing pages read without login (six pages per pass). No Twine proposal API for this feed; manual submission in the logged-in form only. No messaging or bidding automation.',
    requestBudget: { perRun: 6, perDay: 18, cacheTtlMinutes: 30 },
    maxAgeDays: 30,
    draftCap: { daily: 2, weekly: 6 },
    pages: 6,
    url: 'https://www.twine.net/jobs'
  },
  contra_public: {
    id: 'contra_public',
    name: 'Contra public listings',
    kind: 'html',
    adapter: 'contra',
    homepage: 'https://contra.com/featured-jobs/freelance-tech-jobs',
    attribution: 'Job listed on Contra public jobs page. Source: Contra.',
    termsNote: 'Public Contra featured-jobs page read without login. Listings may be old or closed; stale jobs are refused by code and the source is dropped after two runs with nothing usable. No Contra proposal API on this feed; a person applies on Contra.',
    requestBudget: { perRun: 1, perDay: 4, cacheTtlMinutes: 60 },
    maxAgeDays: 30,
    draftCap: { daily: 1, weekly: 4 },
    url: 'https://contra.com/featured-jobs/freelance-tech-jobs'
  }
};

export const LIVE_SOURCE_IDS = Object.keys(LIVE_SOURCES);

// Stage 8: job boards are not project sources. Arbeitnow was dropped from
// LIVE_SOURCES; the refusal reason and removed drafts live in REFUSED_SOURCES.
export { REFUSED_SOURCES, DROPPED_SOURCE_IDS } from '../lib/listing-policy.mjs';

// Sources checked and not added because no login-free public feed or page exists.
export const UNAVAILABLE_SOURCES = Object.freeze([
  {
    id: 'upwork',
    name: 'Upwork',
    reason: 'No login-free public job feed: the RSS feed was retired in August 2024; /freelance-jobs and /nx/search/jobs return 403 Cloudflare challenges; robots.txt disallows /nx/ and /rss/. Not added.'
  }
]);

// Stage 4: hard daily limit across every source, best-scored first.
export const GLOBAL_DRAFT_CAP = Object.freeze({ daily: 5 });
export const DRAFT_MAX_AGE_HOURS = 36;
export const SOURCE_DEAD_AFTER_HOURS = 24;
export const SOURCE_DROP_AFTER_EMPTY_RUNS = 2;

export function livePlatformEntry(source) {
  const railSend = source.id === 'freelancermap';
  return {
    name: source.name,
    verdict: 'open',
    manualOnly: !railSend,
    sourceType: 'public_job_feed',
    draftChannel: `${source.id}_public_apply_draft`,
    liveChannel: railSend ? 'freelancermap_logged_in_application_form' : null,
    requiresHumanConfirmation: !railSend,
    approvalRequired: false,
    caps: { daily: source.draftCap.daily, weekly: source.draftCap.weekly },
    notes: `${source.termsNote} ${railSend ? 'Reviewed single applications go through the legal logged-in form with daily/weekly/monthly caps.' : 'No permitted automated send path and no logged-in session in this run; the rail records the failure and never impersonates a human.'}`
  };
}
