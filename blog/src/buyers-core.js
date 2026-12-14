// Shared parts of the four buyer hubs: exact prices, the live examples, the
// Product/Offer and FAQ markup, and the one place that decides which hub an
// article links to.
//
// Every price here is the price on the product page at the time of writing. Do
// not round it, do not add a currency conversion, and do not write a price in
// prose when the constant below can be printed instead.

import { PRODUCT_BY_KEY, SITE } from "./catalog.js";
import { escapeHtml } from "./markdown.js";
import { BUYER_DATA } from "./buyers.generated.js";
import { formatDate } from "./site.js";

export const DATA_API = {
  name: "Codered Data API",
  url: "https://data.codered-engine.workers.dev/",
  pricing: "https://data.codered-engine.workers.dev/pricing",
  preview: "https://data.codered-engine.workers.dev/v1/preview",
  price: "$19 a month",
  priceNumber: "19.00",
  year: "$190 a year",
  yearNumber: "190.00",
  free: "$0 — 100 calls a day, 20 bulk index pulls a day, 90 days of change history",
  pro: "$19 a month — 10,000 calls a month, 10,000 bulk index pulls a month, 25 domains per compare, the full change history",
  yearNote: "The pricing page says the yearly plan is $38 less than twelve monthly payments.",
};

export const WATCH = {
  name: "Codered Watch",
  url: "https://codered-watch.codered-engine.workers.dev/",
  pricing: "https://codered-watch.codered-engine.workers.dev/pricing",
  signup: "https://codered-watch.codered-engine.workers.dev/signup",
  price: "$9 a month",
  priceNumber: "9.00",
  team: "$29 a month",
  teamNumber: "29.00",
  free: "$0 — 2 monitors, each checked every 60 minutes, one webhook, a public status page",
  pro: "$9 a month — 20 monitors, each checked every 5 minutes",
  teamPlan: "$29 a month — 100 monitors, each checked every minute",
  priceNote: "One price per account. No per-seat charge.",
};

export const TENDERS = {
  name: "deadline-feed",
  url: "https://deadline-feed.codered-engine.workers.dev/",
  buy: "https://buy.stripe.com/00w00m3zI4805mF7lS4ko1i",
  sample: "https://deadline-feed.codered-engine.workers.dev/v1/notices?limit=5",
  licence: "https://deadline-feed.codered-engine.workers.dev/v1/licence",
  price: "$15 per 1,000 matched notices",
  priceNumber: "15.00",
  free: "No key: 50 notices per request, the last 7 days of history, 60 requests a minute, the same fields with no watermark",
  key: "With a key: up to 200 notices per request, the whole history we hold, and a credit that only decreases when data is returned",
};

export const TOOLS = {
  url: "https://freetools.codered-engine.workers.dev/",
  api: "https://freetools.codered-engine.workers.dev/api",
  check: (domain = "wikipedia.org") => `https://freetools.codered-engine.workers.dev/api/check?url=${encodeURIComponent(domain)}`,
  scan: "https://tools.codered-engine.workers.dev/scan",
};

export const HUBS = {
  api: { path: "/ai-readiness-api", de: null, label: "AI readiness API" },
  watch: { path: "/website-change-monitoring", de: "/de/website-ueberwachen", label: "Website change monitoring" },
  tenders: { path: "/eu-tenders-api", de: null, label: "EU tenders API" },
  tools: { path: "/website-audit-tools", de: "/de/website-check-kostenlos", label: "Website audit tools" },
};

// The whole set of new URLs. The sitemap, llms.txt, the feeds and the tests
// read this list, so a page cannot exist without being listed.
export const BUYER_PAGES = [
  {
    path: "/ai-readiness-api",
    lang: "en",
    hub: "api",
    kind: "hub",
    title: "AI readiness API: the index as JSON",
    note: "Score, grade, rank and 11 checks per domain, free sample and $19 a month Pro, with a real response from the live endpoint.",
  },
  {
    path: "/ai-readiness-api/free-or-pro",
    lang: "en",
    hub: "api",
    kind: "compare",
    title: "Free index JSON, a free key, or Pro",
    note: "Three routes to the same index, with the limit of each and the jobs where the free one is enough.",
  },
  {
    path: "/website-change-monitoring",
    lang: "en",
    hub: "watch",
    kind: "hub",
    title: "Website change monitoring with alerts",
    note: "Uptime, change detection, SPF and DMARC drift and status pages, from $0 to $29 a month, with a real check from this build.",
  },
  {
    path: "/website-change-monitoring/uptimerobot-alternative",
    lang: "en",
    hub: "watch",
    kind: "compare",
    title: "Codered Watch or UptimeRobot",
    note: "The published plan limits and prices of both, and the cases where UptimeRobot free is the better buy.",
  },
  {
    path: "/eu-tenders-api",
    lang: "en",
    hub: "tenders",
    kind: "hub",
    title: "EU tenders API: TED notices as JSON",
    note: "New EU tender notices as one stable shape, $15 per 1,000 notices, with a real notice row and the honest scope.",
  },
  {
    path: "/eu-tenders-api/ted-or-feed",
    lang: "en",
    hub: "tenders",
    kind: "compare",
    title: "TED or deadline-feed",
    note: "The official gazette is free. When a normalised feed earns its price, and when to use TED instead.",
  },
  {
    path: "/website-audit-tools",
    lang: "en",
    hub: "tools",
    kind: "hub",
    title: "Free website audit tools, and where they stop",
    note: "Nine free browser tools and a free JSON endpoint, one real result, and the smallest paid step for volume or a schedule.",
  },
  {
    path: "/website-audit-tools/vs-lighthouse",
    lang: "en",
    hub: "tools",
    kind: "compare",
    title: "Our audit tools and Lighthouse",
    note: "Lighthouse is better at performance and accessibility. The one layer it does not test, and which tool answers it.",
  },
  {
    path: "/de/website-ueberwachen",
    lang: "de",
    hub: "watch",
    kind: "hub",
    title: "Website überwachen: Änderung und Ausfall melden",
    note: "Verfügbarkeit, Änderungen, SPF und DMARC und Statuspages, von 0 bis 29 US-Dollar pro Monat, mit einem echten Abruf.",
  },
  {
    path: "/de/website-check-kostenlos",
    lang: "de",
    hub: "tools",
    kind: "hub",
    title: "Website-Check kostenlos: was er prüft und was nicht",
    note: "Kostenlose Werkzeuge für KI-Crawler-Regeln, llms.txt, Header und JSON-LD, mit einem echten Ergebnis und der Grenze.",
  },
];

/** The four EN hubs, for the feeds and the hub link blocks. */
export const HUB_PAGES = BUYER_PAGES.filter((page) => page.kind === "hub");

export function buyerPath(path) {
  return `${SITE.origin}${path}`;
}

export function clamp(text, max = 155) {
  const value = String(text || "").replace(/\s+/g, " ").trim();
  if (value.length <= max) return value;
  const cut = value.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

// --- the live examples ----------------------------------------------------

export function exampleDate(iso) {
  if (!iso) return { day: "", time: "", iso: "" };
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { day: String(iso), time: "", iso: String(iso) };
  const time = `${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")} UTC`;
  return {
    day: formatDate(date.toISOString().slice(0, 10), "en"),
    time,
    iso: date.toISOString(),
  };
}

export function exampleStamp(iso, lang = "en") {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return `<code>${escapeHtml(String(iso))}</code>`;
  const day = formatDate(date.toISOString().slice(0, 10), lang);
  const time = `${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")} UTC`;
  return `<time datetime="${escapeHtml(date.toISOString())}">${escapeHtml(day)}, ${escapeHtml(time)}</time>`;
}

export function unavailable(what, lang = "en") {
  const reason = (BUYER_DATA.errors && BUYER_DATA.errors[what]) || "no reason recorded";
  return `<p class="notice">${escapeHtml(
    lang === "de"
      ? `Dieses Beispiel war beim letzten Bau nicht abrufbar (${reason}). Die Seite zeigt dafür keine erfundenen Werte.`
      : `This example could not be read when the page was last built (${reason}). The page shows no invented values in its place.`,
  )}</p>`;
}

// --- markup ---------------------------------------------------------------

export function priceCard(rows, note, lang = "en") {
  const body = rows
    .map(
      (row) =>
        `<tr><td><strong>${escapeHtml(row.name)}</strong></td><td class="num">${escapeHtml(row.price)}</td><td>${escapeHtml(row.what)}</td></tr>`,
    )
    .join("");
  return `<div class="table-wrap"><table class="data-table">
<caption>${escapeHtml(lang === "de" ? "Preise, wie sie auf der Produktseite stehen" : "Prices as they stand on the product page")}</caption>
<thead><tr><th scope="col">${escapeHtml(lang === "de" ? "Plan" : "Plan")}</th><th scope="col">${escapeHtml(lang === "de" ? "Preis" : "Price")}</th><th scope="col">${escapeHtml(lang === "de" ? "Was Sie dafür bekommen" : "What you get")}</th></tr></thead>
<tbody>${body}</tbody>
</table></div>
${note ? `<p class="meta">${escapeHtml(note)}</p>` : ""}`;
}

export function dataTable(caption, head, rows) {
  return `<div class="table-wrap"><table class="data-table">
<caption>${escapeHtml(caption)}</caption>
<thead><tr>${head.map((cell) => `<th scope="col">${escapeHtml(cell)}</th>`).join("")}</tr></thead>
<tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`).join("")}</tbody>
</table></div>`;
}

export function codeBlock(code) {
  return `<pre><code>${escapeHtml(code)}</code></pre>`;
}

export function faqBlock(items, lang = "en") {
  const rows = items
    .map((item) => `<h3>${escapeHtml(item.q)}</h3>\n<p>${item.a}</p>`)
    .join("\n");
  return `<section class="block"><h2>${escapeHtml(lang === "de" ? "Häufige Fragen" : "Questions buyers actually type")}</h2>\n${rows}</section>`;
}

/** Product + Offer + FAQPage + breadcrumb, with the prices as numbers. */
export function hubJsonLd(options) {
  const { path, title, description, lang, products, faq, references } = options;
  const url = buyerPath(path);
  const graph = [
    {
      "@type": "WebPage",
      "@id": `${url}#page`,
      name: title,
      description,
      url,
      inLanguage: lang,
      isPartOf: { "@type": "WebSite", name: SITE.title, url: SITE.origin },
    },
    ...products.map((product) => ({
      "@type": "Product",
      "@id": `${url}#${product.key}`,
      name: product.name,
      description: product.description,
      brand: { "@type": "Brand", name: "Codered" },
      offers: product.offers.map((offer) => ({
        "@type": "Offer",
        name: offer.name,
        price: offer.price,
        priceCurrency: "USD",
        url: offer.url,
        availability: "https://schema.org/InStock",
        ...(offer.unit ? { priceSpecification: { "@type": "UnitPriceSpecification", price: offer.price, priceCurrency: "USD", unitText: offer.unit } } : {}),
        seller: { "@type": "Organization", name: "Codered", url: SITE.origin },
      })),
    })),
    {
      "@type": "FAQPage",
      "@id": `${url}#faq`,
      mainEntity: faq.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a.replace(/<[^>]+>/g, "") },
      })),
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: lang === "de" ? "Startseite" : "Home", item: lang === "de" ? `${SITE.origin}/de/` : `${SITE.origin}/` },
        { "@type": "ListItem", position: 2, name: title, item: url },
      ],
    },
  ];
  if (Array.isArray(references) && references.length > 0) {
    graph.push({
      "@type": "ItemList",
      "@id": `${url}#sources`,
      name: lang === "de" ? "Belege" : "Sources",
      itemListElement: references.map((reference, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: reference.name,
        url: reference.url,
      })),
    });
  }
  return { "@context": "https://schema.org", "@graph": graph };
}

export function sourcesBlock(items, lang = "en") {
  return `<section class="block"><h2>${escapeHtml(lang === "de" ? "Woher die Angaben stammen" : "Where the facts come from")}</h2>
<ul class="product-list">${items
    .map((item) => `<li><a href="${escapeHtml(item.url)}" rel="noopener">${escapeHtml(item.name)}</a><p>${escapeHtml(item.note)}</p></li>`)
    .join("")}</ul></section>`;
}

// --- internal linking -----------------------------------------------------

const WATCH_PRODUCTS = new Set([
  "codered-watch",
  "website-uptime-monitor",
  "dmarc-monitor",
  "status-page-monitor",
  "seo-regression-watch",
  "policy-change-watch",
  "api-contract-drift-monitor",
]);

const AUDIT_TOPICS = new Set(["agent-readiness", "llms-txt", "structured-data", "security-headers", "accessibility", "sitemaps"]);

/**
 * The one hub an article links to. One link per article on purpose: a page with
 * four hub links competes with itself. The match is by product first, then by
 * topic, so an article about a monitoring product never lands on the audit hub.
 */
function hubFor(hub, article, anchorEn, anchorDe) {
  const href = article.lang === "de" && hub.de ? hub.de : hub.path;
  return { href, label: hub.label, anchor: article.lang === "de" ? anchorDe : anchorEn };
}

export function hubLinkFor(article) {
  const product = PRODUCT_BY_KEY[article.product];
  if (article.product === "data-api") {
    return hubFor(HUBS.api, article, "the AI readiness API, with a live response and its prices", "die AI-Readiness-API mit einer echten Antwort und den Preisen");
  }
  if (WATCH_PRODUCTS.has(article.product) || article.topic === "uptime" || article.topic === "change-watching") {
    return hubFor(HUBS.watch, article, "website change monitoring, with its prices", "Website-Überwachung mit Preisen");
  }
  // A reader who is wiring up an API or an MCP server is the buyer for the
  // programmatic door, not for a browser tool.
  if (article.topic === "developer-api" || article.topic === "mcp") {
    return hubFor(HUBS.api, article, "the AI readiness API, with its prices", "die AI-Readiness-API mit den Preisen");
  }
  if (AUDIT_TOPICS.has(article.topic)) {
    return hubFor(HUBS.tools, article, "the free website audit tools", "die kostenlosen Website-Prüfwerkzeuge");
  }
  if (product && product.kind === "free-tool") {
    return hubFor(HUBS.tools, article, "the free website audit tools", "die kostenlosen Website-Prüfwerkzeuge");
  }
  return null;
}

export function hubLinkLine(article) {
  const hub = hubLinkFor(article);
  if (!hub) return "";
  const text =
    article.lang === "de"
      ? `Preise, ein echtes Beispiel und die Grenze des Angebots: <a href="${hub.href}">${escapeHtml(hub.anchor)}</a>.`
      : `Prices, one real example and the honest limit: <a href="${hub.href}">${escapeHtml(hub.anchor)}</a>.`;
  return `<p class="meta hub-link">${text}</p>`;
}
