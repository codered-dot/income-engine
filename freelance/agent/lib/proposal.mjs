import { SERVICES } from '../config/services.mjs';

export const GENERIC_PATTERNS = [
  /i hope this (message|email) finds you well/i,
  /\bi am excited\b|\bi'm excited\b/i,
  /\bi would love to\b/i,
  /passionate about/i,
  /perfect fit|best fit|look no further/i,
  /cutting[- ]edge|game[- ]changer|world[- ]class|seamless|leverage|delve|unlock/i,
  /i am confident|i'm confident/i,
  /i can help you with that/i,
  /dear hiring manager|to whom it may concern/i,
  /as an ai\b/i,
  /\[[^\]]+\]|\{\{[^}]+\}\}|TODO|lorem ipsum/i
];

export const EXAGGERATED_PATTERNS = [
  /\b100% guaranteed\b|\bguarantee[d]?\b|\brank #?1\b|\bviral\b|\binstant results\b|\bworld[- ]class\b/i
];

// Stage 4 quality gate: no own tooling names, internal file names or internal IDs.
// Public proof URLs are stripped before this check, because those links are our
// portfolio evidence, not internal tooling talk.
export const INTERNAL_TOOLING_PATTERNS = [
  /\bincome[- ]engine\b/i,
  /\bcodered(?:[-_ ]?(?:engine|watch))?\b/i,
  /\bfreebuff\b/i,
  /\b(?:run-live|run-dry-run|audit-pdf|live-ingest|build-base|daily-data)\b/i,
  /\b[a-z0-9_-]+\.(?:mjs|cjs|js|ts|py|json|jsonl|ya?ml|toml)\b/i,
  /(?:^|[\s(`'"])[a-z0-9_-]+\/(?:freelance|agent|data|docs|delivery|migrate|scripts|config|lib|workflows)\/[a-z0-9._/-]+/i,
  /\.github\//i,
  /\b(?:draft_you_send|liveSendAllowed|public_feed_draft_only_human_applies|proposal_drafted|draft_outcome|outcome_marked|daily_cap_reached|global_daily_cap_reached|run_live|sheets_apps_script|llms_robots|worker_api|static_site|node_script|technical_seo|landing_page_copy|freelancer_rss|hn_who_is_hiring)\b/
];

export function internalToolingHits(text) {
  const prose = String(text || '').replace(/https?:\/\/[^\s)]+/gi, ' ');
  return INTERNAL_TOOLING_PATTERNS.filter((re) => re.test(prose)).map(String);
}

export function extractQuote(job, service) {
  if (job.quote && job.description && job.description.includes(job.quote)) return job.quote.trim();
  const sentences = (job.description || '').split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  const words = service.strong || [];
  const pick = sentences.find((s) => words.some((w) => s.toLowerCase().includes(w))) || sentences[0] || '';
  const stripped = pick.replace(/^(?:job title|project title|title)\s*:\s*/i, '');
  const clean = (stripped.length >= 8 ? stripped : pick).replace(/^["']|["']$/g, '').trim().replace(/\.+$/, '');
  if (clean.length <= 150) return clean;
  const transition = clean.slice(0, 160).match(/\s+(?:We are|We're|I am|I'm|I need|I'm looking|Looking for|Our |The client|This is)\s+/i);
  if (transition && transition.index >= 30) return clean.slice(0, transition.index).trim();
  const cut = clean.slice(0, 150);
  return cut.slice(0, cut.lastIndexOf(' ')).replace(/\s+(?:and|or|but|for|with|to|of|in|on|at|by|from|an|a|the)$/i, '').replace(/[,;:\-–—]+$/, '').trim();
}

function auditText({ job, quote, price, service, text }) {
  const who = job.clientName || 'your site';
  const pageCount = /5[- ]page/i.test(text) ? 5 : 10;
  const pages = `${pageCount}-page`;
  if (price.addons.some((a) => a.id === 'schema_setup')) {
    return `You wrote: "${quote}". Before taking on the agency workflow, I would start with the ${pages} audit and schema setup you asked to be quoted: a scored PDF, llms.txt, the exact robots.txt lines for GPTBot, ClaudeBot, PerplexityBot and Google-Extended, and a schema plan for the types you named.\n\nI wrote the audit engine behind my public checker. A real ten-page run on www.netlify.com scored 91.4/100; the report is here: ${service.proofUrl}\n\nFor the ${pages} audit plus schema setup: ${price.formatted}, delivery in ${price.deliveryLabel}. I do not promise rankings or AI citations. I can do a paid test on one client page first if that is how your agency vets people.\n\nWould you like the paid test on one client page, or the full ${pages} audit first?`;
  }
  const consult = /consultation/i.test(text);
  if (consult) {
    return `You wrote: "${quote}". I would start with a measured GEO audit: what ChatGPT, Gemini, Perplexity and AI Overviews can actually read on ${who}, which pages are blocked, and where the technical gaps are.\n\nI wrote the checker and report pipeline. A real ten-page run on www.netlify.com scored 91.4/100; the PDF is here: ${service.proofUrl}\n\nThe audit covers ${pageCount} pages: a scored report, a finished llms.txt, the exact robots.txt lines and a fix list in order. Fixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. I do not promise a ranking or an AI citation.\n\nYour post mentions a paid consultation first. Would you like the audit first, or the short paid consultation before it?`;
  }
  return `You wrote: "${quote}". I would start with a measured GEO audit of ${who}: what ChatGPT, Gemini, Perplexity and AI Overviews can actually read, which pages are blocked, and where the technical gaps are.\n\nI wrote the checker and report pipeline. A real ten-page run on www.netlify.com scored 91.4/100; the PDF is here: ${service.proofUrl}\n\nThe audit covers ${pageCount} pages: a scored report, a finished llms.txt, the exact robots.txt lines and a fix list in order. Fixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. I do not promise a ranking or an AI citation.\n\nCan you send the site URL and the three pages that matter most?`;
}

function sheetsText({ quote, price, text }) {
  const complex = /form publisher|patient|reporting and follow-up/i.test(text);
  if (complex) {
    return `You wrote: "${quote}". I would treat this as a repair and completion job: read the current Apps Script and logs, test the Form Publisher flow on a copy, then fix the report generation, follow-up reminders and date triggers before writing the handover notes.\n\nI work on Google Sheets and Apps Script the same way: check installable triggers, run the failing function by hand, and write down what broke. I do not have a public client sheet to show you, so I would rather prove the first fix on a test copy before you commit to the rest.\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}, including tests and documentation. I do not change your Google account settings.\n\nIs the current tracker a copy you can share with edit access, or should I start from a duplicate?`;
  }
  const debugFix = /\b(debug|debugging|fix|fixing|broken|bug|errors?|not working|failure)\b/i.test(text) && /apps script|google sheets|firebase|javascript|html|booking|dashboard/i.test(text);
  if (debugFix) {
    return `You wrote: "${quote}". I would inspect the existing Apps Script project and sheet on a test copy, reproduce the failing booking or notification step, and find the backend error before changing anything. Then I would patch the function and trigger, test one booking end to end, review the related code, and send short handover notes.\n\nI work on Sheets and Apps Script this way: check installable triggers, run the failing function by hand, read the log and write down what broke. I do not change your Google account settings or Firebase login rules.\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}, including tests and handover notes.\n\nWhich step fails now: the script trigger, the dashboard write, or the customer notification?`;
  }
  const excelOnly = /\bexcel\b|\bworkbook\b/i.test(text) && !/google sheets|apps script/i.test(text);
  if (excelOnly) {
    return `You wrote: "${quote}". I would ask for a copy of the workbook, find the formula, import or layout step that fails, and test the fix on a duplicate first. Then I would send the repaired workbook plus a short note that names the broken part and how to check it.\n\nI work from a test copy and do not touch live files until the fix is checked. I do not have a public client sheet to show you, so I would prove the first fix on a test copy before you commit to the rest.\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}, including the test copy and handover note.\n\nIs the problem a formula error, a broken import, or a macro that will not run?`;
  }
  const crm = /\bcrm\b|workspace infrastructure|task management|business automation/i.test(text);
  if (crm) {
    return `You wrote: "${quote}". I would audit the current Apps Script and Google Workspace setup on a test copy first: triggers, sheet structure, CRM flow and failure logs. Then I would fix the broken automation, add the missing CRM and task steps, and write short handover notes.\n\nI work on Sheets and Apps Script this way: check installable triggers, run the failing function by hand, and write down what broke. I do not change your Google account settings.\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}, including tests and documentation.\n\nIs the current CRM built on Google Sheets plus Forms, or should I inspect the existing script with view access first?`;
  }
  return `You wrote: "${quote}". I would open the script on a copy, check the installable triggers, run the failing function by hand and read the log. Ten minutes decide repair or rebuild, and I say which before touching live data.\n\nI test Sheets and Apps Script workflows on a test copy first. I do not have a public client sheet to show you, so I would prove the first fix before you commit to the full job. Fixed price: ${price.formatted}, delivery in ${price.deliveryLabel}.\n\nIs the broken file a copy of a sheet that still works?`;
}

const HANDLERS = {
  audit: auditText,
  llms_robots: ({ quote, price, service }) => `You wrote: "${quote}". I would compare the current robots.txt and sitemap with the pages you want agents to read, then write llms.txt from the sitemap and the exact robots.txt lines for the AI bots you choose.\n\nMy own llms.txt files on six domains answer HTTP 200: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. llms.txt is a convention, not a standard, so I do not promise an AI citation.\n\nCan you send the sitemap URL and say which AI crawlers you want to allow?`,
  schema: ({ quote, price, service }) => `You wrote: "${quote}". I would map the page types you have, write the JSON-LD for the ones that fit, and test it before handover. My own page validates with 3 JSON-LD objects and 0 errors: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. I keep markup limited to facts on the page, never invented reviews, and I do not promise rich results.\n\nWhich page should I use for the first schema test?`,
  static_site: ({ quote, price, service, text }) => {
    if (/landing page|coming soon|sign[- ]?up|waitlist|launch/i.test(text)) {
      return `You wrote: "${quote}". I would build a one-page static landing page in clean HTML/CSS: headline, short explanation, sign-up form that posts to the endpoint you choose, mobile layout, and a short deploy guide. This site is built and deployed the same way: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. I do not build a login system or store data myself; the form goes to your form endpoint or email service.\n\nCan you send the sign-up destination and confirm who controls the domain DNS?`;
    }
    return `You wrote: "${quote}". I would rebuild the page as clean static HTML/CSS, keep the URLs that matter, and add sitemap, robots.txt and a short deploy guide. This site is built and deployed the same way: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. I need access to the current page or its export.\n\nCan you send the page URL and confirm who controls the DNS?`;
  },
  actions: ({ quote, price, service }) => `You wrote: "${quote}". I would build the workflow in a branch, test it with a dry run, then add the secrets list, rollback notes and handover. Public workflows in my repo show the pattern: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. Client keeps ownership of all secrets. If a step fails, the job stops loudly and leaves a clear log for the next run.\n\nWhich workflow should run first: tests, deploy, or scheduled checks?`,
  node_script: ({ quote, price, service, text }) => {
    if (/\bmcp\b/.test(text)) {
      return `You wrote: "${quote}". I would write a small Node client that connects to the MCP server, lists its tools and logs the handshake. Then I would configure the assistant connection, test one read-only tool call end to end, and hand over the config, README and test script.\n\nMy Node tools and tests are public: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. One bounded scope; later changes are a separate quote. I do not store your API keys.\n\nCan you share the MCP server URL and say which tool the assistant should call first?`;
    }
    return `You wrote: "${quote}". I would write the script with a small test suite and a sample run, then hand over the README. My Node tools and tests are public: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. One bounded scope; later changes are a separate quote. The script runs on Node 20 without paid dependencies.\n\nCan you send one sample input and the exact output you expect?`;
  },
  technical_seo: ({ quote, price, service }) => `You wrote: "${quote}". I would check the public crawl path first: robots.txt, sitemap, canonical tags, meta robots and internal links for the affected URLs. If you can share the Google Search Console export, I would compare it with what search engines report. You get a short technical SEO fix list in priority order, the evidence for each finding, and a re-check note for every fix.\n\nMy public audit report shows the same evidence-first format: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. I do not promise rankings or an indexing timeline.\n\nCan you send the affected URLs and the Search Console export for the pages that are not indexed?`,
  sheets_apps_script: sheetsText,
  landing_page_copy: ({ quote, price, service }) => `You wrote: "${quote}". I would write one landing page in clear English or German: one main promise, three benefit blocks, proof points from your facts, a short FAQ and one call to action. You get Markdown copy plus a simple section outline for your builder. I do not invent earnings, statistics or testimonials.\n\nMy bilingual site copy and walkthroughs are public: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}, one revision included.\n\nCan you send the audience, the exact action you want, and three facts I may use on the page?`,
  apify: ({ quote, price, service, text }) => {
    if (/evaluate existing|actors/i.test(text) && /dach|germany|austria|switzerland/i.test(text)) {
      return `You wrote: "${quote}". I would compare the current Actors on a small DACH test set, keep the ones that return reliable listings, and adapt only what is needed for on-demand and scheduled runs that return new listings.\n\nI have 10 public Apify Actors in my store, with 16 built in total: ${service.proofUrl}. I would keep the integration small: one reusable API call for searches, a stored schedule two or three times a week, and a dedupe rule so old listings stay out.\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. I use public listings only and do not bypass logins or CAPTCHAs.\n\nWhich two or three job titles should I use for the first DACH test run?`;
    }
    return `You wrote: "${quote}". I would build a small Apify Actor for the public pages you name, test it on a sample, keep only public listings, and deliver a clean Excel/CSV with dedupe and a short run report.\n\nI have 10 public Apify Actors in my store, with 16 built in total: ${service.proofUrl}. I use public data only and do not bypass logins or CAPTCHAs.\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. I do not collect private personal data.\n\nCan you send one sample page URL and the exact columns you need?`;
  },
  video: ({ quote, price, service }) => `You wrote: "${quote}". I would cut the footage into the agreed 9:16 or 16:9 versions, keep real cuts and a light grade, and check resolution, audio and frames before delivery.\n\nI built the ffmpeg pipeline behind my own checked outputs: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. You need to own or license the footage; I keep the edit clean, with no unlicensed music or random effects.\n\nCan you send two sample clips and the target length?`,
  writing: ({ quote, price, service }) => `You wrote: "${quote}". I would write the piece in plain English or German, check every technical claim against a primary source, and deliver clean Markdown or HTML. My own bilingual blog and dev.to runs are public proof: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}, one revision included. I disclose AI assistance where a client or platform requires it.\n\nCan you send the brief, target length and any source list?`,
  worker_api: ({ quote, price, service }) => `You wrote: "${quote}". I would build the Worker and endpoint, add tests and an OpenAPI spec when the work is an API, and give you a deploy guide. My live audit API is an example: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. Deployment uses your Cloudflare account; I do not hold long-lived secrets. I test error paths and keep secrets out of the repo.\n\nCan you send the endpoints and one sample request?`
};

export function generateProposal(job, serviceId, price) {
  const service = SERVICES[serviceId];
  if (!service || price?.refused) throw new Error('proposal needs an allowed service and price');
  const text = `${job.title || ''} ${job.description || ''} ${(job.skills || []).join(' ')}`.toLowerCase();
  const quote = extractQuote(job, service);
  const handler = HANDLERS[serviceId];
  if (!handler) throw new Error(`no proposal handler for ${serviceId}`);
  return handler({ job, quote, price, service, text }).trim();
}

export function checkProposal(proposal, job, price) {
  const errors = [];
  const text = String(proposal || '');
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const quote = String(job.quote || '').trim();
  if (words < 70 || words > 175) errors.push(`word count ${words} outside 70-175`);
  if (!quote || quote.length < 8 || !text.includes(quote)) errors.push('missing client quote');
  if (!price || price.refused) errors.push(`price not allowed: ${price?.reason || 'refused'}`);
  if (!price?.formatted || !text.includes(price.formatted)) errors.push('missing exact price');
  if ((text.match(/\?/g) || []).length !== 1) errors.push('must have exactly one clear question');
  if (!text.trim().endsWith('?')) errors.push('must end with the question');
  if (!/\bI\b/.test(text)) errors.push('must be first person');
  if (!/https?:\/\/|test copy|test set/i.test(text)) errors.push('missing concrete proof');

  const floor = Number(price?.floor ?? SERVICES[job.serviceId]?.floor ?? 0);
  if (price?.amountEur != null && floor && Number(price.amountEur) < floor) {
    errors.push(`price below floor (${price.amountEur} < ${floor})`);
  }
  if (floor) {
    const amounts = [];
    for (const match of text.matchAll(/(?:€|\$)\s*(\d[\d,]*(?:\.\d+)?)/g)) amounts.push(Number(match[1].replace(/,/g, '')));
    for (const match of text.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(?:EUR|USD)\b/g)) amounts.push(Number(match[1].replace(/,/g, '')));
    const below = amounts.filter((n) => Number.isFinite(n) && n > 0 && n < floor);
    if (below.length) errors.push(`price below floor (${Math.min(...below)} < ${floor})`);
  }

  const internal = internalToolingHits(text);
  if (internal.length) errors.push(`internal tooling name or file name: ${internal.join(', ')}`);
  const filler = GENERIC_PATTERNS.filter((re) => re.test(text)).map(String);
  if (filler.length) errors.push(`generic filler: ${filler.join(', ')}`);
  const hype = EXAGGERATED_PATTERNS.filter((re) => re.test(text)).map(String);
  if (hype.length) errors.push(`exaggerated claim: ${hype.join(', ')}`);
  return { ok: errors.length === 0, errors, wordCount: words };
}
