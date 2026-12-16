// Stage 8: public proof page for the llms.txt + robots.txt generators.
// Reads the committed output of one real generator run and writes:
//   /proof/llms-robots/index.html
//   /proof/llms-robots/llms.txt
//   /proof/llms-robots/robots.txt
// Nothing is generated or invented at build time; the files are the real run.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const DATA = join(ROOT, "migrate/proof/llms-robots");

const esc = (s) => String(s ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;");

export async function writeProofPages({ outDir, origin }) {
  const base = String(origin || "https://codered-dot.github.io/income-engine").replace(/\/+$/, "");
  const [llms, robots, runRaw] = await Promise.all([
    readFile(join(DATA, "llms.txt"), "utf8"),
    readFile(join(DATA, "robots.txt"), "utf8"),
    readFile(join(DATA, "run.json"), "utf8"),
  ]);
  const run = JSON.parse(runRaw);
  const dir = join(outDir, "proof/llms-robots");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "llms.txt"), llms);
  await writeFile(join(dir, "robots.txt"), robots);

  const rows = (run.log || []).map((row) => `<tr>
        <td><code>${esc(row.url)}</code></td>
        <td>${esc(row.status)}</td>
        <td>${esc(row.contentType || "")}</td>
        <td>${esc(row.bytes)}</td>
      </tr>`).join("\n      ");
  const pages = (run.pages || []).map((p) => `<li><a href="${esc(p.url)}" rel="noopener">${esc(p.title)}</a> — ${esc(p.note || "")}</li>`).join("\n        ");
  const generatedAt = esc(run.generatedAt || "");
  const site = esc(run.site || "");

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>llms.txt + robots.txt generator output — real run — CodeRed Engine</title>
<meta name="description" content="One real run of the free llms.txt and AI-crawler robots.txt generators on hire.codered-engine.workers.dev, with the fetched pages, HTTP statuses and raw output files.">
<meta name="robots" content="index,follow">
<link rel="canonical" href="${esc(base)}/proof/llms-robots/">
<style>
:root{--ink:#101418;--mut:#59636d;--line:#e2e7ec;--soft:#f6f8fa;--accent:#0b4bd0;--ok:#0a7a3f}
*{box-sizing:border-box}body{margin:0;background:#fff;color:var(--ink);font:17px/1.62 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
.wrap{max-width:860px;margin:0 auto;padding:0 20px}a{color:var(--accent)}
header{border-bottom:1px solid var(--line)}header .wrap{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 20px}
.brand{font-weight:700;text-decoration:none;color:var(--ink)}nav a{margin-left:14px;font-size:14px}
main{padding:34px 0 10px}h1{font-size:clamp(27px,5.5vw,38px);line-height:1.15;letter-spacing:-.02em;margin:0 0 12px}
.lead{font-size:18px;color:#2a333b}.meta{color:var(--mut);font-size:15px}
h2{font-size:23px;margin:38px 0 8px;letter-spacing:-.01em}h3{font-size:18px;margin:24px 0 6px}
table{border-collapse:collapse;width:100%;font-size:14px;margin:12px 0}th,td{border:1px solid var(--line);padding:8px 10px;text-align:left;vertical-align:top}th{background:var(--soft)}
pre{background:var(--soft);border:1px solid var(--line);border-radius:10px;padding:16px;overflow:auto;font:13.5px/1.55 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:pre-wrap;word-break:break-word}
.note{background:var(--soft);border-left:3px solid var(--accent);padding:12px 15px;border-radius:0 8px 8px 0;font-size:15.5px}
ul{padding-left:22px}li{margin:6px 0}footer{border-top:1px solid var(--line);margin:42px 0 0;padding:18px 0 50px;color:var(--mut);font-size:14px}
code{font:13.5px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
</style>
</head>
<body>
<header><div class="wrap"><a class="brand" href="${esc(base)}/">CodeRed Engine</a><nav><a href="${esc(base)}/hire/">Hire</a><a href="${esc(base)}/tools/">Free tools</a></nav></div></header>
<main><div class="wrap">
  <h1>llms.txt + robots.txt generator output — one real run</h1>
  <p class="lead">This page shows the unedited output of my free generators on <a href="${site}" rel="noopener">${site}</a>. A stranger can open the source pages, repeat the run and compare every line.</p>
  <p class="meta">Run at ${generatedAt} · ${(run.pages || []).length} pages fetched · ${(run.log || []).length} HTTP requests · raw files: <a href="llms.txt">llms.txt</a> and <a href="robots.txt">robots.txt</a></p>

  <div class="note">No score is claimed here and no ranking is promised. The llms.txt file is built only from titles and descriptions on the fetched pages. The robots.txt block is generated from a rule table, not by a model.</div>

  <h2>1. What the generator fetched</h2>
  <table>
    <thead><tr><th>URL</th><th>HTTP</th><th>Content-Type</th><th>Bytes</th></tr></thead>
    <tbody>
      ${rows}
    </tbody>
  </table>
  <p class="meta">Pages included in llms.txt (titles and notes come from the pages themselves):</p>
  <ul>
        ${pages}
  </ul>

  <h2>2. Generated llms.txt</h2>
  <p class="meta">Raw file: <a href="llms.txt">/proof/llms-robots/llms.txt</a> · generated by the <a href="${esc(base)}/tools/llms-txt-generator/">free llms.txt generator</a>.</p>
  <pre><code>${esc(llms)}</code></pre>

  <h2>3. Generated robots.txt block</h2>
  <p class="meta">Raw file: <a href="robots.txt">/proof/llms-robots/robots.txt</a> · generated by the <a href="${esc(base)}/tools/ai-crawler-policy-generator/">AI crawler policy generator</a> with OAI-SearchBot, ChatGPT-User, PerplexityBot and Amazonbot ticked, search visibility on, and the site's sitemap URL.</p>
  <pre><code>${esc(robots)}</code></pre>

  <h2>4. Repeat it</h2>
  <p>Open the <a href="${esc(base)}/tools/llms-txt-generator/">llms.txt generator</a> or the <a href="${esc(base)}/tools/ai-crawler-policy-generator/">AI crawler policy generator</a>, enter the same URL and compare the output. The generator code is in the public repository: <a href="https://github.com/codered-dot/income-engine" rel="noopener">codered-dot/income-engine</a>.</p>
  <p>If you want a person to run the checks on your site and write the files for you, the <a href="${esc(base)}/hire/">GEO audit</a> is a fixed-price one-time purchase.</p>

  <footer><p>CodeRed Engine · one person, who runs the checks and signs the report.</p><p>Static page on GitHub Pages. No cookies, no tracker, no analytics, no external font, no script.</p></footer>
</div></main>
</body>
</html>
`;
  await writeFile(join(dir, "index.html"), html);
  return { dir, pages: (run.pages || []).length, requests: (run.log || []).length };
}
