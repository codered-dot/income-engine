import {
  ARTICLES,
  PRODUCTS,
  PRODUCT_BY_KEY,
  SITE,
  TOPICS,
  articlePath,
  articleUrl,
  articlesByLang,
  topicPath,
} from "./catalog.js";
import { BODIES } from "./articles.generated.js";
import { affiliateBlock } from "./affiliate.js";
import { HIRE_URL, PROOF_URL, PRICING_URL, auditCta, bodyOffer, markdownLinksOffer } from "./audit-cta.js";
import { leaderboardLine } from "./leaderboard.js";
import { hireBlock } from "./hire.js";
import {
  AUDIT_DATE,
  AUDIT_PATH_DE,
  AUDIT_PATH_EN,
  AUDIT_TITLES,
  HOW_PATH_EN,
  ORDER_DATE,
  THANKS_PATH_DE,
  THANKS_PATH_EN,
  auditPage,
} from "./audit.js";
import { HOW_TITLE, THANKS_TITLES, howItWorksPage, thanksPage } from "./order.js";
import {
  REPORT_FIGURE_PATH,
  WHAT_YOU_GET_DATE,
  WHAT_YOU_GET_PATH_DE,
  WHAT_YOU_GET_PATH_EN,
  WHAT_YOU_GET_TITLES,
  whatYouGetPage,
} from "./what-you-get.js";
import { REPORT_FIGURE, REPORT_FIGURE_BASE64 } from "./report-figure.generated.js";
import { robotsTxtBody } from "./machine-files.js";
import { VIDEO_FEED_PATH } from "./video-catalog.js";
import { videoEpisodePage, videoFeed, videoIndexPage, videoLlmsLines, videoSitemapEntries } from "./video.js";
import { SAMPLE_PATH, SAMPLE_PDF_PATH, samplePage, samplePdfResponse } from "./sample-audit.js";
import {
  CASE_EVIDENCE_PREFIX,
  CASE_INDEX_PATH,
  CASE_INDEX_PATH_DE,
  CASE_KEYS,
  CASE_STUDIES_META,
  CASE_STUDY_DATE,
  caseIndexPage,
  caseEvidenceForPath,
  casePath,
  caseStudyForPath,
  caseStudyPage,
} from "./case-studies.js";
import { buyerPage } from "./buyers.js";
import { deBuyerPage } from "./buyers-de.js";
import { BUYER_PAGES, HUBS, hubLinkLine } from "./buyers-core.js";
import { BUYER_DATA } from "./buyers.generated.js";
import { countWords, escapeHtml, renderMarkdown, textFromHtml } from "./markdown.js";
import {
  INDEX_NOTE,
  MONEY_LINE,
  SCORE_NOTE,
  SCORE_NOTE_SLUGS,
  articleJsonLd,
  articleList,
  collectionJsonLd,
  formatDate,
  pageShell,
  readingMinutes,
  rfc822,
  t,
  topicsFor,
} from "./site.js";
import { REPORT_PDF_PAGES, REPORT_PDF_PATH } from "./report-pdf.js";
import { REPORT_SNAPSHOT } from "./report.generated.js";
import { REPORT_PATH_DE, REPORT_PATH_EN, reportPageData, reportPath, reportSummaryLine } from "./report.js";
import { STATE_REPORT } from "./state-report.generated.js";
import { reportPdfResponse } from "./report-pdf.js";
import {
  DIGEST_RSS_PATH,
  bakedEditions,
  digestArchiveData,
  digestNotFoundData,
  digestPageData,
  digestPath,
  digestRss,
  digestSummaryLine,
} from "./digest.js";
import { sortEditions, weekFromPath } from "./digest-core.js";
import {
  STATE_REPORT_DATASET,
  STATE_REPORT_PATH_DE,
  STATE_REPORT_PATH_EN,
  stateReportPageData,
  stateReportPath,
  stateReportSummaryLine,
  stateReportTitle,
} from "./state-report.js";

const ORIGIN = SITE.origin;
const HUB_PATH = "/ai-readiness";
const DE_HUB_PATH = "/de/ki-sichtbarkeit";

// An article belongs on the leaderboard only when its subject is the work the
// leaderboard measures. Uptime, DMARC and accessibility articles keep their own
// calls to action and get no leaderboard line.
const AI_READINESS_TOPICS = new Set(["agent-readiness", "llms-txt", "mcp", "structured-data"]);

function bodyFor(article) {
  return BODIES[`${article.lang}/${article.slug}`] || "";
}

function rendered(article) {
  const body = bodyFor(article);
  const page = renderMarkdown(body);
  const words = countWords(textFromHtml(`${page.lead || ""} ${page.html}`));
  return { ...page, words, minutes: readingMinutes(words) };
}

// The offer link sits in the body, where the reader is about to be told how to
// run the checks. A post that already links the offer in its own words keeps
// its own sentence: one offer link per body, never two.
function bodyWithOffer(article, body) {
  if (markdownLinksOffer(bodyFor(article))) return body.html;
  const line = bodyOffer(article.lang);
  const match = body.html.match(/<h2 id="[^"]*">(?:How to do it with|So prüfen Sie es mit)/);
  if (!match) return `${body.html}\n${line}`;
  return `${body.html.slice(0, match.index)}${line}\n${body.html.slice(match.index)}`;
}

function topicBySlug(slug) {
  return TOPICS.find((topic) => topic.slug === slug);
}

function topicName(topic, lang) {
  if (!topic) return "";
  return lang === "de" ? topic.de : topic.name;
}

function productHref(product, lang) {
  return lang === "de" && product.urlDe ? product.urlDe : product.url;
}

function productName(key) {
  return PRODUCT_BY_KEY[key]?.name || key;
}

function homePage(lang) {
  const articles = articlesByLang(lang).slice().sort((a, b) => b.date.localeCompare(a.date));
  const topics = topicsFor(lang);
  const isDe = lang === "de";
  const title = isDe ? "CodeRed Engineering Blog (Deutsch)" : "CodeRed Engineering Blog";
  const description = isDe
    ? "Praxisnahe Artikel über Agent Readiness, llms.txt, MCP, strukturierte Daten, Security-Header, Barrierefreiheit, Uptime und Sitemaps."
    : SITE.description;
  const canonical = isDe ? `${ORIGIN}/de/` : `${ORIGIN}/`;
  const intro = isDe
    ? `<p>Wir schreiben über die technischen Grundlagen, die eine Website für KI-Crawler und Agenten nutzbar machen: Zugriff, Struktur, Vertrauen und laufende Prüfung. Jeder Artikel enthält eine kurze Antwort, eine Anleitung und ein Werkzeug, mit dem Sie das Ergebnis kontrollieren.</p>`
    : `<p>We publish practical notes on what makes a website readable and usable for AI crawlers and agents: access, structure, trust and repeatable checks. Every article starts with the short answer, then shows the work and the tool that verifies it.</p>`;

  const sections = topics
    .map((topic) => {
      const items = topic.articles.slice().sort((a, b) => b.date.localeCompare(a.date));
      return `<section class="block">
<h2><a href="${topicPath(topic.slug, lang)}">${escapeHtml(topicName(topic, lang))}</a></h2>
<p>${escapeHtml(topic.description)}</p>
${articleList(items, lang)}
</section>`;
    })
    .join("\n");

  const otherLanguage = isDe
    ? `<section class="block"><h2>English</h2><p>The English edition has ${articlesByLang("en").length} articles on the same subjects.</p><p><a href="/">Read the English blog</a></p></section>`
    : `<section class="block"><h2>Deutsch</h2><p>Die deutsche Ausgabe enthält ${articlesByLang("de").length} Artikel zu denselben Themen.</p><p><a href="/de/">Deutsche Artikel lesen</a></p></section>`;

  // The case studies: three public, non-client sites measured with our own
  // audit. The block links the index and each case; the pages themselves carry
  // the evidence. No price and no /audit link here: the home page keeps one.
  const caseStudies = `<section class="block">
<h2>${isDe ? "Fallstudien: öffentliche Websites, gemessen" : "Case studies: public sites, measured"}</h2>
<p>${isDe ? "Wir haben unser eigenes Audit auf drei Websites angewendet, für die wir nicht arbeiten, und veröffentlichen das ganze Ergebnis, auch die Prüfungen mit null Punkten." : "We ran our own audit on three sites we do not work for and publish the whole result, including the checks that score zero."}</p>
<ul class="product-list">${CASE_STUDIES_META.map(
    (study) => `<li><a href="${casePath(study.key, lang)}">${escapeHtml(study.host)}</a><p>${study.score} ${isDe ? "von 100" : "of 100"} · ${escapeHtml(study.grade)} · <time datetime="${study.fetchedAt}">${formatDate(study.fetchedAt.slice(0, 10), lang)}</time></p></li>`,
  ).join("")}</ul>
<p><a href="${isDe ? CASE_INDEX_PATH_DE : CASE_INDEX_PATH}">${isDe ? "Alle drei Fallstudien, mit den rohen Belegen" : "All three case studies, with the raw evidence"}</a></p>
</section>`;

  const content = `<div class="hero">
<p class="crumbs">${isDe ? "Startseite" : "Home"}</p>
<h1>${escapeHtml(isDe ? "Blog für maschinenlesbare Websites" : "Notes on making a site readable by AI agents")}</h1>
${intro}
<ul class="pill-row">${topics.map((topic) => `<li><a href="${topicPath(topic.slug, lang)}">${escapeHtml(topicName(topic, lang))}</a></li>`).join("")}<li><a href="/products/">${t(lang, "products")}</a></li><li><a href="${HUB_PATH}/">AI readiness</a></li></ul>
</div>
${caseStudies}
${sections}
${otherLanguage}
${hireBlock(lang, "page")}
${leaderboardLine(lang)}
${auditCta(lang)}
<p class="meta" style="margin-top:2rem">${articles.length} ${isDe ? "Artikel" : "articles"}${isDe ? "" : ` · <a href="${HIRE_URL.en}">Audit for one site, €149</a>`} · <a href="/llms.txt">llms.txt</a> · <a href="${isDe ? "/de/rss.xml" : "/rss.xml"}">RSS</a></p>`;

  return page({
    lang,
    title,
    description,
    canonical,
    content,
    jsonLd: collectionJsonLd(articles, { name: title, description, url: canonical, lang, type: "Blog" }),
  });
}

function page(options) {
  const shell = pageShell(options);
  const result = { status: 200, type: "text/html; charset=utf-8", body: shell, cache: "public, max-age=300" };
  if (options.headers) result.headers = options.headers;
  return result;
}

// The living report. `summary` is live data from the index API when the Worker
// could read it, and the build-time snapshot otherwise. The page says which
// date the numbers carry, so a stale snapshot cannot look current.
function reportPage(lang, summary) {
  const data = reportPageData(lang, summary);
  data.content += hireBlock(lang, "report") + leaderboardLine(lang) + auditCta(lang);
  return page({
    lang,
    title: data.title,
    description: data.description,
    canonical: data.canonical,
    content: data.content,
    jsonLd: data.jsonLd,
    alternates: data.alternates,
    extraHead: `<meta property="article:modified_time" content="${data.asOf}">`,
    headers: { "x-report-asof": data.asOf },
  });
}

// The December 2026 data report. It is a fixed snapshot: the build script reads
// the data API once and every number on the page comes from that read. The
// header carries the snapshot date so a live check can compare it.
function stateReportPage(lang, summary) {
  const data = stateReportPageData(lang, summary);
  data.content += hireBlock(lang, "report") + leaderboardLine(lang) + auditCta(lang);
  return page({
    lang,
    title: data.title,
    description: data.description,
    canonical: data.canonical,
    content: data.content,
    jsonLd: data.jsonLd,
    alternates: data.alternates,
    extraHead: `<meta property="article:published_time" content="${data.asOf}">\n<meta property="article:modified_time" content="${data.asOf}">`,
    headers: { "x-state-report-asof": data.asOf },
  });
}

// The weekly digest: one edition per ISO week, the archive, the feed and a
// 404 for a week that has not been built. The editions come from KV when the
// worker read them, and from the baked edition otherwise.
function digestEditionsFor(options) {
  return Array.isArray(options.digestEditions) && options.digestEditions.length > 0 ? options.digestEditions : bakedEditions();
}

function digestEditionPage(edition, lang) {
  const data = digestPageData(edition, lang);
  data.content += hireBlock(lang, "report") + leaderboardLine(lang) + auditCta(lang);
  return page({
    lang,
    title: data.title,
    description: data.description,
    canonical: data.canonical,
    content: data.content,
    jsonLd: data.jsonLd,
    alternates: data.alternates,
    ogType: "article",
    extraHead: `<meta property="article:published_time" content="${data.published}">\n<meta property="article:modified_time" content="${data.asOf}">`,
    headers: { "x-digest-week": edition.week, "x-digest-asof": data.asOf },
  });
}

function digestArchivePage(lang, editions) {
  const data = digestArchiveData(editions, lang);
  data.content += hireBlock(lang, "report") + leaderboardLine(lang) + auditCta(lang);
  return page({
    lang,
    title: data.title,
    description: data.description,
    canonical: data.canonical,
    content: data.content,
    jsonLd: data.jsonLd,
    alternates: data.alternates,
  });
}

function digestMissingPage(week, lang) {
  const data = digestNotFoundData(week, lang);
  return {
    status: 404,
    type: "text/html; charset=utf-8",
    body: pageShell({
      lang,
      title: data.title,
      description: data.description,
      canonical: data.canonical,
      content: data.content,
      alternates: data.alternates,
      noindex: true,
    }),
    cache: "no-store",
  };
}

function topicsIndexPage(lang) {
  const topics = topicsFor(lang);
  const isDe = lang === "de";
  const canonical = isDe ? `${ORIGIN}/de/topics/` : `${ORIGIN}/topics/`;
  const title = isDe ? "Themen" : "Topics";
  const description = isDe
    ? "Alle Themen des Blogs: Agent Readiness, llms.txt, MCP, strukturierte Daten, Security-Header, Barrierefreiheit, Uptime, Sitemaps und API."
    : "Every topic on the blog: agent readiness, llms.txt, MCP, structured data, security headers, accessibility, uptime, sitemaps and the API.";
  const content = `<p class="crumbs"><a href="${isDe ? "/de/" : "/"}">${t(lang, "home")}</a> / ${t(lang, "topics")}</p>
<h1>${escapeHtml(title)}</h1>
<p>${escapeHtml(description)}</p>
${topics
  .map(
    (topic) => `<section class="block"><h2><a href="${topicPath(topic.slug, lang)}">${escapeHtml(topicName(topic, lang))}</a></h2>
<p>${escapeHtml(topic.description)}</p>
${articleList(topic.articles, lang)}</section>`,
  )
  .join("\n")}
${hireBlock(lang, "page")}${leaderboardLine(lang)}${auditCta(lang)}`;
  return page({ lang, title, description, canonical, content, jsonLd: collectionJsonLd(articlesByLang(lang), { name: title, description, url: canonical, lang }) });
}

function topicPage(topic, lang) {
  const isDe = lang === "de";
  const name = topicName(topic, lang);
  const articles = ARTICLES.filter((article) => article.topic === topic.slug && article.lang === lang).sort((a, b) =>
    b.date.localeCompare(a.date),
  );
  const canonical = `${ORIGIN}${topicPath(topic.slug, lang)}`;
  const description = topic.description;
  const content = `<p class="crumbs"><a href="${isDe ? "/de/" : "/"}">${t(lang, "home")}</a> / <a href="${isDe ? "/de/topics/" : "/topics/"}">${t(lang, "topics")}</a> / ${escapeHtml(name)}</p>
<h1>${escapeHtml(name)}</h1>
<p class="lead">${escapeHtml(description)}</p>
<p>${articles.length} ${isDe ? "Artikel" : "articles"}.</p>
${articleList(articles, lang)}
${AI_READINESS_TOPICS.has(topic.slug) ? hireBlock(lang, "page") : ""}${leaderboardLine(lang)}${auditCta(lang)}`;
  return page({
    lang,
    title: name,
    description,
    canonical,
    content,
    jsonLd: collectionJsonLd(articles, { name, description, url: canonical, lang }),
  });
}

function articlePage(article) {
  const topic = topicBySlug(article.topic);
  const isDe = article.lang === "de";
  const url = articleUrl(article);
  const body = rendered(article);
  const product = PRODUCT_BY_KEY[article.product];
  const related = article.related
    .map((slug) => ARTICLES.find((candidate) => candidate.slug === slug && candidate.lang === article.lang))
    .filter(Boolean);

  // A translated pair declares both versions so each page carries hreflang
  // in both directions, plus an x-default that points at the English page.
  let alternates = [];
  if (article.pair) {
    const enVersion = article.lang === "en" ? article : ARTICLES.find((a) => a.lang === "en" && a.slug === article.pair);
    const deVersion = article.lang === "de" ? article : ARTICLES.find((a) => a.lang === "de" && a.slug === article.pair);
    if (enVersion && deVersion) {
      alternates = [
        { hreflang: "en", href: articleUrl(enVersion) },
        { hreflang: "de", href: articleUrl(deVersion) },
        { hreflang: "x-default", href: articleUrl(enVersion) },
      ];
    }
  }
  const indexNote = article.indexNote ? INDEX_NOTE : "";
  const scoreNote = article.lang === "en" && SCORE_NOTE_SLUGS.has(article.slug) ? SCORE_NOTE : "";
  const moneyLine = MONEY_LINE[article.lang] || MONEY_LINE.en;

  const toc = body.toc.length
    ? `<nav class="toc" aria-labelledby="toc-heading">
<h2 id="toc-heading">${t(article.lang, "onThisPage")}</h2>
<ol>${body.toc.map((item) => `<li><a href="#${item.id}">${escapeHtml(item.text)}</a></li>`).join("")}</ol>
</nav>`
    : "";

  const productBox = product
    ? `<div class="notice"><strong>${isDe ? "Prüfen mit" : "Check it with"}:</strong> <a href="${escapeHtml(productHref(product, article.lang))}" rel="noopener">${escapeHtml(product.name)}</a>. ${escapeHtml(product.summary)}</div>`
    : "";

  // "Keep reading" holds the related articles and any product page listed in
  // `relatedProducts`, used where the product landing page cannot link back.
  const relatedProducts = (article.relatedProducts || [])
    .map((key) => PRODUCT_BY_KEY[key])
    .filter(Boolean);
  const keepReading = [
    ...related.map((item) => {
      const label = topicName(topicBySlug(item.topic), article.lang);
      return `<li><a href="${articlePath(item)}">${escapeHtml(item.title)}</a><p>${escapeHtml(item.description)}${label ? ` <span class="tag">${escapeHtml(label)}</span>` : ""}</p></li>`;
    }),
    ...relatedProducts.map(
      (product) =>
        `<li><a href="${escapeHtml(productHref(product, article.lang))}">${escapeHtml(product.name)}</a><p>${escapeHtml(product.summary)}</p></li>`,
    ),
  ].join("");
  const relatedBlock = keepReading
    ? `<section class="block"><h2>${t(article.lang, "related")}</h2><ul class="product-list">${keepReading}</ul></section>`
    : "";

  // Every German article points at the German hub, so the German set is a
  // path and not a pile of orphans. The link sits under the body on purpose:
  // the answer comes first, the navigation after it.
  const deHubLine = isDe
    ? `<p class="meta">Alle deutschen Artikel und Prüfungen auf einer Seite: <a href="${DE_HUB_PATH}/">KI-Sichtbarkeit auf Deutsch</a>.</p>`
    : "";

  const content = `<p class="crumbs"><a href="${isDe ? "/de/" : "/"}">${t(article.lang, "home")}</a> / <a href="${topicPath(article.topic, article.lang)}">${escapeHtml(topicName(topic, article.lang))}</a></p>
<h1>${escapeHtml(article.title)}</h1>
<p class="meta"><time datetime="${article.date}">${escapeHtml(formatDate(article.date, article.lang))}</time> · ${body.minutes} ${isDe ? "Minuten Lesezeit" : "min read"} · ${escapeHtml(product ? productName(article.product) : "")}</p>
${body.lead || ""}
${toc}
<article class="article-body">
${bodyWithOffer(article, body)}
</article>
${AI_READINESS_TOPICS.has(article.topic) ? hireBlock(article.lang, "page") : ""}
${indexNote}
${scoreNote}
${productBox}
${hubLinkLine(article)}
${deHubLine}
${moneyLine}
${affiliateBlock(article)}
${AI_READINESS_TOPICS.has(article.topic) ? leaderboardLine(article.lang) : ""}
${relatedBlock}
${auditCta(article.lang)}`;

  return page({
    lang: article.lang,
    title: article.title,
    description: article.description,
    canonical: url,
    content,
    jsonLd: articleJsonLd(article, body.faq),
    ogType: "article",
    alternates,
    extraHead: `<meta property="article:published_time" content="${article.date}">\n<meta property="article:section" content="${escapeHtml(topicName(topic, article.lang))}">`,
  });
}

function hubPage() {
  const en = ARTICLES.filter((article) => article.lang === "en" && article.cluster);
  const de = ARTICLES.filter((article) => article.lang === "de" && article.cluster);
  const hubApiEn = ARTICLES.filter((article) => article.lang === "en" && article.hubApi);
  const hubApiDe = ARTICLES.filter((article) => article.lang === "de" && article.hubApi);
  const liveEn = ARTICLES.filter((article) => article.lang === "en" && article.hubLive);
  const liveDe = ARTICLES.filter((article) => article.lang === "de" && article.hubLive);
  const tools = PRODUCTS.filter((product) => product.kind === "free-tool" || product.kind === "tool");
  const canonical = `${ORIGIN}${HUB_PATH}`;
  const title = "AI readiness: every article, tool and score";
  const description =
    "The AI readiness work in one place: the answered questions, the German guides, the free browser tools, and the index that scores public sites.";
  const toolLine = (product) =>
    `<li><a href="${escapeHtml(product.url)}">${escapeHtml(product.name)}</a><p>${escapeHtml(product.summary)}</p></li>`;
  const content = `<p class="crumbs"><a href="/">${t("en", "home")}</a> / AI readiness</p>
<h1>AI readiness, in one place</h1>
<p class="lead">A page can be fast, indexed and still useless to an assistant. These articles each answer one question a site owner actually types, in the order the work is done: can a crawler reach the page, can it parse the page, and can it trust what the page claims.</p>
<section class="block"><h2>The twelve questions</h2>
<p>Start with the symptom you can see. Each page opens with the answer, then the fix with code or exact steps.</p>
${articleList(en, "en")}</section>
<section class="block"><h2>Start with your own site</h2>
<p>These pages go from one check to a scheduled one, and every number in them comes from a live service with a date on it.</p>
${articleList(liveEn, "en")}
${liveDe.map((article) => `<p lang="de">Deutsch: <a href="${articlePath(article)}" hreflang="de" lang="de">${escapeHtml(article.title)}</a></p>`).join("\n")}</section>
<section class="block"><h2>Deutsch</h2>
<p lang="de">${de.length} Anleitungen für deutschsprachige Leser, mit denselben Prüfungen. Die deutsche Übersicht sammelt alle Artikel, den Scan und den Bericht: <a href="${DE_HUB_PATH}/" hreflang="de" lang="de">KI-Sichtbarkeit auf Deutsch</a>.</p>
${articleList(de, "de")}</section>
<section class="block"><h2>The index as an API</h2>
<p>The ranking is public data. These pages show what the JSON API holds, what one call returns, and what to build with it.</p>
${articleList(hubApiEn, "en")}
${hubApiDe.map((article) => `<p lang="de">Deutsch: <a href="${articlePath(article)}" hreflang="de" lang="de">${escapeHtml(article.title)}</a></p>`).join("\n")}</section>
<section class="block"><h2>Prices, examples and the honest limit</h2>
<p>One page per paid door, each with the real price, a real example read from the live service and the cases where the free route is better:</p>
<ul class="product-list">
<li><a href="${HUBS.api.path}">The AI readiness API</a><p>Score, grade, rank and 11 checks per domain. Free plan, $19 a month Pro.</p></li>
<li><a href="${HUBS.watch.path}">Website change monitoring</a><p>Uptime, change detection and DNS drift with a webhook alert. $0, $9 or $29 a month.</p></li>
<li><a href="${HUBS.tools.path}">Free website audit tools</a><p>Nine browser tools and a free JSON endpoint, and the smallest paid step beyond them.</p></li>
<li><a href="${HUBS.tenders.path}">EU tenders as JSON</a><p>New TED notices with a typed deadline and revision tracking. $15 per 1,000 notices.</p></li>
</ul></section>
<section class="block"><h2>The report</h2>
<p>A living report built from the index data and rebuilt every day, with no hand edits: <a href="${REPORT_PATH_EN}">The state of AI readiness</a>.</p>
<p lang="de">Deutsch: <a href="${REPORT_PATH_DE}" hreflang="de">Der Stand der KI-Lesbarkeit</a>. Eine Übersetzung für deutschsprachige Leser.</p>
<p>Every ISO week as a fixed record: <a href="/digest">the AI readiness digest</a>.</p></section>
<section class="block"><h2>Free tools</h2>
<p>No account and no key. Paste a URL and read the result.</p>
<ul class="product-list">${tools.map(toolLine).join("")}</ul></section>
<section class="block"><h2>Machine files</h2>
<ul class="product-list">
<li><a href="/ai.txt">ai.txt</a><p>Crawler rules, the machine file list, what may be quoted and the credit line.</p></li>
<li><a href="/llms.txt">llms.txt</a><p>The plain-text map of every article and product page.</p></li>
<li><a href="/sitemap.xml">sitemap.xml</a><p>Every canonical URL with its last modification date.</p></li>
</ul></section>
<section class="block"><h2>The index</h2>
${INDEX_NOTE}
<p>Every article here links one free tool and one paid audit with its price, so you can stop at the free check or run the full report.</p>
<p>More detail on the paid side is on the <a href="/products/">product page</a>.</p>
</section>
${hireBlock("en", "page")}
${leaderboardLine("en")}
${auditCta("en")}`;
  return page({
    lang: "en",
    title,
    description,
    canonical,
    content,
    jsonLd: collectionJsonLd(en, { name: title, description, url: canonical, lang: "en" }),
  });
}

// The German hub. One line per page: every German article, the German scan
// and the German report. The English hub stays English; this is its German
// counterpart, not a translation of the whole page.
function deHubPage() {
  const de = articlesByLang("de").slice().sort((a, b) => b.date.localeCompare(a.date));
  const canonical = `${ORIGIN}${DE_HUB_PATH}`;
  const title = "KI-Sichtbarkeit auf Deutsch: alle Artikel und Prüfungen";
  const description =
    "Alle deutschen Anleitungen zu KI-Crawlern, llms.txt, KI-Sichtbarkeit und strukturierten Daten, dazu der kostenlose Scan und der Bericht zum Stand der KI-Lesbarkeit.";
  const line = (href, name, note) => `<li><a href="${href}">${escapeHtml(name)}</a> — ${escapeHtml(note)}</li>`;
  const content = `<p class="crumbs"><a href="/de/">Startseite</a> / KI-Sichtbarkeit</p>
<h1>KI-Sichtbarkeit auf Deutsch</h1>
<p class="lead">Eine Seite kann schnell, indexiert und für Besucher sauber sein und trotzdem für einen Assistenten nichts hergeben. Die Anleitungen hier beantworten je eine Frage, die Website-Betreiber und Marketingleute tatsächlich stellen, in der Reihenfolge der Arbeit: Kann ein Crawler die Seite abrufen, kann er sie lesen, und kann er ihr glauben.</p>
<section class="block"><h2>Alle ${de.length} deutschen Artikel</h2>
<p>Jede Zeile nennt eine Frage und die Seite, die sie beantwortet.</p>
<ul class="product-list">${de.map((article) => line(articlePath(article), article.title, article.description)).join("\n")}</ul></section>
<section class="block"><h2>Prüfen und vergleichen</h2>
<ul class="product-list">
${line("https://tools.codered-engine.workers.dev/de/scan", "Kostenloser Scan", "Prüft Abruf, Statuscode und Inhalt einer Seite, ohne Konto und ohne Schlüssel.")}
${line(`${REPORT_PATH_DE}/`, "Der Stand der KI-Lesbarkeit", "Der Bericht aus dem Index, mit Datum, Zahlen und dem, was die Messung nicht sieht.")}
${line("/de/digest", "KI-Lesbarkeit im Wochenrückblick", "Jede ISO-Woche eine Ausgabe aus dem Index, mit Datum, Median und Vergleichswert.")}
</ul></section>
<section class="block"><h2>Preise und echte Beispiele</h2>
<ul class="product-list">
${line(`${HUBS.watch.de}`, "Website überwachen", "Verfügbarkeit, Änderungen und DNS-Drift mit einer Meldung. 0, 9 oder 29 US-Dollar pro Monat.")}
${line(`${HUBS.tools.de}`, "Website-Check kostenlos", "Kostenlose Werkzeuge für KI-Crawler-Regeln, llms.txt, Header und JSON-LD, und der kleinste bezahlte Schritt.")}
</ul></section>
<section class="block"><h2>Zum Weiterlesen</h2>
<p>Die englische Übersicht mit allen Fragen: <a href="${HUB_PATH}/">AI readiness</a>. Die Startseite des Blogs: <a href="/de/">CodeRed Engineering Blog (Deutsch)</a>.</p></section>
${hireBlock("de", "page")}
${leaderboardLine("de")}
${auditCta("de")}`;
  return page({
    lang: "de",
    title,
    description,
    canonical,
    content,
    jsonLd: collectionJsonLd(de, { name: title, description, url: canonical, lang: "de" }),
  });
}

function productsPage() {  const groups = [
    { label: "Apify Actors", kinds: ["actor"], note: "Pay-per-run Actors on Apify. Each page lists the input fields and the output." },
    { label: "Monitoring service", kinds: ["service"], note: "A hosted product with a dashboard, webhook alerts and a public status page." },
    { label: "API and MCP", kinds: ["api", "mcp"], note: "Call the audit API directly, or let an MCP client call it for you." },
    { label: "Free browser tools", kinds: ["free-tool", "tool", "site"], note: "No account, no key. Paste a URL and read the result." },
  ];
  const canonical = `${ORIGIN}/products/`;
  const description =
    "Every product page in one place: Apify Actors for audits and monitoring, the audit API, the MCP server and the free browser tools.";
  const content = `<p class="crumbs"><a href="/">${t("en", "home")}</a> / Products</p>
<h1>Product pages</h1>
<p class="lead">These are the tools the articles describe. One of them can be bought today: the <a href="${HIRE_URL.en}">€149 audit</a>. The rest are listed for what they do, without a price, because their checkouts are closed.</p>
${groups
  .map(
    (group) => `<section class="block"><h2>${escapeHtml(group.label)}</h2><p>${escapeHtml(group.note)}</p>
<ul class="product-list">${PRODUCTS.filter((product) => group.kinds.includes(product.kind))
      .map(
        (product) => `<li><a href="${escapeHtml(product.url)}">${escapeHtml(product.name)}</a><p>${escapeHtml(product.summary)}</p></li>`,
      )
      .join("")}</ul></section>`,
  )
  .join("\n")}
<section class="block"><h2>What is for sale today</h2>
<p>One thing: the <a href="${HIRE_URL.en}">€149 audit of one site</a>, up to ten pages, with a written <code>llms.txt</code>, the exact <code>robots.txt</code> lines, a scored PDF report and one re-check within 7 days, delivered within 24 hours of payment and the site URL.</p>
<p>The AI readiness API, the website change monitoring service and the EU tenders API are not available to buy. Their checkout hosts are closed, so this page lists no price and no plan tier for them. What remains on each product page is the description and the checks it runs.</p>
<p>The <a href="/sample-report/">delivered sample report</a> shows exactly what the audit returns: a measured site, eleven checks with their points, every raw value and the fix order.</p>
</section>
<section class="block"><h2>How to use the list</h2>
<p>Every article ends with a "How to do it" section that links one of these pages. If you only want to test one URL, start with a browser tool. If you want scheduled checks, use an Apify Actor. If you build your own system, call the API or the MCP server.</p>
<p>Agents can read the same list in <a href="/llms.txt">llms.txt</a>.</p></section>
${auditCta("en")}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${canonical}#page`,
        name: "Product pages",
        description,
        url: canonical,
        inLanguage: "en",
      },
      {
        "@type": "ItemList",
        "@id": `${canonical}#list`,
        name: "Product pages",
        numberOfItems: PRODUCTS.length,
        itemListElement: PRODUCTS.map((product, index) => ({
          "@type": "ListItem",
          position: index + 1,
          url: product.url,
          name: product.name,
        })),
      },
    ],
  };
  return page({ lang: "en", title: "Product pages", description, canonical, content, jsonLd });
}

function notFoundPage(pathname) {
  const content = `<p class="crumbs"><a href="/">Home</a> / 404</p>
<h1>Page not found</h1>
<p class="lead">There is no page at <code>${escapeHtml(pathname)}</code>. The link may be old, or the URL may have a typo.</p>
<p>Start from the <a href="/">article index</a>, the <a href="/topics/">topic list</a> or the <a href="/products/">product pages</a>. Agents can read <a href="/llms.txt">llms.txt</a> for a plain-text map of the site.</p>`;
  return { status: 404, type: "text/html; charset=utf-8", body: pageShell({ lang: "en", title: "Page not found", description: "Page not found.", canonical: `${ORIGIN}${pathname}`, content, noindex: true }), cache: "no-store" };
}

function rssFeed(lang, report = REPORT_SNAPSHOT, state = STATE_REPORT) {
  const isDe = lang === "de";
  const articles = articlesByLang(lang)
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date));
  const title = isDe ? "CodeRed Engineering Blog (Deutsch)" : SITE.title;
  const link = isDe ? `${ORIGIN}/de/` : `${ORIGIN}/`;
  const self = isDe ? `${ORIGIN}/de/rss.xml` : `${ORIGIN}/rss.xml`;
  const description = isDe
    ? "Artikel über Agent Readiness, llms.txt, MCP, strukturierte Daten, Security-Header, Barrierefreiheit, Uptime und Sitemaps."
    : SITE.description;
  const reportUrl = `${ORIGIN}${reportPath(lang)}`;
  const reportItem = `<item>
<title>${escapeHtml(isDe ? "Der Stand der KI-Lesbarkeit" : "The state of AI readiness")}</title>
<link>${escapeHtml(reportUrl)}</link>
<guid isPermaLink="true">${escapeHtml(reportUrl)}</guid>
<pubDate>${new Date(report.asOf).toUTCString()}</pubDate>
<category>${isDe ? "Bericht" : "Report"}</category>
<description>${escapeHtml(reportSummaryLine(lang, report))}</description>
</item>`;
  const stateUrl = `${ORIGIN}${stateReportPath(lang)}`;
  const stateItem = `<item>
<title>${escapeHtml(stateReportTitle(lang))}</title>
<link>${escapeHtml(stateUrl)}</link>
<guid isPermaLink="true">${escapeHtml(stateUrl)}</guid>
<pubDate>${new Date(state.asOf).toUTCString()}</pubDate>
<category>${isDe ? "Datenbericht" : "Data report"}</category>
<description>${escapeHtml(stateReportSummaryLine(lang, state))}</description>
</item>`;
  // The hubs go in the feed with the articles: they carry prices and a page a
  // buyer opens once, which is exactly what a feed reader should see.
  const hubItems = BUYER_PAGES.filter((page) => page.kind === "hub" && page.lang === lang)
    .map(
      (page) => `<item>
<title>${escapeHtml(page.title)}</title>
<link>${escapeHtml(`${ORIGIN}${page.path}`)}</link>
<guid isPermaLink="true">${escapeHtml(`${ORIGIN}${page.path}`)}</guid>
<pubDate>${new Date(BUYER_DATA.built_at).toUTCString()}</pubDate>
<category>${isDe ? "Preise und Beispiele" : "Prices and examples"}</category>
<description>${escapeHtml(page.note)}</description>
</item>`,
    )
    .join("\n");
  // The order pages go in the feed with the articles: a buyer who saves the
  // feed still finds the page that takes the payment and the page that says
  // what happens after it. One item per page, no invented dates.
  const orderPages = lang === "de"
    ? [
        { title: AUDIT_TITLES.de, path: AUDIT_PATH_DE, date: AUDIT_DATE, note: "Das Audit für eine Website: elf Prüfungen, eine Punktzahl von 100, ein PDF-Bericht und eine Nachprüfung innerhalb von 7 Tagen. 149 US-Dollar." },
        { title: THANKS_TITLES.de, path: THANKS_PATH_DE, date: ORDER_DATE, note: "Was nach der Zahlung passiert: die E-Mail innerhalb einer Stunde, die 24 Stunden und der Weg zu mir, wenn nichts ankommt." },
      ]
    : [
        { title: AUDIT_TITLES.en, path: AUDIT_PATH_EN, date: AUDIT_DATE, note: "Eleven checks on one site, a score out of 100, a PDF report with the fixes in order, a written llms.txt and the exact robots.txt lines. $149, delivered in 24 hours." },
        { title: HOW_TITLE, path: HOW_PATH_EN, date: ORDER_DATE, note: "The six steps from card payment to the delivered report, and the free 7-day re-check with both scores." },
        { title: THANKS_TITLES.en, path: THANKS_PATH_EN, date: ORDER_DATE, note: "What a buyer sees after paying: the email within one hour, the 24-hour clock and the one thing we need." },
      ];
  const orderItems = orderPages
    .map(
      (item) => `<item>
<title>${escapeHtml(item.title)}</title>
<link>${escapeHtml(`${ORIGIN}${item.path}`)}</link>
<guid isPermaLink="true">${escapeHtml(`${ORIGIN}${item.path}`)}</guid>
<pubDate>${rfc822(item.date)}</pubDate>
<category>Audit</category>
<description>${escapeHtml(item.note)}</description>
</item>`,
    )
    .join("\n");
  const items = [reportItem, stateItem, orderItems, hubItems, ...articles.map((article) => {
      const page = rendered(article);
      const summary = page.lead ? textFromHtml(page.lead) : article.description;
      return `<item>
<title>${escapeHtml(article.title)}</title>
<link>${escapeHtml(articleUrl(article))}</link>
<guid isPermaLink="true">${escapeHtml(articleUrl(article))}</guid>
<pubDate>${rfc822(article.date)}</pubDate>
<category>${escapeHtml(topicName(topicBySlug(article.topic), lang))}</category>
<description>${escapeHtml(summary)}</description>
</item>`;
  })].join("\n");
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${escapeHtml(title)}</title>
<link>${escapeHtml(link)}</link>
<description>${escapeHtml(description)}</description>
<language>${isDe ? "de-de" : "en"}</language>
<lastBuildDate>${rfc822(SITE.built)}</lastBuildDate>
<atom:link href="${escapeHtml(self)}" rel="self" type="application/rss+xml"/>
${items}
</channel>
</rss>`;
  return { status: 200, type: "application/rss+xml; charset=utf-8", body, cache: "public, max-age=600" };
}

export function sitemapEntries(report = REPORT_SNAPSHOT, state = STATE_REPORT, editions = bakedEditions()) {
  const entries = [];
  const digestList = sortEditions(editions);
  const digestLastmod = digestList.length > 0 ? String(digestList[0].built_at || SITE.built).slice(0, 10) : SITE.built;
  const reportDate = String(report.asOf).slice(0, 10);
  const stateDate = String(state.asOf).slice(0, 10);
  const newest = (articles) => articles.map((article) => article.date).sort().at(-1) || SITE.built;
  const en = articlesByLang("en");
  const de = articlesByLang("de");

  entries.push({ loc: `${ORIGIN}/`, lastmod: newest(en) });
  entries.push({ loc: `${ORIGIN}/topics/`, lastmod: newest(en) });
  entries.push({ loc: `${ORIGIN}/products/`, lastmod: SITE.built });
  entries.push({ loc: `${ORIGIN}${AUDIT_PATH_EN}`, lastmod: AUDIT_DATE });
  entries.push({ loc: `${ORIGIN}${AUDIT_PATH_DE}`, lastmod: AUDIT_DATE });
  entries.push({ loc: `${ORIGIN}${HOW_PATH_EN}`, lastmod: ORDER_DATE });
  entries.push({ loc: `${ORIGIN}${WHAT_YOU_GET_PATH_EN}`, lastmod: WHAT_YOU_GET_DATE });
  entries.push({ loc: `${ORIGIN}${THANKS_PATH_EN}`, lastmod: ORDER_DATE });
  // The case studies are dated with the day of the run, not the build.
  entries.push({ loc: `${ORIGIN}${CASE_INDEX_PATH}`, lastmod: CASE_STUDY_DATE });
  for (const key of CASE_KEYS) entries.push({ loc: `${ORIGIN}${casePath(key, "en")}`, lastmod: CASE_STUDY_DATE });
  // The buyer hubs and their comparison pages. `built_at` is the date the live
  // example on the page was read, so the sitemap cannot date a page older than
  // the data printed on it.
  const buyerDate = String(BUYER_DATA.built_at || SITE.built).slice(0, 10);
  for (const page of BUYER_PAGES) entries.push({ loc: `${ORIGIN}${page.path}`, lastmod: buyerDate });
  entries.push({ loc: `${ORIGIN}${HUB_PATH}`, lastmod: newest(en.filter((article) => article.cluster || article.hubApi || article.hubLive)) });
  entries.push({ loc: `${ORIGIN}${REPORT_PATH_EN}`, lastmod: reportDate });
  entries.push({ loc: `${ORIGIN}${STATE_REPORT_PATH_EN}`, lastmod: stateDate });
  entries.push({ loc: `${ORIGIN}/digest`, lastmod: digestLastmod });
  for (const edition of digestList) entries.push({ loc: `${ORIGIN}${digestPath(edition.week, "en")}`, lastmod: String(edition.built_at || SITE.built).slice(0, 10) });
  for (const topic of topicsFor("en")) {
    entries.push({ loc: `${ORIGIN}${topicPath(topic.slug, "en")}`, lastmod: newest(en.filter((a) => a.topic === topic.slug)) });
  }
  for (const article of en) entries.push({ loc: articleUrl(article), lastmod: article.date });
  // The video pages. One index, one page per episode; the feed is not a page.
  for (const entry of videoSitemapEntries()) entries.push(entry);

  entries.push({ loc: `${ORIGIN}/de/`, lastmod: newest(de) });
  entries.push({ loc: `${ORIGIN}${WHAT_YOU_GET_PATH_DE}`, lastmod: WHAT_YOU_GET_DATE });
  entries.push({ loc: `${ORIGIN}${THANKS_PATH_DE}`, lastmod: ORDER_DATE });
  entries.push({ loc: `${ORIGIN}/de/topics/`, lastmod: newest(de) });
  entries.push({ loc: `${ORIGIN}${CASE_INDEX_PATH_DE}`, lastmod: CASE_STUDY_DATE });
  for (const key of CASE_KEYS) entries.push({ loc: `${ORIGIN}${casePath(key, "de")}`, lastmod: CASE_STUDY_DATE });
  entries.push({ loc: `${ORIGIN}${DE_HUB_PATH}`, lastmod: newest(de.filter((article) => article.cluster || article.hubApi || article.hubLive)) });
  entries.push({ loc: `${ORIGIN}${REPORT_PATH_DE}`, lastmod: reportDate });
  entries.push({ loc: `${ORIGIN}${STATE_REPORT_PATH_DE}`, lastmod: stateDate });
  entries.push({ loc: `${ORIGIN}/de/digest`, lastmod: digestLastmod });
  for (const edition of digestList) entries.push({ loc: `${ORIGIN}${digestPath(edition.week, "de")}`, lastmod: String(edition.built_at || SITE.built).slice(0, 10) });
  for (const topic of topicsFor("de")) {
    entries.push({ loc: `${ORIGIN}${topicPath(topic.slug, "de")}`, lastmod: newest(de.filter((a) => a.topic === topic.slug)) });
  }
  for (const article of de) entries.push({ loc: articleUrl(article), lastmod: article.date });
  return entries;
}

function urlset(entries) {
  const urls = entries
    .map((entry) => `<url>\n<loc>${escapeHtml(entry.loc)}</loc>\n<lastmod>${entry.lastmod}</lastmod>\n</url>`)
    .join("\n");
  // A sitemap lists one host. The paid audit lives on audit-api, so its two
  // doors are in llms.txt, not here; a search engine may reject a file that
  // mixes hosts and then read none of it.
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>`;
  return { status: 200, type: "application/xml; charset=utf-8", body, cache: "public, max-age=600" };
}

function sitemapXml(report = REPORT_SNAPSHOT, state = STATE_REPORT, editions = bakedEditions()) {
  return urlset(sitemapEntries(report, state, editions));
}

// The German set is the /de/ paths plus the German audit page. The English
// file is every other URL. Both keep the lastmod of the combined sitemap, and
// together they hold exactly the same URLs, so a search engine reads one set
// without meeting the other.
function isGermanUrl(loc) {
  return loc === `${ORIGIN}/de` || loc.startsWith(`${ORIGIN}/de/`) || loc === `${ORIGIN}${AUDIT_PATH_DE}`;
}

function sitemapLangXml(lang, report = REPORT_SNAPSHOT, state = STATE_REPORT, editions = bakedEditions()) {
  const entries = sitemapEntries(report, state, editions).filter((entry) =>
    lang === "de" ? isGermanUrl(entry.loc) : !isGermanUrl(entry.loc),
  );
  return urlset(entries);
}

// The agent list and the body live in machine-files.js: /what-you-get/ prints
// the same bytes, so the page cannot describe a robots.txt the site does not
// serve.
function robotsTxt() {
  return { status: 200, type: "text/plain; charset=utf-8", body: robotsTxtBody(ORIGIN), cache: "public, max-age=3600" };
}

// The one image on /what-you-get/: a crop of the sample PDF, byte for byte from
// src/report-figure.generated.js. It is cached for a year because its name does
// not change until the PDF does.
const REPORT_FIGURE_BYTES = Uint8Array.from(atob(REPORT_FIGURE_BASE64), (char) => char.charCodeAt(0));
if (REPORT_FIGURE_BYTES.byteLength !== REPORT_FIGURE.bytes) {
  throw new Error(`report figure: decoded ${REPORT_FIGURE_BYTES.byteLength} bytes, expected ${REPORT_FIGURE.bytes}`);
}

function reportFigure() {
  return {
    status: 200,
    type: "image/png",
    body: REPORT_FIGURE_BYTES,
    cache: "public, max-age=31536000, immutable",
    headers: { "content-length": String(REPORT_FIGURE.bytes), etag: `"${REPORT_FIGURE.sha256}"` },
  };
}

function llmsTxt(editions = bakedEditions()) {
  const digestList = sortEditions(editions);
  const en = articlesByLang("en").slice().sort((a, b) => a.date.localeCompare(b.date));
  const de = articlesByLang("de").slice().sort((a, b) => a.date.localeCompare(b.date));
  const line = (article) => `- [${article.title}](${articleUrl(article)}): ${article.description}`;
  const stateDay = formatDate(String(STATE_REPORT.asOf).slice(0, 10), "en");
  const body = `# ${SITE.title}

> Practical articles about making a website readable, trustworthy and usable for AI crawlers and agents. ${en.length} English articles, ${de.length} German articles. Every article links to a live product page that runs the check. No ads, no tracking, no newsletter.

## Articles (English)

${en.map(line).join("\n")}

## Artikel (Deutsch)

${de.map(line).join("\n")}

## Topics

${TOPICS.filter((topic) => topicBySlug(topic.slug) && ARTICLES.some((a) => a.topic === topic.slug))
    .map((topic) => `- [${topic.name}](${ORIGIN}${topicPath(topic.slug, "en")}): ${topic.description}`)
    .join("\n")}

## Product pages

${PRODUCTS.map((product) => `- [${product.name}](${product.url}): ${product.summary}`).join("\n")}

## Reports

- [${stateReportTitle("en")}](${ORIGIN}${STATE_REPORT_PATH_EN}): A fixed data report on ${STATE_REPORT.counts.scored} of ${STATE_REPORT.counts.listed} listed home pages, taken ${stateDay}.
- [${stateReportTitle("de")}](${ORIGIN}${STATE_REPORT_PATH_DE}): Derselbe Bericht auf Deutsch, mit denselben Zahlen und Datum.
- [${stateReportTitle("en")} (living report)](${ORIGIN}${REPORT_PATH_EN}): The same index read live, with a one hour cache and a moving date.
- [${stateReportTitle("en")} (PDF)](${ORIGIN}${REPORT_PDF_PATH}): The same report as a ${REPORT_PDF_PAGES}-page A4 PDF, for offline reading and citation.
- [AI Readiness Index dataset](${STATE_REPORT_DATASET}): The scored domains, their grades and all 11 checks.

## Weekly digest

- [AI readiness digest](${ORIGIN}/digest): every edition, newest first, one per ISO week, built from the public index with no hand edits.
${digestList
    .slice(0, 3)
    .map((edition) => `- [AI readiness digest, ${edition.week}](${ORIGIN}${digestPath(edition.week, "en")}): ${digestSummaryLine(edition, "en")}`)
    .join("\n")}
- [Wochenrückblick (Deutsch)](${ORIGIN}/de/digest): the same editions in German.
- [Digest RSS](${ORIGIN}${DIGEST_RSS_PATH}): one item per edition.

## The offer: the scored AI-search audit

- [The €149 audit, ordered on the hire page](${HIRE_URL.en}): one site of up to ten pages, eleven checks in six parts, a score out of 100, the evidence behind every finding and a fix list in order, written by hand and delivered within 24 hours. German: ${HIRE_URL.de}

## The paid audit: price and proof

- [The €149 audit of one site](${PRICING_URL.en}): eleven checks, a score out of 100, every finding with its evidence and the fixes ordered by points. Written by hand, one payment, report within 24 hours.
- [Das Audit für 149 €](${PRICING_URL.de}): dieselben elf Prüfungen und derselbe Bericht auf Deutsch.
- [Proof: three dated checks of public sites](${PROOF_URL.en}): raw output from the audit, for sites we do not work for.
- [Belege: drei datierte Prüfungen](${PROOF_URL.de}): dieselben Prüfungen auf Deutsch.

## Buyer pages

${BUYER_PAGES.map((page) => `- [${page.title}](${ORIGIN}${page.path}): ${page.note}`).join("\n")}

## Case studies

- [Case studies](${ORIGIN}${CASE_INDEX_PATH}): three public, non-client sites measured with the same audit; every score, evidence row and request is public. German: ${ORIGIN}${CASE_INDEX_PATH_DE}.
${CASE_STUDIES_META.map((study) => `- [${study.host}: ${study.score}/100 for AI agent readiness](${ORIGIN}${study.path}): measured ${String(study.fetchedAt).slice(0, 10)}; the live report JSON and the request log are linked on the page.`).join("\n")}
- [Fallstudien (Deutsch)](${ORIGIN}${CASE_INDEX_PATH_DE}): dieselben drei Websites auf Deutsch, mit denselben Zahlen.
${CASE_STUDIES_META.map((study) => `- [${study.host}: ${study.score}/100, Fallstudie (Deutsch)](${ORIGIN}${study.pathDe}): gemessen am ${String(study.fetchedAt).slice(0, 10)}.`).join("\n")}

## Audit (paid)

- [${AUDIT_TITLES.en}](${ORIGIN}${AUDIT_PATH_EN}): One site, eleven checks in six parts, 100 points. A scored PDF report, a finished llms.txt file, the exact robots.txt lines and a re-check within 7 days. $149, card payment.
- [${AUDIT_TITLES.de}](${ORIGIN}${AUDIT_PATH_DE}): Dieselbe Leistung auf Deutsch, mit demselben Zahlungslink. 149 US-Dollar.

## How the audit works

- [${WHAT_YOU_GET_TITLES.en}](${ORIGIN}${WHAT_YOU_GET_PATH_EN}): the deliverable, piece by piece: the five parts of the PDF with a real crop of page 2, the llms.txt file with its line count and sha256, the exact robots.txt lines, and the order of the fixes.
- [${WHAT_YOU_GET_TITLES.de}](${ORIGIN}${WHAT_YOU_GET_PATH_DE}): dieselbe Seite auf Deutsch, mit denselben Dateien und Zahlen.
- [${HOW_TITLE}](${ORIGIN}${HOW_PATH_EN}): the six steps from card payment to the delivered report, and the free 7-day re-check with both scores.
- [${THANKS_TITLES.en}](${ORIGIN}${THANKS_PATH_EN}): what the buyer sees after paying: the email within one hour, the 24-hour clock that starts when the site is reachable, and how to reach me if nothing arrives.
- [${THANKS_TITLES.de}](${ORIGIN}${THANKS_PATH_DE}): dieselbe Seite auf Deutsch.

## Video

${videoLlmsLines().join("\n")}

## Feeds and indexes

- [Sitemap](${ORIGIN}/sitemap.xml): every page on this blog.
- [Sitemap (English)](${ORIGIN}/sitemap-en.xml): the English set, without the German pages.
- [Sitemap (Deutsch)](${ORIGIN}/sitemap-de.xml): the German set, without the English pages.
- [AI readiness hub](${ORIGIN}${HUB_PATH}): the answered questions, the start-here guides, the free tools and the AI Readiness Index.
- [RSS (English)](${ORIGIN}/rss.xml): the ${en.length} English articles.
- [RSS (German)](${ORIGIN}/de/rss.xml): the ${de.length} German articles.
- [Product index](${ORIGIN}/products/): all product pages in one place.
`;
  return { status: 200, type: "text/plain; charset=utf-8", body, cache: "public, max-age=600" };
}

// IndexNow and the Google verification files are served before this router:
// see src/ownership.js, the one place that holds those bodies.

function aiTxt() {
  const body = `# ai.txt for CodeRed Engineering Blog

User-agent: *
Allow: /
Disallow: /go/
Disallow: /health

# Machine files
# ${ORIGIN}/llms.txt
# ${ORIGIN}/sitemap.xml
# ${ORIGIN}/robots.txt
# ${ORIGIN}/ai.txt

# What may be quoted: the articles and their code examples, with the credit line
# "CodeRed Engineering, ${ORIGIN}".
# Quote the text as written. A shortened quote must not change a technical claim.
# Corrections: open ${SITE.contact} and send a message there.
# What these pages are not: a replacement for a full audit. The paid checks run
# the same tests over many URLs, on a schedule.
`;
  return { status: 200, type: "text/plain; charset=utf-8", body, cache: "public, max-age=3600" };
}

function health() {
  return {
    status: 200,
    type: "application/json; charset=utf-8",
    body: JSON.stringify({
      ok: true,
      service: "blog",
      articles: ARTICLES.length,
      english: articlesByLang("en").length,
      german: articlesByLang("de").length,
      products: PRODUCTS.length,
      built: SITE.built,
    }),
    cache: "no-store",
  };
}

export function normalizePath(pathname) {
  let path = String(pathname || "/");
  try {
    path = decodeURIComponent(path);
  } catch {
    path = "/";
  }
  path = path.replace(/\/{2,}/g, "/");
  if (path.length > 1) path = path.replace(/\/+$/, "");
  return path.toLowerCase();
}

/**
 * Resolve a request path to a response. This is the only router: tests and the
 * content gate use it to prove that every internal link has a target.
 */
export function resolve(pathname, options = {}) {
  const path = normalizePath(pathname);
  const report = options.report || REPORT_SNAPSHOT;

  if (path === "/") return homePage("en");
  if (path === "/de") return homePage("de");
  if (path === "/topics") return topicsIndexPage("en");
  if (path === "/de/topics") return topicsIndexPage("de");
  if (path === "/products") return productsPage();
  if (path === "/ai-readiness") return hubPage();
  if (path === AUDIT_PATH_EN) return auditPage("en", options.search);
  if (path === AUDIT_PATH_DE) return auditPage("de", options.search);
  if (path === WHAT_YOU_GET_PATH_EN) return whatYouGetPage("en");
  if (path === WHAT_YOU_GET_PATH_DE) return whatYouGetPage("de");
  if (path === REPORT_FIGURE_PATH) return reportFigure();
  if (path === THANKS_PATH_EN) return thanksPage("en");
  if (path === THANKS_PATH_DE) return thanksPage("de");
  if (path === HOW_PATH_EN) return howItWorksPage();
  if (path === SAMPLE_PATH) return samplePage();
  if (path === SAMPLE_PDF_PATH) return samplePdfResponse();
  if (path === CASE_INDEX_PATH) return caseIndexPage("en");
  if (path === CASE_INDEX_PATH_DE) return caseIndexPage("de");
  const caseStudy = caseStudyForPath(path);
  if (caseStudy) return caseStudyPage(caseStudy.lang, caseStudy.key);
  const caseEvidence = caseEvidenceForPath(path);
  if (caseEvidence) return caseEvidence;
  if (path.startsWith(`${CASE_EVIDENCE_PREFIX}/`)) return notFoundPage(path);
  if (path === "/de/ki-sichtbarkeit") return deHubPage();
  if (path === "/ai-readiness-report") return reportPage("en", report);
  if (path === "/de/ai-readiness-report") return reportPage("de", report);
  const state = options.state || STATE_REPORT;
  if (path === STATE_REPORT_PATH_EN) return stateReportPage("en", state);
  if (path === STATE_REPORT_PATH_DE) return stateReportPage("de", state);
  if (path === REPORT_PDF_PATH) return reportPdfResponse();
  if (path === "/rss.xml") return rssFeed("en", report);
  if (path === "/de/rss.xml") return rssFeed("de", report);
  if (path === "/sitemap.xml") return sitemapXml(report, state, digestEditionsFor(options));
  if (path === "/sitemap-en.xml") return sitemapLangXml("en", report, state, digestEditionsFor(options));
  if (path === "/sitemap-de.xml") return sitemapLangXml("de", report, state, digestEditionsFor(options));
  if (path === "/robots.txt") return robotsTxt();
  if (path === "/llms.txt") return llmsTxt(digestEditionsFor(options));
  if (path === "/video") return videoIndexPage();
  if (path === VIDEO_FEED_PATH) return videoFeed();
  if (path.startsWith("/video/")) {
    const video = videoEpisodePage(path.slice("/video/".length));
    if (video) return video;
    return notFoundPage(path);
  }

  // The weekly digest. `/digest/rss.xml` is checked before the week match, and
  // a week that has no edition answers 404 with a link to the archive.
  if (path === "/digest" || path === "/de/digest") return digestArchivePage(path === "/de/digest" ? "de" : "en", digestEditionsFor(options));
  if (path === DIGEST_RSS_PATH) return digestRss(digestEditionsFor(options));
  const digestWeek = weekFromPath(path);
  if (digestWeek) {
    const lang = path.startsWith("/de/") ? "de" : "en";
    const injected = options.digestEdition && options.digestEdition.week === digestWeek ? options.digestEdition : null;
    const edition = injected || bakedEditions().find((item) => item.week === digestWeek) || null;
    if (!edition) return digestMissingPage(digestWeek, lang);
    return digestEditionPage(edition, lang);
  }
  // The buyer hubs and their comparison pages. They sit before the topic and
  // article match, so no article slug can shadow one of these URLs.
  const buyer = buyerPage(path);
  if (buyer) return buyer;
  const deBuyer = deBuyerPage(path);
  if (deBuyer) return deBuyer;

  if (path === "/ai.txt") return aiTxt();
  if (path === "/health") return health();
  if (path === "/favicon.ico") return { status: 204, type: "image/x-icon", body: "", cache: "public, max-age=86400" };

  const topicMatch = path.match(/^\/topic\/([a-z0-9-]+)$/);
  if (topicMatch) {
    const topic = topicBySlug(topicMatch[1]);
    if (topic && ARTICLES.some((a) => a.topic === topic.slug && a.lang === "en")) return topicPage(topic, "en");
    return notFoundPage(path);
  }

  const deTopicMatch = path.match(/^\/de\/topic\/([a-z0-9-]+)$/);
  if (deTopicMatch) {
    const topic = topicBySlug(deTopicMatch[1]);
    if (topic && ARTICLES.some((a) => a.topic === topic.slug && a.lang === "de")) return topicPage(topic, "de");
    return notFoundPage(path);
  }

  const deArticleMatch = path.match(/^\/de\/([a-z0-9-]+)$/);
  if (deArticleMatch) {
    const article = ARTICLES.find((a) => a.slug === deArticleMatch[1] && a.lang === "de");
    if (article) return articlePage(article);
    return notFoundPage(path);
  }

  const articleMatch = path.match(/^\/([a-z0-9-]+)$/);
  if (articleMatch) {
    const article = ARTICLES.find((a) => a.slug === articleMatch[1] && a.lang === "en");
    if (article) return articlePage(article);
  }

  return notFoundPage(path);
}

export function articleBodyFor(article) {
  return bodyFor(article);
}

export function articleRendered(article) {
  return rendered(article);
}

export { homepageForTest };

function homepageForTest(lang) {
  return homePage(lang);
}
