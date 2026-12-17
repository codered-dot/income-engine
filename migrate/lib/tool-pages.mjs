// Makes the free-tool pages in public/tools/ work as static GitHub Pages
// pages: each page gets the shared browser runtime, an accessible result box,
// a plain "who it is for" line, a next-step card with the two paid offers,
// honest browser-side copy, clean schema and trailing-slash canonical URLs.
// Also keeps the tool URLs in both the tools sitemap and the root sitemap.
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const PUB = join(ROOT, "public");
const ORIGIN = (process.env.SITE_ORIGIN || "https://codered-dot.github.io/income-engine").replace(/\/+$/, "");

const AUDIT = `${ORIGIN}/hire/`;
const AUDIT_DE = `${ORIGIN}/hire/de/`;
const WATCH = `${ORIGIN}/watch/`;

const TOOLS = [
  {
    dir: "tools/llms-txt-checker",
    id: "llms-txt-checker",
    name: "llms.txt checker",
    who: "Site owners and developers who want AI assistants to find the pages that answer customer questions.",
    context: "The free checker reads your <code>/llms.txt</code> once in your browser and explains each problem.",
  },
  {
    dir: "tools/robots-ai-checker",
    id: "robots-ai-checker",
    name: "robots.txt AI crawler checker",
    who: "Anyone who wants to know whether AI crawlers may read a site, and which line in robots.txt blocks them.",
    context: "The free checker reads your <code>/robots.txt</code> once in your browser and shows every AI crawler row.",
  },
  {
    dir: "tools/security-headers-grader",
    id: "security-headers-grader",
    name: "Security headers grader",
    who: "Web developers and site owners who want a quick grade of the response headers a browser and an AI agent see.",
    context: "The free grader reads the response headers once in your browser and scores each one.",
  },
  {
    dir: "tools/json-ld-checker",
    id: "json-ld-checker",
    name: "JSON-LD checker",
    who: "Site owners who want search engines and AI systems to read the facts on a page without guessing.",
    context: "The free checker reads the JSON-LD on one page in your browser and names the fields that are missing.",
  },
  {
    dir: "tools/sitemap-checker",
    id: "sitemap-checker",
    name: "XML sitemap checker",
    who: "Site owners and SEO teams who want every important page found by search engines and AI crawlers.",
    context: "The free checker reads your sitemap once in your browser and checks each URL.",
  },
  {
    dir: "tools/ai-readiness-check",
    id: "ai-readiness-check",
    name: "AI readiness check",
    who: "Anyone who wants a plain answer about a site in one minute, without an account.",
    context: "The free check gives a plain answer and the three biggest fixes for one domain, read in your browser.",
  },
  {
    dir: "tools/ai-readability-checker",
    id: "ai-readability-checker",
    name: "AI readability checker",
    who: "Writers, marketers and developers who want the main answer in HTML text, not only inside a script.",
    context: "The free test reads one page as raw HTML in your browser and shows what an AI crawler can see.",
  },
  {
    dir: "tools/chatgpt-visibility-checker",
    id: "chatgpt-visibility-checker",
    name: "ChatGPT visibility checker",
    who: "Site owners who want ChatGPT search and browsing to reach the pages that should be quoted.",
    context: "The free test applies robots.txt to the three ChatGPT crawlers in your browser.",
  },
  {
    dir: "tools/ai-sitemap-schema-checker",
    id: "ai-sitemap-schema-checker",
    name: "Sitemap and schema checker for AI",
    who: "Site owners and developers who want an AI agent to understand the sitemap and the facts on each page.",
    context: "The free test reads the sitemap, robots.txt and JSON-LD in your browser.",
  },
  {
    dir: "tools/ai-agent-task-checker",
    id: "ai-agent-task-checker",
    name: "AI agent task checker",
    who: "Teams that expect customers to contact, book or buy through an AI agent, not only through a person in a browser.",
    context: "The free test checks one page for the parts of a task an agent needs.",
  },
  {
    dir: "tools/competitor-ai-compare",
    id: "competitor-ai-compare",
    name: "Competitor AI readiness compare",
    who: "Marketers and founders who want to know where a competitor is easier for AI to read, and which check to fix first.",
    context: "The free test compares two domains on the same five checks.",
  },
  {
    dir: "tools/ai-crawler-policy-generator",
    id: "ai-crawler-policy-generator",
    name: "AI crawler policy generator",
    who: "Site owners who want to block AI training crawlers without blocking the crawlers that power search answers.",
    context: "The free generator writes the robots.txt groups and llms.txt policy from the ticked boxes; nothing is sent anywhere.",
    noContainers: true,
  },
  {
    dir: "tools/llms-txt-generator",
    id: "llms-txt-generator",
    name: "llms.txt generator",
    who: "Site owners who want a correct first draft of /llms.txt from their own page titles and descriptions.",
    context: "The free generator builds a draft from the site's own titles and descriptions in your browser.",
  },
  {
    dir: "tools/de/llms-txt-generator",
    id: "llms-txt-generator",
    name: "llms.txt-Generator",
    lang: "de",
    who: "Website-Betreiber, die einen korrekten ersten Entwurf für /llms.txt aus den eigenen Seitentiteln und Beschreibungen wollen.",
    context: "Der kostenlose Generator baut einen Entwurf aus den Titeln und Beschreibungen Ihrer Seiten in Ihrem Browser.",
    scriptPrefix: "../../",
  },
  {
    dir: "tools/score",
    id: "score",
    name: "AI readiness score",
    who: "Site owners and developers who want a score out of 100 and the eleven rows behind it.",
    context: "The free check gives a score out of 100 and the eleven rows behind it, read in your browser.",
  },
  {
    dir: "tools/check",
    id: "check",
    name: "Check a site",
    who: "Site owners and developers who want one score for llms.txt, robots.txt, security headers, JSON-LD and the sitemap.",
    context: "The free check runs five file checks on one domain in your browser, with a precomputed list for sites that block browser reads.",
    selfWired: true,
  },
];

// One plain purpose for the hub list, and one blog guide that explains the fix
// for the problem this tool finds. Keyed by directory because the English and
// German llms.txt generators share an id.
const TOOL_EXTRA = {
  "tools/llms-txt-checker": {
    purpose: "Checks /llms.txt for the title, summary, sections and links a client needs.",
    fixPath: "/blog/llms-txt-guide/",
    fixTitle: "llms.txt: a practical guide for site owners",
  },
  "tools/robots-ai-checker": {
    purpose: "Shows which AI crawlers robots.txt allows, and the exact rule that blocks each one.",
    fixPath: "/blog/how-to-check-ai-crawler-access/",
    fixTitle: "How to check AI crawler access",
  },
  "tools/security-headers-grader": {
    purpose: "Grades seven response headers from A to F and names each missing or weak value.",
    fixPath: "/blog/security-headers-explained/",
    fixTitle: "Security headers explained without the noise",
  },
  "tools/json-ld-checker": {
    purpose: "Parses every JSON-LD block and names the missing Organization, WebSite, Article or FAQ fields.",
    fixPath: "/blog/json-ld-validation-errors/",
    fixTitle: "JSON-LD validation errors and what they mean",
  },
  "tools/sitemap-checker": {
    purpose: "Checks a sitemap for a valid root, URL count, lastmod dates and the robots.txt line.",
    fixPath: "/blog/sitemap-hygiene/",
    fixTitle: "Sitemap hygiene for sites that change",
  },
  "tools/ai-readiness-check": {
    purpose: "Gives a plain verdict and the three biggest fixes for one domain.",
    fixPath: "/blog/can-ai-agents-read-your-site/",
    fixTitle: "Can AI agents read your site? The 11 checks",
  },
  "tools/ai-readability-checker": {
    purpose: "Shows the text, headings, alt text and meta an AI reads on one page.",
    fixPath: "/blog/how-to-check-ai-readability/",
    fixTitle: "How to check AI readability",
  },
  "tools/chatgpt-visibility-checker": {
    purpose: "Tests the three OpenAI crawlers, the noindex tag, llms.txt and the visible text.",
    fixPath: "/blog/can-chatgpt-read-your-website/",
    fixTitle: "Can ChatGPT read your website? What actually stops it",
  },
  "tools/ai-sitemap-schema-checker": {
    purpose: "Checks sitemap URLs and the JSON-LD an agent needs to understand a site.",
    fixPath: "/blog/sitemap-schema-ai-agents/",
    fixTitle: "Why your sitemap and schema mean nothing to an agent",
  },
  "tools/ai-agent-task-checker": {
    purpose: "Checks whether an agent can find and finish a task on the home page.",
    fixPath: "/blog/can-an-agent-complete-a-task/",
    fixTitle: "Can an agent complete a task on your site?",
  },
  "tools/competitor-ai-compare": {
    purpose: "Runs the same five checks on two domains and shows where one is ahead.",
    fixPath: "/blog/website-audit-tools/",
    fixTitle: "Free website audit tools, and where they stop",
  },
  "tools/ai-crawler-policy-generator": {
    purpose: "Writes robots.txt groups for the AI crawlers you allow, plus the start of an llms.txt.",
    fixPath: "/blog/block-gptbot-keep-googlebot/",
    fixTitle: "Block GPTBot and keep Googlebot",
  },
  "tools/llms-txt-generator": {
    purpose: "Builds an llms.txt draft from a site's own titles and descriptions.",
    fixPath: "/blog/llms-txt-guide/",
    fixTitle: "llms.txt: a practical guide for site owners",
  },
  "tools/de/llms-txt-generator": {
    purpose: "Builds the same llms.txt draft in German.",
    fixPath: "/blog/de/llms-txt-erstellen/",
    fixTitle: "llms.txt erstellen: Format, Inhalt und Pflege",
  },
  "tools/score": {
    purpose: "Scores one domain out of 100 with the eleven rows behind it.",
    fixPath: "/blog/check-page-ai-readability-60-seconds/",
    fixTitle: "How to check if a page is readable by AI in 60 seconds",
  },
  "tools/check": {
    purpose: "Runs the five file checks on one domain and gives one score.",
    fixPath: "/blog/site-health-audit-guide/",
    fixTitle: "Site health audit guide",
  },
};

const NEXT_COPY = {
  en: {
    heading: "Next step",
    audit:
      `<a href="${AUDIT}">The €149 AI-readiness audit</a> is for owners who want a person to run all eleven checks on one site of up to ten pages, write the <code>llms.txt</code> and the exact <code>robots.txt</code> lines, and email a scored PDF report with the raw values and the fixes in order within 24 hours of payment and the site URL.`,
    watch:
      `<a href="${WATCH}">Codered Watch Pro</a> is $9 per month: 50 monitors checked every 5 minutes, one year of history, and a comment on your GitHub issue when a site goes down or comes back.`,
    auditBtn: "See the €149 audit",
    watchBtn: "See Watch Pro — $9 per month",
  },
  de: {
    heading: "Nächster Schritt",
    audit:
      `<a href="${AUDIT_DE}">Das AI-Readiness-Audit für 149 €</a> ist für Betreiber, die alle elf Prüfungen für eine Website mit bis zu zehn Seiten von einem Menschen machen lassen wollen: <code>llms.txt</code> und die genauen <code>robots.txt</code>-Zeilen schreiben lassen und einen bewerteten PDF-Bericht mit den Rohwerten und den Korrekturen in Reihenfolge innerhalb von 24 Stunden nach Zahlung und Angabe der URL erhalten.`,
    watch:
      `<a href="${WATCH}">Codered Watch Pro</a> kostet 9 $ pro Monat: 50 Monitore alle 5 Minuten, ein Jahr Verlauf und ein Kommentar in Ihrem GitHub-Issue, wenn eine Website ausfällt oder wieder erreichbar ist.`,
    auditBtn: "Das 149-€-Audit ansehen",
    watchBtn: "Watch Pro ansehen — 9 $ pro Monat",
  },
};

function nextStep(d) {
  const t = NEXT_COPY[d.lang || "en"];
  return `<section class="card" id="next-step" style="margin:34px 0">
<h2 style="margin:0 0 10px;font-size:21px">${t.heading}</h2>
<p style="margin:0 0 12px;max-width:68ch">${d.context} ${t.audit}</p>
<p style="margin:0 0 12px;max-width:68ch">${t.watch}</p>
<p style="margin:14px 0 4px"><a class="btn small" href="${d.lang === "de" ? AUDIT_DE : AUDIT}">${t.auditBtn}</a> <a class="btn secondary small" href="${WATCH}">${t.watchBtn}</a></p>
</section>`;
}

function fixLine(d) {
  const x = TOOL_EXTRA[d.dir];
  if (!x) return "";
  const copy = d.lang === "de"
    ? { label: "So beheben Sie das Problem", lead: "Wenn die Prüfung ein Problem findet", tail: "erklärt die Schritte." }
    : { label: "How to fix it", lead: "If the check finds a problem", tail: "explains the fix step by step." };
  return `<p class="fix-guide"><strong>${copy.label}:</strong> ${copy.lead}, <a href="${x.fixPath}">${x.fixTitle}</a> ${copy.tail}</p>`;
}

const COPY_REPLACEMENTS = [
  [
    "Five checks, about two seconds. No account. The result page is cached for 24 hours and can be shared.",
    "Five checks, about two seconds. No account. Runs in your browser.",
  ],
  [
    "One domain, two seconds, no account. The result page is cached for 24 hours and can be shared.",
    "One domain, two seconds, no account. Runs in your browser.",
  ],
  [
    "One page, about two seconds. Only http and https addresses. The same URL is cached for 10 minutes.",
    "One page, about two seconds. Only http and https addresses. Runs in your browser on the live files.",
  ],
  [
    "The result page shows the score for this check, every finding with a short note, and the exact fix for each missing item. The whole result is scored out of 100 with the other four checks, and cached for 24 hours under a short link.",
    "The result shows the score for this check, every finding with a short note, and the exact fix for each missing item. The whole result is scored out of 100 with the other four checks. It runs in your browser and nothing is stored.",
  ],
  [
    "One page, about two seconds. The result gets its own page and a saved copy.",
    "One page, about two seconds. Runs in your browser; nothing is stored.",
  ],
  ["No account, no email, no script.", "No account and no email."],
  ["No account, no email, no cookie, no script.", "No account, no email, no cookie."],
  [
    "Both results are cached for 24 hours, so a repeat compare costs one request.",
    "Both checks run in your browser on the live files.",
  ],
  [
    "question alone, every check with a short note, and the exact fix for each miss. Nothing is stored except the result page for 24 hours.",
    "question alone, every check with a short note, and the exact fix for each miss. Runs in your browser; nothing is stored.",
  ],
  [
    "This Worker fetches your home page, robots.txt, llms.txt, llms-full.txt and sitemap.xml, and reads them with the same check code the paid audit uses. Nothing else is crawled.",
    "This page fetches your home page, robots.txt, llms.txt, llms-full.txt and sitemap.xml in your browser, and reads them with the same check logic the paid audit uses. Nothing else is crawled. If the site blocks browser reads (CORS), paste the files into the fallback boxes and the same checks run on your text.",
  ],
];

const EXTRA_CSS = `<style>
.who{margin:14px 0 0;max-width:72ch;color:var(--muted);font-size:15px}
.who strong{color:var(--text)}
textarea{width:100%;box-sizing:border-box;background:var(--panel2);border:1px solid var(--line);border-radius:10px;color:var(--text);padding:10px 12px;font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace}
details.tr-fallback{margin:18px 0}
details.tr-fallback summary{cursor:pointer;font-weight:600}
details.tr-fallback textarea{margin-top:6px}
pre{background:#0a1120;border:1px solid var(--line);border-radius:10px;padding:14px;overflow:auto;font-size:13px;line-height:1.5}
.btn.small{padding:8px 14px;font-size:14px}
.btn.secondary{background:transparent;border:1px solid var(--line);color:var(--text)}
.fix-guide{margin:14px 0 0;max-width:72ch;color:var(--muted);font-size:15px}
.fix-guide strong{color:var(--text)}
</style>`;

function extractDescription(html) {
  const m = html.match(/<meta\s+name="description"\s+content="([^"]*)"/i);
  return m ? m[1] : "";
}

function buildSchema(d, absUrl) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        name: d.name,
        url: absUrl,
        description: extractDescription(d.html) || d.who,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Any",
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${ORIGIN}/` },
          { "@type": "ListItem", position: 2, name: "Free tools", item: `${ORIGIN}/tools/` },
          { "@type": "ListItem", position: 3, name: d.name, item: absUrl },
        ],
      },
    ],
  };
}

async function patchTool(d) {
  const file = join(PUB, d.dir, "index.html");
  if (!existsSync(file)) {
    console.log(`tool-pages: missing ${d.dir}, skipped`);
    return;
  }
  let html = await readFile(file, "utf8");
  d.html = html;
  const absUrl = `${ORIGIN}/${d.dir}/`;

  // Trailing-slash canonical and og:url.
  html = html.replace(/(<link rel="canonical" href=")[^"]*(")/i, `$1${absUrl}$2`);
  html = html.replace(/(<meta property="og:url" content=")[^"]*(")/i, `$1${absUrl}$2`);

  // One clean JSON-LD graph: WebApplication with a free offer and breadcrumbs.
  const schemaTag = `<script type="application/ld+json">${JSON.stringify(buildSchema(d, absUrl))}</script>`;
  if (/<script type="application\/ld\+json">[\s\S]*?<\/script>/i.test(html)) {
    html = html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/i, schemaTag);
  } else {
    html = html.replace(/<\/head>/i, `${schemaTag}\n</head>`);
  }

  // Honest copy: the checks run in the browser, nothing is cached on a server.
  for (const [from, to] of COPY_REPLACEMENTS) {
    html = html.split(from).join(to);
  }

  // "Who it is for", the fix guide and the result containers, right after the form.
  const who = `<p class="who"><strong>Who it is for:</strong> ${d.who}</p>`;
  const fix = fixLine(d);
  const containers = d.noContainers || d.selfWired ? "" : `\n<div id="tool-result" aria-live="polite"></div>\n<div id="tool-extra"></div>`;
  if (html.includes("</form>")) {
    html = html.replace("</form>", `</form>\n${who}${fix}${containers}`);
  } else if (html.includes("</h1>")) {
    html = html.replace("</h1>", `</h1>\n${who}${fix}${containers}`);
  }

  // Replace any old next-step or paid section with the single clear next step.
  const next = nextStep(d);
  let replaced = false;
  for (const id of ["next-step", "paid"]) {
    const re = new RegExp(`<section[^>]*id="${id}"[\\s\\S]*?</section>`, "i");
    if (re.test(html)) {
      html = html.replace(re, next);
      replaced = true;
      break;
    }
  }
  if (!replaced) {
    const at = html.lastIndexOf("</main>");
    if (at !== -1) html = `${html.slice(0, at)}${next}\n${html.slice(at)}`;
    else html = html.replace("</body>", `${next}\n</body>`);
  }

  // Styles.
  if (!html.includes("/* tr-extra */")) {
    html = html.replace(/<\/head>/i, `${EXTRA_CSS}\n</head>`);
  }

  // Browser runtime module.
  if (!d.selfWired && !html.includes("tool-runtime.js")) {
    const prefix = d.scriptPrefix || "../";
    const opts = d.lang ? `, { lang: "${d.lang}" }` : "";
    html = html.replace(
      /<\/body>/i,
      `<script type="module">import { wireTool } from "${prefix}tool-runtime.js"; wireTool("${d.id}"${opts});</script>\n</body>`,
    );
  }

  await writeFile(file, html);
}

async function patchToolsIndex() {
  const file = join(PUB, "tools/index.html");
  if (!existsSync(file)) return;
  let html = await readFile(file, "utf8");

  // The hub is the landing page for the whole set, not only the first ten.
  const oldDesc = "Five free checkers: llms.txt, robots.txt for AI crawlers, security headers, JSON-LD and sitemaps. No account needed.";
  const newDesc = "Sixteen free browser tools for AI readiness: file checkers, page and agent tests, generators, a score page and a combined check. No account needed.";
  html = html.split(oldDesc).join(newDesc);
  html = html.split("Free AI readiness tools | Free AI checks").join("16 free AI readiness tools | Free AI checks");
  html = html.split("Ten free checks for AI readiness").join("Sixteen free tools for AI readiness");
  html = html.replace(
    /<p class="lead">[\s\S]*?<\/p>/,
    `<p class="lead">Sixteen free tools answer the questions a site owner asks about AI: can a crawler reach the page, can it read the page, can it trust the facts, and can an agent finish a task. Five read one file, five test a page or an agent task, and six write a fix, score a domain or run several checks at once. All run in your browser, so there is no queue and no account.</p>`,
  );
  html = html.split("Five checks that run here, free, in about two seconds. Deep audits are on Apify.").join("Sixteen free tools that run here in your browser. Deep audits are on Apify.");

  const list = `<h2>All 16 free tools</h2>
<p>Every tool below runs in your browser. The first five read one file; the next five test a page or an agent task; the last six write a fix, score a domain or run several checks at once.</p>
<ul class="tool-list" style="list-style:none;padding:0;margin:18px 0;display:grid;gap:10px">
${TOOLS.map((d) => {
    const x = TOOL_EXTRA[d.dir] || {};
    const href = d.dir.replace(/^tools\//, "") + "/";
    return `<li style="border-bottom:1px solid var(--line);padding:10px 0"><a href="${href}" style="font-weight:600">${d.name}</a><p style="margin:4px 0 0;color:var(--muted);font-size:14px">${x.purpose || d.who}</p></li>`;
  }).join("\n")}
</ul>`;
  const start = html.indexOf("<h2>File checks</h2>");
  const end = html.indexOf("<h2>One check for all five</h2>");
  if (start !== -1 && end !== -1 && end > start) {
    html = `${html.slice(0, start)}${list}\n${html.slice(end)}`;
  }

  html = html.split("All run in this Worker, so there is no queue and no account.").join("All run in your browser, so there is no queue and no account.");
  html = html.split("Five checks, about two seconds. No account. The result page is cached for 24 hours and can be shared.").join("Five checks, about two seconds. No account. Runs in your browser.");
  html = html.split("One page, no script, about two seconds.").join("One page, in your browser, about two seconds.");

  // The tools index gets the same clear next step as each tool page.
  const indexNext = nextStep({
    lang: "en",
    context: "All free tools on this page run in your browser; nothing is stored on our side.",
  });
  if (/<section[^>]*id="next-step"[\s\S]*?<\/section>/i.test(html)) {
    html = html.replace(/<section[^>]*id="next-step"[\s\S]*?<\/section>/i, indexNext);
  } else {
    const at = html.lastIndexOf("</main>");
    if (at !== -1) html = `${html.slice(0, at)}${indexNext}\n${html.slice(at)}`;
  }

  // JSON-LD collection with every tool, trailing-slash URLs.
  const parts = TOOLS.map((d) => ({
    "@type": "WebApplication",
    name: d.name,
    url: `${ORIGIN}/${d.dir}/`,
  }));
  const desc = extractDescription(html);
  const ld = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Free AI readiness tools",
    url: `${ORIGIN}/tools/`,
    description: desc,
    hasPart: parts,
  };
  const schemaTag = `<script type="application/ld+json">${JSON.stringify(ld)}</script>`;
  if (/<script type="application\/ld\+json">[\s\S]*?<\/script>/i.test(html)) {
    html = html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/i, schemaTag);
  } else {
    html = html.replace(/<\/head>/i, `${schemaTag}\n</head>`);
  }
  await writeFile(file, html);
}

async function ensureSitemap(file, paths) {
  if (!existsSync(file)) return [];
  let xml = await readFile(file, "utf8");
  const today = new Date().toISOString().slice(0, 10);
  const added = [];
  for (const p of paths) {
    const loc = `<loc>${ORIGIN}${p}</loc>`;
    if (xml.includes(loc)) continue;
    const entry = `  <url>\n    <loc>${ORIGIN}${p}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`;
    if (!xml.includes("</urlset>")) break;
    xml = xml.replace("</urlset>", `${entry}\n</urlset>`);
    added.push(p);
  }
  if (added.length) await writeFile(file, xml);
  return added;
}

async function ensureMachineLists() {
  const toolLines = TOOLS.map((d) => {
    const x = TOOL_EXTRA[d.dir] || {};
    return `- [${d.name}](${ORIGIN}/${d.dir}/): ${x.purpose || d.who}`;
  });

  // Root llms.txt: remove the old free-tool lines, then add one clean section
  // with all 16. The old tools.codered-engine.workers.dev links are dead.
  const llmsFile = join(PUB, "llms.txt");
  if (existsSync(llmsFile)) {
    let txt = await readFile(llmsFile, "utf8");
    const toolPaths = new Set(TOOLS.map((d) => `/${d.dir}/`));
    txt = txt
      .split("\n")
      .filter((line) => {
        if (line.includes("tools.codered-engine.workers.dev")) return false;
        const match = line.match(/\]\((https:\/\/[^)]+)\)/);
        if (!match) return true;
        try {
          const path = new URL(match[1]).pathname.replace(/\/$/, "") + "/";
          return !toolPaths.has(path);
        } catch {
          return true;
        }
      })
      .join("\n");
    if (!txt.includes("## Free tools")) {
      const section = `## Free tools\n\n${toolLines.join("\n")}\n\n`;
      const marker = "\n## Reports";
      txt = txt.includes(marker) ? txt.replace(marker, `\n${section}${marker}`) : `${txt}\n${section}`;
    }
    await writeFile(llmsFile, txt);
  }

  // ai.txt: the other machine file. Keep the crawler rules and add the list.
  const aiFile = join(PUB, "ai.txt");
  if (existsSync(aiFile)) {
    let txt = await readFile(aiFile, "utf8");
    if (!txt.includes("# Free tools")) {
      txt += `\n# Free tools\n${TOOLS.map((d) => `# ${ORIGIN}/${d.dir}/`).join("\n")}\n`;
      await writeFile(aiFile, txt);
    }
  }

  // tools/llms.txt: replace the old ten-tool header with the full set. The
  // guides below it stay as they are.
  const toolsLlms = join(PUB, "tools/llms.txt");
  if (existsSync(toolsLlms)) {
    let txt = await readFile(toolsLlms, "utf8");
    const marker = "## Core guides";
    const idx = txt.indexOf(marker);
    if (idx !== -1) {
      const header = `# Free AI checks by CodeRed Engine\n\n> Sixteen free tools for AI-agent readiness: five file checks, five page and agent tests, two generators, a score page, a combined check and a German generator. All run in your browser.\n\n## All 16 free tools\n\n${toolLines.join("\n")}\n\n`;
      txt = header + txt.slice(idx);
      await writeFile(toolsLlms, txt);
    }
  }
}

export async function buildToolPages() {
  // 1. Shared runtime next to the tool pages.
  const runtimeSrc = join(ROOT, "migrate/lib/tool-runtime.js");
  const runtimeDst = join(PUB, "tools/tool-runtime.js");
  await mkdir(dirname(runtimeDst), { recursive: true });
  await copyFile(runtimeSrc, runtimeDst);

  // 2. Patch every tool page.
  for (const d of TOOLS) await patchTool(d);
  await patchToolsIndex();

  // 3. Keep every tool URL in both the tools sitemap and the root sitemap.
  const paths = TOOLS.map((d) => `/${d.dir}/`);
  const addedTools = await ensureSitemap(join(PUB, "tools/sitemap.xml"), paths);
  const addedRoot = await ensureSitemap(join(PUB, "sitemap.xml"), paths);

  // 4. Put the same 16 URLs in the machine files AI clients read.
  await ensureMachineLists();

  console.log(
    `tool pages: ${TOOLS.length} patched; runtime copied; sitemap tools +${addedTools.length}, root +${addedRoot.length}; machine lists updated`,
  );
}
