import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256, slugsFromRelease } from "../scripts/publish-devto.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const POSTS = join(ROOT, "traffic/posts");

const POSTS_READY = [
  "2026-12-16-ai-crawlers-40-sites",
  "2026-12-16-llms-robots-exact-lines",
];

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
    assert.equal(run.summary.llmsFound, 11);
    assert.equal(run.summary.jsonLdFound, 14);
    assert.equal(run.summary.sitemapFound, 17);
    assert.equal(run.summary.wildcardBlocksRoot, 6);
    assert.equal(run.summary.scores.mean, 55);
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

  test("RELEASE slugs parse and do not repeat", () => {
    assert.deepEqual(slugsFromRelease("# comment\nfoo\nfoo\n\nbar\n"), ["foo", "bar"]);
  });
});
