import { SERVICES } from '../config/services.mjs';
import { FX_TO_EUR } from '../config/platforms.mjs';
import { PAYMENT_LINE_EN, PAYMENT_LINE_DE } from '../config/payments.mjs';
import { detectLanguage } from './scorer.mjs';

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
  /\[[^\]]+\]|\{\{[^}]+\}\}|TODO|lorem ipsum/i,
  /ich hoffe, (?:diese|dies|sie|ihnen)/i,
  /ich freue mich (?:sehr|darauf|auf die zusammenarbeit)/i,
  /ich würde mich freuen/i,
  /\bperfekte[rn]? (?:lösung|fit|kandidat|kandidatin)\b/i,
  /\bich bin (?:der|die) (?:perfekte|richtige)\b/i,
  /\bmit großer freude\b/i,
  /\bhiermit bewerbe ich mich\b/i,
  /\bich bin überzeugt\b/i,
  /\bsehr geehrte[rs]? (?:damen und herren|frau|herr)\b/i,
  /\bmaßgeschneidert|\bbahnbrechend|\bnahtlos|\bweltklasse\b/i
];

export const EXAGGERATED_PATTERNS = [
  /\b100% guaranteed\b|\bguarantee[d]?\b|\brank #?1\b|\bviral\b|\binstant results\b|\bworld[- ]class\b/i,
  /\bgarantiert(?:e|en|er)?\b|\b100\s*%|\bnummer\s*1\b|\bnr\.?\s*1\b|\bsofortige ergebnisse\b/i
];

export const PRESSURE_PATTERNS = [
  /\b(?:act now|limited time|hurry|don'?t miss|last chance|book today|only \d+ spots?|expires (?:today|soon)|now or never)\b/i,
  /\b(?:jetzt buchen|nur noch|beeilen|letzte chance|begrenzte zeit|verpassen sie nicht)\b/i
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
  /(?:^|[\s(`'\"])[a-z0-9_-]+\/(?:freelance|agent|data|docs|delivery|migrate|scripts|config|lib|workflows)\/[a-z0-9._/-]+/i,
  /\.github\//i,
  /\b(?:draft_you_send|liveSendAllowed|public_feed_draft_only_human_applies|proposal_drafted|draft_outcome|outcome_marked|daily_cap_reached|global_daily_cap_reached|run_live|sheets_apps_script|llms_robots|worker_api|static_site|node_script|technical_seo|landing_page_copy|freelancer_rss|hn_who_is_hiring|peopleperhour_public|contra_public)\b/
];

export function internalToolingHits(text) {
  const prose = String(text || '').replace(/https?:\/\/[^\s)]+/gi, ' ');
  return INTERNAL_TOOLING_PATTERNS.filter((re) => re.test(prose)).map(String);
}

export function extractQuote(job, service) {
  if (job.quote && job.description && job.description.includes(job.quote)) return job.quote.trim();
  const sentences = (job.description || '').split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  const words = service.strong || [];
  const noQuestion = sentences.filter((s) => !s.includes('?'));
  const pool = noQuestion.length ? noQuestion : sentences;
  const pick = pool.find((s) => words.some((w) => s.toLowerCase().includes(w))) || pool[0] || '';
  const stripped = pick.replace(/^(?:job title|project title|title)\s*:\s*/i, '');
  let clean = (stripped.length >= 8 ? stripped : pick).replace(/^["']|["']$/g, '').trim().replace(/\.+$/, '');
  if (clean.includes('?')) clean = clean.split('?')[0].replace(/\.+$/, '').trim();
  if (clean.length <= 150) return clean;
  const transition = clean.slice(0, 170).match(/\s+(?:We are|We're|I am|I'm|I need|I'm looking|Looking for|Our |The client|This is|Wir sind|Wir suchen|Ich brauche|Ich suche|Ich bin|Gesucht wird|Für |Das Projekt|Die Aufgabe)\s+/i);
  if (transition && transition.index >= 30) return clean.slice(0, transition.index).trim();
  const cut = clean.slice(0, 150);
  return cut.slice(0, cut.lastIndexOf(' ')).replace(/\s+(?:and|or|but|for|with|to|of|in|on|at|by|from|an|a|the|und|oder|aber|für|mit|von|zu|im|in|am|bei|der|die|das|den|dem|ein|eine|einen)$/i, '').replace(/[,;:\-–—]+$/, '').trim();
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

function sheetsText({ quote, price, service, text }) {
  const complex = /form publisher|patient|reporting and follow-up/i.test(text);
  if (complex) {
    return `You wrote: "${quote}". I would treat this as a repair and completion job: read the current Apps Script and logs, test the Form Publisher flow on a copy, then fix the report generation, follow-up reminders and date triggers before writing the handover notes.\n\nI work on Google Sheets and Apps Script the same way: check installable triggers, run the failing function by hand, and write down what broke. A working, tested Apps Script and Sheets repair demo is public here: ${service.proofUrl} — it has fixture data only, no client sheet.\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}, including tests and documentation. I do not change your Google account settings.\n\nIs the current tracker a copy you can share with edit access, or should I start from a duplicate?`;
  }
  const debugFix = /\b(debug|debugging|fix|fixing|broken|bug|errors?|not working|failure)\b/i.test(text) && /apps script|google sheets|firebase|javascript|html|booking|dashboard/i.test(text);
  if (debugFix) {
    return `You wrote: "${quote}". I would inspect the existing Apps Script project and sheet on a test copy, reproduce the failing booking or notification step, and find the backend error before changing anything. Then I would patch the function and trigger, test one booking end to end, review the related code, and send short handover notes.\n\nI work on Sheets and Apps Script this way: check installable triggers, run the failing function by hand, read the log and write down what broke. I do not change your Google account settings or Firebase login rules.\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}, including tests and handover notes.\n\nWhich step fails now: the script trigger, the dashboard write, or the customer notification?`;
  }
  const excelOnly = /\bexcel\b|\bworkbook\b/i.test(text) && !/google sheets|apps script/i.test(text);
  if (excelOnly) {
    return `You wrote: "${quote}". I would ask for a copy of the workbook, find the formula, import or layout step that fails, and test the fix on a duplicate first. Then I would send the repaired workbook plus a short note that names the broken part and how to check it.\n\nI work from a test copy and do not touch live files until the fix is checked. A working, tested Apps Script and Sheets repair demo is public here: ${service.proofUrl} — it has fixture data only, no client sheet.\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}, including the test copy and handover note.\n\nIs the problem a formula error, a broken import, or a macro that will not run?`;
  }
  const crm = /\bcrm\b|workspace infrastructure|task management|business automation/i.test(text);
  if (crm) {
    return `You wrote: "${quote}". I would audit the current Apps Script and Google Workspace setup on a test copy first: triggers, sheet structure, CRM flow and failure logs. Then I would fix the broken automation, add the missing CRM and task steps, and write short handover notes.\n\nI work on Sheets and Apps Script this way: check installable triggers, run the failing function by hand, and write down what broke. I do not change your Google account settings.\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}, including tests and documentation.\n\nIs the current CRM built on Google Sheets plus Forms, or should I inspect the existing script with view access first?`;
  }
  return `You wrote: "${quote}". I would open the script on a copy, check the installable triggers, run the failing function by hand and read the log. Ten minutes decide repair or rebuild, and I say which before touching live data.\n\nI test Sheets and Apps Script workflows on a test copy first. A working, tested Apps Script and Sheets repair demo is public here: ${service.proofUrl} — it has fixture data only, no client sheet. Fixed price: ${price.formatted}, delivery in ${price.deliveryLabel}.\n\nIs the broken file a copy of a sheet that still works?`;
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
    if (/rate sheet|call records|call data|billing/.test(text)) {
      return `You wrote: "${quote}". I would build a small Node script that reads one call-record export, applies your destination rate sheet (for example Spain dial code 349 at £0.04 per 60 seconds), rounds each call by the billing increment you choose, and writes a per-extension cost summary plus a line-by-line CSV. The rate sheet stays in an editable file outside the code.\n\nMy Node tools and tests are public: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. One bounded scope; later changes are a separate quote. The script runs on Node 20 without paid dependencies.\n\nCan you send one sample CSV with a few calls and say how you want each call rounded?`;
    }
    if (/\bmcp\b/.test(text)) {
      return `You wrote: "${quote}". I would write a small Node client that connects to the MCP server, lists its tools and logs the handshake. Then I would configure the assistant connection, test one read-only tool call end to end, and hand over the config, README and test script.\n\nMy Node tools and tests are public: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. One bounded scope; later changes are a separate quote. I do not store your API keys.\n\nCan you share the MCP server URL and say which tool the assistant should call first?`;
    }
    return `You wrote: "${quote}". I would write the script with a small test suite and a sample run, then hand over the README. My Node tools and tests are public: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. One bounded scope; later changes are a separate quote. The script runs on Node 20 without paid dependencies.\n\nCan you send one sample input and the exact output you expect?`;
  },
  technical_seo: ({ quote, price, service }) => `You wrote: "${quote}". I would check the public crawl path first: robots.txt, sitemap, canonical tags, meta robots and internal links for the affected URLs. If you can share the Google Search Console export, I would compare it with what search engines report. You get a short technical SEO fix list in priority order, the evidence for each finding, and a re-check note for every fix.\n\nMy public audit report shows the same evidence-first format: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}. I do not promise rankings or an indexing timeline.\n\nCan you send the affected URLs and the Search Console export for the pages that are not indexed?`,
  sheets_apps_script: sheetsText,
  landing_page_copy: ({ quote, price, service, text }) => {
    if (/\b(?:seo|geo|b2b|leistungsseiten|branchenseiten|onepage)\b/i.test(text)) {
      return `You wrote: "${quote}". I would write one technically researched SEO/GEO service or industry page for your B2B client: keyword focus, clear headings, concrete machine, material and certification facts instead of generic text, and a short FAQ for classic search and AI search. You get Markdown copy plus meta title, meta description and placement notes for OnePage.io. I do not invent technical data or references; I ask for missing facts before writing.\n\nMy bilingual site copy and the public GEO audit report (91.4/100) are here: ${service.proofUrl} and ${SERVICES.audit.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel} after the briefing is approved, one revision included.\n\nCan you send the briefing and the machine and certification data for one first service page?`;
    }
    return `You wrote: "${quote}". I would write one landing page in clear English or German: one main promise, three benefit blocks, proof points from your facts, a short FAQ and one call to action. You get Markdown copy plus a simple section outline for your builder. I do not invent earnings, statistics or testimonials.\n\nMy bilingual site copy and walkthroughs are public: ${service.proofUrl}\n\nFixed price: ${price.formatted}, delivery in ${price.deliveryLabel}, one revision included.\n\nCan you send the audience, the exact action you want, and three facts I may use on the page?`;
  },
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

function deDelivery(price) {
  return (price.deliveryDays ?? 1) <= 1 ? '24 Stunden' : `${price.deliveryDays} Werktagen`;
}

function auditTextDe({ job, quote, price, service, text }) {
  const who = job.clientName || 'Ihre Website';
  const pageCount = /5[- ]seiten|5[- ]page/i.test(text) ? 5 : 10;
  if (price.addons.some((a) => a.id === 'schema_setup')) {
    return `Sie schrieben: "${quote}". Ich beginne mit einem Audit für ${pageCount} Seiten plus Schema-Einrichtung: ein bewerteter PDF-Bericht, eine fertige llms.txt, die genauen robots.txt-Zeilen für GPTBot, ClaudeBot, PerplexityBot und Google-Extended sowie ein Schema-Plan für die genannten Typen.\n\nDen Prüfer hinter meinem öffentlichen Checker habe ich selbst geschrieben. Ein echter Lauf über zehn Seiten auf www.netlify.com ergab 91,4/100; der Bericht liegt hier: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Ich verspreche keine Rankings und keine KI-Zitate. Wenn Sie zuerst testen möchten, mache ich ein bezahltes Audit auf einer einzelnen Seite.\n\nMöchten Sie zuerst den bezahlten Test auf einer Seite oder das vollständige Audit für ${pageCount} Seiten?`;
  }
  return `Sie schrieben: "${quote}". Ich beginne mit einem gemessenen GEO-Audit für ${who}: Was ChatGPT, Gemini, Perplexity und AI Overviews tatsächlich lesen können, welche Seiten blockiert sind und wo die technischen Lücken liegen.\n\nDen Checker und die Berichtsauswertung habe ich selbst gebaut. Ein echter Lauf über zehn Seiten auf www.netlify.com ergab 91,4/100; der PDF-Bericht ist hier: ${service.proofUrl}\n\nDas Audit umfasst ${pageCount} Seiten: einen bewerteten Bericht, eine fertige llms.txt, die genauen robots.txt-Zeilen und eine geordnete Fix-Liste. Festpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Ich verspreche kein Ranking und kein KI-Zitat.\n\nKönnen Sie mir die Website-URL und die drei wichtigsten Seiten nennen?`;
}

function sheetsTextDe({ quote, price, service, text }) {
  // proof URL is also appended to every branch below
  const del = deDelivery(price);
  if (/form publisher|patient|reporting and follow-up/i.test(text)) {
    return `Sie schrieben: "${quote}". Ich behandle das als Reparatur und Fertigstellung: Ich lese das bestehende Apps Script und die Protokolle, teste den Form-Publisher-Ablauf an einer Kopie und repariere dann die Berichterstellung, die Erinnerungen und die Datums-Trigger, bevor ich eine kurze Übergabe schreibe.\n\nIch arbeite bei Google Sheets und Apps Script genauso: installierbare Trigger prüfen, die fehlerhafte Funktion von Hand ausführen und aufschreiben, was nicht funktioniert. Eine funktionierende, getestete Apps-Script- und Sheets-Reparatur-Demo ist hier öffentlich: ${service.proofUrl} — nur mit Testdaten, kein Kundenblatt.\n\nFestpreis: ${price.formatted}, Lieferung in ${del}, inklusive Tests und Dokumentation. Ich ändere keine Einstellungen in Ihrem Google-Konto.\n\nIst der bestehende Tracker eine Kopie, die Sie mit Bearbeitungsrechten teilen können, oder soll ich mit einer Duplikation beginnen?`;
  }
  const debugFix = /\b(debug|debugging|fix|fixing|broken|bug|errors?|not working|failure)\b/i.test(text) && /apps script|google sheets|firebase|javascript|html|booking|dashboard/i.test(text);
  if (debugFix) {
    return `Sie schrieben: "${quote}". Ich prüfe das bestehende Apps-Script-Projekt und die Tabelle an einer Testkopie, stelle den fehlerhaften Buchungs- oder Benachrichtigungsschritt nach und suche den Fehler im Backend, bevor ich etwas ändere. Danach korrigiere ich Funktion und Trigger, teste eine Buchung von Anfang bis Ende, sehe den zugehörigen Code durch und schreibe eine kurze Übergabe.\n\nIch arbeite bei Sheets und Apps Script so: installierbare Trigger prüfen, die fehlerhafte Funktion von Hand ausführen, das Protokoll lesen und aufschreiben, was nicht funktioniert. Ich ändere keine Einstellungen in Ihrem Google-Konto und keine Firebase-Anmelderegeln.\n\nFestpreis: ${price.formatted}, Lieferung in ${del}, inklusive Tests und Übergabe.\n\nWelcher Schritt scheitert jetzt: der Script-Trigger, das Schreiben ins Dashboard oder die Benachrichtigung an den Kunden?`;
  }
  const excelOnly = /\bexcel\b|\bworkbook\b|\barbeitsmappe\b/i.test(text) && !/google sheets|apps script|google tabellen/i.test(text);
  if (excelOnly) {
    return `Sie schrieben: "${quote}". Ich bitte um eine Kopie der Arbeitsmappe, suche die Formel, den Import oder das Layout, das den Fehler auslöst, und teste die Korrektur zuerst an einer Duplikation. Danach erhalten Sie die reparierte Arbeitsmappe und eine kurze Notiz, die den defekten Teil nennt und erklärt, wie Sie das Ergebnis prüfen.\n\nIch arbeite mit einer Testkopie und ändere keine live genutzten Dateien, bevor der Fix geprüft ist. Eine funktionierende, getestete Apps-Script- und Sheets-Reparatur-Demo ist hier öffentlich: ${service.proofUrl} — nur mit Testdaten, kein Kundenblatt.\n\nFestpreis: ${price.formatted}, Lieferung in ${del}, inklusive Testkopie und Übergabenotiz.\n\nIst das Problem ein Formelfehler, ein defekter Import oder ein Makro, das nicht läuft?`;
  }
  const crm = /\bcrm\b|workspace infrastructure|task management|business automation/i.test(text);
  if (crm) {
    return `Sie schrieben: "${quote}". Ich prüfe zuerst das bestehende Apps Script und die Google-Workspace-Einrichtung an einer Testkopie: Trigger, Tabellenstruktur, CRM-Ablauf und Fehlerprotokolle. Danach repariere ich die defekte Automatisierung, ergänze die fehlenden CRM- und Aufgaben-Schritte und schreibe eine kurze Übergabe.\n\nIch arbeite bei Sheets und Apps Script so: installierbare Trigger prüfen, die fehlerhafte Funktion von Hand ausführen und aufschreiben, was nicht funktioniert. Ich ändere keine Einstellungen in Ihrem Google-Konto.\n\nFestpreis: ${price.formatted}, Lieferung in ${del}, inklusive Tests und Dokumentation.\n\nIst das bestehende CRM mit Google Sheets und Formularen gebaut, oder soll ich das vorhandene Skript zuerst mit Lesezugriff ansehen?`;
  }
  return `Sie schrieben: "${quote}". Ich öffne das Skript an einer Kopie, prüfe die installierbaren Trigger, führe die fehlerhafte Funktion von Hand aus und lese das Protokoll. Nach zehn Minuten weiß ich, ob eine Reparatur oder ein Neubau sinnvoll ist, und sage Ihnen das, bevor ich live genutzte Daten anfasse.\n\nIch teste Sheets- und Apps-Script-Abläufe zuerst an einer Testkopie. Eine funktionierende, getestete Apps-Script- und Sheets-Reparatur-Demo ist hier öffentlich: ${service.proofUrl} — nur mit Testdaten, kein Kundenblatt. Festpreis: ${price.formatted}, Lieferung in ${del}.\n\nIst die defekte Datei eine Kopie einer Tabelle, die noch funktioniert?`;
}

const HANDLERS_DE = {
  audit: auditTextDe,
  llms_robots: ({ quote, price, service }) => `Sie schrieben: "${quote}". Ich vergleiche zuerst die vorhandene robots.txt und die Sitemap mit den Seiten, die KI-Agenten lesen sollen. Danach schreibe ich eine fertige llms.txt aus der Sitemap und die genauen robots.txt-Zeilen für die KI-Bots, die Sie freigeben möchten.\n\nMeine eigenen llms.txt-Dateien auf sechs Domains antworten mit HTTP 200: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. llms.txt ist eine Konvention und kein Standard; ich verspreche deshalb kein KI-Zitat.\n\nKönnen Sie mir die Sitemap-URL senden und sagen, welche KI-Crawler Sie zulassen möchten?`,
  schema: ({ quote, price, service }) => `Sie schrieben: "${quote}". Ich ordne zuerst die Seitentypen, schreibe dann das JSON-LD für die passenden Typen und teste es vor der Übergabe. Meine eigene Seite besteht die Prüfung mit 3 JSON-LD-Objekten und 0 Fehlern: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Ich beschränke die Auszeichnung auf Fakten der Seite, erfinde keine Bewertungen und verspreche keine Rich Results. Die Auszeichnung wird vor der Übergabe mit einem Test geprüft.\n\nWelche Seite soll ich für den ersten Schema-Test verwenden?`,
  static_site: ({ quote, price, service, text }) => {
    if (/landing page|coming soon|sign[- ]?up|waitlist|launch|anmeldung|warteliste|startseite|landingpage/i.test(text)) {
      return `Sie schrieben: "${quote}". Ich baue eine einseitige statische Landingpage in sauberem HTML/CSS: Überschrift, kurze Erklärung, Anmeldeformular an den von Ihnen gewählten Endpunkt, mobile Darstellung und eine kurze Anleitung zum Veröffentlichen. Diese Website ist genauso gebaut und veröffentlicht: ${service.proofUrl}\n\nDer Quellcode bleibt bei Ihnen. Festpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Ich baue kein Login und speichere keine Daten selbst; das Formular sendet an Ihren Formular-Endpunkt oder E-Mail-Dienst.\n\nKönnen Sie mir das Ziel für die Anmeldungen nennen und bestätigen, wer die DNS-Verwaltung der Domain hat?`;
    }
    return `Sie schrieben: "${quote}". Ich baue die Seite als sauberes statisches HTML/CSS neu, behalte die wichtigen URLs bei und ergänze Sitemap, robots.txt und eine kurze Anleitung zum Veröffentlichen. Diese Website ist genauso gebaut und veröffentlicht: ${service.proofUrl}\n\nDer Quellcode bleibt bei Ihnen. Festpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Ich brauche Zugriff auf die heutige Seite oder deren Export.\n\nKönnen Sie mir die Seiten-URL senden und bestätigen, wer die DNS-Verwaltung hat?`;
  },
  actions: ({ quote, price, service }) => `Sie schrieben: "${quote}". Ich baue den Workflow in einem Branch, teste ihn mit einem Probelauf und ergänze danach die Liste der Secrets, Hinweise zum Zurückrollen und eine Übergabe. Öffentliche Workflows in meinem Repository zeigen das Muster: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Die Secrets bleiben in Ihrem Besitz. Wenn ein Schritt scheitert, stoppt der Job mit klarer Fehlermeldung und einem verständlichen Protokoll für den nächsten Lauf.\n\nWelcher Workflow soll zuerst laufen: Tests, Deployment oder geplante Prüfungen?`,
  node_script: ({ quote, price, service, text }) => {
    if (/rate sheet|call records|call data|billing|tarifliste|abrechnung/i.test(text)) {
      return `Sie schrieben: "${quote}". Ich baue ein kleines Node-Skript, das einen Export mit Anrufdaten einliest, Ihre Tarifliste pro Zielkennzahl anwendet, jede Verbindung auf die gewünschte Abrechnungsstufe rundet und eine Kostenübersicht pro Nebenstelle sowie eine CSV mit einer Zeile pro Anruf ausgibt. Die Tarifliste bleibt als bearbeitbare Datei außerhalb des Codes.\n\nMeine Node-Werkzeuge und Tests sind öffentlich: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Ein klar begrenzter Umfang; spätere Änderungen sind ein separates Angebot. Das Skript läuft auf Node 20 ohne kostenpflichtige Abhängigkeiten.\n\nKönnen Sie ein Beispiel-CSV mit einigen Anrufen und die gewünschte Rundung senden?`;
    }
    if (/\bmcp\b/.test(text)) {
      return `Sie schrieben: "${quote}". Ich schreibe einen kleinen Node-Client, der sich mit dem MCP-Server verbindet, dessen Werkzeuge auflistet und den Handshake protokolliert. Danach richte ich die Assistenten-Verbindung ein, teste einen schreibgeschützten Werkzeugaufruf von Anfang bis Ende und übergebe Konfiguration, README und Testskript.\n\nMeine Node-Werkzeuge und Tests sind öffentlich: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Ein klar begrenzter Umfang; spätere Änderungen sind ein separates Angebot. Ich speichere keine API-Schlüssel von Ihnen.\n\nKönnen Sie die MCP-Server-URL senden und sagen, welches Werkzeug der Assistent zuerst aufrufen soll?`;
    }
    return `Sie schrieben: "${quote}". Ich schreibe das Skript mit einer kleinen Testsuite und einem Probelauf und übergebe danach die README. Eine kurze Übergabe mit den Befehlen ist enthalten. Meine Node-Werkzeuge und Tests sind öffentlich: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Ein klar begrenzter Umfang; spätere Änderungen sind ein separates Angebot. Das Skript läuft auf Node 20 ohne kostenpflichtige Abhängigkeiten.\n\nKönnen Sie eine Beispieldatei als Eingabe und das genaue erwartete Ergebnis senden?`;
  },
  technical_seo: ({ quote, price, service }) => `Sie schrieben: "${quote}". Ich prüfe zuerst den öffentlichen Crawl-Pfad: robots.txt, Sitemap, Canonical-Tags, Meta-Robots und interne Links für die betroffenen URLs. Wenn Sie einen Export aus der Google Search Console haben, vergleiche ich ihn mit den Angaben der Suchmaschine. Sie erhalten eine technische SEO-Fixliste in Prioritätsreihenfolge, den Nachweis für jeden Befund und einen kurzen Prüfschritt nach der Umsetzung.\n\nMein öffentlicher Audit-Bericht zeigt dasselbe Format: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Ich verspreche keine Rankings und keinen Zeitpunkt für die Indexierung.\n\nKönnen Sie die betroffenen URLs und den Search-Console-Export für die nicht indexierten Seiten senden?`,
  sheets_apps_script: sheetsTextDe,
  landing_page_copy: ({ quote, price, service, text }) => {
    if (/\b(?:seo|geo|b2b|leistungsseiten|branchenseiten|onepage)\b/i.test(text)) {
      return `Sie schrieben: "${quote}". Ich schreibe für Ihre B2B-Kunden einen technisch fundierten SEO-/GEO-Text für eine Leistungs- oder Branchenseite: klare Überschriften, relevante Suchbegriffe, konkrete Angaben zu Fertigungsverfahren, Maschinen, Materialien und Zertifizierungen statt austauschbarer Texte sowie eine kurze FAQ für klassische Suchmaschinen und KI-gestützte Suche. Sie erhalten den Text als Markdown mit Meta Title, Meta Description und einer kurzen Einpflege-Anleitung für OnePage.io. Ich erfinde keine technischen Daten oder Referenzen; fehlende Angaben frage ich vor dem Schreiben ab.\n\nMeine zweisprachigen Website-Texte und der öffentliche GEO-Audit-Bericht (91,4/100) sind hier prüfbar: ${service.proofUrl} und ${SERVICES.audit.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferzeit: ${(price.deliveryDays ?? 1) <= 1 ? '24 Stunden' : `${price.deliveryDays} Werktage`} nach Freigabe des Briefings, eine Korrekturrunde inbegriffen.\n\nKönnen Sie mir das Kundenbriefing und die vorhandenen Maschinen- und Zertifizierungsdaten für eine erste Leistungsseite senden?`;
    }
    return `Sie schrieben: "${quote}". Ich schreibe eine Landingpage in klarem Deutsch oder Englisch: ein Hauptversprechen, drei Nutzenblöcke, Belege aus Ihren Fakten, eine kurze FAQ und einen klaren Handlungsaufruf. Sie erhalten die Texte als Markdown und eine einfache Gliederung für Ihren Baukasten. Ich erfinde keine Umsätze, Zahlen oder Testimonials.\n\nMeine zweisprachigen Website-Texte und Walkthroughs sind öffentlich: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}, eine Korrekturrunde inbegriffen.\n\nKönnen Sie Zielgruppe, die genaue gewünschte Aktion und drei Fakten nennen, die ich auf der Seite verwenden darf?`;
  },
  apify: ({ quote, price, service, text }) => {
    if (/evaluate existing|actors|akteure/i.test(text) && /dach|germany|austria|switzerland|deutschland|österreich|schweiz/i.test(text)) {
      return `Sie schrieben: "${quote}". Ich vergleiche die vorhandenen Actors an einem kleinen DACH-Testsatz, behalte die zuverlässigen Quellen und passe nur an, was für manuelle und geplante Läufe mit neuen Einträgen nötig ist.\n\nIch habe 10 öffentliche Apify-Actors in meinem Store und insgesamt 16 gebaut: ${service.proofUrl}. Ich halte die Integration klein: ein wiederverwendbarer API-Aufruf für Suchen, ein gespeicherter Zeitplan zwei- oder dreimal pro Woche und eine Regel gegen doppelte Einträge.\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Ich nutze nur öffentliche Einträge und umgehe keine Logins oder CAPTCHAs.\n\nWelche zwei oder drei Stellentitel soll ich für den ersten DACH-Testlauf verwenden?`;
    }
    return `Sie schrieben: "${quote}". Ich baue einen kleinen Apify-Actor für die von Ihnen genannten öffentlichen Seiten, teste ihn an einer Stichprobe, behalte nur öffentliche Einträge und liefere eine saubere Excel- oder CSV-Datei mit Duplikatbereinigung und einem kurzen Laufbericht.\n\nIch habe 10 öffentliche Apify-Actors in meinem Store und insgesamt 16 gebaut: ${service.proofUrl}. Ich nutze nur öffentliche Daten und umgehe keine Logins oder CAPTCHAs.\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Ich sammle keine privaten personenbezogenen Daten.\n\nKönnen Sie eine Beispiel-URL und die genauen gewünschten Spalten senden?`;
  },
  video: ({ quote, price, service }) => `Sie schrieben: "${quote}". Ich schneide das Material auf die vereinbarten 9:16- oder 16:9-Fassungen, setze echte Schnitte und eine leichte Farbkorrektur und prüfe Auflösung, Ton und Einzelbilder vor der Lieferung.\n\nDie ffmpeg-Pipeline hinter meinen geprüften Ergebnissen habe ich selbst gebaut: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Sie müssen das Material besitzen oder lizenziert haben; ich halte den Schnitt sauber, ohne nicht lizenzierte Musik oder beliebige Effekte. Eine Nachbearbeitung ist inbegriffen.\n\nKönnen Sie zwei Beispielclips und die gewünschte Länge senden?`,
  writing: ({ quote, price, service }) => `Sie schrieben: "${quote}". Ich schreibe den Beitrag in klarem Deutsch oder Englisch, prüfe jede technische Aussage an einer Primärquelle und liefere sauberes Markdown oder HTML. Ich prüfe Fakten, statt Behauptungen zu übernehmen. Meine eigenen zweisprachigen Blog- und dev.to-Beiträge sind öffentlich: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}, eine Korrekturrunde inbegriffen. KI-Unterstützung weise ich aus, wenn ein Kunde oder eine Plattform das verlangt.\n\nKönnen Sie das Briefing, die gewünschte Länge und eine Quellenliste senden?`,
  worker_api: ({ quote, price, service }) => `Sie schrieben: "${quote}". Ich baue den Worker und die Endpunkte, ergänze Tests und eine OpenAPI-Beschreibung, wenn die Aufgabe eine API ist, und liefere eine Anleitung zum Veröffentlichen. Meine öffentliche Audit-API ist ein Beispiel: ${service.proofUrl}\n\nFestpreis: ${price.formatted}, Lieferung in ${deDelivery(price)}. Die Veröffentlichung läuft über Ihr Cloudflare-Konto; ich speichere keine langlebigen Secrets. Ich teste auch Fehlerfälle und halte Secrets aus dem Repository.\n\nKönnen Sie die Endpunkte und eine Beispielanfrage senden?`
};

export function generateProposal(job, serviceId, price) {
  const service = SERVICES[serviceId];
  if (!service || price?.refused) throw new Error('proposal needs an allowed service and price');
  const text = `${job.title || ''} ${job.description || ''} ${(job.skills || []).join(' ')}`.toLowerCase();
  const quote = extractQuote(job, service);
  const language = job.language === 'de' ? 'de' : detectLanguage(job);
  const handler = language === 'de' ? HANDLERS_DE[serviceId] : HANDLERS[serviceId];
  if (!handler) throw new Error(`no proposal handler for ${serviceId}${language === 'de' ? ' (German)' : ''}`);
  let body = handler({ job, quote, price, service, text, language }).trim();
  const tiers = Array.isArray(service.tiers) ? service.tiers : [];
  const tierIndex = tiers.findIndex((t) => t.id === price?.tier);
  if (tierIndex > 0) {
    const previous = tiers.slice(1, tierIndex + 1);
    const seoContent = serviceId === 'landing_page_copy' && /\b(?:seo|geo|b2b|leistungsseiten|branchenseiten|onepage)\b/i.test(text);
    const scopeLine = seoContent
      ? (language === 'de' ? 'Dieses Paket ergänzt eine zweite Leistungs- oder Branchenseite in derselben Sprache.' : 'This package adds a second service or industry page in the same language.')
      : (language === 'de'
        ? `Dieses Paket ergänzt ${previous.map((t) => t.scopeAddonDe).filter(Boolean).join(' und ')}.`
        : `This ${price.tier} package adds ${previous.map((t) => t.scopeAddonEn).filter(Boolean).join(' and ')}.`);
    const finalQ = body.match(/\n\n([^\n]*\?)\s*$/);
    if (finalQ) body = body.slice(0, finalQ.index) + '\n\n' + scopeLine + '\n\n' + finalQ[1];
    else body += '\n\n' + scopeLine;
  }
  const upsell = language === 'de' ? (price?.upsellDe || price?.upsell) : (price?.upsellEn || price?.upsell);
  if (upsell) body += '\n\n' + upsell;
  // Stage 8: every draft ends with one short line offering the small GEO audit
  // tier at its live Stripe payment link, so a client who answers yes can pay.
  body += '\n\n' + (language === 'de' ? PAYMENT_LINE_DE : PAYMENT_LINE_EN);
  return body.trim();
}

export function checkProposal(proposal, job, price) {
  const errors = [];
  const text = String(proposal || '');
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const quote = String(job.quote || '').trim();
  if (words < 70 || words > 240) errors.push(`word count ${words} outside 70-240`);
  if (!quote || quote.length < 8 || !text.includes(quote)) errors.push('missing client quote');
  if (!price || price.refused) errors.push(`price not allowed: ${price?.reason || 'refused'}`);
  if (!price?.formatted || !text.includes(price.formatted)) errors.push('missing exact price');
  if ((text.match(/\?/g) || []).length !== 1) errors.push('must have exactly one clear question');
  if (!/\?/.test(text)) errors.push('must have one clear question');
  const language = job.language === 'de' ? 'de' : detectLanguage(job);
  const expectedUpsell = language === 'de' ? (price?.upsellDe || price?.upsell) : (price?.upsellEn || price?.upsell);
  const expectedPayment = language === 'de' ? PAYMENT_LINE_DE : PAYMENT_LINE_EN;
  if (!expectedUpsell) errors.push('missing next-tier upsell line');
  else if (!text.includes(expectedUpsell)) errors.push('missing next-tier upsell line');
  if (!text.trim().endsWith(expectedPayment)) errors.push('must end with the small GEO audit payment line');
  else if (expectedUpsell && !text.trim().slice(0, -expectedPayment.length).trim().endsWith(expectedUpsell)) {
    errors.push('next-tier upsell line must come before the payment line');
  }
  if (!/\b(?:I|ich)\b/i.test(text)) errors.push('must be first person');
  if (!/https?:\/\/|test copy|test set|testkopie|testlauf/i.test(text)) errors.push('missing concrete proof');

  const floor = Number(price?.floor ?? SERVICES[job.serviceId]?.floor ?? 0);
  if (price?.amountEur != null && floor && Number(price.amountEur) < floor) {
    errors.push(`price below floor (${price.amountEur} < ${floor})`);
  }
  if (floor) {
    const amounts = [];
    // The payment line is a separate small GEO audit offer (€149), not the
    // quoted service price, so it must not trip the service floor check.
    const pricingText = (quote ? text.split(quote).join(' ') : text).split(expectedPayment).join(' ');
    const symbols = { '€': 'EUR', '$': 'USD', '£': 'GBP' };
    for (const match of pricingText.matchAll(/([€$£])\s*(\d[\d,]*(?:\.\d+)?)/g)) {
      const currency = symbols[match[1]];
      const n = Number(match[2].replace(/,/g, ''));
      if (Number.isFinite(n) && n >= 1) amounts.push({ n, eur: n * (FX_TO_EUR[currency] || 1) });
    }
    for (const match of pricingText.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(EUR|USD|GBP)\b/g)) {
      const currency = match[2];
      const n = Number(match[1].replace(/,/g, ''));
      if (Number.isFinite(n) && n >= 1) amounts.push({ n, eur: n * (FX_TO_EUR[currency] || 1) });
    }
    const below = amounts.filter((a) => a.eur < floor);
    if (below.length) errors.push(`price below floor (${below[0].n} < ${floor})`);
  }

  const internal = internalToolingHits(text);
  if (internal.length) errors.push(`internal tooling name or file name: ${internal.join(', ')}`);
  const filler = GENERIC_PATTERNS.filter((re) => re.test(text)).map(String);
  if (filler.length) errors.push(`generic filler: ${filler.join(', ')}`);
  const hype = EXAGGERATED_PATTERNS.filter((re) => re.test(text)).map(String);
  if (hype.length) errors.push(`exaggerated claim: ${hype.join(', ')}`);
  const pressure = PRESSURE_PATTERNS.filter((re) => re.test(text)).map(String);
  if (pressure.length) errors.push(`pressure language: ${pressure.join(', ')}`);
  return { ok: errors.length === 0, errors, wordCount: words };
}
