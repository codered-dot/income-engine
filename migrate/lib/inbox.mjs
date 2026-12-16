// Static /inbox/ page: reads the committed data/proposals/today.json and shows
// each draft with its send status and a send-ready pack. Stage 9 shows the
// autonomous rail: platform-confirmed sends are locked and never resent.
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

function eurValueText(draft) {
  return draft && draft.amountEur != null ? `€${draft.amountEur} EUR` : "—";
}

export const DRAFT_STATUSES = Object.freeze(["new", "sent", "replied", "won", "lost"]);

function latestMarks(records) {
  const map = new Map();
  for (const record of Array.isArray(records) ? records : []) {
    if (!record || !record.draftId || !DRAFT_STATUSES.includes(record.status)) continue;
    map.set(String(record.draftId), record);
  }
  return map;
}

function statusForDraft(draft, marked) {
  const key = String(draft?.id ?? draft?.jobId ?? "");
  const mark = marked.get(key) || marked.get(String(draft?.jobId ?? ""));
  return mark?.status || "new";
}

function outcomeStats(records) {
  const stats = { new: 0, sent: 0, replied: 0, won: 0, lost: 0, revenueWonEur: 0, pipelineValueEur: 0 };
  for (const record of latestMarks(records).values()) {
    if (record.status in stats) stats[record.status] += 1;
    const amount = Number(record.amountEur || 0);
    if (Number.isFinite(amount) && amount > 0) {
      if (record.status === "won") stats.revenueWonEur += amount;
      if (record.status === "sent" || record.status === "replied") stats.pipelineValueEur += amount;
    }
  }
  const decided = stats.won + stats.lost;
  stats.winRate = decided ? Math.round((stats.won / decided) * 10000) / 10000 : 0;
  stats.winRatePercent = decided ? Math.round((stats.won / decided) * 1000) / 10 : 0;
  stats.revenueWonEur = Math.round(stats.revenueWonEur * 100) / 100;
  stats.pipelineValueEur = Math.round(stats.pipelineValueEur * 100) / 100;
  return stats;
}

function sendPackText(draft) {
  if (draft.sendPack) return draft.sendPack.replace(/Never sent automatically\.[^\n]*/, "The autonomous rail sends only through a legal logged-in path after fit, quality, dedupe and cap checks. Sent proposals are locked and never resent.");
  const platform = draft.sourceName || draft.source || "Public job source";
  const language = draft.language === "de" ? "German" : "English";
  return [
    `SEND-READY PACK — ${draft.id ? `${draft.id} · ` : ""}${platform}`,
    `Job: ${draft.title || ""}`,
    `URL: ${draft.url || ""}`,
    `Price: ${draft.price || ""}`,
    `Platform: ${platform}`,
    `Delivery: ${draft.delivery || "—"}`,
    `Language: ${language}`,
    "--- PROPOSAL (copy everything below this line) ---",
    draft.proposal || "",
    "--- END PROPOSAL ---",
    draft.sendDisposition === "awaiting_human_hand"
      ? `AWAITING HUMAN HAND — do not automate this send. Rule: ${draft.queueRule?.name || "platform rules block automated sending"}. ${draft.queueRule?.quote || ""} ${draft.queueRule?.url || ""} Queue record: ${draft.queueRecord || ""}`
      : "The autonomous rail sends only through a legal logged-in path after fit, quality, dedupe and cap checks. Sent proposals are locked and never resent."
  ].join("\n");
}

function draftCard(draft, escaped = true, status = "new") {
  const e = escaped ? escapeHtml : (v) => String(v ?? "");
  const id = e(draft.id || `draft-${draft.rank || ""}`);
  const title = e(draft.title || "Untitled job");
  const url = e(draft.url || "");
  const source = e(draft.sourceName || draft.source || "Public source");
  const company = draft.company ? ` · ${e(draft.company)}` : "";
  const language = draft.language === "de" ? "German (DE)" : "English (EN)";
  const pack = e(sendPackText(draft));
  const chip = DRAFT_STATUSES.includes(status) ? status : "new";
  const refused = draft.sendDisposition === "refused_before_send" && draft.sendReview && draft.sendReview.ok === false;
  const queued = draft.sendDisposition === "awaiting_human_hand";
  const stateText = refused
    ? `Refused before send (${draft.sendReview.code}): ${draft.sendReview.reason}`
    : queued
      ? `Awaiting a human hand (${draft.queueRule?.name || "platform rule blocks automation"}): ${draft.queueRule?.quote || ""} Exact send queued in ${draft.queueRecord || "freelance/sent/queue/"}.`
      : chip === "new"
        ? "Not sent yet. The rail sends it only after fit, quality, dedupe, cap and session checks."
        : chip === "sent"
          ? "Sent and confirmed by the platform. Locked: never edit or resend."
          : `${chip[0].toUpperCase() + chip.slice(1)} — marked with the CLI.`;
  const badgeText = refused
    ? "REFUSED — NOT SENT"
    : queued
      ? "AWAITING HUMAN HAND — RULES BLOCK AUTOMATION"
      : chip === "new" ? "READY — AUTONOMOUS SEND" : chip === "sent" ? "SENT — PLATFORM CONFIRMED" : `${chip.toUpperCase()} — CLIENT OUTCOME`;
  const tierText = draft.tierName || (draft.tier ? draft.tier : "—");
  return `<article class="card" id="${id}" data-status="${e(chip)}">
  <div class="card-top">
    <span class="badge">${e(badgeText)}</span>
    <span class="status-chip status-${e(chip)}" data-status-chip="${e(chip)}">${e(chip)}</span>
    <span class="meta">#${e(draft.rank ?? "")} · score ${e(draft.score ?? "—")} · ${e(draft.serviceName || draft.serviceId || "service")} · ${e(language)}</span>
  </div>
  <h2><a href="${url}" target="_blank" rel="noopener noreferrer">${title}</a></h2>
  <p class="source">Source: ${source}${company}</p>
  <dl class="facts">
    <div><dt>Our price</dt><dd>${e(moneyText(draft))}</dd></div>
    <div><dt>EUR value</dt><dd>${e(eurValueText(draft))}</dd></div>
    <div><dt>Tier</dt><dd>${e(tierText)}</dd></div>
    <div><dt>Delivery</dt><dd>${e(draft.delivery || "—")}</dd></div>
    <div><dt>Language</dt><dd>${e(language)}</dd></div>
    <div><dt>Status</dt><dd>${e(stateText)}</dd></div>
  </dl>
  <pre class="proposal" id="text-${id}">${e(draft.proposal || "")}</pre>
  <pre class="sendpack" id="pack-${id}">${pack}</pre>
  <div class="actions">
    <button type="button" class="copy" data-copy="${id}">Copy proposal</button>
    <button type="button" class="copy copy-pack" data-copy-pack="${id}">Copy send-ready pack</button>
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

function sourceTableFrom(data) {
  const digest = data?.digest || {};
  if (Array.isArray(digest.sourceTable) && digest.sourceTable.length) return digest.sourceTable;
  const rows = Array.isArray(data?.sources) ? data.sources : [];
  return rows.map((r) => ({
    id: r.id,
    name: r.name || r.id,
    status: r.status || (r.dropped ? "dropped" : r.dead ? "dead" : "active"),
    dropped: Boolean(r.dropped || r.status === "dropped"),
    dead: Boolean(r.dead || r.status === "dead"),
    seen: Number(r.seen || 0),
    fresh: Number(r.fresh ?? r.newJobs ?? 0),
    eligible: Number(r.eligible || 0),
    drafted: Number(r.drafts ?? r.drafted ?? 0),
    refused: Number(r.refused || 0),
    refusedByCode: r.refusedByCode || {},
    lastFetchAt: r.lastFetchAt || null,
    lastJobAt: r.lastJobAt || null,
    droppedAt: r.droppedAt || null,
    dropReason: r.dropReason || null
  }));
}

function deriveDigest(data) {
  const drafts = Array.isArray(data?.drafts) ? data.drafts : [];
  const records = Array.isArray(data?.outcomes?.records) ? data.outcomes.records : [];
  const marked = latestMarks(records);
  const stats = outcomeStats(records);
  const statuses = {};
  for (const draft of drafts) statuses[String(draft.id ?? draft.jobId ?? "")] = statusForDraft(draft, marked);
  const waitingOnMe = drafts.filter((d) => { const st = statusForDraft(d, marked); return st === "new" || st === "replied"; }).length;
  const best = drafts.slice().sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0))[0] || null;
  const generated = data?.generatedAt ? String(data.generatedAt) : "";
  const date = generated ? generated.slice(0, 10) : (data?.digest?.date || "not recorded");
  const jobsSeen = data?.totals?.seen != null ? data.totals.seen : (data?.digest?.jobsSeen ?? 0);
  const freshJobs = data?.totals?.newJobs != null ? data.totals.newJobs : (data?.digest?.freshJobs ?? 0);
  const bestDraftReason = best
    ? `Highest fit score (${best.score == null ? "—" : best.score}/100) for ${best.serviceName || best.serviceId || "service"} at ${moneyText(best)}${best.amountEur != null && best.currency !== "EUR" ? ` (${eurValueText(best)})` : ""}, from ${best.sourceName || best.source || "source"}.`
    : "No draft passed the quality gate on this run.";
  const refusals = data?.refusals || data?.digest?.refusals || null;
  const sourceTable = sourceTableFrom(data);
  const droppedSources = Array.isArray(data?.digest?.droppedSources)
    ? data.digest.droppedSources
    : sourceTable.filter((r) => r.dropped || r.status === "dropped").map((r) => ({ id: r.id, name: r.name, reason: r.dropReason || "two runs with no usable job", droppedAt: r.droppedAt }));
  const deadSources = Array.isArray(data?.digest?.deadSources)
    ? data.digest.deadSources
    : sourceTable.filter((r) => r.status === "dead").map((r) => ({ id: r.id, name: r.name, lastJobAt: r.lastJobAt, detail: r.lastJobAt ? `no job returned since ${r.lastJobAt}` : "no job returned in the last 24 hours" }));
  const unavailableSources = Array.isArray(data?.digest?.unavailableSources)
    ? data.digest.unavailableSources
    : (Array.isArray(data?.unavailableSources) ? data.unavailableSources : (Array.isArray(data?.refusals?.unavailableSources) ? data.refusals.unavailableSources : []));
  const refusedSources = Array.isArray(data?.digest?.refusedSources)
    ? data.digest.refusedSources
    : (Array.isArray(data?.refusedSources) ? data.refusedSources : (Array.isArray(data?.refusals?.refusedSources) ? data.refusals.refusedSources : []));
  return {
    date, jobsSeen, freshJobs, draftsReady: drafts.length, waitingOnMe, bestDraft: best, bestDraftReason,
    refusals, sourceTable, droppedSources, deadSources, unavailableSources, refusedSources,
    sent: stats.sent, replied: stats.replied, won: stats.won, lost: stats.lost,
    winRate: stats.winRate, winRatePercent: stats.winRatePercent,
    revenueWonEur: stats.revenueWonEur, pipelineValueEur: stats.pipelineValueEur,
    sendFunnel: data?.sendFunnel || data?.digest?.sendFunnel || null,
    draftStatuses: statuses
  };
}

function refusalCodeText(codes) {
  const parts = Object.entries(codes || {})
    .filter(([, count]) => Number(count) > 0)
    .sort((a, b) => Number(b[1]) - Number(a[1]) || String(a[0]).localeCompare(String(b[0])))
    .map(([code, count]) => `${code}: ${count}`);
  return parts.length ? parts.join(", ") : "—";
}

function sourceYieldHtml(digest, e = escapeHtml) {
  const rows = Array.isArray(digest.sourceTable) ? digest.sourceTable : [];
  const body = rows.map((r) => {
    const status = r.status || (r.dropped ? "dropped" : r.dead ? "dead" : "active");
    return `<tr class="src-${e(status)}">
      <td>${e(r.name || r.id)} <span class="code-key">${e(status)}</span></td>
      <td class="num">${e(r.seen ?? 0)}</td>
      <td class="num">${e(r.fresh ?? 0)}</td>
      <td class="num">${e(r.eligible ?? 0)}</td>
      <td class="num">${e(r.drafted ?? 0)}</td>
      <td class="num">${e(r.refused ?? 0)}</td>
      <td class="refused-codes">${e(refusalCodeText(r.refusedByCode))}</td>
      <td class="fetch-time">${e(r.lastFetchAt || "never")}</td>
    </tr>`;
  }).join("");
  const dropped = Array.isArray(digest.droppedSources) ? digest.droppedSources : [];
  const dead = Array.isArray(digest.deadSources) ? digest.deadSources : [];
  const unavailable = Array.isArray(digest.unavailableSources) ? digest.unavailableSources : [];
  const droppedHtml = dropped.length
    ? `<ul class="source-notes dropped-list">${dropped.map((s) => `<li><strong>${e(s.name || s.id)}</strong>: ${e(s.reason || "two runs with no usable job")}</li>`).join("")}</ul>`
    : `<p class="muted">No source dropped after two empty runs.</p>`;
  const deadHtml = dead.length
    ? `<ul class="source-notes dead-list">${dead.map((s) => `<li><strong>${e(s.name || s.id)}</strong>: ${e(s.detail || "no job returned in 24 hours")}</li>`).join("")}</ul>`
    : `<p class="muted">No source marked dead (no job returned in 24 hours).</p>`;
  const unavailableHtml = unavailable.length
    ? `<h3>Not added (no login-free feed)</h3><ul class="source-notes unavailable-list">${unavailable.map((s) => `<li><strong>${e(s.name || s.id)}</strong>: ${e(s.reason || "")}</li>`).join("")}</ul>`
    : "";
  const refused = Array.isArray(digest.refusedSources) ? digest.refusedSources : [];
  const refusedHtml = refused.length
    ? `<h3>Refused sources (not project sources)</h3><ul class="source-notes refused-list">${refused.map((s) => `<li><strong>${e(s.name || s.id)}</strong> <span class="code-key">${e(s.code || "REFUSED")}</span>: ${e(s.reason || "")}${Array.isArray(s.removedDrafts) && s.removedDrafts.length ? ` Removed drafts: ${e(s.removedDrafts.join(", "))}.` : ""}</li>`).join("")}</ul>`
    : "";
  return `<div class="source-yield" id="source-yield">
    <h3>Source yield</h3>
    ${rows.length ? `<div class="table-wrap"><table class="source-table">
      <thead><tr><th scope="col">Source</th><th scope="col" class="num">Seen</th><th scope="col" class="num">Fresh</th><th scope="col" class="num">Eligible</th><th scope="col" class="num">Drafted</th><th scope="col" class="num">Refused</th><th scope="col">Refused by code</th><th scope="col">Last successful fetch</th></tr></thead>
      <tbody>${body}</tbody>
    </table></div>` : `<p class="muted">No per-source yield data on this run.</p>`}
    <h3>Dropped sources</h3>
    ${droppedHtml}
    <h3>Dead sources</h3>
    ${deadHtml}
    ${refusedHtml}
    ${unavailableHtml}
  </div>`;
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
  const bestMeta = best
    ? `${moneyText(best)}${best.amountEur != null && best.currency !== "EUR" ? ` · ${eurValueText(best)}` : ""} · score ${best.score ?? "—"}`
    : "";
  const bestHtml = best
    ? `<p class="best"><span class="label">Best draft:</span> <a href="${escapeHtml(best.url || "")}" target="_blank" rel="noopener noreferrer">${escapeHtml(best.title || "Untitled job")}</a> <span class="meta">${escapeHtml(bestMeta)}</span></p>`
    : "";
  return `<section class="digest" id="digest" aria-label="Daily digest">
  <h2>Daily digest</h2>
  <dl class="digest-grid">
    <div><dt>Date</dt><dd>${escapeHtml(digest.date)}</dd></div>
    <div><dt>Jobs seen</dt><dd>${escapeHtml(digest.jobsSeen)}</dd></div>
    <div><dt>Fresh jobs</dt><dd>${escapeHtml(digest.freshJobs)}</dd></div>
    <div><dt>Drafts ready</dt><dd>${escapeHtml(digest.draftsReady)}</dd></div>
    <div><dt>Waiting on me</dt><dd>${escapeHtml(digest.waitingOnMe)}</dd></div>
    <div><dt>Sent</dt><dd>${escapeHtml(digest.sent ?? 0)}</dd></div>
    <div><dt>Replied</dt><dd>${escapeHtml(digest.replied ?? 0)}</dd></div>
    <div><dt>Won</dt><dd>${escapeHtml(digest.won ?? 0)}</dd></div>
    <div><dt>Win rate</dt><dd>${escapeHtml(digest.winRatePercent ?? 0)}%</dd></div>
    <div><dt>Revenue won (EUR)</dt><dd>${escapeHtml(eurValueText({ amountEur: digest.revenueWonEur ?? 0 }))}</dd></div>
  </dl>
  ${digest.sendFunnel ? `<p class="reason"><span class="label">Send funnel:</span> ${escapeHtml(digest.sendFunnel.draftsReady ?? 0)} drafts ready · ${escapeHtml(digest.sendFunnel.alreadySentInToday ?? 0)} already sent in today.json · ${escapeHtml(digest.sendFunnel.awaitingHumanHand ?? 0)} awaiting human hand · ${escapeHtml(digest.sendFunnel.awaitingSendRail ?? 0)} awaiting rail · target ${escapeHtml(digest.sendFunnel.targetPerRun ?? 5)} sends/run · ${escapeHtml(digest.sendFunnel.confirmedSentRecords ?? 0)} platform-confirmed send records · sent per platform: ${escapeHtml(Object.entries(digest.sendFunnel.sentByPlatform || digest.sendFunnel.confirmedByPlatform || {}).map(([k, v]) => `${k} ${v}`).join(", ") || "none")} · awaiting human hand per platform: ${escapeHtml(Object.entries(digest.sendFunnel.queuedByPlatform || {}).map(([k, v]) => `${k} ${v}`).join(", ") || "none")}.</p>` : ""}
  ${bestHtml}
  <p class="reason">${escapeHtml(digest.bestDraftReason)}</p>
  ${sourceYieldHtml(digest)}
  ${refusalRowsHtml(digest.refusals)}
</section>`;
}

export function renderInboxHtml(data, { origin = "https://codered-dot.github.io/income-engine" } = {}) {
  const drafts = Array.isArray(data?.drafts) ? data.drafts : [];
  const manualQueue = Array.isArray(data?.manualQueue) ? data.manualQueue : [];
  const allDrafts = [...drafts, ...manualQueue];
  const generated = data?.generatedAt ? String(data.generatedAt) : "not recorded";
  const rhythm = data?.rhythm?.nextPassAt ? `Next pass: ${data.rhythm.nextPassAt}` : "";
  const digest = deriveDigest(data);
  const marked = latestMarks(Array.isArray(data?.outcomes?.records) ? data.outcomes.records : []);
  const cards = allDrafts.length
    ? allDrafts.map((d, index) => draftCard({ ...d, rank: d.rank ?? index + 1 }, true, statusForDraft(d, marked))).join("\n")
    : `<div class="empty"><strong>No drafts today.</strong><p>Nothing is ready to send. The pipeline runs again on the next pass.</p></div>`;
  const embedded = JSON.stringify(data || null).replace(/</g, "\\u003c");
  const pageUrl = `${origin}/inbox/`;
  const digestHtml = digestSectionHtml(digest);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Proposal inbox — autonomous send rail</title>
<meta name="description" content="Private proposal inbox. Only platform-confirmed sends are marked sent; sent proposals are locked.">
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
  .digest-grid { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:10px; margin:0 0 12px; }
  .digest-grid div { background:#f7faf8; border:1px solid #e5ece7; border-radius:8px; padding:8px 10px; }
  .digest-grid dt { margin:0; color:var(--muted); font-size:.72rem; text-transform:uppercase; letter-spacing:.04em; }
  .digest-grid dd { margin:2px 0 0; font-weight:700; font-size:1.1rem; }
  .digest .best { margin:0 0 4px; font-size:.95rem; }
  .digest .best a { color:var(--ink); }
  .digest .label { font-weight:700; }
  .digest .reason { margin:0; color:var(--muted); font-size:.9rem; }
  .source-yield { margin-top:14px; padding-top:12px; border-top:1px solid var(--line); }
  .source-yield h3 { margin:12px 0 6px; font-size:.92rem; }
  .table-wrap { overflow-x:auto; }
  .source-table { border-collapse:collapse; width:100%; min-width:760px; margin:4px 0 6px; font-size:.8rem; }
  .source-table th, .source-table td { border-bottom:1px solid #e5ece7; padding:5px 6px; text-align:left; vertical-align:top; }
  .source-table th { background:#f7faf8; color:var(--muted); font-weight:600; }
  .source-table .num { text-align:right; font-variant-numeric:tabular-nums; font-weight:700; }
  .source-table .refused-codes { color:var(--muted); font:11px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace; max-width:190px; }
  .source-table .fetch-time { font:11px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace; color:var(--muted); white-space:nowrap; }
  .source-table tr.src-dropped td { color:#7a3e00; }
  .source-table tr.src-dead td { color:#8a1f1f; }
  .source-notes { margin:4px 0 8px; padding-left:20px; font-size:.84rem; }
  .unavailable-list { color:var(--muted); }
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
  .status-chip { display:inline-block; border-radius:999px; padding:3px 9px; font-weight:700; font-size:.76rem; letter-spacing:.03em; text-transform:uppercase; border:1px solid var(--line); }
  .status-new { background:#eef2f5; color:#2c4257; border-color:#c7d4e0; }
  .status-sent { background:#e7f0fb; color:#1d4e89; border-color:#b9cfe8; }
  .status-replied { background:#fff4df; color:#7a3e00; border-color:#ecc88f; }
  .status-won { background:#e4f4e9; color:#145c36; border-color:#a9d6b8; }
  .status-lost { background:#fbe9e9; color:#8a1f1f; border-color:#e3b3b3; }
  .meta { color:var(--muted); font-size:.82rem; }
  .card h2 { font-size:1.12rem; line-height:1.35; margin:4px 0 4px; }
  .card h2 a { color:var(--ink); text-decoration-thickness:1px; text-underline-offset:3px; }
  .source { color:var(--muted); font-size:.88rem; margin:0 0 10px; }
  .facts { display:flex; flex-wrap:wrap; gap:10px 22px; margin:0 0 12px; padding:10px 12px; background:#f7faf8; border-radius:8px; border:1px solid #e5ece7; }
  .facts div { min-width:120px; }
  .facts dt { color:var(--muted); font-size:.74rem; text-transform:uppercase; letter-spacing:.04em; margin:0; }
  .facts dd { margin:2px 0 0; font-weight:600; font-size:.9rem; }
  .proposal { white-space:pre-wrap; word-wrap:break-word; background:#fbfcfb; border:1px solid var(--line); border-left:3px solid var(--accent); border-radius:6px; padding:12px 14px; margin:0 0 12px; font:15px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif; }
  .sendpack { white-space:pre-wrap; word-wrap:break-word; background:#f4f7fb; border:1px solid #cfdbe8; border-left:3px solid #2b5d8a; border-radius:6px; padding:12px 14px; margin:0 0 12px; font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace; color:#1c2f42; }
  .actions { display:flex; flex-wrap:wrap; gap:10px; align-items:center; }
  button.copy, a.open { appearance:none; border:1px solid var(--accent); border-radius:8px; padding:9px 13px; font:600 .9rem/1 ui-sans-serif,system-ui,sans-serif; text-decoration:none; cursor:pointer; }
  button.copy { background:var(--accent); color:#fff; }
  button.copy:hover { background:#175741; }
  button.copy-pack { background:#2b5d8a; border-color:#2b5d8a; }
  button.copy-pack:hover { background:#21496c; }
  a.open { background:#fff; color:var(--accent); }
  .copy-status { font-size:.84rem; color:var(--accent); min-height:1.2em; }
  .credit { color:var(--muted); font-size:.78rem; margin:10px 0 0; }
  .empty { background:#fff; border:1px dashed var(--line); border-radius:12px; padding:24px; text-align:center; }
  footer { border-top:1px solid var(--line); color:var(--muted); font-size:.82rem; padding:16px 20px 30px; }
  footer a { color:var(--accent); }
  @media (max-width:700px) { .digest-grid { grid-template-columns:repeat(2,minmax(0,1fr)); } }
  @media (max-width:560px) { .card { padding:14px; } .proposal { font-size:14px; } .sendpack { font-size:12px; } }
</style>
</head>
<body>
<header>
  <div class="wrap">
    <h1>Proposal inbox</h1>
    <p>Static page. No server, no login. It reads <code>data/proposals/today.json</code>.</p>
    <div class="state">AUTONOMOUS SEND RAIL. Only platform-confirmed sends are marked sent. No message goes twice.</div>
  </div>
</header>
<main>
${digestHtml}
  <div class="summary">
    <p><strong>${drafts.length === 1 ? "1 draft in the rail" : `${drafts.length} drafts in the rail`}.</strong> The rail sends each draft only through a legal logged-in path, after fit, quality, dedupe, cap and session checks. A sent proposal is locked and is never edited or resent; client replies are answered the same day.</p>
    <p>Generated: ${escapeHtml(generated)}${rhythm ? ` · ${escapeHtml(rhythm)}` : ""}</p>
    <p>${escapeHtml(summaryText(data))}</p>
  </div>
  <div id="drafts">
${cards}
  </div>
</main>
<footer>
  <div class="wrap">
    <p>This page has no send button. The autonomous rail sends only from a legal logged-in session and records every confirmed send under <code>freelance/sent/</code>. Machine-readable files: <a href="../data/proposals/today.json">data/proposals/today.json</a> and <a href="../data/proposals/refusals.json">data/proposals/refusals.json</a>.</p>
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
  function eurValue(d) { return d && d.amountEur != null ? '€' + d.amountEur + ' EUR' : '—'; }
  var STATUSES = ['new', 'sent', 'replied', 'won', 'lost'];
  function latestMarks(records) {
    var map = {};
    (Array.isArray(records) ? records : []).forEach(function (r) {
      if (r && r.draftId && STATUSES.indexOf(r.status) >= 0) map[String(r.draftId)] = r;
    });
    return map;
  }
  function statusFor(d, marked) {
    var key = String(d && d.id != null ? d.id : (d && d.jobId != null ? d.jobId : ''));
    var alt = String(d && d.jobId != null ? d.jobId : '');
    var mark = (marked || {})[key] || (marked || {})[alt];
    return mark && mark.status ? mark.status : 'new';
  }
  function outcomeStats(records) {
    var stats = { new: 0, sent: 0, replied: 0, won: 0, lost: 0, revenueWonEur: 0, pipelineValueEur: 0 };
    var marked = latestMarks(records);
    Object.keys(marked).forEach(function (k) {
      var r = marked[k];
      if (Object.prototype.hasOwnProperty.call(stats, r.status)) stats[r.status] += 1;
      var amount = Number(r.amountEur || 0);
      if (Number.isFinite(amount) && amount > 0) {
        if (r.status === 'won') stats.revenueWonEur += amount;
        if (r.status === 'sent' || r.status === 'replied') stats.pipelineValueEur += amount;
      }
    });
    var decided = stats.won + stats.lost;
    stats.winRate = decided ? Math.round((stats.won / decided) * 10000) / 10000 : 0;
    stats.winRatePercent = decided ? Math.round((stats.won / decided) * 1000) / 10 : 0;
    stats.revenueWonEur = Math.round(stats.revenueWonEur * 100) / 100;
    stats.pipelineValueEur = Math.round(stats.pipelineValueEur * 100) / 100;
    return stats;
  }
  function sendPackText(d) {
    var queueFooter = d.sendDisposition === 'awaiting_human_hand'
      ? 'AWAITING HUMAN HAND — do not automate this send. Rule: ' + ((d.queueRule && d.queueRule.name) || 'platform rules block automated sending') + '. ' + ((d.queueRule && d.queueRule.quote) || '') + ' ' + ((d.queueRule && d.queueRule.url) || '') + ' Queue record: ' + (d.queueRecord || '')
      : 'The autonomous rail sends only through a legal logged-in path after fit, quality, dedupe and cap checks. Sent proposals are locked and never resent.';
    if (d.sendPack && d.sendDisposition !== 'awaiting_human_hand') return d.sendPack.replace(/Never sent automatically\.[^\n]*/, queueFooter);
    var platform = d.sourceName || d.source || 'Public job source';
    var language = d.language === 'de' ? 'German' : 'English';
    return [
      'SEND-READY PACK — ' + (d.id ? d.id + ' · ' : '') + platform,
      'Job: ' + (d.title || ''),
      'URL: ' + (d.url || ''),
      'Price: ' + (d.price || ''),
      'Platform: ' + platform,
      'Delivery: ' + (d.delivery || '—'),
      'Language: ' + language,
      '--- PROPOSAL (copy everything below this line) ---',
      d.proposal || '',
      '--- END PROPOSAL ---',
      queueFooter
    ].join('\\n');
  }
  function card(d, i, markedMap) {
    var rank = d.rank == null ? i + 1 : d.rank;
    var id = E(d.id || 'draft-' + rank);
    var url = E(d.url || '');
    var language = d.language === 'de' ? 'German (DE)' : 'English (EN)';
    var st = statusFor(d, markedMap || {});
    var refused = d.sendDisposition === 'refused_before_send' && d.sendReview && d.sendReview.ok === false;
    var queued = d.sendDisposition === 'awaiting_human_hand';
    var state = refused ? 'Refused before send (' + d.sendReview.code + '): ' + d.sendReview.reason : queued ? 'Awaiting a human hand (' + ((d.queueRule && d.queueRule.name) || 'platform rule blocks automation') + '): ' + ((d.queueRule && d.queueRule.quote) || '') + ' Exact send queued in ' + (d.queueRecord || 'freelance/sent/queue/') + '.' : st === 'new' ? 'Not sent yet. The rail sends it only after fit, quality, dedupe, cap and session checks.' : st === 'sent' ? 'Sent and confirmed by the platform. Locked: never edit or resend.' : st.charAt(0).toUpperCase() + st.slice(1) + ' — marked with the CLI.';
    var badgeText = refused ? 'REFUSED — NOT SENT' : queued ? 'AWAITING HUMAN HAND — RULES BLOCK AUTOMATION' : st === 'new' ? 'READY — AUTONOMOUS SEND' : st === 'sent' ? 'SENT — PLATFORM CONFIRMED' : st.toUpperCase() + ' — CLIENT OUTCOME';
    var tier = d.tierName || (d.tier ? d.tier : '—');
    return '<article class="card" id="' + id + '" data-status="' + E(st) + '"><div class="card-top"><span class="badge">' + E(badgeText) + '</span><span class="status-chip status-' + E(st) + '" data-status-chip="' + E(st) + '">' + E(st) + '</span><span class="meta">#' + E(rank) + ' · score ' + E(d.score == null ? '—' : d.score) + ' · ' + E(d.serviceName || d.serviceId || 'service') + ' · ' + E(language) + '</span></div>' +
      '<h2><a href=\'' + url + '\' target="_blank" rel="noopener noreferrer">' + E(d.title || 'Untitled job') + '</a></h2>' +
      '<p class="source">Source: ' + E(d.sourceName || d.source || 'Public source') + (d.company ? ' · ' + E(d.company) : '') + '</p>' +
      '<dl class="facts"><div><dt>Our price</dt><dd>' + E(money(d)) + '</dd></div><div><dt>EUR value</dt><dd>' + E(eurValue(d)) + '</dd></div><div><dt>Tier</dt><dd>' + E(tier) + '</dd></div><div><dt>Delivery</dt><dd>' + E(d.delivery || '—') + '</dd></div><div><dt>Language</dt><dd>' + E(language) + '</dd></div><div><dt>Status</dt><dd>' + E(state) + '</dd></div></dl>' +
      '<pre class="proposal" id="text-' + id + '">' + E(d.proposal || '') + '</pre>' +
      '<pre class="sendpack" id="pack-' + id + '">' + E(sendPackText(d)) + '</pre>' +
      '<div class="actions"><button type="button" class="copy" data-copy="' + id + '">Copy proposal</button><button type="button" class="copy copy-pack" data-copy-pack="' + id + '">Copy send-ready pack</button><a class="open" href=\'' + url + '\' target="_blank" rel="noopener noreferrer">Open job link</a><span class="copy-status" role="status" aria-live="polite"></span></div>' +
      '<p class="credit">' + E(d.attribution || '') + '</p></article>';
  }
  function sourceTableFrom(data) {
    var digest = (data && data.digest) || {};
    if (Array.isArray(digest.sourceTable) && digest.sourceTable.length) return digest.sourceTable;
    var rows = Array.isArray(data && data.sources) ? data.sources : [];
    return rows.map(function (r) {
      return {
        id: r.id, name: r.name || r.id,
        status: r.status || (r.dropped ? 'dropped' : r.dead ? 'dead' : 'active'),
        dropped: Boolean(r.dropped || r.status === 'dropped'), dead: Boolean(r.dead || r.status === 'dead'),
        seen: r.seen || 0, fresh: r.fresh == null ? (r.newJobs || 0) : r.fresh,
        eligible: r.eligible || 0, drafted: r.drafts || r.drafted || 0, refused: r.refused || 0,
        refusedByCode: r.refusedByCode || {}, lastFetchAt: r.lastFetchAt || null, lastJobAt: r.lastJobAt || null,
        droppedAt: r.droppedAt || null, dropReason: r.dropReason || null
      };
    });
  }
  function deriveDigest(data) {
    var drafts = Array.isArray(data && data.drafts) ? data.drafts : [];
    var records = Array.isArray(data && data.outcomes && data.outcomes.records) ? data.outcomes.records : [];
    var marked = latestMarks(records);
    var stats = outcomeStats(records);
    var statuses = {};
    drafts.forEach(function (d) {
      statuses[String(d.id == null ? d.jobId : d.id)] = statusFor(d, marked);
    });
    var waiting = drafts.filter(function (d) { var st = statusFor(d, marked); return st === 'new' || st === 'replied'; }).length;
    var best = drafts.slice().sort(function (a, b) { return (Number(b.score) || 0) - (Number(a.score) || 0); })[0] || null;
    var generated = data && data.generatedAt ? String(data.generatedAt) : '';
    var digest = (data && data.digest) || {};
    var table = sourceTableFrom(data);
    var dropped = Array.isArray(digest.droppedSources) ? digest.droppedSources : table.filter(function (r) { return r.dropped || r.status === 'dropped'; }).map(function (r) { return { id: r.id, name: r.name, reason: r.dropReason || 'two runs with no usable job', droppedAt: r.droppedAt }; });
    var dead = Array.isArray(digest.deadSources) ? digest.deadSources : table.filter(function (r) { return r.status === 'dead'; }).map(function (r) { return { id: r.id, name: r.name, lastJobAt: r.lastJobAt, detail: r.lastJobAt ? 'no job returned since ' + r.lastJobAt : 'no job returned in the last 24 hours' }; });
    var unavailable = Array.isArray(digest.unavailableSources) ? digest.unavailableSources : (Array.isArray(data && data.unavailableSources) ? data.unavailableSources : []);
    return {
      date: generated ? generated.slice(0, 10) : 'not recorded',
      jobsSeen: data && data.totals && data.totals.seen != null ? data.totals.seen : 0,
      freshJobs: data && data.totals && data.totals.newJobs != null ? data.totals.newJobs : (digest.freshJobs || 0),
      draftsReady: drafts.length,
      waitingOnMe: waiting,
      sent: stats.sent, replied: stats.replied, won: stats.won, lost: stats.lost,
      winRate: stats.winRate, winRatePercent: stats.winRatePercent,
      revenueWonEur: stats.revenueWonEur, pipelineValueEur: stats.pipelineValueEur,
      draftStatuses: statuses,
      bestDraft: best,
      bestDraftReason: best
        ? 'Highest fit score (' + (best.score == null ? '—' : best.score) + '/100) for ' + (best.serviceName || best.serviceId || 'service') + ' at ' + money(best) + (best.amountEur != null && best.currency !== 'EUR' ? ' (' + eurValue(best) + ')' : '') + ', from ' + (best.sourceName || best.source || 'source') + '.'
        : 'No draft passed the quality gate on this run.',
      sendFunnel: (data && data.sendFunnel) || (digest && digest.sendFunnel) || null,
      refusals: (data && (data.refusals || (data.digest && data.digest.refusals))) || null,
      sourceTable: table, droppedSources: dropped, deadSources: dead, unavailableSources: unavailable
    };
  }
  function refusalCodeText(codes) {
    var parts = Object.keys(codes || {}).filter(function (k) { return Number(codes[k]) > 0; }).sort(function (a, b) { return Number(codes[b]) - Number(codes[a]) || String(a).localeCompare(String(b)); }).map(function (k) { return k + ': ' + codes[k]; });
    return parts.length ? parts.join(', ') : '—';
  }
  function sourceYieldHtml(d) {
    var rows = Array.isArray(d.sourceTable) ? d.sourceTable : [];
    var body = rows.map(function (r) {
      var status = r.status || (r.dropped ? 'dropped' : r.dead ? 'dead' : 'active');
      return '<tr class="src-' + E(status) + '"><td>' + E(r.name || r.id) + ' <span class="code-key">' + E(status) + '</span></td>' +
        '<td class="num">' + E(r.seen || 0) + '</td><td class="num">' + E(r.fresh || 0) + '</td><td class="num">' + E(r.eligible || 0) + '</td>' +
        '<td class="num">' + E(r.drafted || 0) + '</td><td class="num">' + E(r.refused || 0) + '</td>' +
        '<td class="refused-codes">' + E(refusalCodeText(r.refusedByCode)) + '</td><td class="fetch-time">' + E(r.lastFetchAt || 'never') + '</td></tr>';
    }).join('');
    var dropped = Array.isArray(d.droppedSources) ? d.droppedSources : [];
    var dead = Array.isArray(d.deadSources) ? d.deadSources : [];
    var unavailable = Array.isArray(d.unavailableSources) ? d.unavailableSources : [];
    var droppedHtml = dropped.length
      ? '<ul class="source-notes dropped-list">' + dropped.map(function (s) { return '<li><strong>' + E(s.name || s.id) + '</strong>: ' + E(s.reason || 'two runs with no usable job') + '</li>'; }).join('') + '</ul>'
      : '<p class="muted">No source dropped after two empty runs.</p>';
    var deadHtml = dead.length
      ? '<ul class="source-notes dead-list">' + dead.map(function (s) { return '<li><strong>' + E(s.name || s.id) + '</strong>: ' + E(s.detail || 'no job returned in 24 hours') + '</li>'; }).join('') + '</ul>'
      : '<p class="muted">No source marked dead (no job returned in 24 hours).</p>';
    var unavailableHtml = unavailable.length
      ? '<h3>Not added (no login-free feed)</h3><ul class="source-notes unavailable-list">' + unavailable.map(function (s) { return '<li><strong>' + E(s.name || s.id) + '</strong>: ' + E(s.reason || '') + '</li>'; }).join('') + '</ul>'
      : '';
    return '<div class="source-yield" id="source-yield"><h3>Source yield</h3>' +
      (rows.length ? '<div class="table-wrap"><table class="source-table"><thead><tr><th scope="col">Source</th><th scope="col" class="num">Seen</th><th scope="col" class="num">Fresh</th><th scope="col" class="num">Eligible</th><th scope="col" class="num">Drafted</th><th scope="col" class="num">Refused</th><th scope="col">Refused by code</th><th scope="col">Last successful fetch</th></tr></thead><tbody>' + body + '</tbody></table></div>' : '<p class="muted">No per-source yield data on this run.</p>') +
      '<h3>Dropped sources</h3>' + droppedHtml + '<h3>Dead sources</h3>' + deadHtml + unavailableHtml + '</div>';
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
    var bestMeta = best ? (money(best) + (best.amountEur != null && best.currency !== 'EUR' ? ' · ' + eurValue(best) : '') + ' · score ' + (best.score == null ? '—' : best.score)) : '';
    var bestHtml = best
      ? '<p class="best"><span class="label">Best draft:</span> <a href=' + JSON.stringify(String(best.url || '')) + ' target="_blank" rel="noopener noreferrer">' + E(best.title || 'Untitled job') + '</a> <span class="meta">' + E(bestMeta) + '</span></p>'
      : '';
    return '<section class="digest" id="digest" aria-label="Daily digest"><h2>Daily digest</h2>' +
      '<dl class="digest-grid"><div><dt>Date</dt><dd>' + E(d.date) + '</dd></div><div><dt>Jobs seen</dt><dd>' + E(d.jobsSeen) + '</dd></div><div><dt>Fresh jobs</dt><dd>' + E(d.freshJobs) + '</dd></div><div><dt>Drafts ready</dt><dd>' + E(d.draftsReady) + '</dd></div><div><dt>Waiting on me</dt><dd>' + E(d.waitingOnMe) + '</dd></div>' +
      '<div><dt>Sent</dt><dd>' + E(d.sent == null ? 0 : d.sent) + '</dd></div><div><dt>Replied</dt><dd>' + E(d.replied == null ? 0 : d.replied) + '</dd></div><div><dt>Won</dt><dd>' + E(d.won == null ? 0 : d.won) + '</dd></div><div><dt>Win rate</dt><dd>' + E(d.winRatePercent == null ? 0 : d.winRatePercent) + '%</dd></div><div><dt>Revenue won (EUR)</dt><dd>' + E(eurValue({ amountEur: d.revenueWonEur == null ? 0 : d.revenueWonEur })) + '</dd></div></dl>' +
      (d.sendFunnel ? '<p class="reason"><span class="label">Send funnel:</span> ' + E(d.sendFunnel.draftsReady == null ? 0 : d.sendFunnel.draftsReady) + ' drafts ready · ' + E(d.sendFunnel.alreadySentInToday == null ? 0 : d.sendFunnel.alreadySentInToday) + ' already sent in today.json · ' + E(d.sendFunnel.awaitingHumanHand == null ? 0 : d.sendFunnel.awaitingHumanHand) + ' awaiting human hand · ' + E(d.sendFunnel.awaitingSendRail == null ? 0 : d.sendFunnel.awaitingSendRail) + ' awaiting rail · target ' + E(d.sendFunnel.targetPerRun == null ? 5 : d.sendFunnel.targetPerRun) + ' sends/run · ' + E(d.sendFunnel.confirmedSentRecords == null ? 0 : d.sendFunnel.confirmedSentRecords) + ' platform-confirmed send records · sent per platform: ' + E(Object.keys(d.sendFunnel.sentByPlatform || d.sendFunnel.confirmedByPlatform || {}).map(function (k) { return k + ' ' + (d.sendFunnel.sentByPlatform || d.sendFunnel.confirmedByPlatform)[k]; }).join(', ') || 'none') + ' · awaiting human hand per platform: ' + E(Object.keys(d.sendFunnel.queuedByPlatform || {}).map(function (k) { return k + ' ' + d.sendFunnel.queuedByPlatform[k]; }).join(', ') || 'none') + '.</p>' : '') +
      bestHtml + '<p class="reason">' + E(d.bestDraftReason) + '</p>' + sourceYieldHtml(d) + refusalRowsHtml(d.refusals) + '</section>';
  }
  function render(data) {
    current = data;
    var digestHost = document.getElementById('digest');
    if (digestHost) digestHost.outerHTML = digestSectionHtml(deriveDigest(data));
    var host = document.getElementById('drafts');
    if (!host) return;
    var drafts = Array.isArray(data && data.drafts) ? data.drafts : [];
    var manualQueue = Array.isArray(data && data.manualQueue) ? data.manualQueue : [];
    var allDrafts = drafts.concat(manualQueue);
    var marked = latestMarks(Array.isArray(data && data.outcomes && data.outcomes.records) ? data.outcomes.records : []);
    host.innerHTML = allDrafts.length ? allDrafts.map(function (d, i) { return card(d, i, marked); }).join('') : '<div class="empty"><strong>No drafts today.</strong><p>Nothing is ready to send. The pipeline runs again on the next pass.</p></div>';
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
        var pack = btn.hasAttribute('data-copy-pack');
        var id = btn.getAttribute(pack ? 'data-copy-pack' : 'data-copy');
        var drafts = (Array.isArray(current && current.drafts) ? current.drafts : []).concat(Array.isArray(current && current.manualQueue) ? current.manualQueue : []);
        var draft = drafts.find(function (d, i) { return String(d.id || ('draft-' + (d.rank == null ? i + 1 : d.rank))) === id; });
        var text = pack
          ? (draft ? sendPackText(draft) : ((document.getElementById('pack-' + id) || {}).textContent || ''))
          : (draft && draft.proposal ? draft.proposal : (document.getElementById('text-' + id) || {}).textContent || '');
        var status = btn.parentElement ? btn.parentElement.querySelector('.copy-status') : null;
        copyText(text).then(function () {
          if (status) status.textContent = pack
            ? 'Copied send-ready pack for review.'
            : 'Copied proposal for review.';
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
