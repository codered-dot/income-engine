// The leaderboard is the evidence layer: every page that sells or explains the
// eleven checks carries one sentence and one link to it, in its own language.
// The case-study pages carry their site's own row, and say plainly when the two
// numbers do not match.

import test from "node:test";
import assert from "node:assert/strict";
import { resolve } from "../src/pages.js";
import { CASE_STUDIES } from "../src/case-studies.generated.js";

const LB = {
  en: "https://freetools.codered-engine.workers.dev/ai-readiness-leaderboard",
  de: "https://freetools.codered-engine.workers.dev/de/ai-readiness-leaderboard",
};

function mainOf(html) {
  return html.slice(html.indexOf("<main"), html.indexOf("</main>"));
}

function lineOf(html) {
  const main = mainOf(html);
  const start = main.indexOf('<p class="leaderboard-line">');
  if (start === -1) return "";
  return main.slice(start, main.indexOf("</p>", start));
}

const PAGES = [
  "/",
  "/de/",
  "/topics/",
  "/de/topics/",
  "/ai-readiness",
  "/de/ki-sichtbarkeit",
  "/audit",
  "/audit/de",
  "/audit/sample",
  "/case-studies",
  "/de/fallstudien",
  "/ai-readiness-report",
  "/de/ai-readiness-report",
  "/state-of-ai-readiness-december-2026",
  "/de/stand-der-ki-lesbarkeit-dezember-2026",
  "/digest",
  "/de/digest",
  "/ai-readiness-api",
  "/ai-readiness-api/free-or-pro",
  "/website-change-monitoring",
  "/website-change-monitoring/uptimerobot-alternative",
  "/eu-tenders-api",
  "/eu-tenders-api/ted-or-feed",
  "/website-audit-tools",
  "/website-audit-tools/vs-lighthouse",
  "/de/website-ueberwachen",
  "/de/website-check-kostenlos",
];

test("every page that makes the claim links the leaderboard in its own language", () => {
  const sitemap = resolve("/sitemap.xml").body;
  const topicPaths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((match) => new URL(match[1]).pathname)
    .filter((path) => /^\/(de\/)?topic\//.test(path));
  assert.ok(topicPaths.length >= 16, `only ${topicPaths.length} topic pages`);

  for (const path of [...PAGES, ...topicPaths]) {
    const res = resolve(path);
    assert.equal(res.status, 200, path);
    const lang = res.body.includes('<html lang="de">') ? "de" : "en";
    const line = lineOf(res.body);
    assert.ok(line, `${path}: no leaderboard line in the body`);
    assert.ok(line.includes(`href="${LB[lang]}" rel="noopener"`), `${path}: wrong language or no rel=noopener`);
    assert.equal((mainOf(res.body).match(/<p class="leaderboard-line">/g) || []).length, 1, `${path}: exactly one line`);
    assert.ok(line.includes("60") && line.includes("13. Dezember") === (lang === "de"), `${path}: the site count or the date is missing`);
    assert.ok(line.includes(lang === "de" ? "53,9" : "53.9"), `${path}: the mean is missing`);
    assert.ok(line.includes(lang === "de" ? "Zeitpunkt" : "time it was measured"), `${path}: the timestamp promise is missing`);
  }
});

test("an article about another subject keeps its own calls to action", () => {
  for (const path of ["/uptime-monitoring-guide/", "/check-dmarc-record/", "/de/uptime-ueberwachen/"]) {
    assert.equal(lineOf(resolve(path).body), "", `${path}: leaderboard line on an unrelated article`);
  }
  for (const path of ["/llms-txt-guide/", "/what-is-mcp/", "/de/llms-txt-erstellen/", "/structured-data-for-agent-discovery/"]) {
    assert.ok(lineOf(resolve(path).body), `${path}: no leaderboard line on an AI-readiness article`);
  }
});

test("each case study names its own leaderboard row and agrees or disagrees", () => {
  const supabase = CASE_STUDIES.find((study) => study.key === "supabase-com");
  for (const lang of ["en", "de"]) {
    const path = lang === "de" ? "/de/fallstudien/supabase-com" : "/case-studies/supabase-com";
    const line = lineOf(resolve(path).body);
    assert.ok(line.includes(`${supabase.score}`), `${path}: the page score is gone`);
    assert.ok(line.includes("83"), `${path}: the leaderboard score is missing`);
    assert.ok(line.includes("2026-12-13T02:36:44.643Z"), `${path}: the leaderboard timestamp is missing`);
    assert.ok(line.includes(lang === "de" ? "stimmen also nicht überein" : "do not agree"), `${path}: no plain disagreement`);
  }

  for (const lang of ["en", "de"]) {
    const cloudflare = lineOf(resolve(lang === "de" ? "/de/fallstudien/cloudflare-developers" : "/case-studies/cloudflare-developers").body);
    assert.ok(cloudflare.includes("92"), `${lang}: the cloudflare.com row score is missing`);
    assert.ok(cloudflare.includes(lang === "de" ? "gehört nicht zu den 60" : "not one of the 60 sites"), `${lang}: host difference not stated`);

    const linear = lineOf(resolve(lang === "de" ? "/de/fallstudien/linear-app" : "/case-studies/linear-app").body);
    assert.ok(linear.includes("70"), `${lang}: the page score is missing`);
    assert.ok(linear.includes(lang === "de" ? "gehört nicht zu den 60" : "not one of the 60 sites"), `${lang}: a missing row is hidden`);
  }
});
