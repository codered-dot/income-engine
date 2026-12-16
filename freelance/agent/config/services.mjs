// Real services from plans/freelance-agent-architecture.md.
// Floors are list prices in EUR/USD at 1:1, before platform fees.
// Stage 5 adds scopeNote and playbook paths for the services we can really deliver.
// Stage 7 adds three priced tiers per service.
export const SCORE_THRESHOLD = 65;
export const POLICY_VERSION = 'stage8-2026-12-16';

export const SERVICES = {
  audit: {
    name: 'AI-readiness / GEO audit',
    floor: 149,
    estimatedHours: 2,
    deliveryDays: 1,
    scopeNote: 'One public site, up to 10 pages: scored report, finished llms.txt, exact robots.txt lines and an ordered fix list. No wording changes, no ranking guarantee and no paid tools.',
    playbook: 'docs/delivery/audit.md',
    proof: 'A real ten-page run on www.netlify.com scored 91.4/100: https://pomf2.lain.la/f/rl8fr74l.pdf',
    proofUrl: 'https://pomf2.lain.la/f/rl8fr74l.pdf',
    strong: ['ai readiness', 'geo/aeo', 'geo audit', 'generative engine', 'ai search', 'ai visibility', 'ai overviews', 'chatgpt', 'perplexity', 'ai crawlers', 'llms.txt', 'technical seo', 'ki-readiness', 'ki audit', 'ki-audit', 'geo-audit', 'ki-suche', 'ki-sichtbarkeit', 'ki crawler', 'ki-crawler'],
    normal: ['seo', 'schema', 'structured data', 'audit', 'aeo', 'robots.txt', 'sitemap', 'website', 'webseite', 'strukturierte daten', 'ki-systeme'],
    negative: ['google business profile', 'local citations', 'local seo', 'link building', 'theme migration', 'monthly content', 'white-label', 'paid ads', 'wordpress remediation', 'wcag', 'core web vitals', 'linkaufbau', 'monatliche inhalte', 'bezahlte anzeigen', 'google business profil', 'lokale seo', 'lokales seo'],
    addons: [
      { id: 'schema_setup', label: 'schema/JSON-LD setup', amount: 149, extraDays: 1, patterns: [/schema (markup|setup)|json-ld|structured data|strukturierte daten/i] },
      { id: 'extra_pages', label: 'extra pages', amount: 90, extraDays: 1, patterns: [/up to 25 pages|25 pages|more than 10 pages|bis zu 25 seiten|mehr als 10 seiten/i] },
      { id: 'rush', label: 'rush delivery', amount: 50, extraDays: 0, patterns: [/\brush\b|\burgent\b|\beilig\b|\bexpress\b/i] }
    ]
  },
  llms_robots: {
    name: 'llms.txt + robots.txt',
    floor: 129,
    estimatedHours: 2,
    deliveryDays: 1,
    scopeNote: 'One site up to 40 sitemap URLs: finished llms.txt, exact robots.txt lines for the AI bots you choose, link checks and a short note. No content writing and no ranking promise.',
    playbook: 'docs/delivery/llms_robots.md',
    proof: 'A real generator run on hire.codered-engine.workers.dev: llms.txt from 7 fetched pages and robots.txt lines for the named AI crawlers, with the fetch log: https://codered-dot.github.io/income-engine/proof/llms-robots/',
    proofUrl: 'https://codered-dot.github.io/income-engine/proof/llms-robots/',
    strong: ['llms.txt', 'llms-full.txt', 'llms txt'],
    normal: ['robots.txt', 'ai crawlers', 'sitemap', 'gptbot', 'claudebot', 'perplexitybot', 'ki-crawler', 'ki crawler'],
    negative: ['ranking guarantee', 'monthly content', 'link building', 'ranking-garantie', 'monatliche inhalte', 'linkaufbau'],
    addons: [{ id: 'extra_site', label: 'second site', amount: 99, extraDays: 1, patterns: [/two sites|second domain|multiple sites|zwei websites|zweite domain/i] }]
  },
  schema: {
    name: 'Schema / JSON-LD',
    floor: 149,
    estimatedHours: 3,
    deliveryDays: 1,
    scopeNote: 'One page set with agreed schema types: valid JSON-LD, placement notes and test output. Facts only from the page; no fake reviews and no rich-result promise.',
    playbook: 'docs/delivery/schema.md',
    proof: 'My own page validates with 3 JSON-LD objects and 0 errors: https://freetools.codered-engine.workers.dev/',
    proofUrl: 'https://freetools.codered-engine.workers.dev/',
    strong: ['json-ld', 'schema markup', 'schema.org', 'structured data', 'faqpage', 'localbusiness', 'breadcrumblist', 'strukturierte daten', 'schema-daten'],
    normal: ['schema', 'microdata', 'rich results', 'search console', 'suchmaschinenkonsole'],
    negative: ['review markup', 'fake reviews', 'guaranteed rich results', 'local seo', 'google business profile', 'link building', 'monthly content', 'white-label', 'local citations', 'gefälschte bewertungen', 'lokales seo', 'linkaufbau'],
    addons: [{ id: 'schema_types', label: 'extra schema types', amount: 75, extraDays: 0, patterns: [/full schema|all schema|multiple schema|schema types|weitere schema-typen|alle schema-typen/i] }]
  },
  technical_seo: {
    name: 'Technical SEO fix list',
    floor: 149,
    estimatedHours: 3,
    deliveryDays: 2,
    scopeNote: 'One public website up to 20 URLs: crawl and index checks, five priority fixes with evidence, and a re-check step for each. Add-on covers up to four extra sites (five sites total). No backlinks, content writing or ranking guarantee.',
    playbook: 'docs/delivery/technical_seo.md',
    proof: 'My public audit report shows the same evidence-first format: https://pomf2.lain.la/f/rl8fr74l.pdf',
    proofUrl: 'https://pomf2.lain.la/f/rl8fr74l.pdf',
    strong: ['crawled - not indexed', 'crawled not indexed', 'not indexed', 'indexation', 'indexing issues', 'seo fix list', 'technical fix list', 'search console', 'google search console', 'canonical tags', 'meta robots', 'title tags', 'redirect chain', 'crawl budget', 'technical seo', 'technische seo', 'technisches seo', 'nicht indexiert', 'indexierungsprobleme', 'crawl-fehler', 'crawlfehler', 'canonical-tags', 'redirect-ketten', 'weiterleitungsketten', 'seo-fixliste', 'technische fehlerliste'],
    normal: ['seo', 'robots.txt', 'sitemap', 'website audit', 'crawl', 'audit', 'html', 'wordpress', 'shopify', 'webseite', 'suchmaschinenkonsole', 'indexierung'],
    negative: ['backlinks', 'link building', 'monthly content', 'content strategy', 'rank guarantee', 'ranking guarantee', 'local seo', 'google business profile', 'paid ads', 'social media', 'theme migration', 'wordpress remediation', 'wcag', 'linkaufbau', 'monatliche inhalte', 'content-strategie', 'ranking-garantie', 'lokales seo', 'bezahlte anzeigen', 'social-media', 'theme-migration', 'wordpress-sanierung'],
    addons: [
      { id: 'extra_sites', label: 'up to four extra sites', amount: 198, extraDays: 1, patterns: [/two to five websites|2[- ]?5 websites|two[- ]five websites|multiple websites|three websites|four websites|five websites|zwei bis fünf websites|mehrere websites|drei websites|vier websites|fünf websites/i] }
    ]
  },
  static_site: {
    name: 'GitHub Pages static site',
    floor: 349,
    estimatedHours: 12,
    deliveryDays: 4,
    scopeNote: 'One to five static pages: responsive HTML/CSS, sitemap, robots.txt and deploy guide. Client owns domain and form endpoint. No CMS, e-commerce, web app or logo design.',
    playbook: 'docs/delivery/static_site.md',
    proof: 'This static site is built, tested and deployed on GitHub Pages: https://codered-dot.github.io/income-engine/',
    proofUrl: 'https://codered-dot.github.io/income-engine/',
    strong: ['github pages', 'cloudflare pages', 'static html', 'static site', 'wordpress to static', 'static html/css', 'single-page rebuild', 'landing page', 'landing pages', 'web design', 'website design', 'landingpage', 'statische website', 'statische seite', 'statische webseite', 'website erstellen', 'webseite erstellen', 'website design', 'webseite design', 'webdesign', 'webseiten design', 'one-pager', 'single-page', 'statisches html'],
    normal: ['html', 'css', 'website', 'webseite', 'deployment guide', 'migration', 'responsive', 'coming soon', 'sign-up', 'anmeldung', 'warteliste', 'umzug'],
    negative: ['e-commerce', 'woocommerce', 'shopify', 'theme migration', 'wordpress theme', 'web app', 'saas', 'marketplace', 'content management system', 'cms', 'branding', 'logo design', 'canva', 'elementor', 'onlineshop', 'online-shop', 'wordpress-theme', 'theme-migration', 'webapp', 'marktplatz', 'logo-design', 'content-management-system'],
    addons: [{ id: 'extra_pages', label: 'extra pages', amount: 99, extraDays: 1, patterns: [/up to 10 pages|10 pages|more than 5 pages|bis zu 10 seiten|mehr als 5 seiten/i] }]
  },
  actions: {
    name: 'GitHub Actions automation',
    floor: 249,
    estimatedHours: 8,
    deliveryDays: 2,
    scopeNote: 'One repo and up to three workflows: YAML, Node scripts, tests, secrets list and rollback notes. No AWS/ECS/Jenkins migration and no ongoing ops.',
    playbook: 'docs/delivery/actions.md',
    proof: 'Public build, data, order and smoke workflows run in this repo: https://github.com/codered-dot/income-engine',
    proofUrl: 'https://github.com/codered-dot/income-engine',
    strong: ['github actions', 'ci/cd', 'workflow', 'deployment pipeline', 'deployment-pipeline', 'github-workflow'],
    normal: ['github', 'node.js', 'tests', 'deploy', 'automation', 'automatisierung', 'testautomatisierung'],
    negative: ['aws', 'ecs', 'ecr', 'iam', 'docker', 'kubernetes', 'jenkins', 'several years', 'full-time', 'long-term', 'professional development experience', 'solutions architect', 'ai automation consultant', 'ai strategy', 'business consulting', 'meta ads', 'gohighlevel', 'follow business procedure', 'n8n', 'monday.com', 'make.com', 'zapier', 'airtable', 'hubspot', 'clickup', 'power automate', 'ai chatbot', 'chatbot development', 'mobile app', 'full-featured apps', 'whatsapp and instagram', 'mehrere jahre', 'vollzeit', 'langfristig', 'festanstellung', 'arbeitnehmerüberlassung'],
    addons: [{ id: 'extra_workflows', label: 'extra workflows', amount: 100, extraDays: 1, patterns: [/three workflows|3 workflows|multiple workflows|drei workflows|mehrere workflows/i] }]
  },
  node_script: {
    name: 'Node.js script / CLI',
    floor: 149,
    estimatedHours: 6,
    deliveryDays: 2,
    scopeNote: 'One Node 20 script or CLI: one input, one output, tests, sample run and README. No trading/real-time market feeds, no desktop app and no hosted backend.',
    playbook: 'docs/delivery/node_script.md',
    proof: 'Node 20 tools and `node --test` suites live in this repo: https://github.com/codered-dot/income-engine',
    proofUrl: 'https://github.com/codered-dot/income-engine',
    strong: ['node.js', 'node script', 'cli tool', 'cli-tool', 'typescript', 'mcp', 'rate sheet', 'rate sheets', 'call records', 'call data', 'billing script', 'billing calculator', 'abrechnungsskript', 'abrechnungstool', 'berechnungsskript', 'kalkulationstool', 'tarifberechnung'],
    normal: ['javascript', 'api', 'automated testing', 'ci/cd', 'script', 'automation', 'skript', 'automatisierung', 'billing', 'abrechnung', 'berechnen', 'berechnung', 'kalkulieren', 'tarif', 'preisliste', 'tarifliste', 'csv', 'rechner', 'cli'],
    negative: ['several years', 'full-time', 'long-term', 'backend applications', 'production codebase', 'senior', 'sênior', 'postgresql', 'drizzle', 'react', 'vue.js', 'angular', 'front-end', 'frontend', 'front end', 'code review', 'security review', 'meta ads', 'gohighlevel', 'full stack', 'kumomta', 'wildduck', 'proxmox', 'ansible', 'email infrastructure', 'real-time data pipeline', 'commodity market', 'live market prices', 'excel workbook', 'mehrere jahre', 'vollzeit', 'langfristig', 'backend-anwendungen', 'produktionscode', 'code-review', 'sicherheitsprüfung', 'festanstellung', 'arbeitnehmerüberlassung', 'excel-arbeitsmappe'],
    addons: [{ id: 'multi_step', label: 'multi-step automation', amount: 150, extraDays: 2, patterns: [/multi-step|multi step|several services|full pipeline|mehrstufig|mehrere dienste/i] }]
  },
  sheets_apps_script: {
    name: 'Spreadsheet / Apps Script repair',
    floor: 149,
    estimatedHours: 6,
    deliveryDays: 2,
    scopeNote: 'One existing spreadsheet or Apps Script project: reproduce the failure on a copy, fix up to two functions/triggers, test and deliver handover notes. No rebuild, data entry or Google account setting changes.',
    playbook: 'docs/delivery/sheets_apps_script.md',
    proof: 'Working, tested Google Sheets + Apps Script repair demo (Dates, duplicate emails, follow-up dates, guarded trigger; Node tests run the .gs files): https://github.com/codered-dot/sheets-apps-script-repair-demo',
    proofUrl: 'https://github.com/codered-dot/sheets-apps-script-repair-demo',
    strong: ['google apps script', 'apps script', 'app script', 'google sheets', 'google forms', 'form publisher', 'google calendar', 'excel repair', 'excel formula', 'spreadsheet repair', 'google tabellen', 'google-tabellen', 'excel reparieren', 'excel formel', 'tabelle reparieren', 'tabellenreparatur'],
    normal: ['spreadsheet', 'spreadsheets', 'excel', 'workbook', 'trigger', 'formula', 'google workspace', 'google docs', 'reporting system', 'tabelle', 'tabellen', 'arbeitsmappe', 'formel', 'formeln', 'berichtssystem'],
    negative: ['zapier', 'power automate', 'excel vba', 'sap', 'salesforce', 'data entry', 'part-time assistant', 'admin tasks', 'administrative support', 'enter contact details', 'real-time data pipeline', 'commodity market', 'live market prices', 'excel workbook', 'dateneingabe', 'teilzeit-assistenz', 'administrative unterstützung', 'excel-arbeitsmappe', 'excel vba', 'real-time datenpipeline'],
    addons: [
      { id: 'complex_repair', label: 'existing system audit + rebuild', amount: 150, extraDays: 1, patterns: [/existing .*(system|tracker|platform)|existing google workspace infrastructure|\bcrm\b|form publisher|multiple (forms|triggers)|patient|reporting and follow-up|bestehendes system|bestehenden tracker|bestehende plattform|mehrere formulare|mehrere trigger/i] }
    ]
  },
  apify: {
    name: 'Apify public-data collection',
    floor: 199,
    estimatedHours: 10,
    deliveryDays: 3,
    scopeNote: 'One public site or search listing, up to 500 rows: small Actor, one sample run, CSV/Excel export with dedupe and a short run report. Public data only; no login, CAPTCHA bypass or private personal data.',
    playbook: 'docs/delivery/apify.md',
    proof: '10 public Apify Actors live, 16 built: https://apify.com/codered_engine',
    proofUrl: 'https://apify.com/codered_engine',
    strong: ['apify', 'scraper', 'scraping', 'actors', 'dataset', 'public data', 'publicly available sources', 'product research', 'data extraction', 'extract data', 'public listings', 'shopping data', 'öffentliche daten', 'öffentlich zugängliche quellen', 'produktrecherche', 'datenextraktion', 'daten extrahieren', 'öffentliche listings'],
    normal: ['data collection', 'excel spreadsheet', 'api integration', 'scheduled searches', 'extraction', 'csv', 'datenerhebung', 'datensammlung', 'api-integration', 'geplante suchen', 'extraktion'],
    negative: ['login', 'captcha bypass', 'private data', 'hundreds of thousands', 'thousands of records', 'lead generation', 'email verification', 'pdf', 'enter contact', 'contact details', 'social media and marketplace', 'entire united states', 'all 50 states', 'nationwide', 'complete database', 'login', 'captcha', 'private daten', 'geschäftliche e-mails', 'e-mail-adressen', 'kontaktdaten', 'telefonnummern', 'leadgenerierung'],
    addons: [{ id: 'larger_run', label: 'larger dataset', amount: 100, extraDays: 1, patterns: [/10,000|10000|multiple countries|recurring for months|mehrere länder|über 10.000/i] }]
  },
  landing_page_copy: {
    name: 'Landing-page copy EN/DE',
    floor: 149,
    estimatedHours: 4,
    deliveryDays: 2,
    scopeNote: 'One landing page up to 700 words in English or German: headline, sections, proof points from client facts, short FAQ, one call to action and one revision. Add-on covers a second language. No invented earnings, stats or testimonials.',
    playbook: 'docs/delivery/landing_page_copy.md',
    proof: 'Bilingual English/German site copy and walkthroughs: https://codered-dot.github.io/income-engine/',
    proofUrl: 'https://codered-dot.github.io/income-engine/',
    strong: ['landing page copy', 'landing-page copy', 'landing page', 'sales page', 'website copy', 'web copy', 'homepage copy', 'page copy', 'copywriting', 'copy writer', 'landing page text', 'website text', 'persuasive landing page', 'clear landing page', 'landingpage-text', 'landingpage text', 'landing-page-text', 'website-text', 'website text', 'webtexte', 'werbetexte', 'startseitentext', 'startseiten-text', 'verkaufsseite', 'verkaufstext'],
    normal: ['copy', 'content writing', 'website content', 'translation', 'german', 'deutsch', 'english', 'homepage', 'about page', 'services page', 'texte', 'inhalt', 'inhalte', 'übersetzung', 'startseite', 'leistungen'],
    negative: ['backlinks', 'seo article', 'academic', 'legal advice', 'financial advice', 'ghostwriting full book', 'screenplay', 'picture book', 'novel', 'thesis', 'dissertation', 'social media management', 'monthly content', 'blog posts', 'seo-artikel', 'akademisch', 'rechtliche beratung', 'finanzberatung', 'drehbuch', 'bilderbuch', 'roman', 'dissertation', 'social-media-management', 'monatliche inhalte', 'blogbeiträge'],
    addons: [{ id: 'second_language', label: 'second language', amount: 99, extraDays: 1, patterns: [/english and german|german and english|both languages|bilingual|zweisprachig|deutsch und englisch|englisch und deutsch/i] }]
  },
  video: {
    name: 'Video editing pipeline',
    floor: 149,
    estimatedHours: 6,
    deliveryDays: 2,
    floorLong: 349,
    scopeNote: 'One batch of client-owned footage: clean cuts, light grade, captions and one 9:16 or 16:9 export per agreed cut, plus one recut. No new filming, scripting, motion graphics or licensed music.',
    playbook: 'docs/delivery/video.md',
    proof: 'Checked 1080p long and 9:16 short outputs are in the repo stream pipeline.',
    proofUrl: 'https://github.com/codered-dot/income-engine/tree/main/stream/episodes',
    strong: ['video editing', 'video editor', 'ffmpeg', 'short-form', 'tiktok video', 'long-form video', 'videoschnitt', 'video-schnitt', 'videobearbeitung', 'video bearbeiten', 'videos bearbeiten', 'videoeditor', 'video-editor'],
    normal: ['tiktok', 'captions', 'mp4', 'youtube', 'thumbnail', 'cuts', 'edit', 'footage', 'videos', 'remote', 'remotely', 'minute', 'color grading', 'colour grading', 'subtitles', 'untertitel', 'schnitt', 'material', 'aufnahme', 'vorschau'],
    negative: ['motion graphics', '3d text', 'remotion', 'funny stories', 'scripted sketch', 'talking-head', 'b-roll', 'fun tiktok', 'creative tiktok', 'original vertical videos', 'script writing', 'voice over', 'social publishing', 'content creation', 'content creator', 'social media management', 'final cut pro', 'videographer', 'on-site', 'onsite', 'filming on location', 'on-site filming', 'vor ort filmen', 'dreharbeiten', 'videograf', 'motion-graphics', 'voice-over', 'drehbuch', 'ai video', 'ai tools', 'ai-generated'],
    addons: [{ id: 'long_plus_short', label: 'long cut + short', amount: 200, extraDays: 1, patterns: [/long-form|long form|long cut|youtube long|langfassung|langvideo|langvideo plus kurzvideo/i] }]
  },
  writing: {
    name: 'Technical writing EN/DE',
    floor: 149,
    estimatedHours: 6,
    deliveryDays: 3,
    scopeNote: 'One technical article or guide up to 1,200 words in English or German, one revision, sources checked. No academic writing, legal/financial advice or sales copy.',
    playbook: 'docs/delivery/writing.md',
    proof: 'Bilingual blog and dev.to walkthroughs: https://codered-dot.github.io/income-engine/',
    proofUrl: 'https://codered-dot.github.io/income-engine/',
    strong: ['technical writer', 'technical writing', 'science writer', 'white paper', 'whitepaper', 'developer documentation', 'technischer redakteur', 'technische redaktion', 'technisches schreiben', 'entwicklerdokumentation', 'technische dokumentation'],
    normal: ['article', 'documentation', 'docs', 'blog', 'content writing', 'german and english', 'deutsch und englisch', 'artikel', 'dokumentation', 'fachartikel', 'deutsch', 'englisch'],
    negative: ['academic', 'legal advice', 'financial advice', 'copywriting', 'sales page', 'genealogy', 'family line', 'project details needed', 'requirements to be discussed', 'akademisch', 'rechtliche beratung', 'finanzberatung', 'verkaufsseite', 'werbetexte'],
    addons: [{ id: 'extra_words', label: 'extra words', amount: 120, extraDays: 1, patterns: [/2,000 words|2000 words|long-form article|über 2.000 wörter|2000 wörter/i] }]
  },
  worker_api: {
    name: 'Cloudflare Worker / API',
    floor: 299,
    estimatedHours: 12,
    deliveryDays: 4,
    scopeNote: 'One small Cloudflare Worker or API: up to four endpoints, tests, OpenAPI spec and deploy guide. Client owns the Cloudflare account. No existing platform takeover or long-lived secret storage.',
    playbook: 'docs/delivery/worker_api.md',
    proof: 'Live audit API and OpenAPI 3.1 spec: https://agentready.codered-engine.workers.dev/',
    proofUrl: 'https://agentready.codered-engine.workers.dev/',
    strong: ['cloudflare workers', 'cloudflare worker', 'openapi', 'backend automations', 'worker api', 'backend-automatisierungen', 'worker-api'],
    normal: ['api', 'rest api', 'worker', 'cron', 'javascript', 'github actions', 'rest-api'],
    negative: ['aws', 'ecs', 'ecr', 'iam', 'supabase', 'postgres', 'react', '4+ years', 'production cloudflare workers experience', 'meta ads', 'gohighlevel', 'full stack', 'kumomta', 'wildduck', 'proxmox', 'ansible', 'email infrastructure', 'mehrere jahre', 'vollzeit', 'festanstellung', 'arbeitnehmerüberlassung'],
    addons: [{ id: 'scheduled_jobs', label: 'scheduled jobs', amount: 100, extraDays: 1, patterns: [/cron|scheduled|recurring|geplant|wiederkehrend/i] }]
  }
};

export const SERVICE_IDS = Object.keys(SERVICES);

// Stage 7: three tiers per service. Small is the floor, middle is a package
// around EUR 299 (except static_site and worker_api), high is around EUR 499.
// Scope additions are kept short enough for a proposal sentence.
const TIER_SPECS = {
  audit: {
    middle: { en: 'the priority fixes from the audit plus a re-check of the changed pages', de: 'die wichtigsten Korrekturen aus dem Audit und eine Nachprüfung der geänderten Seiten' },
    high: { en: 'the audit, the fixes and 30 days of monitoring with a re-check of the key pages', de: 'das Audit, die Korrekturen und 30 Tage Monitoring mit einer Nachprüfung der wichtigsten Seiten' }
  },
  llms_robots: {
    middle: { en: 'a second site or up to 80 URLs, with link checks and a re-check', de: 'eine zweite Website oder bis zu 80 URLs mit Linkprüfung und Nachkontrolle' },
    high: { en: 'the files on two sites plus 30 days of monitoring of status codes and bot access', de: 'die Dateien auf zwei Websites und 30 Tage Monitoring von Statuscodes und Bot-Zugriff' }
  },
  schema: {
    middle: { en: 'JSON-LD for up to five page types plus a validation report and fix notes', de: 'JSON-LD für bis zu fünf Seitentypen sowie einen Prüfbericht und Korrekturhinweise' },
    high: { en: 'the schema rollout across the site plus 30 days of validation monitoring', de: 'die Schema-Einführung auf der ganzen Website und 30 Tage Validierungs-Monitoring' }
  },
  technical_seo: {
    middle: { en: 'the priority fixes implemented or a second site checked, with a re-check of each fix', de: 'die wichtigsten Korrekturen oder eine zweite geprüfte Website mit Nachkontrolle jedes Fixes' },
    high: { en: 'the fixes, a second re-check and 30 days of monitoring of index status', de: 'die Korrekturen, eine zweite Nachkontrolle und 30 Tage Monitoring des Indexstatus' }
  },
  static_site: {
    middle: { en: 'up to 10 pages with a blog index or two extra page templates, sitemap and form checks', de: 'bis zu 10 Seiten mit Blog-Übersicht oder zwei zusätzlichen Seitenvorlagen, Sitemap und Formularprüfung' },
    high: { en: 'the 10-page site plus a second language version or 30 days of post-launch checks', de: 'die 10-Seiten-Website sowie eine zweite Sprachversion oder 30 Tage Prüfung nach dem Start' }
  },
  actions: {
    middle: { en: 'two workflows with tests, dry runs and rollback notes', de: 'zwei Workflows mit Tests, Probeläufen und Hinweisen zum Zurückrollen' },
    high: { en: 'the workflow set plus 30 days of run monitoring and one tuning pass', de: 'die Workflow-Reihe und 30 Tage Laufüberwachung mit einer Anpassungsrunde' }
  },
  node_script: {
    middle: { en: 'a second input/output path or a small web interface with tests and sample data', de: 'ein zweiter Eingabe-/Ausgabepfad oder eine kleine Weboberfläche mit Tests und Beispieldaten' },
    high: { en: 'the script, a second deliverable and 30 days of run monitoring or fixes', de: 'das Skript, ein zweites Ergebnis und 30 Tage Laufüberwachung oder Korrekturen' }
  },
  sheets_apps_script: {
    middle: { en: 'the repair plus two related automations or a second sheet template, tested on a copy', de: 'die Reparatur sowie zwei verwandte Automatisierungen oder eine zweite Tabellenvorlage, getestet an einer Kopie' },
    high: { en: 'the repair, the extra automations and 30 days of trigger monitoring', de: 'die Reparatur, die zusätzlichen Automatisierungen und 30 Tage Trigger-Monitoring' }
  },
  apify: {
    middle: { en: 'two Actors or up to 2,000 rows with dedupe, schedule notes and a run report', de: 'zwei Actors oder bis zu 2.000 Zeilen mit Duplikatbereinigung, Zeitplanhinweisen und Laufbericht' },
    high: { en: 'the Actor set plus 30 days of run monitoring and one schedule check', de: 'die Actor-Reihe sowie 30 Tage Laufüberwachung und eine Prüfung des Zeitplans' }
  },
  landing_page_copy: {
    middle: { en: 'the landing page plus a second page such as services or FAQ in the same language', de: 'die Landingpage sowie eine zweite Seite wie Leistungen oder FAQ in derselben Sprache' },
    high: { en: 'the copy in a second language plus 30 days of small text fixes', de: 'die Texte in einer zweiten Sprache und 30 Tage kleine Textkorrekturen' }
  },
  video: {
    middle: { en: 'two deliverables: one long cut plus one short cut', de: 'zwei Ergebnisse: ein langer Schnitt plus ein Kurzvideo' },
    high: { en: 'the long and short cuts plus a second language subtitle version or 30 days of recut checks', de: 'der lange und der kurze Schnitt sowie eine Untertitel-Fassung in einer zweiten Sprache oder 30 Tage Nachschnitt-Prüfung' }
  },
  writing: {
    middle: { en: 'two related articles or a guide plus a summary sheet, with sources checked', de: 'zwei verwandte Artikel oder ein Leitfaden plus Übersichtsblatt mit geprüften Quellen' },
    high: { en: 'the guide in a second language plus 30 days of factual corrections', de: 'der Leitfaden in einer zweiten Sprache und 30 Tage sachliche Korrekturen' }
  },
  worker_api: {
    middle: { en: 'up to four endpoints with tests, OpenAPI spec and scheduled checks', de: 'bis zu vier Endpunkte mit Tests, OpenAPI-Beschreibung und geplanten Prüfungen' },
    high: { en: 'the API plus 30 days of monitoring and one small endpoint addition', de: 'die API sowie 30 Tage Monitoring und ein kleiner zusätzlicher Endpunkt' }
  }
};

function buildTiers(service, id) {
  const spec = TIER_SPECS[id];
  if (!spec) throw new Error(`missing tier spec for ${id}`);
  const middlePrice = id === 'static_site' ? 399 : id === 'worker_api' ? 349 : 299;
  const highPrice = 499;
  const smallDays = service.deliveryDays;
  const middleDays = service.deliveryDays + 2;
  const highDays = service.deliveryDays + 4;
  const small = {
    id: 'small', name: 'Small fixed job', nameDe: 'Kleines Paket', price: service.floor, deliveryDays: smallDays,
    scope: service.scopeNote, scopeAddon: '',
    upsellEn: `The next tier is the Middle package: it delivers ${spec.middle.en}.`,
    upsellDe: `Die nächste Stufe ist das Mittlere Paket: Es liefert ${spec.middle.de}.`
  };
  const middle = {
    id: 'middle', name: 'Middle package', nameDe: 'Mittleres Paket', price: middlePrice, deliveryDays: middleDays,
    scope: `${service.scopeNote} Plus ${spec.middle.en}.`, scopeAddonEn: spec.middle.en, scopeAddonDe: spec.middle.de,
    upsellEn: `The next tier is the High package: it delivers ${spec.high.en}.`,
    upsellDe: `Die nächste Stufe ist das Große Paket: Es liefert ${spec.high.de}.`
  };
  const high = {
    id: 'high', name: 'High package', nameDe: 'Großes Paket', price: highPrice, deliveryDays: highDays,
    scope: `${service.scopeNote} Plus ${spec.middle.en}. Plus ${spec.high.en}.`, scopeAddonEn: spec.high.en, scopeAddonDe: spec.high.de,
    upsellEn: 'The next tier is the Retainer package: it delivers the same scope and monitoring for one site each month.',
    upsellDe: 'Die nächste Stufe ist das Betreuungspaket: Es liefert denselben Umfang mit Monitoring für eine Website pro Monat.'
  };
  return { tiers: [small, middle, high], addonFeatures: service.addons || [] };
}

for (const [id, service] of Object.entries(SERVICES)) {
  Object.assign(service, buildTiers(service, id));
}

