// The catalogue that ships today lives in catalog-base.js. The six
// buyer-question posts added on 15 December 2026 live in new-articles.js.
// This module merges both lists so every consumer (build scripts, pages,
// content gate, tests) imports one ARTICLES array.
import { ARTICLES as BASE_ARTICLES } from "./catalog-base.js";
import { NEW_ARTICLES } from "./new-articles.js";

export * from "./catalog-base.js";

export const ARTICLES = [...BASE_ARTICLES, ...NEW_ARTICLES];

export function articlesByTopic(topic) {
  return ARTICLES.filter((a) => a.topic === topic);
}

export function articlesByLang(lang) {
  return ARTICLES.filter((a) => a.lang === lang);
}
