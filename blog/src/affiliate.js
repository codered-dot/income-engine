// Affiliate placements and the counted outbound hop.
//
// The data lives in affiliate/links.json and reaches the Worker through
// src/affiliate.generated.js (built by scripts/build-content.mjs). A page shows
// a partner only when links.json has a placement for that exact article, so a
// link cannot appear on a page nobody chose.

import { LINKS } from "./affiliate.generated.js";
import { record, trackClick } from "./clicks.js";
import { SECURITY_HEADERS } from "./headers.js";
import { escapeHtml } from "./markdown.js";

export const DISCLOSURE = LINKS.disclosure;
export const PARTNERS = LINKS.partners;
export const PLACEMENTS = LINKS.placements;

const BY_PAGE = new Map(PLACEMENTS.map((placement) => [`${placement.lang}/${placement.slug}`, placement]));

// A bot gets the tagged URL and no count. Same list as the tools funnel.
const BOT_UA =
  /bot\b|bot\/|crawl|spider|slurp|facebookexternalhit|embedly|quora link preview|pinterest|slackbot|telegrambot|discordbot|whatsapp|curl\/|wget|python-requests|go-http-client|node-fetch|undici|phantomjs|pagespeed|lighthouse|gtmetrix|pingdom|uptime|verify\//i;

export function isBotUA(userAgent) {
  return BOT_UA.test(String(userAgent || ""));
}

export function placementFor(lang, slug) {
  return BY_PAGE.get(`${lang}/${slug}`) || null;
}

export function goPath(partnerSlug) {
  return `/go/${partnerSlug}`;
}

// The partner URL with our referral tag, or the plain URL when tagging is off
// (Do Not Track): no tag means nothing to attribute.
export function affiliateTarget(partner, { tag = true } = {}) {
  const url = new URL(partner.target);
  if (tag && partner.tag) {
    const [name, value] = partner.tag.split("=");
    if (name && value) url.searchParams.set(name, value);
  }
  return url.toString();
}

// The visible block under an article: heading, disclosure, two sentences, one
// link. It sits after the article body and after our own product box, so the
// free answer always comes first.
export function affiliateBlock(article) {
  const placement = placementFor(article.lang, article.slug);
  if (!placement) return "";
  const partner = PARTNERS[placement.partner];
  if (!partner) return "";
  const disclosure = DISCLOSURE[article.lang];
  return `<aside class="affiliate">
<h2>${escapeHtml(placement.heading)}</h2>
<p class="affiliate-note">${escapeHtml(disclosure)}</p>
<p>${escapeHtml(placement.body)}</p>
<p><a class="affiliate-cta" href="${goPath(placement.partner)}" rel="sponsored nofollow noopener">${escapeHtml(placement.cta)}</a></p>
</aside>`;
}

function plain(status, text, extra = {}) {
  return new Response(text, {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
      ...SECURITY_HEADERS,
      ...extra,
    },
  });
}

// GET /go/<partner>: count the click, then hand the reader to the partner.
// Do Not Track gets the plain URL and no count. A bot user agent gets the
// tagged URL and no count, so a crawler cannot inflate the numbers.
export async function affiliateRedirect(request, env, ctx, url) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return plain(405, "Method not allowed. This route serves GET and HEAD.\n", { allow: "GET, HEAD" });
  }

  const slug = url.pathname.slice("/go/".length).replace(/\/+$/, "").toLowerCase();
  const partner = PARTNERS[slug];
  if (!partner) {
    return plain(404, "No partner with that name.\n", { "x-robots-tag": "noindex" });
  }

  const dnt = request.headers.get("dnt") === "1" || request.headers.get("sec-gpc") === "1";
  const bot = isBotUA(request.headers.get("user-agent"));

  if (!dnt && !bot) {
    const job = record(env, slug);
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(job);
    trackClick(job);
  }

  return new Response(null, {
    status: 302,
    headers: {
      location: affiliateTarget(partner, { tag: !dnt }),
      "cache-control": "no-store",
      "x-robots-tag": "noindex",
      "x-affiliate": dnt ? "dnt" : bot ? "bot" : "counted",
      ...SECURITY_HEADERS,
    },
  });
}
