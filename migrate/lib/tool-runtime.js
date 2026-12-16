// Browser runtime for the free tools at /tools/.
//
// The check logic is the same code the Worker pack used, ported to a plain ES
// module with no dependencies. It runs in the reader's browser: the page
// fetches the public files directly, or the reader pastes a file when a site
// blocks cross-origin reads. Nothing is sent to CodeRed Engine.
//
// Pure functions are exported for Node tests. wireTool(id) attaches the page.

/* ------------------------------------------------------------- helpers --- */

function decodeEntities(text) {
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", "#x27": "'", "#x2f": "/", nbsp: " " };
  return String(text || "")
    .replace(/&#x([0-9a-f]+);/gi, (m, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    })
    .replace(/&#(\d+);/g, (m, dec) => {
      const n = Number(dec);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    })
    .replace(/&([a-zA-Z][a-zA-Z0-9]*);/g, (m, name) => named[name.toLowerCase()] || m);
}

function attrOf(tag, name) {
  const m = String(tag || "").match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"));
  return m ? (m[1] != null ? m[1] : m[2]) : "";
}

/* ---------------------------------------------------------------- robots --- */

export const AI_CRAWLERS = [
  { bot: "GPTBot", vendor: "OpenAI", note: "Fetches pages for OpenAI training and for model improvement." },
  { bot: "ClaudeBot", vendor: "Anthropic", note: "Anthropic's crawler for Claude training data." },
  { bot: "PerplexityBot", vendor: "Perplexity", note: "Builds the Perplexity answer index." },
  { bot: "Google-Extended", vendor: "Google", note: "Controls Gemini and Vertex AI use of your pages. It does not change Google Search rankings." },
  { bot: "CCBot", vendor: "Common Crawl", note: "Feeds the public Common Crawl corpus, used by many models." },
  { bot: "ChatGPT-User", vendor: "OpenAI", note: "Fetches a page when a ChatGPT user asks about it." },
];

export function parseRobots(text) {
  const groups = [];
  const sitemaps = [];
  const lines = String(text || "").split(/\r?\n/);
  let current = null;
  let inAgentBlock = false;
  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) { inAgentBlock = false; continue; }
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const field = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (field === "user-agent") {
      if (!current || !inAgentBlock) {
        current = { agents: [], rules: [], crawlDelay: null };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      inAgentBlock = true;
      continue;
    }
    if (field === "sitemap") { sitemaps.push(value); continue; }
    if (!current) { current = { agents: ["*"], rules: [], crawlDelay: null }; groups.push(current); }
    inAgentBlock = false;
    if (field === "allow" || field === "disallow") {
      current.rules.push({ type: field, path: value });
    } else if (field === "crawl-delay") {
      const n = Number(value);
      if (Number.isFinite(n)) current.crawlDelay = n;
    }
  }
  return { groups, sitemaps };
}

function pathToRegex(path) {
  const anchored = path.endsWith("$");
  const body = anchored ? path.slice(0, -1) : path;
  const escaped = body
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp("^" + escaped + (anchored ? "$" : ""));
}

function isAllowed(rules, path) {
  let best = null;
  for (const rule of rules) {
    if (!rule.path) {
      if (rule.type === "allow") {
        if (!best || best.length < 0) best = { type: "allow", length: -1, path: "" };
      }
      continue;
    }
    let re;
    try { re = pathToRegex(rule.path); } catch { continue; }
    if (re.test(path)) {
      const length = rule.path.length;
      if (!best || length > best.length || (length === best.length && rule.type === "allow")) {
        best = { type: rule.type, length, path: rule.path };
      }
    }
  }
  return best;
}

export function groupsFor(groups, bot) {
  const name = String(bot).toLowerCase();
  const named = groups.filter((g) => g.agents.some((a) => a === name));
  if (named.length) return named;
  return groups.filter((g) => g.agents.includes("*"));
}

export function botAccess(parsed, bot, path = "/") {
  if (!parsed || !parsed.groups || parsed.groups.length === 0) {
    return { bot, path, allowed: true, reason: "no-robots", rule: null };
  }
  const groups = groupsFor(parsed.groups, bot);
  if (groups.length === 0) return { bot, path, allowed: true, reason: "no-group", rule: null };
  const rules = groups.flatMap((g) => g.rules);
  const verdict = isAllowed(rules, path);
  if (!verdict) return { bot, path, allowed: true, reason: "allowed", rule: null };
  return {
    bot,
    path,
    allowed: verdict.type === "allow",
    reason: verdict.type === "allow" ? "allowed" : "blocked",
    rule: verdict.path,
  };
}

export function hasExplicitAiRule(parsed) {
  if (!parsed) return false;
  const names = new Set(AI_CRAWLERS.map((c) => c.bot.toLowerCase()));
  return parsed.groups.some((g) => g.agents.some((a) => a !== "*" && (names.has(a) || a.includes("bot") || a.includes("ai"))));
}

/* --------------------------------------------------------------- headers --- */

export const HEADER_CHECKS = [
  { id: "csp", header: "content-security-policy", weight: 20, label: "Content-Security-Policy", fix: "Add a Content-Security-Policy header. Start in report-only mode, then block inline scripts." },
  { id: "hsts", header: "strict-transport-security", weight: 20, label: "Strict-Transport-Security", fix: "Add Strict-Transport-Security: max-age=31536000; includeSubDomains. Serve HTTPS only." },
  { id: "nosniff", header: "x-content-type-options", weight: 15, label: "X-Content-Type-Options", fix: "Add X-Content-Type-Options: nosniff." },
  { id: "referrer", header: "referrer-policy", weight: 15, label: "Referrer-Policy", fix: "Add Referrer-Policy: strict-origin-when-cross-origin." },
  { id: "permissions", header: "permissions-policy", weight: 10, label: "Permissions-Policy", fix: "Add Permissions-Policy: camera=(), microphone=(), geolocation=()." },
  { id: "frame", header: "x-frame-options", weight: 10, label: "X-Frame-Options or CSP frame-ancestors", fix: "Add X-Frame-Options: DENY, or frame-ancestors 'none' in the CSP." },
  { id: "coop", header: "cross-origin-opener-policy", weight: 10, label: "Cross-Origin-Opener-Policy", fix: "Add Cross-Origin-Opener-Policy: same-origin." },
];

export function validHsts(value) {
  const m = String(value || "").match(/max-age\s*=\s*(\d+)/i);
  return !!m && Number(m[1]) >= 15_552_000;
}

export function gradeHeaders(headers = {}) {
  const h = {};
  for (const [k, v] of Object.entries(headers || {})) h[String(k).toLowerCase()] = String(v);
  const findings = [];
  let score = 0;
  for (const check of HEADER_CHECKS) {
    let present = !!h[check.header];
    let note = present ? "Present." : "Missing.";
    let ok = present;
    if (check.id === "frame" && !present) {
      const csp = h["content-security-policy"] || "";
      if (/frame-ancestors/i.test(csp)) { present = true; ok = true; note = "Set through CSP frame-ancestors."; }
    }
    if (check.id === "hsts" && present) {
      if (!validHsts(h[check.header])) {
        ok = false;
        note = "Present but max-age is below 180 days.";
      } else {
        note = `Present (max-age ${(h[check.header].match(/max-age\s*=\s*(\d+)/i) || [])[1]}).`;
      }
    }
    if (check.id === "csp" && present && /unsafe-inline|unsafe-eval/i.test(h[check.header])) {
      ok = false;
      note = "Present but allows unsafe-inline or unsafe-eval.";
    }
    if (ok) score += check.weight;
    findings.push({
      id: check.id,
      label: check.label,
      ok,
      value: h[check.header] ? h[check.header].slice(0, 160) : null,
      note,
      fix: ok ? null : check.fix,
    });
  }
  return { score, max: 100, findings };
}

export function letterGrade(score) {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 60) return "D";
  return "F";
}

/* ---------------------------------------------------------------- jsonld --- */

export function extractJsonLd(html) {
  const source = String(html || "");
  const blocks = [];
  const re = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(source))) blocks.push(m[1].trim());
  return blocks;
}

function collectTypes(node, out) {
  if (!node) return out;
  if (Array.isArray(node)) { node.forEach((n) => collectTypes(n, out)); return out; }
  if (typeof node !== "object") return out;
  const type = node["@type"];
  if (typeof type === "string") out.push(type);
  else if (Array.isArray(type)) out.push(...type.filter((t) => typeof t === "string"));
  if (Array.isArray(node["@graph"])) collectTypes(node["@graph"], out);
  for (const [k, v] of Object.entries(node)) {
    if (k === "@graph" || k === "@type") continue;
    if (v && typeof v === "object") collectTypes(v, out);
  }
  return out;
}

function objectsOfType(blocks, wanted) {
  const found = [];
  const walk = (node) => {
    if (!node) return;
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (typeof node !== "object") return;
    const type = node["@type"];
    const types = typeof type === "string" ? [type] : Array.isArray(type) ? type : [];
    if (types.includes(wanted)) found.push(node);
    if (Array.isArray(node["@graph"])) node["@graph"].forEach(walk);
  };
  blocks.forEach(walk);
  return found;
}

export function checkJsonLd(html) {
  const raw = extractJsonLd(html);
  const blocks = [];
  const invalid = [];
  for (const text of raw) {
    try { blocks.push(JSON.parse(text)); }
    catch (err) { invalid.push(String(err.message || err).slice(0, 120)); }
  }
  const types = [];
  blocks.forEach((b) => collectTypes(b, types));
  const findings = [];
  const orgs = objectsOfType(blocks, "Organization");
  const sites = objectsOfType(blocks, "WebSite");
  const articles = objectsOfType(blocks, "Article").concat(objectsOfType(blocks, "BlogPosting"), objectsOfType(blocks, "NewsArticle"));
  const faqs = objectsOfType(blocks, "FAQPage");

  findings.push({
    id: "present",
    label: "Has JSON-LD",
    ok: raw.length > 0,
    note: raw.length ? `${raw.length} block(s) found.` : "No JSON-LD block found.",
    fix: raw.length ? null : "Add one <script type=\"application/ld+json\"> block with Organization and WebSite.",
  });
  findings.push({
    id: "valid",
    label: "Blocks are valid JSON",
    ok: raw.length > 0 && invalid.length === 0,
    note: invalid.length ? `${invalid.length} block(s) do not parse: ${invalid[0]}` : "All blocks parse.",
    fix: invalid.length ? "Remove trailing commas and unescaped quotes from the JSON-LD block." : null,
  });
  findings.push({
    id: "organization",
    label: "Organization with name and url",
    ok: orgs.some((o) => o.name && o.url),
    note: orgs.length ? (orgs[0].name || "Organization without name") : "No Organization object.",
    fix: orgs.some((o) => o.name && o.url) ? null : 'Add {"@type":"Organization","name":"...","url":"...","logo":"..."}.',
  });
  findings.push({
    id: "website",
    label: "WebSite with name and url",
    ok: sites.some((s) => s.name && s.url),
    note: sites.length ? (sites[0].name || "WebSite without name") : "No WebSite object.",
    fix: sites.some((s) => s.name && s.url) ? null : 'Add {"@type":"WebSite","name":"...","url":"..."}, and a SearchAction if the site has search.',
  });
  findings.push({
    id: "content",
    label: "Content or FAQ markup",
    ok: articles.length > 0 || faqs.length > 0,
    note: articles.length || faqs.length ? `${articles.length} article, ${faqs.length} FAQ object(s).` : "No Article or FAQPage markup.",
    fix: articles.length || faqs.length ? null : "Mark up articles with Article and question pages with FAQPage.",
  });

  const earned = findings.filter((f) => f.ok).length * 20;
  return { score: earned, max: 100, findings, types: [...new Set(types)], count: raw.length, invalid: invalid.length };
}

/* ------------------------------------------------------------------ llms --- */

export function parseLlms(text) {
  const source = String(text || "");
  const lines = source.split(/\r?\n/);
  const title = lines.find((l) => /^#\s+\S/.test(l)) || null;
  const summary = lines.find((l) => /^>\s*\S/.test(l)) || null;
  const sections = [];
  let current = null;
  const links = [];
  for (const line of lines) {
    const h2 = line.match(/^##\s+(.+?)\s*$/);
    if (h2) {
      current = { title: h2[1], lines: 0, links: [] };
      sections.push(current);
      continue;
    }
    if (/^#\s+/.test(line)) continue;
    if (current) current.lines++;
    const link = line.match(/^\s*[-*]\s*\[([^\]]+)\]\(([^)\s]+)\)\s*(?::\s*(.*))?$/);
    if (link) {
      const entry = { title: link[1].trim(), url: link[2].trim(), note: (link[3] || "").trim(), section: current ? current.title : null };
      links.push(entry);
      if (current) current.links.push(entry);
    }
  }
  return {
    bytes: new TextEncoder().encode(source).length,
    title: title ? title.replace(/^#\s+/, "").trim() : null,
    summary: summary ? summary.replace(/^>\s*/, "").trim() : null,
    sections,
    links,
    hasOptional: sections.some((s) => /optional/i.test(s.title)),
    hasHtml: /<\/?(div|p|br|span|ul|li|h[1-6])\b/i.test(source),
  };
}

export function isAbsoluteUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch { return false; }
}

export function validateLlms(text, status, extra = {}) {
  const served = status === 200 && String(text || "").trim().length > 0;
  if (!served) {
    return {
      served: false,
      parsed: parseLlms(""),
      problems: ["No llms.txt file answered with a 200 status at /llms.txt."],
    };
  }
  const parsed = parseLlms(text);
  const problems = [];
  if (!parsed.title) problems.push("Missing an H1 title line (# Your site name).");
  if (!parsed.summary) problems.push("Missing a one-line summary blockquote (> ...).");
  if (parsed.sections.length === 0) problems.push("No ## sections. AI clients read sections, not one flat list.");
  if (parsed.links.length === 0) problems.push("No Markdown links in the form - [Title](https://example.com/page).");
  const relative = parsed.links.filter((l) => !isAbsoluteUrl(l.url));
  if (relative.length) problems.push(`${relative.length} link(s) are not absolute URLs.`);
  if (parsed.bytes > 100 * 1024) problems.push("File is larger than 100 KB. Keep the short index lean.");
  if (parsed.hasHtml) problems.push("File contains HTML tags. llms.txt must be plain Markdown.");
  if (extra.llmsFullStatus !== 200) problems.push("No llms-full.txt next to it. That file is optional but gives AI clients the full text.");
  return { served: true, parsed, problems };
}

/* --------------------------------------------------------------- sitemap --- */

export function parseSitemap(text) {
  const xml = String(text || "").trim();
  const isIndex = /<sitemapindex\b/i.test(xml);
  const isUrlset = /<urlset\b/i.test(xml);
  const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]);
  const lastmods = [...xml.matchAll(/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/gi)].map((m) => m[1]);
  const isXml = /^\s*<\?xml|^\s*<urlset|^\s*<sitemapindex/i.test(xml);
  return { isIndex, isUrlset, isXml, urls: locs.length, sample: locs.slice(0, 10), lastmods: lastmods.length };
}

export function sitemapDeclared(robotsText) {
  return /^\s*sitemap\s*:/im.test(String(robotsText || ""));
}

export function checkSitemap(sitemap, robotsText) {
  const findings = [];
  const status = sitemap && sitemap.status;
  const text = sitemap && sitemap.text;
  const served = status === 200 && String(text || "").trim().length > 0;
  if (!served) {
    findings.push({
      id: "served",
      label: "sitemap.xml answers with 200",
      ok: false,
      note: status ? `HTTP ${status} at /sitemap.xml.` : "No answer at /sitemap.xml.",
      fix: "Publish an XML sitemap at /sitemap.xml, or point to yours with a Sitemap: line in robots.txt.",
    });
    findings.push({
      id: "declared",
      label: "Declared in robots.txt",
      ok: sitemapDeclared(robotsText),
      note: sitemapDeclared(robotsText) ? "robots.txt has a Sitemap: line." : "robots.txt has no Sitemap: line.",
      fix: sitemapDeclared(robotsText) ? null : "Add Sitemap: https://example.com/sitemap.xml to robots.txt.",
    });
    return { score: sitemapDeclared(robotsText) ? 10 : 0, max: 100, findings, parsed: null };
  }
  const parsed = parseSitemap(text);
  const valid = parsed.isXml && (parsed.isIndex || parsed.isUrlset);
  findings.push({ id: "served", label: "sitemap.xml answers with 200", ok: true, note: `HTTP 200, ${Math.round(String(text).length / 1024)} KB.`, fix: null });
  findings.push({
    id: "valid",
    label: "Valid sitemap root element",
    ok: valid,
    note: parsed.isIndex ? "This is a sitemap index." : parsed.isUrlset ? "This is a urlset." : "The root element is not urlset or sitemapindex.",
    fix: valid ? null : 'Start the file with <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">, or use a sitemapindex for child sitemaps.',
  });
  findings.push({ id: "urls", label: "Contains URLs", ok: parsed.urls > 0, note: `${parsed.urls} <loc> entries.`, fix: parsed.urls > 0 ? null : "Each <url> needs a <loc> with the full https URL." });
  findings.push({ id: "lastmod", label: "Uses lastmod", ok: parsed.lastmods > 0, note: parsed.lastmods ? `${parsed.lastmods} lastmod values.` : "No <lastmod> values.", fix: parsed.lastmods ? null : "Add <lastmod> with a W3C date so crawlers know what changed." });
  const declared = sitemapDeclared(robotsText);
  findings.push({ id: "declared", label: "Declared in robots.txt", ok: declared, note: declared ? "robots.txt has a Sitemap: line." : "robots.txt has no Sitemap: line.", fix: declared ? null : "Add Sitemap: https://example.com/sitemap.xml to robots.txt." });
  const score = 40 + (valid ? 25 : 0) + (parsed.urls > 0 ? 15 : 0) + (parsed.lastmods > 0 ? 10 : 0) + (declared ? 10 : 0);
  return { score, max: 100, findings, parsed };
}

/* ----------------------------------------------------------- five checks --- */

export const CHECK_LIST = [
  { id: "llms", label: "llms.txt", path: "/tools/llms-txt-checker", weight: 20 },
  { id: "robots", label: "AI crawler rules", path: "/tools/robots-ai-checker", weight: 20 },
  { id: "headers", label: "Security headers", path: "/tools/security-headers-grader", weight: 20 },
  { id: "jsonld", label: "JSON-LD", path: "/tools/json-ld-checker", weight: 20 },
  { id: "sitemap", label: "XML sitemap", path: "/tools/sitemap-checker", weight: 20 },
];

export function llmsCheck(inputs) {
  const llms = inputs.llms || {};
  const res = validateLlms(llms.text, llms.status, { llmsFullStatus: (inputs.llmsFull || {}).status });
  const findings = [];
  const served = res.served;
  findings.push({
    id: "served",
    label: "/llms.txt answers with 200",
    ok: served,
    note: served ? `HTTP 200, ${res.parsed.bytes} bytes.` : `HTTP ${llms.status || "no answer"} at /llms.txt.`,
    fix: served ? null : "Publish /llms.txt as text/plain with an H1 title, a summary line and section links.",
  });
  if (served) {
    const p = res.parsed;
    findings.push({ id: "title", label: "H1 title line", ok: !!p.title, note: p.title || "No # Title line.", fix: p.title ? null : "Start the file with # Your site name." });
    findings.push({ id: "summary", label: "Summary blockquote", ok: !!p.summary, note: p.summary ? p.summary.slice(0, 140) : "No > summary line.", fix: p.summary ? null : "Add one line that starts with > and says what the site is for." });
    findings.push({ id: "sections", label: "Sections", ok: p.sections.length > 0, note: p.sections.length ? `${p.sections.length} sections: ${p.sections.map((s) => s.title).slice(0, 4).join(", ")}` : "No ## sections.", fix: p.sections.length ? null : "Group links into ## Pages, ## Docs and ## Optional." });
    findings.push({ id: "links", label: "Markdown links", ok: p.links.length > 0, note: p.links.length ? `${p.links.length} links found.` : "No - [Title](url) links.", fix: p.links.length ? null : "Use - [Page title](https://example.com/page): what the page holds." });
  }
  let score = 0;
  if (served) {
    const p = res.parsed;
    score = 30;
    if (p.title) score += 12;
    if (p.summary) score += 12;
    if (p.sections.length) score += 10;
    if (p.links.length) score += 14;
    if (p.links.length && p.links.every((l) => /^https?:\/\//.test(l.url))) score += 6;
    if (p.hasOptional) score += 6;
    if (p.bytes > 30 && p.bytes <= 100 * 1024) score += 5;
    if ((inputs.llmsFull || {}).status === 200) score += 5;
  }
  const summary = served
    ? res.problems.length
      ? `llms.txt is live but has ${res.problems.length} problem(s).`
      : "llms.txt is live and follows the format."
    : "No llms.txt at the domain root.";
  return {
    id: "llms",
    label: "llms.txt",
    score: Math.min(100, score),
    status: !served ? "fail" : score >= 85 ? "pass" : "warn",
    summary,
    findings,
    fixes: res.problems,
    data: { links: res.parsed.links.slice(0, 12), sections: res.parsed.sections.map((s) => s.title).slice(0, 8) },
  };
}

export function robotsCheck(inputs) {
  const status = (inputs.robots || {}).status;
  const text = (inputs.robots || {}).text || "";
  const served = status === 200 && text.trim().length > 0;
  const parsed = served ? parseRobots(text) : null;
  const findings = [];
  let score = 0;
  findings.push({
    id: "served",
    label: "robots.txt answers with 200",
    ok: served,
    note: served ? `HTTP 200, ${text.length} bytes.` : `HTTP ${status || "no answer"} at /robots.txt.`,
    fix: served ? null : "Publish /robots.txt, even if it is only a Sitemap: line. Without it every crawler is allowed.",
  });
  if (served) score += 20;
  const bots = [];
  for (const crawler of AI_CRAWLERS) {
    const access = botAccess(parsed, crawler.bot, "/");
    bots.push({ ...crawler, allowed: access.allowed, reason: access.reason, rule: access.rule });
    if (!served) continue;
    if (access.allowed) score += 10;
    findings.push({
      id: "bot-" + crawler.bot.toLowerCase(),
      label: crawler.bot,
      ok: access.allowed,
      note: access.allowed
        ? access.reason === "no-group"
          ? "Allowed: no rule targets it."
          : "Allowed."
        : `Blocked by "Disallow: ${access.rule}"${access.rule === "/" ? " (the whole site)" : ""}.`,
      fix: access.allowed ? null : `Remove the Disallow rule for ${crawler.bot}, or add "User-agent: ${crawler.bot}" + "Allow: /" after the wildcard group.`,
    });
  }
  const declared = sitemapDeclared(text);
  if (served && declared) score += 10;
  findings.push({ id: "sitemap", label: "Sitemap declared", ok: declared, note: declared ? "robots.txt has a Sitemap: line." : "No Sitemap: line in robots.txt.", fix: declared ? null : "Add Sitemap: https://example.com/sitemap.xml to robots.txt." });
  const explicit = served && hasExplicitAiRule(parsed);
  if (served && explicit) score += 10;
  findings.push({ id: "explicit", label: "Named AI crawler policy", ok: explicit, note: explicit ? "At least one AI crawler is named in its own group." : "No AI crawler is named. The * group decides for all of them.", fix: explicit ? null : "Add one group per AI crawler you care about so a future * change cannot block them by accident." });
  const blocked = bots.filter((b) => !b.allowed).map((b) => b.bot);
  let summary;
  if (!served) summary = "No robots.txt. Every AI crawler is allowed by default.";
  else if (blocked.length === 0) summary = "All 6 AI crawlers are allowed.";
  else if (blocked.length === bots.length) summary = "Every AI crawler is blocked.";
  else summary = `${blocked.join(", ")} blocked.`;
  return {
    id: "robots",
    label: "AI crawler rules",
    score: Math.min(100, score),
    status: !served ? "warn" : blocked.length === 0 ? "pass" : blocked.length >= 4 ? "fail" : "warn",
    summary,
    findings,
    fixes: bots.filter((b) => !b.allowed && served).map((b) => `Unblock ${b.bot}: ${b.vendor} needs ${b.bot} to read your pages.`),
    data: { bots, declared, explicit, sample: text.split(/\r?\n/).slice(0, 40) },
  };
}

export function headersCheck(inputs) {
  const home = inputs.home || {};
  if (home.status === 0) {
    return {
      id: "headers", label: "Security headers", score: 0, status: "fail",
      summary: "The home page did not answer, so no headers could be read.",
      findings: [{ id: "reachable", label: "Home page reachable", ok: false, note: home.error || "No answer.", fix: "Check DNS, TLS and the server status." }],
      fixes: [], data: {},
    };
  }
  const g = gradeHeaders(home.headers || {});
  const missing = g.findings.filter((f) => !f.ok).map((f) => f.label);
  return {
    id: "headers",
    label: "Security headers",
    score: g.score,
    status: g.score >= 85 ? "pass" : g.score >= 55 ? "warn" : "fail",
    summary: missing.length ? `Grade ${letterGrade(g.score)}. Missing: ${missing.join(", ")}.` : "Grade A. All 7 headers are set.",
    findings: g.findings,
    fixes: g.findings.filter((f) => !f.ok).map((f) => f.fix),
    data: { grade: letterGrade(g.score) },
  };
}

export function jsonLdCheck(inputs) {
  const home = inputs.home || {};
  if (home.status === 0) {
    return { id: "jsonld", label: "JSON-LD", score: 0, status: "fail", summary: "The home page did not answer, so no JSON-LD could be read.", findings: [], fixes: [], data: {} };
  }
  const r = checkJsonLd(home.text || "");
  const missing = r.findings.filter((f) => !f.ok).map((f) => f.label);
  return {
    id: "jsonld",
    label: "JSON-LD",
    score: r.score,
    status: r.score === 100 ? "pass" : r.score >= 40 ? "warn" : "fail",
    summary: r.count === 0 ? "No JSON-LD on the home page." : `${r.count} block(s). ${missing.length ? "Missing: " + missing.join(", ") + "." : "All core types found."}`,
    findings: r.findings,
    fixes: r.findings.filter((f) => !f.ok).map((f) => f.fix),
    data: { types: r.types.slice(0, 12) },
  };
}

export function sitemapCheck(inputs) {
  const r = checkSitemap(inputs.sitemap || {}, (inputs.robots || {}).text || "");
  return {
    id: "sitemap",
    label: "XML sitemap",
    score: r.score,
    status: r.score >= 85 ? "pass" : r.score >= 40 ? "warn" : "fail",
    summary: r.parsed
      ? `${r.parsed.isIndex ? "Sitemap index" : "Sitemap"} with ${r.parsed.urls} URL(s)${r.parsed.lastmods ? " and lastmod dates" : ", no lastmod"}.`
      : "No usable sitemap.xml at the domain root.",
    findings: r.findings,
    fixes: r.findings.filter((f) => !f.ok).map((f) => f.fix),
    data: { urls: r.parsed ? r.parsed.urls : 0, sample: r.parsed ? r.parsed.sample : [] },
  };
}

export function runChecks(inputs) {
  const checks = [llmsCheck(inputs), robotsCheck(inputs), headersCheck(inputs), jsonLdCheck(inputs), sitemapCheck(inputs)];
  const total = checks.reduce((n, c) => n + c.score, 0) / checks.length;
  const score = Math.round(total);
  const fixes = checks
    .flatMap((c) => (c.fixes || []).map((text) => ({ check: c.label, text })))
    .filter((f) => f.text)
    .slice(0, 12);
  return {
    domain: inputs.domain,
    fetchedAt: inputs.fetchedAt || null,
    score,
    grade: letterGrade(score),
    checks,
    fixes,
    counts: {
      pass: checks.filter((c) => c.status === "pass").length,
      warn: checks.filter((c) => c.status === "warn").length,
      fail: checks.filter((c) => c.status === "fail").length,
    },
  };
}

export function plainVerdict(result) {
  const domain = result.domain;
  const fails = (result.counts && result.counts.fail) || 0;
  const warns = (result.counts && result.counts.warn) || 0;
  if (result.score >= 85 && fails === 0) return `${domain} is ready for AI readers. All five basics are in place and nothing big is in the way.`;
  if (fails >= 3) return `${domain} is hard for AI to read. ${fails} of the five basics fail, so an AI reader may get little or nothing useful.`;
  if (fails >= 1) return `${domain} is open to AI, but ${fails === 1 ? "one basic fails" : fails + " basics fail"}. Fix ${fails === 1 ? "it" : "them"} to get a fair reading.`;
  if (warns) return `${domain} is readable, but ${warns === 1 ? "one basic needs work" : warns + " basics need work"} before an AI reader gets the full picture.`;
  return `${domain} is readable. Every basic passes.`;
}

export function topProblems(result, limit = 3) {
  const checks = [...result.checks].sort((a, b) => a.score - b.score);
  const picks = [];
  for (const check of checks) {
    for (const f of check.findings || []) {
      if (f.ok || !f.fix) continue;
      picks.push({ check: check.label, label: f.label, fix: f.fix });
      if (picks.length >= limit) return picks.slice(0, limit);
    }
  }
  for (const check of checks) {
    for (const text of check.fixes || []) {
      if (picks.some((p) => p.fix === text)) continue;
      picks.push({ check: check.label, label: check.label, fix: text });
      if (picks.length >= limit) return picks.slice(0, limit);
    }
  }
  return picks.slice(0, limit);
}

// The eleven rows the score page promises: five file checks plus the six AI
// crawler rules read out of robots.txt.
export function elevenRows(result) {
  const rows = [];
  for (const check of (result && result.checks) || []) {
    rows.push({
      group: "file",
      label: check.label,
      status: check.status,
      points: `${Number(check.score) || 0}/100`,
      evidence: clip(check.summary, 160),
    });
  }
  const robots = ((result && result.checks) || []).find((c) => c.id === "robots");
  for (const finding of (robots && robots.findings) || []) {
    if (!String(finding.id || "").startsWith("bot-")) continue;
    rows.push({
      group: "crawler",
      label: finding.label,
      status: finding.ok ? "pass" : "fail",
      points: finding.ok ? "Allowed" : "Blocked",
      evidence: clip(finding.note, 160),
    });
  }
  return rows;
}

function clip(value, max) {
  const text = String(value == null ? "" : value).replace(/\s+/g, " ").trim();
  return text.length <= max ? text : text.slice(0, max - 1) + "…";
}

/* ----------------------------------------------------------- agent tests --- */

function stripTags(html) {
  return decodeEntities(
    String(html)
      .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
      .replace(/<svg\b[\s\S]*?<\/svg>/gi, " ")
      .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<[^>]+>/g, " ")
  ).replace(/\s+/g, " ").trim();
}

export function readPage(html, headers = {}) {
  const source = String(html || "");
  const mainMatch = source.match(/<(main|article)\b[^>]*>([\s\S]*?)<\/\1>/i);
  const body = (source.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i) || [])[1] || source;
  const text = stripTags(mainMatch ? mainMatch[2] : body);
  const words = text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  const tagRe = /<([a-z0-9]+)\b([^>]*)>/gi;
  let m;
  const imgs = [];
  let forms = 0;
  let labels = 0;
  let h1 = 0;
  const hrefs = [];
  while ((m = tagRe.exec(source))) {
    const name = m[1].toLowerCase();
    if (name === "img") imgs.push(m[2]);
    if (name === "form") forms++;
    if (name === "label") labels++;
    if (name === "h1") h1++;
    if (name === "a") {
      const href = attrOf(m[2], "href");
      if (href) hrefs.push(href);
    }
  }
  const withAlt = imgs.filter((a) => attrOf(a, "alt").trim().length > 0).length;
  const title = decodeEntities((source.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "").trim();
  const metaDesc = decodeEntities(attrOf((source.match(/<meta\b[^>]*name=["']description["'][^>]*>/i) || [""])[0], "content")).trim();
  const robotsMeta = attrOf((source.match(/<meta\b[^>]*name=["']robots["'][^>]*>/i) || [""])[0], "content");
  const htmlLang = attrOf((source.match(/<html\b[^>]*>/i) || [""])[0], "lang");
  const formTags = [...source.matchAll(/<form\b[^>]*>/gi)].map((x) => x[0]);
  const formActions = formTags.map((t) => attrOf(t, "action"));
  return {
    bytes: new TextEncoder().encode(source).length,
    words,
    text,
    title,
    metaDesc,
    noindex: /noindex/i.test(robotsMeta),
    lang: htmlLang,
    h1,
    imgs: imgs.length,
    withAlt,
    forms,
    labels,
    formActions,
    captcha: /recaptcha|hcaptcha|turnstile|cf-challenge|challenge-platform/i.test(source),
    actionLinks: hrefs.filter((h) => /(contact|book|demo|pricing|buy|sign-?up|get-started|docs|support|cart|checkout)/i.test(h)).length,
    apiLink: hrefs.some((h) => /(\/api\b|\.json\b|openapi)/i.test(h)),
    jsonld: checkJsonLd(source),
    markupRatio: words ? Math.round((text.length / Math.max(1, source.length)) * 1000) / 10 : 0,
  };
}

function mk(id, label) {
  const findings = [];
  let score = 0;
  return {
    id,
    label,
    findings,
    add(label_, ok, note, fix, points = 0) {
      findings.push({ id: label_.toLowerCase().replace(/[^a-z0-9]+/g, "-"), label: label_, ok, note, fix: ok ? null : fix });
      if (ok) score += points;
    },
    done(summary, extra = {}) {
      return {
        id, label, score: Math.max(0, Math.min(100, score)),
        status: score >= 85 ? "pass" : score >= 50 ? "warn" : "fail",
        summary, findings,
        fixes: findings.filter((f) => !f.ok && f.fix).map((f) => f.fix),
        ...extra,
      };
    },
  };
}

export function readableCheck(inputs) {
  const home = inputs.home || {};
  const c = mk("readable", "What AI reads");
  if (home.status === 0) {
    c.add("Home page reachable", false, home.error || "No answer.", "Check DNS, TLS and the server status.", 0);
    return c.done("The page did not answer, so no text could be read.");
  }
  const p = readPage(home.text || "", home.headers);
  c.add("Real text on the page", p.words >= 150, `${p.words} words of visible text.`, "Put the answer in HTML, not only in a script. Aim for 150 words or more of plain text.", 25);
  c.add("Main content landmark", /<(main|article)\b/i.test(home.text || ""), /<(main|article)\b/i.test(home.text || "") ? "The page marks its main content." : "No <main> or <article> element.", "Wrap the article body in <main> or <article> so a reader can skip the navigation.", 10);
  c.add("Exactly one H1", p.h1 === 1, `${p.h1} H1 element(s).`, "Use one H1 that names the page topic.", 10);
  c.add("Page language set", !!p.lang, p.lang ? `html lang="${p.lang}".` : "The <html> tag has no lang.", 'Add lang="en" (or your language) to <html>.', 5);
  c.add("Title tag", p.title.length >= 15, p.title ? `${p.title.length} characters.` : "No <title>.", "Write a title of 15 to 60 characters that names the page.", 10);
  c.add("Meta description", p.metaDesc.length >= 50, p.metaDesc ? `${p.metaDesc.length} characters.` : "No meta description.", "Add a meta description of 50 to 160 characters.", 5);
  const altOk = p.imgs === 0 || p.withAlt / p.imgs >= 0.8;
  c.add("Images have alt text", altOk, `${p.withAlt} of ${p.imgs} image(s) have alt text.`, "Describe every image that carries meaning in its alt attribute.", 15);
  c.add("Page is indexable", !p.noindex, p.noindex ? "A robots meta tag says noindex." : "No noindex tag.", "Remove the noindex meta tag if this page should be read.", 10);
  c.add("Text is not buried in markup", p.markupRatio >= 5, `${p.markupRatio}% of the page is visible text.`, "Cut scripts and wrapper markup, or serve the content as HTML.", 10);
  return c.done(`${p.words} words of visible text, ${p.h1} H1, ${p.withAlt}/${p.imgs} images with alt.`, { data: { words: p.words, h1: p.h1, ratio: p.markupRatio } });
}

export function chatgptCheck(inputs) {
  const home = inputs.home || {};
  const robotsText = (inputs.robots || {}).text || "";
  const served = (inputs.robots || {}).status === 200 && robotsText.trim().length > 0;
  const parsed = served ? parseRobots(robotsText) : null;
  const c = mk("chatgpt", "ChatGPT access");
  const p = readPage(home.text || "");
  const llms = parseLlms((inputs.llms || {}).text || "");
  c.add("robots.txt exists", served, served ? "robots.txt is served." : "No robots.txt. Every crawler is allowed by default, which is fine but unclear.", "Publish a robots.txt with one group per AI crawler you care about.", 10);
  for (const [bot, points, why] of [
    ["GPTBot", 20, "OpenAI's crawler"],
    ["ChatGPT-User", 15, "fetches a page when a person asks about it"],
    ["OAI-SearchBot", 15, "feeds ChatGPT search"],
  ]) {
    const a = botAccess(parsed, bot, "/");
    c.add(`${bot} allowed`, a.allowed, a.allowed ? (a.reason === "no-group" ? "No rule targets it." : "Allowed by robots.txt.") : `Blocked by "Disallow: ${a.rule}".`, `Remove the Disallow line for ${bot}, or add User-agent: ${bot} + Allow: / after the wildcard group.`, points);
    if (!a.allowed) c.findings[c.findings.length - 1].note += ` ${why} is blocked.`;
  }
  c.add("No noindex on the home page", !p.noindex, p.noindex ? "The home page says noindex." : "The home page is indexable.", "Remove noindex from the home page.", 15);
  c.add("llms.txt present", (inputs.llms || {}).status === 200 && !!llms.title, (inputs.llms || {}).status === 200 ? "llms.txt is served." : "No llms.txt.", "Add /llms.txt with a title, a summary and links to the pages that answer questions.", 10);
  c.add("Page text is readable", p.words >= 150, `${p.words} words of visible text.`, "Serve the answer as HTML text so a crawler can quote it.", 10);
  const blocked = c.findings.filter((f) => !f.ok && /^[A-Z]/.test(f.label) && f.label.includes("allowed")).map((f) => f.label.replace(" allowed", ""));
  return c.done(blocked.length ? `${blocked.join(", ")} cannot fetch the site.` : "ChatGPT can fetch the home page and find a title and links.", { data: { llms: !!llms.title, words: p.words } });
}

export function filesCheck(inputs) {
  const sm = inputs.sitemap || {};
  const robotsText = (inputs.robots || {}).text || "";
  const home = inputs.home || {};
  const c = mk("files", "Sitemap and schema");
  const parsed = sm.status === 200 ? parseSitemap(sm.text || "") : null;
  c.add("sitemap.xml is served", !!parsed && parsed.urls > 0, parsed ? `${parsed.urls} URL(s).` : `HTTP ${sm.status || "no answer"}.`, "Publish /sitemap.xml with one <loc> per page.", 15);
  const httpsAll = parsed ? parsed.sample.every((u) => u.startsWith("https://")) : false;
  c.add("URLs are absolute https", httpsAll, parsed ? `${parsed.sample.filter((u) => u.startsWith("https://")).length} of ${parsed.sample.length} sampled URLs use https.` : "No URLs to check.", "Write every <loc> as a full https URL.", 10);
  let sameHost = false;
  if (parsed && parsed.sample.length) {
    const hosts = new Set(parsed.sample.map((u) => { try { return new URL(u).host; } catch { return "bad"; } }));
    sameHost = hosts.size === 1;
  }
  c.add("One host in the sitemap", sameHost, parsed ? (sameHost ? "All sampled URLs share one host." : "The sample mixes hosts.") : "No URLs to check.", "Keep one host per sitemap. Use a sitemap index for several hosts.", 10);
  c.add("lastmod on most URLs", !!parsed && parsed.lastmods >= Math.ceil(parsed.urls / 2), parsed ? `${parsed.lastmods} lastmod value(s) for ${parsed.urls} URL(s).` : "No sitemap.", "Add <lastmod> so an agent can tell what changed.", 10);
  c.add("Sitemap named in robots.txt", /^\s*sitemap\s*:/im.test(robotsText), /^\s*sitemap\s*:/im.test(robotsText) ? "robots.txt points to the sitemap." : "robots.txt has no Sitemap: line.", "Add Sitemap: https://example.com/sitemap.xml to robots.txt.", 10);
  const ld = checkJsonLd(home.text || "");
  const types = ld.types;
  c.add("JSON-LD parses", ld.count > 0 && ld.invalid === 0, ld.count ? `${ld.count} block(s), ${ld.invalid} broken.` : "No JSON-LD.", "Add one JSON-LD block with Organization and WebSite.", 10);
  const org = ld.findings.find((f) => f.id === "organization");
  c.add("Organization is complete", !!org && org.ok, org ? org.note : "No Organization.", "Add Organization with name, url and logo.", 10);
  c.add("Breadcrumb or WebSite", types.includes("WebSite") || types.includes("BreadcrumbList"), types.length ? `Types: ${types.slice(0, 6).join(", ")}.` : "No types found.", "Add WebSite and BreadcrumbList so an agent knows where it is.", 10);
  c.add("Content or action markup", types.includes("FAQPage") || types.includes("Article") || types.includes("potentialAction"), types.length ? `${types.length} type(s).` : "No types found.", "Add FAQPage, Article or potentialAction.", 5);
  return c.done(parsed ? `${parsed.urls} sitemap URLs, ${ld.count} JSON-LD block(s).` : "No usable sitemap at the domain root.", { data: { urls: parsed ? parsed.urls : 0, types: types.slice(0, 8) } });
}

export function tasksCheck(inputs) {
  const home = inputs.home || {};
  const c = mk("agent", "Agent tasks");
  if (home.status === 0) {
    c.add("Home page reachable", false, home.error || "No answer.", "Check DNS, TLS and the server status.", 0);
    return c.done("The page did not answer, so no task could be started.");
  }
  const p = readPage(home.text || "");
  c.add("A form to submit", p.forms > 0, `${p.forms} form(s).`, "Add a real form for the task (contact, booking, quote) so an agent has something to fill in.", 15);
  c.add("Form fields are labelled", p.forms > 0 && p.labels >= p.forms, `${p.labels} label(s) for ${p.forms} form(s).`, "Give every input a <label for=\"...\">.", 15);
  const realAction = p.formActions.some((a) => a && a !== "#" && !a.startsWith("javascript:"));
  c.add("Form has a real action", realAction, p.formActions.length ? `action="${p.formActions[0] || ""}".` : "No form.", "Post the form to a real URL that answers.", 10);
  c.add("No captcha wall", !p.captcha, p.captcha ? "A captcha or bot challenge is on the page." : "No captcha detected.", "Keep a captcha, but give an API or a mailto fallback for agents.", 15);
  c.add("Clear action links", p.actionLinks >= 2, `${p.actionLinks} link(s) to contact, pricing, docs or sign-up.`, "Link the next step by name: contact, pricing, docs, sign up.", 10);
  const types = p.jsonld.types;
  c.add("potentialAction or SearchAction", types.includes("potentialAction") || types.includes("SearchAction"), types.includes("SearchAction") || types.includes("potentialAction") ? "Action markup found." : "No action markup.", 'Add {"@type":"potentialAction"} with a target URL.', 10);
  c.add("llms.txt exists", (inputs.llms || {}).status === 200, (inputs.llms || {}).status === 200 ? "llms.txt is served." : "No llms.txt.", "Describe the tasks and endpoints in /llms.txt.", 10);
  c.add("Machine-readable entry point", p.apiLink || p.jsonld.count > 0, p.apiLink || p.jsonld.count ? "The page links to JSON or action markup." : "No API link and no JSON-LD.", "Link the JSON API or the OpenAPI file from the page.", 15);
  return c.done(p.forms ? `${p.forms} form(s), ${p.labels} label(s), ${p.actionLinks} action link(s).` : "The page has no form and no action link for an agent.", { data: { forms: p.forms, labels: p.labels, actions: p.actionLinks } });
}

export const COMPARE_ROWS = [
  { id: "score", label: "Total score" },
  { id: "llms", label: "llms.txt" },
  { id: "robots", label: "AI crawler rules" },
  { id: "headers", label: "Security headers" },
  { id: "jsonld", label: "JSON-LD" },
  { id: "sitemap", label: "XML sitemap" },
  { id: "words", label: "Readable words" },
];

export function compareRows(a, b) {
  const pick = (r, id) => {
    if (id === "score") return r.score;
    if (id === "words") return Number(r.words) || 0;
    const c = (r.checks || []).find((x) => x.id === id);
    return c ? Number(c.score) || 0 : 0;
  };
  return COMPARE_ROWS.map((row) => ({ label: row.label, a: pick(a, row.id), b: pick(b, row.id) }));
}

/* ---------------------------------------------------------------- policy --- */

export const POLICY_AGENTS = [
  { bot: "GPTBot", vendor: "OpenAI", purpose: "training", what: "Reads pages for OpenAI model training.", checker: "chatgpt-visibility-checker" },
  { bot: "OAI-SearchBot", vendor: "OpenAI", purpose: "search", what: "Builds the index behind ChatGPT search answers.", checker: "chatgpt-visibility-checker" },
  { bot: "ChatGPT-User", vendor: "OpenAI", purpose: "search", what: "Opens a page when a ChatGPT user asks about it.", checker: "chatgpt-visibility-checker" },
  { bot: "ClaudeBot", vendor: "Anthropic", purpose: "training", what: "Reads pages for Claude training data.", checker: "robots-ai-checker" },
  { bot: "PerplexityBot", vendor: "Perplexity", purpose: "search", what: "Builds the Perplexity answer index.", checker: "robots-ai-checker" },
  { bot: "Google-Extended", vendor: "Google", purpose: "training", what: "Controls Gemini and Vertex AI training use. It does not change Google Search.", checker: "robots-ai-checker" },
  { bot: "CCBot", vendor: "Common Crawl", purpose: "training", what: "Feeds the public Common Crawl corpus, which many models train on.", checker: "robots-ai-checker" },
  { bot: "Bytespider", vendor: "ByteDance", purpose: "both", what: "Fetches pages for ByteDance search and for its models.", checker: "robots-ai-checker" },
  { bot: "Amazonbot", vendor: "Amazon", purpose: "search", what: "Fetches pages for Amazon search answers and Alexa.", checker: "robots-ai-checker" },
  { bot: "Applebot-Extended", vendor: "Apple", purpose: "training", what: "The training control for Apple Intelligence. Applebot itself stays on for Search and Siri.", checker: "robots-ai-checker" },
];

export const POLICY_BOTS = POLICY_AGENTS.map((a) => a.bot);

export const POLICY_DEFAULTS = {
  agents: ["OAI-SearchBot", "ChatGPT-User", "PerplexityBot", "Amazonbot"],
  keepSearch: true,
  sitemap: "",
  name: "",
};

const isSearchPurpose = (purpose) => purpose === "search" || purpose === "both";

export function allowedFor(agent, selected, keepSearch) {
  if (selected.includes(agent.bot)) return true;
  return !!keepSearch && isSearchPurpose(agent.purpose);
}

export function policyRows({ agents = [], keepSearch = false } = {}) {
  const selected = agents.filter((b) => POLICY_BOTS.includes(b));
  return POLICY_AGENTS.map((agent) => {
    const picked = selected.includes(agent.bot);
    const allowed = allowedFor(agent, selected, keepSearch);
    let why;
    if (picked) why = "Allowed: you ticked it.";
    else if (allowed) why = "Allowed: search visibility is on, so a search crawler stays open.";
    else if (agent.purpose === "training") why = "Blocked: training crawler, not ticked.";
    else if (agent.purpose === "both") why = "Blocked: search and training crawler, not ticked, and search visibility is off.";
    else why = "Blocked: search crawler, not ticked, and search visibility is off.";
    return { ...agent, picked, allowed, why };
  });
}

const PURPOSE_LABEL = { search: "search crawler", training: "training crawler", both: "search and training crawler" };

export function robotsBlock({ rows = [], sitemap = "", origin = "" } = {}) {
  const lines = [
    "# AI crawler policy. The rules below are what crawlers read; the comments are for people.",
    "# Generated by a rule table, not by a model.",
  ];
  if (origin) lines.push(`# ${origin}/tools/ai-crawler-policy-generator`);
  lines.push("# Add these groups to the robots.txt you already have. Keep the lines that close");
  lines.push("# private paths, and keep one Sitemap: line.");
  lines.push("");
  lines.push("# Every crawler not named below stays open.");
  lines.push("User-agent: *");
  lines.push("Allow: /");
  for (const row of rows) {
    lines.push("");
    lines.push(`# ${row.bot} (${row.vendor}), ${PURPOSE_LABEL[row.purpose] || row.purpose}: ${row.allowed ? "allowed here." : "blocked here."}`);
    lines.push(`User-agent: ${row.bot}`);
    lines.push(row.allowed ? "Allow: /" : "Disallow: /");
  }
  if (sitemap) {
    lines.push("");
    lines.push(`Sitemap: ${sitemap}`);
  }
  return lines.join("\n") + "\n";
}

export function llmsBlock({ name = "", sitemap = "" } = {}) {
  const lines = [
    `# ${name || "Your site name"}`,
    "",
    "> One sentence on what the site is, who it is for, and what a reader can do here.",
    "",
    "## Start here",
    "- [Homepage](https://example.com/): the page a reader should open first",
  ];
  if (sitemap) lines.push("", "## Optional", `- [Sitemap](${sitemap}): every page on the site`);
  return lines.join("\n") + "\n";
}

export function cleanSitemap(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (/[\s<>"']/.test(raw)) return "";
  let url;
  try { url = new URL(raw); } catch { return ""; }
  if (url.protocol !== "https:" && url.protocol !== "http:") return "";
  if (!url.hostname || !url.hostname.includes(".")) return "";
  return url.href;
}

export function cleanName(value) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, 80);
}

export function policyOutput(input, origin = "") {
  const rows = policyRows(input);
  return {
    rows,
    allowed: rows.filter((r) => r.allowed).length,
    blocked: rows.filter((r) => !r.allowed).length,
    robots: robotsBlock({ rows, sitemap: input.sitemap, origin }),
    llms: llmsBlock({ name: input.name, sitemap: input.sitemap }),
  };
}

/* ------------------------------------------------------------- generator --- */

const GEN_PATH = "/tools/llms-txt-generator";
export const MAX_GEN_PAGES = 12;
const NOTE_LIMIT = 200;
const SKIP_EXT = /\.(?:png|jpe?g|gif|svg|webp|avif|ico|bmp|tiff?|css|js|mjs|map|json|xml|txt|pdf|zip|gz|tgz|7z|rar|mp4|webm|mov|avi|mp3|wav|ogg|woff2?|ttf|otf|eot|rss|atom|ics|vcf|csv|xlsx?|docx?|pptx?)$/i;
const SKIP_PATH = /(^|\/)(?:llms\.txt|llms-full\.txt|robots\.txt|sitemap[\w.-]*\.xml|feed|rss|atom|wp-json|wp-login\.php|xmlrpc\.php|cdn-cgi|login|log-in|signin|sign-in|signup|sign-up|register|logout|cart|checkout|basket|account|my-account|search|admin|wp-admin|page\/\d+)(?:\/|$)/i;

export function cleanText(value) {
  return decodeEntities(String(value || "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function metaContent(source, test) {
  for (const m of String(source).matchAll(/<meta\b[^>]*>/gi)) {
    if (!test(m[0])) continue;
    const content = cleanText(attrOf(m[0], "content"));
    if (content) return content;
  }
  return "";
}

function looksLikeCounts(text) {
  const words = String(text).split(/\s+/).filter(Boolean);
  if (!words.length) return false;
  const numeric = words.filter((w) => /^[\d.,%+]+$/.test(w)).length;
  return numeric / words.length >= 0.35;
}

function firstParagraph(source) {
  const scope =
    (String(source).match(/<(main|article)\b[^>]*>([\s\S]*?)<\/\1>/i) || [])[2] ||
    (String(source).match(/<body\b[^>]*>([\s\S]*?)<\/body>/i) || [])[1] ||
    String(source);
  for (const m of scope.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
    const text = cleanText(m[1]);
    if (text.length >= 40 && !looksLikeCounts(text)) return text;
  }
  return "";
}

export function pageMeta(html, url = "") {
  const source = String(html || "");
  const ogTitle = metaContent(source, (t) => /(?:property|name)\s*=\s*["']?og:title/i.test(t));
  const docTitle = cleanText((source.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
  const h1 = cleanText((source.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || "");
  const title = ogTitle
    ? { text: ogTitle, source: "og:title" }
    : docTitle
      ? { text: docTitle, source: "<title>" }
      : h1
        ? { text: h1, source: "<h1>" }
        : { text: "", source: "" };
  const metaDesc = metaContent(source, (t) => /name\s*=\s*["']?description/i.test(t));
  const ogDesc = metaContent(source, (t) => /(?:property|name)\s*=\s*["']?og:description/i.test(t));
  const para = firstParagraph(source);
  const description = metaDesc
    ? { text: metaDesc, source: "meta description" }
    : ogDesc
      ? { text: ogDesc, source: "og:description" }
      : para
        ? { text: para, source: "first paragraph" }
        : { text: "", source: "" };
  return {
    url,
    title: title.text,
    titleSource: title.source,
    description: description.text,
    descriptionSource: description.source,
    words: cleanText(source).split(/\s+/).filter(Boolean).length,
  };
}

export function trimNote(value, limit = NOTE_LIMIT) {
  const text = cleanText(value);
  if (text.length <= limit) return { text, cut: false };
  const slice = text.slice(0, limit);
  const at = slice.lastIndexOf(" ");
  const body = (at > 60 ? slice.slice(0, at) : slice).replace(/[\s,;:.\-–—]+$/, "");
  return { text: body + "…", cut: true };
}

export function normalizePath(value) {
  let u;
  try { u = new URL(value); } catch { return "/"; }
  let path = u.pathname.replace(/\/index\.html?$/i, "/").replace(/\/{2,}/g, "/");
  if (path.length > 1) path = path.replace(/\/+$/, "");
  return path || "/";
}

function sameHost(a, b) {
  try {
    return new URL(a).hostname.replace(/^www\./i, "").toLowerCase() === new URL(b).hostname.replace(/^www\./i, "").toLowerCase();
  } catch { return false; }
}

export function titleFromPath(url) {
  const path = normalizePath(url);
  const last = path.split("/").filter(Boolean).pop() || "";
  const text = last.replace(/\.(html?|php|aspx?)$/i, "").replace(/[-_+]+/g, " ").trim();
  if (!text) return "";
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function siteInput(raw) {
  let value = String(raw || "").trim();
  if (!value) return { ok: false, error: "Enter a URL, for example example.com" };
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = "https://" + value;
  let url;
  try { url = new URL(value); } catch { return { ok: false, error: "That is not a URL. Try example.com or https://example.com/blog" }; }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false, error: "Only http and https addresses work." };
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host || (!host.includes(".") && host !== "localhost")) return { ok: false, error: "Enter a full domain, for example example.com." };
  if (!/^[a-z0-9.-]+$/.test(host)) return { ok: false, error: "That does not look like a valid domain." };
  let path = url.pathname.replace(/\/{2,}/g, "/") || "/";
  if (path.length > 1) path = path.replace(/\/+$/, "");
  return {
    ok: true,
    url: path === "/" ? `${url.protocol}//${host}` : `${url.protocol}//${host}${path}`,
    origin: `${url.protocol}//${host}`,
    host,
    path,
    pathPrefix: path === "/" ? "" : path,
  };
}

export function isPageUrl(value, base) {
  let u;
  try { u = new URL(value, base); } catch { return false; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  if (!sameHost(u.href, base)) return false;
  const path = normalizePath(u.href);
  if (SKIP_EXT.test(path)) return false;
  if (SKIP_PATH.test(path)) return false;
  return true;
}

export function linksIn(html, baseUrl) {
  const out = [];
  const seen = new Set();
  for (const m of String(html || "").matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = attrOf(m[1], "href");
    if (!href) continue;
    let u;
    try { u = new URL(href, baseUrl); } catch { continue; }
    if (u.protocol !== "https:" && u.protocol !== "http:") continue;
    const url = u.origin + normalizePath(u.href);
    if (seen.has(url)) continue;
    seen.add(url);
    out.push({ url, text: cleanText(m[2]) });
  }
  return out;
}

export function candidateUrls({ input, links = [], sitemapUrls = [], limit = 40 }) {
  const seen = new Set([normalizePath(input.url).toLowerCase()]);
  const out = [];
  const add = (raw) => {
    if (!raw) return;
    let u;
    try { u = new URL(raw, input.url); } catch { return; }
    if (!isPageUrl(u.href, input.url)) return;
    const path = normalizePath(u.href);
    if (input.pathPrefix && !(path === input.pathPrefix || path.startsWith(input.pathPrefix + "/"))) return;
    const key = path.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(input.origin + path);
  };
  for (const link of links) add(link.url);
  for (const url of sitemapUrls) add(url);
  return out.slice(0, limit);
}

const GEN_REASONS = {
  en: {
    none: "no answer (CORS, DNS, TLS or a timeout)",
    login: "HTTP 401: the page asks for a login",
    botwall: "HTTP 403: a bot wall or a login refused the request",
    ratelimit: "HTTP 429: the site rate-limited the request",
    missing: "HTTP 404: the link points at a page that does not exist",
    loginRedirect: (path) => `redirected to ${path}, a login page`,
    noType: "no content type, so it is not a page",
    notHtml: (type) => `not HTML (${type})`,
  },
  de: {
    none: "keine Antwort (CORS, DNS, TLS oder Zeitüberschreitung)",
    login: "HTTP 401: Die Seite verlangt eine Anmeldung",
    botwall: "HTTP 403: Eine Bot-Sperre oder eine Anmeldung hat die Anfrage abgewiesen",
    ratelimit: "HTTP 429: Die Website hat die Anfrage gedrosselt",
    missing: "HTTP 404: Der Link zeigt auf eine Seite, die es nicht gibt",
    loginRedirect: (path) => `leitet auf ${path} weiter, eine Anmeldeseite`,
    noType: "kein Content-Type, also keine Seite",
    notHtml: (type) => `kein HTML (${type})`,
  },
};

export function skipReason(page, lang = "en") {
  const t = GEN_REASONS[lang] || GEN_REASONS.en;
  if (!page.status) return t.none;
  if (page.status === 401) return t.login;
  if (page.status === 403) return t.botwall;
  if (page.status === 429) return t.ratelimit;
  if (page.status === 404) return t.missing;
  if (page.status >= 400) return `HTTP ${page.status}`;
  if (page.type && !page.type.includes("html")) return t.notHtml(page.type.split(";")[0]);
  return `HTTP ${page.status}`;
}

function pageRecord(finalUrl, meta, fallbackTitle = "") {
  const note = trimNote(meta.description);
  const pathTitle = titleFromPath(finalUrl);
  return {
    url: finalUrl,
    path: normalizePath(finalUrl),
    title: meta.title || pathTitle || fallbackTitle,
    titleSource: meta.title ? meta.titleSource : pathTitle ? "URL path (the page has no title)" : "the domain (the home page has no title)",
    note: note.text,
    noteSource: meta.description ? meta.descriptionSource : "",
    cut: note.cut,
    status: 200,
  };
}

export function groupPages(pages, rootPath = "/") {
  const prefix = rootPath === "/" ? "" : String(rootPath).replace(/\/+$/, "");
  const byPath = new Map();
  for (const page of pages) if (!byPath.has(page.path.toLowerCase())) byPath.set(page.path.toLowerCase(), page);
  const loose = [];
  const order = [];
  const heads = new Map();
  for (const page of pages) {
    let rel = null;
    if (prefix) {
      if (page.path === prefix) continue;
      if (page.path.startsWith(prefix + "/")) rel = page.path.slice(prefix.length);
    } else rel = page.path;
    if (rel == null) { loose.push(page); continue; }
    const segments = rel.split("/").filter(Boolean);
    if (segments.length < 2) { loose.push(page); continue; }
    const headPath = `${prefix}/${segments[0]}`;
    const head = byPath.get(headPath.toLowerCase());
    if (!head) { loose.push(page); continue; }
    let group = heads.get(headPath.toLowerCase());
    if (!group) {
      group = { path: headPath, title: head.title || titleFromPath(headPath), head, pages: [] };
      heads.set(headPath.toLowerCase(), group);
      order.push(group);
    }
    group.pages.push(page);
  }
  const headPaths = new Set(order.map((g) => g.path.toLowerCase()));
  const listed = loose.filter((p) => !headPaths.has(p.path.toLowerCase()));
  const used = new Set(listed.map((p) => p.path.toLowerCase()));
  const sections = [];
  const byTitle = new Map();
  for (const group of order) {
    const entries = [group.head, ...group.pages].filter((p) => {
      const key = p.path.toLowerCase();
      if (used.has(key)) return false;
      used.add(key);
      return true;
    });
    if (!entries.length) continue;
    const title = group.title || titleFromPath(group.path);
    const same = byTitle.get(title.toLowerCase());
    if (same) { same.pages.push(...entries); continue; }
    const section = { title, path: group.path, pages: entries };
    byTitle.set(title.toLowerCase(), section);
    sections.push(section);
  }
  return { pages: listed, sections };
}

const mdTitle = (value) => cleanText(value).replace(/\[/g, "(").replace(/\]/g, ")");
const mdNote = (value) => cleanText(value).replace(/\s+/g, " ");

function linkLine(page) {
  const head = `- [${mdTitle(page.title)}](${page.url})`;
  return page.note ? `${head}: ${mdNote(page.note)}` : head;
}

export function generatedLine(at, count, origin = "") {
  const iso = new Date(at).toISOString();
  const where = origin ? ` by the free llms.txt generator at ${origin}${GEN_PATH}` : "";
  const pages = `${count} page${count === 1 ? "" : "s"}`;
  return `Generated ${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC from ${pages}${where}. A draft: no search engine or model has promised to read this file.`;
}

export function buildLlmsFile({ site, pages = [], groups = null, sitemapUrl = "", origin = "", at = new Date() }) {
  const list = groups || groupPages(pages, site && site.path ? site.path : "/");
  const lines = [`# ${mdTitle((site && site.title) || "Untitled site")}`, ""];
  if (site && site.summary) lines.push(`> ${mdNote(site.summary)}`, "");
  lines.push(generatedLine(at, pages.length, origin), "");
  if (list.pages.length) {
    lines.push("## Pages");
    for (const page of list.pages) lines.push(linkLine(page));
    lines.push("");
  }
  for (const section of list.sections) {
    lines.push(`## ${mdTitle(section.title)}`);
    for (const page of section.pages) lines.push(linkLine(page));
    lines.push("");
  }
  if (sitemapUrl) lines.push("## Optional", `- [Sitemap](${sitemapUrl}): every URL the site lists in its own sitemap`, "");
  return lines.join("\n").replace(/\n{3,}/g, "\n\n");
}

function normalizeFetched(res, wanted) {
  const status = Number(res && res.status) || 0;
  const type = String((res && res.headers && res.headers["content-type"]) || "").toLowerCase();
  return {
    url: wanted,
    finalUrl: (res && res.finalUrl) || wanted,
    status,
    type,
    text: (res && res.text) || "",
    ok: status >= 200 && status < 300 && (!type || type.includes("text/html")),
  };
}

// Build the file from one address. fetchPage(url) returns {status, headers,
// contentType, text, finalUrl} and is injected so tests need no network.
export async function buildFromSite({ url, origin = "", now = new Date(), fetchPage, maxPages = MAX_GEN_PAGES, lang = "en", homeHtml = "", sitemapText = "" }) {
  const input = siteInput(url);
  if (!input.ok) return { ok: false, input, error: input.error };
  const get = async (wanted) => normalizeFetched(await fetchPage(wanted), wanted);
  let root = await get(input.url);
  if (!root.ok && homeHtml) {
    root = { url: input.url, finalUrl: input.url, status: 200, type: "text/html", text: homeHtml, ok: true };
  }
  if (!root.ok) {
    const why = skipReason(root, lang);
    const error = lang === "de"
      ? `Die Startseite hat nicht mit HTML geantwortet: ${why}.`
      : `The home page did not answer with HTML: ${why}.`;
    return { ok: false, input, error, stage: root.status === 0 ? "blocked" : "home", pages: [], skipped: [{ url: input.url, status: root.status, reason: why }] };
  }
  const rootMeta = pageMeta(root.text, input.url);
  const summary = trimNote(rootMeta.description);
  const site = {
    host: input.host,
    origin: input.origin,
    root: input.url,
    path: input.path,
    title: rootMeta.title || titleFromPath(root.finalUrl) || input.host,
    titleSource: rootMeta.title ? rootMeta.titleSource : "URL path (the page has no title)",
    summary: summary.text,
    summarySource: rootMeta.description ? rootMeta.descriptionSource : "",
    summaryCut: summary.cut,
  };
  const sitemapUrl = input.origin + "/sitemap.xml";
  let sitemapPage = await get(sitemapUrl);
  if (sitemapPage.status !== 200 && sitemapText) sitemapPage = { status: 200, ok: false, text: sitemapText };
  const sitemapUrls = sitemapPage.status === 200 ? [...sitemapPage.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => cleanText(m[1])) : [];
  const sitemapUsed = sitemapPage.status === 200 && sitemapUrls.length > 0;
  const links = linksIn(root.text, root.finalUrl);
  const candidates = candidateUrls({ input, links, sitemapUrls });
  const queue = candidates.slice(0, Math.max(0, maxPages - 1));
  const pages = [pageRecord(input.url, rootMeta, input.host)];
  const skipped = [];
  const seenPaths = new Set(pages.map((p) => p.path.toLowerCase()));
  for (let i = 0; i < queue.length; i += 4) {
    const batch = queue.slice(i, i + 4);
    const answered = await Promise.all(batch.map(async (wanted) => ({ wanted, res: await get(wanted) })));
    for (const { wanted, res } of answered) {
      if (!res.ok) {
        skipped.push({ url: wanted, status: res.status, reason: skipReason(res, lang) });
        continue;
      }
      const path = normalizePath(res.finalUrl);
      if (seenPaths.has(path.toLowerCase())) continue;
      const meta = pageMeta(res.text, normalizePath(res.finalUrl) === normalizePath(wanted) ? wanted : res.finalUrl);
      const record = pageRecord(input.origin + path, meta);
      seenPaths.add(path.toLowerCase());
      pages.push(record);
    }
  }
  const groups = groupPages(pages, input.path);
  const file = buildLlmsFile({ site, pages: pages.filter((p) => p.path), groups, sitemapUrl: sitemapUsed ? sitemapUrl : "", origin, at: now });
  return { ok: true, input, site, pages, skipped, notFetched: candidates.length - queue.length, groups, file, sitemapUsed, sitemapUrl, at: now.toISOString() };
}

/* --------------------------------------------------------------- browser --- */

function normalizeTarget(raw) {
  let value = String(raw || "").trim();
  if (!value) return { ok: false, error: "Enter a domain, for example example.com." };
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = "https://" + value;
  let u;
  try { u = new URL(value); } catch { return { ok: false, error: "That does not look like a URL. Try example.com." }; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return { ok: false, error: "Only http and https addresses work." };
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!host || !host.includes(".")) return { ok: false, error: "Enter a full domain, for example example.com." };
  return {
    ok: true,
    domain: host,
    origin: u.origin,
    host,
    path: u.pathname || "/",
    pathPrefix: u.pathname && u.pathname !== "/" ? u.pathname.replace(/\/+$/, "") : "",
    url: u.origin + (u.pathname || "/"),
  };
}

async function fetchText(url, timeoutMs = 9000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { redirect: "follow", mode: "cors", cache: "no-store", signal: ctrl.signal });
    const text = await res.text();
    const headers = {};
    try { res.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; }); } catch { /* noop */ }
    return { status: res.status, ok: res.ok, text, headers, finalUrl: res.url || url, networkError: false };
  } catch (err) {
    return { status: 0, ok: false, text: "", headers: {}, finalUrl: url, networkError: true, error: err && err.name === "AbortError" ? "timeout" : "blocked" };
  } finally {
    clearTimeout(timer);
  }
}

function parseHeaderText(text) {
  const headers = {};
  for (const line of String(text || "").split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key) headers[key] = value;
  }
  return headers;
}

function pageErrorMessage(error) {
  if (!error) return "The check could not run.";
  return String(error.message || error);
}

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function clear(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }

function statusLabel(status) {
  return status === "pass" ? "Pass" : status === "warn" ? "Needs work" : status === "fail" ? "Fail" : String(status || "");
}

function renderFindings(list, findings) {
  for (const f of findings || []) {
    const li = el("li");
    li.appendChild(el("span", "mark " + (f.ok ? "ok" : "no"), f.ok ? "✓" : "✗"));
    const body = el("span");
    body.appendChild(el("strong", null, f.label));
    if (f.note) body.appendChild(document.createTextNode(" — " + f.note));
    if (!f.ok && f.fix) {
      body.appendChild(document.createElement("br"));
      body.appendChild(el("span", "fix", "Fix: " + f.fix));
    }
    li.appendChild(body);
    list.appendChild(li);
  }
}

function renderSingle(container, res, sourceNote) {
  clear(container);
  const card = el("div", "card check");
  const header = el("header");
  header.appendChild(el("h3", null, res.label || "Result"));
  header.appendChild(el("span", "badge " + res.status, statusLabel(res.status)));
  header.appendChild(el("span", "pts", `${res.score}/100`));
  card.appendChild(header);
  const bar = el("div", "scorebar");
  const num = el("div", "scorenum", String(res.score));
  num.appendChild(el("small", null, "/100"));
  bar.appendChild(num);
  card.appendChild(bar);
  const meter = el("div", "meter");
  const fill = el("i");
  fill.style.width = Math.max(0, Math.min(100, Number(res.score) || 0)) + "%";
  meter.appendChild(fill);
  card.appendChild(meter);
  if (res.summary) card.appendChild(el("p", null, res.summary));
  const ul = el("ul", "findings");
  renderFindings(ul, res.findings);
  if (ul.childNodes.length) card.appendChild(ul);
  if (res.fixes && res.fixes.length) {
    const fixes = el("ul", "plain");
    for (const fix of res.fixes) fixes.appendChild(el("li", null, fix));
    card.appendChild(el("h4", null, "What to fix"));
    card.appendChild(fixes);
  }
  if (sourceNote) card.appendChild(el("p", "small muted", sourceNote));
  container.appendChild(card);
}

function renderOverall(container, result, { mode, sourceNote }) {
  clear(container);
  const card = el("div", "card");
  const bar = el("div", "scorebar");
  const num = el("div", "scorenum", String(result.score));
  num.appendChild(el("small", null, "/100"));
  bar.appendChild(num);
  bar.appendChild(el("div", "grade " + (result.score >= 85 ? "pass" : result.score >= 55 ? "warn" : "fail"), result.grade));
  card.appendChild(bar);
  card.appendChild(el("p", "lead", mode === "readiness" ? plainVerdict(result) : `Grade ${result.grade}. ${result.counts.pass} pass, ${result.counts.warn} need work, ${result.counts.fail} fail.`));
  if (mode === "readiness") {
    const problems = topProblems(result, 3);
    if (problems.length) {
      card.appendChild(el("h3", null, "The three biggest problems"));
      const ol = el("ol");
      for (const p of problems) {
        const li = el("li");
        li.appendChild(el("strong", null, `${p.check}: ${p.label}. `));
        li.appendChild(document.createTextNode(p.fix));
        ol.appendChild(li);
      }
      card.appendChild(ol);
    }
  }
  card.appendChild(el("h3", null, mode === "readiness" ? "The five checks" : "The eleven checks"));
  if (mode === "readiness") {
    const ul = el("ul", "plain");
    for (const c of result.checks) {
      const li = el("li");
      li.appendChild(el("span", "badge " + c.status, statusLabel(c.status)));
      li.appendChild(document.createTextNode(" "));
      li.appendChild(el("strong", null, c.label + ": "));
      li.appendChild(document.createTextNode(c.summary));
      ul.appendChild(li);
    }
    card.appendChild(ul);
  } else {
    const ul = el("ul", "scorelist");
    for (const row of elevenRows(result)) {
      const li = el("li", "scorerow");
      const mark = row.group === "crawler" ? (row.status === "pass" ? "Allowed" : "Blocked") : statusLabel(row.status);
      li.appendChild(el("span", "badge " + row.status, mark));
      const main = el("span", "scorerow-main");
      main.appendChild(el("strong", null, row.label + " "));
      main.appendChild(el("span", "muted small", row.evidence));
      li.appendChild(main);
      li.appendChild(el("span", "scorerow-pts small muted", row.points));
      ul.appendChild(li);
    }
    card.appendChild(ul);
  }
  if (sourceNote) card.appendChild(el("p", "small muted", sourceNote));
  container.appendChild(card);
}

function renderCompare(container, a, b, sourceNote) {
  clear(container);
  const card = el("div", "card");
  card.appendChild(el("h3", null, `${a.domain || a.label || "Site A"} vs ${b.domain || b.label || "Site B"}`));
  card.appendChild(el("p", "small muted", sourceNote || ""));
  const table = el("table");
  const thead = el("thead");
  const hr = el("tr");
  for (const h of ["Check", a.domain || "A", b.domain || "B", "Better"]) hr.appendChild(el("th", null, h));
  thead.appendChild(hr);
  table.appendChild(thead);
  const tbody = el("tbody");
  const rows = compareRows(a, b);
  for (const row of rows) {
    const tr = el("tr");
    tr.appendChild(el("td", null, row.label));
    tr.appendChild(el("td", null, String(row.a)));
    tr.appendChild(el("td", null, String(row.b)));
    tr.appendChild(el("td", null, row.a === row.b ? "Tie" : row.a > row.b ? "A" : "B"));
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  card.appendChild(table);
  card.appendChild(el("p", null, `Total: ${a.domain || "A"} scores ${a.score}/100 (${a.grade || ""}); ${b.domain || "B"} scores ${b.score}/100 (${b.grade || ""}).`));
  container.appendChild(card);
}

function renderNotice(container, text, isError = true) {
  const div = el("div", "notice" + (isError ? " error" : ""), text);
  container.appendChild(div);
  return div;
}

/* Tool specs for the single-check pages. */
const SINGLE_SPECS = {
  "llms-txt-checker": {
    title: "llms.txt",
    fields: [
      { key: "llms", label: "Paste the contents of /llms.txt", placeholder: "# Your site\n\n> One line about the site\n\n## Pages\n- [Home](https://example.com/): ...", required: true },
      { key: "llmsFull", label: "Paste /llms-full.txt (optional)", placeholder: "Optional full text file", required: false },
    ],
    async fetchInputs(origin) {
      const [llms, llmsFull] = await Promise.all([fetchText(origin + "/llms.txt"), fetchText(origin + "/llms-full.txt")]);
      if (llms.networkError) return { blocked: ["/llms.txt"] };
      return { inputs: { llms: { status: llms.status, text: llms.text }, llmsFull: llmsFull.networkError ? { status: 0, text: "" } : { status: llmsFull.status, text: llmsFull.text } }, warnings: llmsFull.networkError ? ["/llms-full.txt could not be read from your browser."] : [] };
    },
    pasted(v) { return { inputs: { llms: { status: String(v.llms || "").trim() ? 200 : 0, text: v.llms || "" }, llmsFull: { status: String(v.llmsFull || "").trim() ? 200 : 0, text: v.llmsFull || "" } } }; },
    run(inputs) { return llmsCheck(inputs); },
  },
  "robots-ai-checker": {
    title: "AI crawler rules",
    fields: [{ key: "robots", label: "Paste your /robots.txt", placeholder: "User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nAllow: /\n\nSitemap: https://example.com/sitemap.xml", required: true }],
    async fetchInputs(origin) {
      const robots = await fetchText(origin + "/robots.txt");
      if (robots.networkError) return { blocked: ["/robots.txt"] };
      return { inputs: { robots: { status: robots.status, text: robots.text } }, warnings: [] };
    },
    pasted(v) { return { inputs: { robots: { status: String(v.robots || "").trim() ? 200 : 0, text: v.robots || "" } } }; },
    run(inputs) { return robotsCheck(inputs); },
  },
  "security-headers-grader": {
    title: "Security headers",
    fields: [
      { key: "headers", label: "Paste the response headers (one per line, Name: value)", placeholder: "strict-transport-security: max-age=31536000\ncontent-security-policy: default-src 'self'\nx-content-type-options: nosniff", required: true },
    ],
    async fetchInputs(origin) {
      const home = await fetchText(origin + "/");
      if (home.networkError) return { blocked: ["the home page"] };
      return { inputs: { home: { status: home.status, headers: home.headers, text: home.text } }, warnings: ["Your browser can only read response headers the site exposes to other origins. If a header is set but missing here, paste the response headers below."] };
    },
    pasted(v) {
      const headers = parseHeaderText(v.headers);
      return { inputs: { home: { status: Object.keys(headers).length ? 200 : 0, headers, text: "" } } };
    },
    run(inputs) { return headersCheck(inputs); },
  },
  "json-ld-checker": {
    title: "JSON-LD",
    fields: [{ key: "home", label: "Paste the page HTML, or one JSON-LD block", placeholder: "<script type=\"application/ld+json\">{\"@context\":\"https://schema.org\",\"@type\":\"Organization\",\"name\":\"...\",\"url\":\"...\"}</script>", required: true }],
    async fetchInputs(origin) {
      const home = await fetchText(origin + "/");
      if (home.networkError) return { blocked: ["the home page"] };
      return { inputs: { home: { status: home.status, text: home.text } }, warnings: [] };
    },
    pasted(v) {
      let text = String(v.home || "");
      const trimmed = text.trim();
      if (trimmed.startsWith("{") || trimmed.startsWith("[")) text = `<script type="application/ld+json">${trimmed}</script>`;
      return { inputs: { home: { status: 200, text } } };
    },
    run(inputs) { return jsonLdCheck(inputs); },
  },
  "sitemap-checker": {
    title: "XML sitemap",
    fields: [
      { key: "sitemap", label: "Paste /sitemap.xml", placeholder: "<?xml version=\"1.0\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n  <url><loc>https://example.com/</loc><lastmod>2026-12-01</lastmod></url>\n</urlset>", required: true },
      { key: "robots", label: "Paste /robots.txt (optional)", placeholder: "Sitemap: https://example.com/sitemap.xml", required: false },
    ],
    async fetchInputs(origin) {
      const [sitemap, robots] = await Promise.all([fetchText(origin + "/sitemap.xml"), fetchText(origin + "/robots.txt")]);
      if (sitemap.networkError) return { blocked: ["/sitemap.xml"] };
      return { inputs: { sitemap: { status: sitemap.status, text: sitemap.text }, robots: robots.networkError ? { status: 0, text: "" } : { status: robots.status, text: robots.text } }, warnings: robots.networkError ? ["/robots.txt could not be read from your browser; the Sitemap line check counts as missing."] : [] };
    },
    pasted(v) { return { inputs: { sitemap: { status: String(v.sitemap || "").trim() ? 200 : 0, text: v.sitemap || "" }, robots: { status: String(v.robots || "").trim() ? 200 : 0, text: v.robots || "" } } }; },
    run(inputs) { return sitemapCheck(inputs); },
  },
  "ai-readability-checker": {
    title: "What AI reads",
    fields: [{ key: "home", label: "Paste the page HTML", placeholder: "<html lang=\"en\"><head><title>...</title></head><body><main>...</main></body></html>", required: true }],
    async fetchInputs(origin) {
      const home = await fetchText(origin + "/");
      if (home.networkError) return { blocked: ["the home page"] };
      return { inputs: { home: { status: home.status, text: home.text } }, warnings: [] };
    },
    pasted(v) { return { inputs: { home: { status: 200, text: v.home || "" } } }; },
    run(inputs) { return readableCheck(inputs); },
  },
  "chatgpt-visibility-checker": {
    title: "ChatGPT access",
    fields: [
      { key: "home", label: "Paste the home page HTML", placeholder: "<html>...</html>", required: true },
      { key: "robots", label: "Paste /robots.txt", placeholder: "User-agent: GPTBot\nAllow: /", required: true },
      { key: "llms", label: "Paste /llms.txt (optional)", placeholder: "# Your site ...", required: false },
    ],
    async fetchInputs(origin) {
      const [home, robots, llms] = await Promise.all([fetchText(origin + "/"), fetchText(origin + "/robots.txt"), fetchText(origin + "/llms.txt")]);
      if (home.networkError) return { blocked: ["the home page"] };
      if (robots.networkError) return { blocked: ["/robots.txt"] };
      return { inputs: { home: { status: home.status, text: home.text }, robots: { status: robots.status, text: robots.text }, llms: llms.networkError ? { status: 0, text: "" } : { status: llms.status, text: llms.text } }, warnings: llms.networkError ? ["/llms.txt could not be read from your browser; that check counts as missing."] : [] };
    },
    pasted(v) { return { inputs: { home: { status: 200, text: v.home || "" }, robots: { status: String(v.robots || "").trim() ? 200 : 0, text: v.robots || "" }, llms: { status: String(v.llms || "").trim() ? 200 : 0, text: v.llms || "" } } }; },
    run(inputs) { return chatgptCheck(inputs); },
  },
  "ai-sitemap-schema-checker": {
    title: "Sitemap and schema",
    fields: [
      { key: "sitemap", label: "Paste /sitemap.xml", placeholder: "<?xml ...><urlset>...</urlset>", required: true },
      { key: "robots", label: "Paste /robots.txt", placeholder: "Sitemap: https://example.com/sitemap.xml", required: true },
      { key: "home", label: "Paste the home page HTML", placeholder: "<html>...</html>", required: true },
    ],
    async fetchInputs(origin) {
      const [sitemap, robots, home] = await Promise.all([fetchText(origin + "/sitemap.xml"), fetchText(origin + "/robots.txt"), fetchText(origin + "/")]);
      if (home.networkError) return { blocked: ["the home page"] };
      if (sitemap.networkError) return { blocked: ["/sitemap.xml"] };
      if (robots.networkError) return { blocked: ["/robots.txt"] };
      return { inputs: { sitemap: { status: sitemap.status, text: sitemap.text }, robots: { status: robots.status, text: robots.text }, home: { status: home.status, text: home.text } }, warnings: [] };
    },
    pasted(v) { return { inputs: { sitemap: { status: String(v.sitemap || "").trim() ? 200 : 0, text: v.sitemap || "" }, robots: { status: String(v.robots || "").trim() ? 200 : 0, text: v.robots || "" }, home: { status: 200, text: v.home || "" } } }; },
    run(inputs) { return filesCheck(inputs); },
  },
  "ai-agent-task-checker": {
    title: "Agent tasks",
    fields: [
      { key: "home", label: "Paste the home page HTML", placeholder: "<html>...</html>", required: true },
      { key: "llms", label: "Paste /llms.txt (optional)", placeholder: "# Your site ...", required: false },
    ],
    async fetchInputs(origin) {
      const [home, llms] = await Promise.all([fetchText(origin + "/"), fetchText(origin + "/llms.txt")]);
      if (home.networkError) return { blocked: ["the home page"] };
      return { inputs: { home: { status: home.status, text: home.text }, llms: llms.networkError ? { status: 0, text: "" } : { status: llms.status, text: llms.text } }, warnings: llms.networkError ? ["/llms.txt could not be read from your browser; that check counts as missing."] : [] };
    },
    pasted(v) { return { inputs: { home: { status: 200, text: v.home || "" }, llms: { status: String(v.llms || "").trim() ? 200 : 0, text: v.llms || "" } } }; },
    run(inputs) { return tasksCheck(inputs); },
  },
};

const OVERALL_SPECS = {
  "ai-readiness-check": {
    mode: "readiness",
    fields: [
      { key: "home", label: "Paste the home page HTML", placeholder: "<html>...</html>", required: true },
      { key: "robots", label: "Paste /robots.txt", placeholder: "User-agent: *", required: false },
      { key: "llms", label: "Paste /llms.txt", placeholder: "# Your site ...", required: false },
      { key: "sitemap", label: "Paste /sitemap.xml", placeholder: "<urlset>...</urlset>", required: false },
      { key: "headers", label: "Paste the response headers (optional, one per line Name: value)", placeholder: "strict-transport-security: max-age=31536000", required: false },
    ],
    async fetchInputs(origin) {
      const [home, robots, llms, sitemap] = await Promise.all([fetchText(origin + "/"), fetchText(origin + "/robots.txt"), fetchText(origin + "/llms.txt"), fetchText(origin + "/sitemap.xml")]);
      const blocked = [];
      if (home.networkError) blocked.push("the home page");
      if (robots.networkError) blocked.push("/robots.txt");
      if (llms.networkError) blocked.push("/llms.txt");
      if (sitemap.networkError) blocked.push("/sitemap.xml");
      if (blocked.length) return { blocked };
      return { inputs: { home: { status: home.status, headers: home.headers, text: home.text }, robots: { status: robots.status, text: robots.text }, llms: { status: llms.status, text: llms.text }, sitemap: { status: sitemap.status, text: sitemap.text } }, warnings: [] };
    },
    pasted(v) {
      const has = (k) => String(v[k] || "").trim().length > 0;
      return { inputs: { home: { status: has("home") ? 200 : 0, headers: parseHeaderText(v.headers), text: v.home || "" }, robots: { status: has("robots") ? 200 : 0, text: v.robots || "" }, llms: { status: has("llms") ? 200 : 0, text: v.llms || "" }, sitemap: { status: has("sitemap") ? 200 : 0, text: v.sitemap || "" } } };
    },
  },
  score: {
    mode: "score",
    fields: [
      { key: "home", label: "Paste the home page HTML", placeholder: "<html>...</html>", required: true },
      { key: "robots", label: "Paste /robots.txt", placeholder: "User-agent: *", required: false },
      { key: "llms", label: "Paste /llms.txt", placeholder: "# Your site ...", required: false },
      { key: "sitemap", label: "Paste /sitemap.xml", placeholder: "<urlset>...</urlset>", required: false },
      { key: "headers", label: "Paste the response headers (optional, one per line Name: value)", placeholder: "strict-transport-security: max-age=31536000", required: false },
    ],
    async fetchInputs(origin) {
      const [home, robots, llms, sitemap] = await Promise.all([fetchText(origin + "/"), fetchText(origin + "/robots.txt"), fetchText(origin + "/llms.txt"), fetchText(origin + "/sitemap.xml")]);
      const blocked = [];
      if (home.networkError) blocked.push("the home page");
      if (robots.networkError) blocked.push("/robots.txt");
      if (llms.networkError) blocked.push("/llms.txt");
      if (sitemap.networkError) blocked.push("/sitemap.xml");
      if (blocked.length) return { blocked };
      return { inputs: { home: { status: home.status, headers: home.headers, text: home.text }, robots: { status: robots.status, text: robots.text }, llms: { status: llms.status, text: llms.text }, sitemap: { status: sitemap.status, text: sitemap.text } }, warnings: [] };
    },
    pasted(v) {
      const has = (k) => String(v[k] || "").trim().length > 0;
      return { inputs: { home: { status: has("home") ? 200 : 0, headers: parseHeaderText(v.headers), text: v.home || "" }, robots: { status: has("robots") ? 200 : 0, text: v.robots || "" }, llms: { status: has("llms") ? 200 : 0, text: v.llms || "" }, sitemap: { status: has("sitemap") ? 200 : 0, text: v.sitemap || "" } } };
    },
  },
};

function wireSingle(form, id, resultBox, extraBox) {
  const spec = SINGLE_SPECS[id];
  const input = form.querySelector("#url");
  const button = form.querySelector("button[type=submit]");
  let fallback = null;

  function showFallback(open) {
    if (!extraBox) return;
    if (!fallback) {
      fallback = el("details", "tr-fallback card");
      fallback.open = !!open;
      fallback.appendChild(el("summary", null, "Or paste the file instead"));
      fallback.appendChild(el("p", "small muted", "Use this when a site blocks cross-origin reads from your browser. The same check runs on the text you paste, in this page."));
      const fields = {};
      for (const f of spec.fields) {
        const label = el("label", "policyfield", f.label);
        const ta = el("textarea");
        ta.rows = 5;
        ta.placeholder = f.placeholder || "";
        ta.spellcheck = false;
        label.appendChild(ta);
        fallback.appendChild(label);
        fields[f.key] = { ta, required: f.required };
      }
      const btn = el("button", "btn small", "Check the pasted text");
      btn.type = "button";
      btn.addEventListener("click", () => {
        const values = {};
        for (const [k, f] of Object.entries(fields)) values[k] = f.ta.value;
        const missing = Object.entries(fields).filter(([, f]) => f.required && !String(f.ta.value || "").trim());
        clear(resultBox);
        if (missing.length) {
          renderNotice(resultBox, "Paste the required file first.", true);
          return;
        }
        try {
          const payload = spec.pasted(values);
          const res = spec.run(payload.inputs);
          renderSingle(resultBox, res, "Checked in your browser from the text you pasted.");
        } catch (err) {
          renderNotice(resultBox, "The check could not run: " + pageErrorMessage(err), true);
        }
      });
      fallback.appendChild(el("p", null)).appendChild(btn);
      extraBox.appendChild(fallback);
    } else if (open) {
      fallback.open = true;
    }
  }

  async function run(raw, { auto = false } = {}) {
    const parsed = normalizeTarget(raw);
    if (!parsed.ok) {
      clear(resultBox);
      renderNotice(resultBox, parsed.error, true);
      return;
    }
    if (button) button.disabled = true;
    clear(resultBox);
    resultBox.appendChild(el("p", "muted", "Checking " + parsed.domain + " in your browser …"));
    try {
      if (!auto) history.replaceState(null, "", "?url=" + encodeURIComponent(parsed.origin));
      const fetched = await spec.fetchInputs(parsed.origin);
      if (fetched.blocked && fetched.blocked.length) {
        clear(resultBox);
        renderNotice(resultBox, `Your browser could not read ${fetched.blocked.join(", ")} from ${parsed.domain}. The site blocks cross-origin reads (CORS) or did not answer. Nothing is guessed: paste the file below to run the same check on the text.`, true);
        showFallback(true);
        return;
      }
      const inputs = { ...fetched.inputs, domain: parsed.domain };
      const res = spec.run(inputs);
      renderSingle(resultBox, res, "Checked in your browser from the live site. No result is stored on our side.");
      if (fetched.warnings && fetched.warnings.length) {
        renderNotice(resultBox, fetched.warnings.join(" "), false);
      }
      showFallback(false);
    } catch (err) {
      clear(resultBox);
      renderNotice(resultBox, "The check could not run: " + pageErrorMessage(err) + " Paste the file below to try again.", true);
      showFallback(true);
    } finally {
      if (button) button.disabled = false;
    }
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    run(input ? input.value : "");
  });
  showFallback(false);
  const params = new URLSearchParams(location.search);
  const initial = params.get("url");
  if (initial && input) {
    input.value = initial;
    run(initial, { auto: true });
  }
}

function wireOverall(form, id, resultBox, extraBox) {
  const spec = OVERALL_SPECS[id];
  const input = form.querySelector("#url");
  const button = form.querySelector("button[type=submit]");
  let fallback = null;

  function showFallback(open) {
    if (!extraBox) return;
    if (!fallback) {
      fallback = el("details", "tr-fallback card");
      fallback.open = !!open;
      fallback.appendChild(el("summary", null, "Or paste the files instead"));
      fallback.appendChild(el("p", "small muted", "Use this when a site blocks cross-origin reads from your browser. Paste what you have; files left empty count as missing. The same five checks run in this page."));
      const fields = {};
      for (const f of spec.fields) {
        const label = el("label", "policyfield", f.label);
        const ta = el("textarea");
        ta.rows = 4;
        ta.placeholder = f.placeholder || "";
        ta.spellcheck = false;
        label.appendChild(ta);
        fallback.appendChild(label);
        fields[f.key] = { ta, required: f.required };
      }
      const btn = el("button", "btn small", "Run the checks on the pasted text");
      btn.type = "button";
      btn.addEventListener("click", () => {
        const values = {};
        for (const [k, f] of Object.entries(fields)) values[k] = f.ta.value;
        const missing = Object.entries(fields).filter(([, f]) => f.required && !String(f.ta.value || "").trim());
        clear(resultBox);
        if (missing.length) {
          renderNotice(resultBox, "Paste the home page HTML first.", true);
          return;
        }
        try {
          const payload = spec.pasted(values);
          const res = runChecks({ ...payload.inputs, domain: "The pasted site" });
          renderOverall(resultBox, res, { mode: spec.mode, sourceNote: "Checked in your browser from the text you pasted. Files left empty count as missing." });
        } catch (err) {
          renderNotice(resultBox, "The checks could not run: " + pageErrorMessage(err), true);
        }
      });
      fallback.appendChild(el("p", null)).appendChild(btn);
      extraBox.appendChild(fallback);
    } else if (open) {
      fallback.open = true;
    }
  }

  async function run(raw, { auto = false } = {}) {
    const parsed = normalizeTarget(raw);
    if (!parsed.ok) {
      clear(resultBox);
      renderNotice(resultBox, parsed.error, true);
      return;
    }
    if (button) button.disabled = true;
    clear(resultBox);
    resultBox.appendChild(el("p", "muted", "Checking " + parsed.domain + " in your browser …"));
    try {
      if (!auto) history.replaceState(null, "", "?url=" + encodeURIComponent(parsed.origin));
      const fetched = await spec.fetchInputs(parsed.origin);
      if (fetched.blocked && fetched.blocked.length) {
        clear(resultBox);
        renderNotice(resultBox, `Your browser could not read ${fetched.blocked.join(", ")} from ${parsed.domain}. The site blocks cross-origin reads (CORS) or did not answer. Nothing is guessed: paste the files below to run the same checks on the text.`, true);
        showFallback(true);
        return;
      }
      const res = runChecks({ ...fetched.inputs, domain: parsed.domain });
      renderOverall(resultBox, res, { mode: spec.mode, sourceNote: "Checked in your browser from the live site. No result is stored on our side." });
      showFallback(false);
    } catch (err) {
      clear(resultBox);
      renderNotice(resultBox, "The checks could not run: " + pageErrorMessage(err) + " Paste the files below to try again.", true);
      showFallback(true);
    } finally {
      if (button) button.disabled = false;
    }
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    run(input ? input.value : "");
  });
  showFallback(false);
  const params = new URLSearchParams(location.search);
  const initial = params.get("url");
  if (initial && input) {
    input.value = initial;
    run(initial, { auto: true });
  }
}

async function loadPrecomputed() {
  try {
    const res = await fetch("../../data/check/index.json", { cache: "no-store" });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.results) ? data.results : [];
  } catch { return []; }
}

function precomputedToResult(r) {
  return {
    url: r.url,
    domain: (() => { try { return new URL(r.url).hostname.replace(/^www\./, ""); } catch { return r.url; } })(),
    score: Number(r.score) || 0,
    grade: r.grade || letterGrade(Number(r.score) || 0),
    checks: (r.checks || []).map((c) => ({ id: c.id, label: c.name || c.id, status: c.status, score: c.status === "pass" ? 100 : c.status === "warn" ? 50 : 0, summary: c.detail || "" })),
    checkedAt: r.checkedAt,
    words: 0,
  };
}

function wireCompare(form, resultBox, extraBox) {
  const inA = form.querySelector("#url");
  const inB = form.querySelector("#url2");
  const button = form.querySelector("button[type=submit]");
  let indexCache = null;
  let fallback = null;

  function pastedSide(v) {
    const has = (k) => String(v[k] || "").trim().length > 0;
    const inputs = {
      domain: String(v.domain || "").trim() || "Pasted site",
      home: { status: has("home") ? 200 : 0, headers: parseHeaderText(v.headers), text: v.home || "" },
      robots: { status: has("robots") ? 200 : 0, text: v.robots || "" },
      llms: { status: has("llms") ? 200 : 0, text: v.llms || "" },
      sitemap: { status: has("sitemap") ? 200 : 0, text: v.sitemap || "" },
    };
    const result = runChecks(inputs);
    result.words = readPage(inputs.home.text, {}).words;
    return result;
  }

  function showFallback(open) {
    if (!extraBox) return;
    if (!fallback) {
      fallback = el("details", "tr-fallback card");
      fallback.open = !!open;
      fallback.appendChild(el("summary", null, "Or paste the page HTML for both sites instead"));
      fallback.appendChild(el("p", "small muted", "Use this when both sites block cross-origin reads (CORS). Paste the home page HTML of each site; robots.txt, llms.txt, sitemap.xml and response headers are optional. Files left empty count as missing. The same checks run in this page."));
      const fields = {};
      for (const [side, name] of [["a", "A"], ["b", "B"]]) {
        const block = el("div");
        block.appendChild(el("h4", null, "Site " + name));
        for (const [key, label, required] of [
          ["home", "Home page HTML", true],
          ["robots", "/robots.txt (optional)", false],
          ["llms", "/llms.txt (optional)", false],
          ["sitemap", "/sitemap.xml (optional)", false],
          ["headers", "Response headers (optional, Name: value per line)", false],
        ]) {
          const lab = el("label", "policyfield", label);
          const ta = el("textarea");
          ta.rows = key === "home" ? 5 : 3;
          ta.spellcheck = false;
          ta.placeholder = key === "headers" ? "strict-transport-security: max-age=31536000" : key === "home" ? "<html>...</html>" : "";
          lab.appendChild(ta);
          block.appendChild(lab);
          fields[side + ":" + key] = { ta, required, side, key };
        }
        fallback.appendChild(block);
      }
      const btn = el("button", "btn small", "Compare the pasted sites");
      btn.type = "button";
      btn.addEventListener("click", () => {
        const vals = { a: {}, b: {} };
        for (const [id, f] of Object.entries(fields)) vals[f.side][f.key] = f.ta.value;
        clear(resultBox);
        if (!String(vals.a.home || "").trim() || !String(vals.b.home || "").trim()) {
          renderNotice(resultBox, "Paste the home page HTML for both sites first.", true);
          return;
        }
        try {
          const ra = pastedSide({ ...vals.a, domain: inA ? inA.value : "Site A" });
          const rb = pastedSide({ ...vals.b, domain: inB ? inB.value : "Site B" });
          renderCompare(resultBox, { ...ra, domain: ra.domain }, { ...rb, domain: rb.domain }, "Compared in your browser from the text you pasted. Files left empty count as missing.");
        } catch (err) {
          renderNotice(resultBox, "The comparison could not run: " + pageErrorMessage(err), true);
        }
      });
      fallback.appendChild(el("p", null)).appendChild(btn);
      extraBox.appendChild(fallback);
    } else if (open) fallback.open = true;
  }

  function fillSuggestions(index) {
    if (!inA || document.getElementById("tr-domain-list")) return;
    const dl = document.createElement("datalist");
    dl.id = "tr-domain-list";
    for (const r of index) {
      try {
        const u = new URL(r.url);
        const opt = document.createElement("option");
        opt.value = u.hostname + (u.pathname && u.pathname !== "/" ? u.pathname : "");
        dl.appendChild(opt);
      } catch { /* skip */ }
    }
    document.body.appendChild(dl);
    inA.setAttribute("list", "tr-domain-list");
    if (inB) inB.setAttribute("list", "tr-domain-list");
  }

  async function fetchSide(parsed) {
    const [home, robots, llms, sitemap] = await Promise.all([fetchText(parsed.origin + "/"), fetchText(parsed.origin + "/robots.txt"), fetchText(parsed.origin + "/llms.txt"), fetchText(parsed.origin + "/sitemap.xml")]);
    if (home.networkError || robots.networkError || llms.networkError || sitemap.networkError) return null;
    const inputs = {
      domain: parsed.domain,
      home: { status: home.status, headers: home.headers, text: home.text },
      robots: { status: robots.status, text: robots.text },
      llms: { status: llms.status, text: llms.text },
      sitemap: { status: sitemap.status, text: sitemap.text },
    };
    const result = runChecks(inputs);
    result.words = readPage(home.text).words;
    return result;
  }

  async function run() {
    const a = normalizeTarget(inA ? inA.value : "");
    const b = normalizeTarget(inB ? inB.value : "");
    clear(resultBox);
    if (!a.ok || !b.ok) {
      renderNotice(resultBox, !a.ok ? a.error : b.error, true);
      return;
    }
    if (button) button.disabled = true;
    resultBox.appendChild(el("p", "muted", "Comparing " + a.domain + " and " + b.domain + " in your browser …"));
    try {
      history.replaceState(null, "", `?url=${encodeURIComponent(a.origin)}&url2=${encodeURIComponent(b.origin)}`);
      const [ra, rb] = await Promise.all([fetchSide(a), fetchSide(b)]);
      if (ra && rb) {
        renderCompare(resultBox, { ...ra, domain: a.domain }, { ...rb, domain: b.domain }, "Both sites were read in your browser from the live files. Nothing is stored on our side.");
        showFallback(false);
        return;
      }
      if (!indexCache) indexCache = await loadPrecomputed();
      fillSuggestions(indexCache);
      const find = (d) => indexCache.find((r) => {
        try { return new URL(r.url).hostname.replace(/^www\./, "").toLowerCase() === d.host; } catch { return false; }
      });
      const pa = find(a);
      const pb = find(b);
      if (pa && pb) {
        renderCompare(resultBox, precomputedToResult(pa), precomputedToResult(pb), `Your browser could not read both live sites (CORS). These two come from the daily precomputed index, checked at ${pa.checkedAt} and ${pb.checkedAt}.`);
        showFallback(false);
        return;
      }
      const options = indexCache.map((r) => { try { return new URL(r.url).hostname + new URL(r.url).pathname; } catch { return ""; } }).filter(Boolean).slice(0, 8).join(", ");
      clear(resultBox);
      renderNotice(resultBox, `Your browser could not read both sites from the live web (the sites block cross-origin reads or one did not answer). Nothing is guessed. The daily precomputed list has measured results for: ${options || "no domains yet"}. Paste the page HTML of both sites below to run the same checks.`, true);
      showFallback(true);
    } catch (err) {
      clear(resultBox);
      renderNotice(resultBox, "The comparison could not run: " + pageErrorMessage(err) + " Paste the page HTML of both sites below.", true);
      showFallback(true);
    } finally {
      if (button) button.disabled = false;
    }
  }

  form.addEventListener("submit", (e) => { e.preventDefault(); run(); });
  showFallback(false);
  loadPrecomputed().then((index) => { indexCache = index; fillSuggestions(index); });
  const params = new URLSearchParams(location.search);
  if (params.get("url") && inA) inA.value = params.get("url");
  if (params.get("url2") && inB) inB.value = params.get("url2");
  if (params.get("url") && params.get("url2")) run();
}

function wirePolicy(form) {
  const boxes = [...form.querySelectorAll('input[name="a"]')];
  const search = form.querySelector('input[name="search"]');
  const sitemapInput = form.querySelector('input[name="sitemap"]');
  const nameInput = form.querySelector('input[name="name"]');
  const robotsBox = document.getElementById("robots-out");
  const llmsBox = document.getElementById("llms-out");
  if (!robotsBox || !llmsBox) return;

  // Match the documented defaults on the server: four search crawlers ticked,
  // search visibility on. Every box is editable.
  for (const box of boxes) {
    box.disabled = false;
    box.checked = POLICY_DEFAULTS.agents.includes(box.value);
  }
  if (search) search.checked = POLICY_DEFAULTS.keepSearch;
  if (sitemapInput) sitemapInput.value = "";
  if (nameInput) nameInput.value = "";

  const origin = location.origin + location.pathname.replace(/\/$/, "").replace(/\/tools\/ai-crawler-policy-generator$/, "");
  function update() {
    const agents = boxes.filter((b) => b.checked).map((b) => b.value);
    const keepSearch = !!(search && search.checked);
    const rawSitemap = sitemapInput ? sitemapInput.value.trim() : "";
    const sitemap = cleanSitemap(rawSitemap);
    const input = { agents, keepSearch, sitemap, name: cleanName(nameInput ? nameInput.value : "") };
    const out = policyOutput(input, origin);
    const robotsCode = robotsBox.querySelector("code") || robotsBox;
    const llmsCode = llmsBox.querySelector("code") || llmsBox;
    robotsCode.textContent = out.robots;
    llmsCode.textContent = out.llms;
    const summary = robotsBox.previousElementSibling;
    if (summary && summary.classList.contains("small")) {
      summary.textContent = `${out.allowed} allowed, ${out.blocked} blocked.${rawSitemap && !sitemap ? " The sitemap address must be a full http:// or https:// address, so the file has no Sitemap: line." : ""} Paste it into the robots.txt you already have, keep the lines that close private paths, and keep one Sitemap: line.`;
    }
    // Update the explanation table under "What the file says".
    const heads = [...document.querySelectorAll("h2")];
    const heading = heads.find((h) => /what the file says/i.test(h.textContent || ""));
    const card = heading && heading.nextElementSibling;
    const tbody = card && card.querySelector("tbody");
    if (tbody) {
      clear(tbody);
      for (const row of out.rows) {
        const tr = el("tr");
        tr.appendChild(el("td", null, row.bot));
        tr.appendChild(el("td", "small muted", `${row.vendor}, ${row.purpose}`));
        tr.appendChild(el("td", null, row.allowed ? "Allowed" : "Blocked"));
        tr.appendChild(el("td", "small muted", row.why));
        tbody.appendChild(tr);
      }
    }
  }
  form.addEventListener("input", update);
  form.addEventListener("change", update);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    update();
    const first = document.getElementById("robots-out");
    if (first && first.scrollIntoView) first.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  update();
}

function wireGenerator(form, resultBox, extraBox, { lang = "en", pathPrefixDepth = 1 } = {}) {
  const input = form.querySelector("#url");
  const button = form.querySelector("button[type=submit]");
  const isDe = lang === "de";
  let fallback = null;
  let evidenceBox = null;

  async function fetchPage(url) {
    const r = await fetchText(url, 9000);
    if (r.networkError) throw new Error(isDe ? "CORS oder keine Antwort" : "CORS or no answer");
    return { status: r.status, headers: { "content-type": r.headers["content-type"] || "" }, text: r.text, finalUrl: r.finalUrl };
  }

  function renderBuilt(res) {
    clear(resultBox);
    const card = el("div", "card");
    card.appendChild(el("h3", null, isDe ? `llms.txt für ${res.site.host}` : `llms.txt for ${res.site.host}`));
    const pre = el("pre");
    const code = el("code");
    code.textContent = res.file;
    pre.appendChild(code);
    card.appendChild(pre);
    const copy = el("button", "btn small", isDe ? "Datei kopieren" : "Copy the file");
    copy.type = "button";
    copy.addEventListener("click", async () => {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(res.file);
          copy.textContent = isDe ? "Kopiert" : "Copied";
        } else {
          const range = document.createRange();
          range.selectNodeContents(code);
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
          copy.textContent = isDe ? "Strg+C drücken" : "Press Ctrl+C";
        }
      } catch {
        copy.textContent = isDe ? "Strg+C drücken" : "Press Ctrl+C";
      }
      setTimeout(() => { copy.textContent = isDe ? "Datei kopieren" : "Copy the file"; }, 1800);
    });
    card.appendChild(el("p", null)).appendChild(copy);
    card.appendChild(el("p", "muted small", isDe
      ? `Gebaut aus ${res.pages.length} Seite(n). ${res.skipped.length} Seite(n) übersprungen. Titel und Beschreibung stammen aus den Seiten selbst.`
      : `Built from ${res.pages.length} page(s). ${res.skipped.length} skipped. Titles and descriptions come from the pages themselves; nothing is invented.`));
    if (res.skipped.length) {
      const ul = el("ul", "plain");
      for (const s of res.skipped.slice(0, 12)) {
        const li = el("li");
        li.appendChild(el("span", "small muted", s.url + " — " + s.reason));
        ul.appendChild(li);
      }
      card.appendChild(el("h4", null, isDe ? "Übersprungen, nicht in der Datei" : "Skipped, not in the file"));
      card.appendChild(ul);
    }
    if (res.notFetched) card.appendChild(el("p", "small muted", isDe ? `${res.notFetched} weitere(r) Link(s) wurden wegen des Limits von zwölf Seiten nicht geladen.` : `${res.notFetched} more link(s) were not fetched because of the twelve-page limit.`));
    resultBox.appendChild(card);

    // Evidence: where each title and description came from.
    if (extraBox) {
      if (!evidenceBox) {
        evidenceBox = el("details", "tr-fallback card");
        evidenceBox.appendChild(el("summary", null, isDe ? "Quellen je Seite" : "Where each line came from"));
        extraBox.appendChild(evidenceBox);
      }
      const old = evidenceBox.querySelector("table");
      if (old) old.remove();
      const table = el("table");
      const thead = el("thead");
      const tr = el("tr");
      for (const h of (isDe ? ["Seite", "Titel aus", "Beschreibung aus"] : ["Page", "Title from", "Description from"])) tr.appendChild(el("th", null, h));
      thead.appendChild(tr);
      table.appendChild(thead);
      const tbody = el("tbody");
      for (const p of res.pages) {
        const row = el("tr");
        row.appendChild(el("td", null, p.path));
        row.appendChild(el("td", "small muted", p.titleSource || "—"));
        row.appendChild(el("td", "small muted", p.noteSource || "—"));
        tbody.appendChild(row);
      }
      table.appendChild(tbody);
      evidenceBox.appendChild(table);
    }
  }

  function showFallback(open) {
    if (!extraBox) return;
    if (!fallback) {
      fallback = el("details", "tr-fallback card");
      fallback.open = !!open;
      fallback.appendChild(el("summary", null, isDe ? "Oder Seiten-HTML einfügen" : "Or paste your page HTML instead"));
      fallback.appendChild(el("p", "small muted", isDe
        ? "Nutzen Sie das, wenn die Website das Lesen aus dem Browser blockiert (CORS). Der Generator baut die Datei aus dem eingefügten HTML Ihrer Startseite. Weitere Seiten werden nur aufgenommen, wenn der Browser sie lesen kann; sonst werden sie oben als übersprungen genannt."
        : "Use this when the site blocks cross-origin reads (CORS). The generator builds the file from the pasted home page HTML. Other pages are included only when your browser can read them; the rest are named as skipped above."));
      const homeLabel = el("label", "policyfield", isDe ? "HTML der Startseite" : "Home page HTML");
      const homeTa = el("textarea");
      homeTa.rows = 8;
      homeTa.spellcheck = false;
      homeTa.placeholder = "<!doctype html>...";
      homeLabel.appendChild(homeTa);
      fallback.appendChild(homeLabel);
      const smLabel = el("label", "policyfield", isDe ? "sitemap.xml (optional)" : "/sitemap.xml (optional)");
      const smTa = el("textarea");
      smTa.rows = 4;
      smTa.spellcheck = false;
      smTa.placeholder = "<urlset>...</urlset>";
      smLabel.appendChild(smTa);
      fallback.appendChild(smLabel);
      const btn = el("button", "btn small", isDe ? "Datei aus dem HTML bauen" : "Build the file from the pasted HTML");
      btn.type = "button";
      btn.addEventListener("click", async () => {
        const raw = input ? input.value : "";
        clear(resultBox);
        if (!String(homeTa.value || "").trim()) {
          renderNotice(resultBox, isDe ? "Fügen Sie zuerst das HTML der Startseite ein." : "Paste the home page HTML first.", true);
          return;
        }
        try {
          const res = await buildFromSite({ url: raw, now: new Date(), fetchPage: async (u) => { try { return await fetchPage(u); } catch { return { status: 0, headers: {}, text: "", finalUrl: u }; } }, lang, homeHtml: homeTa.value, sitemapText: smTa.value });
          if (!res.ok) {
            clear(resultBox);
            renderNotice(resultBox, res.error || "The generator could not build the file.", true);
            return;
          }
          renderBuilt(res);
        } catch (err) {
          clear(resultBox);
          renderNotice(resultBox, (isDe ? "Der Generator konnte die Datei nicht bauen: " : "The generator could not build the file: ") + pageErrorMessage(err), true);
        }
      });
      fallback.appendChild(el("p", null)).appendChild(btn);
      extraBox.appendChild(fallback);
    } else if (open) fallback.open = true;
  }

  async function run(raw, { auto = false } = {}) {
    clear(resultBox);
    const parsed = siteInput(raw);
    if (!parsed.ok) {
      renderNotice(resultBox, parsed.error, true);
      return;
    }
    if (button) button.disabled = true;
    resultBox.appendChild(el("p", "muted", isDe ? "Baue die Datei in Ihrem Browser …" : "Building the file in your browser …"));
    try {
      if (!auto) history.replaceState(null, "", "?url=" + encodeURIComponent(parsed.url));
      const res = await buildFromSite({ url: raw, now: new Date(), fetchPage, lang });
      if (!res.ok) {
        clear(resultBox);
        if (res.stage === "blocked" || res.stage === "home") {
          renderNotice(resultBox, isDe
            ? `${res.error} Ihr Browser konnte die Startseite nicht lesen (CORS) oder die Seite hat nicht geantwortet. Nichts wird erfunden: Fügen Sie das HTML der Startseite unten ein.`
            : `${res.error} Your browser could not read the home page (CORS) or the site did not answer. Nothing is invented: paste your home page HTML below.`, true);
          showFallback(true);
        } else {
          renderNotice(resultBox, res.error || "The generator could not build the file.", true);
        }
        return;
      }
      renderBuilt(res);
      showFallback(false);
    } catch (err) {
      clear(resultBox);
      renderNotice(resultBox, (isDe ? "Der Generator konnte die Datei nicht bauen: " : "The generator could not build the file: ") + pageErrorMessage(err) + (isDe ? " Fügen Sie das HTML der Startseite unten ein." : " Paste your home page HTML below."), true);
      showFallback(true);
    } finally {
      if (button) button.disabled = false;
    }
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    run(input ? input.value : "");
  });
  showFallback(false);
  const params = new URLSearchParams(location.search);
  const initial = params.get("url");
  if (initial && input) {
    input.value = initial;
    run(initial, { auto: true });
  }
}

export function wireTool(id, options = {}) {
  if (typeof document === "undefined") return;
  const form = document.querySelector("form.checkform, form.policyform");
  if (!form) return;
  const resultBox = document.getElementById("tool-result") || document.createElement("div");
  if (!resultBox.id) { resultBox.id = "tool-result"; resultBox.setAttribute("aria-live", "polite"); }
  const extraBox = document.getElementById("tool-extra") || document.createElement("div");
  if (!extraBox.id) extraBox.id = "tool-extra";

  if (id === "ai-crawler-policy-generator") { wirePolicy(form); return; }
  if (id === "competitor-ai-compare") { wireCompare(form, resultBox, extraBox); return; }
  if (id === "llms-txt-generator") { wireGenerator(form, resultBox, extraBox, options); return; }
  if (OVERALL_SPECS[id]) { wireOverall(form, id, resultBox, extraBox); return; }
  if (SINGLE_SPECS[id]) { wireSingle(form, id, resultBox, extraBox); return; }
}
