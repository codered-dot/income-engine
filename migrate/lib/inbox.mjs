// Static /inbox/ page: reads the committed data/proposals/today.json and shows
// each draft with a copy button. No server, no login, no send action.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function moneyText(draft) {
  return draft.price || (draft.amountEur != null ? `€${draft.amountEur} EUR` : "Price on request");
}

function draftCard(draft, escaped = true) {
  const e = escaped ? escapeHtml : (v) => String(v ?? "");
  const id = e(draft.id || `draft-${draft.rank || ""}`);
  const title = e(draft.title || "Untitled job");
  const url = e(draft.url || "");
  const source = e(draft.sourceName || draft.source || "Public source");
  const company = draft.company ? ` · ${e(draft.company)}` : "";
  return `<article class="card" id="${id}">
  <div class="card-top">
    <span class="badge">DRAFT — you send it</span>
    <span class="meta">#${e(draft.rank ?? "")} · score ${e(draft.score ?? "—")} · ${e(draft.serviceName || draft.serviceId || "service")}</span>
  </div>
  <h2><a href="${url}" target="_blank" rel="noopener noreferrer">${title}</a></h2>
  <p class="source">Source: ${source}${company}</p>
  <dl class="facts">
    <div><dt>Our price</dt><dd>${e(moneyText(draft))}</dd></div>
    <div><dt>Delivery</dt><dd>${e(draft.delivery || "—")}</dd></div>
    <div><dt>State</dt><dd>Not sent. Copy it and send it yourself.</dd></div>
  </dl>
  <pre class="proposal" id="text-${id}">${e(draft.proposal || "")}</pre>
  <div class="actions">
    <button type="button" class="copy" data-copy="${id}">Copy proposal</button>
    <a class="open" href="${url}" target="_blank" rel="noopener noreferrer">Open job link</a>
    <span class="copy-status" role="status" aria-live="polite"></span>
  </div>
  <p class="credit">${e(draft.attribution || "")}</p>
</article>`;
}

function summaryText(data) {
  const t = data?.totals || {};
  const parts = [];
  if (t.seen != null) parts.push(`${t.seen} jobs seen`);
  if (t.newJobs != null) parts.push(`${t.newJobs} fresh added`);
  if (t.drafts != null) parts.push(`${t.drafts} drafts`);
  if (t.refused != null) parts.push(`${t.refused} refusals`);
  if (t.sources != null) parts.push(`${t.sources} sources`);
  return parts.join(" · ");
}

export function renderInboxHtml(data, { origin = "https://codered-dot.github.io/income-engine" } = {}) {
  const drafts = Array.isArray(data?.drafts) ? data.drafts : [];
  const generated = data?.generatedAt ? String(data.generatedAt) : "not recorded";
  const rhythm = data?.rhythm?.nextPassAt ? `Next pass: ${data.rhythm.nextPassAt}` : "";
  const cards = drafts.length
    ? drafts.map((d, index) => draftCard({ ...d, rank: d.rank ?? index + 1 })).join("\n")
    : `<div class="empty"><strong>No drafts today.</strong><p>Nothing is ready to send. The pipeline runs again on the next pass.</p></div>`;
  const embedded = JSON.stringify(data || null).replace(/</g, "\\u003c");
  const pageUrl = `${origin}/inbox/`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Proposal drafts — you send it</title>
<meta name="description" content="Private proposal inbox. Every item is a draft; a person sends it.">
<style>
  :root { color-scheme: light; --ink:#17211c; --muted:#56645c; --line:#d8e2db; --bg:#f5f7f4; --card:#ffffff; --accent:#1f6f54; --warn:#7a3e00; --warn-bg:#fff4df; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--ink); font:16px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif; }
  header { background:#14251d; color:#fff; padding:18px 20px; }
  header .wrap, main, footer .wrap { max-width:940px; margin:0 auto; }
  header h1 { font-size:1.3rem; margin:0 0 4px; letter-spacing:.01em; }
  header p { margin:0; color:#cfe1d7; font-size:.92rem; }
  .state { display:inline-block; margin-top:10px; padding:6px 10px; border-radius:6px; background:var(--warn-bg); color:var(--warn); font-weight:700; font-size:.86rem; letter-spacing:.02em; }
  main { padding:22px 20px 40px; }
  .summary { background:#e9f1ec; border:1px solid var(--line); border-radius:10px; padding:12px 14px; margin-bottom:18px; font-size:.92rem; color:#284235; }
  .summary p { margin:0 0 4px; }
  .summary p:last-child { margin-bottom:0; }
  .card { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:18px; margin:0 0 18px; box-shadow:0 1px 2px rgba(16,40,28,.04); }
  .card-top { display:flex; flex-wrap:wrap; gap:8px; align-items:center; justify-content:space-between; margin-bottom:6px; }
  .badge { display:inline-block; background:var(--warn-bg); color:var(--warn); border:1px solid #ecc88f; border-radius:999px; padding:3px 9px; font-weight:700; font-size:.78rem; letter-spacing:.02em; text-transform:uppercase; }
  .meta { color:var(--muted); font-size:.82rem; }
  .card h2 { font-size:1.12rem; line-height:1.35; margin:4px 0 4px; }
  .card h2 a { color:var(--ink); text-decoration-thickness:1px; text-underline-offset:3px; }
  .source { color:var(--muted); font-size:.88rem; margin:0 0 10px; }
  .facts { display:flex; flex-wrap:wrap; gap:10px 22px; margin:0 0 12px; padding:10px 12px; background:#f7faf8; border-radius:8px; border:1px solid #e5ece7; }
  .facts div { min-width:120px; }
  .facts dt { color:var(--muted); font-size:.74rem; text-transform:uppercase; letter-spacing:.04em; margin:0; }
  .facts dd { margin:2px 0 0; font-weight:600; font-size:.9rem; }
  .proposal { white-space:pre-wrap; word-wrap:break-word; background:#fbfcfb; border:1px solid var(--line); border-left:3px solid var(--accent); border-radius:6px; padding:12px 14px; margin:0 0 12px; font:15px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif; }
  .actions { display:flex; flex-wrap:wrap; gap:10px; align-items:center; }
  button.copy, a.open { appearance:none; border:1px solid var(--accent); border-radius:8px; padding:9px 13px; font:600 .9rem/1 ui-sans-serif,system-ui,sans-serif; text-decoration:none; cursor:pointer; }
  button.copy { background:var(--accent); color:#fff; }
  button.copy:hover { background:#175741; }
  a.open { background:#fff; color:var(--accent); }
  .copy-status { font-size:.84rem; color:var(--accent); min-height:1.2em; }
  .credit { color:var(--muted); font-size:.78rem; margin:10px 0 0; }
  .empty { background:#fff; border:1px dashed var(--line); border-radius:12px; padding:24px; text-align:center; }
  footer { border-top:1px solid var(--line); color:var(--muted); font-size:.82rem; padding:16px 20px 30px; }
  footer a { color:var(--accent); }
  @media (max-width:560px) { .card { padding:14px; } .proposal { font-size:14px; } }
</style>
</head>
<body>
<header>
  <div class="wrap">
    <h1>Proposal inbox</h1>
    <p>Static page. No server, no login. It reads <code>data/proposals/today.json</code>.</p>
    <div class="state">DRAFT — YOU SEND IT. Nothing on this page is sent automatically.</div>
  </div>
</header>
<main>
  <div class="summary">
    <p><strong>${drafts.length === 1 ? "1 draft ready" : `${drafts.length} drafts ready`}.</strong> Open the job link, copy the proposal, paste it on the job page, check it once, then send it yourself.</p>
    <p>Generated: ${escapeHtml(generated)}${rhythm ? ` · ${escapeHtml(rhythm)}` : ""}</p>
    <p>${escapeHtml(summaryText(data))}</p>
  </div>
  <div id="drafts">
${cards}
  </div>
</main>
<footer>
  <div class="wrap">
    <p>This page has no send button. A proposal reaches a person only when you send it from the job link. Machine-readable file: <a href="../data/proposals/today.json">data/proposals/today.json</a>.</p>
  </div>
</footer>
<script id="proposals-data" type="application/json">${embedded}</script>
<script>
(function () {
  var fallback = null;
  try { fallback = JSON.parse(document.getElementById('proposals-data').textContent || 'null'); } catch (e) {}
  var current = fallback;
  var E = function (v) { return String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); };
  function money(d) { return d.price || (d.amountEur != null ? '€' + d.amountEur + ' EUR' : 'Price on request'); }
  function card(d, i) {
    var rank = d.rank == null ? i + 1 : d.rank;
    var id = E(d.id || 'draft-' + rank);
    var url = E(d.url || '');
    return '<article class="card" id="' + id + '"><div class="card-top"><span class="badge">DRAFT — you send it</span><span class="meta">#' + E(rank) + ' · score ' + E(d.score == null ? '—' : d.score) + ' · ' + E(d.serviceName || d.serviceId || 'service') + '</span></div>' +
      '<h2><a href=\'' + url + '\' target="_blank" rel="noopener noreferrer">' + E(d.title || 'Untitled job') + '</a></h2>' +
      '<p class="source">Source: ' + E(d.sourceName || d.source || 'Public source') + (d.company ? ' · ' + E(d.company) : '') + '</p>' +
      '<dl class="facts"><div><dt>Our price</dt><dd>' + E(money(d)) + '</dd></div><div><dt>Delivery</dt><dd>' + E(d.delivery || '—') + '</dd></div><div><dt>State</dt><dd>Not sent. Copy it and send it yourself.</dd></div></dl>' +
      '<pre class="proposal" id="text-' + id + '">' + E(d.proposal || '') + '</pre>' +
      '<div class="actions"><button type="button" class="copy" data-copy="' + id + '">Copy proposal</button><a class="open" href=\'' + url + '\' target="_blank" rel="noopener noreferrer">Open job link</a><span class="copy-status" role="status" aria-live="polite"></span></div>' +
      '<p class="credit">' + E(d.attribution || '') + '</p></article>';
  }
  function render(data) {
    current = data;
    var host = document.getElementById('drafts');
    if (!host) return;
    var drafts = Array.isArray(data && data.drafts) ? data.drafts : [];
    host.innerHTML = drafts.length ? drafts.map(card).join('') : '<div class="empty"><strong>No drafts today.</strong><p>Nothing is ready to send. The pipeline runs again on the next pass.</p></div>';
    wire();
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.left = '-9999px';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy') ? resolve() : reject(new Error('copy failed')); } catch (e) { reject(e); }
      document.body.removeChild(ta);
    });
  }
  function wire() {
    document.querySelectorAll('button.copy').forEach(function (btn) {
      if (btn.dataset.wired) return;
      btn.dataset.wired = '1';
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-copy');
        var drafts = Array.isArray(current && current.drafts) ? current.drafts : [];
        var draft = drafts.find(function (d, i) { return String(d.id || ('draft-' + (d.rank == null ? i + 1 : d.rank))) === id; });
        var text = draft && draft.proposal ? draft.proposal : (document.getElementById('text-' + id) || {}).textContent || '';
        var status = btn.parentElement ? btn.parentElement.querySelector('.copy-status') : null;
        copyText(text).then(function () {
          if (status) status.textContent = 'Copied. Paste it on the job page and send it yourself.';
        }).catch(function () {
          if (status) status.textContent = 'Copy failed. Select the text above and copy it.';
        });
      });
    });
  }
  wire();
  fetch('../data/proposals/today.json', { cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function (data) { if (data && Array.isArray(data.drafts)) render(data); })
    .catch(function () { /* keep the pre-rendered drafts if the fetch fails */ });
})();
</script>
</body>
</html>
`;
}

export async function writeInbox({ root, outDir, origin }) {
  const canonical = join(root, "data/proposals/today.json");
  let data = null;
  if (existsSync(canonical)) {
    try { data = JSON.parse(await readFile(canonical, "utf8")); } catch (error) {
      console.error(`inbox: could not parse data/proposals/today.json: ${error.message}`);
    }
  }
  const inboxDir = join(outDir, "inbox");
  await mkdir(inboxDir, { recursive: true });
  const dataDir = join(outDir, "data/proposals");
  await mkdir(dataDir, { recursive: true });
  if (data) {
    await writeFile(join(dataDir, "today.json"), JSON.stringify(data, null, 2) + "\n");
  }
  const html = renderInboxHtml(data, { origin });
  await writeFile(join(inboxDir, "index.html"), html);
  return { page: join(inboxDir, "index.html"), drafts: Array.isArray(data?.drafts) ? data.drafts.length : 0 };
}
