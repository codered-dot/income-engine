// The paid audit page: /audit and /audit/de.
//
// One page per language, one Stripe payment link, no JavaScript. The texts are
// fixed strings here on purpose: the page states a price and a deliverable, so
// nothing on it may come from data that can move. If a price, a deliverable or
// a check changes, this file changes and the page changes with it.

import { SITE } from "./catalog.js";
import { REPORT_PDF_PAGES, REPORT_PDF_PATH } from "./report-pdf.js";
import { SAMPLE_PATH } from "./sample-audit.js";
import { pageShell } from "./site.js";
import { FREE_CHECK_URL, PRICING_URL, PROOF_URL } from "./audit-cta.js";
import { leaderboardLine } from "./leaderboard.js";
import { hireBlock } from "./hire.js";

const ORIGIN = SITE.origin;

export const AUDIT_PATH_EN = "/audit";
export const AUDIT_PATH_DE = "/audit/de";
export const AUDIT_STRIPE_URL = "https://buy.stripe.com/dRm3cyb2a9skcP7dKg4ko1j";
// The day this page was written. The sitemap dates it with this value.
export const AUDIT_DATE = "2026-12-12";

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

// One live file on our own domain. It is the December 2026 report, not a
// per-site audit; the page says so in the same sentence as the link.
const PDF_URL = `${ORIGIN}${REPORT_PDF_PATH}`;

const EN = {
  lang: "en",
  path: AUDIT_PATH_EN,
  title: "An AI-readiness audit of one site for $149, in 24 hours",
  description:
    "A scored audit of one site: eleven checks in six parts, covering robots.txt access, llms.txt, agent interfaces, the sitemap, schema.org JSON-LD and the page itself. 100 points, a PDF report, and a re-check within 7 days. $149, card payment.",
  crumbs: "Audit",
  deliverablesHeading: "What you get",
  deliverablesNote: "If a site blocks automated access, you are told before you pay, and the 24-hour clock starts when the site is reachable.",
  deliverables: [
    "A scored PDF report for the site.",
    "A finished <code>llms.txt</code> for the site: written if it is missing, extended if one is already published.",
    "The exact <code>robots.txt</code> lines to add.",
    "A re-check within 7 days, with both scores.",
  ],
  measuredHeading: "What is measured",
  measuredNote: "Eleven checks in six parts, 100 points, the same checks that measured the December 2026 report. Every finding shows the URL and the raw value.",
  measured: [
    "<code>robots.txt</code> access",
    "<code>llms.txt</code>",
    "agent interfaces: MCP, markdown negotiation, machine interfaces",
    "sitemap",
    "schema.org JSON-LD",
    "the page: semantic HTML, words in the raw HTML, title and description, security headers",
  ],
  limitHeading: "What it does not do",
  limit:
    "I do not apply the fixes, write your copy, or promise a ranking or a mention in an AI answer.",
  proofHeading: "What you can check before you pay",
  proofNote: "Four links. Each one opens a file or a page that runs here today. Nothing on this list needs your email.",
  proof: [
    `<a href="${ORIGIN}/llms.txt">${ORIGIN.replace("https://", "")}/llms.txt</a>: the llms.txt this blog publishes for itself. The audit writes the same file for your site.`,
    `<a href="${ORIGIN}/llms-txt-checker/">the llms.txt checker</a>: paste your own file and the page runs the same checks in your browser, with no account.`,
    `<a href="${ORIGIN}/sample-report/">the delivered sample report</a>: netlify.com measured by this engine, eleven checks with their points, every raw value and the fix order.`,
    `<a href="${PDF_URL}">${PDF_URL.replace("https://", "")}</a>: our December 2026 report, ${REPORT_PDF_PAGES} pages, measured with the same checks.`,
    `<strong>Not shown yet:</strong> no customer report is published. The sample is the format, not a paid job.`,
  ],
  buyLabel: "Buy the audit — $149",
  sampleLabel: "See a complete sample report",
  sampleNote: "A whole audit of a real site, free, no email.",
  buySitePrefix: "Audit for",
  priceLabel: "$149",
  priceNote: "one-time, USD",
  buyNote: "One site, up to 10 pages. Card payment. The site URL is asked at checkout.",
  moreLine: (proof, pricing, scan) => `<p class="meta">Before you pay: the <a href="${ORIGIN}/sample-report/">sample report</a> shows the format, the <a href="${proof}" rel="noopener">case studies</a> show public sites measured the same way, and the <a href="${scan}" rel="noopener">free checker</a> reads one llms.txt first.</p>`,
  otherLangLine: `<p class="meta" lang="de">Deutsch: <a href="${AUDIT_PATH_DE}" hreflang="de" lang="de">Lesbarkeit für KI-Agenten: Audit für 149 US-Dollar in 24 Stunden</a>. Dieselbe Seite, derselbe Zahlungslink.</p>`,
  serviceName: "AI-readiness audit of one site",
};

const DE = {
  lang: "de",
  path: AUDIT_PATH_DE,
  title: "Lesbarkeit für KI-Agenten: Audit für 149 US-Dollar in 24 Stunden",
  description:
    "Ein bewertetes Audit für eine Website: elf Prüfungen in sechs Teilen, zu robots.txt, llms.txt, Agent-Schnittstellen, Sitemap, schema.org JSON-LD und der Seite selbst. 100 Punkte, 100 Punkte, ein PDF-Bericht und eine Nachprüfung innerhalb von 7 Tagen. 149 US-Dollar, Zahlung per Karte.",
  crumbs: "Audit",
  deliverablesHeading: "Das bekommen Sie",
  deliverablesNote: "Wenn eine Website den automatischen Abruf blockiert, erfahren Sie das vor der Zahlung, und die 24 Stunden beginnen, sobald die Website erreichbar ist.",
  deliverables: [
    "Einen bewerteten PDF-Bericht für die Website.",
    "Eine fertige <code>llms.txt</code> für die Website: geschrieben, wenn sie fehlt, ergänzt, wenn schon eine veröffentlicht ist.",
    "Die genauen <code>robots.txt</code>-Zeilen zum Einbauen.",
    "Eine Nachprüfung innerhalb von 7 Tagen, mit beiden Punktzahlen.",
  ],
  measuredHeading: "Das wird gemessen",
  measuredNote: "Elf Prüfungen in sechs Teilen, 100 Punkte, dieselben Prüfungen wie im Datenbericht vom Dezember 2026. Jeder Befund zeigt die URL und den Rohwert.",
  measured: [
    "Zugriff über <code>robots.txt</code>",
    "<code>llms.txt</code>",
    "Agent-Schnittstellen: MCP, Markdown-Aushandlung, Maschinenschnittstellen",
    "Sitemap",
    "schema.org JSON-LD",
    "die Seite selbst: semantisches HTML, Wörter im rohen HTML, Titel und Beschreibung, Security-Header",
  ],
  limitHeading: "Das macht das Audit nicht",
  limit:
    "Ich setze die Korrekturen nicht um, schreibe keine Texte für Sie und verspreche weder ein Ranking noch eine Nennung in einer KI-Antwort.",
  proofHeading: "Was Sie vor der Zahlung prüfen können",
  proofNote: "Vier Links. Jeder öffnet eine Datei oder eine Seite, die heute läuft. Nichts auf dieser Liste braucht Ihre E-Mail-Adresse.",
  proof: [
    `<a href="${ORIGIN}/llms.txt">${ORIGIN.replace("https://", "")}/llms.txt</a>: die llms.txt, die dieser Blog für sich selbst veröffentlicht. Das Audit schreibt dieselbe Datei für Ihre Website.`,
    `<a href="${ORIGIN}/llms-txt-checker/">der llms.txt-Checker</a>: fügen Sie Ihre eigene Datei ein, die Prüfungen laufen im Browser ab, ohne Konto.`,
    `<a href="${ORIGIN}/sample-report/">das vollständige Beispiel-Audit</a>: netlify.com, gemessen mit dieser Engine, elf Prüfungen mit Punkten, jeder Rohwert und die Reihenfolge der Korrekturen.`,
    `<a href="${PDF_URL}">${PDF_URL.replace("https://", "")}</a>: unser Datenbericht vom Dezember 2026, ${REPORT_PDF_PAGES} Seiten, mit denselben Prüfungen gemessen.`,
    `<strong>Noch nicht gezeigt:</strong> Es ist kein Kundenbericht veröffentlicht. Das Beispiel ist das Format, keine bezahlte Arbeit.`,
  ],
  buyLabel: "Das Audit kaufen — 149 US-Dollar",
  sampleLabel: "Ein vollständiges Beispiel-Audit ansehen (englisch)",
  sampleNote: "Ein ganzes Audit einer echten Website, kostenlos, ohne E-Mail.",
  buySitePrefix: "Audit für",
  priceLabel: "149 US-Dollar",
  priceNote: "einmalig, USD",
  buyNote: "Eine Website, bis zu 10 Seiten. Zahlung per Karte. Die Website-Adresse wird an der Kasse abgefragt.",
  moreLine: (proof, pricing, scan) => `<p class="meta">Vor der Zahlung: das <a href="${ORIGIN}/sample-report/">Beispiel-Audit</a> zeigt das Format, die <a href="${proof}" rel="noopener">Fallstudien</a> zeigen öffentliche Websites mit denselben Prüfungen, und der <a href="${scan}" rel="noopener">kostenlose Checker</a> liest zuerst eine llms.txt.</p>`,
  otherLangLine: `<p class="meta" lang="en">English: <a href="${AUDIT_PATH_EN}" hreflang="en" lang="en">An AI-readiness audit of one site for $149, in 24 hours</a>. Same page, same payment link.</p>`,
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
.buy .sample{flex-basis:100%;margin:0;font:400 .88rem/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--muted)}
.buy .sample a{display:inline;padding:0;border:0;background:none;color:var(--accent);font-family:inherit;font-size:inherit;font-weight:600;text-decoration:underline}
.buy .sample a:hover{background:none;color:#14392e}
</style>`;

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
  const buyHref = site ? `${AUDIT_STRIPE_URL}?client_reference_id=${site}` : AUDIT_STRIPE_URL;
  const siteLine = site ? `<p class="buy-site">${copy.buySitePrefix} ${site}</p>\n` : "";
  const alternates = [
    { hreflang: "en", href: `${ORIGIN}${AUDIT_PATH_EN}` },
    { hreflang: "de", href: `${ORIGIN}${AUDIT_PATH_DE}` },
    { hreflang: "x-default", href: `${ORIGIN}${AUDIT_PATH_EN}` },
  ];

  const content = `<p class="crumbs"><a href="${copy.lang === "de" ? "/de/" : "/"}">${copy.lang === "de" ? "Startseite" : "Home"}</a> / ${copy.crumbs}</p>
<h1>${copy.title}</h1>
<h2>${copy.deliverablesHeading}</h2>
${copy.deliverablesNote ? `<p>${copy.deliverablesNote}</p>` : ""}
<ul>
${copy.deliverables.map((item) => `<li>${item}</li>`).join("\n")}
</ul>
<h2>${copy.measuredHeading}</h2>
<p>${copy.measuredNote}</p>
<ul>
${copy.measured.map((item) => `<li>${item}</li>`).join("\n")}
</ul>
${hireBlock(copy.lang, "audit")}
<h2>${copy.limitHeading}</h2>
<p>${copy.limit}</p>
<h2>${copy.proofHeading}</h2>
<p>${copy.proofNote}</p>
<ul>
${copy.proof.map((item) => `<li>${item}</li>`).join("\n")}
</ul>
${leaderboardLine(copy.lang)}
${copy.moreLine(PROOF_URL[copy.lang], PRICING_URL[copy.lang], FREE_CHECK_URL[copy.lang])}
<div class="buy">
${siteLine}<a href="${buyHref}" rel="noopener">${copy.buyLabel}</a>
<span class="amount">${copy.priceLabel}<small>${copy.priceNote}</small></span>
<p class="sample"><a href="${SAMPLE_PATH}">${copy.sampleLabel}</a> — ${copy.sampleNote}</p>
</div>
<p>${copy.buyNote}</p>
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
