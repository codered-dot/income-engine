// The paid audit page: /audit and /audit/de. This is the order page.
//
// One page per language, one Stripe payment link, no JavaScript needed to read
// it. The texts are fixed strings here on purpose: the page states a price and
// a deliverable, so nothing on it may come from data that can move. If a price,
// a deliverable or a check changes, this file changes and the page changes with
// it.
//
// The order of the sections is fixed: what it is and the buy button, the eleven
// checks, the sample report with its real score, what lands in the inbox, the
// blocking-site rule, what is out of scope, and who does the work.

import { SITE } from "./catalog.js";
import { SAMPLE_FIGURES } from "./sample-figures.js";
import { WHAT_YOU_GET_PATH_DE, WHAT_YOU_GET_PATH_EN } from "./what-you-get.js";
import { pageShell } from "./site.js";

const ORIGIN = SITE.origin;

export const AUDIT_PATH_EN = "/audit";
export const AUDIT_PATH_DE = "/audit/de";
export const AUDIT_STRIPE_URL = "https://buy.stripe.com/dRm3cyb2a9skcP7dKg4ko1j";
// The free check, and the one-page order. The free check is the first step for a
// reader who is not ready to pay; it already sends the domain it just checked
// back here as ?site=. The one-page order is the $80 gig. Both are live pages,
// measured 14 Dec 2026.
export const FREE_CHECK_URL = "https://freetools.codered-engine.workers.dev/score";
export const ORDER_ONE_PAGE_URL =
  "https://www.fiverr.com/codered_engine/audit-your-website-for-ai-search-and-deliver-a-scored-report-in-24h";
// The day this page was written. The sitemap dates it with this value.
export const AUDIT_DATE = "2026-12-14";

export const THANKS_PATH_EN = "/thanks";
export const THANKS_PATH_DE = "/de/danke";
export const HOW_PATH_EN = "/how-it-works";
export const ORDER_DATE = "2026-12-14";

// The free tools send the domain a visitor just checked:
// /audit?site=neverssl.com&utm_source=freetools&utm_medium=result. The value
// only ever becomes one line in the buy box. It never reaches the title, the
// description, the canonical or the JSON-LD, so the page keeps one URL.
const SITE_MAX = 120;

/**
 * Reduce a query value to a host name, or return "" if it is not one. Lower
 * case, no scheme, no path, no query, no port, no user info, no leading or
 * trailing dot, at most 120 characters. A value that is not a plain host
 * (a path, a non-ASCII IDN, more than 120 characters) is dropped rather than
 * cut, so a junk value leaves the page exactly as it was.
 */
export function sanitizeSite(raw) {
  let value = typeof raw === "string" ? raw.replace(/\s+/g, "") : "";
  if (!value) return "";
  value = value.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").replace(/^\/\//, "");
  value = value.split(/[/?#]/)[0];
  const at = value.lastIndexOf("@");
  if (at !== -1) value = value.slice(at + 1);
  value = value.toLowerCase().replace(/:\d*$/, "");
  value = value.replace(/^\.+/, "").replace(/\.+$/, "");
  if (!value || value.length > SITE_MAX) return "";
  const labels = value.split(".");
  if (labels.length < 2) return "";
  for (const label of labels) {
    if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(label)) return "";
  }
  return value;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const DE_MONTHS = [
  "Januar", "Februar", "März", "April", "Mai", "Juni",
  "Juli", "August", "September", "Oktober", "November", "Dezember",
];

// The date of the run, in the words of one language. The sample report prints
// the same instant, so a reader can compare the two pages.
function runStamp(lang) {
  const date = new Date(SAMPLE_FIGURES.fetchedAt);
  const pad = (n) => String(n).padStart(2, "0");
  const months = lang === "de" ? DE_MONTHS : MONTHS;
  const day = lang === "de"
    ? `${date.getUTCDate()}. ${months[date.getUTCMonth()]} ${date.getUTCFullYear()}`
    : `${date.getUTCDate()} ${months[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
  return `${day}, ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} UTC`;
}

// The eleven checks, in the order the engine runs them, with the maximum each
// one can earn. The points add up to 100; `id` and `points` match the run in
// report/sample/netlify.com-2026-12-14.json.
const CHECKS = [
  {
    id: "robots-ai",
    points: 10,
    en: ["AI crawler access", "That GPTBot, ClaudeBot, PerplexityBot and the other named agents may fetch the site. Two points for each agent that is allowed."],
    de: ["Zugriff für KI-Crawler", "Dass GPTBot, ClaudeBot, PerplexityBot und die anderen genannten Agenten die Website abrufen dürfen. Zwei Punkte für jeden erlaubten Agenten."],
  },
  {
    id: "llms-txt",
    points: 10,
    en: ["llms.txt", "That /llms.txt is published with a title line, at least three Markdown links and real content, and that /llms-full.txt is there too."],
    de: ["llms.txt", "Dass /llms.txt veröffentlicht ist, mit Titelzeile, mindestens drei Markdown-Links und echtem Inhalt, und dass /llms-full.txt auch da ist."],
  },
  {
    id: "mcp",
    points: 6,
    en: ["MCP discovery", "That a Model Context Protocol server card answers with valid JSON and the fields a client needs to connect."],
    de: ["MCP-Erkennung", "Dass eine Serverkarte für das Model Context Protocol gültiges JSON mit den Feldern liefert, die ein Client zum Verbinden braucht."],
  },
  {
    id: "markdown-negotiation",
    points: 8,
    en: ["Markdown content negotiation", "That a request asking for text/markdown gets Markdown back, not an HTML page the agent has to parse."],
    de: ["Markdown-Aushandlung", "Dass eine Anfrage nach text/markdown Markdown zurückbekommt und keine HTML-Seite, die der Agent erst zerlegen muss."],
  },
  {
    id: "sitemap",
    points: 6,
    en: ["Sitemap presence and freshness", "That sitemap.xml answers, lists URLs, carries a recent lastmod and declares its format."],
    de: ["Sitemap vorhanden und aktuell", "Dass sitemap.xml antwortet, URLs auflistet, ein frisches lastmod trägt und sein Format angibt."],
  },
  {
    id: "structured-data",
    points: 12,
    en: ["Structured data", "That the schema.org JSON-LD parses and covers the Organization, the Offer, an FAQ and the breadcrumb."],
    de: ["Strukturierte Daten", "Dass das schema.org-JSON-LD sich lesen lässt und Organisation, Angebot, FAQ und Brotkrumen abdeckt."],
  },
  {
    id: "semantic-html",
    points: 12,
    en: ["Semantic HTML", "One H1, headings in order, real landmarks, and alt text on every image."],
    de: ["Semantisches HTML", "Genau eine H1, Überschriften in der richtigen Reihenfolge, echte Landmarks und Alt-Text auf jedem Bild."],
  },
  {
    id: "extractability",
    points: 12,
    en: ["Content extractability", "That the text, the paragraphs and the main content sit in the raw HTML and not only appear after JavaScript runs."],
    de: ["Inhalt extrahierbar", "Dass Text, Absätze und Hauptinhalt schon im rohen HTML stehen und nicht erst nach JavaScript erscheinen."],
  },
  {
    id: "answer-signals",
    points: 12,
    en: ["Answer-engine signals", "Title length, meta description, canonical, Open Graph, page language, and a Q&A block or question headings."],
    de: ["Signale für Antwortmaschinen", "Titel-Länge, Meta-Beschreibung, Canonical, Open Graph, Seitensprache und ein Frage-Antwort-Block oder Frage-Überschriften."],
  },
  {
    id: "machine-interfaces",
    points: 6,
    en: ["Machine interfaces", "An OpenAPI file, a feed that parses, a link to the API and a discovery link an agent can follow."],
    de: ["Maschinenschnittstellen", "Eine OpenAPI-Datei, ein Feed, der sich lesen lässt, ein Link zur API und ein Erkennungslink, dem ein Agent folgen kann."],
  },
  {
    id: "performance-safety",
    points: 6,
    en: ["Performance and safety basics", "HTTPS, time to first byte, page weight, compression, the security headers, and no interstitial or noindex in the way."],
    de: ["Leistung und Sicherheit", "HTTPS, Zeit bis zum ersten Byte, Seitengewicht, Kompression, die Security-Header und kein Zwischenfenster oder noindex im Weg."],
  },
];

const CHECK_TOTAL = CHECKS.reduce((sum, check) => sum + check.points, 0);

const EN = {
  lang: "en",
  path: AUDIT_PATH_EN,
  title: "An AI-readiness audit of one site: $149, in 24 hours",
  description:
    "Eleven checks on one site, a score out of 100, and a PDF report with the fixes in order. The llms.txt file and the exact robots.txt lines are written for you. $149, card payment, delivered within 24 hours of the site being reachable.",
  crumbs: "Audit",
  lead: `I run eleven checks on one site, score it out of 100, and send you a PDF report with the fixes in order. $149, paid once.`,
  buyLabel: "Buy the audit — $149",
  buySitePrefix: "Audit for",
  priceLabel: "$149",
  priceNote: "one-time, USD",
  buyNote: `One site, up to 10 pages. Card payment. The report is emailed within 24 hours of your site being reachable. <a href="${HOW_PATH_EN}/">How it works, in six steps</a>.`,
  preBuyLink: `<a href="${WHAT_YOU_GET_PATH_EN}/">See every part of the deliverable, with the real files</a>`,
  preBuyNote: "The PDF sections, the llms.txt excerpt with its byte size, the robots.txt lines and the fix order. No email needed.",
  altOffer: `<p class="buy-note">Not ready to pay? <a href="${FREE_CHECK_URL}" rel="noopener">Check one page free first</a>: a score out of 100 and one line of evidence per check, no account, no email. If you only need one page audited, that order is <strong>$80</strong> on <a href="${ORDER_ONE_PAGE_URL}" rel="noopener">Fiverr</a>: eleven checks, the evidence, the fix list, 24 hours.</p>`,
  checksHeading: "The eleven checks, and what each one proves",
  checksNote: `The points are the most a check can earn. Together they make 100. Every finding in the report names the check, its points, the raw value and the URL it came from.`,
  checksHead: ["Check", "Points", "What it proves"],
  checksCaption: (total) => `Eleven checks, ${total} points in total.`,
  sampleHeading: "The sample report: a whole run, before you pay",
  sampleText: (f) =>
    `The sample report is one complete measurement of <strong>${f.host}</strong>, a public site I do not work for. It scored <strong>${f.score} of 100</strong>, grade ${f.grade}, which is ${String(f.points).replace(".", ",")} of ${f.maxPoints} points, on ${runStamp("en")}. Eleven checks with their points, every raw value, and the ${f.fixes} fixes in the order of the report.`,
  sampleLink: "Open the sample report",
  sampleNote: "Free, no email, the same engine that runs your audit.",
  inboxHeading: "What lands in your inbox",
  inbox: [
    "<strong>A PDF report.</strong> The score, the eleven checks with their points, the raw value behind every finding, and what each finding means for your site.",
    "<strong>A written <code>llms.txt</code> file.</strong> Ready to publish. If you already have one, it comes back extended with your links, not as a template.",
    "<strong>The exact <code>robots.txt</code> lines.</strong> The ones your site needs, ready to paste.",
    "<strong>The fix list in order.</strong> The cheap points first, then the changes, each with the code or the exact edit.",
  ],
  blockHeading: "If your site blocks automated access",
  blockText: `Some sites answer a script with a 403, a JavaScript check or a login wall. I test this before the work starts. If your site blocks the audit, you are told before you pay, and the 24-hour clock starts when the site is reachable, not when you pay. If you want that answered first, write through the <a href="${SITE.contact}" rel="noopener">Fiverr message page</a> before you buy.`,
  scopeHeading: "What is out of scope",
  scope: [
    "<strong>No ranking promise.</strong> I cannot move your site up in Google or into an AI answer.",
    "<strong>No content writing.</strong> The report says what to change. The words stay yours.",
    "<strong>No placement in an AI answer.</strong> Nobody can guarantee that, and I do not sell it.",
    "<strong>No fixes applied by me.</strong> I give the exact lines and where they go. The edit is yours.",
  ],
  whoHeading: "Who does the work",
  who: `One person. I wrote these eleven checks and I measured the sample report. The run comes from the same engine; I read it, write the <code>llms.txt</code> for your site and put the fix list in order myself. There is no team and no hand-off. CodeRed Engineering is the name I publish under.`,
  metaLine: `<p class="meta">Before you pay: <a href="${HOW_PATH_EN}/">how the audit works</a>, <a href="/sample-report/">the sample report</a>, the <a href="/llms-txt-checker/">free llms.txt checker</a> and the <a href="/products/">product pages</a>.</p>`,
  otherLangLine: `<p class="meta" lang="de">Deutsch: <a href="${AUDIT_PATH_DE}/" hreflang="de" lang="de">Audit für eine Website, 149 US-Dollar, in 24 Stunden</a>. Dieselbe Seite, derselbe Zahlungslink.</p>`,
  serviceName: "AI-readiness audit of one site",
};

const DE = {
  lang: "de",
  path: AUDIT_PATH_DE,
  title: "KI-Lesbarkeit: Audit für eine Website, 149 US-Dollar, in 24 Stunden",
  description:
    "Elf Prüfungen an einer Website, eine Punktzahl von 100 und ein PDF-Bericht mit der Reihenfolge der Korrekturen. Die llms.txt und die genauen robots.txt-Zeilen werden für Sie geschrieben. 149 US-Dollar, Zahlung per Karte, innerhalb von 24 Stunden nach Erreichbarkeit der Website.",
  crumbs: "Audit",
  lead: `Ich prüfe eine Website mit elf Prüfungen, bewerte sie mit 100 Punkten und schicke Ihnen einen PDF-Bericht mit der Reihenfolge der Korrekturen. 149 US-Dollar, einmalig.`,
  buyLabel: "Das Audit kaufen — 149 US-Dollar",
  buySitePrefix: "Audit für",
  priceLabel: "149 US-Dollar",
  priceNote: "einmalig, USD",
  buyNote: `Eine Website, bis zu 10 Seiten. Zahlung per Karte. Den Bericht bekommen Sie innerhalb von 24 Stunden, sobald Ihre Website erreichbar ist. <a href="${HOW_PATH_EN}/" lang="en" hreflang="en">So funktioniert es, in sechs Schritten</a>.`,
  preBuyLink: `<a href="${WHAT_YOU_GET_PATH_DE}/">Sehen Sie jedes Stück der Leistung, mit den echten Dateien</a>`,
  preBuyNote: "Die Abschnitte des PDF, die llms.txt mit ihrer Byte-Größe, die robots.txt-Zeilen und die Reihenfolge der Korrekturen. Ohne E-Mail.",
  altOffer: `<p class="buy-note">Noch nicht bereit zu zahlen? <a href="${FREE_CHECK_URL}" rel="noopener" lang="en" hreflang="en">Prüfen Sie eine Seite zuerst kostenlos</a>: eine Punktzahl von 100 und eine Zeile Beleg pro Prüfung, ohne Konto, ohne E-Mail. Wenn Sie nur eine Seite brauchen, kostet diese Bestellung <strong>80 US-Dollar</strong> auf <a href="${ORDER_ONE_PAGE_URL}" rel="noopener">Fiverr</a>: elf Prüfungen, die Belege, die Korrekturliste, 24 Stunden.</p>`,
  checksHeading: "Die elf Prüfungen und was jede beweist",
  checksNote: `Die Punkte sind das Maximum, das eine Prüfung einbringen kann. Zusammen sind es 100. Jeder Befund im Bericht nennt die Prüfung, ihre Punkte, den Rohwert und die URL, von der er kommt.`,
  checksHead: ["Prüfung", "Punkte", "Was sie beweist"],
  checksCaption: (total) => `Elf Prüfungen, ${total} Punkte insgesamt.`,
  sampleHeading: "Das Beispiel-Audit: eine ganze Messung, vor der Zahlung",
  sampleText: (f) =>
    `Das Beispiel-Audit ist eine vollständige Messung von <strong>${f.host}</strong>, einer öffentlichen Website, für die ich nicht arbeite. Sie erreicht <strong>${f.score} von 100 Punkten</strong>, Note ${f.grade}, also ${String(f.points).replace(".", ",")} von ${f.maxPoints} Punkten, gemessen am ${runStamp("de")}. Elf Prüfungen mit ihren Punkten, jeder Rohwert und die ${f.fixes} Korrekturen in der Reihenfolge des Berichts.`,
  sampleLink: "Das Beispiel-Audit öffnen (englisch)",
  sampleNote: "Kostenlos, ohne E-Mail, dieselbe Engine wie bei Ihrem Audit.",
  inboxHeading: "Das liegt in Ihrem Postfach",
  inbox: [
    "<strong>Ein PDF-Bericht.</strong> Die Punktzahl, die elf Prüfungen mit ihren Punkten, der Rohwert hinter jedem Befund und was er für Ihre Website bedeutet.",
    "<strong>Eine fertige <code>llms.txt</code>.</strong> Zum Veröffentlichen. Wenn Sie schon eine haben, kommt sie erweitert zurück, mit Ihren Links, nicht als Vorlage.",
    "<strong>Die genauen <code>robots.txt</code>-Zeilen.</strong> Die, die Ihre Website braucht, zum Einfügen.",
    "<strong>Die Reihenfolge der Korrekturen.</strong> Die billigen Punkte zuerst, dann die Änderungen, jede mit dem Code oder der genauen Anpassung.",
  ],
  blockHeading: "Wenn Ihre Website automatische Abrufe blockiert",
  blockText: `Manche Websites antworten einem Skript mit 403, einer JavaScript-Prüfung oder einer Anmeldung. Das teste ich, bevor die Arbeit beginnt. Blockiert Ihre Website das Audit, erfahren Sie das vor der Zahlung, und die 24 Stunden beginnen, sobald die Website erreichbar ist, nicht mit der Zahlung. Wenn Sie das vorher geklärt haben möchten, schreiben Sie vor dem Kauf über die <a href="${SITE.contact}" rel="noopener">Nachrichten-Seite bei Fiverr</a>.`,
  scopeHeading: "Das ist nicht Teil des Audits",
  scope: [
    "<strong>Kein Ranking-Versprechen.</strong> Ich kann Ihre Website weder in Google noch in einer KI-Antwort nach oben bringen.",
    "<strong>Keine Texte.</strong> Der Bericht sagt, was zu ändern ist. Die Formulierungen bleiben Ihre.",
    "<strong>Keine Platzierung in einer KI-Antwort.</strong> Das kann niemand garantieren, und ich verkaufe es nicht.",
    "<strong>Keine Umsetzung durch mich.</strong> Ich liefere die genauen Zeilen und den Ort, an den sie gehören. Die Änderung machen Sie.",
  ],
  whoHeading: "Wer die Arbeit macht",
  who: `Eine Person. Ich habe diese elf Prüfungen geschrieben und das Beispiel-Audit gemessen. Die Messung kommt aus derselben Engine; ich lese sie, schreibe die <code>llms.txt</code> für Ihre Website und stelle die Reihenfolge der Korrekturen selbst zusammen. Es gibt kein Team und keine Weitergabe. CodeRed Engineering ist der Name, unter dem ich veröffentliche.`,
  metaLine: `<p class="meta">Vor der Zahlung: <a href="${HOW_PATH_EN}/" lang="en" hreflang="en">so funktioniert das Audit</a>, <a href="/sample-report/" lang="en" hreflang="en">das Beispiel-Audit</a>, <a href="/llms-txt-checker/" lang="en" hreflang="en">der kostenlose llms.txt-Checker</a> und <a href="/products/" lang="en" hreflang="en">die Produktseiten</a>.</p>`,
  otherLangLine: `<p class="meta" lang="en">English: <a href="${AUDIT_PATH_EN}/" hreflang="en" lang="en">An AI-readiness audit of one site: $149, in 24 hours</a>. Same page, same payment link.</p>`,
  serviceName: "Lesbarkeit für KI-Agenten: Audit für eine Website",
};

const COPY = { en: EN, de: DE };

export const AUDIT_TITLES = { en: EN.title, de: DE.title };

const BUY_CSS = `<style>
.buy{display:flex;flex-wrap:wrap;align-items:center;gap:1rem 1.25rem;border:1px solid var(--line);border-radius:8px;padding:1.15rem 1.2rem;background:#fff;margin:1.5rem 0 0}
.buy a{display:inline-block;font:600 1.02rem/1.2 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;text-decoration:none;padding:.8rem 1.15rem;border-radius:6px;background:var(--accent);color:#fff;border:1px solid var(--accent)}
.buy a:hover{background:#14392e}
.buy .buy-site{flex-basis:100%;margin:0;font:600 1rem/1.35 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:#2b2d33;word-break:break-all}
.buy .amount{font:700 1.5rem/1 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink)}
.buy .amount small{display:block;margin-top:.3rem;font:500 .78rem/1.4 ui-sans-serif,system-ui,sans-serif;color:var(--muted)}
.pre-buy{border:1px solid var(--accent);border-radius:8px;padding:.85rem 1rem;margin:1.4rem 0 0;background:#f3f7f5}
.pre-buy p{margin:0;font:600 1rem/1.4 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
.pre-buy p a{color:var(--accent)}
.pre-buy .pre-buy-note{margin:.3rem 0 0;font:400 .86rem/1.5 ui-sans-serif,system-ui,sans-serif;color:var(--muted);font-weight:400}
p.buy-note{margin:.75rem 0 0;font:400 .92rem/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--muted)}
.checks{width:100%;border-collapse:collapse;font:400 .92rem/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;margin:1.2rem 0 0}
.checks caption{caption-side:top;text-align:left;font:500 .8rem/1.5 ui-sans-serif,system-ui,sans-serif;color:var(--muted);padding:0 0 .5rem}
.checks th,.checks td{border:1px solid var(--line);padding:.5rem .6rem;text-align:left;vertical-align:top}
.checks thead th{background:var(--panel);font-weight:650}
.checks tbody tr:nth-child(even){background:#fafaf8}
.checks td.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.checks td.name{white-space:nowrap}
.checks code{font:.85em/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted)}
@media (max-width:560px){.checks td.name{white-space:normal}}
</style>`;

function checkRows(lang) {
  return CHECKS.map((check) => {
    const [title, proves] = check[lang];
    return `<tr>
<td class="name"><code>${check.id}</code><br>${title}</td>
<td class="num">${check.points}</td>
<td>${proves}</td>
</tr>`;
  }).join("\n");
}

function serviceJsonLd(copy, canonical) {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    "@id": `${canonical}#service`,
    name: copy.serviceName,
    description: copy.description,
    url: canonical,
    inLanguage: copy.lang,
    provider: { "@type": "Organization", name: SITE.name, url: ORIGIN },
    offers: {
      "@type": "Offer",
      price: "149",
      priceCurrency: "USD",
      url: AUDIT_STRIPE_URL,
      availability: "https://schema.org/InStock",
    },
  };
}

export function auditPage(lang, search = "") {
  const copy = COPY[lang] || EN;
  const canonical = `${ORIGIN}${copy.path}`;
  // The host from ?site=. The canonical below stays the clean page URL, so a
  // link with ?site= is not a second page to a crawler.
  const site = sanitizeSite(new URLSearchParams(String(search || "")).get("site"));
  // Stripe picks the checkout language from the browser, so a German browser
  // lands on a German card form even from the English page. The English page
  // asks for English; the German page keeps the browser default.
  const buyQuery = [];
  if (copy.lang !== "de") buyQuery.push("locale=en");
  if (site) buyQuery.push(`client_reference_id=${site}`);
  const buyHref = buyQuery.length ? `${AUDIT_STRIPE_URL}?${buyQuery.join("&")}` : AUDIT_STRIPE_URL;
  const siteLine = site ? `<p class="buy-site">${copy.buySitePrefix} ${site}</p>\n` : "";
  const alternates = [
    { hreflang: "en", href: `${ORIGIN}${AUDIT_PATH_EN}` },
    { hreflang: "de", href: `${ORIGIN}${AUDIT_PATH_DE}` },
    { hreflang: "x-default", href: `${ORIGIN}${AUDIT_PATH_EN}` },
  ];

  const content = `<p class="crumbs"><a href="${copy.lang === "de" ? "/de/" : "/"}">${copy.lang === "de" ? "Startseite" : "Home"}</a> / ${copy.crumbs}</p>
<h1>${copy.title}</h1>
<p class="lead">${copy.lead}</p>
<div class="pre-buy">
<p>${copy.preBuyLink}</p>
<p class="pre-buy-note">${copy.preBuyNote}</p>
</div>
<div class="buy">
${siteLine}<a href="${buyHref}" rel="noopener">${copy.buyLabel}</a>
<span class="amount">${copy.priceLabel}<small>${copy.priceNote}</small></span>
</div>
<p class="buy-note">${copy.buyNote}</p>
${copy.altOffer}
<h2>${copy.checksHeading}</h2>
<p>${copy.checksNote}</p>
<table class="checks">
<caption>${copy.checksCaption(CHECK_TOTAL)}</caption>
<thead><tr><th>${copy.checksHead[0]}</th><th class="num">${copy.checksHead[1]}</th><th>${copy.checksHead[2]}</th></tr></thead>
<tbody>
${checkRows(copy.lang)}
</tbody>
</table>
<h2>${copy.sampleHeading}</h2>
<p>${copy.sampleText(SAMPLE_FIGURES)}</p>
<p><a href="/sample-report/">${copy.sampleLink}</a> — ${copy.sampleNote}</p>
<h2>${copy.inboxHeading}</h2>
<ul>
${copy.inbox.map((item) => `<li>${item}</li>`).join("\n")}
</ul>
<h2>${copy.blockHeading}</h2>
<p>${copy.blockText}</p>
<h2>${copy.scopeHeading}</h2>
<ul>
${copy.scope.map((item) => `<li>${item}</li>`).join("\n")}
</ul>
<h2>${copy.whoHeading}</h2>
<p>${copy.who}</p>
${copy.metaLine}
${copy.otherLangLine}`;

  return {
    status: 200,
    type: "text/html; charset=utf-8",
    body: pageShell({
      lang: copy.lang,
      title: copy.title,
      description: copy.description,
      canonical,
      content,
      alternates,
      extraHead: BUY_CSS,
      jsonLd: serviceJsonLd(copy, canonical),
    }),
    cache: "public, max-age=300",
  };
}
