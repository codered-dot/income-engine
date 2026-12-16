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
    shortDescription: "One public site, up to ten pages: scored PDF report, finished llms.txt, exact robots.txt lines and an ordered fix list.",
  }),
  middle: Object.freeze({
    key: "middle",
    name: "GEO Audit Middle — priority fixes + re-check",
    price: 299,
    priceText: "€299",
    delivery: "3-day delivery",
    url: "https://buy.stripe.com/fZuaF0fiqfQI9CVbC84ko1k",
    shortDescription: "The audit plus the priority fixes from the report and a re-check of the changed pages.",
  }),
  high: Object.freeze({
    key: "high",
    name: "GEO Audit High — fixes + 30-day monitoring",
    price: 499,
    priceText: "€499",
    delivery: "5-day delivery",
    url: "https://buy.stripe.com/fZuaF0c6e4802at8pW4ko1m",
    shortDescription: "The audit, the fixes and 30 days of monitoring with a re-check of the key pages.",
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
        name: "codered-engine",
        url: `${origin}/`,
        email: "codered.engine@gmail.com",
        description: "Free AI-readiness tools, measured guides and fixed-price GEO audits for public websites.",
      },
      {
        "@type": "WebSite",
        "@id": `${origin}/#website`,
        name: "codered-engine",
        url: `${origin}/`,
        inLanguage: ["en", "de"],
        publisher: { "@id": orgId },
      },
      {
        "@type": "WebPage",
        "@id": `${page}#webpage`,
        url: page,
        name: "GEO audit — your site ready for AI search in 24 hours | codered-engine",
        description: "Fixed-price GEO audit tiers in euro: €149 Small, €299 Middle and €499 High. Eleven checks, scored report, exact files and a re-check. Hourly implementation help at €95/hour.",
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
        description: "Eleven checks on public pages, a score out of 100, raw evidence, finished llms.txt and robots.txt lines, and an ordered fix list. Three fixed-price audit tiers plus optional hourly implementation help.",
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
        name: "Spreadsheet and Apps Script repair in 24 hours",
        serviceType: "Spreadsheet repair",
        description: "I fix one broken spreadsheet or Apps Script automation, or make one small change, and send it back within 24 hours.",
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
        description: "Five audits a month with a scored report per site, a rescan each following month, priority on fixes and one monthly invoice.",
        provider: { "@id": orgId },
        areaServed: "Worldwide",
        offers: {
          "@type": "Offer",
          name: "Audit retainer, five sites a month",
          price: "390",
          priceCurrency: "USD",
          availability: "https://schema.org/InStock",
          url: "https://contra.com/s/YQZEXZ2r-ai-readiness-audit-with-llmstxt",
        },
      },
      {
        "@type": "FAQPage",
        "@id": `${page}#faq`,
        mainEntity: [
          ["Can you audit any website?", "Any public website, yes. I need only a URL. You do not need to give me login access or install anything."],
          ["How fast is the audit?", "The Small audit is delivered within 24 hours. Middle includes priority fixes and a re-check within three days. High adds 30 days of monitoring and is delivered within five days."],
          ["What do I actually get?", "A scored PDF report, the raw evidence behind each check, a finished llms.txt file, exact lines for robots.txt and an ordered fix list. Middle also includes the priority fixes and a re-check."],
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

function patchHire(html, origin) {
  const page = `${origin}/hire/`;
  const middle = OFFERS.middle;
  const small = OFFERS.small;
  const hourly = OFFERS.hourly;

  // Canonical and social URLs always point at the live GitHub Pages origin.
  html = html.replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${page}">`);
  html = html.replace(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${page}">`);

  const nextStep = `<p class="next-step" data-conversion-next-step style="margin:0 0 12px;padding:11px 14px;border-left:3px solid var(--accent);background:var(--soft);border-radius:0 8px 8px 0"><strong>Next step:</strong> choose an audit tier and pay by card. <a href="#tiers">See the €149, €299 and €499 audits</a> or <a href="#hourly">book hourly help at €95/hour</a>.</p>
    <p class="actions">
      <a class="btn" href="${middle.url}">Start with GEO Audit Middle — €299<small>Audit + priority fixes + re-check · ${middle.delivery}</small></a>
      <a class="btn ghost" href="${small.url}">Small — €149<small>${small.delivery}</small></a>
    </p>`;

  const firstActions = /<p class="actions">\s*<a class="btn" href="https:\/\/buy\.stripe\.com\/7sY5kGdaigUM4iBcGc4ko1l">[\s\S]*?<\/p>/;
  if (firstActions.test(html)) {
    html = html.replace(firstActions, nextStep);
  } else if (!html.includes("data-conversion-next-step")) {
    html = html.replace("</p>\n\n    <h2", `</p>\n    ${nextStep}\n\n    <h2`);
  }

  html = html.replace(/<h2>GEO audit tiers — pay in euro<\/h2>/, '<h2 id="tiers">GEO audit tiers — pay in euro</h2>');

  const hourlyNote = `    <p class="note" id="hourly-note" style="margin:18px 0 0;padding:12px 14px;border:1px solid var(--line);border-radius:10px;background:var(--soft)"><strong>Need the fixes applied?</strong> Hourly implementation help is <strong>${hourly.priceText}</strong>, one hour minimum, scope agreed by email before the first hour. <a href="#hourly">What you get and how to book</a>.</p>\n\n`;
  if (!html.includes('id="hourly-note"')) {
    html = html.replace(/(    <h2>Other ways to buy<\/h2>)/, `${hourlyNote}$1`);
  }

  if (!html.includes('id="hourly"')) {
    const card = `
    <article class="card" id="hourly">
      <div class="top">
        <h3>4. Hourly implementation help</h3>
        <p class="price">€95 <span>· per hour</span></p>
      </div>
      <p>I apply the fixes from your audit or check: robots.txt groups, llms.txt, JSON-LD, sitemap and the HTML edits they need.</p>
      <ul class="check">
        <li>One hour minimum</li>
        <li>Scope and hours agreed by email before the first hour</li>
        <li>The changed files and a short note on what changed</li>
      </ul>
      <p style="margin:16px 0 0"><a class="btn" href="${escapeHtml(hourly.url)}">Email to book — €95/hour</a></p>
      <p class="meta" style="margin:10px 0 0">Hourly work is booked by email; I confirm the scope before the first hour.</p>
    </article>

`;
    html = html.replace(/(    <h2>Proof, not claims<\/h2>)/, `${card}$1`);
  }

  html = html.replace(
    "Each one is a fixed price and a fixed date. No call, no proposal, no subscription you forget to cancel.",
    "Each one has a clear price and scope. No subscription you forget to cancel."
  );
  html = html.replace(
    "<li><b>No fixes in the €149.</b> The audit tells you what to change and gives you the files. Doing the work is a separate quote, after you have seen the report.</li>",
    "<li><b>No fixes in the €149.</b> The audit tells you what to change and gives you the files. Doing the work is separate: hourly help is €95/hour, booked after you have seen the report.</li>"
  );
  html = html.replace(
    "GEO audit tiers in euros; other prices in US dollars, as of 16 December 2026.",
    "GEO audit tiers and hourly help in euros; other prices in US dollars, as of 16 December 2026."
  );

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
      <p class="small" style="margin:0;color:var(--muted)">Paid options: <a href="#offers"><strong>GEO Audit Middle — €299</strong></a> (11-check audit + priority fixes + re-check, 3-day delivery) · <a href="#offers"><strong>Hourly implementation help — €95/hour</strong></a> (fixes applied; one-hour minimum) · <a href="${origin}/hire/#tiers">all audit tiers €149 / €299 / €499</a>.</p>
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
  </section>

`;
    html = html.replace(/(<section class="card" id="next-step")/, `${offersSection}$1`);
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
  return { hirePath, toolsPath };
}
