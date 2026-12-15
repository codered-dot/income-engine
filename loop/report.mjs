/**
 * The run report: ten links a person can click, plus what each platform said.
 *
 * A refused row is never only a code. It carries the page address, the
 * screenshot path, the visible text the page showed and the fields the page
 * really has, so the next attempt starts from evidence.
 *
 * Hard rule: an ok row must carry the id AND url it read back. If it does not,
 * the report writer turns it into NO_NEW_ID and keeps it out of links. A row
 * that says ok with no link is never written.
 *
 * JSON for the loop, Markdown for a person, and one copy at a fixed path so the
 * run page always shows the last episode.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const cell = (value) => String(value ?? "").replace(/\|/g, "/").replace(/\s+/g, " ").slice(0, 240);
const long = (value, limit = 1600) => String(value ?? "").replace(/\|/g, "/").replace(/\s+/g, " ").slice(0, limit);

function limitSection(report) {
  const limited = (report.rows || []).filter((row) => row.skipped === "PLATFORM_LIMIT");
  if (!limited.length) return [];
  const lines = ["", "## Known platform limits (not failures)", ""];
  for (const row of limited) {
    lines.push(`### ${row.platform} ${row.kind}: ${row.reason || "PLATFORM_LIMIT"}`);
    lines.push("");
    if (row.detail) lines.push(`- detail: ${long(row.detail, 2400)}`);
    if (row.nextAction) lines.push(`- next action: ${long(row.nextAction, 600)}`);
    const limit = row.platformLimit;
    if (limit) {
      if (limit.text) lines.push(`- platform said: ${long(limit.text, 900)}`);
      if (limit.source) lines.push(`- source: ${long(limit.source, 240)}`);
      if (limit.nextAllowedUtc) lines.push(`- next allowed: ${limit.nextAllowedUtc}${limit.nextAllowedBerlin ? ` (${limit.nextAllowedBerlin} Berlin)` : ""}`);
      if (limit.lastUpload) lines.push(`- last upload: ${long(JSON.stringify(limit.lastUpload), 520)}`);
      if (limit.chosen) lines.push(`- priority file: ${long(JSON.stringify(limit.chosen), 420)}`);
      if (limit.failedCall) {
        const call = limit.failedCall;
        const status = call.status == null ? (call.failure ? `FAILED ${call.failure}` : "NO RESPONSE") : `${call.status}${call.statusText ? ` ${call.statusText}` : ""}`;
        lines.push(`- network: ${call.method} ${long(call.url, 320)} -> ${status}${call.body ? ` body=${long(call.body, 1200)}` : ""}`);
      }
    }
    if (row.failureDetails?.details) lines.push(`- See details text: ${long(row.failureDetails.details, 1600)}`);
    if (row.failureDetails?.evidence) lines.push(`- details dump: ${row.failureDetails.evidence}`);
    if (row.failureDetails?.shot) lines.push(`- details screenshot: ${row.failureDetails.shot}`);
    const failedRequests = (Array.isArray(row.network?.requests) ? row.network.requests : [])
      .filter((req) => req.failure || Number(req.status) >= 400)
      .slice(0, 6);
    for (const req of failedRequests) {
      const status = req.status == null ? (req.failure ? `FAILED ${req.failure}` : "NO RESPONSE") : `${req.status}${req.statusText ? ` ${req.statusText}` : ""}`;
      lines.push(`- network: ${req.method} ${long(req.url, 320)} -> ${status}${req.body ? ` body=${long(req.body, 1200)}` : ""}`);
    }
    if (row.fileFacts) {
      const f = row.fileFacts;
      const size = f.bytes == null ? `unreadable${f.error ? ` (${long(f.error, 120)})` : ""}` : `${f.bytes} bytes${f.expectedBytes ? ` (expected ${f.expectedBytes})` : ""}`;
      lines.push(`- file: ${long(f.path || "", 240)}; ${size}; seconds=${f.seconds ?? "?"}; ftyp=${f.ftyp || "none"}; atoms=${(f.atoms || []).join(",") || "none"}; codecs=${(f.codecs || []).join(",") || "none"}`);
    }
    if (row.failureEvidence?.dump) lines.push(`- attach dump: ${row.failureEvidence.dump}`);
    if (row.failureEvidence?.shot) lines.push(`- attach screenshot: ${row.failureEvidence.shot}`);
    if (row.pageUrl) lines.push(`- page: ${row.pageUrl}`);
    if (row.shot) lines.push(`- screenshot: ${row.shot}`);
    if (row.pageDump) lines.push(`- text dump: ${row.pageDump}`);
    if (row.pageText) lines.push(`- visible text: ${cell(row.pageText)}`);
    lines.push("");
  }
  return lines;
}

function refusedSection(report) {
  const refused = (report.rows || []).filter((row) => !row.ok && row.skipped !== "PLATFORM_LIMIT" && row.skipped !== "RETRY_CAP");
  if (!refused.length) return [];
  const lines = ["", "## Refused: what the page said", ""];
  for (const row of refused) {
    lines.push(`### ${row.platform} ${row.kind}: ${row.reason || "failed"}`);
    lines.push("");
    if (row.detail) lines.push(`- said: ${long(row.detail, 2400)}`);
    if (row.nextAction) lines.push(`- next action: ${long(row.nextAction, 600)}`);
    if (row.failureDetails) {
      const details = row.failureDetails;
      if (details.banner) lines.push(`- upload banner: ${long(details.banner, 600)}`);
      if (details.details) lines.push(`- See details text: ${long(details.details, 1600)}`);
      if (details.clicked === false) lines.push("- See details: link was not found or not clicked");
      if (details.signedOut) lines.push("- session: page was sent to sign-in during the upload");
      if (details.evidence) lines.push(`- details dump: ${details.evidence}`);
      if (details.shot) lines.push(`- details screenshot: ${details.shot}`);
    }
    if (row.fileFacts) {
      const f = row.fileFacts;
      const size = f.bytes == null ? `unreadable${f.error ? ` (${long(f.error, 120)})` : ""}` : `${f.bytes} bytes${f.expectedBytes ? ` (expected ${f.expectedBytes})` : ""}`;
      lines.push(`- file: ${long(f.path || "", 240)}; ${size}; seconds=${f.seconds ?? "?"}; ftyp=${f.ftyp || "none"}; atoms=${(f.atoms || []).join(",") || "none"}; codecs=${(f.codecs || []).join(",") || "none"}`);
    }
    const requests = Array.isArray(row.network?.requests) ? row.network.requests : [];
    for (const req of requests) {
      const status = req.status == null ? (req.failure ? `FAILED ${req.failure}` : "NO RESPONSE") : `${req.status}${req.statusText ? ` ${req.statusText}` : ""}`;
      const body = req.body ? ` body=${long(req.body, 1600)}` : "";
      lines.push(`- network: ${req.method} ${long(req.url, 320)} -> ${status}${body}`);
    }
    if (Array.isArray(row.network?.console)) {
      for (const item of row.network.console.slice(0, 6)) lines.push(`- console ${item.type}: ${long(item.text, 320)}`);
    }
    if (row.attachment) {
      const a = row.attachment;
      const state = (s) =>
        s
          ? `doc=${s.docState || "?"} button=${Boolean(s.buttonVisible)}/${Boolean(s.buttonEnabled)} input=${
              s.input ? (s.input.disabled ? "disabled" : "ready") : "missing"
            } dialogs=${s.dialogs ?? "?"}`
          : "unknown";
      lines.push(`- attach: clicked=${Boolean(a.clicked)}${a.clickError ? ` (${long(a.clickError, 200)})` : ""}; chooser=${Boolean(a.chooserFired)}; setFiles=${long(a.setError || "not called", 320)}; hidden input=${long(a.fallbackError || "not usable", 320)}; before ${state(a.before)}; after ${state(a.after)}`);
    }
    if (row.failureEvidence?.dump) lines.push(`- attach dump: ${row.failureEvidence.dump}`);
    if (row.failureEvidence?.shot) lines.push(`- attach screenshot: ${row.failureEvidence.shot}`);
    if (row.pageUrl) lines.push(`- page: ${row.pageUrl}`);
    if (row.shot) lines.push(`- screenshot: ${row.shot}`);
    if (row.pageDump) lines.push(`- text dump: ${row.pageDump}`);
    if (row.pageText) lines.push(`- visible text: ${cell(row.pageText)}`);
    if (Array.isArray(row.fields) && row.fields.length) {
      const fields = row.fields
        .filter((field) => field.visible)
        .slice(0, 10)
        .map((field) => `${field.tag}${field.type ? `[${field.type}]` : ""}${field.placeholder ? ` ph="${cell(field.placeholder)}"` : ""}${field.label ? ` label="${cell(field.label)}"` : ""}`);
      if (fields.length) lines.push(`- fields: ${fields.join(" ; ")}`);
    }
    if (Array.isArray(row.buttons) && row.buttons.length) {
      const buttons = row.buttons
        .filter((button) => button.visible)
        .slice(0, 10)
        .map((button) => `"${cell(button.text)}"${button.disabled ? " (disabled)" : ""}`);
      if (buttons.length) lines.push(`- buttons: ${buttons.join(" ; ")}`);
    }
    lines.push("");
  }
  return lines;
}

/** Apply the hard rule in place and recompute links from trusted rows. */
export function enforceReport(report) {
  const rows = (report.rows || []).map((row) => {
    if (row.ok !== true) return row;
    if (row.skipped === "DRY_RUN" || row.skipped === "PLATFORM_LIMIT" || row.skipped === "RETRY_CAP") return row;
    if (String(row.id || "").trim() && /^https?:\/\//i.test(String(row.url || "").trim())) return row;
    const { skipped, state, ...rest } = row;
    return {
      ...rest,
      ok: false,
      reason: "NO_NEW_ID",
      detail: `report rule: ok row had no id and url read back${row.detail ? `; ${row.detail}` : ""}`.slice(0, 1200),
    };
  });
  const links = rows
    .filter((row) => row.ok === true && !row.skipped && String(row.id || "").trim() && /^https?:\/\//i.test(String(row.url || "").trim()))
    .map((row) => ({ platform: row.platform, kind: row.kind, url: row.url, state: row.state }));
  report.rows = rows;
  report.links = links;
  return report;
}

export async function writeReport({ reportsDir, root, report }) {
  enforceReport(report);
  await mkdir(reportsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const jsonPath = join(reportsDir, `${report.episode}-${stamp}.json`);
  await writeFile(jsonPath, `${JSON.stringify(report, null, 2)}\n`);
  const table = [
    "| platform | kind | state | url |",
    "| --- | --- | --- | --- |",
    ...report.rows.map(
      (row) =>
        `| ${row.platform} | ${row.kind} | ${row.ok ? row.state || row.skipped || "ok" : row.reason || "failed"} | ${
          cell(row.url || row.detail || row.skipped || "")
        } |`,
    ),
  ];
  const markdown = [
    `# Broadcast ${report.episode}`,
    "",
    `- at: ${report.at}`,
    `- dry run: ${report.dryRun}`,
    `- links: ${report.links.length}`,
    "",
    ...table,
    ...limitSection(report),
    ...refusedSection(report),
    "",
    ...(report.warnings || []).map((warning) => `- warning: ${warning}`),
    "",
  ].join("\n");
  await writeFile(jsonPath.replace(/\.json$/, ".md"), markdown);
  await writeFile(join(root, "loop/last-broadcast.json"), `${JSON.stringify(report, null, 2)}\n`);
  return jsonPath;
}

export function printReport(report, results, jsonPath) {
  console.log(`\nLINKS ${report.links.length}`);
  for (const link of report.links) {
    console.log(`  ${link.platform.padEnd(12)} ${link.kind.padEnd(5)} ${String(link.state).padEnd(10)} ${link.url}`);
  }
  if (report.dryRun) {
    for (const row of results) console.log(`  PLAN ${row.platform.padEnd(12)} ${row.kind.padEnd(5)} ${row.skipped || "upload"}`);
  }
  for (const row of results.filter((item) => item.skipped === "PLATFORM_LIMIT")) {
    console.log(`  ${row.platform.padEnd(12)} ${row.kind.padEnd(5)} PLATFORM_LIMIT ${row.reason || ""} ${String(row.detail || "").slice(0, 1600)}`);
    if (row.platformLimit?.nextAllowedBerlin) console.log(`    next allowed: ${row.platformLimit.nextAllowedBerlin} Berlin (${row.platformLimit.nextAllowedUtc} UTC)`);
    if (row.platformLimit?.failedCall) {
      const call = row.platformLimit.failedCall;
      const status = call.status == null ? (call.failure ? `FAILED ${call.failure}` : "NO RESPONSE") : `${call.status}${call.statusText ? ` ${call.statusText}` : ""}`;
      console.log(`    network: ${call.method} ${String(call.url).slice(0, 220)} -> ${status}${call.body ? ` body=${String(call.body).slice(0, 600)}` : ""}`);
    }
  }
  for (const row of results.filter((item) => item.skipped === "RETRY_CAP")) {
    console.log(`  ${row.platform.padEnd(12)} ${row.kind.padEnd(5)} RETRY_CAP ${String(row.detail || "").slice(0, 1600)}`);
    if (row.nextAction) console.log(`    next action: ${row.nextAction}`);
  }
  for (const row of results.filter((item) => !item.ok && item.skipped !== "PLATFORM_LIMIT" && item.skipped !== "RETRY_CAP")) {
    console.log(`  ${row.platform.padEnd(12)} ${row.kind.padEnd(5)} REFUSED ${row.reason || ""} ${String(row.detail || row.skipped || "").slice(0, 1600)}`);
    if (row.shot) console.log(`    screenshot: ${row.shot}`);
    if (row.pageText) console.log(`    page text: ${row.pageText.slice(0, 500)}`);
    if (row.failureDetails?.details) console.log(`    See details text: ${row.failureDetails.details.slice(0, 1000)}`);
    const requests = Array.isArray(row.network?.requests) ? row.network.requests : [];
    for (const req of requests.filter((e) => e.failure || Number(e.status) >= 400 || /upload|video|media|publish|create/i.test(String(e.url))).slice(0, 6)) {
      const status = req.status == null ? (req.failure ? `FAILED ${req.failure}` : "NO RESPONSE") : `${req.status}${req.statusText ? ` ${req.statusText}` : ""}`;
      console.log(`    network: ${req.method} ${String(req.url).slice(0, 220)} -> ${status}${req.body ? ` body=${String(req.body).slice(0, 600)}` : ""}`);
    }
    if (row.fileFacts) console.log(`    file: ${row.fileFacts.bytes ?? "?"} bytes, ftyp=${row.fileFacts.ftyp || "none"}, codecs=${(row.fileFacts.codecs || []).join(",") || "none"}`);
  }
  for (const warning of report.warnings || []) console.log(`  warning: ${warning}`);
  console.log(`\nreport: ${jsonPath}`);
}
