// The four buyer hubs and their comparison pages, in English.
//
// Each hub answers the same six questions in the same order, so a buyer can
// compare them without hunting: what you get, what it costs, one real example
// produced from live data at build time, the free sample you can run in one
// click, what the paid tier adds, and where the free or official route is the
// better choice. Nothing here is a headline number we did not read.

import { PRODUCT_BY_KEY, SITE } from "./catalog.js";
import { escapeHtml } from "./markdown.js";
import { pageShell } from "./site.js";
import { auditCta } from "./audit-cta.js";
import { leaderboardLine } from "./leaderboard.js";
import { hireBlock } from "./hire.js";
import {
  BUYER_PAGES,
  DATA_API,
  HUBS,
  TENDERS,
  TOOLS,
  WATCH,
  clamp,
  codeBlock,
  dataTable,
  exampleStamp,
  faqBlock,
  hubJsonLd,
  priceCard,
  sourcesBlock,
  unavailable,
} from "./buyers-core.js";
import { BUYER_DATA } from "./buyers.generated.js";

const ORIGIN = SITE.origin;

// Only the free audit tools page carries the paid audit block: it is the one
// page here about the same eleven checks. The API, monitoring and EU tenders
// hubs sell a different product and would read as a second, unrelated offer.
function page(options) {
  const lang = options.lang || "en";
  const path = String(options.canonical || "").replace(ORIGIN, "");
  const hire = path === HUBS.tools.path || path.startsWith(`${HUBS.tools.path}/`) ? hireBlock(lang, "page") : "";
  return {
    status: 200,
    type: "text/html; charset=utf-8",
    body: pageShell({ ...options, content: `${options.content || ""}${hire}${leaderboardLine(lang)}${auditCta(lang)}` }),
    cache: "public, max-age=600",
  };
}

function product(key) {
  return PRODUCT_BY_KEY[key];
}

function link(key, lang = "en") {
  const item = product(key);
  if (!item) return "";
  const href = lang === "de" && item.urlDe ? item.urlDe : item.url;
  return `<a href="${escapeHtml(href)}" rel="noopener">${escapeHtml(item.name)}</a>`;
}

function nextSteps(items, lang = "en") {
  return `<ul class="product-list">${items
    .map((key) => {
      const item = product(key);
      if (!item) return "";
      return `<li>${link(key, lang)}<p>${escapeHtml(item.summary)}</p></li>`;
    })
    .join("")}</ul>`;
}

function hubCrumbs(path, title) {
  return `<p class="crumbs"><a href="/">Home</a> / ${escapeHtml(title)}</p>`;
}

// --- 1. the data API ------------------------------------------------------

const API_PATH = HUBS.api.path;
const API_COMPARE = `${API_PATH}/free-or-pro`;

function apiExample() {
  const data = BUYER_DATA.data_api;
  if (!data) return unavailable("data_api");
  const rows = data.domains.map((row) => [
    `<a href="https://aiindex.codered-engine.workers.dev/s/${encodeURIComponent(row.domain)}" rel="noopener">${escapeHtml(row.domain)}</a>`,
    String(row.rank),
    String(row.score),
    escapeHtml(row.grade),
    escapeHtml(row.category || "—"),
  ]);
  const checkRows = data.record
    ? data.record.checks.map((check) => [escapeHtml(check.title), String(check.score), String(check.maxScore), escapeHtml(check.status)])
    : [];
  const counts =
    Number.isFinite(data.domains_in_index) && Number.isFinite(data.domains_listed)
      ? `<p>The same answer reports ${data.domains_listed} listed sites and ${data.domains_in_index} with a score, and marks itself as a sample.</p>`
      : "";
  return `<p class="meta">One call to <code>/v1/preview</code>, no key, answered <code>HTTP 200</code> at ${exampleStamp(data.fetched_at)}. The API says its numbers were generated at <code>${escapeHtml(data.generated_at || "unknown")}</code>.</p>
${dataTable(
    "The five ranked rows the preview returned, in its own order",
    ["Domain", "Rank", "Score", "Grade", "Category"],
    rows,
  )}
${counts}
${data.record
    ? `${dataTable(
        `All ${data.record.checks.length} checks in the full record the preview included (${data.record.domain})`,
        ["Check", "Score", "Max", "Status"],
        checkRows,
      )}<p class="meta">The record also carries <code>page.title</code>, <code>stats.statusCode</code>, <code>stats.ttfbMs</code> and <code>checked_at</code> (${escapeHtml(data.record.checked_at || "not given")}).</p>`
    : ""}`;
}

const API_FAQ = [
  {
    q: "Is there a free AI readiness API?",
    a: `Yes. <code>/v1/preview</code> needs no key and answers with the top five sites and one full record. A free key raises the limit to 100 calls a day. The public index file at <code>aiindex.codered-engine.workers.dev/api/v1/index.json</code> is also free and carries every listed site.`,
  },
  {
    q: "What does the paid plan cost, exactly?",
    a: `${DATA_API.pro} Or ${DATA_API.year}. The price is set by the Stripe link on the pricing page, so the button and this page cannot disagree.`,
  },
  {
    q: "Does the API measure whether ChatGPT mentions my brand?",
    a: `No. It scores how readable a site is to AI crawlers: robots rules, rendering, structure, trust and documentation signals, in 11 named checks. Brand mentions in AI answers are a different measurement, and this API does not make it.`,
  },
  {
    q: "How many sites are in the index?",
    a: `300 are listed. How many carry a score moves with every daily crawl, and the API's own preview reports the current figure. A site that blocks the crawler is not scored, which is a finding, not a gap.`,
  },
  {
    q: "What happens when I reach the quota?",
    a: `You get a 402 with a plain message. No overage is charged, and the key works again when the period resets.`,
  },
  {
    q: "Do I need the API to see one site's score?",
    a: `No. Every scored site has a public page at <code>aiindex.codered-engine.workers.dev/s/&lt;domain&gt;</code>, and the free scan reads one page check by check.`,
  },
];

function apiHub() {
  const title = "AI readiness API: the index as JSON";
  const description = clamp(
    "A JSON API over the AI Readiness Index: score, grade, rank and 11 checks per domain. Free plan and $19 a month Pro, with a real response from the live endpoint.",
  );
  const content = `${hubCrumbs(API_PATH, "AI readiness API")}
<h1>The AI Readiness Index as an API</h1>
<p class="lead">One HTTP call returns a domain's score, its grade, its rank and all 11 checks, with the evidence behind each one. It is the same data that publishes the free ranking, refreshed by a daily crawl. If you build a dashboard, an audit tool or a procurement screen, this is the raw layer.</p>

<section class="block"><h2>What you get</h2>
<ul>
<li><strong>Every scored domain</strong>, with score, grade, rank, category and the 11 named checks.</li>
<li><strong>One record per domain</strong> at <code>/v1/domain/&lt;domain&gt;</code>, with the title, status code, time to first byte and the date of the check.</li>
<li><strong>Change history and compare</strong> at <code>/v1/changes</code> and <code>/v1/compare</code>. Compare takes up to 25 domains on Pro.</li>
<li><strong>An OpenAPI 3.1 description</strong>, so a client is generated, not typed by hand.</li>
</ul>
<h3>What it costs</h3>
${priceCard(
    [
      { name: "Free", price: "$0", what: "100 calls a day, 20 bulk index pulls a day, 90 days of change history. No card and no email." },
      { name: "Pro, monthly", price: DATA_API.price, what: "10,000 calls a month, 10,000 bulk index pulls, 25 domains per compare, the full change history." },
      { name: "Pro, yearly", price: DATA_API.year, what: "The same Pro limits for a year. The pricing page says it is $38 less than twelve monthly payments." },
    ],
    DATA_API.yearNote,
  )}</section>

<section class="block"><h2>A real response, read today</h2>
<p>This is not a screenshot. The build read the live endpoint and printed what came back.</p>
${apiExample()}
${codeBlock(`curl -s https://data.codered-engine.workers.dev/v1/preview | head -c 600`)}
<p><a class="affiliate-cta" href="${DATA_API.preview}" rel="noopener">Run the free sample in one click</a></p></section>

<section class="block"><h2>What the paid tier adds, and what it does not</h2>
<p><strong>It adds volume, compare size and history.</strong> Free and Pro read the same scored domains and the same 11 checks. The difference is 100 calls a day against 10,000 a month, 90 days of history against every recorded day, and a compare of 25 domains instead of a smaller set.</p>
<p><strong>It does not add more sites to the index.</strong> The list of 300 is fixed by the crawl, and a site that blocks the crawler is not scored, whatever you pay. Paying does not change a score either: a score moves when a check result changes.</p>
<p><strong>It does not measure AI visibility.</strong> No API here tells you whether ChatGPT cites you. This data is the input to that question, not the answer.</p>
<p><strong>There is no SLA on the daily crawl.</strong> A record carries <code>checked_at</code>, so your code can see the age instead of assuming freshness.</p></section>

<section class="block"><h2>Free index JSON or Pro?</h2>
<p>If one weekly snapshot of the whole index is all you need, the public index file is free and does not need a key. The comparison page lays the three routes side by side with their real limits: <a href="${API_COMPARE}">free index JSON, a free key, or Pro</a>.</p>
<p>Best next step if you want to see the data first:</p>
${nextSteps(["data-api", "freetools-ai-readability-checker", "audit-api"])}</section>

${faqBlock(API_FAQ)}
${sourcesBlock([
    { name: "Codered Data API, pricing page", url: DATA_API.pricing, note: "The plan limits and both prices above come from this page." },
    { name: "Codered Data API, live preview", url: DATA_API.preview, note: "The response in this page is what this endpoint returned at build time." },
    { name: "AI Readiness Index, method", url: "https://aiindex.codered-engine.workers.dev/method", note: "How the 11 checks are scored, and what the index does not see." },
  ])}`;

  return page({
    lang: "en",
    title,
    description,
    canonical: `${ORIGIN}${API_PATH}`,
    content,
    jsonLd: hubJsonLd({
      path: API_PATH,
      title,
      description,
      lang: "en",
      products: [
        {
          key: "codered-data-api",
          name: "Codered Data API Pro",
          description: "Metered JSON API over the AI Readiness Index: score, grade, rank and 11 checks per domain, with change history.",
          offers: [
            { name: "Pro, monthly", price: DATA_API.priceNumber, url: DATA_API.pricing },
            { name: "Pro, yearly", price: DATA_API.yearNumber, url: DATA_API.pricing },
            { name: "Free plan", price: "0.00", url: DATA_API.url },
          ],
        },
      ],
      faq: API_FAQ,
      references: [
        { name: "Codered Data API pricing", url: DATA_API.pricing },
        { name: "AI Readiness Index method", url: "https://aiindex.codered-engine.workers.dev/method" },
      ],
    }),
    extraHead: `<meta property="article:modified_time" content="${escapeHtml(BUYER_DATA.built_at)}">`,
  });
}

function apiCompare() {
  const title = "Free index JSON, a free key, or Pro";
  const description = clamp("Three honest routes to the same AI readiness data, with the limits of each: the public index file, a free API key, and Pro for $19 a month.");
  const comparison = dataTable(
    "The three routes, with the limits each one publishes",
    ["Route", "Cost", "What it returns", "Where it stops"],
    [
      [
        '<a href="https://aiindex.codered-engine.workers.dev/api/v1/index.json" rel="noopener">Public index file</a>',
        "$0, no key",
        "Every listed site with its status, and a score for the sites that were scored",
        "No history, no single-record endpoint, no support. You fetch the whole file.",
      ],
      [
        "<strong>Free API key</strong>",
        "$0, no card",
        "100 calls a day, one record per domain, 90 days of history",
        "100 calls a day. A compare is capped, and history older than 90 days is refused with a clear error.",
      ],
      [
        "<strong>Pro</strong>",
        DATA_API.price,
        "10,000 calls a month, 25 domains per compare, every recorded day of history",
        "No more domains in the index, no faster crawl, no SLA. You pay for volume and history, not for coverage.",
      ],
    ],
  );
  const faq = [
    {
      q: "When is the free index file the better choice?",
      a: "When you want one snapshot, or a weekly diff you compute yourself. It costs nothing, it needs no key, and it carries every listed site. Build on it if your job runs once a day.",
    },
    {
      q: "When is Pro cheaper than doing it yourself?",
      a: "When you need history deeper than 90 days, or more than 100 calls a day. Rebuilding that means storing every crawl and diffing it. If you already have that pipeline, the free key is enough.",
    },
    {
      q: "Can I upgrade and downgrade myself?",
      a: "Yes. The Stripe portal handles the plan change and the cancellation. Nothing is charged after the monthly limit: the call answers 402 and the key works again when the period resets.",
    },
  ];
  const content = `${hubCrumbs(API_COMPARE, "Free or Pro")}
<h1>Free index JSON, a free key, or Pro</h1>
<p class="lead">All three routes read the same index. They differ in how much history you can reach, how many calls a day you get and how much work you do yourself. The free route is genuinely enough for some jobs, and this page says which ones.</p>
<section class="block"><h2>Side by side</h2>
${comparison}</section>
<section class="block"><h2>Use the free route when</h2>
<ul>
<li>You want the ranking once a day, or once a week, and you can store the answer yourself.</li>
<li>You need one number for one domain, not a report.</li>
<li>You are testing the idea before you spend anything. The free key needs no card.</li>
</ul>
<h3>Use Pro when</h3>
<ul>
<li>You show a trend line that has to reach back further than 90 days.</li>
<li>You compare more than a handful of domains in one call.</li>
<li>You call the API from a product, where 100 calls a day is gone by lunchtime.</li>
</ul></section>
<section class="block"><h2>What neither route gives you</h2>
<p>No route measures brand mentions in AI answers, and none crawls more than one page per domain. If your question is "does ChatGPT recommend us", this API is the wrong instrument, and we would rather say so here than take the $19.</p>
<p>Back to <a href="${API_PATH}">the AI readiness API</a>, or read the method at <a href="https://aiindex.codered-engine.workers.dev/method" rel="noopener">the index</a>.</p></section>
${faqBlock(faq)}`;

  return page({
    lang: "en",
    title,
    description,
    canonical: `${ORIGIN}${API_COMPARE}`,
    content,
    jsonLd: hubJsonLd({
      path: API_COMPARE,
      title,
      description,
      lang: "en",
      products: [
        {
          key: "codered-data-api-pro",
          name: "Codered Data API Pro",
          description: "Pro plan of the Codered Data API: 10,000 calls a month and full change history.",
          offers: [
            { name: "Pro, monthly", price: DATA_API.priceNumber, url: DATA_API.pricing },
            { name: "Pro, yearly", price: DATA_API.yearNumber, url: DATA_API.pricing },
          ],
        },
      ],
      faq,
      references: [
        { name: "Codered Data API pricing", url: DATA_API.pricing },
        { name: "Public index file", url: "https://aiindex.codered-engine.workers.dev/api/v1/index.json" },
      ],
    }),
  });
}

// --- 2. website change monitoring ----------------------------------------

const WATCH_PATH = HUBS.watch.path;
const WATCH_COMPARE = `${WATCH_PATH}/uptimerobot-alternative`;

function watchExample() {
  const data = BUYER_DATA.watch;
  if (!data) return unavailable("watch");
  const tls = data.tls && data.tls.valid_to ? `${exampleStamp(data.tls.valid_to).replace("<time", "<time")}` : "not read";
  return `<p class="meta">One real check the build ran at ${exampleStamp(data.checked_at)} against <code>${escapeHtml(data.url)}</code>. The product records these same fields on a schedule.</p>
${dataTable(
    `The record for ${data.url}, with the values that fire an alert when they change`,
    ["Field", "Value", "Alert when"],
    [
      ["HTTP status", String(data.status), "it is not the status you expect"],
      ["Time to first byte", `${data.ttfb_ms} ms`, "it crosses your threshold, if you set one"],
      ["Page title", data.title ? escapeHtml(data.title) : "not present", "it differs from the last run"],
      ["Canonical", data.canonical ? escapeHtml(data.canonical) : "not present", "it appears, vanishes or points elsewhere"],
      ["TLS certificate valid until", tls, "the days left drop below your warning line"],
      [
        "DMARC record",
        data.dmarc && data.dmarc.record ? `<code>${escapeHtml(data.dmarc.record)}</code>` : "not published",
        "the TXT record changes, is removed or stops parsing",
      ],
    ],
  )}
<p class="meta">DMARC was read over DNS-over-HTTPS for <code>${escapeHtml((data.dmarc && data.dmarc.name) || "_dmarc")}</code> at ${exampleStamp((data.dmarc && data.dmarc.queried_at) || data.checked_at)}. The certificate came from the TLS handshake with the same host.</p>
<p>An alert carries the field that moved, the value before and the value after. This page does not print an alert body it did not receive: the table is the real check, and the alert is that record plus a diff.</p>`;
}

const WATCH_FAQ = [
  {
    q: "What is website change monitoring?",
    a: "A scheduled fetch of a page, compared with the previous fetch, that tells you what changed. It covers the values that break a site quietly: the title, the canonical link, a noindex, hreflang, the status code, and the DNS records that carry mail authentication.",
  },
  {
    q: "How often does it check?",
    a: `The interval belongs to the plan. Free is 2 monitors every 60 minutes, Pro is 20 monitors every 5 minutes, Team is 100 monitors every minute. The cron cannot promise an exact second, and the page says so.`,
  },
  {
    q: "Does it send SMS or a phone call?",
    a: "No. It sends one short message to Slack, Discord or your own webhook. If you need a phone call at 3 a.m., this is not the product to buy.",
  },
  {
    q: "Is there an uptime guarantee?",
    a: "No. It is best effort, from Cloudflare's network, with no SLA. Checks run from more than one place, but the interval is not a contract.",
  },
  {
    q: "What happens when a check fails?",
    a: "The failure is recorded and sent. A single failed check is shown as one failed check, not as a month of downtime, and the history shows each run.",
  },
  {
    q: "Can I watch a page I do not own?",
    a: "Yes. That is the common case: a supplier's terms, a competitor's pricing page, a vendor's status page, a policy you have to follow.",
  },
];

function watchHub() {
  const title = "Website change monitoring with alerts";
  const description = clamp(
    "Checks a page on a schedule and sends one message when the title, canonical, noindex, status, TLS date or DMARC record changes. Free, $9 or $29 a month.",
  );
  const content = `${hubCrumbs(WATCH_PATH, "Website change monitoring")}
<h1>Know when a page changes, not only when it is down</h1>
<p class="lead">Most damage to a small site is quiet: a CMS update drops the canonical, a plugin adds a noindex, a certificate is about to expire, someone edits a DMARC record. None of these make the site unreachable. All of them cost money later. Codered Watch checks the values and sends one short message when one of them changes.</p>

<section class="block"><h2>What you get</h2>
<ul>
<li><strong>Uptime:</strong> HTTP status, response time, page title and the days left on the TLS certificate.</li>
<li><strong>Change detection:</strong> title, canonical, noindex, hreflang and status code, compared with the previous run.</li>
<li><strong>Mail authentication:</strong> the SPF and DMARC TXT records, read over DNS-over-HTTPS, with the change recorded and sent.</li>
<li><strong>Status pages:</strong> Statuspage, Instatus, Better Stack or an RSS feed, with provider incidents recorded as incidents on your account.</li>
<li><strong>One message out:</strong> Slack, Discord or your own webhook. No dashboard login needed to know.</li>
</ul>
<h3>What it costs</h3>
${priceCard(
    [
      { name: "Free", price: "$0", what: "2 monitors, each checked every 60 minutes, one webhook, a public status page." },
      { name: "Pro", price: WATCH.price, what: "20 monitors, each checked every 5 minutes." },
      { name: "Team", price: WATCH.team, what: "100 monitors, each checked every minute." },
    ],
    WATCH.priceNote,
  )}</section>

<section class="block"><h2>A real check, run today</h2>
${watchExample()}
<p><a class="affiliate-cta" href="${WATCH.signup}" rel="noopener">Start free, no card</a></p></section>

<section class="block"><h2>What the paid tier adds, and what it does not</h2>
<p><strong>It adds monitors and speed.</strong> Free gives 2 monitors at 60 minutes. Pro gives 20 at 5 minutes for $9 a month. Team gives 100 at 1 minute for $29. The check list is the same on all three.</p>
<p><strong>It does not add an SLA.</strong> There is no uptime guarantee and no page promising one. The service runs on Cloudflare from several places, best effort.</p>
<p><strong>It does not read the whole page.</strong> Change detection compares the head values that break a site, not every sentence. For a policy page where the obligation is in the body, use a sentence-level monitor instead: ${link("policy-change-watch")}.</p>
<p><strong>Unknown is not down.</strong> A certificate date that cannot be read from Certificate Transparency is reported as unknown, and the page says so rather than alerting you for a guess.</p></section>

<section class="block"><h2>The comparison that matters</h2>
<p>UptimeRobot has a free plan with five-minute checks and a much larger free monitor count. If that is what you need, it is the better buy, and the comparison page says so in plain words: <a href="${WATCH_COMPARE}">Codered Watch and UptimeRobot, side by side</a>.</p>
<p>Best next step:</p>
${nextSteps(["codered-watch", "website-uptime-monitor", "status-page-monitor"])}</section>

${faqBlock(WATCH_FAQ)}
${sourcesBlock([
    { name: "Codered Watch, pricing", url: WATCH.pricing, note: "Plan limits and both prices above come from this page." },
    { name: "Codered Watch, product page", url: WATCH.url, note: "The four monitor types and the alert channels." },
  ])}`;

  return page({
    lang: "en",
    title,
    description,
    canonical: `${ORIGIN}${WATCH_PATH}`,
    content,
    jsonLd: hubJsonLd({
      path: WATCH_PATH,
      title,
      description,
      lang: "en",
      products: [
        {
          key: "codered-watch",
          name: "Codered Watch Pro",
          description: "Hosted website monitoring: uptime, change detection, SPF and DMARC drift, and status pages, with webhook alerts.",
          offers: [
            { name: "Free", price: "0.00", url: WATCH.url },
            { name: "Pro", price: WATCH.priceNumber, url: WATCH.pricing },
            { name: "Team", price: WATCH.teamNumber, url: WATCH.pricing },
          ],
        },
      ],
      faq: WATCH_FAQ,
      references: [{ name: "Codered Watch pricing", url: WATCH.pricing }],
    }),
    alternates: [
      { hreflang: "en", href: `${ORIGIN}${WATCH_PATH}` },
      { hreflang: "de", href: `${ORIGIN}${HUBS.watch.de}` },
      { hreflang: "x-default", href: `${ORIGIN}${WATCH_PATH}` },
    ],
  });
}

function watchCompare() {
  const title = "Codered Watch or UptimeRobot";
  const description = clamp("A factual comparison of two website monitors: plan limits, prices and the checks each one runs. It also says when UptimeRobot free is the better choice.");
  const faq = [
    {
      q: "Is UptimeRobot free better than Codered Watch free?",
      a: "For many monitors at a five-minute interval, yes. UptimeRobot's free plan includes five-minute intervals and basic status pages, and their pricing page advertises a 50-monitor entry offer. Codered Watch free gives 2 monitors at 60 minutes. Pay nothing and watch two sites with us, or watch many with them.",
    },
    {
      q: "When is Codered Watch worth $9?",
      a: "When you want change detection and DNS drift in the same message as the uptime check. UptimeRobot's free plan is built around availability. A dropped canonical or an edited DMARC record is a different check.",
    },
    {
      q: "Does UptimeRobot re-check before alerting?",
      a: "Yes. Their pricing page says every plan, Free included, re-checks a failed check up to three times within seconds from other data centres before it alerts. Codered Watch does not make that promise, and we will not claim it.",
    },
  ];
  const content = `${hubCrumbs(WATCH_COMPARE, "Codered Watch or UptimeRobot")}
<h1>Codered Watch and UptimeRobot, side by side</h1>
<p class="lead">Both products check a URL on a schedule and send a message when something is wrong. They are not the same product. This page puts the published facts next to each other and says where each one wins, including the cases where you should not pay us.</p>
<section class="block"><h2>The published numbers</h2>
${dataTable(
    "Plan limits, as each vendor publishes them",
    ["", "UptimeRobot", "Codered Watch"],
    [
      ["Free plan", "5-minute intervals and basic status pages, per their pricing FAQ", "2 monitors at 60 minutes, one webhook, public status page"],
      ["Entry paid plan", "Solo adds 60-second checks, per their FAQ", `${WATCH.price}: 20 monitors at 5 minutes`],
      ["Top plan shown", "Team and Enterprise tiers; intervals and monitor counts rise with them", `${WATCH.team}: 100 monitors at 1 minute`],
      ["Pricing model", "Plans plus seats, with SMS and voice credits sold separately", "One price per account, no per-seat charge"],
      ["Change detection", "Availability and monitoring types; a keyword monitor is the closest published feature", "Title, canonical, noindex, hreflang, status code, SPF and DMARC"],
      ["Alert channel", "Email, SMS, voice, integrations", "Slack, Discord, your own webhook"],
      ["Uptime guarantee", "Not claimed as an SLA on the pricing page we read", "None. Best effort, said out loud"],
    ],
  )}
<p class="meta">UptimeRobot figures come from <a href="https://uptimerobot.com/pricing/" rel="noopener">their pricing page</a>, whose own structured data is dated 19 November 2026, read on 12 December 2026. Codered Watch figures come from <a href="${WATCH.pricing}" rel="noopener">our pricing page</a>. If a vendor changes a plan, this table is out of date: check the source link before you decide.</p></section>
<section class="block"><h2>Use UptimeRobot free when</h2>
<ul>
<li>You need more than two monitors and no budget.</li>
<li>You want a five-minute interval for nothing.</li>
<li>You want SMS or a phone call. We do not send either.</li>
</ul>
<h3>Use Codered Watch when</h3>
<ul>
<li>The question is "did this page change", not only "is it up".</li>
<li>You want the DMARC and SPF record watched as well as the page.</li>
<li>You want one webhook message that a Slack channel or a script can read, without a dashboard.</li>
</ul></section>
<section class="block"><h2>The third option: a cron job you own</h2>
<p>A scheduled <code>curl</code> and a <code>diff</code> is free and you control it. It also means you own the alerting, the history and the false positives. That is a fair choice for one page and one engineer. It is a poor choice for ten pages and no on-call rota.</p>
<p>Back to <a href="${WATCH_PATH}">website change monitoring</a>, or run the free scan on one page first: ${link("freetools-ai-readability-checker")}.</p></section>
${faqBlock(faq)}
${sourcesBlock([
    { name: "UptimeRobot pricing", url: "https://uptimerobot.com/pricing/", note: "The free-plan interval, the re-check policy and the monitor offer quoted above." },
    { name: "Codered Watch pricing", url: WATCH.pricing, note: "Our plan limits and prices." },
  ])}`;

  return page({
    lang: "en",
    title,
    description,
    canonical: `${ORIGIN}${WATCH_COMPARE}`,
    content,
    jsonLd: hubJsonLd({
      path: WATCH_COMPARE,
      title,
      description,
      lang: "en",
      products: [
        {
          key: "codered-watch",
          name: "Codered Watch Pro",
          description: "Hosted website monitoring with change detection and DNS drift alerts.",
          offers: [
            { name: "Free", price: "0.00", url: WATCH.url },
            { name: "Pro", price: WATCH.priceNumber, url: WATCH.pricing },
            { name: "Team", price: WATCH.teamNumber, url: WATCH.pricing },
          ],
        },
      ],
      faq,
      references: [
        { name: "UptimeRobot pricing", url: "https://uptimerobot.com/pricing/" },
        { name: "Codered Watch pricing", url: WATCH.pricing },
      ],
    }),
  });
}

// --- 3. EU tenders --------------------------------------------------------

const TENDER_PATH = HUBS.tenders.path;
const TENDER_COMPARE = `${TENDER_PATH}/ted-or-feed`;

function eur(value) {
  if (!Number.isFinite(value)) return "null";
  return new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 }).format(value);
}

function tenderExample() {
  const data = BUYER_DATA.tenders;
  if (!data) return unavailable("tenders");
  const notice = data.notice;
  const rows = [
    ["notice_id", `<code>${escapeHtml(notice.notice_id)}</code>`],
    ["title", escapeHtml(notice.title)],
    ["title_lang", `<code>${escapeHtml(notice.title_lang)}</code>`],
    ["buyer_name", escapeHtml(notice.buyer_name)],
    ["buyer_country, buyer_city", `<code>${escapeHtml(notice.buyer_country)}</code>, ${escapeHtml(notice.buyer_city || "—")}`],
    ["cpv", `<code>${notice.cpv.map((code) => escapeHtml(code)).join("</code>, <code>")}</code> (family ${escapeHtml(notice.cpv_family)})`],
    ["notice_type, procedure_type", `<code>${escapeHtml(notice.notice_type)}</code>, <code>${escapeHtml(notice.procedure_type || "—")}</code>`],
    ["published_on", `<code>${escapeHtml(notice.published_on)}</code>`],
    ["deadline_at", notice.deadline_at ? `<code>${escapeHtml(notice.deadline_at)}</code>` : "null"],
    ["value_amount", notice.value_amount ? `<code>${eur(notice.value_amount)}</code> ${escapeHtml(notice.value_currency)}` : "null"],
    ["revision, first_seen", `<code>${notice.revision}</code>, <code>${escapeHtml(notice.first_seen)}</code>`],
    ["source_url", `<a href="${escapeHtml(notice.source_url)}" rel="noopener">${escapeHtml(notice.source_url.replace("https://", ""))}</a>`],
  ];
  const nullLine = data.null_example
    ? `<p class="meta">The same answer carried <code>${escapeHtml(data.null_example.notice_id)}</code> with <code>deadline_at: null</code> and <code>value_amount: null</code>. That is TED publishing no deadline and no value for that notice. The feed returns null, never a zero.</p>`
    : "";
  return `<p class="meta">Read from <code>/v1/notices?limit=3</code> with no key at ${exampleStamp(data.fetched_at)}, <code>HTTP 200</code>. The row below is the first notice in that answer that carried both a deadline and a value.</p>
${dataTable("One real notice, field by field", ["Field", "Value"], rows.map((row) => [row[0], row[1]]))}
${nullLine}
${codeBlock(`curl "https://deadline-feed.codered-engine.workers.dev/v1/notices?limit=5"`)}
<p><a class="affiliate-cta" href="${TENDERS.sample}" rel="noopener">Run the free sample in one click</a></p>`;
}

const TENDER_FAQ = [
  {
    q: "Is there a free EU tenders API?",
    a: `For a sample, yes: no key, up to 50 notices per request, the last 7 days, 60 requests a minute, same fields. A key raises that to 200 notices per request and the whole history, and it is a credit you buy once: ${TENDERS.price}.`,
  },
  {
    q: "What exactly does it cover today?",
    a: "CPV family 45, construction work, with Germany as the buyer country. The scope is printed on the feed's own page, and it is the honest limit of the service today: a British health tender or a Polish software tender is not in it.",
  },
  {
    q: "Where does the data come from?",
    a: 'TED, Tenders Electronic Daily, published by the Publications Office of the European Union. The feed\'s licence endpoint names the reuse terms: Commission Decision 2011/833/EU for commercial reuse, CC BY 4.0 for editorial content, CC0 1.0 for metadata. It is a derivative and says so.',
  },
  {
    q: "How is deadline_at built?",
    a: "From TED's separate date, time and lot fields, as ISO 8601 with the offset. The earliest lot wins. When TED publishes no deadline, the field is null, and null means published nothing, never zero.",
  },
  {
    q: "Is value_amount the contract value?",
    a: "No. It is the largest single lot value as published by TED. It is never converted and never summed, so a multi-lot notice can show less than the total.",
  },
  {
    q: "Can I rely on a deadline from this feed?",
    a: "Check the official notice first. The feed says the same thing on its licence endpoint, and every row carries source_url for exactly that reason.",
  },
];

function tenderHub() {
  const title = "EU tenders API: TED notices as JSON";
  const description = clamp(
    "New EU tender notices as one stable JSON shape: buyer, CPV codes, deadline with offset, value, source link and revision. Free sample, $15 per 1,000 notices.",
  );
  const content = `${hubCrumbs(TENDER_PATH, "EU tenders API")}
<h1>New EU tender notices, as JSON</h1>
<p class="lead">deadline-feed turns TED, the EU procurement gazette, into a feed your software can read. One record per notice, stable field names, the deadline as a real timestamp and a revision counter, so an amendment is not mistaken for a new tender. Built for a tender scraper, a bid agent or a daily digest, not for reading legal text.</p>

<section class="block"><h2>What you get</h2>
<ul>
<li><strong>One record per notice</strong> with the buyer, the buyer country and city, the CPV codes and the procedure type.</li>
<li><strong><code>deadline_at</code></strong> as ISO 8601 with the offset, built from TED's date, time and lot fields. The earliest lot wins.</li>
<li><strong><code>value_amount</code></strong> as the largest single lot value published, never converted and never summed.</li>
<li><strong>Change tracking:</strong> <code>first_seen</code>, <code>last_changed_at</code> and <code>revision</code>, so a re-published notice is an amendment, not a duplicate.</li>
<li><strong>Cursor pagination</strong> and a licence endpoint that states the source and the reuse terms.</li>
</ul>
<h3>What it costs</h3>
${priceCard(
    [
      { name: "Free sample", price: "$0", what: "50 notices per request, the last 7 days, 60 requests a minute, no key." },
      { name: "Notice credit", price: TENDERS.price, what: "Up to 200 notices per request, the whole history we hold, and a credit that only decreases when data is returned." },
    ],
    "You buy a credit of notices, not a subscription. One key, one quota. Payment runs through Stripe.",
  )}</section>

<section class="block"><h2>A real notice, read today</h2>
${tenderExample()}</section>

<section class="block"><h2>What the paid credit adds, and what it does not</h2>
<p><strong>It adds history and page size.</strong> The free sample gives you the last 7 days, 50 notices at a time. A credit gives you the whole history the service holds and 200 notices at a time.</p>
<p><strong>It does not widen the scope.</strong> Today the feed covers CPV family 45, construction work, with Germany as the buyer country. That is a real limit, printed on the product page, and no amount of credit changes it.</p>
<p><strong>It does not replace the official notice.</strong> The record is a derivative of TED. Deadlines can be extended, values can be re-published, and the authentic text is the one signed and published in the Supplement to the Official Journal. Check <code>source_url</code> before you rely on a deadline.</p>
<p><strong>It does not make the legal decision.</strong> Whether a tender fits your company is a reading job. The feed saves you the reading of the ones that do not.</p></section>

<section class="block"><h2>TED or the feed?</h2>
<p>TED is free and official. If you look up tenders by hand, once a week, use TED and pay nothing. The comparison page says when the feed earns its $15 and when it does not: <a href="${TENDER_COMPARE}">TED or the feed</a>.</p>
<p>Best next step:</p>
${nextSteps(["data-api", "agentready-audit", "policy-change-watch"])}</section>

${faqBlock(TENDER_FAQ)}
${sourcesBlock([
    { name: "deadline-feed, product page", url: TENDERS.url, note: "Scope, prices and the record shape used above." },
    { name: "deadline-feed, licence endpoint", url: TENDERS.licence, note: "The source, the reuse terms and the disclaimer, as JSON." },
    { name: "TED, Tenders Electronic Daily", url: "https://ted.europa.eu", note: "The official gazette the feed reads. Only the notice published there is authentic." },
  ])}`;

  return page({
    lang: "en",
    title,
    description,
    canonical: `${ORIGIN}${TENDER_PATH}`,
    content,
    jsonLd: hubJsonLd({
      path: TENDER_PATH,
      title,
      description,
      lang: "en",
      products: [
        {
          key: "deadline-feed",
          name: "deadline-feed notice credit",
          description: "EU tender notices from TED as normalised JSON, with deadline, value, revision and source link.",
          offers: [{ name: "1,000 notices", price: TENDERS.priceNumber, url: TENDERS.buy, unit: "1,000 notices" }],
        },
      ],
      faq: TENDER_FAQ,
      references: [
        { name: "deadline-feed licence", url: TENDERS.licence },
        { name: "TED", url: "https://ted.europa.eu" },
      ],
    }),
  });
}

function tenderCompare() {
  const title = "TED or deadline-feed";
  const description = clamp("The official EU gazette is free. A normalised feed costs $15 per 1,000 notices. Which one to use, and the cases where TED wins.");
  const faq = [
    {
      q: "Is TED free?",
      a: "Yes. TED is the official EU supplement to the Official Journal and can be searched in a browser at no cost. You pay for the normalisation and the change tracking, not for the notices.",
    },
    {
      q: "When should I not buy the feed?",
      a: `When you read a handful of tenders a week by hand. ${TENDERS.price} is small, but it is not free, and TED already answers the question "what is out there" for a human reader.`,
    },
    {
      q: "Can I build this myself from TED?",
      a: "You can read TED notices and normalise them. You would then own the fetch schedule, the date and lot parsing, the deduplication and the revision tracking. That is the work the $15 buys, and it is a fair trade only if you would otherwise write it.",
    },
    {
      q: "Is the feed an official TED service?",
      a: "No. It says so itself: not an official TED service, not endorsed by the European Union. Only the notice signed and published in the Supplement to the Official Journal is authentic.",
    },
  ];
  const content = `${hubCrumbs(TENDER_COMPARE, "TED or the feed")}
<h1>TED or a normalised feed</h1>
<p class="lead">TED publishes EU tender notices and charges nothing to read them. deadline-feed reads TED and sells a normalised, change-tracked version. This page is honest about which one you need, including the answer "neither, use TED".</p>
<section class="block"><h2>Side by side</h2>
${dataTable(
    "Two routes to the same notices",
    ["", "TED (official)", "deadline-feed"],
    [
      ["Cost", "Free", `${TENDERS.price}, paid once as a credit`],
      ["What you read", "The published notice, with annexes and legal text", "One JSON record per notice, normalised and typed"],
      ["Machine use", "Browser search, exports and TED's own services", "A JSON endpoint with cursor pagination"],
      ["Deadline", "Published in TED's own date, time and lot fields", "<code>deadline_at</code> as ISO 8601 with offset, earliest lot"],
      ["Amendments", "A new publication you compare yourself", "<code>revision</code> and <code>last_changed_at</code> on the record"],
      ["Scope", "All EU notices", "CPV family 45, buyer country Germany, today"],
      ["Authority", "The authentic source", "A derivative. Verify at <code>source_url</code>."],
      ["Reuse terms", "Published by the Publications Office", "Decision 2011/833/EU, CC BY 4.0 editorial, CC0 metadata"],
    ],
  )}</section>
<section class="block"><h2>Use TED when</h2>
<ul>
<li>You read a few notices a week by hand.</li>
<li>You need the full legal text, the annexes or the award criteria as published.</li>
<li>You need a tender outside CPV 45 or outside Germany. The feed does not carry it.</li>
</ul>
<h3>Use the feed when</h3>
<ul>
<li>A script has to decide what to read, not a person.</li>
<li>You want one stable shape instead of a document you parse again after every change.</li>
<li>You need to know that a notice was amended, not only that it exists.</li>
</ul>
<p>And if you would rather build it yourself, that is a fair choice: the notices are published, and the parsing work is documented on our own page. We would rather you use TED than buy a feed you do not need.</p>
<p>Back to <a href="${TENDER_PATH}">the EU tenders API</a>.</p></section>
${faqBlock(faq)}
${sourcesBlock([
    { name: "TED, Tenders Electronic Daily", url: "https://ted.europa.eu", note: "The official gazette and the authentic notice text." },
    { name: "deadline-feed licence endpoint", url: TENDERS.licence, note: "Source, reuse terms and the non-affiliation disclaimer, quoted above." },
  ])}`;

  return page({
    lang: "en",
    title,
    description,
    canonical: `${ORIGIN}${TENDER_COMPARE}`,
    content,
    jsonLd: hubJsonLd({
      path: TENDER_COMPARE,
      title,
      description,
      lang: "en",
      products: [
        {
          key: "deadline-feed",
          name: "deadline-feed notice credit",
          description: "Normalised EU tender notices with deadline, value and revision tracking.",
          offers: [{ name: "1,000 notices", price: TENDERS.priceNumber, url: TENDERS.buy, unit: "1,000 notices" }],
        },
      ],
      faq,
      references: [
        { name: "TED", url: "https://ted.europa.eu" },
        { name: "deadline-feed licence", url: TENDERS.licence },
      ],
    }),
  });
}

// --- 4. free audit tools, and where the paid part starts ------------------

const TOOLS_PATH = HUBS.tools.path;
const TOOLS_COMPARE = `${TOOLS_PATH}/vs-lighthouse`;

function toolsExample() {
  const data = BUYER_DATA.tools;
  if (!data) return unavailable("tools");
  const rows = data.checks.map((check) => [
    escapeHtml(check.label),
    String(check.score),
    escapeHtml(check.status),
    escapeHtml(check.summary),
  ]);
  return `<p class="meta">One call to <code>/api/check?url=${escapeHtml(data.domain)}</code>, no key, answered at ${exampleStamp(data.fetched_at)}. Total: <strong>${data.score}</strong> of 100, grade <strong>${escapeHtml(data.grade)}</strong>.</p>
${dataTable(`What the free check returned for ${data.domain}`, ["Check", "Score", "Status", "What it found"], rows)}
${codeBlock(`curl "https://freetools.codered-engine.workers.dev/api/check?url=${data.domain}"`)}
<p><a class="affiliate-cta" href="${TOOLS.check(data.domain)}" rel="noopener">Run the same check in one click</a></p>`;
}

const TOOLS_FAQ = [
  {
    q: "Are the website audit tools really free?",
    a: `Yes. The browser tools need no account, and the JSON API at <code>/api/check</code> needs no key. There is no watermark on the answer and no card. The paid plans are for volume, history and scheduling, not for access to the checks.`,
  },
  {
    q: "What do the free checks cover?",
    a: "llms.txt, AI crawler rules in robots.txt, security headers, JSON-LD, the sitemap, meta and headings, and whether a page has the parts of a task an agent can complete. Each check returns a score, a status and a sentence about what it found.",
  },
  {
    q: "When do I need a paid plan?",
    a: `When one URL at a time stops being enough. The ${DATA_API.name} Pro plan at ${DATA_API.price} gives 10,000 calls a month and change history over the whole index. ${WATCH.name} Pro at ${WATCH.price} runs the same kind of check on a schedule and alerts you. Neither is needed to read one page.`,
  },
  {
    q: "Do these tools replace Lighthouse or Search Console?",
    a: "No. They answer a different question. Lighthouse scores performance, accessibility, best practices and SEO; Search Console reports how Google crawls and indexes. Neither reports whether an AI crawler may read the page, or whether the page carries the signals an agent needs.",
  },
  {
    q: "Can I call the free check from a script?",
    a: "Yes, and it is the same endpoint the page uses. It has no key and no SLA, so treat it as a check you run now, not as a service you depend on.",
  },
];

function toolsHub() {
  const title = "Free website audit tools, and where they stop";
  const description = clamp(
    "Run a website audit in the browser for free: llms.txt, AI crawler rules, security headers, JSON-LD and the sitemap. What one page check cannot do, and what does it.",
  );
  const content = `${hubCrumbs(TOOLS_PATH, "Website audit tools")}
<h1>Free website audit tools, and where they stop</h1>
<p class="lead">Nine browser tools and one JSON endpoint, no account, no card, no watermark. They check the layer most audit tools skip: whether an AI crawler may read the page, and whether the page carries the signals an agent needs. This page shows a real result, says what the free tier does not do, and names the smallest paid step for the jobs it cannot cover.</p>

<section class="block"><h2>What you get for nothing</h2>
<ul>
<li>${link("freetools-llms-txt-checker")}: fetch an llms.txt and report each problem in it.</li>
<li>${link("freetools-robots-ai-checker")}: apply robots.txt to the AI crawlers and show allow or deny, per agent.</li>
<li>${link("freetools-security-headers-grader")}: grade the response headers of one URL, field by field.</li>
<li>${link("freetools-json-ld-checker")}: parse the JSON-LD blocks and name the invalid fields.</li>
<li>${link("freetools-sitemap-schema-checker")}: read a sitemap and the structured data of a home page for agent use.</li>
<li>${link("freetools-agent-task-checker")}: check whether a home page has the parts of a task an agent can complete.</li>
<li>The JSON endpoint <code>/api/check?url=…</code>, which runs five of them at once.</li>
</ul>
<h3>What it costs</h3>
${priceCard(
    [
      { name: "Free tools and free JSON API", price: "$0", what: "No account, no key, no watermark. One URL per check." },
      { name: `${DATA_API.name} Pro`, price: DATA_API.price, what: "10,000 calls a month and the full change history of the whole index." },
      { name: `${WATCH.name} Pro`, price: WATCH.price, what: "20 monitors checked every 5 minutes, with an alert when a page changes." },
    ],
    "Two paid steps, both optional. Neither adds a check the free tools do not run; they add volume, history and a schedule.",
  )}</section>

<section class="block"><h2>A real result, read today</h2>
${toolsExample()}</section>

<section class="block"><h2>What the paid step adds, and what it does not</h2>
<p><strong>It adds volume, history and a schedule.</strong> The free tools answer "what is true now, for this page". Pro answers "what changed, across 300 sites, since March". A monitor answers "tell me when it changes, without me asking".</p>
<p><strong>It does not improve the checks.</strong> The same rules run on the free page and in the paid call, so a page that fails here fails there. Paying does not raise a score.</p>
<p><strong>It does not crawl your whole site.</strong> The index reads one page per domain, usually the home page. A clean home page can hide a broken checkout, and the paid data has the same blind spot.</p>
<p><strong>There is no SLA on the free endpoint.</strong> It is a check you run now. If you need a promise, none of these plans makes one.</p></section>

<section class="block"><h2>The comparison that matters</h2>
<p>Lighthouse is free, official and better than our tools at what it measures: performance, accessibility, best practices and SEO. It does not measure the AI crawler layer. The comparison page says which question belongs to which tool: <a href="${TOOLS_COMPARE}">our audit tools and Lighthouse</a>.</p>
<p>Best next step:</p>
${nextSteps(["freetools-ai-readability-checker", "freetools-competitor-compare", "agentready-audit"])}</section>

${faqBlock(TOOLS_FAQ)}
${sourcesBlock([
    { name: "Free tools, JSON API", url: TOOLS.api, note: "The endpoint the example above calls, with its own documentation." },
    { name: "Free tools, index", url: TOOLS.url, note: "The nine browser tools listed on this page." },
    { name: "Codered Data API, pricing", url: DATA_API.pricing, note: "The Pro limits and price quoted above." },
  ])}`;

  return page({
    lang: "en",
    title,
    description,
    canonical: `${ORIGIN}${TOOLS_PATH}`,
    content,
    jsonLd: hubJsonLd({
      path: TOOLS_PATH,
      title,
      description,
      lang: "en",
      products: [
        {
          key: "free-audit-tools",
          name: "Codered free website audit tools",
          description: "Browser tools and a free JSON endpoint that check AI crawler access, llms.txt, security headers, JSON-LD and the sitemap of one URL.",
          offers: [{ name: "Free tools", price: "0.00", url: TOOLS.url }],
        },
        {
          key: "codered-data-api-pro",
          name: "Codered Data API Pro",
          description: "Paid step for volume and history over the whole index.",
          offers: [{ name: "Pro, monthly", price: DATA_API.priceNumber, url: DATA_API.pricing }],
        },
        {
          key: "codered-watch-pro",
          name: "Codered Watch Pro",
          description: "Paid step for scheduled checks and alerts.",
          offers: [{ name: "Pro, monthly", price: WATCH.priceNumber, url: WATCH.pricing }],
        },
      ],
      faq: TOOLS_FAQ,
      references: [
        { name: "Free tools JSON API", url: TOOLS.api },
        { name: "Codered Data API pricing", url: DATA_API.pricing },
      ],
    }),
    alternates: [
      { hreflang: "en", href: `${ORIGIN}${TOOLS_PATH}` },
      { hreflang: "de", href: `${ORIGIN}${HUBS.tools.de}` },
      { hreflang: "x-default", href: `${ORIGIN}${TOOLS_PATH}` },
    ],
  });
}

function toolsCompare() {
  const title = "Our audit tools and Lighthouse";
  const description = clamp("Lighthouse is free, official and better at performance and accessibility. It does not test AI crawler access. Which tool answers which question.");
  const faq = [
    {
      q: "Is Lighthouse better than these tools?",
      a: "For performance, accessibility, best practices and SEO, yes. It is Google's open-source audit, it runs in Chrome DevTools and in continuous integration, and it is maintained by a team we do not have. Use it first for those four.",
    },
    {
      q: "What does Lighthouse not check?",
      a: "It does not apply robots.txt to GPTBot, ClaudeBot or PerplexityBot, it does not validate an llms.txt file, and it does not report whether a page carries the structured data an agent uses to complete a task. Those are the checks here.",
    },
    {
      q: "Do I need both?",
      a: "Probably. Lighthouse for the user-facing quality, one of these checks for the agent-facing layer. Neither is a substitute for the other, and neither one is a full audit of a site.",
    },
  ];
  const content = `${hubCrumbs(TOOLS_COMPARE, "Our audit tools and Lighthouse")}
<h1>Our audit tools and Lighthouse</h1>
<p class="lead">Lighthouse is the better tool for four of the five things people mean by "website audit". We are not going to pretend otherwise. This page puts the two next to each other and shows the one layer Lighthouse does not cover.</p>
<section class="block"><h2>Side by side</h2>
${dataTable(
    "Two tools, two questions",
    ["", "Lighthouse", "These free tools"],
    [
      ["Cost", "Free and open source", "Free, no key"],
      ["Where it runs", "Chrome DevTools, the command line, continuous integration", "A browser page, or one HTTP call"],
      ["Reports", "Performance, accessibility, best practices, SEO", "AI crawler rules, llms.txt, security headers, JSON-LD, sitemap, agent task coverage"],
      ["Speed and Core Web Vitals", "Yes, with lab and field data", "No"],
      ["AI crawler access", "Not reported", "The main check"],
      ["History", "Per run, stored by you", "Free: none. Pro: change history over the index"],
      ["Maintained by", "The Chrome team", "Us, in public, with the limits written down"],
    ],
  )}
<p class="meta">The four Lighthouse categories are from <a href="https://developer.chrome.com/docs/lighthouse/overview" rel="noopener">the Lighthouse overview</a>, read on 12 December 2026. If Google adds a category, this table is stale and the source link wins.</p></section>
<section class="block"><h2>Use Lighthouse when</h2>
<ul>
<li>You want to know why a page is slow, or which images and scripts cost the most.</li>
<li>You need an accessibility audit with a standard behind it.</li>
<li>You want one score in continuous integration that a team already recognises.</li>
</ul>
<h3>Use these tools when</h3>
<ul>
<li>You want to know whether GPTBot and ClaudeBot may read the page at all.</li>
<li>You published an llms.txt and want to know if it parses.</li>
<li>You want to see the page as a crawler sees it: title, headings, links, structured data.</li>
</ul>
<p>Back to <a href="${TOOLS_PATH}">the free website audit tools</a>, or read the guide that explains the checks: <a href="/can-ai-agents-read-your-site/">Can AI agents read your site? The 11 checks</a>.</p></section>
${faqBlock(faq)}
${sourcesBlock([
    { name: "Lighthouse overview", url: "https://developer.chrome.com/docs/lighthouse/overview", note: "The four categories and where Lighthouse runs." },
    { name: "Free tools, JSON API", url: TOOLS.api, note: "The endpoint behind the free check." },
  ])}`;

  return page({
    lang: "en",
    title,
    description,
    canonical: `${ORIGIN}${TOOLS_COMPARE}`,
    content,
    jsonLd: hubJsonLd({
      path: TOOLS_COMPARE,
      title,
      description,
      lang: "en",
      products: [
        {
          key: "free-audit-tools",
          name: "Codered free website audit tools",
          description: "Free checks for AI crawler access, llms.txt, security headers, JSON-LD and the sitemap.",
          offers: [{ name: "Free tools", price: "0.00", url: TOOLS.url }],
        },
      ],
      faq,
      references: [
        { name: "Lighthouse overview", url: "https://developer.chrome.com/docs/lighthouse/overview" },
        { name: "Free tools JSON API", url: TOOLS.api },
      ],
    }),
  });
}

// --- routing --------------------------------------------------------------

const ROUTES = {
  [API_PATH]: apiHub,
  [API_COMPARE]: apiCompare,
  [WATCH_PATH]: watchHub,
  [WATCH_COMPARE]: watchCompare,
  [TENDER_PATH]: tenderHub,
  [TENDER_COMPARE]: tenderCompare,
  [TOOLS_PATH]: toolsHub,
  [TOOLS_COMPARE]: toolsCompare,
};

/** The English buyer pages, or null when the path is not one of them. */
export function buyerPage(path) {
  const build = ROUTES[String(path || "").toLowerCase()];
  return build ? build() : null;
}

export { BUYER_PAGES };
