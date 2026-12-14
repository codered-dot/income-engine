// The page that shows the deliverable before the card is typed:
//
//   /what-you-get            English
//   /de/was-sie-bekommen     German
//
// Every artifact on it is real. The image is a crop of the sample PDF that
// /audit/sample.pdf serves (src/report-figure.generated.js). The llms.txt
// excerpt, its line count, its byte size and its sha256 are read from the file
// this blog serves at /llms.txt (src/llms-figures.js). The robots.txt block is
// built by the same function that answers /robots.txt (src/machine-files.js).
// Nothing here is drawn, mocked up or estimated.

import { SITE } from "./catalog.js";
import { pageShell } from "./site.js";
import { REPORT_FIGURE } from "./report-figure.generated.js";
import { LLMS_FIGURES } from "./llms-figures.js";
import { robotsTxtBody } from "./machine-files.js";

const ORIGIN = SITE.origin;

// The three links out of this page. They are written here, not imported from
// audit.js, because audit.js links this page: an import in both directions
// would leave one module reading a constant the other has not set yet. The
// content gate resolves every one of them, so a rename breaks the build.
const AUDIT_PATH_EN = "/audit";
const AUDIT_PATH_DE = "/audit/de";
const HOW_PATH_EN = "/how-it-works";

export const WHAT_YOU_GET_PATH_EN = "/what-you-get";
export const WHAT_YOU_GET_PATH_DE = "/de/was-sie-bekommen";
export const WHAT_YOU_GET_DATE = "2026-12-14";

// The figure lives at its own URL so the page and the image cache apart from
// each other. The path ends in .png, so the router's article match never sees it.
export const REPORT_FIGURE_PATH = "/what-you-get/report-page.png";

const WORD_BYTES = new Intl.NumberFormat("en-GB");

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const CSS = `<style>
.give-figure{margin:1.5rem 0 1rem;border:1px solid var(--line);background:#fff;border-radius:8px;overflow:hidden}
.give-figure img{display:block;width:100%;height:auto}
.give-figure figcaption{padding:.7rem .9rem .8rem;border-top:1px solid var(--line);font:400 .84rem/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--muted)}
.give-figure .hash{word-break:break-all;font:400 .78rem/1.5 ui-monospace,SFMono-Regular,Menlo,monospace}
.parts{font:400 .95rem/1.6 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;margin:1rem 0 0;padding-left:1.1rem}
.parts li{margin:.45rem 0}
.parts li::marker{color:var(--muted)}
.parts b{font-weight:650}
pre.give{background:var(--panel);border:1px solid var(--line);padding:.8rem .9rem;overflow:auto;font:400 .8rem/1.55 ui-monospace,SFMono-Regular,Menlo,monospace;margin:1rem 0 .5rem}
.excerpt{background:var(--panel);border:1px solid var(--line);border-left:3px solid var(--accent);padding:.7rem .9rem;margin:1rem 0 .5rem;font:400 .8rem/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;overflow:auto;white-space:pre-wrap;word-break:break-word}
.facts{display:grid;grid-template-columns:max-content 1fr;gap:.25rem 1rem;margin:1rem 0;font:400 .9rem/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
.facts dt{color:var(--muted)}
.facts dd{margin:0;word-break:break-word}
.facts code{font:.92em/1.4 ui-monospace,SFMono-Regular,Menlo,monospace}
@media (max-width:520px){.facts{grid-template-columns:1fr}.facts dt{margin-top:.4rem}}
</style>`;

const EN = {
  lang: "en",
  path: WHAT_YOU_GET_PATH_EN,
  title: "What you get for $149, piece by piece",
  description:
    "The five parts of the PDF report, a real crop of page 2, the llms.txt file with its line count and byte size, the exact robots.txt lines, and how the fix list is ordered. Every artifact is dated and checkable.",
  crumbs: "What you get",
  h1: "What you get for $149, piece by piece",
  lead: `One PDF report, one <code>llms.txt</code> file written for your site, the exact <code>robots.txt</code> lines it needs, and a fix list in order. This page shows each of those, taken from the sample run and from this site's own files. Nothing on it is a drawing of what the report might look like.`,
  partsHeading: "The PDF report, section by section",
  partsIntro: `The report is built from the run, in this order. The first page is the cover: the score out of 100, the grade, and the raw numbers of the request.`,
  parts: [
    ["What this audit is", "One paragraph on what was measured, on which date, and what the score is not."],
    ["1. The score and the date", "The points from the eleven checks, the grade, the date of the run, and the request facts: HTTP status, HTML bytes, requests, time to first byte, HTTPS."],
    ["2. The six parts and the eleven checks", "Each part with its points, each check with the points it earned and lost, the raw value behind every finding, and the smallest change that recovers the points."],
    ["3. The files", "The <code>llms.txt</code> written for your site, the <code>robots.txt</code> lines, and the fix list with the code or the exact edit for each item."],
    ["4. The re-check", "The free run within 7 days: both scores, what moved, and what did not."],
    ["5. What we could not measure", "The checks that returned nothing, the paths that timed out, and the pages that were behind a login. A gap is printed as a gap, never as a pass."],
  ],
  figureCaption: () =>
    `Page ${REPORT_FIGURE.page} of the sample PDF, cropped: parts 1 and 2. ${REPORT_FIGURE.width} × ${REPORT_FIGURE.height} px, cut from <code>${REPORT_FIGURE.pdf}</code> (${WORD_BYTES.format(REPORT_FIGURE.pdfBytes)} bytes, sha256 <span class="hash">${REPORT_FIGURE.pdfSha256}</span>), the file that <a href="/audit/sample.pdf">/audit/sample.pdf</a> serves. That PDF holds the run of 12 December 2026. <a href="/sample-report/">The sample report page</a> holds the newer run of 14 December 2026, 95 of 100, built by the same engine.`,
  llmsHeading: "The llms.txt file, written for your site",
  llmsText: `Not a template with the name swapped. The file starts from what the checks found on your site: the pages that exist, the pages the sitemap lists, and the pages a crawler is allowed to read. The lines below are this blog's own <code>llms.txt</code>, the section on the audit, unchanged.`,
  llmsFacts: (f) => [
    ["File", `<a href="${f.url}">${escapeHtml(f.path)}</a>`],
    ["Lines", String(f.lines)],
    ["Bytes", WORD_BYTES.format(f.bytes)],
    ["sha256", `<code>${f.sha256}</code>`],
    ["Measured", f.date],
    ["Reproduce", `<code>curl -s ${escapeHtml(f.url)} | wc -c</code>`],
  ],
  llmsNote: `The file lists every article and product page on this site. A buyer's file is shorter: their pages, not mine.`,
  robotsHeading: "The robots.txt lines",
  robotsText: `If an AI crawler is refused, nothing else in the report helps. So the report carries the exact lines, and they are the same lines this blog serves at <a href="/robots.txt">/robots.txt</a>: every agent named, every one allowed, and the sitemap declared.`,
  robotsNote: "Paste the block, or the part your file is missing. One agent per group: a named group is not caught by a wildcard rule.",
  orderHeading: "How the fix list is ordered",
  orderText: `By points first, by cost second. The items that recover the most points for a file copy come first, then the ones that need a template or a header change, then the ones that need a decision from you. The order is the same in the PDF and in the sample report.`,
  orderList: [
    "<strong>2 points, one file:</strong> <code>/llms-full.txt</code> next to the <code>llms.txt</code> the site already has.",
    "<strong>2 points, one block:</strong> <code>FAQPage</code> JSON-LD on a page that already shows questions and answers.",
    "<strong>1 point, one file:</strong> an OpenAPI description and a feed, linked from the page.",
    "<strong>0.5 points, one header block:</strong> HSTS, CSP, nosniff, a referrer policy and compression.",
  ],
  orderNote: `These four lines are the fix list of the run of 14 December 2026 on netlify.com, in the order the report prints them. <a href="/sample-report/">The sample report</a> shows the same list with the code for each item.`,
  notHeading: "What is not in it",
  notText: `No ranking promise, no content writing, no placement in an AI answer, and no changes made on your server. The report gives the lines and their place. The edit is yours, and the re-check tells you whether it worked.`,
  cta: `<p><a href="${AUDIT_PATH_EN}/">The audit is $149 for one site, up to ten pages</a>. Card payment, report within 24 hours of the site being reachable, and the re-check within 7 days costs nothing.</p>`,
  meta: `<p class="meta">Also: <a href="/sample-report/">the whole sample report</a>, <a href="${HOW_PATH_EN}/">how the audit works in six steps</a>, and <a href="/llms-txt-checker/">the free llms.txt checker</a>.</p>`,
  otherLang: `<p class="meta" lang="de">Deutsch: <a href="${WHAT_YOU_GET_PATH_DE}/" hreflang="de" lang="de">Was Sie für 149 US-Dollar bekommen, Stück für Stück</a>.</p>`,
};

// The German page says the same things in German. It quotes the same files, so
// the numbers cannot drift between the two pages.
const DE = {
  lang: "de",
  path: WHAT_YOU_GET_PATH_DE,
  title: "Was Sie für 149 US-Dollar bekommen, Stück für Stück",
  description:
    "Die fünf Teile des PDF-Berichts, ein echter Ausschnitt von Seite 2, die llms.txt mit Zeilenzahl und Byte-Größe, die genauen robots.txt-Zeilen und die Reihenfolge der Korrekturen. Jedes Stück ist datiert und nachprüfbar.",
  crumbs: "Was Sie bekommen",
  h1: "Was Sie für 149 US-Dollar bekommen, Stück für Stück",
  lead: `Ein PDF-Bericht, eine <code>llms.txt</code>, die für Ihre Website geschrieben wird, die genauen <code>robots.txt</code>-Zeilen und eine Reihenfolge der Korrekturen. Diese Seite zeigt jedes Stück, aus dem Beispiel-Audit und aus den Dateien dieser Website. Nichts hier ist eine Zeichnung davon, wie der Bericht aussehen könnte.`,
  partsHeading: "Der PDF-Bericht, Abschnitt für Abschnitt",
  partsIntro: `Der Bericht wird aus der Messung gebaut, in dieser Reihenfolge. Die erste Seite ist das Deckblatt: die Punktzahl von 100, die Note und die Rohwerte der Anfrage.`,
  parts: [
    ["Was dieses Audit ist", "Ein Absatz dazu, was gemessen wurde, an welchem Tag, und was die Punktzahl nicht ist."],
    ["1. Punktzahl und Datum", "Die Punkte aus den elf Prüfungen, die Note, das Datum der Messung und die Fakten der Anfrage: HTTP-Status, HTML-Bytes, Anfragen, Zeit bis zum ersten Byte, HTTPS."],
    ["2. Die sechs Teile und die elf Prüfungen", "Jeder Teil mit seinen Punkten, jede Prüfung mit den erreichten und verlorenen Punkten, der Rohwert hinter jedem Befund und die kleinste Änderung, die die Punkte zurückbringt."],
    ["3. Die Dateien", "Die <code>llms.txt</code> für Ihre Website, die <code>robots.txt</code>-Zeilen und die Reihenfolge der Korrekturen, jede mit dem Code oder der genauen Anpassung."],
    ["4. Die Nachprüfung", "Der kostenlose Lauf innerhalb von 7 Tagen: beide Punktzahlen, was sich bewegt hat und was nicht."],
    ["5. Was wir nicht messen konnten", "Die Prüfungen ohne Ergebnis, die Pfade mit Zeitüberschreitung und die Seiten hinter einer Anmeldung. Eine Lücke steht als Lücke im Bericht, nie als bestandene Prüfung."],
  ],
  figureCaption: () =>
    `Seite ${REPORT_FIGURE.page} des Beispiel-PDF, ausgeschnitten: Teil 1 und 2. ${REPORT_FIGURE.width} × ${REPORT_FIGURE.height} px, geschnitten aus <code>${REPORT_FIGURE.pdf}</code> (${WORD_BYTES.format(REPORT_FIGURE.pdfBytes)} Bytes, sha256 <span class="hash">${REPORT_FIGURE.pdfSha256}</span>), der Datei, die <a href="/audit/sample.pdf">/audit/sample.pdf</a> ausliefert. Dieses PDF enthält die Messung vom 12. Dezember 2026. <a href="/sample-report/">Die Seite des Beispiel-Audits</a> enthält die neuere Messung vom 14. Dezember 2026, 95 von 100, aus derselben Engine. Der Bericht selbst ist englisch.`,
  llmsHeading: "Die llms.txt, für Ihre Website geschrieben",
  llmsText: `Keine Vorlage mit ausgetauschtem Namen. Die Datei beginnt bei dem, was die Prüfungen auf Ihrer Website gefunden haben: die Seiten, die es gibt, die Seiten aus der Sitemap und die Seiten, die ein Crawler lesen darf. Die Zeilen unten sind der Abschnitt zum Audit aus der <code>llms.txt</code> dieses Blogs, unverändert.`,
  llmsFacts: (f) => [
    ["Datei", `<a href="${f.url}">${escapeHtml(f.path)}</a>`],
    ["Zeilen", String(f.lines)],
    ["Bytes", WORD_BYTES.format(f.bytes)],
    ["sha256", `<code>${f.sha256}</code>`],
    ["Gemessen", f.date],
    ["Nachprüfen", `<code>curl -s ${escapeHtml(f.url)} | wc -c</code>`],
  ],
  llmsNote: `Die Datei listet jeden Artikel und jede Produktseite dieser Website. Die Datei eines Käufers ist kürzer: seine Seiten, nicht meine.`,
  robotsHeading: "Die robots.txt-Zeilen",
  robotsText: `Wenn ein KI-Crawler abgewiesen wird, hilft nichts anderes im Bericht. Deshalb enthält der Bericht die genauen Zeilen, und es sind dieselben Zeilen, die dieser Blog unter <a href="/robots.txt">/robots.txt</a> ausliefert: jeder Agent genannt, jeder erlaubt, die Sitemap angegeben.`,
  robotsNote: "Den Block einfügen, oder den Teil, der in Ihrer Datei fehlt. Ein Agent pro Gruppe: eine genannte Gruppe wird nicht von einer Platzhalter-Regel erfasst.",
  orderHeading: "Wie die Reihenfolge der Korrekturen entsteht",
  orderText: `Zuerst nach Punkten, dann nach Aufwand. Vorn stehen die Punkte, die eine kopierte Datei bringt, dann die mit einer Vorlage oder einem Header, dann die, die eine Entscheidung von Ihnen brauchen. Die Reihenfolge ist im PDF und im Beispiel-Audit dieselbe.`,
  orderList: [
    "<strong>2 Punkte, eine Datei:</strong> <code>/llms-full.txt</code> neben der <code>llms.txt</code>, die die Website schon hat.",
    "<strong>2 Punkte, ein Block:</strong> <code>FAQPage</code>-JSON-LD auf einer Seite, die schon Fragen und Antworten zeigt.",
    "<strong>1 Punkt, eine Datei:</strong> eine OpenAPI-Beschreibung und ein Feed, von der Seite verlinkt.",
    "<strong>0,5 Punkte, ein Header-Block:</strong> HSTS, CSP, nosniff, eine Referrer-Regel und Kompression.",
  ],
  orderNote: `Diese vier Zeilen sind die Korrekturliste der Messung vom 14. Dezember 2026 auf netlify.com, in der Reihenfolge des Berichts. <a href="/sample-report/" lang="en" hreflang="en">Das Beispiel-Audit</a> zeigt dieselbe Liste mit dem Code zu jedem Punkt.`,
  notHeading: "Was nicht darin steht",
  notText: `Kein Ranking-Versprechen, keine Texte, keine Platzierung in einer KI-Antwort und keine Änderung auf Ihrem Server. Der Bericht liefert die Zeilen und ihren Ort. Die Änderung machen Sie, und die Nachprüfung zeigt, ob sie gewirkt hat.`,
  cta: `<p><a href="${AUDIT_PATH_DE}/">Das Audit kostet 149 US-Dollar für eine Website mit bis zu zehn Seiten</a>. Zahlung per Karte, Bericht innerhalb von 24 Stunden nach Erreichbarkeit der Website, und die Nachprüfung innerhalb von 7 Tagen kostet nichts.</p>`,
  meta: `<p class="meta">Außerdem: <a href="/sample-report/" lang="en" hreflang="en">das ganze Beispiel-Audit</a>, <a href="${HOW_PATH_EN}/" lang="en" hreflang="en">so funktioniert das Audit in sechs Schritten</a> und <a href="/llms-txt-checker/" lang="en" hreflang="en">der kostenlose llms.txt-Checker</a>.</p>`,
  otherLang: `<p class="meta" lang="en">English: <a href="${WHAT_YOU_GET_PATH_EN}/" hreflang="en" lang="en">What you get for $149, piece by piece</a>.</p>`,
};

const COPY = { en: EN, de: DE };

export const WHAT_YOU_GET_TITLES = { en: EN.title, de: DE.title };

function jsonLd(copy, canonical) {
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": `${canonical}#page`,
    name: copy.title,
    description: copy.description,
    url: canonical,
    inLanguage: copy.lang,
    isPartOf: { "@type": "WebSite", name: SITE.name, url: ORIGIN },
    about: {
      "@type": "Service",
      name: copy.lang === "de" ? "Audit für eine Website, 149 US-Dollar" : "AI-readiness audit of one site, $149",
      url: `${ORIGIN}${copy.lang === "de" ? AUDIT_PATH_DE : AUDIT_PATH_EN}`,
      offers: { "@type": "Offer", price: "149", priceCurrency: "USD" },
    },
  };
}

export function whatYouGetPage(lang) {
  const copy = COPY[lang] || EN;
  const canonical = `${ORIGIN}${copy.path}`;
  const alternates = [
    { hreflang: "en", href: `${ORIGIN}${WHAT_YOU_GET_PATH_EN}` },
    { hreflang: "de", href: `${ORIGIN}${WHAT_YOU_GET_PATH_DE}` },
    { hreflang: "x-default", href: `${ORIGIN}${WHAT_YOU_GET_PATH_EN}` },
  ];
  const facts = copy.llmsFacts(LLMS_FIGURES);
  const content = `<p class="crumbs"><a href="${copy.lang === "de" ? "/de/" : "/"}">${copy.lang === "de" ? "Startseite" : "Home"}</a> / ${copy.crumbs}</p>
<h1>${copy.h1}</h1>
<p class="lead">${copy.lead}</p>
<h2>${copy.partsHeading}</h2>
<p>${copy.partsIntro}</p>
<ul class="parts">
${copy.parts.map(([name, note]) => `<li><b>${name}</b> — ${note}</li>`).join("\n")}
</ul>
<figure class="give-figure">
<img src="${REPORT_FIGURE_PATH}" width="${REPORT_FIGURE.width}" height="${REPORT_FIGURE.height}" alt="${copy.lang === "de" ? "Ausschnitt aus Seite 2 des Beispiel-Berichts: Teil 1 und Teil 2 mit den Rohwerten jeder Prüfung" : "Crop of page 2 of the sample report: part 1 and part 2 with the raw value behind every check"}" loading="lazy" decoding="async">
<figcaption>${copy.figureCaption()}</figcaption>
</figure>
<h2>${copy.llmsHeading}</h2>
<p>${copy.llmsText}</p>
<pre class="excerpt">${escapeHtml(LLMS_FIGURES.excerpt.join("\n"))}</pre>
<dl class="facts">
${facts.map(([label, value]) => `<dt>${label}</dt><dd>${value}</dd>`).join("\n")}
</dl>
<p>${copy.llmsNote}</p>
<h2>${copy.robotsHeading}</h2>
<p>${copy.robotsText}</p>
<pre class="give"><code>${escapeHtml(robotsTxtBody(ORIGIN))}</code></pre>
<p>${copy.robotsNote}</p>
<h2>${copy.orderHeading}</h2>
<p>${copy.orderText}</p>
<ul>
${copy.orderList.map((item) => `<li>${item}</li>`).join("\n")}
</ul>
<p>${copy.orderNote}</p>
<h2>${copy.notHeading}</h2>
<p>${copy.notText}</p>
${copy.cta}
${copy.meta}
${copy.otherLang}`;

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
      extraHead: CSS,
      jsonLd: jsonLd(copy, canonical),
    }),
    cache: "public, max-age=300",
  };
}
