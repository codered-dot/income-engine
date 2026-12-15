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

function refusedSection(report) {
  const refused = (report.rows || []).filter((row) => !row.ok);
  if (!refused.length) return [];
  const lines = ["", "## Refused: what the page said", ""];
  for (const row of refused) {
    lines.push(`### ${row.platform} ${row.kind}: ${row.reason || "failed"}`);
    lines.push("");
    if (row.detail) lines.push(`- said: ${cell(row.detail)}`);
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
    if (row.skipped === "DRY_RUN") return row;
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
  for (const row of results.filter((item) => !item.ok)) {
    console.log(`  ${row.platform.padEnd(12)} ${row.kind.padEnd(5)} REFUSED ${row.reason || ""} ${row.detail || row.skipped || ""}`);
    if (row.shot) console.log(`    screenshot: ${row.shot}`);
    if (row.pageText) console.log(`    page text: ${row.pageText.slice(0, 500)}`);
  }
  for (const warning of report.warnings || []) console.log(`  warning: ${warning}`);
  console.log(`\nreport: ${jsonPath}`);
}
