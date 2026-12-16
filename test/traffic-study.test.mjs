import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { analyseRobots, summarise } from "../scripts/study-ai-crawlers.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const RUN = join(ROOT, "traffic/studies/2026-12-16-ai-crawlers/run.json");

describe("ai-crawlers 40-site study", () => {
  test("the stored run has 40 sites and its summary matches the raw evidence", () => {
    const run = JSON.parse(readFileSync(RUN, "utf8"));
    assert.equal(run.sites.length, 40);
    assert.equal(run.summary.sites, 40);
    for (const site of run.sites) {
      // The stored text is capped at 20,000 characters. For a truncated file the
      // stored analysis was computed on the full fetched text, so it cannot be
      // recomputed from the stored excerpt.
      if (site.robots.truncated) {
        assert.equal(site.robots.text.length, 20000, `${site.domain} stored robots excerpt is capped`);
        continue;
      }
      const analysis = analyseRobots(site.robots.text || "");
      assert.deepEqual(site.robots.analysis, analysis, `${site.domain} robots analysis matches stored text`);
      assert.equal(site.robots.readable, site.robots.ok || analysis.groups > 0, `${site.domain} readable flag`);
      site.robots.analysis = analysis;
    }
    assert.deepEqual(run.summary, summarise(run.sites));
  });

  test("stored numbers used in the posts", () => {
    const run = JSON.parse(readFileSync(RUN, "utf8"));
    const s = run.summary;
    assert.equal(s.robotsReadable, 39);
    assert.deepEqual(s.robotsUnreadable, ["npmjs.com"]);
    assert.equal(s.llmsFound, run.sites.filter((site) => site.facts.llmsFound).length);
    assert.equal(s.jsonLdFound, run.sites.filter((site) => site.facts.jsonLd).length);
    assert.equal(s.sitemapFound, run.sites.filter((site) => site.facts.sitemap).length);
    assert.equal(s.wildcardBlocksRoot, run.sites.filter((site) => site.robots?.analysis?.wildcardBlocksRoot).length);
    assert.equal(s.bots.GPTBot.blocked, 13);
    assert.equal(s.bots["OAI-SearchBot"].blocked, 9);
    assert.equal(s.bots["ChatGPT-User"].blocked, 10);
    assert.equal(s.bots.Googlebot.blocked, 2);
    assert.equal(s.bots["Google-Extended"].blocked, 11);
    assert.equal(s.bots.PerplexityBot.blocked, 14);
    assert.equal(s.bots["Perplexity-User"].blocked, 13);
    assert.equal(s.bots.ClaudeBot.blocked, 16);
    assert.equal(s.bots.CCBot.blocked, 16);
    const scores = run.sites.map((site) => site.facts.score).filter((n) => Number.isFinite(n));
    const mean = Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 10) / 10;
    assert.equal(s.scores.mean, mean);
  });
});

describe("the stored robots.txt proof file", () => {
  const text = readFileSync(join(ROOT, "migrate/proof/llms-robots/robots.txt"), "utf8");
  const analysis = analyseRobots(text);

  test("blocks training crawlers and allows the search and user agents", () => {
    for (const bot of ["GPTBot", "ClaudeBot", "Google-Extended", "CCBot"]) {
      assert.equal(analysis.bots[bot].allowed, false, `${bot} blocked`);
    }
    for (const bot of ["OAI-SearchBot", "ChatGPT-User", "PerplexityBot", "Googlebot"]) {
      assert.equal(analysis.bots[bot].allowed, true, `${bot} allowed`);
    }
  });

  test("keeps an open wildcard group and a sitemap line", () => {
    assert.equal(analysis.wildcardBlocksRoot, false);
    assert.match(text, /^Sitemap: https:\/\//m);
    assert.match(text, /^User-agent: \*$/m);
    assert.match(text, /^Allow: \/$/m);
  });
});
