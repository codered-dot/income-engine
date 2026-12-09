import { CHECK_DEFINITIONS, type CheckResult, type FixItem, type Report } from 'agentready-core';
import type { AppStats } from './store.js';
import {
  escapeAttr,
  escapeHtml,
  formatBytes,
  formatDate,
  formatNumber,
  gradeClass,
  statusLabel,
  truncate,
} from './html.js';
import { shareLinks } from './share.js';
import { CSS } from './styles.js';

const GITHUB_URL = 'https://github.com/codered-dot/income-engine/tree/main/agentready';
const SITE_TITLE = 'AgentReady — Can AI agents read your website?';
const SITE_DESCRIPTION =
  'Free instant audit for the AI web. Score a site out of 100 on AI crawlers, llms.txt, MCP, Markdown, schema and answer signals. Copy-paste fixes included.';

const CHECK_WHY = new Map(CHECK_DEFINITIONS.map((definition) => [definition.id, definition.why]));

const FAQS = [
  {
    question: 'What is AI agent readiness?',
    answer:
      'It is how easily an AI system can find, read, trust and quote a website. That covers crawler rules, a curated llms.txt, structured facts, static HTML, clear headings and machine interfaces.',
  },
  {
    question: 'Which AI engines does this cover?',
    answer:
      'The audit checks GPTBot for ChatGPT, ClaudeBot for Claude, PerplexityBot for Perplexity, Google-Extended for Gemini and CCBot for Common Crawl. It reports access per bot, because a block on one does not block the others.',
  },
  {
    question: 'Does the audit change my site?',
    answer:
      'No. AgentReady reads public pages only. It sends one request per URL with a clear AgentReadyBot user agent, stops if robots.txt says no, and stops at login walls. It never writes to your server.',
  },
  {
    question: 'Is it really free?',
    answer:
      'Yes. There is no signup and no paid service. Each report stays at its link for 30 days. We count page views only, and we never store your IP address.',
  },
] as const;

export interface LandingOptions {
  baseUrl: string;
  stats: AppStats;
  error?: string;
  value?: string;
}

export interface ReportPageOptions {
  report: Report;
  hash: string;
  baseUrl: string;
}

function head(options: {
  title: string;
  description: string;
  canonical: string;
  image: string;
  type: 'website' | 'article';
  jsonLd?: unknown;
}): string {
  const jsonLd = options.jsonLd
    ? `<script type="application/ld+json">${JSON.stringify(options.jsonLd).replace(/</g, '\\u003c')}</script>`
    : '';
  return `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(options.title)}</title>
<meta name="description" content="${escapeAttr(options.description)}">
<meta name="theme-color" content="#0b0d12">
<link rel="canonical" href="${escapeAttr(options.canonical)}">
<link rel="alternate" type="application/rss+xml" href="/feed.xml" title="AgentReady updates">
<link rel="alternate" type="application/json" href="/api" title="AgentReady API">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='9' fill='%23c6f24e'/%3E%3Cpath d='M9 22 16 8l7 14h-4l-3-6-3 6z' fill='%230b0d12'/%3E%3C/svg%3E">
<meta property="og:site_name" content="AgentReady">
<meta property="og:type" content="${options.type}">
<meta property="og:title" content="${escapeAttr(options.title)}">
<meta property="og:description" content="${escapeAttr(options.description)}">
<meta property="og:url" content="${escapeAttr(options.canonical)}">
<meta property="og:image" content="${escapeAttr(options.image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeAttr(options.title)}">
<meta name="twitter:description" content="${escapeAttr(options.description)}">
<meta name="twitter:image" content="${escapeAttr(options.image)}">
${jsonLd}
<style>${CSS}</style>`;
}

function header(baseUrl: string): string {
  return `<header class="site-header">
  <div class="wrap">
    <a class="logo" href="${escapeAttr(baseUrl)}/"><span class="logo-mark" aria-hidden="true">A</span>AgentReady</a>
    <nav class="site-nav" aria-label="Main">
      <a href="/#checks">Checks</a>
      <a href="/#faq">FAQ</a>
      <a href="/api">API</a>
      <a class="nav-cta" href="/#audit">Free audit</a>
    </nav>
  </div>
</header>`;
}

function footer(baseUrl: string): string {
  return `<footer class="site-footer">
  <div class="wrap">
    <p style="margin:0">AgentReady — a free audit for the agentic web. Reports stay online for 30 days. No accounts. No tracking beyond a page view count.</p>
    <div class="footer-links">
      <a href="${escapeAttr(baseUrl)}/llms.txt">llms.txt</a>
      <a href="${escapeAttr(baseUrl)}/api">API</a>
      <a href="${escapeAttr(baseUrl)}/openapi.json">OpenAPI</a>
      <a href="https://apify.com/codered_engine" rel="noopener">Tools for whole sites</a>
      <a href="${GITHUB_URL}" rel="noopener">Source</a>
    </div>
  </div>
</footer>`;
}

function auditForm(value = ''): string {
  return `<form class="audit-form" id="audit" action="/api/audit" method="post" novalidate>
      <div class="field">
        <label for="url">Your website</label>
        <input id="url" name="url" type="url" inputmode="url" autocomplete="url" spellcheck="false" placeholder="example.com" required aria-describedby="url-help" value="${escapeAttr(value)}">
      </div>
      <button class="btn" type="submit">Audit my site — free</button>
    </form>
    <p class="form-note" id="url-help">Public pages only. One request per URL. We respect robots.txt, never store personal data, and keep each report for 30 days.</p>`;
}

function statsLine(stats: AppStats): string {
  if (stats.reports <= 0) {
    return `<div class="stats"><span><i class="dot" aria-hidden="true"></i>No account. No tracker. Just the score.</span></div>`;
  }
  const audits = stats.reports === 1 ? 'audit' : 'audits';
  const views = stats.views === 1 ? 'view' : 'views';
  return `<div class="stats">
    <span><i class="dot" aria-hidden="true"></i><strong>${formatNumber(stats.reports)}</strong> ${audits} run</span>
    <span><strong>${formatNumber(stats.views)}</strong> report ${views}</span>
    <span>No account needed</span>
  </div>`;
}

function landingJsonLd(baseUrl: string): unknown {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${baseUrl}/#org`,
        name: 'AgentReady',
        url: `${baseUrl}/`,
        logo: `${baseUrl}/og.png`,
      },
      {
        '@type': 'SoftwareApplication',
        name: 'AgentReady',
        url: `${baseUrl}/`,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Any',
        description: SITE_DESCRIPTION,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        publisher: { '@id': `${baseUrl}/#org` },
      },
      {
        '@type': 'FAQPage',
        mainEntity: FAQS.map((faq) => ({
          '@type': 'Question',
          name: faq.question,
          acceptedAnswer: { '@type': 'Answer', text: faq.answer },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: `${baseUrl}/` }],
      },
    ],
  };
}

export function renderLanding(options: LandingOptions): string {
  const { baseUrl, stats } = options;
  const alert = options.error
    ? `<div class="alert" id="form-error" role="alert" aria-live="assertive" tabindex="-1">${escapeHtml(options.error)}</div>`
    : '<div class="alert" id="form-error" role="alert" aria-live="assertive" tabindex="-1" hidden></div>';

  return `<!doctype html>
<html lang="en">
<head>
${head({
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  canonical: `${baseUrl}/`,
  image: `${baseUrl}/og.png`,
  type: 'website',
  jsonLd: landingJsonLd(baseUrl),
})}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
${header(baseUrl)}
<main id="main">
  <section class="hero wrap" aria-labelledby="hero-title">
    <p class="eyebrow">Free · No signup · About 30 seconds</p>
    <h1 id="hero-title">Your website is invisible to AI agents.</h1>
    <p class="lede">People ask ChatGPT, Claude, Perplexity, Gemini and Copilot for answers now. If your site is hard to read, the answer comes from somewhere else. <strong>AgentReady scores how well those engines can find, read and trust your pages — and gives you the exact fix.</strong></p>
    ${auditForm(options.value ?? '')}
    ${alert}
    ${statsLine(stats)}
  </section>

  <section class="wrap" aria-labelledby="proofs-title">
    <h2 class="sr-only" id="proofs-title">Why use AgentReady</h2>
    <div class="proofs">
      <article class="proof">
        <p class="proof-number">01</p>
        <h3>11 checks. One score.</h3>
        <p>Robots rules, llms.txt, MCP discovery, Markdown, sitemaps, schema, semantic HTML, extractability, answer signals, interfaces, speed and safety. 100 points in total.</p>
      </article>
      <article class="proof">
        <p class="proof-number">02</p>
        <h3>Evidence, not a verdict.</h3>
        <p>Every failed check shows what the crawler found and code you can paste. No vague advice, no score without a reason.</p>
      </article>
      <article class="proof">
        <p class="proof-number">03</p>
        <h3>A report worth sending.</h3>
        <p>Every audit gets a shareable link that stays live for 30 days and a generated share card. Send it to your team, your client or your developer. No account, no email.</p>
      </article>
    </div>
  </section>

  <section class="section wrap" id="checks" aria-labelledby="checks-title">
    <h2 class="section-title" id="checks-title">What we check</h2>
    <p class="section-lede">The score follows the path an AI agent takes: can it crawl, can it read, can it trust, can it cite?</p>
    <div class="checks-grid">
      ${CHECK_DEFINITIONS.map(
        (definition) => `<div class="check-item"><span>${escapeHtml(definition.title)}</span><span>${definition.weight} pts</span></div>`,
      ).join('')}
    </div>
    <div class="grades" aria-label="Score grades">
      <span class="grade-pill"><b>A+</b> 97–100</span>
      <span class="grade-pill"><b>A</b> 90–96</span>
      <span class="grade-pill"><b>B</b> 80–89</span>
      <span class="grade-pill"><b>C</b> 70–79</span>
      <span class="grade-pill"><b>D</b> 60–69</span>
      <span class="grade-pill"><b>F</b> below 60</span>
    </div>
  </section>

  <section class="wrap">
    <div class="cta-band">
      <div>
        <h2>Find out what the AI engines see.</h2>
        <p>One URL. One score. Every fix, ranked by impact.</p>
      </div>
      <a class="btn" href="#audit">Audit my site — free</a>
    </div>
  </section>

  <section class="section wrap" id="run" aria-labelledby="run-title">
    <h2 class="section-title" id="run-title">Audit every page, every day</h2>
    <p class="section-lede">One URL is a start. Run it from your terminal with <code>npx agentready-audit &lt;url&gt;</code>, or add it to a pipeline as a GitHub Action. These free tools run the same checks across a whole site, on a schedule, and return the results as JSON you can pipe anywhere.</p>
    <ul class="tool-list">
      <li><a href="https://apify.com/codered_engine/agentready-audit" rel="noopener">AgentReady Audit</a> — score every page for AI agent readiness, with fixes.</li>
      <li><a href="https://apify.com/codered_engine/site-health-audit" rel="noopener">Site Health Audit</a> — crawl a site and report broken pages, redirects and slowdowns.</li>
      <li><a href="https://apify.com/codered_engine/website-uptime-monitor" rel="noopener">Website Uptime Monitor</a> — check your pages on a schedule and flag the ones that fail.</li>
      <li><a href="https://apify.com/codered_engine/sitemap-broken-link-checker" rel="noopener">Sitemap Broken Link Checker</a> — read your sitemap and find every 404 link.</li>
      <li><a href="https://apify.com/codered_engine/feed-watch" rel="noopener">Feed Watch</a> — watch RSS or Atom feeds and return new items.</li>
    </ul>
  </section>

  <section class="section wrap" id="faq" aria-labelledby="faq-title">
    <h2 class="section-title" id="faq-title">Questions, answered</h2>
    <div class="faq">
      ${FAQS.map(
        (faq) => `<details><summary>${escapeHtml(faq.question)}</summary><p>${escapeHtml(faq.answer)}</p></details>`,
      ).join('')}
    </div>
    <div class="faq-notes">
      <h3>Does a high score guarantee AI citations?</h3>
      <p>No. A score measures whether an agent can find, read and trust the page. Citations also depend on the question, the competition and the engine. The fixes remove the technical reasons to skip you.</p>
      <h3>How often should I re-run the audit?</h3>
      <p>After any change to templates, robots.txt, schema or the build pipeline. For a busy site, once a month. The report link stays valid for 30 days, so keep the score next to your release notes.</p>
    </div>
  </section>
</main>
${footer(baseUrl)}
${CLIENT_SCRIPT}
</body>
</html>`;
}

function statusCounts(checks: CheckResult[]): { pass: number; partial: number; fail: number } {
  return {
    pass: checks.filter((check) => check.status === 'pass').length,
    partial: checks.filter((check) => check.status === 'partial').length,
    fail: checks.filter((check) => check.status === 'fail').length,
  };
}

function fixCard(fix: FixItem, index: number): string {
  const code = fix.code
    ? `<div class="code-block">
        <pre id="code-${index}"><code>${escapeHtml(fix.code)}</code></pre>
        <button class="btn btn-secondary copy-code" type="button" data-copy-target="code-${index}">Copy</button>
      </div>`
    : '';
  return `<article class="fix-card">
    <div class="fix-top">
      <div>
        <p class="fix-check">${escapeHtml(fix.checkTitle)}</p>
        <h3>${escapeHtml(fix.title)}</h3>
      </div>
      <span class="points">+${fix.points} pts</span>
    </div>
    <p>${escapeHtml(fix.detail)}</p>
    ${code}
  </article>`;
}

function checkCard(check: CheckResult): string {
  const percent = Math.round((check.score / Math.max(1, check.maxScore)) * 100);
  const evidence = check.evidence
    .map((item) => {
      const ok = item.ok === undefined ? '' : ` data-ok="${item.ok ? 'true' : 'false'}"`;
      return `<div class="evidence-row"${ok}><span class="evidence-label">${escapeHtml(item.label)}</span><span class="evidence-value">${escapeHtml(item.value)}</span></div>`;
    })
    .join('');
  const fix = check.fix
    ? `<h3>How to fix it</h3>
       <p class="check-why">${escapeHtml(check.fix.detail)}</p>
       ${
         check.fix.code
           ? `<div class="code-block"><pre><code>${escapeHtml(check.fix.code)}</code></pre></div>`
           : ''
       }`
    : '';

  return `<details class="check status-${check.status}">
    <summary>
      <span class="check-title"><strong>${escapeHtml(check.title)}</strong><small>${escapeHtml(check.summary)}</small></span>
      <span class="check-score">${check.score}<span>/${check.maxScore}</span> · ${statusLabel(check.status)}</span>
      <span class="check-bar" aria-hidden="true"><span style="width:${percent}%"></span></span>
    </summary>
    <div class="check-body">
      <p class="check-why">${escapeHtml(CHECK_WHY.get(check.id) ?? '')}</p>
      <div class="evidence" role="list" aria-label="Evidence">${evidence}</div>
      ${fix}
    </div>
  </details>`;
}

export function renderReport(options: ReportPageOptions): string {
  const { report, hash, baseUrl } = options;
  const reportUrl = `${baseUrl}/r/${hash}`;
  const counts = statusCounts(report.checks);
  const share = shareLinks(
    reportUrl,
    `${report.host} scores ${report.score}/100 for AI agent readiness. See what ChatGPT, Claude and Perplexity can read.`,
  );
  const gradeTone = gradeClass(report.grade);
  const title = report.page.title ? truncate(report.page.title, 120) : report.finalUrl;
  const metaDescription = `${report.host} scores ${report.score}/100 for AI agent readiness (grade ${report.grade}). ${counts.fail + counts.partial} checks need work. See the evidence and fixes.`;

  const fixes = report.fixes.length
    ? report.fixes.map(fixCard).join('')
    : `<div class="success-panel"><h3>Nothing to fix.</h3><p>Every check passes. Keep the files current and run the audit again after your next release.</p></div>`;

  return `<!doctype html>
<html lang="en">
<head>
${head({
  title: `${report.host} scores ${report.score}/100 for AI agents | AgentReady`,
  description: metaDescription,
  canonical: reportUrl,
  image: `${reportUrl}/og.png`,
  type: 'article',
})}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
${header(baseUrl)}
<main id="main">
  <section class="report-head wrap" aria-labelledby="report-title">
    <div class="report-grid">
      <div class="score-ring ${gradeTone}" style="--pct:${report.score}" role="img" aria-label="Score ${report.score} out of 100, grade ${escapeAttr(report.grade)}">
        <div class="score-value">${report.score}<span class="score-of">/100</span></div>
      </div>
      <div class="report-intro">
        <p class="eyebrow">AI agent readiness report</p>
        <h1 id="report-title">${escapeHtml(report.host)}</h1>
        <p class="report-page-title">${escapeHtml(title)}</p>
        <div class="report-meta">
          <span class="grade-badge ${gradeTone}">Grade ${escapeHtml(report.grade)}</span>
          <span>Audited ${escapeHtml(formatDate(report.fetchedAt))}</span>
          <span>${report.stats.ttfbMs} ms TTFB</span>
          <span>${escapeHtml(formatBytes(report.stats.htmlBytes))} HTML</span>
          <span>${report.stats.requests} requests</span>
        </div>
        <div class="share">
          <button class="btn btn-small" type="button" data-copy="${escapeAttr(reportUrl)}">Copy link</button>
          <a class="btn btn-secondary btn-small" href="${escapeAttr(share.x)}" target="_blank" rel="noopener">Share on X</a>
          <a class="btn btn-secondary btn-small" href="${escapeAttr(share.linkedin)}" target="_blank" rel="noopener">LinkedIn</a>
          <a class="btn btn-secondary btn-small" href="/r/${escapeAttr(hash)}/og.png">Share image</a>
        </div>
      </div>
    </div>
    <div class="summary-strip">
      <span class="pill"><strong>${counts.pass}</strong> pass</span>
      <span class="pill"><strong>${counts.partial}</strong> need work</span>
      <span class="pill"><strong>${counts.fail}</strong> fail</span>
      <span class="pill">Scored across 11 checks</span>
    </div>
  </section>

  <section class="section wrap" aria-labelledby="fixes-title">
    <h2 class="section-title" id="fixes-title">Fix these first</h2>
    <p class="section-lede">Ranked by the points each fix recovers. Copy the code, ship it, then run the audit again.</p>
    <div class="fixes">${fixes}</div>
  </section>

  <section class="section wrap" aria-labelledby="checks-title">
    <h2 class="section-title" id="checks-title">All 11 checks</h2>
    <p class="section-lede">Each row shows the score, the evidence we found and the fix. Open a check to see the detail.</p>
    <div class="expand-row"><button class="btn btn-secondary btn-small" type="button" data-expand-checks>Expand all</button></div>
    <div class="checks-list">${report.checks.map(checkCard).join('')}</div>
  </section>

  <section class="section wrap" aria-labelledby="share-title">
    <h2 class="section-title" id="share-title">Share card</h2>
    <p class="section-lede">This image is generated for the link preview. Open it directly if you need a file.</p>
    <figure class="og-preview">
      <img src="/r/${escapeAttr(hash)}/og.png" alt="Share card: ${escapeAttr(report.host)} scores ${report.score} out of 100, grade ${escapeAttr(report.grade)}" width="1200" height="630" loading="lazy">
      <figcaption class="form-note">PNG, 1200 × 630. Updates when the report changes.</figcaption>
    </figure>
  </section>

  <section class="wrap">
    <div class="cta-band">
      <div>
        <h2>Check another site.</h2>
        <p>Free, instant and no signup. The same 11 checks, the same evidence.</p>
      </div>
      <a class="btn" href="/#audit">Run another audit</a>
    </div>
  </section>
</main>
${footer(baseUrl)}
${CLIENT_SCRIPT}
</body>
</html>`;
}

export function renderNotFound(baseUrl: string, kind: 'report' | 'page' = 'report'): string {
  const heading = kind === 'report' ? 'Report not found.' : 'Page not found.';
  const message =
    kind === 'report'
      ? 'This report expired, or the link is wrong. Reports stay online for 30 days. Run a fresh audit below.'
      : 'That address does not exist. Check the link, or run a fresh audit below.';
  return `<!doctype html>
<html lang="en">
<head>
${head({
  title: 'Report not found | AgentReady',
  description: 'This AgentReady report expired or never existed. Reports are kept for 30 days.',
  canonical: `${baseUrl}/`,
  image: `${baseUrl}/og.png`,
  type: 'website',
})}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
${header(baseUrl)}
<main id="main" class="wrap">
  <section class="notfound" aria-labelledby="nf-title">
    <p class="eyebrow">404</p>
    <h1 id="nf-title">${escapeHtml(heading)}</h1>
    <p>${escapeHtml(message)}</p>
    ${auditForm()}
  </section>
</main>
${footer(baseUrl)}
${CLIENT_SCRIPT}
</body>
</html>`;
}

export function renderServerError(baseUrl: string): string {
  return `<!doctype html>
<html lang="en">
<head>
${head({
  title: 'Something went wrong | AgentReady',
  description: 'The AgentReady audit service hit an error. Try again in a moment.',
  canonical: `${baseUrl}/`,
  image: `${baseUrl}/og.png`,
  type: 'website',
})}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
${header(baseUrl)}
<main id="main" class="wrap">
  <section class="notfound" aria-labelledby="err-title">
    <p class="eyebrow">Error</p>
    <h1 id="err-title">Something went wrong.</h1>
    <p>The audit service hit an unexpected error. Try again in a moment.</p>
    <p><a class="btn" href="/">Back to AgentReady</a></p>
  </section>
</main>
${footer(baseUrl)}
</body>
</html>`;
}

/** Markdown version of the homepage, served when Accept asks for it. */
export function landingMarkdown(baseUrl: string): string {
  return `# AgentReady

> Free, instant audit that scores how well a website can be read and used by AI agents.

AgentReady checks the path an AI agent takes: crawler access, llms.txt, MCP discovery, Markdown content negotiation, sitemaps, structured data, semantic HTML, content extractability, answer-engine signals, machine interfaces, speed and safety. The result is a score out of 100 and a prioritized list of fixes.

## What we check
${CHECK_DEFINITIONS.map((definition) => `- ${definition.title} (${definition.weight} points): ${definition.why}`).join('\n')}

## Use it
- [Audit a website](${baseUrl}/#audit)
- [API documentation](${baseUrl}/api)
- [OpenAPI description](${baseUrl}/openapi.json)
- [llms.txt](${baseUrl}/llms.txt)

## Facts
- Free, no signup, no paid service.
- Public pages only. One request per URL. robots.txt is respected and login walls are not crossed.
- Reports stay online for 30 days. Only page views are counted; IP addresses are not stored.
`;
}

const CLIENT_SCRIPT = `<script>
(function () {
  var form = document.getElementById('audit');
  var errorBox = document.getElementById('form-error');

  function showError(message) {
    if (errorBox) {
      errorBox.hidden = false;
      errorBox.textContent = message;
      errorBox.focus();
    }
  }

  if (form) {
    form.addEventListener('submit', function (event) {
      if (!window.fetch) return;
      event.preventDefault();
      var input = form.querySelector('input[name="url"]');
      var button = form.querySelector('button[type="submit"]');
      if (!input || !button) return;
      if (errorBox) {
        errorBox.hidden = true;
        errorBox.textContent = '';
      }
      var original = button.textContent;
      button.disabled = true;
      button.textContent = 'Auditing…';
      form.setAttribute('aria-busy', 'true');
      fetch('/api/audit', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ url: input.value })
      })
        .then(function (response) {
          return response.json().then(function (data) {
            if (response.ok && data.hash) {
              window.location.assign('/r/' + data.hash);
              return;
            }
            showError(data.error || 'The audit failed. Check the address and try again.');
          });
        })
        .catch(function () {
          showError('Network error. Check your connection and try again.');
        })
        .then(function () {
          button.disabled = false;
          button.textContent = original;
          form.removeAttribute('aria-busy');
        });
    });
  }

  document.addEventListener('click', function (event) {
    var target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    var copyButton = target.closest('[data-copy]');
    if (copyButton && navigator.clipboard) {
      navigator.clipboard.writeText(copyButton.getAttribute('data-copy') || '').then(function () {
        var original = copyButton.textContent;
        copyButton.textContent = 'Copied';
        window.setTimeout(function () { copyButton.textContent = original; }, 1600);
      });
    }

    var codeButton = target.closest('[data-copy-target]');
    if (codeButton && navigator.clipboard) {
      var source = document.getElementById(codeButton.getAttribute('data-copy-target') || '');
      if (source) {
        navigator.clipboard.writeText(source.textContent || '').then(function () {
          var original = codeButton.textContent;
          codeButton.textContent = 'Copied';
          window.setTimeout(function () { codeButton.textContent = original; }, 1600);
        });
      }
    }

    var expand = target.closest('[data-expand-checks]');
    if (expand) {
      var items = document.querySelectorAll('details.check');
      var anyClosed = Array.prototype.some.call(items, function (item) { return !item.open; });
      Array.prototype.forEach.call(items, function (item) { item.open = anyClosed; });
      expand.textContent = anyClosed ? 'Collapse all' : 'Expand all';
    }
  });
})();
</script>`;
