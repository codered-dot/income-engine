// Real services from plans/freelance-agent-architecture.md.
// Floors are list prices in EUR/USD at 1:1, before platform fees.
export const SCORE_THRESHOLD = 65;

export const SERVICES = {
  audit: {
    name: 'AI-readiness / GEO audit',
    floor: 149,
    estimatedHours: 2,
    deliveryDays: 1,
    proof: 'A real ten-page run on www.netlify.com scored 91.4/100: https://pomf2.lain.la/f/rl8fr74l.pdf',
    proofUrl: 'https://pomf2.lain.la/f/rl8fr74l.pdf',
    strong: ['ai readiness', 'geo/aeo', 'geo audit', 'generative engine', 'ai search', 'ai visibility', 'ai overviews', 'chatgpt', 'perplexity', 'ai crawlers', 'llms.txt', 'technical seo'],
    normal: ['seo', 'schema', 'structured data', 'audit', 'aeo', 'robots.txt', 'sitemap', 'website'],
    negative: ['google business profile', 'local citations', 'local seo', 'link building', 'theme migration', 'monthly content', 'white-label', 'paid ads', 'wordpress remediation', 'wcag', 'core web vitals'],
    addons: [
      { id: 'schema_setup', label: 'schema/JSON-LD setup', amount: 149, extraDays: 1, patterns: [/schema (markup|setup)|json-ld|structured data/i] },
      { id: 'extra_pages', label: 'extra pages', amount: 90, extraDays: 1, patterns: [/up to 25 pages|25 pages|more than 10 pages/i] },
      { id: 'rush', label: 'rush delivery', amount: 50, extraDays: 0, patterns: [/\brush\b|\burgent\b/i] }
    ]
  },
  llms_robots: {
    name: 'llms.txt + robots.txt',
    floor: 129,
    estimatedHours: 2,
    deliveryDays: 1,
    proof: 'Six llms.txt files on my own domains answer HTTP 200: https://freetools.codered-engine.workers.dev/llms.txt',
    proofUrl: 'https://freetools.codered-engine.workers.dev/llms.txt',
    strong: ['llms.txt', 'llms-full.txt', 'llms txt'],
    normal: ['robots.txt', 'ai crawlers', 'sitemap', 'gptbot', 'claudebot', 'perplexitybot'],
    negative: ['ranking guarantee', 'monthly content', 'link building'],
    addons: [{ id: 'extra_site', label: 'second site', amount: 99, extraDays: 1, patterns: [/two sites|second domain|multiple sites/i] }]
  },
  schema: {
    name: 'Schema / JSON-LD',
    floor: 149,
    estimatedHours: 3,
    deliveryDays: 1,
    proof: 'My own page validates with 3 JSON-LD objects and 0 errors: https://freetools.codered-engine.workers.dev/',
    proofUrl: 'https://freetools.codered-engine.workers.dev/',
    strong: ['json-ld', 'schema markup', 'schema.org', 'structured data', 'faqpage', 'localbusiness', 'breadcrumblist'],
    normal: ['schema', 'microdata', 'rich results', 'search console'],
    negative: ['review markup', 'fake reviews', 'guaranteed rich results', 'local seo', 'google business profile', 'link building', 'monthly content', 'white-label', 'local citations'],
    addons: [{ id: 'schema_types', label: 'extra schema types', amount: 75, extraDays: 0, patterns: [/full schema|all schema|multiple schema|schema types/i] }]
  },
  static_site: {
    name: 'GitHub Pages static site',
    floor: 349,
    estimatedHours: 12,
    deliveryDays: 4,
    proof: 'This static site is built, tested and deployed on GitHub Pages: https://codered-dot.github.io/income-engine/',
    proofUrl: 'https://codered-dot.github.io/income-engine/',
    strong: ['github pages', 'cloudflare pages', 'static html', 'static site', 'wordpress to static', 'static html/css', 'single-page rebuild'],
    normal: ['html', 'css', 'landing page', 'deployment guide', 'migration', 'responsive'],
    negative: ['e-commerce', 'woocommerce', 'shopify', 'theme migration', 'wordpress theme', 'web app'],
    addons: [{ id: 'extra_pages', label: 'extra pages', amount: 99, extraDays: 1, patterns: [/up to 10 pages|10 pages|more than 5 pages/i] }]
  },
  actions: {
    name: 'GitHub Actions automation',
    floor: 249,
    estimatedHours: 8,
    deliveryDays: 2,
    proof: 'Public build, data, order and smoke workflows run in this repo: https://github.com/codered-dot/income-engine',
    proofUrl: 'https://github.com/codered-dot/income-engine',
    strong: ['github actions', 'ci/cd', 'workflow', 'deployment pipeline'],
    normal: ['github', 'node.js', 'tests', 'deploy', 'automation'],
    negative: ['aws', 'ecs', 'ecr', 'iam', 'docker', 'kubernetes', 'jenkins', 'several years', 'full-time', 'long-term', 'professional development experience', 'solutions architect', 'ai automation consultant', 'ai strategy', 'business consulting', 'meta ads', 'gohighlevel', 'follow business procedure', 'n8n', 'monday.com', 'make.com', 'zapier', 'airtable', 'hubspot', 'clickup', 'power automate'],
    addons: [{ id: 'extra_workflows', label: 'extra workflows', amount: 100, extraDays: 1, patterns: [/three workflows|3 workflows|multiple workflows/i] }]
  },
  node_script: {
    name: 'Node.js script / CLI',
    floor: 149,
    estimatedHours: 6,
    deliveryDays: 2,
    proof: 'Node 20 tools and `node --test` suites live in this repo: https://github.com/codered-dot/income-engine',
    proofUrl: 'https://github.com/codered-dot/income-engine',
    strong: ['node.js', 'node script', 'cli tool', 'typescript', 'mcp'],
    normal: ['javascript', 'api', 'automated testing', 'ci/cd', 'script', 'automation'],
    negative: ['several years', 'full-time', 'long-term', 'backend applications', 'production codebase', 'senior', 'postgresql', 'drizzle', 'react', 'code review', 'security review', 'meta ads', 'gohighlevel', 'full stack', 'kumomta', 'wildduck', 'proxmox', 'ansible', 'email infrastructure'],
    addons: [{ id: 'multi_step', label: 'multi-step automation', amount: 150, extraDays: 2, patterns: [/multi-step|multi step|several services|full pipeline/i] }]
  },
  sheets_apps_script: {
    name: 'Sheets / Apps Script repair',
    floor: 149,
    estimatedHours: 6,
    deliveryDays: 2,
    proof: 'I test trigger and log flows on a copy before touching live data; no public client sheet sample yet.',
    proofUrl: null,
    strong: ['google apps script', 'apps script', 'app script', 'google sheets', 'google forms', 'form publisher', 'google calendar'],
    normal: ['spreadsheet', 'spreadsheets', 'trigger', 'formula', 'google workspace', 'google docs', 'reporting system'],
    negative: ['zapier', 'power automate', 'excel vba', 'sap', 'salesforce', 'data entry', 'part-time assistant', 'admin tasks', 'administrative support', 'enter contact details'],
    addons: [
      { id: 'complex_repair', label: 'existing system audit + rebuild', amount: 150, extraDays: 1, patterns: [/existing .*(system|tracker|platform)|existing google workspace infrastructure|\bcrm\b|form publisher|multiple (forms|triggers)|patient|reporting and follow-up/i] }
    ]
  },
  apify: {
    name: 'Apify public-data collection',
    floor: 199,
    estimatedHours: 10,
    deliveryDays: 3,
    proof: '10 public Apify Actors live, 16 built: https://apify.com/codered_engine',
    proofUrl: 'https://apify.com/codered_engine',
    strong: ['apify', 'scraper', 'scraping', 'actors', 'dataset', 'public data', 'publicly available sources'],
    normal: ['data collection', 'lead generation', 'excel spreadsheet', 'api integration', 'scheduled searches', 'extraction'],
    negative: ['login', 'captcha bypass', 'private data', 'hundreds of thousands', 'lead generation', 'email verification', 'pdf', 'enter contact', 'contact details', 'social media and marketplace'],
    addons: [{ id: 'larger_run', label: 'larger dataset', amount: 100, extraDays: 1, patterns: [/10,000|10000|multiple countries|recurring for months/i] }]
  },
  video: {
    name: 'Video editing pipeline',
    floor: 149,
    estimatedHours: 6,
    deliveryDays: 2,
    floorLong: 349,
    proof: 'Checked 1080p long and 9:16 short outputs are in the repo stream pipeline.',
    proofUrl: 'https://github.com/codered-dot/income-engine/tree/main/stream/episodes',
    strong: ['video editing', 'video editor', 'ffmpeg', 'short-form', 'tiktok video', 'long-form video'],
    normal: ['tiktok', 'captions', 'mp4', 'youtube', 'thumbnail', 'cuts'],
    negative: ['adobe premiere', 'after effects', 'motion graphics', '3d text', 'remotion', 'funny stories', 'scripted sketch', 'talking-head', 'b-roll', 'fun tiktok', 'creative tiktok', 'original vertical videos', 'script writing', 'voice over', 'social publishing', 'content creation', 'social media management'],
    addons: [{ id: 'long_plus_short', label: 'long cut + short', amount: 200, extraDays: 1, patterns: [/long-form|long form|long cut|youtube long/i] }]
  },
  writing: {
    name: 'Technical writing EN/DE',
    floor: 149,
    estimatedHours: 6,
    deliveryDays: 3,
    proof: 'Bilingual blog and dev.to walkthroughs: https://codered-dot.github.io/income-engine/',
    proofUrl: 'https://codered-dot.github.io/income-engine/',
    strong: ['technical writer', 'technical writing', 'science writer', 'white paper', 'whitepaper', 'developer documentation'],
    normal: ['article', 'documentation', 'docs', 'blog', 'content writing', 'german and english', 'deutsch und englisch'],
    negative: ['academic', 'legal advice', 'financial advice', 'copywriting', 'sales page', 'genealogy', 'family line', 'project details needed', 'requirements to be discussed'],
    addons: [{ id: 'extra_words', label: 'extra words', amount: 120, extraDays: 1, patterns: [/2,000 words|2000 words|long-form article/i] }]
  },
  worker_api: {
    name: 'Cloudflare Worker / API',
    floor: 299,
    estimatedHours: 12,
    deliveryDays: 4,
    proof: 'Live audit API and OpenAPI 3.1 spec: https://agentready.codered-engine.workers.dev/',
    proofUrl: 'https://agentready.codered-engine.workers.dev/',
    strong: ['cloudflare workers', 'cloudflare worker', 'openapi', 'backend automations', 'worker api'],
    normal: ['api', 'rest api', 'worker', 'cron', 'javascript', 'github actions'],
    negative: ['aws', 'ecs', 'ecr', 'iam', 'supabase', 'postgres', 'react', '4+ years', 'production cloudflare workers experience', 'meta ads', 'gohighlevel', 'full stack', 'kumomta', 'wildduck', 'proxmox', 'ansible', 'email infrastructure'],
    addons: [{ id: 'scheduled_jobs', label: 'scheduled jobs', amount: 100, extraDays: 1, patterns: [/cron|scheduled|recurring/i] }]
  }
};

export const SERVICE_IDS = Object.keys(SERVICES);
