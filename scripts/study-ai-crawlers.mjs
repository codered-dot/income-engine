#!/usr/bin/env node
/**
 * Measure what the documented AI crawler user agents may read on a fixed list
 * of public sites. The study writes one JSON file with the raw evidence and the
 * summary; every number in the articles comes from that file.
 *
 *   node scripts/study-ai-crawlers.mjs \
 *     --sites traffic/studies/2026-12-16-ai-crawlers/sites.json \
 *     --out traffic/studies/2026-12-16-ai-crawlers/run.json
 *
 * The five-check result comes from scripts/check.mjs, the same runCheck the
 * free checker uses. The robots.txt evidence is fetched once per site and the
 * groups are parsed here so every bot count can be checked against the stored
 * lines. No page body is stored; robots.txt is capped at 20,000 characters.
 */

import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runCheck } from "./check.mjs";

const UA = "codered-engine-study/1.0 (+https://github.com/codered-dot/income-engine)";
const MAX_ROBOTS_CHARS = 20000;

export const STUDY_BOTS = [
  { id: "GPTBot", vendor: "OpenAI" },
  { id: "OAI-SearchBot", vendor: "OpenAI" },
  { id: "ChatGPT-User", vendor: "OpenAI" },
  { id: "Googlebot", vendor: "Google" },
  { id: "Google-Extended", vendor: "Google" },
  { id: "PerplexityBot", vendor: "Perplexity" },
  { id: "Perplexity-User", vendor: "Perplexity" },
  { id: "ClaudeBot", vendor: "Anthropic" },
  { id: "CCBot", vendor: "Common Crawl" },
];

/**
 * Split a robots.txt into groups of user agents and rules. A group starts at
 * the first User-agent line after a rule, so several User-agent lines in a row
 * share the rules that follow them. Comments and unknown fields are ignored.
 */
export function parseRobotsGroups(text) {
  const groups = [];
  let current = null;
  let inRules = false;
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    const at = line.indexOf(":");
    if (at < 0) continue;
    const field = line.slice(0, at).trim().toLowerCase();
    const value = line.slice(at + 1).trim();
    if (field === "user-agent") {
      if (!current || inRules) {
        current = { agents: [], rules: [] };
        groups.push(current);
        inRules = false;
      }
      if (value) current.agents.push(value);
    } else if (field === "allow" || field === "disallow") {
      if (!current) continue;
      inRules = true;
      if (field === "disallow" && value === "") continue;
      current.rules.push({ type: field, path: value, line });
    }
  }
  return groups;
}

function botMatchesAgent(bot, agent) {
  const a = String(agent || "").trim().toLowerCase();
  const b = String(bot || "").trim().toLowerCase();
  return a === b || a.startsWith(b + "/");
}

/** Longest matching rule for the root path; an equal-length Allow wins. */
export function rootRule(rules) {
  const matching = (rules || []).filter((rule) => rule.path === "/" || rule.path === "/*" || rule.path === "*");
  if (!matching.length) return { allowed: true, rule: null };
  matching.sort((a, b) => b.path.length - a.path.length || (a.type === "allow" ? -1 : 1));
  const best = matching[0];
  return { allowed: best.type === "allow", rule: best.line };
}

/** The robots.txt answer for one bot token. */
export function botAccess(groups, bot) {
  const named = groups.filter((g) => g.agents.some((a) => botMatchesAgent(bot, a)));
  const wildcard = groups.filter((g) => g.agents.some((a) => a.trim() === "*"));
  const chosen = named.length ? named : wildcard;
  const rules = chosen.flatMap((g) => g.rules);
  const root = rootRule(rules);
  const agents = [...new Set(chosen.flatMap((g) => g.agents))];
  return {
    bot,
    named: named.length > 0,
    wildcard: named.length === 0 && wildcard.length > 0,
    allowed: root.allowed,
    rule: root.rule,
    agents,
    ruleCount: rules.length,
  };
}

export function analyseRobots(text) {
  const groups = parseRobotsGroups(text);
  const bots = {};
  for (const { id } of STUDY_BOTS) bots[id] = botAccess(groups, id);
  const wildcardGroup = groups.filter((g) => g.agents.some((a) => a.trim() === "*"));
  const wildcardRoot = rootRule(wildcardGroup.flatMap((g) => g.rules));
  return {
    groups: groups.length,
    wildcardBlocksRoot: !wildcardRoot.allowed,
    wildcardRule: wildcardRoot.rule,
    bots,
  };
}

async function fetchRobots(domain) {
  const url = `https://${domain}/robots.txt`;
  try {
    const res = await fetch(url, {
      redirect: "follow",
      headers: { "user-agent": UA },
      signal: AbortSignal.timeout(15000),
    });
    const text = await res.text();
    const bytes = Buffer.byteLength(text, "utf8");
    const sha256 = createHash("sha256").update(text, "utf8").digest("hex");
    const analysis = analyseRobots(text);
    return {
      url,
      status: res.status,
      ok: res.ok,
      finalUrl: res.url,
      contentType: res.headers.get("content-type") || "",
      bytes,
      sha256,
      text: text.slice(0, MAX_ROBOTS_CHARS),
      truncated: text.length > MAX_ROBOTS_CHARS,
      readable: res.ok || analysis.groups > 0,
      analysis,
    };
  } catch (err) {
    return {
      url,
      status: 0,
      ok: false,
      error: String((err && err.message) || err).slice(0, 200),
      bytes: 0,
      readable: false,
      analysis: analyseRobots(""),
    };
  }
}

async function measureSite(site) {
  const domain = site.domain;
  const [check, robots] = await Promise.all([runCheck(domain), fetchRobots(domain)]);
  const byId = Object.fromEntries((check.checks || []).map((c) => [c.id, c]));
  return {
    domain,
    group: site.group,
    url: `https://${domain}/`,
    checkedAt: check.checkedAt,
    check,
    robots,
    facts: {
      llmsFound: byId.llms ? byId.llms.status === "pass" : false,
      jsonLd: byId.jsonld ? byId.jsonld.status === "pass" : false,
      sitemap: byId.sitemap ? byId.sitemap.status === "pass" : false,
      headersPresent: byId.headers ? byId.headers.detail : null,
      score: check.score,
      grade: check.grade,
    },
  };
}

export function summarise(sites) {
  const measured = sites.length;
  const robotsOk = sites.filter((s) => s.robots && s.robots.ok).length;
  const readable = sites.filter((s) => s.robots && s.robots.readable !== false);
  const unreadable = sites.filter((s) => s.robots && s.robots.readable === false).map((s) => s.domain);
  const bots = {};
  for (const { id, vendor } of STUDY_BOTS) {
    const rows = readable.map((s) => ({ domain: s.domain, ...(s.robots?.analysis?.bots?.[id] || {}) }));
    const blocked = rows.filter((r) => r.allowed === false);
    bots[id] = {
      vendor,
      named: rows.filter((r) => r.named).length,
      wildcardControlled: rows.filter((r) => r.wildcard).length,
      blocked: blocked.length,
      blockedSites: blocked.map((r) => r.domain),
      examples: blocked.slice(0, 5).map((r) => ({ domain: r.domain, rule: r.rule })),
    };
  }
  const scores = sites.map((s) => s.facts.score).filter((n) => Number.isFinite(n));
  const meanScore = scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null;
  const grades = {};
  for (const s of sites) grades[s.facts.grade] = (grades[s.facts.grade] || 0) + 1;
  return {
    sites: measured,
    robotsFetched: robotsOk,
    robotsReadable: readable.length,
    robotsUnreadable: unreadable,
    llmsFound: sites.filter((s) => s.facts.llmsFound).length,
    jsonLdFound: sites.filter((s) => s.facts.jsonLd).length,
    sitemapFound: sites.filter((s) => s.facts.sitemap).length,
    wildcardBlocksRoot: sites.filter((s) => s.robots?.analysis?.wildcardBlocksRoot).length,
    scores: { mean: meanScore, grades },
    bots,
  };
}

async function mapPool(items, size, fn) {
  const out = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  return out;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isMain) {
  const args = process.argv.slice(2);
  const flag = (name, fallback) => {
    const i = args.indexOf(`--${name}`);
    return i === -1 ? fallback : args[i + 1];
  };
  const here = dirname(fileURLToPath(import.meta.url));
  const root = resolve(here, "..");
  const sitesFile = resolve(process.cwd(), flag("sites", resolve(root, "traffic/studies/2026-12-16-ai-crawlers/sites.json")));
  const outFile = resolve(process.cwd(), flag("out", resolve(root, "traffic/studies/2026-12-16-ai-crawlers/run.json")));
  const list = JSON.parse(await readFile(sitesFile, "utf8"));
  const startedAt = new Date().toISOString();
  const sites = await mapPool(list.sites, 4, async (site) => {
    try {
      return await measureSite(site);
    } catch (err) {
      return {
        domain: site.domain,
        group: site.group,
        url: `https://${site.domain}/`,
        checkedAt: new Date().toISOString(),
        error: String((err && err.message) || err).slice(0, 200),
        check: { score: 0, grade: "F", checks: [] },
        robots: { status: 0, ok: false, readable: false, analysis: analyseRobots("") },
        facts: { llmsFound: false, jsonLd: false, sitemap: false, headersPresent: null, score: 0, grade: "F" },
      };
    }
  });
  const doc = {
    study: list.study,
    generatedAt: new Date().toISOString(),
    startedAt,
    userAgent: UA,
    listFile: sitesFile.slice(root.length + 1).split("\\").join("/"),
    method: list.method,
    limits: [
      "This measures what the listed crawler user agents may fetch from each home page path according to robots.txt, and whether four machine-readable files exist. It does not measure what any AI product answers, cites or trains on.",
      "Each site is read once, on the date in generatedAt, from the home page path. A different path on the same site can have a different robots.txt rule.",
      "robots.txt is a stated policy, not an enforcement. A crawler can ignore it and a firewall can block a crawler that robots.txt allows.",
      "The fixed list of 40 sites is not a random or representative sample of the web.",
      "The score and grade come from the five-check run in scripts/check.mjs. They are not the eleven-check paid audit score.",
    ],
    sites,
    summary: summarise(sites),
  };
  await mkdir(dirname(outFile), { recursive: true });
  await writeFile(outFile, JSON.stringify(doc, null, 2) + "\n");
  console.log(JSON.stringify({ out: outFile, summary: doc.summary }, null, 2));
}
