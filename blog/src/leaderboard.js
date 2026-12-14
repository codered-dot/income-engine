// The leaderboard as the evidence layer of the blog.
//
// /ai-readiness-leaderboard on freetools measured 60 well-known developer
// sites with eleven AI-readiness checks on 2026-12-13, one run each, between
// 02:36 and 02:38 UTC. 56 sites got a score, mean 53.89 (53.9). The raw JSON is
// at /ai-readiness-leaderboard.json.
//
// Only facts from that run are printed here. The case-study lines below also
// print where the two runs differ, because a reader who checks both pages will
// see different numbers and deserves the reason, not a footnote.

export const LEADERBOARD = {
  en: "https://freetools.codered-engine.workers.dev/ai-readiness-leaderboard",
  de: "https://freetools.codered-engine.workers.dev/de/ai-readiness-leaderboard",
  json: "https://freetools.codered-engine.workers.dev/ai-readiness-leaderboard.json",
  date: "2026-12-13",
  sites: 60,
  scored: 56,
  mean: "53.9",
  startedAt: "2026-12-13T02:36:02.180Z",
  finishedAt: "2026-12-13T02:37:29.663Z",
};

// The rows that touch our own case studies. `null` means the site was not one
// of the 60, which is a fact worth saying as plainly as a score.
const ROWS = {
  "supabase-com": { domain: "supabase.com", score: 83, rank: 5, at: "2026-12-13T02:36:44.643Z" },
  "cloudflare-developers": { domain: "cloudflare.com", host: "developers.cloudflare.com", score: 92, rank: 1, at: "2026-12-13T02:36:43.663Z" },
  "linear-app": null,
};

const COPY = {
  en: {
    line: (url) =>
      `The leaderboard measured 60 well-known developer sites with eleven AI-readiness checks on 13 December 2026 — 56 got a score, the mean was 53.9 out of 100, and every row carries the time it was measured: <a href="${url}" rel="noopener">the AI readiness leaderboard</a>.`,
    label: "Row",
  },
  de: {
    line: (url) =>
      `Die Rangliste hat am 13. Dezember 2026 60 bekannte Entwickler-Websites mit elf Prüfungen zur KI-Lesbarkeit gemessen — 56 erhielten eine Punktzahl, der Mittelwert liegt bei 53,9 von 100, und jede Zeile nennt den Zeitpunkt der Messung: <a href="${url}" rel="noopener">die Rangliste zur KI-Lesbarkeit</a>.`,
    label: "Platz",
  },
};

/**
 * One sentence and one link, in the page's own language. `lang` picks the
 * German leaderboard for a German page; nothing else changes.
 */
export function leaderboardLine(lang = "en") {
  const copy = COPY[lang] || COPY.en;
  const url = LEADERBOARD[lang] || LEADERBOARD.en;
  return `<p class="leaderboard-line">${copy.line(url)}</p>`;
}

const CASE_COPY = {
  "supabase-com": {
    en: (row, own, url, ownScore) =>
      `The leaderboard has supabase.com at ${row.score}/100, rank ${row.rank}, measured at ${row.at}. This page's ${ownScore} comes from a separate run at ${own} on the same host with a different check set and different weights, so the two numbers do not agree, and neither one is wrong. <a href="${url}" rel="noopener">Rank ${row.rank} in the leaderboard</a>.`,
    de: (row, own, url, ownScore) =>
      `Die Rangliste führt supabase.com mit ${row.score} von 100 auf Platz ${row.rank}, gemessen um ${row.at}. Die ${ownScore} auf dieser Seite stammen aus einem eigenen Lauf um ${own} auf demselben Host, mit anderer Prüfmenge und anderer Gewichtung; die beiden Zahlen stimmen also nicht überein, und keine von beiden ist falsch. <a href="${url}" rel="noopener">Platz ${row.rank} in der Rangliste</a>.`,
  },
  "cloudflare-developers": {
    en: (row, own, url, ownScore) =>
      `The leaderboard measured cloudflare.com at ${row.score}/100, rank ${row.rank}, at ${row.at}, but it did not measure this host: developers.cloudflare.com is not one of the 60 sites. Different host, different day and a different check set, so the ${ownScore} here and the ${row.score} there do not agree and are not meant to. <a href="${url}" rel="noopener">cloudflare.com in the leaderboard</a>.`,
    de: (row, own, url, ownScore) =>
      `Die Rangliste hat cloudflare.com mit ${row.score} von 100 auf Platz ${row.rank} gemessen, um ${row.at}, aber nicht diesen Host: developers.cloudflare.com gehört nicht zu den 60 Websites. Anderer Host, anderer Tag und andere Prüfmenge; die ${ownScore} hier und die ${row.score} dort stimmen also nicht überein und sollen es auch nicht. <a href="${url}" rel="noopener">cloudflare.com in der Rangliste</a>.`,
  },
  "linear-app": {
    en: (row, own, url, ownScore) =>
      `linear.app is not one of the 60 sites in the leaderboard, so it has no row there, and the leaderboard neither confirms nor contradicts the ${ownScore} on this page. <a href="${url}" rel="noopener">See the 60 sites and their timestamps</a>.`,
    de: (row, own, url, ownScore) =>
      `linear.app gehört nicht zu den 60 Websites der Rangliste, hat dort also keine Zeile, und die Rangliste bestätigt die ${ownScore} auf dieser Seite weder noch widerspricht sie ihr. <a href="${url}" rel="noopener">Die 60 Websites mit ihren Zeitstempeln</a>.`,
  },
};

/**
 * The case-study line: the site's own row, its score and its timestamp, and a
 * plain answer to whether that number matches the one on this page.
 */
export function caseLeaderboardLine(key, lang, ownScore) {
  const row = ROWS[key];
  const own = CASE_OWN_RUN[key];
  const copy = CASE_COPY[key];
  if (!copy) return "";
  const language = lang === "de" ? "de" : "en";
  const text = copy[language];
  const url = LEADERBOARD[language];
  return `<p class="leaderboard-line">${text(row, own, url, ownScore)}</p>`;
}

// The finish time of each case-study run, from case-studies.generated.js. It is
// repeated here, not read from the data, because the sentence that compares the
// two runs may not change when a new run is added.
const CASE_OWN_RUN = {
  "supabase-com": "2026-12-13T00:08:53Z",
  "cloudflare-developers": "2026-12-13T00:17:37Z",
  "linear-app": "2026-12-13T00:06:02Z",
};
