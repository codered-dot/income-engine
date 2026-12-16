// Static export lives in export-static-base.mjs. This entry point runs it and
// then applies the dead-Worker table to the exported text files (llms.txt,
// ai.txt, feeds, sitemaps), which the HTML rewriter never touches, so the text
// files do not point at a Worker host that no longer answers.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { FREE_TOOLS, FREE_TOOLS_ORIGIN } from "../src/free-tools.js";

await import("./export-static-base.mjs");

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = resolve(process.cwd(), process.argv[2] || resolve(ROOT, "static"));
const BASE = (process.env.BLOG_STATIC_ORIGIN || "https://codered-dot.github.io/income-engine/blog").replace(/\/+$/, "");

// English targets from the same table export-static-base.mjs uses for hrefs.
const TARGETS = {
  "freetools:/tools/llms-txt-checker": "/llms-txt-checker/",
  "freetools:/tools/robots-ai-checker": "/how-to-check-ai-crawler-access/",
  "freetools:/tools/json-ld-checker": "/json-ld-validation-errors/",
  "freetools:/tools/ai-readability-checker": "/how-to-check-ai-readability/",
  "freetools:/tools/sitemap-checker": "/sitemap-hygiene/",
  "freetools:/tools/ai-sitemap-schema-checker": "/sitemap-schema-ai-agents/",
  "freetools:/tools/sitemap-schema-checker": "/sitemap-schema-ai-agents/",
  "freetools:/tools/security-headers-grader": "/security-headers-explained/",
  "freetools:/tools/chatgpt-visibility-checker": "/can-chatgpt-read-your-website/",
  "freetools:/tools/ai-agent-task-checker": "/can-an-agent-complete-a-task/",
  "freetools:/tools/competitor-ai-compare": "/website-audit-tools/",
  "freetools:/score": "/ai-readiness/",
  "freetools:/llms.txt": "/llms.txt",
  "agentready:/llms.txt": "/llms.txt",
  "freetools:/ai-readiness-leaderboard": "/ai-readiness-report/",
  "actorlanding:/en/agentready-audit": "/audit/",
  "actorlanding:/en/site-health-audit": "/site-health-audit-guide/",
  "actorlanding:/en/policy-change-watch": "/terms-of-service-change-monitor/",
  "actorlanding:/en/website-uptime-monitor": "/uptime-monitoring-guide/",
  "actorlanding:/en/sitemap-broken-link-checker": "/broken-link-audit/",
  "actorlanding:/en/seo-regression-watch": "/seo-regression-monitor/",
  "actorlanding:/en/feed-watch": "/rss-feed-hygiene/",
  "tools:/scan": "/check-page-ai-readability-60-seconds/",
  "tools:/agent-readiness": "/what-is-agent-readiness/",
  "tools:/llms-txt-generator": "/llms-txt-guide/",
  "tools:/mcp-checker": "/test-your-mcp-server/",
  "tools:/json-ld-generator": "/json-ld-article-example/",
  "tools:/robots-txt-generator": "/ai-crawler-access-checklist/",
  "tools:/uptime-badge": "/uptime-badge-guide/",
  "tools:/security-headers": "/security-headers-explained/",
  "tools:/sitemap-checker": "/sitemap-hygiene/",
  "tools:/feed-preview": "/rss-feed-hygiene/",
  "tools:/json-ld-checker": "/json-ld-validation-errors/",
  "tools:/llms-txt-checker": "/llms-txt-checker/",
  "agentready-mcp:/mcp": "/test-your-mcp-server/",
  "data:/": "/ai-readiness-api/",
  "codered-watch:/": "/website-change-monitoring/",
  "audit-api:/": "/audit-api-quickstart/",
  "agentready:/": "/what-is-agent-readiness/",
  "aiindex:/": "/ai-readiness/",
  "deadline-feed:/": "/eu-tenders-api/",
};
const FALLBACK = "/products/";
const WORKER_URL = /https:\/\/([a-z0-9-]+)\.codered-engine\.workers\.dev(\/[^\s)<>"']*)?/gi;

function mapUrl(url) {
  const hit = url.match(/^https:\/\/([a-z0-9-]+)\.codered-engine\.workers\.dev(\/[^#?]*)?/i);
  if (!hit) return url;
  const host = hit[1].toLowerCase();
  let raw = (hit[2] || "/").replace(/\/+$/, "");
  if (raw === "") raw = "/";
  const path = raw.startsWith("/de/") ? raw.slice(3) : raw;
  const target = TARGETS[`${host}:${path}`] || TARGETS[`${host}:/`] || FALLBACK;
  return `${BASE}${target}`;
}

const walk = (dir, rel = "") => {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const next = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...walk(join(dir, entry.name), next));
    else out.push(next);
  }
  return out;
};

let patched = 0;
for (const rel of walk(OUT)) {
  if (!/\.(txt|xml)$/i.test(rel)) continue;
  const file = join(OUT, rel);
  const before = readFileSync(file, "utf8");
  const after = before.replace(WORKER_URL, (url) => mapUrl(url));
  if (after !== before) {
    writeFileSync(file, after);
    patched += 1;
  }
}
console.log(`export-static: rewrote dead Worker URLs in ${patched} text file(s)`);

// The blog machine files must list the same 16 free tools as the main site.
// The catalogue still names the old Worker URLs, so add the new pages here,
// after the dead-link rewrite, and replace any old free-tool section.
const toolLines = FREE_TOOLS.map(
  (tool) => `- [${tool.name}](${FREE_TOOLS_ORIGIN}${tool.path}): ${tool.summary}`,
).join("\n");
const aiLines = FREE_TOOLS.map((tool) => `# ${FREE_TOOLS_ORIGIN}${tool.path}`).join("\n");

function replaceSection(text, heading, nextPrefix, body) {
  const start = text.indexOf(heading);
  if (start === -1) return `${text.replace(/\s*$/, "")}\n\n${heading}\n\n${body}\n`;
  const after = text.indexOf(nextPrefix, start + heading.length);
  return `${text.slice(0, start)}${heading}\n\n${body}\n\n${after === -1 ? "" : text.slice(after)}`;
}

const llmsFile = join(OUT, "llms.txt");
if (existsSync(llmsFile)) {
  const text = readFileSync(llmsFile, "utf8");
  writeFileSync(llmsFile, replaceSection(text, "## Free tools", "\n## ", toolLines));
}

const aiFile = join(OUT, "ai.txt");
if (existsSync(aiFile)) {
  const text = readFileSync(aiFile, "utf8");
  writeFileSync(aiFile, replaceSection(text, "# Free tools", "\n# ", aiLines));
}

// The six edited articles carry a new lastmod in the blog sitemap.
const UPDATED_SLUGS = [
  "llms-txt-guide",
  "can-ai-agents-read-your-site",
  "json-ld-validation-errors",
  "sitemap-hygiene",
  "security-headers-explained",
  "can-chatgpt-read-your-website",
];
const sitemapFile = join(OUT, "sitemap.xml");
if (existsSync(sitemapFile)) {
  let sitemap = readFileSync(sitemapFile, "utf8");
  for (const slug of UPDATED_SLUGS) {
    const loc = `${BASE}/${slug}/`.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    sitemap = sitemap.replace(
      new RegExp(`(<loc>${loc}</loc>\\s*<lastmod>)[^<]+(</lastmod>)`),
      "$12026-12-16$2",
    );
  }
  writeFileSync(sitemapFile, sitemap);
}
console.log(`export-static: listed ${FREE_TOOLS.length} free tools and updated ${UPDATED_SLUGS.length} lastmod dates`);
