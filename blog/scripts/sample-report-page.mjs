// The delivered sample report page: /sample-report/.
//
// It is built from the JSON that scripts/measure-sample.mjs wrote on the day of
// the build, not from an older run. Every number on the page comes from that
// file: the score, the points per check, the raw values and the fix order.

const esc = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const stamp = (iso) => {
  const d = new Date(iso);
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
};

export function renderSampleReport(report, base) {
  const url = report.url || "https://www.netlify.com/";
  const host = report.host || new URL(url).host;
  const checks = report.checks || [];
  const max = checks.reduce((sum, c) => sum + (c.maxScore || 0), 0);
  const got = checks.reduce((sum, c) => sum + (c.score || 0), 0);
  const fixes = report.fixes || [];
  const checkedAt = report.fetchedAt || new Date().toISOString();

  const rows = checks
    .map(
      (c) => `<tr>
<td><code>${esc(c.id)}</code><br><span class="muted">${esc(c.title)}</span></td>
<td class="num">${c.score} / ${c.maxScore}</td>
<td><span class="tag ${c.status === "pass" ? "ok" : c.status === "partial" ? "part" : "bad"}">${esc(c.status)}</span></td>
<td>${esc(c.summary)}</td>
</tr>
<tr class="ev"><td colspan="4"><ul>${(c.evidence || [])
        .map((row) => `<li><span class="lab">${esc(row.label)}</span> <code>${esc(row.value)}</code></li>`)
        .join("")}</ul></td></tr>`,
    )
    .join("\n");

  const fixItems = fixes
    .map(
      (fix, index) => `<li><strong>${index + 1}. ${esc(fix.title)}</strong><p>${esc(fix.detail)}</p>${
        fix.code ? `<pre><code>${esc(fix.code)}</code></pre>` : ""
      }</li>`,
    )
    .join("\n");

  const canonical = `${base}/sample-report/`;
  const body = `<div class="wrap">
<header class="site"><a class="brand" href="${base}/">CodeRed Engineering</a>
<nav class="top"><a href="${base}/audit/">Audit</a> <a href="${base}/llms-txt-checker/">Checker</a> <a href="${base}/sample-report/">Sample report</a> <a href="${base}/products/">Products</a></nav></header>
<main id="main">
<article class="article-body">
<p class="crumbs"><a href="${base}/">Home</a> / <a href="${base}/audit/">Audit</a> / Sample report</p>
<h1>Sample report: ${esc(host)}</h1>
<p class="lead">This is the whole report a buyer receives, run by the same eleven checks the audit uses. The site is <strong>${esc(host)}</strong>, a public site we do not work for. It is not a customer, it did not pay, and it did not ask for this run.</p>
<div class="scorebox">
<div><span class="big">${report.score}</span><span class="of"> / 100</span><div class="muted">grade ${esc(report.grade)}, rounded from ${got} of ${max} points</div></div>
<dl>
<dt>URL measured</dt><dd><code>${esc(url)}</code></dd>
<dt>Run at</dt><dd>${esc(stamp(checkedAt))}</dd>
<dt>Points earned</dt><dd>${got} of ${max} across ${checks.length} checks</dd>
<dt>Engine</dt><dd>agentready-core ${esc(report.version || "0.1.0")}</dd>
</dl>
</div>

<h2>The eleven checks, with their points</h2>
<p>Each row shows the points the check earned, its state, and one line of what it found. The list under each row is the raw value behind the finding, unchanged.</p>
<table class="checks">
<thead><tr><th>Check</th><th class="num">Points</th><th>State</th><th>What it found</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>

<h2>The fix order</h2>
<p>${fixes.length} fix${fixes.length === 1 ? "" : "es"} came out of this run, in the order the report gives them: the cheap points first, then the ones that need a change to the site.</p>
<ol class="fixes">
${fixItems}
</ol>

<h2>What this page does not show</h2>
<p>No customer report is published. This is the format, measured on a public site. The audit repeats the same run on your site, adds the written <code>llms.txt</code> and the exact <code>robots.txt</code> lines, and re-checks within 7 days.</p>
<p class="meta">The same run behind this page: <a href="${base}/audit/">the $149 audit</a>, <a href="${base}/llms-txt-checker/">the free llms.txt checker</a>, and <a href="${base}/products/">the product pages</a>.</p>
</article>
</main>
<footer class="site"><div class="wrap"><p>CodeRed Engineering · <a href="${base}/audit/">Audit</a> · <a href="${base}/llms-txt-checker/">Checker</a> · <a href="${base}/products/">Products</a></p></div></footer>
</div>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sample report: ${esc(host)} · CodeRed Engineering Blog</title>
<meta name="description" content="A complete AI-readiness audit of ${esc(host)}, measured on ${esc(stamp(checkedAt))}: ${checks.length} checks, ${report.score} of 100, every raw value and the fix order.">
<link rel="canonical" href="${canonical}">
<meta name="robots" content="index,follow">
<style>
:root{--ink:#17181c;--muted:#5c6068;--line:#e2e3e7;--bg:#fdfdfc;--panel:#f5f5f3;--accent:#1b4d3e}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.65 ui-serif,Georgia,"Times New Roman",serif}
a{color:var(--accent);text-underline-offset:3px}
.wrap{max-width:52rem;margin:0 auto;padding:0 1.25rem}
header.site{border-bottom:1px solid var(--line);display:flex;flex-wrap:wrap;gap:.5rem 1.25rem;align-items:baseline;justify-content:space-between;padding:.9rem 1.25rem}
.brand{font:600 1.05rem/1.2 ui-sans-serif,system-ui,sans-serif;text-decoration:none;color:var(--ink)}
nav.top{display:flex;gap:1rem;font:500 .9rem/1.3 ui-sans-serif,system-ui,sans-serif}
main{padding:1.5rem 0 2rem}
.crumbs{font:400 .85rem/1.4 ui-sans-serif,system-ui,sans-serif;color:var(--muted)}
h1{font:700 1.9rem/1.2 ui-sans-serif,system-ui,sans-serif;letter-spacing:-.02em;margin:.4rem 0 .8rem}
h2{font:600 1.25rem/1.3 ui-sans-serif,system-ui,sans-serif;margin:2rem 0 .6rem}
.lead{font-size:1.05rem}
.muted{color:var(--muted)}
.scorebox{display:flex;flex-wrap:wrap;gap:1.5rem 2.5rem;border:1px solid var(--line);background:#fff;padding:1.1rem 1.25rem;margin:1.25rem 0}
.big{font:700 3rem/1 ui-sans-serif,system-ui,sans-serif}
.of{font:600 1.2rem/1 ui-sans-serif,system-ui,sans-serif;color:var(--muted)}
.scorebox dl{display:grid;grid-template-columns:max-content 1fr;gap:.25rem 1rem;margin:0;font:400 .9rem/1.5 ui-sans-serif,system-ui,sans-serif}
.scorebox dt{color:var(--muted)}
.scorebox dd{margin:0}
table.checks{width:100%;border-collapse:collapse;font:400 .9rem/1.5 ui-sans-serif,system-ui,sans-serif}
table.checks th,table.checks td{border-top:1px solid var(--line);padding:.5rem .4rem;text-align:left;vertical-align:top}
table.checks th{background:var(--panel);font-weight:600}
.num{text-align:right;white-space:nowrap}
.ev td{background:#fff}
.ev ul{margin:.1rem 0 .5rem;padding-left:1rem;font:400 .82rem/1.55 ui-monospace,SFMono-Regular,Menlo,monospace}
.ev .lab{color:var(--muted)}
.tag{font:600 .76rem/1.4 ui-sans-serif,system-ui,sans-serif;padding:.1rem .4rem;border:1px solid var(--line)}
.tag.ok{color:#1b4d3e;background:#e7efeb}
.tag.part{color:#7a3b12;background:#fbf1e7}
.tag.bad{color:#7a1b1b;background:#fbeaea}
pre{background:var(--panel);border:1px solid var(--line);padding:.7rem .8rem;overflow:auto;font:400 .8rem/1.5 ui-monospace,SFMono-Regular,Menlo,monospace}
ol.fixes{font:400 .95rem/1.6 ui-sans-serif,system-ui,sans-serif;padding-left:1.2rem}
ol.fixes p{margin:.2rem 0 .8rem;color:var(--muted)}
.meta{font:400 .9rem/1.6 ui-sans-serif,system-ui,sans-serif;color:var(--muted)}
footer.site{border-top:1px solid var(--line);padding:1rem 0;font:400 .9rem/1.5 ui-sans-serif,system-ui,sans-serif;color:var(--muted)}
</style>
</head>
<body>
${body}
</body>
</html>
`;
}
