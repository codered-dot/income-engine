// The way out of every page that talks about audits, AI readiness or llms.txt.
//
// Three destinations, all live on our other Workers:
//   hire      the offer page: the €149 audit, the payment, the delivery
//   /pricing  what the report holds and when it arrives
//   /proof    three dated checks of public sites, the evidence behind the audit
//   /scan     the free self-check for a reader who is not ready to pay
//
// The copy names only what those pages already state: one site, up to ten
// pages, eleven checks, $149 once, written by hand, report within 24 hours. No
// customer, no traffic number, no ranking promise. Static HTML on purpose, so
// nothing here can move when data moves. This block is the last thing on every
// article, so it is the one place the offer is made.

export const AUDIT_API_ORIGIN = "https://audit-api.codered-engine.workers.dev";
export const PRICING_URL = { en: `${AUDIT_API_ORIGIN}/pricing`, de: `${AUDIT_API_ORIGIN}/pricing/de` };
export const PROOF_URL = { en: `${AUDIT_API_ORIGIN}/proof`, de: `${AUDIT_API_ORIGIN}/proof/de` };
export const FREE_CHECK_URL = {
  en: "https://tools.codered-engine.workers.dev/scan",
  de: "https://tools.codered-engine.workers.dev/de/scan",
};
export const HIRE_URL = {
  en: "https://codered-dot.github.io/income-engine/hire/",
  de: "https://codered-dot.github.io/income-engine/hire/de/",
};

const COPY = {
  en: {
    heading: "The scored AI-search audit",
    offer:
      "One site, up to ten pages: eleven checks in six parts, a score out of 100, the evidence behind every finding and a fix list in the order to work through. Written by hand, one payment, the report within 24 hours.",
    cta: "Get the audit — €149",
    more: (proof, pricing, scan) =>
      `The price and what the report holds: <a href="${pricing}" rel="noopener">audit-api.codered-engine.workers.dev/pricing</a>. Three dated checks of public sites: <a href="${proof}" rel="noopener">the proof page</a>. Not ready to pay? <a href="${scan}" rel="noopener">The free self-check</a> reads one page and names each check.`,
  },
  de: {
    heading: "Das bewertete Audit zur KI-Suche",
    offer:
      "Eine Website, bis zu zehn Seiten: elf Prüfungen in sechs Teilen, eine Punktzahl von 100, der Beleg zu jedem Befund und eine Korrekturliste in der Reihenfolge der Arbeit. Von Hand geschrieben, eine Zahlung, der Bericht innerhalb von 24 Stunden.",
    cta: "Das Audit holen — 149 €",
    more: (proof, pricing, scan) =>
      `Der Preis und der Inhalt des Berichts: <a href="${pricing}" rel="noopener">audit-api.codered-engine.workers.dev/pricing/de</a>. Drei datierte Prüfungen öffentlicher Websites: <a href="${proof}" rel="noopener">die Belegseite</a>. Sie wollen noch nicht zahlen? <a href="${scan}" rel="noopener">Der kostenlose Scan</a> liest eine Seite und nennt jede Prüfung.`,
  },
};

/**
 * The block itself. `lang` picks the German door for a German page; the
 * English one is the default so a caller cannot publish a mixed page.
 */
export function auditCta(lang = "en") {
  const copy = COPY[lang] || COPY.en;
  const proof = PROOF_URL[lang] || PROOF_URL.en;
  const pricing = PRICING_URL[lang] || PRICING_URL.en;
  const scan = FREE_CHECK_URL[lang] || FREE_CHECK_URL.en;
  const hire = HIRE_URL[lang] || HIRE_URL.en;
  return `<aside class="audit-cta" aria-labelledby="audit-cta-heading">
<h2 id="audit-cta-heading">${copy.heading}</h2>
<p>${copy.offer}</p>
<p class="audit-cta-links"><a class="audit-cta-buy" href="${hire}" rel="noopener">${copy.cta}</a></p>
<p class="audit-cta-free">${copy.more(proof, pricing, scan)}</p>
</aside>`;
}

// One sentence inside the article body, before the how-to section, for the
// posts that do not already link the offer in their own words. The link is
// internal: the offer page on this blog, not the hire page, so the reader stays
// on one host until they decide.
const BODY = {
  en: `<p class="body-offer">If you would rather have one site measured than read about it: <a href="${HIRE_URL.en}">the scored AI-search audit, €149, within 24 hours</a>.</p>`,
  de: `<p class="body-offer">Wenn Sie lieber eine Website messen lassen statt lesen: <a href="${HIRE_URL.de}">das bewertete Audit, 149 €, innerhalb von 24 Stunden</a>.</p>`,
};

export function bodyOffer(lang = "en") {
  return BODY[lang] || BODY.en;
}

// True when the Markdown already sends the reader to the offer, either on the
// hire page or on /audit. Such a post gets no second body link: one per post.
export function markdownLinksOffer(markdown) {
  return /https:\/\/hire\.codered-engine\.workers\.dev|https:\/\/codered-dot\.github\.io\/income-engine\/hire\/|\]\(\/audit(?:\/de)?\/?\)/.test(String(markdown || ""));
}
