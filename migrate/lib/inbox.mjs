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

function deriveDigest(data) {
  const drafts = Array.isArray(data?.drafts) ? data.drafts : [];
  const records = Array.isArray(data?.outcomes?.records) ? data.outcomes.records : [];
  const marked = new Set(records.filter((r) => r && r.draftId && r.status).map((r) => String(r.draftId)));
  const waitingOnMe = drafts.filter((d) => !marked.has(String(d.id ?? d.jobId))).length;
  const best = drafts.slice().sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0))[0] || null;
  const generated = data?.generatedAt ? String(data.generatedAt) : "";
  const date = generated ? generated.slice(0, 10) : (data?.digest?.date || "not recorded");
  const jobsSeen = data?.totals?.seen != null ? data.totals.seen : (data?.digest?.jobsSeen ?? 0);
  const bestDraftReason = best
    ? `Highest fit score (${best.score == null ? "—" : best.score}/100) for ${best.serviceName || best.serviceId || "service"} at ${moneyText(best)}, from ${best.sourceName || best.source || "source"}.`
    : "No draft passed the quality gate on this run.";
  const refusals = data?.refusals || data?.digest?.refusals || null;
  return { date, jobsSeen, draftsReady: drafts.length, waitingOnMe, bestDraft: best, bestDraftReason, refusals };
}

function refusalRowsHtml(refusals, e = escapeHtml) {
  if (!refusals || !Array.isArray(refusals.codes) || !refusals.codes.length) return "";
  const codeRows = refusals.codes.map((row) =>
    `<tr><td>${e(row.label || row.code)} <span class="code-key">${e(row.code)}</span></td><td class="num">${e(row.count)}</td></tr>`
  ).join("");
  const top = Array.isArray(refusals.topFitSubReasons) ? refusals.topFitSubReasons : [];
  const topRows = top.map((row) =>
    `<li><span>${e(row.reason)}</span> <strong>${e(row.count)}</strong></li>`
  ).join("");
  const other = Number(refusals.otherFitRejects || 0);
  const unusable = Array.isArray(refusals.unusableSources) ? refusals.unusableSources : [];
  const unusableHtml = unusable.length
    ? `<ul class="unusable-list">${unusable.map((s) => `<li><strong>${e(s.name || s.id)}</strong>: ${e(s.detail || `${s.seen || 0} seen, 0 drafts`)}</li>`).join("")}</ul>`
    : `<p class="muted">Every source produced at least one usable draft on this run.</p>`;
  return `<div class="refusal-block" id="refusals">
    <h3>Refusals by code</h3>
    <table class="refusal-table">
      <thead><tr><th scope="col">Refusal code</th><th scope="col" class="num">Count</th></tr></thead>
      <tbody>${codeRows}</tbody>
    </table>
    <p class="refusal-note">Codes count jobs seen on this run. Raw duplicates removed before counting: ${e(refusals.duplicatesWithinSource ?? 0)}.</p>
    <h3>Top five fit-reject sub-reasons</h3>
    ${topRows ? `<ol class="fit-list">${topRows}</ol>` : `<p class="muted">No fit rejects on this run.</p>`}
    ${other > 0 ? `<p class="refusal-note">Other fit-reject sub-reasons: ${e(other)}.</p>` : ""}
    <h3>Sources with nothing usable</h3>
    ${unusableHtml}
  </div>`;
}

function digestSectionHtml(digest) {
  const best = digest.bestDraft;
  const bestHtml = best
    ? `<p class="best"><span class="label">Best draft:</span> <a href="${escapeHtml(best.url || "")}" target="_blank" rel="noopener noreferrer">${escapeHtml(best.title || "Untitled job")}</a> <span class="meta">${escapeHtml(moneyText(best))} · score ${escapeHtml(best.score ?? "—")}</span></p>`
    : "";
  return `<section class="digest" id="digest" aria-label="Daily digest">
  <h2>Daily digest</h2>
  <dl class="digest-grid">
    <div><dt>Date</dt><dd>${escapeHtml(digest.date)}</dd></div>
    <div><dt>Jobs seen</dt><dd>${escapeHtml(digest.jobsSeen)}</dd></div>
    <div><dt>Drafts ready</dt><dd>${escapeHtml(digest.draftsReady)}</dd></div>
    <div><dt>Waiting on me</dt><dd>${escapeHtml(digest.waitingOnMe)}</dd></div>
  </dl>
  ${bestHtml}
  <p class="reason">${escapeHtml(digest.bestDraftReason)}</p>
  ${refusalRowsHtml(digest.refusals)}
</section>`;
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
  const digest = deriveDigest(data);
  const digestHtml = digestSectionHtml(digest);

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
  .digest { background:#fff; border:1px solid var(--line); border-left:4px solid var(--accent); border-radius:12px; padding:16px 18px; margin:0 0 18px; }
  .digest h2 { margin:0 0 10px; font-size:1.05rem; }
  .digest-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:10px; margin:0 0 12px; }
  .digest-grid div { background:#f7faf8; border:1px solid #e5ece7; border-radius:8px; padding:8px 10px; }
  .digest-grid dt { margin:0; color:var(--muted); font-size:.72rem; text-transform:uppercase; letter-spacing:.04em; }
  .digest-grid dd { margin:2px 0 0; font-weight:700; font-size:1.1rem; }
  .digest .best { margin:0 0 4px; font-size:.95rem; }
  .digest .best a { color:var(--ink); }
  .digest .label { font-weight:700; }
  .digest .reason { margin:0; color:var(--muted); font-size:.9rem; }
  .refusal-block { margin-top:14px; padding-top:12px; border-top:1px solid var(--line); }
  .refusal-block h3 { margin:12px 0 6px; font-size:.92rem; }
  .refusal-table { border-collapse:collapse; width:100%; max-width:520px; margin:4px 0 6px; font-size:.88rem; }
  .refusal-table th, .refusal-table td { border-bottom:1px solid #e5ece7; padding:5px 8px; text-align:left; }
  .refusal-table th { background:#f7faf8; color:var(--muted); font-weight:600; }
  .refusal-table .num { text-align:right; font-variant-numeric:tabular-nums; font-weight:700; }
  .code-key { color:var(--muted); font:12px ui-monospace,SFMono-Regular,Menlo,monospace; margin-left:4px; }
  .refusal-note { margin:4px 0 8px; color:var(--muted); font-size:.8rem; }
  .fit-list, .unusable-list { margin:4px 0 8px; padding-left:20px; font-size:.86rem; }
  .fit-list li, .unusable-list li { margin:3px 0; }
  .fit-list span { margin-right:6px; }
  .muted { color:var(--muted); font-size:.86rem; }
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
  @media (max-width:560px) { .digest-grid { grid-template-columns:repeat(2,minmax(0,1fr)); } .card { padding:14px; } .proposal { font-size:14px; } }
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
${digestHtml}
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
    <p>This page has no send button. A proposal reaches a person only when you send it from the job link. Machine-readable files: <a href="../data/proposals/today.json">data/proposals/today.json</a> and <a href="../data/proposals/refusals.json">data/proposals/refusals.json</a>.</p>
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
  function deriveDigest(data) {
    var drafts = Array.isArray(data && data.drafts) ? data.drafts : [];
    var records = Array.isArray(data && data.outcomes && data.outcomes.records) ? data.outcomes.records : [];
    var marked = {};
    records.forEach(function (r) { if (r && r.draftId && r.status) marked[String(r.draftId)] = true; });
    var waiting = drafts.filter(function (d) { return !marked[String(d.id == null ? d.jobId : d.id)]; }).length;
    var best = drafts.slice().sort(function (a, b) { return (Number(b.score) || 0) - (Number(a.score) || 0); })[0] || null;
    var generated = data && data.generatedAt ? String(data.generatedAt) : '';
    return {
      date: generated ? generated.slice(0, 10) : 'not recorded',
      jobsSeen: data && data.totals && data.totals.seen != null ? data.totals.seen : 0,
      draftsReady: drafts.length,
      waitingOnMe: waiting,
      bestDraft: best,
      bestDraftReason: best
        ? 'Highest fit score (' + (best.score == null ? '—' : best.score) + '/100) for ' + (best.serviceName || best.serviceId || 'service') + ' at ' + money(best) + ', from ' + (best.sourceName || best.source || 'source') + '.'
        : 'No draft passed the quality gate on this run.',
      refusals: (data && (data.refusals || (data.digest && data.digest.refusals))) || null
    };
  }
  function refusalRowsHtml(refusals) {
    if (!refusals || !Array.isArray(refusals.codes) || !refusals.codes.length) return '';
    var codeRows = refusals.codes.map(function (row) {
      return '<tr><td>' + E(row.label || row.code) + ' <span class="code-key">' + E(row.code) + '</span></td><td class="num">' + E(row.count) + '</td></tr>';
    }).join('');
    var top = Array.isArray(refusals.topFitSubReasons) ? refusals.topFitSubReasons : [];
    var topRows = top.map(function (row) { return '<li><span>' + E(row.reason) + '</span> <strong>' + E(row.count) + '</strong></li>'; }).join('');
    var other = Number(refusals.otherFitRejects || 0);
    var unusable = Array.isArray(refusals.unusableSources) ? refusals.unusableSources : [];
    var unusableHtml = unusable.length
      ? '<ul class="unusable-list">' + unusable.map(function (s) { return '<li><strong>' + E(s.name || s.id) + '</strong>: ' + E(s.detail || ((s.seen || 0) + ' seen, 0 drafts')) + '</li>'; }).join('') + '</ul>'
      : '<p class="muted">Every source produced at least one usable draft on this run.</p>';
    return '<div class="refusal-block" id="refusals"><h3>Refusals by code</h3>' +
      '<table class="refusal-table"><thead><tr><th scope="col">Refusal code</th><th scope="col" class="num">Count</th></tr></thead><tbody>' + codeRows + '</tbody></table>' +
      '<p class="refusal-note">Codes count jobs seen on this run. Raw duplicates removed before counting: ' + E(refusals.duplicatesWithinSource == null ? 0 : refusals.duplicatesWithinSource) + '.</p>' +
      '<h3>Top five fit-reject sub-reasons</h3>' + (topRows ? '<ol class="fit-list">' + topRows + '</ol>' : '<p class="muted">No fit rejects on this run.</p>') +
      (other > 0 ? '<p class="refusal-note">Other fit-reject sub-reasons: ' + E(other) + '.</p>' : '') +
      '<h3>Sources with nothing usable</h3>' + unusableHtml + '</div>';
  }
  function digestSectionHtml(d) {
    var best = d.bestDraft;
    var bestHtml = best
      ? '<p class="best"><span class="label">Best draft:</span> <a href=\'' + E(best.url || '') + '\' target="_blank" rel="noopener noreferrer">' + E(best.title || 'Untitled job') + '</a> <span class="meta">' + E(money(best)) + ' · score ' + E(best.score == null ? '—' : best.score) + '</span></p>'
      : '';
    return '<section class="digest" id="digest" aria-label="Daily digest"><h2>Daily digest</h2>' +
      '<dl class="digest-grid"><div><dt>Date</dt><dd>' + E(d.date) + '</dd></div><div><dt>Jobs seen</dt><dd>' + E(d.jobsSeen) + '</dd></div><div><dt>Drafts ready</dt><dd>' + E(d.draftsReady) + '</dd></div><div><dt>Waiting on me</dt><dd>' + E(d.waitingOnMe) + '</dd></div></dl>' +
      bestHtml + '<p class="reason">' + E(d.bestDraftReason) + '</p>' + refusalRowsHtml(d.refusals) + '</section>';
  }
  function render(data) {
    current = data;
    var digestHost = document.getElementById('digest');
    if (digestHost) digestHost.outerHTML = digestSectionHtml(deriveDigest(data));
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
  const refusalsCanonical = join(root, "data/proposals/refusals.json");
  let refusals = null;
  if (existsSync(refusalsCanonical)) {
    try { refusals = JSON.parse(await readFile(refusalsCanonical, "utf8")); } catch (error) {
      console.error(`inbox: could not parse data/proposals/refusals.json: ${error.message}`);
    }
  }
  const inboxDir = join(outDir, "inbox");
  await mkdir(inboxDir, { recursive: true });
  const dataDir = join(outDir, "data/proposals");
  await mkdir(dataDir, { recursive: true });
  if (data) {
    await writeFile(join(dataDir, "today.json"), JSON.stringify(data, null, 2) + "\n");
  }
  if (refusals) {
    await writeFile(join(dataDir, "refusals.json"), JSON.stringify(refusals, null, 2) + "\n");
  }
  const effective = data && !data.refusals && refusals ? { ...data, refusals } : data;
  const html = renderInboxHtml(effective, { origin });
  await writeFile(join(inboxDir, "index.html"), html);
  return { page: join(inboxDir, "index.html"), drafts: Array.isArray(data?.drafts) ? data.drafts.length : 0, refusals: Boolean(refusals) };
}
