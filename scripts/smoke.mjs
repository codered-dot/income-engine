#!/usr/bin/env node
/**
 * Smoke test: request the main URLs and fail if any one is wrong.
 *
 *   node scripts/smoke.mjs
 *   SMOKE_BASE=http://127.0.0.1:3002 node scripts/smoke.mjs
 */

const BASE = (process.env.SMOKE_BASE || process.env.SITE_ORIGIN || "https://codered-dot.github.io/income-engine").replace(/\/+$/, "");
const TIMEOUT = Number(process.env.SMOKE_TIMEOUT || 20000);

const PAGE = [
  ["/", "<html"],
  ["/de/", "<html"],
  ["/tools/", "All 16 free tools"],
  ["/start/", "Check your site free"],
  ["/start/de/", "Website kostenlos prüfen"],
  ["/tools/llms-txt-checker", "<html"],
  ["/tools/llms-txt-checker/", "How to fix it"],
  ["/tools/robots-ai-checker/", "Who it is for:"],
  ["/tools/security-headers-grader/", "Who it is for:"],
  ["/tools/json-ld-checker/", "Who it is for:"],
  ["/tools/sitemap-checker/", "Who it is for:"],
  ["/tools/ai-readiness-check/", "Who it is for:"],
  ["/tools/ai-readability-checker/", "Who it is for:"],
  ["/tools/chatgpt-visibility-checker/", "Who it is for:"],
  ["/tools/ai-sitemap-schema-checker/", "Who it is for:"],
  ["/tools/ai-agent-task-checker/", "Who it is for:"],
  ["/tools/competitor-ai-compare/", "Who it is for:"],
  ["/tools/ai-crawler-policy-generator/", "Who it is for:"],
  ["/tools/llms-txt-generator/", "Who it is for:"],
  ["/tools/de/llms-txt-generator/", "Who it is for:"],
  ["/tools/score/", "Who it is for:"],
  ["/tools/check/", "llms.txt"],
  ["/tools/check/", "Who it is for:"],
  ["/tools/stats/", "Stats"],
  ["/research/gpsr-field-check/", "49 of 49 loaded pages"],
  ["/research/gpsr-field-check/", "Sources and evidence"],
  ["/freelance/agent-proof-sheet/", "Agent Misuse Test"],
  ["/freelance/agent-proof-sheet/", "€690"],
  ["/mandatescope/", "MandateScope"],
  ["/mandatescope/", "MS-POLICY-1"],
  ["/mandatescope/ai-agent-purchase-dispute/", "Who pays when an AI agent"],
  ["/mandatescope/ai-agent-purchase-dispute/", "MS-POLICY-1"],
  ["/mandatescope/ai-agent-purchase-dispute/", "AMOUNT_EXCEEDS_TOTAL"],
  ["/mandatescope/ai-agent-purchase-dispute/", "npm publish is not done yet"],
  ["/", "data-start-band"],
  ["/", "buy.stripe.com/bJe5kGgmuawo9CV6hO4ko1d"],
  ["/de/", "data-start-band"],
  ["/tools/", "data-developer-offers"],
  ["/sitemap.xml", "/mandatescope/"],
  ["/sitemap.xml", "/research/gpsr-field-check/"],
  ["/hire/", "<html"],
  ["/hire/", "data-hit-beacon=\"hire\""],
  ["/hire/", "data-hit-click-beacon=\"hire-cta\""],
  ["/hire/", "data-conversion-next-step"],
  ["/hire/", "Pay €149 — start the audit"],
  ["/hire/", "data-currency-note"],
  ["/hire/", "Who runs this"],
  ["/hire/de/", "data-hit-beacon=\"hire-de\""],
  ["/hire/de/", "data-hit-click-beacon=\"hire-cta\""],
  ["/hire/de/", "data-currency-note"],
  ["/hire/de/", "Wer dahinter steht"],
  ["/hire/terms/", "ProvenLine"],
  ["/hire/de/terms/", "ProvenLine"],
  ["/start/", "data-hit-beacon=\"start\""],
  ["/start/de/", "data-hit-beacon=\"start-de\""],
  ["/tools/check/", "data-hit-beacon=\"check\""],
  ["/tools/ai-readiness-check/", "data-hit-beacon=\"ai-readiness-check\""],
  ["/reports/", "noindex"],
  ["/404.html", "not found"],
  ["/sitemap.xml", "<urlset"],
  ["/sitemap-de.xml", "<urlset"],
  ["/sitemap-index.xml", "<sitemapindex"],
  ["/tools/sitemap.xml", "<urlset"],
  ["/hire/sitemap.xml", "<urlset"],
  ["/robots.txt", "tools/sitemap.xml"],
  ["/rss.xml", "<rss"],
  ["/llms.txt", "## Free tools"],
  ["/llms.txt", "/mandatescope/ai-agent-purchase-dispute/"],
  ["/llms-full.txt", "## MandateScope"],
  ["/ai.txt", "# Free tools"],
  ["/data/site.json", "\"version\""],
  ["/data/stats.json", "\"generatedAt\""],
  ["/data/counters/latest.json", "\"version\""],
  ["/data/inventory.json", "\"sections\""],
  ["/data/check/index.json", "\"results\""],
  ["/data/hits.json", "\"counts\""],
  ["/data/hits.json", "github-release-assets"],
  ["/inbox/", "AUTONOMOUS SEND RAIL"],
  ["/inbox/", "SENT — PLATFORM CONFIRMED"],
  ["/inbox/", "REFUSED — NOT SENT"],
  ["/inbox/", "Send funnel:"],
  ["/inbox/", "Copy proposal"],
  ["/inbox/", "Copy send-ready pack"],
  ["/inbox/", "Source yield"],
  ["/inbox/", "Dropped sources"],
  ["/inbox/", "Last successful fetch"],
  ["/inbox/", "Waiting on me"],
  ["/inbox/", "Best draft:"],
  ["/inbox/", "Refusals by code"],
  ["/inbox/", "Top five fit-reject sub-reasons"],
  ["/data/proposals/today.json", "\"drafts\""],
  ["/data/proposals/refusals.json", "income-engine/refusals-v1"],
];

const STUBS = [
  ["/p/what-is-llms-txt", "/tools/p/what-is-llms-txt"],
  ["/for/wordpress", "/tools/for/wordpress"],
  ["/de/was-ist-llms-txt", "/tools/de/was-ist-llms-txt"],
  ["/check", "/tools/check/"],
  ["/stats", "/tools/stats/"],
  ["/guides", "/tools/guides"],
  ["/ai-readiness-check", "/tools/ai-readiness-check"],
];

async function get(path) {
  const res = await fetch(BASE + path, {
    redirect: "follow",
    signal: AbortSignal.timeout(TIMEOUT),
    headers: { "user-agent": "codered-smoke/1.0" },
  });
  return { status: res.status, body: await res.text() };
}

const failures = [];
const rows = [];

for (const [path, marker] of PAGE) {
  try {
    const r = await get(path);
    const ok = r.status === 200 && r.body.includes(marker);
    rows.push({ path, status: r.status, ok });
    if (!ok) failures.push(`${path}: status ${r.status}${r.body.includes(marker) ? "" : `, marker "${marker}" missing`}`);
  } catch (err) {
    rows.push({ path, status: 0, ok: false });
    failures.push(`${path}: ${err.message}`);
  }
}

for (const [path, target] of STUBS) {
  try {
    const r = await get(path);
    const ok = r.status === 200 && /http-equiv="refresh"/.test(r.body) && r.body.includes(target);
    rows.push({ path, status: r.status, ok });
    if (!ok) failures.push(`${path}: expected a redirect stub to ${target}, got status ${r.status}`);
  } catch (err) {
    rows.push({ path, status: 0, ok: false });
    failures.push(`${path}: ${err.message}`);
  }
}

for (const row of rows) console.log(`${row.ok ? "ok  " : "FAIL"} ${String(row.status).padEnd(3)} ${row.path}`);

if (failures.length) {
  console.error(`\n${failures.length} failure(s) against ${BASE}:`);
  for (const f of failures) console.error(" - " + f);
  process.exit(1);
}
console.log(`\nall ${rows.length} URLs ok against ${BASE}`);
