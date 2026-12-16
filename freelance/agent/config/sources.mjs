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
    termsNote: 'Official public project RSS feeds (rss.xml and per-skill job_*.xml). No login, no page scraping, no bid automation. Human sends every draft on Freelancer.com.',
    requestBudget: { perRun: 20, perDay: 40, cacheTtlMinutes: 30 },
    maxAgeDays: 30,
    // Stage 5: the global 5/day cap is the only daily draft limit. Freelancer
    // RSS is the productive source; its own cap must not block 5 good drafts.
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
      { id: 'scripting', url: 'https://www.freelancer.com/rss/job_scripting.xml' }
    ]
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
  }
};

export const LIVE_SOURCE_IDS = Object.keys(LIVE_SOURCES);

// Stage 4: hard daily limit across every source, best-scored first.
export const GLOBAL_DRAFT_CAP = Object.freeze({ daily: 5 });
export const DRAFT_MAX_AGE_HOURS = 36;

export function livePlatformEntry(source) {
  return {
    name: source.name,
    verdict: 'open',
    manualOnly: true,
    sourceType: 'public_job_feed',
    draftChannel: `${source.id}_public_apply_draft`,
    liveChannel: null,
    requiresHumanConfirmation: true,
    approvalRequired: false,
    caps: { daily: source.draftCap.daily, weekly: source.draftCap.weekly },
    notes: `${source.termsNote} Pipeline drafts only; a person sends from the job link.`
  };
}
