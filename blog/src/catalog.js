// The catalogue that ships today lives in catalog-base.js. The six
// buyer-question posts added on 15 December 2026 live in new-articles.js.
// This module merges both lists so every consumer (build scripts, pages,
// content gate, tests) imports one ARTICLES array.
import { ARTICLES as BASE_ARTICLES } from "./catalog-base.js";
import { NEW_ARTICLES } from "./new-articles.js";

export * from "./catalog-base.js";

// The six distribution articles were edited on 16 December 2026 to link the
// free tool that matches their subject. Keep the original publish date and
// record the edit separately, so the page and the sitemap can show it.
export const UPDATED = {
  "llms-txt-guide": "2026-12-16",
  "can-ai-agents-read-your-site": "2026-12-16",
  "json-ld-validation-errors": "2026-12-16",
  "sitemap-hygiene": "2026-12-16",
  "security-headers-explained": "2026-12-16",
  "can-chatgpt-read-your-website": "2026-12-16",
};

export const ARTICLES = [...BASE_ARTICLES, ...NEW_ARTICLES].map((article) =>
  UPDATED[article.slug] ? { ...article, updated: UPDATED[article.slug] } : article,
);

export function articlesByTopic(topic) {
  return ARTICLES.filter((a) => a.topic === topic);
}

export function articlesByLang(lang) {
  return ARTICLES.filter((a) => a.lang === lang);
}
