import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256, slugsFromRelease } from "../scripts/publish-devto.mjs";
import { summarize as summarizeDevto, formatTable as formatDevtoTable } from "../scripts/devto-stats.mjs";
import { HEADER_CHECKS, CHECK_LIST, letterGrade } from "../migrate/lib/tool-runtime.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const POSTS = join(ROOT, "traffic/posts");

const POSTS_READY = [
  "2026-12-16-ai-crawlers-40-sites",
  "2026-12-16-llms-robots-exact-lines",
  "2026-12-16-from-84-to-95-same-site",
  "2026-12-16-github-release-hit-counter",
  "2026-12-17-free-five-checks-56-sites",
  "2026-12-17-security-headers-56-sites",
  "2026-12-17-same-three-passes-92-vs-56",
];

const MANDATESCOPE_SLUG = "2026-12-17-mandatescope-agent-purchase-evidence";
const MANDATESCOPE_RULE5_SLUG = "2026-12-17-mandatescope-rule-5-in-code";
const MANDATESCOPE_WHOPAYS_SLUG = "2026-12-18-mandatescope-who-pays";
const POSTS_RELEASE = [...POSTS_READY, MANDATESCOPE_SLUG, MANDATESCOPE_RULE5_SLUG, MANDATESCOPE_WHOPAYS_SLUG];

function readRecord(slug) {
  return JSON.parse(readFileSync(join(POSTS, slug, "record.json"), "utf8"));
}

describe("traffic post records", () => {
  for (const slug of POSTS_READY) {
    test(`${slug}: record has venue, rule, exact text and a stored data source`, () => {
      const record = readRecord(slug);
      const article = readFileSync(join(POSTS, slug, "article.md"), "utf8");
      assert.equal(record.slug, slug);
      assert.equal(record.venue, "dev.to");
      assert.equal(record.account, "codered-engine");
      assert.ok(record.title.length > 20);
      assert.ok(["ready", "published"].includes(record.status));
      assert.ok(Array.isArray(record.tags) && record.tags.length <= 4);
      assert.ok(record.tags.includes("abotwrotethis"));
      const body = typeof record.exactText === "string" ? record.exactText : article;
      if (typeof record.exactText === "string") assert.equal(record.exactText, article, "exactText matches article.md");
      assert.equal(record.textSha256, sha256(article), "sha256 matches article.md");
      assert.ok(article.length > 1000);
      assert.ok(record.articleFile === `traffic/posts/${slug}/article.md`);
      assert.ok(record.ruleChecked);
      assert.ok(record.ruleChecked.source.startsWith("https://dev.to/terms"));
      assert.ok(record.ruleChecked.selfPromotionOrLinkPolicy.length > 20);
      const quotes = [
        ...(record.ruleChecked.quotes || []),
        ...((record.ruleChecked.aiGuidelines && record.ruleChecked.aiGuidelines.quotes) || []),
      ].map((q) => q.text).join("\n");
      assert.match(quotes, /designed primarily for the purposes of promotion or creating backlinks/);
      assert.match(quotes, /substantial content/);
      assert.match(quotes, /Promote any business, program, or course \(including your own\)/);
      assert.ok(Array.isArray(record.dataSources) && record.dataSources.length >= 1);
      for (const source of record.dataSources) {
        assert.ok(existsSync(join(ROOT, source)), `data source exists: ${source}`);
      }
      if (record.status === "published") {
        assert.match(record.liveUrl, /^https:\/\/dev\.to\//);
      } else {
        assert.equal(record.liveUrl, null);
      }
    });

    test(`${slug}: article stands alone and links only to the free checker`, () => {
      const text = readFileSync(join(POSTS, slug, "article.md"), "utf8");
      assert.match(text, /^# /m);
      assert.match(text, /AI assistant/i, "AI disclosure in copy");
      assert.match(text, /## Method|## The robots\.txt groups/);
      assert.match(text, /## Limits/);
      assert.ok(/\|.*\|/.test(text), "has a Markdown table");
      const urls = [...text.matchAll(/https?:\/\/[^\s)>\]]+/g)].map((m) => m[0].replace(/[.,;:]+$/, ""));
      const links = [...text.matchAll(/\]\((https?:\/\/[^)]+)\)/g)].map((m) => m[1]);
      const unique = new Set([...urls, ...links]);
      for (const url of unique) {
        assert.ok(
          url === "https://codered-dot.github.io/income-engine/tools/ai-readiness-check/" ||
            url.startsWith("https://example.com/"),
          `unexpected URL in article: ${url}`,
        );
      }
      assert.ok(
        text.includes("https://codered-dot.github.io/income-engine/tools/ai-readiness-check/"),
        "closing line points to the free checker",
      );
      assert.ok(!/\$149|€149|buy\.stripe\.com|hire\.codered-engine\.workers\.dev|checkout/i.test(text), "no paid offer or checkout link");
    });
  }

  test("study numbers match the stored run used by article 1", () => {
    const run = JSON.parse(readFileSync(join(ROOT, "traffic/studies/2026-12-16-ai-crawlers/run.json"), "utf8"));
    const article1 = readFileSync(join(POSTS, "2026-12-16-ai-crawlers-40-sites", "article.md"), "utf8");
    for (const value of ["33.3%", "23.1%", "25.6%", "5.1%", "28.2%", "35.9%", "41.0%", "27.5%", "35.0%", "42.5%"]) {
      assert.ok(article1.includes(value), `article includes ${value}`);
    }
    assert.equal(run.summary.llmsFound, run.sites.filter((site) => site.facts.llmsFound).length);
    assert.equal(run.summary.jsonLdFound, run.sites.filter((site) => site.facts.jsonLd).length);
    assert.equal(run.summary.sitemapFound, run.sites.filter((site) => site.facts.sitemap).length);
    assert.equal(run.summary.wildcardBlocksRoot, run.sites.filter((site) => site.robots?.analysis?.wildcardBlocksRoot).length);
    const scores = run.sites.map((site) => site.facts.score).filter((n) => Number.isFinite(n));
    const mean = Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 10) / 10;
    assert.equal(run.summary.scores.mean, mean);
  });

  test("article 2 quotes the stored robots.txt groups and proof run", () => {
    const article2 = readFileSync(join(POSTS, "2026-12-16-llms-robots-exact-lines", "article.md"), "utf8");
    const robots = readFileSync(join(ROOT, "migrate/proof/llms-robots/robots.txt"), "utf8");
    for (const block of robots.split(/\n\n+/)) {
      if (!/^User-agent:/m.test(block)) continue;
      const lines = block
        .split(/\r?\n/)
        .filter((l) => /^(#|User-agent:|Allow:|Disallow:)/.test(l))
        .join("\n");
      assert.ok(article2.includes(lines), `article 2 contains proof block: ${lines.split("\n")[0]}`);
    }
    const proof = JSON.parse(readFileSync(join(ROOT, "migrate/proof/llms-robots/run.json"), "utf8"));
    assert.equal(proof.log.length, 8);
    assert.ok(proof.log.every((row) => row.status === 200));
    assert.equal(proof.pages.length, 7);
    assert.ok(article2.includes("7 pages"));
    assert.ok(article2.includes("8 HTTP requests"));
  });

  test("article 3 numbers match the two stored Netlify audit runs", () => {
    const a = JSON.parse(readFileSync(join(ROOT, "blog/report/sample/netlify.com-2026-12-12.json"), "utf8"));
    const b = JSON.parse(readFileSync(join(ROOT, "report/sample/netlify.com-2026-12-14.json"), "utf8"));
    const article = readFileSync(join(POSTS, "2026-12-16-from-84-to-95-same-site", "article.md"), "utf8");
    assert.equal(a.score, 84);
    assert.equal(a.grade, "B");
    assert.equal(a.checked_at, "2026-12-12T10:17:04.523Z");
    assert.equal(b.score, 95);
    assert.equal(b.grade, "A");
    assert.equal(b.fetchedAt, "2026-12-14T10:07:24.120Z");
    assert.equal(a.stats.htmlBytes, 197936);
    assert.equal(b.stats.htmlBytes, 197936);
    assert.equal(a.stats.ttfbMs, 195);
    assert.equal(b.stats.ttfbMs, 22);
    assert.equal(a.stats.totalMs, 1438);
    assert.equal(b.stats.totalMs, 301);
    assert.equal(a.stats.requests, 8);
    assert.equal(b.stats.requests, 11);
    for (const value of ["84", "B", "95", "A", "+11", "2026-12-12T10:17:04.523Z", "2026-12-14T10:07:24.120Z", "197,936", "195 ms", "22 ms", "1438 ms", "301 ms", "1 child sitemaps", "missing FAQPage", "2 of 6 present"]) {
      assert.ok(article.includes(value), `article 3 includes ${value}`);
    }
    const moved = { sitemap: [0, 6], "machine-interfaces": [1, 5], "performance-safety": [4.5, 5.5] };
    for (const [id, [x, y]] of Object.entries(moved)) {
      assert.equal(a.checks.find((c) => c.id === id).score, x);
      assert.equal(b.checks.find((c) => c.id === id).score, y);
    }
    assert.equal(b.fixes.reduce((sum, f) => sum + f.points, 0), 5.5);
    assert.equal(b.fixes.length, 4);
  });

  test("article 4 numbers match the frozen hit-counter snapshot and beacon files", () => {
    const snap = JSON.parse(readFileSync(join(ROOT, "traffic/hits/2026-12-16T14-37-13Z.json"), "utf8"));
    const article = readFileSync(join(POSTS, "2026-12-16-github-release-hit-counter", "article.md"), "utf8");
    assert.equal(snap.generatedAt, "2026-12-16T14:37:13.559Z");
    assert.equal(snap.total, 85);
    assert.deepEqual(snap.counts, { hire: 82, "hire-de": 0, start: 1, "start-de": 0, check: 1, "ai-readiness-check": 1 });
    for (const value of ["2026-12-16T14:37:13.559Z", "85", "82", "252 bytes", "42 bytes"]) {
      assert.ok(article.includes(value), `article 4 includes ${value}`);
    }
    for (const key of Object.keys(snap.counts)) {
      assert.equal(article.includes(`| \`${key}.gif\` | ${snap.counts[key]} |`), true, `article 4 has the ${key} row`);
    }
    for (const name of ["hire", "hire-de", "start", "start-de", "check", "ai-readiness-check"]) {
      assert.equal(readFileSync(join(ROOT, `traffic/beacons/${name}.gif`)).length, 42);
    }
  });

  test("article 5 numbers match the stored AI readiness leaderboard", () => {
    const board = JSON.parse(readFileSync(join(ROOT, "migrate/snapshot/freetools/ai-readiness-leaderboard.json"), "utf8"));
    const article = readFileSync(join(POSTS, "2026-12-17-free-five-checks-56-sites/article.md"), "utf8");
    const rows = board.rows;
    assert.equal(rows.length, 56);
    assert.equal(board.notMeasured.length, 4);
    const scores = rows.map((r) => r.score).sort((a, b) => a - b);
    const mean = Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 10) / 10;
    const median = (scores[scores.length / 2 - 1] + scores[scores.length / 2]) / 2;
    assert.equal(mean, 53.9);
    assert.equal(median, 57);
    assert.equal(scores[0], 0);
    assert.equal(scores[scores.length - 1], 92);
    const grades = {};
    for (const r of rows) grades[r.grade] = (grades[r.grade] || 0) + 1;
    assert.deepEqual(grades, { A: 1, B: 5, C: 12, D: 8, F: 30 });
    const labels = { llms: "`llms.txt`", robots: "AI crawler rules (`robots.txt`)", headers: "Security headers", jsonld: "JSON-LD", sitemap: "XML sitemap" };
    for (const [id, label] of Object.entries(labels)) {
      const counts = { pass: 0, warn: 0, fail: 0 };
      const points = [];
      for (const r of rows) {
        const c = r.checks.find((x) => x.id === id);
        counts[c.status] += 1;
        points.push(c.points);
      }
      const avg = (Math.round((points.reduce((sum, p) => sum + p, 0) / points.length) * 10) / 10).toFixed(1);
      assert.ok(article.includes(`| ${label} | ${counts.pass} | ${counts.warn} | ${counts.fail} | ${avg} |`), `article has the ${id} table row`);
    }
    for (const bot of ["GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended", "CCBot", "ChatGPT-User"]) {
      assert.equal(rows.filter((r) => r.crawlers.some((c) => c.bot === bot && c.ok)).length, rows.length);
    }
    for (const value of ["2026-12-13T02:36:02.180Z", "2026-12-13T02:37:29.663Z", "53.9", "**57**", "0 to 92", "`cloudflare.com` (92, A)", "`rust-lang.org` (0)", "stackoverflow.com", "npmjs.com", "crates.io", "hashicorp.com"]) {
      assert.ok(article.includes(value), `article 5 includes ${value}`);
    }
  });

  test("article 6 numbers match the stored security-headers results and the checker weights", () => {
    const board = JSON.parse(readFileSync(join(ROOT, "migrate/snapshot/freetools/ai-readiness-leaderboard.json"), "utf8"));
    const article = readFileSync(join(POSTS, "2026-12-17-security-headers-56-sites/article.md"), "utf8");
    const rows = board.rows;
    const check = (row, id) => row.checks.find((c) => c.id === id);
    const headers = rows.map((row) => check(row, "headers"));
    const counts = { pass: 0, warn: 0, fail: 0 };
    for (const c of headers) counts[c.status] += 1;
    assert.deepEqual(counts, { pass: 1, warn: 16, fail: 39 });
    const mean = (list) => Math.round((list.reduce((sum, n) => sum + n, 0) / list.length) * 10) / 10;
    assert.equal(mean(headers.map((c) => c.points)), 36.6);
    assert.equal(mean(rows.map((row) => check(row, "jsonld").points)), 31.8);
    assert.equal(mean(rows.map((row) => check(row, "sitemap").points)), 65.5);
    assert.equal(rows.length, 56);
    assert.equal(board.notMeasured.length, 4);
    const histogram = {};
    for (const c of headers) histogram[c.points] = (histogram[c.points] || 0) + 1;
    assert.equal(Object.values(histogram).reduce((sum, n) => sum + n, 0), 56);
    for (const [points, n] of Object.entries(histogram)) {
      assert.ok(article.includes(`| ${points} | ${n} |`), `article has the ${points}-point row`);
    }
    assert.equal(rows.filter((row) => check(row, "headers").status === "pass").map((row) => row.domain).join(","), "pypi.org");
    assert.equal(rows.filter((row) => check(row, "jsonld").status === "pass").map((row) => row.domain).join(","), "digitalocean.com");
    const F = rows.filter((row) => row.grade === "F");
    assert.equal(F.length, 30);
    assert.equal(F.filter((row) => check(row, "headers").status === "fail").length, 24);
    assert.equal(F.filter((row) => check(row, "headers").status === "fail" && check(row, "jsonld").status === "fail").length, 21);
    const nonFail = rows.filter((row) => check(row, "headers").status !== "fail");
    assert.equal(nonFail.length, 17);
    assert.equal(mean(nonFail.map((row) => row.score)), 67.6);
    assert.equal(mean(rows.map((row) => row.score)), 53.9);
    assert.equal(rows.filter((row) => row.crawlers.every((c) => c.ok)).length, 56);
    assert.equal(HEADER_CHECKS.reduce((sum, c) => sum + c.weight, 0), 100);
    for (const c of HEADER_CHECKS) {
      const name = c.header.split("-").map((part) => part[0].toUpperCase() + part.slice(1)).join("-");
      assert.ok(article.includes(`| \`${name}\` | ${c.weight} |`), `article has the ${name} row with ${c.weight} points`);
    }
    for (const value of ["15552000", "180 days", "85 or more", "55 to 84", "unsafe-inline", "unsafe-eval", "frame-ancestors", "Cross-Origin-Opener-Policy", "same-origin", "pypi.org", "digitalocean.com", "36.6", "31.8", "65.5", "67.6", "53.9", "2026-12-13T02:36:02.180Z", "2026-12-13T02:37:29.663Z"]) {
      assert.ok(article.includes(value), `article 6 includes ${value}`);
    }
  });

  test("article 7 numbers match the stored 56-row leaderboard and the scoring code", () => {
    const board = JSON.parse(readFileSync(join(ROOT, "migrate/snapshot/freetools/ai-readiness-leaderboard.json"), "utf8"));
    const article = readFileSync(join(POSTS, "2026-12-17-same-three-passes-92-vs-56", "article.md"), "utf8");
    const rows = board.rows;
    const check = (row, id) => row.checks.find((c) => c.id === id);
    const passes = (row) => row.checks.filter((c) => c.status === "pass").length;
    assert.equal(rows.length, 56);
    assert.equal(board.notMeasured.length, 4);
    assert.equal(CHECK_LIST.length, 5);
    assert.ok(CHECK_LIST.every((c) => c.weight === 20));
    let fractional = 0;
    for (const row of rows) {
      assert.equal(row.checks.length, 5);
      const sum = row.checks.reduce((n, c) => n + c.points, 0);
      assert.equal(row.score, Math.round(sum / 5), `${row.domain} score is the rounded mean`);
      assert.equal(row.grade, letterGrade(row.score), `${row.domain} grade matches the cutoffs`);
      if (sum % 5 !== 0) fractional++;
    }
    assert.equal(fractional, 23);
    assert.ok(article.includes("23 of the 56"));
    const grades = ["A", "B", "C", "D", "F"];
    const counts = new Map();
    for (const row of rows) {
      const n = passes(row);
      if (!counts.has(n)) counts.set(n, Object.fromEntries(grades.map((g) => [g, 0])));
      counts.get(n)[row.grade]++;
    }
    for (let n = 0; n <= 5; n++) {
      const g = counts.get(n) || Object.fromEntries(grades.map((x) => [x, 0]));
      const total = grades.reduce((sum, x) => sum + g[x], 0);
      assert.ok(article.includes(`| ${n} | ${total} | ${grades.map((x) => g[x]).join(" | ")} |`), `article has the ${n}-pass row`);
    }
    const totals = Object.fromEntries(grades.map((g) => [g, rows.filter((r) => r.grade === g).length]));
    assert.ok(article.includes(`| All | 56 | ${grades.map((g) => totals[g]).join(" | ")} |`));
    assert.equal(rows.filter((r) => passes(r) === 5).length, 0);
    assert.equal(rows.filter((r) => passes(r) === 4).map((r) => r.domain).join(","), "digitalocean.com");
    assert.equal(rows.filter((r) => passes(r) >= 3).length, 19);
    assert.equal(rows.filter((r) => passes(r) >= 3 && ["C", "D", "F"].includes(r.grade)).length, 13);
    assert.equal(rows.filter((r) => passes(r) <= 1 && r.grade !== "F").length, 0);
    assert.equal(rows.filter((r) => passes(r) === 2 && r.grade === "C").length, 5);
    const labels = { llms: "`llms.txt`", robots: "AI crawler rules", headers: "Security headers", jsonld: "JSON-LD", sitemap: "XML sitemap" };
    for (const [id, label] of Object.entries(labels)) {
      const st = (s) => rows.filter((r) => check(r, id).status === s).length;
      assert.ok(article.includes(`| ${label} | ${st("pass")} | ${st("warn")} | ${st("fail")} |`), `article has the ${id} status row`);
    }
    const ex = (domain) => rows.find((r) => r.domain === domain);
    const line = (domain) => {
      const r = ex(domain);
      return `| \`${domain}\` | ${passes(r)} | ${["llms", "robots", "headers", "jsonld", "sitemap"].map((id) => check(r, id).points).join(" | ")} | ${r.score} | ${r.grade} |`;
    };
    for (const domain of ["cloudflare.com", "auth0.com", "pypi.org", "ruby-lang.org", "digitalocean.com"]) {
      assert.ok(article.includes(line(domain)), `article has the ${domain} row`);
    }
    assert.equal(ex("cloudflare.com").score - ex("pypi.org").score, 36);
    assert.equal(ex("cloudflare.com").checks.reduce((n, c) => n + c.points, 0), 460);
    assert.equal(ex("pypi.org").checks.reduce((n, c) => n + c.points, 0), 280);
    assert.equal(ex("ruby-lang.org").checks.reduce((n, c) => n + c.points, 0), 290);
    assert.equal(ex("datadog.com").score, 71);
    assert.equal(passes(ex("datadog.com")), 2);
    assert.equal(ex("mongodb.com").score, 68);
    assert.equal(passes(ex("mongodb.com")), 3);
    const robotsWarn = rows.filter((r) => check(r, "robots").status === "warn");
    assert.equal(robotsWarn.length, 6);
    assert.ok(robotsWarn.every((r) => check(r, "robots").points === 0));
    assert.ok(robotsWarn.every((r) => article.includes("`" + r.domain + "`")));
    assert.equal(rows.filter((r) => check(r, "robots").status === "fail").length, 0);
    assert.equal(rows.filter((r) => check(r, "headers").status === "pass").map((r) => r.domain).join(","), "pypi.org");
    assert.equal(rows.filter((r) => check(r, "jsonld").status === "pass").map((r) => r.domain).join(","), "digitalocean.com");
    assert.equal(rows.filter((r) => check(r, "headers").status === "pass" && check(r, "jsonld").status === "pass").length, 0);
    assert.equal((100 * 4) / 5, 80);
    assert.equal((100 * 3) / 5, 60);
    assert.ok(article.includes("gives 80"));
    assert.ok(article.includes("best possible total is 60"));
    for (const row of rows) {
      const p = (id) => check(row, id).points;
      assert.equal(check(row, "llms").status, p("llms") === 0 ? "fail" : p("llms") >= 85 ? "pass" : "warn");
      assert.equal(check(row, "robots").status, p("robots") === 0 ? "warn" : "pass");
      assert.ok(row.crawlers.every((c) => c.ok));
      assert.equal(check(row, "headers").status, p("headers") >= 85 ? "pass" : p("headers") >= 55 ? "warn" : "fail");
      assert.equal(check(row, "jsonld").status, p("jsonld") === 100 ? "pass" : p("jsonld") >= 40 ? "warn" : "fail");
      assert.equal(check(row, "sitemap").status, p("sitemap") >= 85 ? "pass" : p("sitemap") >= 40 ? "warn" : "fail");
    }
    for (const value of ["2026-12-13T02:36:02.180Z", "2026-12-13T02:37:29.663Z", "stackoverflow.com", "npmjs.com", "crates.io", "hashicorp.com", "460 ÷ 5 = 92", "280 ÷ 5 = 56", "290 ÷ 5 = 58"]) {
      assert.ok(article.includes(value), `article 7 includes ${value}`);
    }
  });

  test("dev.to stats helper summarises tracked posts and keeps missing ids as null", () => {
    const tracked = [
      { slug: "a", devtoId: 1, title: "A", url: "https://dev.to/a", publishedAt: "2026-12-16T00:00:00Z" },
      { slug: "b", devtoId: 2, title: "B", url: "https://dev.to/b", publishedAt: "2026-12-16T01:00:00Z" },
      { slug: "c", devtoId: 3, title: "C", url: "https://dev.to/c", publishedAt: "2026-12-16T02:00:00Z" },
    ];
    const articles = [
      { id: 1, title: "A", url: "https://dev.to/a", published_at: "2026-12-16T00:00:00Z", page_views_count: 12, public_reactions_count: 2, positive_reactions_count: 1, comments_count: 3, reading_time_minutes: 5 },
      { id: 2, title: "B", url: "https://dev.to/b", published_at: "2026-12-16T01:00:00Z", page_views_count: 0, public_reactions_count: 0, positive_reactions_count: 0, comments_count: 0, reading_time_minutes: 3 },
    ];
    const stats = summarizeDevto(tracked, articles, "2026-12-17T08:38:03.878Z");
    assert.equal(stats.tracked, 3);
    assert.equal(stats.accountPublished, 2);
    assert.deepEqual(stats.missing, ["c"]);
    assert.equal(stats.rows[0].views, 12);
    assert.equal(stats.rows[0].reactions, 2);
    assert.equal(stats.rows[0].comments, 3);
    assert.equal(stats.rows[1].views, 0);
    assert.equal(stats.rows[2].views, null);
    assert.equal(stats.rows[2].found, false);
    assert.deepEqual(stats.totals, { views: 12, reactions: 2, comments: 3, withViews: 1 });
    const table = formatDevtoTable(stats);
    assert.ok(table.includes("| `a` | 12 | 2 | 3 |"));
    assert.ok(table.includes("| `c` | n/a | n/a | n/a |"));
    assert.ok(table.includes("| **Total (3 tracked)** | **12** | **2** | **3** |"));
  });

  test("the committed dev.to stats snapshot covers every tracked post with numeric counts", () => {
    const latestPath = join(POSTS, "stats/latest.json");
    if (!existsSync(latestPath)) return; // written by the publisher workflow
    const latest = JSON.parse(readFileSync(latestPath, "utf8"));
    const tracked = JSON.parse(readFileSync(join(POSTS, "published.json"), "utf8")).posts;
    assert.equal(latest.tracked, tracked.length);
    assert.deepEqual(latest.rows.map((r) => r.slug), tracked.map((p) => p.slug));
    assert.deepEqual(latest.missing, []);
    assert.match(latest.fetchedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    for (const row of latest.rows) {
      for (const key of ["views", "reactions", "comments"]) {
        assert.ok(row[key] === null || (Number.isInteger(row[key]) && row[key] >= 0), `${row.slug} ${key} is a count or null`);
      }
      assert.equal(row.found, true, `${row.slug} was found in the owner feed`);
    }
    for (const total of ["views", "reactions", "comments"]) {
      assert.equal(latest.totals[total], latest.rows.reduce((sum, r) => sum + (r[total] || 0), 0), `total ${total} matches the rows`);
    }
  });

  test("drafts exist and name a stored data source", () => {
    const drafts = [
      "2026-12-16-from-84-to-95-same-site.md",
      "2026-12-16-github-release-hit-counter.md",
    ];
    for (const name of drafts) {
      const text = readFileSync(join(POSTS, "drafts", name), "utf8");
      assert.match(text, /^---\n[\s\S]*status: draft[\s\S]*\n---/);
      assert.match(text, /data_sources:/);
      const paths = [...text.matchAll(/^\s+- ([\w./-]+\.(?:json|md|mjs))\s*$/gm)].map((m) => m[1]);
      assert.ok(paths.length >= 2, `${name} names stored files`);
      for (const p of paths) assert.ok(existsSync(join(ROOT, p)), `${name} source exists: ${p}`);
    }
  });

  test("RELEASE slugs parse, do not repeat and include every ready post", () => {
    assert.deepEqual(slugsFromRelease("# comment\nfoo\nfoo\n\nbar\n"), ["foo", "bar"]);
    const release = readFileSync(join(POSTS, "RELEASE"), "utf8");
    assert.deepEqual(slugsFromRelease(release), POSTS_RELEASE);
  });
});

describe("MandateScope launch post", () => {
  const slug = MANDATESCOPE_SLUG;
  const record = readRecord(slug);
  const article = readFileSync(join(POSTS, slug, "article.md"), "utf8");

  test("record is complete, hashed and points at the live page as canonical", () => {
    assert.equal(record.slug, slug);
    assert.equal(record.venue, "dev.to");
    assert.equal(record.account, "codered-engine");
    assert.equal(record.canonicalUrl, "https://codered-dot.github.io/income-engine/mandatescope/");
    assert.ok(["ready", "published"].includes(record.status));
    assert.ok(record.tags.length <= 4 && record.tags.includes("abotwrotethis"));
    assert.equal(record.textSha256, sha256(article));
    assert.equal(record.articleFile, `traffic/posts/${slug}/article.md`);
    assert.ok(record.ruleChecked && record.ruleChecked.source.startsWith("https://dev.to/terms"));
    for (const source of record.dataSources) assert.ok(existsSync(join(ROOT, source)), `data source exists: ${source}`);
    if (record.status === "published") assert.match(record.liveUrl, /^https:\/\/dev\.to\//);
    else assert.equal(record.liveUrl, null);
  });

  test("article stands alone: disclosure, Rule 5, quickstart, method, limits and table", () => {
    assert.match(article, /^# /m);
    assert.match(article, /AI assistant/i);
    assert.match(article, /## Method and sources/);
    assert.match(article, /## Limits/);
    assert.ok(/\|.*\|/.test(article), "has a Markdown table");
    assert.ok(article.includes("MS-RULE-5 Human approval threshold"));
    assert.ok(article.includes("Without a valid approval bound to the mandate and the purchase, the merchant bears the amount"));
    assert.ok(article.includes("node mandatescope/src/cli.js demo"));
    assert.ok(article.includes("--branch v1.0.0"));
    assert.ok(!article.includes("npx -y mandatescope"), "npm is not published; no unavailable npx command");
    assert.match(article, /not legal advice/i);
  });

  test("article links only to the free MandateScope release, spec, source and page", () => {
    const urls = [...article.matchAll(/https?:\/\/[^\s)>\]"]+/g)].map((m) => m[0].replace(/[.,;:]+$/, ""));
    const links = [...article.matchAll(/\]\((https?:\/\/[^)]+)\)/g)].map((m) => m[1]);
    const allowed = new Set([
      "https://codered-dot.github.io/income-engine/mandatescope/",
      "https://github.com/codered-dot/income-engine.git",
      "https://github.com/codered-dot/income-engine/releases/tag/v1.0.0",
      "https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md",
      "https://github.com/codered-dot/income-engine/tree/main/mandatescope",
    ]);
    for (const url of new Set([...urls, ...links])) assert.ok(allowed.has(url), `unexpected URL in article: ${url}`);
    assert.ok(article.includes("https://github.com/codered-dot/income-engine/releases/tag/v1.0.0"));
    assert.ok(article.includes("https://codered-dot.github.io/income-engine/mandatescope/"));
    assert.ok(!/\$149|€149|buy\.stripe\.com|hire\.codered-engine\.workers\.dev/i.test(article), "no paid offer or checkout link");
  });

  test("vector table and Rule 5 example match the stored conformance vectors", () => {
    const vectors = JSON.parse(readFileSync(join(ROOT, "mandatescope/conformance/vectors.json"), "utf8")).vectors;
    assert.equal(vectors.length, 9);
    for (const vector of vectors) {
      assert.ok(article.includes(`\`${vector.id}\``), `article names vector ${vector.id}`);
      assert.ok(article.includes(`\`${vector.expected.decision}\``), `${vector.id} decision`);
      assert.ok(article.includes(`\`${vector.expected.outcome}\``), `${vector.id} outcome`);
    }
    const missing = vectors.find((v) => v.id === "approval_required_missing");
    assert.equal(missing.expected.decision, "HUMAN_APPROVAL_REQUIRED");
    assert.equal(missing.expected.outcome, "MERCHANT_BEARS");
    assert.equal(missing.expected.principal_amount, 0);
    assert.equal(missing.expected.merchant_amount, 9400);
    const valid = vectors.find((v) => v.id === "approval_valid");
    assert.equal(valid.expected.principal_amount, 9400);
    assert.equal(valid.expected.merchant_amount, 0);
    assert.ok(article.includes("principal 0, merchant 9400"));
    assert.ok(article.includes("principal 9400, merchant 0"));
  });
});

describe("MandateScope Rule 5 code post", () => {
  const slug = MANDATESCOPE_RULE5_SLUG;
  const record = readRecord(slug);
  const article = readFileSync(join(POSTS, slug, "article.md"), "utf8");

  test("record is complete, hashed and has no canonical override", () => {
    assert.equal(record.slug, slug);
    assert.equal(record.venue, "dev.to");
    assert.equal(record.account, "codered-engine");
    assert.ok(["ready", "published"].includes(record.status));
    assert.ok(record.tags.length <= 4 && record.tags.includes("abotwrotethis"));
    assert.equal(record.textSha256, sha256(article));
    assert.equal(record.articleFile, `traffic/posts/${slug}/article.md`);
    assert.ok(record.ruleChecked && record.ruleChecked.source.startsWith("https://dev.to/terms"));
    for (const source of record.dataSources) assert.ok(existsSync(join(ROOT, source)), `data source exists: ${source}`);
    if (record.status === "published") assert.match(record.liveUrl, /^https:\/\/dev\.to\//);
    else assert.equal(record.liveUrl, null);
  });

  test("article stands alone: runnable script, real outputs, method, limits and table", () => {
    assert.match(article, /^# /m);
    assert.match(article, /AI assistant/i);
    assert.match(article, /## Method and sources/);
    assert.match(article, /## Limits/);
    assert.ok(/\|.*\|/.test(article), "has a Markdown table");
    assert.ok(article.includes("MS-RULE-5 Human approval threshold"));
    assert.ok(article.includes("approval_over_amount: 8000"));
    assert.ok(article.includes("amount: 9400"));
    assert.ok(article.includes("bundle.seal.bundle_hash"));
    assert.ok(article.includes("createApproval"));
    assert.ok(article.includes("--branch v1.0.0"));
    assert.ok(!article.includes("npx -y mandatescope"), "npm is not published; no unavailable npx command");
    assert.ok(article.includes("not legal advice"));
  });

  test("six output lines match the verified Rule 5 run and the stored vectors", () => {
    const vectors = JSON.parse(readFileSync(join(ROOT, "mandatescope/conformance/vectors.json"), "utf8")).vectors;
    const missing = vectors.find((v) => v.id === "approval_required_missing");
    const valid = vectors.find((v) => v.id === "approval_valid");
    const other = vectors.find((v) => v.id === "approval_bound_to_other_purchase");
    assert.equal(missing.expected.decision, "HUMAN_APPROVAL_REQUIRED");
    assert.equal(missing.expected.outcome, "MERCHANT_BEARS");
    assert.equal(missing.expected.merchant_amount, 9400);
    assert.equal(valid.expected.decision, "WITHIN_MANDATE");
    assert.equal(valid.expected.outcome, "PRINCIPAL_BEARS");
    assert.equal(valid.expected.principal_amount, 9400);
    assert.equal(other.expected.decision, "HUMAN_APPROVAL_REQUIRED");
    for (const line of [
      "1 check: HUMAN_APPROVAL_REQUIRED 0 9400",
      "3 review: MERCHANT_BEARS 0 9400",
      "4 approved: WITHIN_MANDATE 9400 0",
      "5 review: PRINCIPAL_BEARS 9400 0",
      "6 tampered: HUMAN_REVIEW BUNDLE_SEAL_INVALID",
    ]) {
      assert.ok(article.includes(line), `article has real output line: ${line}`);
    }
    assert.ok(article.includes("APPROVAL_MISMATCH"));
  });

  test("article links only to the free MandateScope release, spec, source and page", () => {
    const urls = [...article.matchAll(/https?:\/\/[^\s)>\]"]+/g)].map((m) => m[0].replace(/[.,;:]+$/, ""));
    const links = [...article.matchAll(/\]\((https?:\/\/[^)]+)\)/g)].map((m) => m[1]);
    const allowed = new Set([
      "https://codered-dot.github.io/income-engine/mandatescope/",
      "https://github.com/codered-dot/income-engine.git",
      "https://github.com/codered-dot/income-engine/releases/tag/v1.0.0",
      "https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md",
      "https://github.com/codered-dot/income-engine/tree/main/mandatescope",
    ]);
    for (const url of new Set([...urls, ...links])) assert.ok(allowed.has(url), `unexpected URL in article: ${url}`);
    assert.ok(!/v1\.0\.1|\$149|€149|buy\.stripe\.com|hire\.codered-engine\.workers\.dev/i.test(article), "no wrong version, paid offer or checkout link");
  });
});


describe("MandateScope who-pays post", () => {
  const slug = MANDATESCOPE_WHOPAYS_SLUG;
  const record = readRecord(slug);
  const article = readFileSync(join(POSTS, slug, "article.md"), "utf8");

  test("record is complete, hashed and canonical points at the answer page", () => {
    assert.equal(record.slug, slug);
    assert.equal(record.venue, "dev.to");
    assert.equal(record.account, "codered-engine");
    assert.equal(record.canonicalUrl, "https://codered-dot.github.io/income-engine/mandatescope/ai-agent-purchase-dispute/");
    assert.ok(["ready", "published"].includes(record.status));
    assert.equal(record.tags.length, 4);
    assert.ok(record.tags.includes("abotwrotethis"));
    assert.equal(record.textSha256, sha256(article));
    assert.equal(record.articleFile, `traffic/posts/${slug}/article.md`);
    assert.ok(record.ruleChecked && record.ruleChecked.source.startsWith("https://dev.to/terms"));
    for (const source of record.dataSources) assert.ok(existsSync(join(ROOT, source)), `data source exists: ${source}`);
    if (record.status === "published") assert.match(record.liveUrl, /^https:\/\/dev\.to\//);
    else assert.equal(record.liveUrl, null);
  });

  test("article stands alone with all six rules, real demo output, method, limits and a table", () => {
    assert.match(article, /^# /m);
    assert.match(article, /AI assistant/i);
    assert.match(article, /## Method and sources/);
    assert.match(article, /## Limits/);
    assert.ok(/\|.*\|/.test(article), "has a Markdown table");
    for (const s of ["MS-POLICY-1", "MS-RULE-4", "SPLIT", "HUMAN_APPROVAL_REQUIRED", "HUMAN_REVIEW"]) {
      assert.ok(article.includes(s), `article includes ${s}`);
    }
    assert.ok(article.includes("PARTIAL_EXCESS"));
    assert.ok(article.includes("AMOUNT_EXCEEDS_TOTAL"));
    assert.ok(article.includes("principal €32.00, merchant €28.00"));
    assert.ok(article.includes("1. within_mandate       ord_A  PRINCIPAL_BEARS principal=7400 merchant=0"));
    assert.ok(article.includes("3. split_at_total_cap   ord_C  SPLIT           principal=3200 merchant=2800"));
    assert.ok(article.includes("4. merchant_not_allowed ord_D  MERCHANT_BEARS  principal=0 merchant=2500"));
    assert.ok(article.includes("node mandatescope/src/cli.js demo"));
    assert.ok(article.includes("--branch v1.0.0"));
    assert.ok(!article.includes("npx -y mandatescope"), "npm is not published; no unavailable npx command");
    assert.match(article, /not legal advice/i);
  });

  test("article links only to the free MandateScope pages, release, spec and source", () => {
    const urls = [...article.matchAll(/https?:\/\/[^\s)>\]]+/g)].map((m) => m[0].replace(/[.,;:]+$/, ""));
    const links = [...article.matchAll(/\]\((https?:\/\/[^)]+)\)/g)].map((m) => m[1]);
    const allowed = new Set([
      "https://codered-dot.github.io/income-engine/mandatescope/",
      "https://codered-dot.github.io/income-engine/mandatescope/ai-agent-purchase-dispute/",
      "https://github.com/codered-dot/income-engine.git",
      "https://github.com/codered-dot/income-engine/releases/tag/v1.0.0",
      "https://github.com/codered-dot/income-engine/blob/main/mandatescope/spec/mandate-scope-1.md",
      "https://github.com/codered-dot/income-engine/tree/main/mandatescope",
    ]);
    for (const url of new Set([...urls, ...links])) assert.ok(allowed.has(url), `unexpected URL in article: ${url}`);
    assert.ok(!/€149|€299|€499|\$149|\$19|\$190|buy\.stripe\.com|hire\.codered-engine\.workers\.dev/i.test(article), "no paid offer, pricing or checkout link");
  });

  test("the cap-split numbers match the v1.0.0 demo and the stored conformance vectors", () => {
    const src = readFileSync(join(ROOT, "mandatescope/src/cli.js"), "utf8");
    assert.ok(src.includes("max_amount_per_txn: 10000"));
    assert.ok(src.includes("max_amount_total: 20000"));
    assert.ok(src.includes("approval_over_amount: 8000"));
    assert.ok(src.includes("buy('ord_C', 'shop.example', 6000)"));
    assert.ok(src.includes("review('split_at_total_cap', c, { prior_authorized: [priorOf(a), priorOf(b)] })"));
    // The demo's cap split: 20000 total cap - (7400 + 9400) prior = 3200 remaining,
    // so a 6000 cart splits 3200 principal / 2800 merchant.
    assert.equal(20000 - (7400 + 9400), 3200);
    assert.equal(6000 - 3200, 2800);
    const vectors = JSON.parse(readFileSync(join(ROOT, "mandatescope/conformance/vectors.json"), "utf8")).vectors;
    const cap = vectors.find((v) => v.id === "above_remaining_total_cap");
    assert.ok(cap, "above_remaining_total_cap vector exists");
    assert.equal(cap.expected.decision, "PARTIAL_EXCESS");
    assert.equal(cap.expected.outcome, "SPLIT");
    assert.equal(cap.expected.principal_amount, 5000);
    assert.equal(cap.expected.merchant_amount, 3000);
  });
});
