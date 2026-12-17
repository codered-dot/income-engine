import { ARTICLES, PRODUCTS, SITE, TOPICS, UPDATED, articlePath, articleUrl, topicPath } from "./catalog.js";
import { escapeHtml } from "./markdown.js";

const DE_MONTHS = [
  "Januar", "Februar", "März", "April", "Mai", "Juni",
  "Juli", "August", "September", "Oktober", "November", "Dezember",
];

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function formatDate(iso, lang = "en") {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  if (lang === "de") return `${date.getUTCDate()}. ${DE_MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

export function monthName(iso, lang = "en") {
  const date = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return "";
  return (lang === "de" ? DE_MONTHS : MONTHS)[date.getUTCMonth()];
}

export function rfc822(iso) {
  return `${new Date(`${iso}T09:00:00Z`).toUTCString()}`;
}

export function isoDateTime(iso) {
  return `${iso}T09:00:00+00:00`;
}

export function readingMinutes(words) {
  return Math.max(1, Math.round(words / 220));
}

function updatedFor(canonical) {
  const prefix = `${SITE.origin}/`;
  if (!canonical.startsWith(prefix) || !canonical.endsWith("/")) return undefined;
  const slug = canonical.slice(prefix.length, -1);
  return UPDATED[slug];
}

const COPY = {
  en: {
    home: "Home",
    topics: "Topics",
    products: "Products",
    articles: "All articles",
    rss: "RSS",
    language: "Deutsch",
    onThisPage: "On this page",
    related: "Keep reading",
    privacy: "No ads. No tracking. No cookies. No newsletter.",
    built: "CodeRed Engineering builds agent-facing audit tools.",
    faq: "Frequently asked questions",
    notFound: "Page not found",
  },
  de: {
    home: "Startseite",
    topics: "Themen",
    products: "Produkte",
    articles: "Alle Artikel",
    rss: "RSS",
    language: "English",
    onThisPage: "Auf dieser Seite",
    related: "Weiterlesen",
    privacy: "Keine Werbung. Kein Tracking. Keine Cookies. Kein Newsletter.",
    built: "CodeRed Engineering entwickelt Prüfwerkzeuge für Agenten.",
    faq: "Häufige Fragen",
    notFound: "Seite nicht gefunden",
  },
};

export function t(lang, key) {
  return (COPY[lang] || COPY.en)[key];
}

// Used on pages where scoring AI readability is the actual subject. The HTML
// is a fixed sentence on purpose: do not reword it.
export const INDEX_NOTE = `<p>We also score public sites for how well AI agents can read them: <a href="https://aiindex.codered-engine.workers.dev/">the AI Readiness Index</a> shows the daily ranking and the evidence behind each score.</p>`;

// One sentence, one link, on the pages that answer an AI-readability question:
// the llms.txt guides, the robots.txt guides and the platform pages. The HTML is
// a fixed sentence on purpose: do not reword it.

// Three money pages under every article: the $149 audit, the hosted watch
// service and the data API. One sentence, three links, no promise beyond what
// each product page states. Do not reword it.
export const MONEY_LINE = {
  en: `<p class="meta">Where to go next: the <a href="https://codered-dot.github.io/income-engine/hire/">€149 audit for one site</a>, <a href="https://codered-watch.codered-engine.workers.dev/">Codered Watch</a> for uptime and change monitoring, or the <a href="https://data.codered-engine.workers.dev/">Data API</a> for the index as JSON.</p>`,
  de: `<p class="meta">Weiter geht es hier: das <a href="https://codered-dot.github.io/income-engine/hire/de/">Audit für eine Website, 149 €</a>, <a href="https://codered-watch.codered-engine.workers.dev/">Codered Watch</a> für Verfügbarkeit und Änderungen, oder die <a href="https://data.codered-engine.workers.dev/">Data API</a> für den Index als JSON.</p>`,
};
export const SCORE_NOTE = `<p class="score-note">Run the same checks on your own site: <a href="https://freetools.codered-engine.workers.dev/score">the free AI-readiness score</a> reads one URL and returns a number out of 100, with one line of evidence per check and no signup.</p>`;

// The English pages that carry SCORE_NOTE. One block per page, nothing else.
export const SCORE_NOTE_SLUGS = new Set([
  "llms-txt-guide",
  "llms-txt-examples",
  "llms-txt-needed",
  "llms-txt-mistakes",
  "llms-txt-not-working",
  "llms-txt-vs-robots-txt",
  "llms-txt-for-small-business",
  "add-llms-txt-to-nextjs",
  "block-gptbot-keep-googlebot",
  "how-to-check-ai-crawler-access",
  "ai-crawler-access-checklist",
  "can-chatgpt-read-your-website",
  "why-cant-chatgpt-read-my-website",
  "chatgpt-not-see-site",
]);

export function pageShell(options) {
  const {
    lang = "en",
    title,
    description,
    canonical,
    content,
    jsonLd = null,
    ogType = "website",
    extraHead = "",
    noindex = false,
    alternates = [],
  } = options;

  const fullTitle = title === SITE.title ? title : `${title} · ${SITE.title}`;
  const shareTitle = escapeHtml(fullTitle);
  const shareDescription = escapeHtml(description);
  const langSwitcher = lang === "en"
    ? `<a href="/de/" hreflang="de" lang="de">${t(lang, "language")}</a>`
    : `<a href="/" hreflang="en" lang="en">${t(lang, "language")}</a>`;
  const feed = lang === "de" ? "/de/rss.xml" : "/rss.xml";
  const graph = jsonLd
    ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, "\\u003c")}</script>`
    : "";

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(fullTitle)}</title>
<meta name="description" content="${shareDescription}">
<link rel="canonical" href="${escapeHtml(canonical)}">
${alternates.map((item) => `<link rel="alternate" hreflang="${escapeAttr(item.hreflang)}" href="${escapeAttr(item.href)}">`).join("\n")}
${noindex ? '<meta name="robots" content="noindex">' : '<meta name="robots" content="index,follow,max-snippet:-1,max-image-preview:large">'}
<meta property="og:type" content="${ogType}">
<meta property="og:site_name" content="${escapeHtml(SITE.title)}">
<meta property="og:title" content="${shareTitle}">
<meta property="og:description" content="${shareDescription}">
<meta property="og:url" content="${escapeHtml(canonical)}">
${updatedFor(canonical) ? `<meta property="article:modified_time" content="${updatedFor(canonical)}">` : ""}
<meta property="og:locale" content="${lang === "de" ? "de_DE" : "en_US"}">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${shareTitle}">
<meta name="twitter:description" content="${shareDescription}">
<link rel="alternate" type="application/rss+xml" title="${escapeHtml(SITE.title)} (${lang.toUpperCase()})" href="${feed}">
<link rel="sitemap" type="application/xml" href="/sitemap.xml">
${graph}
${extraHead}
<style>
:root{--ink:#17181c;--muted:#5c6068;--line:#e2e3e7;--bg:#fdfdfc;--panel:#f5f5f3;--accent:#1b4d3e;--accent-soft:#e7efeb;--warn:#7a3b12}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.65 ui-serif,Georgia,"Times New Roman",serif}
a{color:var(--accent);text-underline-offset:3px}
a:hover{text-decoration-thickness:2px}
.wrap{max-width:46rem;margin:0 auto;padding:0 1.25rem}
.skip{position:absolute;left:-9999px}
.skip:focus{left:1rem;top:1rem;background:#fff;padding:.5rem .75rem;z-index:9}
header.site{border-bottom:1px solid var(--line);background:var(--bg)}
header.site .wrap{display:flex;flex-wrap:wrap;gap:.5rem 1.25rem;align-items:baseline;justify-content:space-between;padding-top:.9rem;padding-bottom:.9rem}
.brand{font:600 1.05rem/1.2 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);text-decoration:none;letter-spacing:-.01em}
nav.top{display:flex;flex-wrap:wrap;gap:.25rem 1rem;font:500 .9rem/1.3 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
nav.top a{color:var(--muted);text-decoration:none;padding:.15rem 0}
nav.top a:hover{color:var(--accent);text-decoration:underline}
main{padding:2.25rem 0 3rem}
h1,h2,h3{font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;line-height:1.25;letter-spacing:-.015em}
h1{font-size:2.05rem;margin:.2rem 0 .9rem}
h2{font-size:1.35rem;margin:2.4rem 0 .6rem}
h3{font-size:1.05rem;margin:1.7rem 0 .4rem}
p{margin:0 0 1rem}
.crumbs{font:500 .82rem/1.4 ui-sans-serif,system-ui,sans-serif;color:var(--muted);margin-bottom:1.25rem}
.crumbs a{color:var(--muted)}
.meta{font:500 .85rem/1.5 ui-sans-serif,system-ui,sans-serif;color:var(--muted);margin-bottom:1.4rem}
.lead{font-size:1.12rem;line-height:1.6;color:#2b2d33;border-left:3px solid var(--accent);padding-left:1rem;margin-bottom:1.75rem}
.toc{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:1rem 1.15rem;margin:0 0 2rem;font-family:ui-sans-serif,system-ui,sans-serif;font-size:.9rem}
.toc h2{font-size:.78rem;text-transform:uppercase;letter-spacing:.09em;color:var(--muted);margin:0 0 .55rem}
.toc ol{margin:0;padding-left:1.15rem}
.toc li{margin:.28rem 0}
.toc a{text-decoration:none}
.toc a:hover{text-decoration:underline}
article pre{background:#1d1f24;color:#eef0f2;border-radius:8px;padding:1rem 1.1rem;overflow-x:auto;font:0.83rem/1.55 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
article code{font:.9em/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--panel);padding:.1em .3em;border-radius:4px}
article pre code{background:none;padding:0;color:inherit}
article blockquote{margin:1.5rem 0;padding:.2rem 1rem;border-left:3px solid var(--line);color:#3a3d44}
article .table-wrap{overflow-x:auto;margin:1.6rem 0}
article table{border-collapse:collapse;width:100%;font:0.9rem/1.45 ui-sans-serif,system-ui,sans-serif}
article th,article td{border:1px solid var(--line);padding:.5rem .65rem;text-align:left;vertical-align:top}
article thead th{background:var(--panel);font-weight:650}
article tbody tr:nth-child(even){background:#fafaf8}
article ul,article ol{padding-left:1.3rem;margin:0 0 1.1rem}
article li{margin:.3rem 0}
section.block{margin:3.2rem 0 0;padding-top:1.5rem;border-top:1px solid var(--line)}
.cards{list-style:none;padding:0;margin:0;display:grid;gap:1.1rem}
.cards li{margin:0}
.card-link{display:block;padding:.95rem 1.05rem;border:1px solid var(--line);border-radius:8px;text-decoration:none;background:#fff}
.card-link:hover{border-color:#c9cdd3;background:var(--panel)}
.card-kicker{display:block;font:600 .72rem/1.4 ui-sans-serif,system-ui,sans-serif;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);margin-bottom:.3rem}
.card-title{display:block;font:650 1.02rem/1.35 ui-sans-serif,system-ui,sans-serif;color:var(--ink);margin-bottom:.25rem}
.card-text{display:block;font-size:.92rem;color:var(--muted);line-height:1.5}
.hero h1{margin-top:0}
.hero p{font-size:1.1rem;color:#33363d;max-width:38rem}
.pill-row{display:flex;flex-wrap:wrap;gap:.45rem;margin:1.4rem 0 0;padding:0;list-style:none}
.pill-row a{font:600 .8rem/1 ui-sans-serif,system-ui,sans-serif;text-decoration:none;padding:.45rem .7rem;border:1px solid var(--line);border-radius:999px;color:var(--muted);background:#fff}
.pill-row a:hover{color:var(--accent);border-color:#c9cdd3}
.product-list{list-style:none;padding:0;margin:0;display:grid;gap:.75rem}
.product-list li{border-bottom:1px solid var(--line);padding-bottom:.75rem}
.product-list a{font-family:ui-sans-serif,system-ui,sans-serif;font-weight:600;text-decoration:none}
.product-list p{margin:.15rem 0 0;font-size:.9rem;color:var(--muted)}
footer.site{border-top:1px solid var(--line);background:var(--panel);padding:2rem 0;font:0.88rem/1.55 ui-sans-serif,system-ui,sans-serif;color:var(--muted)}
footer.site h2{font-size:.76rem;text-transform:uppercase;letter-spacing:.09em;margin:0 0 .5rem;color:#494c53}
footer.site ul{list-style:none;padding:0;margin:0 0 1.2rem;display:flex;flex-wrap:wrap;gap:.3rem 1rem}
footer.site a{color:#40434a}
footer.site .cols{display:grid;gap:1.2rem;grid-template-columns:repeat(auto-fit,minmax(12rem,1fr))}
.tag{display:inline-block;font:600 .72rem/1 ui-sans-serif,system-ui,sans-serif;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);border:1px solid var(--line);border-radius:999px;padding:.3rem .55rem;margin-right:.35rem}
.notice{background:var(--accent-soft);border-radius:8px;padding:1rem 1.15rem;margin:2rem 0 0;font-size:.95rem}
.score-note{border-left:3px solid var(--accent);background:var(--accent-soft);border-radius:6px;padding:.8rem 1rem;margin:1.6rem 0 0;font:400 .95rem/1.55 ui-sans-serif,system-ui,sans-serif}
.body-offer{font:400 .95rem/1.55 ui-sans-serif,system-ui,sans-serif;color:#2b2d33;border-top:1px solid var(--line);padding-top:1rem;margin:2rem 0 0}
.affiliate{border:1px solid var(--line);border-left:3px solid var(--warn);border-radius:8px;padding:1rem 1.15rem;margin:2rem 0 0;background:#fff;font-size:.95rem}
.affiliate h2{font-size:1.02rem;margin:0 0 .4rem}
.affiliate-note{font:500 .78rem/1.5 ui-sans-serif,system-ui,sans-serif;color:var(--muted);margin:0 0 .6rem}
.affiliate p{margin:0 0 .7rem}
.affiliate p:last-child{margin-bottom:0}
.affiliate-cta{display:inline-block;font:600 .85rem/1 ui-sans-serif,system-ui,sans-serif;text-decoration:none;padding:.55rem .8rem;border:1px solid var(--accent);border-radius:6px;color:var(--accent);background:#fff}
.affiliate-cta:hover{background:var(--accent);color:#fff}
.leaderboard-line{font:400 .92rem/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:#2b2d33;background:var(--panel);border:1px solid var(--line);border-left:3px solid var(--accent);border-radius:6px;padding:.75rem .95rem;margin:2rem 0 0}
.leaderboard-line a{font-weight:600}
.hire-block{margin:2.2rem 0 0;padding:1.1rem 0 0;border-top:1px solid var(--line);max-width:46rem;font:400 .95rem/1.6 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:#2b2d33}
.hire-block p{margin:0 0 .55rem}
.hire-block .hire-more{margin:0}
.hire-block .hire-link{font-weight:600}
.audit-cta{border:1px solid var(--line);border-left:3px solid var(--accent);border-radius:8px;padding:1rem 1.15rem;margin:2.6rem 0 0;background:#fff;font:400 .95rem/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
.audit-cta h2{font:650 1.05rem/1.3 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;margin:0 0 .55rem}
.audit-cta p{margin:0 0 .65rem}
.audit-cta p:last-child{margin-bottom:0}
.audit-cta .audit-cta-links{margin:1rem 0 .7rem}
.audit-cta .audit-cta-buy{display:inline-block;font:600 .9rem/1 ui-sans-serif,system-ui,sans-serif;text-decoration:none;padding:.62rem .9rem;border:1px solid var(--accent);border-radius:6px;background:var(--accent);color:#fff}
.audit-cta .audit-cta-buy:hover{background:#14392e}
.audit-cta .audit-cta-free{font-size:.88rem;color:var(--muted)}
.report-figure{margin:1.4rem 0;padding:1rem 1.1rem;border:1px solid var(--line);border-radius:8px;background:#fff}
.report-figure svg{display:block;width:100%;height:auto;max-width:40rem}
.report-figure figcaption{font:500 .82rem/1.55 ui-sans-serif,system-ui,sans-serif;color:var(--muted);margin-top:.6rem}
.data-table{width:100%;border-collapse:collapse;font:0.9rem/1.45 ui-sans-serif,system-ui,sans-serif;margin:1.2rem 0}
.data-table caption{caption-side:top;text-align:left;font:500 .8rem/1.5 ui-sans-serif,system-ui,sans-serif;color:var(--muted);padding:0 0 .45rem}
.data-table th,.data-table td{border:1px solid var(--line);padding:.45rem .6rem;text-align:left;vertical-align:top}
.data-table thead th{background:var(--panel);font-weight:650}
.data-table tbody tr:nth-child(even){background:#fafaf8}
.data-table .num{text-align:right;font-variant-numeric:tabular-nums}
.cite{border-left:3px solid var(--accent);background:var(--accent-soft);border-radius:6px;padding:1rem 1.15rem;margin:1.2rem 0 .7rem}
.cite p{margin:0}
.cite-line{font:500 .88rem/1.55 ui-sans-serif,system-ui,sans-serif;color:#2b2d33}
.licence{font:500 .82rem/1.55 ui-sans-serif,system-ui,sans-serif;color:var(--muted)}
@media (max-width:520px){h1{font-size:1.7rem}body{font-size:16px}.lead{font-size:1.03rem}}
</style>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site">
  <div class="wrap">
    <a class="brand" href="${lang === "de" ? "/de/" : "/"}">${escapeHtml(SITE.name)}</a>
    <nav class="top" aria-label="Main">
      <a href="${lang === "de" ? "/de/topics/" : "/topics/"}">${t(lang, "topics")}</a>
      <a href="/products/">${t(lang, "products")}</a>
      <a href="${lang === "de" ? "/de/" : "/"}">${t(lang, "articles")}</a>
      <a href="${feed}">${t(lang, "rss")}</a>
      ${langSwitcher}
    </nav>
  </div>
</header>
<main id="main">
  <div class="wrap">
${updatedFor(canonical) ? `<p class="meta">Updated ${formatDate(updatedFor(canonical))}</p>` : ""}
${content}
  </div>
</main>
<footer class="site">
  <div class="wrap">
    <div class="cols">${productFooter(lang)}</div>
    <p>${escapeHtml(t(lang, "privacy"))}</p>
    <p>${escapeHtml(t(lang, "built"))} <a href="/ai.txt">ai.txt</a> · <a href="/llms.txt">llms.txt</a> · <a href="/sitemap.xml">sitemap.xml</a> · <a href="/rss.xml">RSS</a></p>
  </div>
</footer>
</body>
</html>`;
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/'/g, "&#39;");
}

function productFooter(lang) {
  const groups = [
    { label: lang === "de" ? "Apify Actors" : "Apify Actors", kind: "actor" },
    { label: lang === "de" ? "API und MCP" : "API and MCP", kinds: ["api", "mcp"] },
    { label: lang === "de" ? "Kostenlose Werkzeuge" : "Free tools", kinds: ["free-tool", "tool", "site"] },
    { label: "Monitoring", kind: "service" },
  ];
  return groups
    .map((group) => {
      const kinds = group.kinds || [group.kind];
      const items = PRODUCTS.filter((product) => kinds.includes(product.kind));
      const links = items
        .map((product) => {
          const url = lang === "de" && product.urlDe ? product.urlDe : product.url;
          return `<li><a href="${escapeHtml(url)}">${escapeHtml(product.name)}</a></li>`;
        })
        .join("");
      return `<div><h2>${escapeHtml(group.label)}</h2><ul>${links}</ul></div>`;
    })
    .join("");
}

export function articleCard(article, lang = article.lang) {
  const topic = TOPICS.find((item) => item.slug === article.topic);
  const topicLabel = topic ? (lang === "de" ? topic.de : topic.name) : "";
  return `<li><a class="card-link" href="${articlePath(article)}">
<span class="card-kicker">${escapeHtml(topicLabel)}</span>
<span class="card-title">${escapeHtml(article.title)}</span>
<span class="card-text">${escapeHtml(article.description)}</span>
</a></li>`;
}

export function articleCards(articles, lang = "en") {
  return `<ul class="cards">${articles.map((article) => articleCard(article, lang)).join("")}</ul>`;
}

export function articleList(articles, lang = "en") {
  return `<ul class="product-list">${articles
    .map((article) => {
      const topic = TOPICS.find((item) => item.slug === article.topic);
      return `<li><a href="${articlePath(article)}">${escapeHtml(article.title)}</a><p>${escapeHtml(article.description)}${topic ? ` <span class="tag">${escapeHtml(lang === "de" ? topic.de : topic.name)}</span>` : ""}</p></li>`;
    })
    .join("")}</ul>`;
}

export function topicsFor(lang = "en") {
  return TOPICS.map((topic) => ({
    ...topic,
    articles: ARTICLES.filter((article) => article.topic === topic.slug && article.lang === lang),
  })).filter((topic) => topic.articles.length > 0);
}

export function breadcrumbJsonLd(items) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

export function articleJsonLd(article, faq) {
  const topic = TOPICS.find((item) => item.slug === article.topic);
  const url = articleUrl(article);
  const graph = [
    {
      "@type": "Article",
      "@id": `${url}#article`,
      headline: article.title,
      name: article.title,
      description: article.description,
      datePublished: isoDateTime(article.date),
      dateModified: isoDateTime(article.updated || article.date),
      inLanguage: article.lang,
      isAccessibleForFree: true,
      mainEntityOfPage: { "@type": "WebPage", "@id": url },
      url,
      articleSection: topic ? (article.lang === "de" ? topic.de : topic.name) : undefined,
      author: {
        "@type": "Organization",
        name: SITE.author,
        url: SITE.origin,
      },
      publisher: {
        "@type": "Organization",
        name: SITE.author,
        url: SITE.origin,
      },
    },
    breadcrumbJsonLd([
      { name: article.lang === "de" ? "Startseite" : "Home", url: article.lang === "de" ? `${SITE.origin}/de/` : `${SITE.origin}/` },
      { name: topic ? (article.lang === "de" ? topic.de : topic.name) : "Articles", url: `${SITE.origin}${topicPath(article.topic, article.lang)}` },
      { name: article.title, url },
    ]),
  ];
  if (faq.length > 0) {
    graph.push({
      "@type": "FAQPage",
      "@id": `${url}#faq`,
      mainEntity: faq.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: { "@type": "Answer", text: item.answer },
      })),
    });
  }
  return { "@context": "https://schema.org", "@graph": graph };
}

export function collectionJsonLd(items, options) {
  const { name, description, url, lang, type = "CollectionPage" } = options;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": type,
        "@id": `${url}#page`,
        name,
        description,
        url,
        inLanguage: lang,
        isPartOf: { "@type": "WebSite", name: SITE.title, url: SITE.origin },
      },
      {
        "@type": "ItemList",
        "@id": `${url}#list`,
        name,
        numberOfItems: items.length,
        itemListElement: items.map((item, index) => ({
          "@type": "ListItem",
          position: index + 1,
          url: articleUrl(item),
          name: item.title,
        })),
      },
    ],
  };
}
