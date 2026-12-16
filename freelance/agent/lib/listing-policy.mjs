// Stage 8: listing policy. Two questions before any score or draft:
//  1. Is this a project listing where a client buys a fixed-scope deliverable
//     from a freelancer (not an employment ad or employee leasing)?
//  2. Does the service we would quote cover the stack the client asked for?
// Anything else is refused with an explicit code.

export const PROJECT_FILTER_VERSION = 'stage8-project-filter-2026-12-16';

// Job boards are not project sources. They are kept here only as a recorded
// policy refusal; they are not in LIVE_SOURCES and are never fetched.
export const REFUSED_SOURCES = Object.freeze([
  {
    id: 'arbeitnow',
    name: 'Arbeitnow API',
    code: 'JOB_BOARD_NOT_PROJECT',
    reason: 'Arbeitnow is a job board, not a project source. Job ads such as D04 (Awin, 23-month fixed-term position, m/w/d) and D05 (TransPerfect, SEO Specialist recruiting ad) are not fixed-scope freelance projects. Source dropped and its drafts removed.',
    removedDrafts: ['D04', 'D05']
  }
]);

export const DROPPED_SOURCE_IDS = new Set(REFUSED_SOURCES.map((source) => source.id));

const EMPLOYMENT_RE = new RegExp([
  '\\bfestanstellung\\b', '\\bfest angestellt\\b', '\\bfeste anstellung\\b',
  '\\barbeitsvertrag\\b', '\\bsozialversicherungspflichtig\\b',
  '\\bunbefristet(?:e|er|en|es)?\\b',
  '\\bbefristete(?:r|n|s)?\\s+(?:stelle|position|vertrag|anstellung)\\b',
  '\\b(?:auf|für)\\s+\\d+\\s+monate(?:n)?\\s+befristet\\b',
  '\\bfixed[- ]term position\\b', '\\bfixed[- ]term contract\\b',
  '\\bcontract duration of \\d+ months\\b',
  '\\b(?:23|24|12)[- ]month(?:s)? (?:fixed[- ]term )?(?:position|contract)\\b',
  '\\bpermanent (?:role|position|employment)\\b', '\\bfull[- ]time position\\b', '\\bpart[- ]time position\\b',
  '\\bworking student\\b', '\\bwerkstudent(?:in)?\\b', '\\bstudentische hilfskraft\\b',
  '\\binternship\\b', '\\bworking student\\b',
  '\\bemployee[- ]leasing\\b', '\\barbeitnehmerüberlassung\\b', '\\bzeitarbeit\\b', '\\bleiharbeit\\b',
  '\\bposition responsibilities\\b', '\\bkey responsibilities\\b', '\\breporting to\\b', '\\breports to\\b',
  '\\bemployment type\\b', '\\bsalary range\\b', '\\bannual salary\\b', '\\bpaid time off\\b',
  '\\bhealth insurance\\b', '\\b401\\(k\\)\\b', '\\bvisa sponsorship\\b', '\\bequal opportunity employer\\b',
  '\\bthis (?:job|position|role) (?:is )?(?:a )?(?:fixed|full|part)[- ]term\\b',
  '\\bm\\s*/\\s*w\\s*/\\s*d\\b',
  '\\bauslastung\\s*:\\s*(?:vollzeit|teilzeit)\\b',
  '\\blaufzeit\\s*:\\s*\\d+\\s*(?:monate|monaten|wochen)\\b',
  '\\boption auf verlängerung\\b',
  '\\b(?:attach(?:ing)? (?:your )?resume|send (?:your )?resume|upload (?:your )?resume|apply with your resume|english speaking jobs in)\\b'
].join('|'), 'i');

export function hasEmploymentWords(text) {
  return EMPLOYMENT_RE.test(String(text || ''))
    || /(?:^|[\s(])anü(?=[\s).,;:]|$)/i.test(String(text || ''));
}

// Words that prove the listing is buying work from a freelancer, not hiring
// an employee. The user's minimum set is included verbatim.
const PROJECT_WORD_PATTERNS = [
  /festpreis/i,
  /fixed[ -]?price/i,
  /pauschal/i,
  /\bbudget\b/i,
  /\bprojekt\b/i,
  /\bproject\b/i,
  /auf anfrage/i,
  /\bstundensatz\b/i,
  /\bhourly rate\b/i,
  /\btagessatz\b/i,
  /\bdaily rate\b/i,
  /\bfreelanc(?:e|er|ing)\b/i,
  /\bfreiberuflich/i,
  /\bcontracting\b/i,
  /\bwerkvertrag\b/i,
  /\bleistungsbeschreibung\b/i,
  /\blieferumfang\b/i,
  /\bdeliverables?\b/i,
  /\bproject[- ]based\b/i
];

// Commercial or concrete fixed-scope signals (stronger than the bare word "project").
const STRONG_SCOPE_PATTERNS = [
  /festpreis/i,
  /fixed[ -]?price/i,
  /pauschal/i,
  /\bbudget\b/i,
  /auf anfrage/i,
  /\bstundensatz\b/i,
  /\bhourly rate\b/i,
  /\btagessatz\b/i,
  /\bdaily rate\b/i,
  /\bprojektpreis\b/i,
  /\bprojektbezogene vergütung\b/i,
  /\bverguetung\b/i,
  /\bvergütung\b/i,
  /\bhonorar\b/i,
  /\bprojektbezogen\b/i,
  /\bprojektumfang\b/i,
  /\bprojektauftrag\b/i,
  /\bwerkvertrag\b/i,
  /\bleistungsbeschreibung\b/i,
  /\blieferumfang\b/i,
  /\bdeliverables?\b/i,
  /\bscope of work\b/i
];

export function projectListingFilter(job) {
  const text = [
    job?.title || '',
    job?.description || '',
    Array.isArray(job?.skills) ? job.skills.join(' ') : '',
    Array.isArray(job?.jobTypes) ? job.jobTypes.join(' ') : '',
    job?.contractType || ''
  ].join(' ').toLowerCase();

  const contractType = String(job?.contractType || '').toLowerCase();
  const skillsText = (Array.isArray(job?.skills) ? job.skills : []).join(' ').toLowerCase();
  const leasing = /employee[_-]?leasing/.test(contractType)
    || /\b(?:arbeitnehmerüberlassung|zeitarbeit|leiharbeit|employee leasing)\b/i.test(`${job?.title || ''} ${skillsText}`);
  const permanent = /permanent[_-]?position/.test(contractType);
  const employment = leasing || permanent || hasEmploymentWords(text);

  const projectWords = [...new Set(PROJECT_WORD_PATTERNS.filter((re) => re.test(text)).map((re) => re.source))];
  const strongSignals = [...new Set(STRONG_SCOPE_PATTERNS.filter((re) => re.test(text)).map((re) => re.source))];
  if (job?.budget && job.budget.currency && job.budget.max != null) {
    projectWords.push('budget');
    strongSignals.push('budget');
  }
  const hasProjectWord = projectWords.length > 0 || /\bproject\b/i.test(text);
  const ok = !employment && hasProjectWord;

  let code = null;
  let reason = null;
  if (employment) {
    code = 'EMPLOYMENT_OR_LEASING';
    reason = leasing
      ? 'listing is an employee-leasing (Arbeitnehmerüberlassung/ANÜ) role, not a fixed-scope freelance project'
      : 'listing is an employment ad (fixed-term/permanent position, m/w/d), not a fixed-scope freelance project';
  } else if (!hasProjectWord) {
    code = 'NO_PROJECT_SIGNAL';
    reason = 'listing has none of the project/fixed-price words (fixed price, budget, project, auf Anfrage, hourly rate); it does not ask for a fixed-scope deliverable';
  }

  return {
    ok,
    code,
    reason,
    contractType: contractType || null,
    employment,
    leasing,
    hasProjectWord,
    strongFixedScope: strongSignals.length > 0,
    signals: [...new Set([...projectWords, ...strongSignals])].slice(0, 12)
  };
}

// Stack rules: a quoted service must be the thing the client asked for.
// Each rule lists what the client asked for and what our service actually covers.
const STACK_RULES = {
  static_site: [
    {
      test: /\bblazor\b/i,
      stack: 'Blazor / .NET',
      offered: 'hand-written HTML/CSS static pages only'
    },
    {
      test: /\b(?:asp\.?net|\.net core|\.net|dotnet|c#)\b/i,
      stack: '.NET / C#',
      offered: 'hand-written HTML/CSS static pages only'
    },
    {
      test: /\b(?:react(?:\.js)?|next\.?js|vue(?:\.js)?|nuxt|angular|svelte(?:kit)?)\b/i,
      stack: 'React/Next.js/Vue/Angular/Svelte',
      offered: 'hand-written HTML/CSS static pages only'
    },
    {
      test: /\b(?:wordpress|woocommerce|shopify|webflow|wix|squarespace|framer)\b/i,
      except: /\b(?:to|into|→)\s*static\b|\bstatic\s+(?:html|site|website)\b[^.]{0,60}\b(?:from|instead of)\b|wordpress to static/i,
      stack: 'WordPress/Shopify/Webflow/Wix CMS',
      offered: 'hand-written HTML/CSS static pages only (WordPress-to-static export is covered)'
    },
    {
      test: /\b(?:laravel|php|ruby on rails|django|flask|node(?:\.js)? app)\b/i,
      stack: 'PHP/Laravel/Ruby/Django/Node web app',
      offered: 'hand-written HTML/CSS static pages only'
    }
  ],
  sheets_apps_script: [
    {
      test: /\b(?:vba|power automate|office scripts?|zapier|salesforce|sap|airtable)\b/i,
      stack: 'VBA/Power Automate/Salesforce/SAP/Airtable',
      offered: 'Google Sheets and Google Apps Script only'
    }
  ],
  actions: [
    {
      test: /\b(?:gitlab ci|jenkins|circleci|azure devops|bitbucket pipelines)\b/i,
      stack: 'GitLab CI/Jenkins/CircleCI/Azure DevOps',
      offered: 'GitHub Actions only'
    }
  ],
  worker_api: [
    {
      test: /\b(?:aws lambda|azure functions?|google cloud functions?|kubernetes|express app|django|rails api)\b/i,
      stack: 'AWS/Azure/GCP/Kubernetes/Express/Django',
      offered: 'one small Cloudflare Worker/API only'
    }
  ],
  video: [
    {
      test: /\b(?:after effects|premiere pro|davinci resolve|motion graphics|3d animation)\b/i,
      stack: 'After Effects/Premiere/DaVinci/motion graphics',
      offered: 'ffmpeg batch editing pipeline only'
    }
  ],
  node_script: [
    {
      test: /\b(?:python|php|c#|ruby|golang)\b/i,
      except: /\bnode(?:\.js)?\b|\bjavascript\b/i,
      stack: 'Python/PHP/C#/Ruby/Go',
      offered: 'Node.js scripts only (Node 20, no paid dependencies)'
    },
    {
      test: /\bjava\b(?!script)/i,
      except: /\bnode(?:\.js)?\b|\bjavascript\b/i,
      stack: 'Java',
      offered: 'Node.js scripts only (Node 20, no paid dependencies)'
    }
  ],
  apify: [
    {
      test: /\b(?:scrapy|selenium|puppeteer|playwright|octoparse|browser automation)\b/i,
      except: /\bapify\b/i,
      stack: 'standalone scraper (Scrapy/Selenium/Puppeteer/Playwright)',
      offered: 'Apify Actors only'
    }
  ]
};

export function stackRefusal(job, serviceId) {
  const rules = STACK_RULES[serviceId];
  if (!rules) return null;
  const text = [
    job?.title || '',
    job?.description || '',
    Array.isArray(job?.skills) ? job.skills.join(' ') : ''
  ].join(' ');
  for (const rule of rules) {
    if (rule.except && rule.except.test(text)) continue;
    if (rule.test.test(text)) {
      return {
        code: 'STACK_NOT_OFFERED',
        stack: rule.stack,
        offered: rule.offered,
        reason: `STACK_NOT_OFFERED: client asked for ${rule.stack}; ${serviceId} covers ${rule.offered}. The draft must not substitute a different product.`
      };
    }
  }
  return null;
}
