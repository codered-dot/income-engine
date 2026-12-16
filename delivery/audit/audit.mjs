#!/usr/bin/env node
// AI-readiness / GEO audit generator. No dependencies, no network.
// Usage: node delivery/audit/audit.mjs <customer-input.json> <out-dir>
// Input: customer intake plus saved public page HTML, robots.txt and sitemap.xml.
import fs from 'node:fs';
import path from 'node:path';
import { Layout } from '../../blog/scripts/audit-pdf.mjs';

const [inputArg, outArg] = process.argv.slice(2);
if (!inputArg || !outArg) {
  console.error('Usage: node delivery/audit/audit.mjs <customer-input.json> <out-dir>');
  process.exit(2);
}
const inputFile = path.resolve(inputArg);
const outDir = path.resolve(outArg);
const inputDir = path.dirname(inputFile);
const input = JSON.parse(fs.readFileSync(inputFile, 'utf8'));

function fail(message) {
  console.error(`audit: ${message}`);
  process.exit(1);
}

if (!input.business?.name) fail('input.business.name is required');
if (!input.site?.url) fail('input.site.url is required');
if (!Array.isArray(input.pages) || !input.pages.length) fail('input.pages must list at least one saved page');
if (input.pages.length > 10) fail('input.pages has more than 10 pages; quote the extra-page add-on first');

function readInputFile(rel) {
  if (!rel) return null;
  const file = path.resolve(inputDir, rel);
  if (!fs.existsSync(file)) return null;
  return fs.readFileSync(file, 'utf8');
}

const pages = input.pages.map((page, index) => {
  if (!page.url || !page.html) fail(`pages[${index}] needs url and html`);
  const html = readInputFile(page.html);
  if (html === null) fail(`missing saved page HTML: ${page.html}`);
  return { url: page.url, title: page.title || '', html };
});
const robotsTxt = readInputFile(input.site.robots);
const sitemapXml = readInputFile(input.site.sitemap);
const llmsTxt = readInputFile(input.site.llms);
const headers = {};
for (const [key, value] of Object.entries(input.site.headers || {})) headers[key.toLowerCase()] = String(value);
const siteHost = (() => { try { return new URL(input.site.url).host; } catch { return input.site.url; } })();

const round = (n) => Math.round(n * 10) / 10;
function makeCheck(id, part, title, maxScore, rawScore, evidence, fix) {
  const score = Math.max(0, Math.min(maxScore, round(rawScore)));
  return {
    id, part, title, maxScore, score,
    status: score >= maxScore ? 'pass' : score <= 0 ? 'fail' : 'partial',
    evidence, fix: score >= maxScore ? 'No change needed for this check.' : fix
  };
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ').trim();
}

function parseRobots(text) {
  const groups = [];
  let current = null;
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === 'user-agent') {
      if (!current || current.rules.length) { current = { agents: [], rules: [] }; groups.push(current); }
      current.agents.push(value);
    } else if (current && (key === 'allow' || key === 'disallow')) {
      current.rules.push({ type: key, path: value });
    }
  }
  return groups;
}

function botAllowed(groups, bot) {
  const specific = groups.filter((g) => g.agents.includes(bot) && !g.agents.includes('*'));
  const matched = specific.length ? specific : groups.filter((g) => g.agents.includes('*'));
  if (!matched.length) return true;
  let allowed = true;
  for (const group of matched) {
    for (const rule of group.rules) {
      if (rule.path === '/' || rule.path === '/*') allowed = rule.type === 'allow';
    }
  }
  return allowed;
}

const AI_BOTS = ['GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended'];
const robotsGroups = parseRobots(robotsTxt);
const botAccess = AI_BOTS.map((bot) => ({ bot, allowed: robotsTxt ? botAllowed(robotsGroups, bot) : true }));
const allowedBots = botAccess.filter((b) => b.allowed).map((b) => b.bot);
const blockedBots = botAccess.filter((b) => !b.allowed).map((b) => b.bot);
const robotsCheck = makeCheck(
  'robots-ai', 'Crawler access', 'AI crawlers allowed in robots.txt', 15,
  robotsTxt ? (15 * allowedBots.length) / AI_BOTS.length : 15,
  robotsTxt
    ? `Allowed: ${allowedBots.join(', ') || 'none'}. Blocked by Disallow: /: ${blockedBots.join(', ') || 'none'}.`
    : 'No robots.txt captured; the four AI crawlers are allowed by default.',
  `Remove the blanket Disallow: / rules for ${blockedBots.join(', ')} and add explicit Allow: / groups for the AI crawlers you want to read the site.`
);

const llmsText = llmsTxt || '';
const llmsLinks = [...llmsText.matchAll(/\[[^\]]+\]\((https?:\/\/[^)]+)\)/g)].map((m) => m[1]);
const llmsHasTitle = /^#\s+\S/m.test(llmsText);
const llmsHasSummary = /^>\s+\S/m.test(llmsText);
let llmsScore = 0;
if (llmsText.trim()) {
  if (llmsHasTitle && llmsLinks.length >= 2) llmsScore = 10;
  else if (llmsHasTitle && llmsLinks.length >= 1) llmsScore = 5;
} else if (llmsText.trim() && llmsHasTitle) llmsScore = 5;
const llmsCheck = makeCheck(
  'llms-txt', 'llms.txt', 'llms.txt is published and useful', 10, llmsScore,
  llmsText.trim()
    ? `${llmsLinks.length} link(s); title ${llmsHasTitle ? 'present' : 'missing'}; blockquote summary ${llmsHasSummary ? 'present' : 'missing'}.`
    : 'llms.txt was not captured or is not published at /llms.txt.',
  'Publish /llms.txt with an H1 site name, a one-line blockquote summary and sections that link the pages you want assistants to read.'
);

const allHtml = pages.map((p) => p.html).join('\n');
const hasMcp = /\bmcp\b|model context protocol|\/mcp(?:[.#?/"']|$)/i.test(allHtml);
const mcpCheck = makeCheck(
  'mcp', 'Agent interfaces', 'MCP endpoint or manifest is linked', 5, hasMcp ? 5 : 0,
  hasMcp ? 'An MCP reference or endpoint was found in the saved HTML.' : 'No MCP endpoint or manifest link found in the saved pages.',
  'Optional: publish /mcp or link an MCP manifest if you want assistants to call tools on the site.'
);

const mdNegotiation = input.site.markdownNegotiation;
const mdCheck = makeCheck(
  'markdown-negotiation', 'Agent interfaces', 'Markdown negotiation for agents', 5,
  mdNegotiation === true ? 5 : 0,
  mdNegotiation === true
    ? 'Input records that Accept: text/markdown returns Markdown.'
    : mdNegotiation === false
      ? 'Input records that Accept: text/markdown does not return Markdown.'
      : 'Not recorded in the input; test with curl -H "Accept: text/markdown" and set site.markdownNegotiation.',
  'Return text/markdown (or link a Markdown copy) for agents that ask for it with Accept: text/markdown.'
);

const hasOpenApi = /href=["'][^"']*openapi[^"']*["']|openapi\.json/i.test(allHtml);
const hasFeed = /rel=["'][^"']*(rss|atom|alternate)[^"']*["'][^>]*type=["'][^"']*(rss|atom)\+xml|href=["'][^"']*(rss\.xml|feed\.xml|atom\.xml)["']/i.test(allHtml);
const interfaceScore = (hasOpenApi ? 5 : 0) + (hasFeed ? 5 : 0);
const interfaceCheck = makeCheck(
  'machine-interfaces', 'Agent interfaces', 'Machine interfaces are linked', 10, interfaceScore,
  `OpenAPI link: ${hasOpenApi ? 'found' : 'not found'}. RSS/Atom feed: ${hasFeed ? 'found' : 'not found'}.`,
  'Link /openapi.json and an RSS or Atom feed from the site if agents or readers should use them.'
);

const sitemapUrls = sitemapXml ? [...sitemapXml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]) : [];
const robotsHasSitemap = /^\s*Sitemap:\s*\S+/im.test(robotsTxt || '');
const missingFromSitemap = pages.map((p) => p.url).filter((url) => !sitemapUrls.some((loc) => loc.replace(/\/$/, '') === url.replace(/\/$/, '')));
let sitemapScore = 0;
if (sitemapUrls.length && robotsHasSitemap && !missingFromSitemap.length) sitemapScore = 10;
else if (sitemapUrls.length && (robotsHasSitemap || !missingFromSitemap.length)) sitemapScore = 7;
else if (sitemapUrls.length) sitemapScore = 5;
const sitemapCheck = makeCheck(
  'sitemap', 'Sitemap', 'Sitemap exists, is listed in robots.txt and includes the measured pages', 10, sitemapScore,
  sitemapUrls.length
    ? `${sitemapUrls.length} URL(s) in sitemap.xml; robots.txt Sitemap line ${robotsHasSitemap ? 'present' : 'missing'}; ${missingFromSitemap.length} measured page(s) missing.`
    : 'sitemap.xml was not captured or is not published.',
  'Publish /sitemap.xml, list every important page and add a Sitemap: line to robots.txt.'
);

const jsonLdBlocks = [...allHtml.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
const validTypes = [];
let invalidJsonLd = 0;
for (const block of jsonLdBlocks) {
  try {
    const parsed = JSON.parse(block);
    const nodes = Array.isArray(parsed) ? parsed : [parsed];
    for (const node of nodes) {
      if (Array.isArray(node['@graph'])) {
        for (const item of node['@graph']) if (item?.['@type']) validTypes.push(Array.isArray(item['@type']) ? item['@type'].join('+') : String(item['@type']));
      } else for (const item of nodes) if (item?.['@type']) validTypes.push(Array.isArray(item['@type']) ? item['@type'].join('+') : String(item['@type']));
    }
  } catch { invalidJsonLd += 1; }
}
const uniqueTypes = [...new Set(validTypes)];
let structuredScore = 0;
if (jsonLdBlocks.length && !invalidJsonLd) structuredScore = uniqueTypes.length >= 2 ? 15 : uniqueTypes.length === 1 ? 10 : 0;
else if (jsonLdBlocks.length && uniqueTypes.length) structuredScore = 5;
const structuredCheck = makeCheck(
  'structured-data', 'Structured data', 'Valid JSON-LD names the business and page types', 15, structuredScore,
  jsonLdBlocks.length
    ? `${jsonLdBlocks.length} block(s), ${invalidJsonLd} invalid; valid types: ${uniqueTypes.join(', ') || 'none'}.`
    : 'No JSON-LD blocks found in the saved pages.',
  'Add valid JSON-LD for the visible facts: Organization or LocalBusiness with name and URL, plus WebSite or the page type that fits. Never mark up content that is not on the page.'
);

const mainCount = pages.filter((p) => /<main\b/i.test(p.html)).length;
const h1Counts = pages.map((p) => (p.html.match(/<h1\b/gi) || []).length);
const h1Good = pages.filter((_, i) => h1Counts[i] === 1).length;
const hasHeaderNav = /<(header|nav)\b/i.test(allHtml);
const hasFooter = /<footer\b/i.test(allHtml);
const semanticScore = (mainCount === pages.length ? 3 : mainCount ? 1.5 : 0)
  + (h1Good === pages.length ? 3 : h1Good ? 1.5 : 0)
  + (hasHeaderNav ? 2 : 0) + (hasFooter ? 2 : 0);
const semanticCheck = makeCheck(
  'semantic-html', 'The page and its delivery', 'Semantic HTML landmarks are present', 10, semanticScore,
  `<main> on ${mainCount}/${pages.length} page(s); exactly one <h1> on ${h1Good}/${pages.length}; header/nav ${hasHeaderNav ? 'present' : 'missing'}; footer ${hasFooter ? 'present' : 'missing'}.`,
  'Use <header>, <nav>, <main>, one <h1> per page and <footer> so parsers can find the main content.'
);

const plainText = pages.map((p) => stripHtml(p.html)).join(' ');
const wordCount = plainText.split(/\s+/).filter(Boolean).length;
const paragraphCount = pages.reduce((sum, p) => sum + (p.html.match(/<p\b/gi) || []).length, 0);
const extractScore = wordCount >= 250 && paragraphCount >= 3 ? 10 : wordCount >= 100 ? 5 : 0;
const extractCheck = makeCheck(
  'extractability', 'The page and its delivery', 'Main content is in server-rendered text', 10, extractScore,
  `${wordCount} words and ${paragraphCount} paragraph(s) in the saved HTML across ${pages.length} page(s).`,
  'Put the core facts in plain server-rendered HTML paragraphs; do not hide the main copy behind client-side scripts.'
);

const hasFaq = /<details\b|<summary\b|faqpage|>\s*[^<>]{5,80}\?\s*</i.test(allHtml) || /"@type"\s*:\s*"FAQPage"/i.test(allHtml);
const answerCheck = makeCheck(
  'answer-signals', 'The page and its delivery', 'Direct answers for common questions', 5, hasFaq ? 5 : 0,
  hasFaq ? 'A FAQ block, question heading or FAQPage markup was found.' : 'No FAQ block, question heading or FAQPage markup found.',
  'Add a short FAQ with real questions and answers in visible HTML; add FAQPage JSON-LD only when the same Q&A is on the page.'
);

const headerPoints = {
  'content-security-policy': 2,
  'x-content-type-options': 1,
  'referrer-policy': 1,
  'x-frame-options': 1
};
let perfScore = 0;
const presentHeaders = [];
for (const [name, points] of Object.entries(headerPoints)) {
  if (headers[name]) { perfScore += points; presentHeaders.push(name); }
}
const perfCheck = makeCheck(
  'performance-safety', 'The page and its delivery', 'Basic browser security headers are present', 5, perfScore,
  presentHeaders.length ? `Present: ${presentHeaders.join(', ')}. Missing: ${Object.keys(headerPoints).filter((k) => !headers[k]).join(', ') || 'none'}.` : 'None of the four checked headers were recorded.',
  'Send Content-Security-Policy, X-Content-Type-Options: nosniff, Referrer-Policy and X-Frame-Options on HTML responses.'
);

const checks = [robotsCheck, llmsCheck, mcpCheck, mdCheck, interfaceCheck, sitemapCheck, structuredCheck, semanticCheck, extractCheck, answerCheck, perfCheck];
const maxTotal = checks.reduce((sum, c) => sum + c.maxScore, 0);
if (maxTotal !== 100) fail(`check weights add to ${maxTotal}, not 100`);
const score = round(checks.reduce((sum, c) => sum + c.score, 0));
const grade = score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 55 ? 'C' : 'D';
const auditDate = input.auditDate || new Date().toISOString().slice(0, 10);
const generatedAt = `${auditDate}T00:00:00.000Z`;
const failing = checks.filter((c) => c.status !== 'pass').sort((a, b) => (b.maxScore - b.score) - (a.maxScore - a.score));
const lostPoints = round(100 - score);

const report = {
  schema: 'codered/audit-report-v1',
  business: { name: input.business.name, contact: input.business.contact || null },
  site: { url: input.site.url, host: siteHost },
  auditDate,
  generatedAt,
  pagesMeasured: pages.map((p) => ({ url: p.url, title: p.title || null })),
  score,
  grade,
  maxScore: 100,
  pointsLost: lostPoints,
  checks,
  fixOrder: failing.map((c) => ({ id: c.id, title: c.title, lost: round(c.maxScore - c.score), fix: c.fix })),
  limits: [
    'This is a snapshot audit of saved public HTML, robots.txt, sitemap.xml and recorded headers, not a live ranking test.',
    'No ranking, traffic or AI citation is promised.',
    'Passing a check means the saved evidence met the rule on this date; it is not a guarantee about any AI product.',
    'Private pages and pages behind a login are out of scope.'
  ],
  method: 'Eleven checks in six parts, weighted to 100 points. Every check prints the evidence it used.'
};

fs.mkdirSync(outDir, { recursive: true });

const md = [];
md.push(`# AI-readiness audit: ${input.business.name}`);
md.push('');
md.push(`Site: ${input.site.url}  `);
md.push(`Measured: ${auditDate}  `);
md.push(`Pages measured: ${pages.length}  `);
md.push(`Score: **${score}/100** (Grade ${grade})`);
md.push('');
md.push('> Snapshot audit of saved public files. No ranking, traffic or AI citation is promised.');
md.push('');
md.push('## Checks');
md.push('');
md.push('| Part | Check | Score | Status | Evidence |');
md.push('| --- | --- | ---: | --- | --- |');
for (const c of checks) {
  md.push(`| ${c.part} | ${c.title} | ${c.score}/${c.maxScore} | ${c.status} | ${c.evidence.replace(/\|/g, '/')} |`);
}
md.push('');
md.push(`**Total:** ${score}/100 (Grade ${grade}); points lost: ${lostPoints}.`);
md.push('');
md.push('## Fix list in order');
md.push('');
if (!failing.length) md.push('No failing checks in this snapshot. Keep the evidence and repeat the audit after site changes.');
for (const [i, item] of report.fixOrder.entries()) md.push(`${i + 1}. **${item.title}** (-${item.lost} points): ${item.fix}`);
md.push('');
md.push('## What was measured');
md.push('');
for (const p of report.pagesMeasured) md.push(`- ${p.url}${p.title ? ` — ${p.title}` : ''}`);
md.push('');
md.push('## Limits');
md.push('');
for (const line of report.limits) md.push(`- ${line}`);
md.push('');
md.push(`Method: ${report.method}`);
md.push('');
fs.writeFileSync(path.join(outDir, 'report.md'), md.join('\n'));
fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2) + '\n');

// PDF report (A4, standard Helvetica, no dependencies).
const layout = new Layout({ headerLeft: 'AI-readiness audit', headerRight: siteHost });
layout.gap(6);
layout.raw('AI-READINESS AUDIT', { size: 8, font: 'F2', grey: 0.45 });
layout.gap(24);
layout.raw(input.business.name, { size: 22, font: 'F2', grey: 0.05 });
layout.gap(12);
layout.raw(input.site.url, { size: 9.5, grey: 0.35 });
layout.gap(18);
const panelTop = layout.y;
const panelH = 78;
layout.fill(56, panelTop - panelH, 595.28 - 112, panelH, 0.965);
layout.y = panelTop - 50;
layout.raw(String(score), { size: 40, font: 'F2', grey: 0.05 });
layout.raw('/ 100', { size: 11, grey: 0.4, x: 56 + 105 });
layout.y = panelTop - 34;
layout.raw(`Grade ${grade}`, { size: 12, font: 'F2', grey: 0.1, x: 595.28 - 56 - 120, align: 'right' });
layout.y = panelTop - panelH - 18;
layout.text(`Measured ${auditDate} on ${pages.length} saved public page(s). ${report.method}`, { size: 9.5, after: 8 });
layout.text('The report lists the evidence for every score. It is a snapshot of saved files, not a live ranking test. No ranking, traffic or AI citation is promised.', { size: 9, grey: 0.3, after: 8 });
layout.h2('Checks and evidence');
for (const c of checks) {
  layout.ensure(46);
  layout.y -= 3;
  layout.raw(`${c.score}/${c.maxScore}  ${c.title} (${c.status})`, { size: 10, font: 'F2', grey: 0.08 });
  layout.y -= 2;
  layout.text(c.evidence, { size: 8.6, grey: 0.28, after: 3, lead: 1.35 });
  if (c.status !== 'pass') layout.text(`Fix: ${c.fix}`, { size: 8.6, grey: 0.28, after: 6, lead: 1.35 });
}
layout.h2('Fix list in order');
layout.bullets(failing.length ? failing.map((c, i) => `${i + 1}. ${c.title} (-${round(c.maxScore - c.score)} points): ${c.fix}`) : ['No failing checks in this snapshot.']);
layout.h2('Limits');
layout.bullets(report.limits);
const pdf = layout.build({ title: `AI-readiness audit - ${input.business.name}`, author: 'CodeRed Engine' });
fs.writeFileSync(path.join(outDir, 'report.pdf'), pdf);

console.log(JSON.stringify({
  ok: true,
  site: input.site.url,
  pagesMeasured: pages.length,
  score,
  grade,
  checks: checks.length,
  pointsLost: lostPoints,
  outputs: {
    pdf: path.join(outDir, 'report.pdf'),
    markdown: path.join(outDir, 'report.md'),
    json: path.join(outDir, 'report.json')
  }
}, null, 2));
