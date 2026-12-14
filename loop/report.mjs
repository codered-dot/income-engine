/**
 * The run report: ten links a person can click, plus what each platform said.
 * JSON for the loop, Markdown for a person, and one copy at a fixed path so the
 * run page always shows the last episode.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

export async function writeReport({ reportsDir, root, report }) {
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
          row.url || row.detail || row.skipped || ""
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
  }
  console.log(`\nreport: ${jsonPath}`);
}
