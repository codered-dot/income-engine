// The way from a blog page to the offer page: https://hire.codered-engine.workers.dev/
//
// One short block per page, placed after the section that discusses the
// problem the offer solves. Two or three sentences in the page's own language,
// then one link with descriptive anchor text.
//
// What the block may say is fixed by the hire page itself, read on
// 2026-12-13: one site up to ten pages, eleven checks, a score out of 100, the
// evidence behind every finding, a fix list in order, $149 once, report within
// 24 hours, public pages only. No testimonial, no ranking promise, no traffic
// number. If the hire page changes, this file changes with it.
//
// The spreadsheet repair ($99, one file, 24 hours) belongs on a page about
// spreadsheets or Apps Script. This blog has no such page, so no page gets
// that block: see HIRE_REPAIR_NOTE below.

export const HIRE = {
  en: "https://hire.codered-engine.workers.dev/",
  de: "https://hire.codered-engine.workers.dev/de/",
};

// The anchor text per language. Descriptive, no "click here", no exclamation
// mark, no promise the page cannot support.
const ANCHOR = {
  en: "The AI readiness audit for one site, $149",
  de: "Das Audit zur KI-Lesbarkeit für eine Website, 149 US-Dollar",
};

const COPY = {
  en: {
    // Articles, topic pages, the home pages, the hubs: the page explains a
    // problem that a measured audit answers.
    page:
      "If the question on this page is your own site, the AI readiness audit answers it with a measurement: eleven checks on up to ten pages, a score out of 100, the evidence behind every finding and a fix list in the order to work through it. It costs $149 once, the report arrives within 24 hours, and every check reads a public page, so no login changes hands.",
    // Case studies: public sites, measured. The same offer, one step over.
    case:
      "These sites are public, and none of them is a customer. The same audit can run on a site you own: eleven checks on up to ten pages, a score out of 100, the evidence behind every finding and a fix list in the order to work through it, within 24 hours for $149. Every check reads a public page, so you hand over no login.",
    // The reports and the digest: measurement of public sites, at scale.
    report:
      "This report measures public sites with our engine. The paid audit points that measurement at one site you own: eleven checks, a score out of 100, the evidence behind every finding and a fix list in the order to work through it, within 24 hours for $149.",
    // The audit page and the sample report: the reader is already at the offer.
    audit:
      "This page describes the audit. The order, the payment and the delivery are on the offer page, at the same fixed price: $149 for one site of up to ten pages, with the report within 24 hours and a re-check within 7 days.",
    sample:
      "This sample is a public site we do not work for. For your own site the same report covers up to ten pages and arrives within 24 hours: eleven checks, a score out of 100, the evidence behind every finding and a fix list, for $149 once.",
  },
  de: {
    page:
      "Wenn es auf dieser Seite um Ihre eigene Website geht, beantwortet das Audit zur KI-Lesbarkeit die Frage mit einer Messung: elf Prüfungen auf bis zu zehn Seiten, eine Punktzahl von 100, der Beleg zu jedem Befund und eine Korrekturliste in der Reihenfolge der Arbeit. Es kostet einmalig 149 US-Dollar, der Bericht kommt innerhalb von 24 Stunden, und jede Prüfung liest eine öffentliche Seite; Sie geben also keine Zugangsdaten heraus.",
    case:
      "Diese Websites sind öffentlich, und keine davon ist ein Kunde. Dasselbe Audit lässt sich auf einer Website ausführen, die Ihnen gehört: elf Prüfungen auf bis zu zehn Seiten, eine Punktzahl von 100, der Beleg zu jedem Befund und eine Korrekturliste in der Reihenfolge der Arbeit, innerhalb von 24 Stunden für 149 US-Dollar. Geprüft werden nur öffentliche Seiten; Sie geben also keine Zugangsdaten heraus.",
    report:
      "Dieser Bericht misst öffentliche Websites mit unserer Engine. Das bezahlte Audit richtet dieselbe Messung auf eine Website, die Ihnen gehört: elf Prüfungen, eine Punktzahl von 100, der Beleg zu jedem Befund und eine Korrekturliste in der Reihenfolge der Arbeit, innerhalb von 24 Stunden für 149 US-Dollar.",
    audit:
      "Diese Seite beschreibt das Audit. Bestellung, Zahlung und Lieferung stehen auf der Angebotsseite, zum selben Festpreis: 149 US-Dollar für eine Website mit bis zu zehn Seiten, Bericht innerhalb von 24 Stunden und Nachprüfung innerhalb von 7 Tagen.",
    sample: "",
  },
};

// The German sample-report page does not exist; keep the fallback honest.
const SAMPLE_FALLBACK_DE = COPY.de.audit;

/**
 * One block: the offer that fits the page, in the page's language.
 * `variant` is "page" (default), "case", "report", "audit" or "sample".
 */
export function hireBlock(lang = "en", variant = "page") {
  const language = lang === "de" ? "de" : "en";
  const copy = COPY[language];
  let text = copy[variant] || copy.page;
  if (!text && language === "de") text = SAMPLE_FALLBACK_DE;
  if (!text) return "";
  const href = HIRE[language] || HIRE.en;
  return `<section class="hire-block" data-offer="audit">
<p>${text}</p>
<p class="hire-more"><a class="hire-link" href="${href}" rel="noopener">${ANCHOR[language]}</a></p>
</section>`;
}

// Kept as a note for the next person: the $99 spreadsheet and Apps Script
// repair on the hire page has no matching page here. The only mention of a
// spreadsheet in the whole blog is one sentence in the JSON-LD article about
// generating markup from the wrong source, and that page is not about fixing a
// file. A block there would be an unrelated sales line, so none is written.
export const HIRE_REPAIR_NOTE =
  "No blog page is about spreadsheets or Apps Script, so the $99 repair offer has no block here.";
