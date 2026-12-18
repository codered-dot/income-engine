// Conversion pass for /hire/ and /tools/.
//
// The source snapshots are the design baseline. This module runs after
// build-base and buildToolPages have written public/hire/index.html and
// public/tools/index.html, and applies the same offers, above-fold next step,
// and final-origin structured data on every build.
//
// The live /hire/ page sells three Stripe audit tiers: €149, €299 and €499.
// There is no Stripe link for hourly work. The €95/hour offer is therefore a
// clearly scoped implementation-help offer booked by email, with no invented
// payment URL.

import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const OFFERS = Object.freeze({
  small: Object.freeze({
    key: "small",
    name: "GEO Audit Small — up to 10 pages",
    price: 149,
    priceText: "€149",
    delivery: "24-hour delivery",
    url: "https://buy.stripe.com/7sY5kGdaigUM4iBcGc4ko1l",
    shortDescription: "AI-readiness / GEO audit of one public site, up to 10 pages. Scored PDF report, finished llms.txt, exact robots.txt lines and an ordered fix list. One-time payment, delivered within 24 hours. No ranking or AI-citation promise.",
  }),
  middle: Object.freeze({
    key: "middle",
    name: "GEO Audit Middle — priority fixes + re-check",
    price: 299,
    priceText: "€299",
    delivery: "3-day delivery",
    url: "https://buy.stripe.com/fZuaF0fiqfQI9CVbC84ko1k",
    shortDescription: "The Small audit plus the priority fixes from the report and a re-check of the changed pages. Delivered within 3 days.",
  }),
  high: Object.freeze({
    key: "high",
    name: "GEO Audit High — fixes + 30-day monitoring",
    price: 499,
    priceText: "€499",
    delivery: "5-day delivery",
    url: "https://buy.stripe.com/fZuaF0c6e4802at8pW4ko1m",
    shortDescription: "The Small audit, the fixes and 30 days of monitoring with a re-check of the key pages. Delivered within 5 days.",
  }),
  hourly: Object.freeze({
    key: "hourly",
    name: "Hourly implementation help",
    price: 95,
    priceText: "€95/hour",
    url: "mailto:codered.engine@gmail.com?subject=Hourly%20AI%20readiness%20help%20%E2%82%AC95",
    shortDescription: "I apply the fixes from your audit or check: robots.txt groups, llms.txt, JSON-LD, sitemap and the HTML edits they need. One hour minimum; scope and hours are agreed by email before the first hour.",
  }),
});

export const STRIPE_URLS = [
  OFFERS.small.url,
  OFFERS.middle.url,
  OFFERS.high.url,
];

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function serviceSchema(origin) {
  const page = `${origin}/hire/`;
  const orgId = `${origin}/hire/#org`;
  const auditId = `${origin}/hire/#ai-readiness-audit`;
  const offer = (tier) => ({
    "@type": "Offer",
    name: tier.name,
    description: tier.shortDescription,
    price: String(tier.price),
    priceCurrency: "EUR",
    availability: "https://schema.org/InStock",
    url: tier.url,
  });
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": orgId,
        name: "CodeRed Engine",
        url: `${origin}/`,
        email: "codered.engine@gmail.com",
        description: "One person in Germany who measures what an AI agent and a search crawler can read on a public website, writes the report and signs it.",
        sameAs: ["https://github.com/codered-dot", "https://contra.com/codered_engine_7q5hznkb"],
      },
      {
        "@type": "WebSite",
        "@id": `${origin}/#website`,
        name: "CodeRed Engine",
        url: `${origin}/`,
        inLanguage: ["en", "de"],
        publisher: { "@id": orgId },
      },
      {
        "@type": "WebPage",
        "@id": `${page}#webpage`,
        url: page,
        name: "AI-readiness audit for one site — €149 in 24 hours | CodeRed Engine",
        description: "Fixed-price GEO audit tiers in euro: €149 Small (24 hours), €299 Middle (3 days), €499 High (5 days). Eleven checks, scored PDF report, exact files and a re-check. Hourly implementation help at €95/hour.",
        inLanguage: "en",
        isPartOf: { "@id": `${origin}/#website` },
        about: { "@id": auditId },
        breadcrumb: { "@id": `${page}#breadcrumb` },
      },
      {
        "@type": "Service",
        "@id": auditId,
        name: "GEO audit and AI-readiness audit",
        serviceType: "AI readiness audit",
        description: "Eleven checks on public pages, a score out of 100, raw evidence, finished llms.txt and robots.txt lines, and an ordered fix list by email. Three fixed-price tiers plus optional hourly implementation help.",
        provider: { "@id": orgId },
        areaServed: "Worldwide",
        url: page,
        offers: [
          offer(OFFERS.small),
          offer(OFFERS.middle),
          offer(OFFERS.high),
          {
            "@type": "Offer",
            name: OFFERS.hourly.name,
            description: OFFERS.hourly.shortDescription,
            price: "95",
            priceCurrency: "EUR",
            availability: "https://schema.org/InStock",
            url: `${page}#hourly`,
            priceSpecification: {
              "@type": "UnitPriceSpecification",
              price: "95",
              priceCurrency: "EUR",
              unitCode: "HUR",
              referenceQuantity: { "@type": "QuantitativeValue", value: 1, unitCode: "HUR" },
            },
          },
        ],
      },
      {
        "@type": "Service",
        "@id": `${page}#spreadsheet-repair`,
        name: "Spreadsheet and Apps Script repair",
        serviceType: "Spreadsheet repair",
        description: "I fix one broken spreadsheet or Apps Script automation, or make one small change, and send it back with the cause in plain words. Ordered and paid on Contra.",
        provider: { "@id": orgId },
        areaServed: "Worldwide",
        offers: {
          "@type": "Offer",
          name: "Spreadsheet and Apps Script repair",
          price: "99",
          priceCurrency: "USD",
          availability: "https://schema.org/InStock",
          url: "https://contra.com/s/goOBMEYO-spreadsheet-and-apps-script-repair-in-24-hours",
        },
      },
      {
        "@type": "Service",
        "@id": `${page}#audit-retainer`,
        name: "AI readiness audit retainer",
        serviceType: "AI readiness audit retainer",
        description: "Five audits a month with a scored report per site, a rescan each following month, priority on fixes and one monthly invoice. Agreed by email first; cancel any month.",
        provider: { "@id": orgId },
        areaServed: "Worldwide",
        offers: {
          "@type": "Offer",
          name: "Audit retainer, five sites a month",
          price: "390",
          priceCurrency: "USD",
          availability: "https://schema.org/InStock",
          url: "mailto:codered.engine@gmail.com?subject=Agency%20retainer%20%E2%80%94%20%24390%20a%20month",
        },
      },
      {
        "@type": "FAQPage",
        "@id": `${page}#faq`,
        mainEntity: [
          ["Can you audit any website?", "Any public website, yes. I need only a URL. You do not need to give me login access or install anything."],
          ["How fast is the audit?", "The Small audit is delivered within 24 hours of payment and your URL. Middle includes priority fixes and a re-check within 3 days. High includes the fixes, 30 days of monitoring and a re-check within 5 days."],
          ["What do I actually get?", "A scored PDF report by email, the raw evidence behind each check, a finished llms.txt file, exact lines for robots.txt and an ordered fix list. Small includes one re-check within 7 days. Middle adds the priority fixes and a re-check of the changed pages."],
          ["How do I send my site URL?", "Stripe asks for your email and card only. After payment, email the URL to codered.engine@gmail.com. The delivery time starts when the payment lands and the URL is received."],
          ["Do you guarantee AI citations or traffic?", "No. No one can guarantee a citation in ChatGPT, Perplexity or Google AI Overviews. I can show what your site exposes to crawlers and what is broken, and fix the technical gaps."],
          ["What if you find nothing to fix?", "I still deliver the report and files. If a check cannot run on your site, I say so in the report and tell you what I could not verify."],
        ].map(([question, answer]) => ({
          "@type": "Question",
          name: question,
          acceptedAnswer: { "@type": "Answer", text: answer },
        })),
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${page}#breadcrumb`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${origin}/` },
          { "@type": "ListItem", position: 2, name: "Hire", item: page },
        ],
      },
    ],
  };
}


const DATA_API = "https://data.codered-engine.workers.dev/pricing";
const DATA_MONTHLY = "https://buy.stripe.com/bJe5kGgmuawo9CV6hO4ko1d";
const DATA_YEARLY = "https://buy.stripe.com/7sYfZk4DM33W8yR8pW4ko1e";

// The home page is the blog index. A stranger who lands there sees articles and
// the audit aside at the bottom; the two paid services, the Data API Pro plans
// and MandateScope were not reachable from it. This band sits directly below
// the hero and names every price and link without a click of guesswork.
export const HOME_OFFERS = Object.freeze({
  en: Object.freeze({
    eyebrow: "Start here",
    heading: "Check your site free. Pay when you want the work done.",
    lead: "Free tools, two paid services and one open standard from CodeRed Engine. Every price and link is on this page; the free check needs no account.",
    cards: [
      {
        title: "Free five-check test",
        text: "llms.txt, robots.txt, security headers, JSON-LD and the sitemap in your browser. No signup, no email.",
        links: [{ href: "tools/check/", label: "Run the free check" }],
      },
      {
        title: "AI-readiness audit — €149, €299 or €499",
        text: "Eleven checks on up to ten pages, a scored PDF report, a finished llms.txt and exact robots.txt lines. Small is delivered in 24 hours.",
        links: [{ href: "hire/", label: "Compare the three audit tiers" }],
      },
      {
        title: "Data API Pro — $19/month or $190/year",
        text: "The AI Readiness Index as JSON: 10,000 calls a month, 25 domains per compare and full change history.",
        links: [
          { href: DATA_API, label: "Plans and pricing" },
          { href: DATA_MONTHLY, label: "Buy monthly" },
          { href: DATA_YEARLY, label: "Buy yearly" },
        ],
      },
      {
        title: "MandateScope — open standard",
        text: "Prove what a human allowed when an AI agent buys. Deterministic verdicts for AI-agent purchase disputes. MIT.",
        links: [
          { href: "mandatescope/", label: "MandateScope" },
          { href: "mandatescope/ai-agent-purchase-dispute/", label: "Who pays when an agent buys wrong?" },
        ],
      },
    ],
  }),
  de: Object.freeze({
    eyebrow: "Erste Schritte",
    heading: "Website kostenlos prüfen. Bezahlen, wenn Sie die Arbeit abgeben wollen.",
    lead: "Kostenlose Werkzeuge, zwei bezahlte Angebote und ein offener Standard von CodeRed Engine. Alle Preise und Links stehen hier; die kostenlose Prüfung braucht kein Konto.",
    cards: [
      {
        title: "Kostenlos: Fünf-Punkte-Test",
        text: "llms.txt, robots.txt, Security-Header, JSON-LD und Sitemap in Ihrem Browser. Ohne Anmeldung, ohne E-Mail.",
        links: [{ href: "../tools/check/", label: "Kostenlose Prüfung starten (auf Englisch)" }],
      },
      {
        title: "Audit zur KI-Lesbarkeit — 149 €, 299 € oder 499 €",
        text: "Elf Prüfungen an bis zu zehn Seiten, bewerteter PDF-Bericht, fertige llms.txt und genaue robots.txt-Zeilen. Small kommt in 24 Stunden.",
        links: [{ href: "../hire/de/", label: "Die drei Audit-Stufen vergleichen" }],
      },
      {
        title: "Data API Pro — 19 US-Dollar pro Monat oder 190 US-Dollar pro Jahr",
        text: "Der AI Readiness Index als JSON: 10.000 Aufrufe pro Monat, 25 Domains pro Vergleich und der volle Änderungsverlauf.",
        links: [
          { href: DATA_API, label: "Tarife und Preise" },
          { href: DATA_MONTHLY, label: "Monatlich kaufen" },
          { href: DATA_YEARLY, label: "Jährlich kaufen" },
        ],
      },
      {
        title: "MandateScope — offener Standard",
        text: "Belegen Sie, was ein Mensch erlaubt hat, wenn ein KI-Agent kauft. Deterministische Urteile für Kaufstreitigkeiten. MIT, auf Englisch.",
        links: [
          { href: "../mandatescope/", label: "MandateScope" },
          { href: "../mandatescope/ai-agent-purchase-dispute/", label: "Wer zahlt, wenn ein Agent falsch kauft?" },
        ],
      },
    ],
  }),
});

function renderHomeBand(lang) {
  const c = HOME_OFFERS[lang === "de" ? "de" : "en"];
  const cards = c.cards
    .map(
      (card) =>
        `<li style="border:1px solid var(--line);border-radius:8px;padding:.8rem .9rem;background:#fafafa">` +
        `<strong style="display:block;font-size:.96rem;line-height:1.3">${escapeHtml(card.title)}</strong>` +
        `<span style="display:block;color:var(--muted);font-size:.88rem;line-height:1.45;margin:.25rem 0 .5rem">${escapeHtml(card.text)}</span>` +
        `<span style="font-size:.9rem">${card.links.map((l) => `<a href="${escapeHtml(l.href)}" style="font-weight:600">${escapeHtml(l.label)}</a>`).join(" · ")}</span>` +
        `</li>`,
    )
    .join("\n");
  return `<section class="start-band" id="start-here" data-start-band aria-labelledby="start-band-heading" style="margin:1.9rem 0 0;padding:1.1rem 1.15rem 1.15rem;border:1px solid var(--line);border-radius:10px;background:#fff;font:400 .95rem/1.55 ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif">
<p style="margin:0 0 .3rem;font:700 .72rem/1 ui-sans-serif,system-ui,sans-serif;letter-spacing:.09em;text-transform:uppercase;color:var(--accent)">${c.eyebrow}</p>
<h2 id="start-band-heading" style="margin:0 0 .35rem;font:650 1.2rem/1.3 ui-sans-serif,system-ui,sans-serif">${escapeHtml(c.heading)}</h2>
<p style="margin:0 0 .8rem;color:var(--muted);max-width:48rem">${escapeHtml(c.lead)}</p>
<ul style="list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(15rem,1fr));gap:.7rem">
${cards}
</ul>
</section>
`;
}

function patchHome(html, origin, lang) {
  if (html.includes("data-start-band")) return html;
  const band = renderHomeBand(lang);
  const at = html.indexOf('<section class="block">');
  if (at === -1) return html;
  return html.slice(0, at) + band + html.slice(at);
}

function patchHire(html, origin) {
  const page = `${origin}/hire/`;

  // Canonical and social URLs always point at the live GitHub Pages origin.
  html = html.replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${page}">`);
  html = html.replace(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${page}">`);

  const schema = JSON.stringify(serviceSchema(origin), null, 2).replace(/</g, "\\u003c");
  const injected = `<script type="application/ld+json" data-conversion-schema>\n${schema}\n  </script>`;
  const scriptRe = /<script type="application\/ld\+json">[\s\S]*?<\/script>/;
  if (scriptRe.test(html)) html = html.replace(scriptRe, injected);
  else html = html.replace("</head>", `  ${injected}\n</head>`);

  return html;
}

function patchTools(html, origin) {
  const middle = OFFERS.middle;
  const hourly = OFFERS.hourly;
  const small = OFFERS.small;
  const high = OFFERS.high;

  const aboveFold = `<section class="card" data-conversion-next-step style="margin:16px 0 8px;padding:16px 18px;border:1px solid var(--line);border-radius:14px;background:var(--panel)">
      <p class="eyebrow" style="margin:0 0 4px">Next step</p>
      <p style="margin:0 0 10px;font-size:17px"><strong>Run the free five-check test on your site.</strong> It takes about two seconds, needs no account, and runs in your browser.</p>
      <p style="margin:0 0 10px"><a class="btn" href="#quick-check">Run the free 5-check now</a></p>
      <p class="small" style="margin:0;color:var(--muted)">Paid options: <a href="#offers"><strong>GEO Audit Middle — €299</strong></a> (11-check audit + priority fixes + re-check, 3-day delivery) · <a href="#offers"><strong>Hourly implementation help — €95/hour</strong></a> (fixes applied; one-hour minimum) · <a href="${origin}/hire/#tiers">all audit tiers €149 / €299 / €499</a> · <a href="${DATA_API}"><strong>Data API Pro — $19/month</strong></a>.</p>
    </section>`;

  const paidNote = /<p class="paid-audit-note"[\s\S]*?<\/p>/;
  if (paidNote.test(html)) {
    html = html.replace(paidNote, aboveFold);
  } else if (!html.includes("data-conversion-next-step")) {
    html = html.replace(/(<\/p>\s*<\/div>\s*<\/section>)/, `${aboveFold}\n$1`);
  }

  html = html.replace(/<h2>One check for all five<\/h2>/, '<h2 id="quick-check">One check for all five</h2>');

  if (!html.includes('id="offers"')) {
    const offersSection = `  <section class="card" id="offers" style="margin:34px 0">
    <p class="eyebrow" style="margin:0 0 4px">Paid options</p>
    <h2 style="margin:0 0 10px;font-size:21px">Have the audit or the fixes done for you</h2>
    <p style="margin:0 0 14px;max-width:68ch">The free tools stay free. These are the fixed-price ways to get the work done.</p>
    <div class="grid two" style="margin-top:12px">
      <article class="card" style="background:var(--panel2)">
        <h3>GEO Audit Middle — €299</h3>
        <p style="margin:6px 0 0">The 11-check audit plus the priority fixes from the report and a re-check of the changed pages. Delivered in 3 days.</p>
        <p style="margin:12px 0 0"><a class="btn small" href="${middle.url}">Pay €299 — GEO Audit Middle</a></p>
      </article>
      <article class="card" style="background:var(--panel2)" id="hourly">
        <h3>Hourly implementation help — €95/hour</h3>
        <p style="margin:6px 0 0">I apply the fixes from your audit or check: robots.txt, llms.txt, JSON-LD, sitemap and HTML edits. One hour minimum; scope agreed by email before the first hour.</p>
        <p style="margin:12px 0 0"><a class="btn secondary small" href="${escapeHtml(hourly.url)}">Email to book — €95/hour</a></p>
      </article>
      <article class="card" style="background:var(--panel2)">
        <h3>GEO Audit Small — €149</h3>
        <p style="margin:6px 0 0">One public site, up to 10 pages: scored PDF report, finished llms.txt, exact robots.txt lines and an ordered fix list. Delivered in 24 hours.</p>
        <p style="margin:12px 0 0"><a class="btn secondary small" href="${small.url}">Pay €149 — GEO Audit Small</a></p>
      </article>
      <article class="card" style="background:var(--panel2)">
        <h3>GEO Audit High — €499</h3>
        <p style="margin:6px 0 0">The audit, the fixes and 30 days of monitoring with a re-check of the key pages. Delivered in 5 days.</p>
        <p style="margin:12px 0 0"><a class="btn secondary small" href="${high.url}">Pay €499 — GEO Audit High</a></p>
      </article>
    </div>
    <p class="small muted" style="margin:14px 0 0">All three audit tiers and the hourly offer are also on the <a href="${origin}/hire/">audit page</a>.</p>
    <p class="small muted" style="margin:8px 0 0" data-developer-offers>For developers: <a href="${DATA_API}"><strong>Codered Data API Pro — $19/month or $190/year</strong></a> (JSON index, 10,000 calls a month, full history). Open standard: <a href="${origin}/mandatescope/"><strong>MandateScope</strong></a> and <a href="${origin}/mandatescope/ai-agent-purchase-dispute/">who pays when an AI agent buys the wrong thing?</a></p>
  </section>

`;
    // Use a function so dollar amounts such as $19 and $190 in offersSection
    // are not read as $1 replacement patterns.
    html = html.replace(/(<section class="card" id="next-step")/, () => `${offersSection}$1`);
  }

  return html;
}

export async function applyConversion({ outDir, origin }) {
  const hirePath = join(outDir, "hire/index.html");
  const toolsPath = join(outDir, "tools/index.html");
  const hire = patchHire(await readFile(hirePath, "utf8"), origin);
  const tools = patchTools(await readFile(toolsPath, "utf8"), origin);
  await writeFile(hirePath, hire);
  await writeFile(toolsPath, tools);
  const homePaths = [];
  for (const [rel, lang] of [["index.html", "en"], ["de/index.html", "de"]]) {
    const file = join(outDir, rel);
    if (!existsSync(file)) continue;
    const html = await readFile(file, "utf8");
    await writeFile(file, patchHome(html, origin, lang));
    homePaths.push(file);
  }
  return { hirePath, toolsPath, homePaths };
}
