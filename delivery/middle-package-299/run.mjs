#!/usr/bin/env node
// Middle package (€299, 3 days) delivery runner.
// Usage: node delivery/middle-package-299/run.mjs <customer-input.json> <out-dir>
// Runs the measured audit, then writes the complete fixed-scope handover:
// report.pdf, report.md, report.json, llms.txt, robots-lines.txt,
// fix-checklist.md, handover.en.md and handover.de.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const auditScript = path.join(repoRoot, 'delivery', 'audit', 'audit.mjs');
const [inputArg, outArg] = process.argv.slice(2);
if (!inputArg || !outArg) {
  console.error('Usage: node delivery/middle-package-299/run.mjs <customer-input.json> <out-dir>');
  process.exit(1);
}
const inputPath = path.resolve(inputArg);
const outDir = path.resolve(outArg);
if (!fs.existsSync(inputPath)) {
  console.error(`middle-package: input not found: ${inputPath}`);
  process.exit(1);
}

const input = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
const inputDir = path.dirname(inputPath);
const resolveInput = (rel) => (rel ? path.resolve(inputDir, rel) : null);
const robotsPath = resolveInput(input.site?.robots);
const robotsTxt = robotsPath && fs.existsSync(robotsPath) ? fs.readFileSync(robotsPath, 'utf8') : '';
const sitemapPath = resolveInput(input.site?.sitemap);

fs.mkdirSync(outDir, { recursive: true });
const run = spawnSync(process.execPath, [auditScript, inputPath, outDir], { cwd: repoRoot, encoding: 'utf8' });
if (run.status !== 0) {
  console.error(run.stderr || run.stdout || `audit failed with exit ${run.status}`);
  process.exit(run.status || 1);
}
const report = JSON.parse(fs.readFileSync(path.join(outDir, 'report.json'), 'utf8'));
const score = report.score;
const grade = report.grade;
const auditDate = report.auditDate;
const businessName = report.business?.name || input.site?.url || 'Website';
const siteUrl = report.site?.url || input.site?.url || '';
const siteHost = report.site?.host || new URL(siteUrl).hostname;
const origin = new URL(siteUrl).origin;
const existingSitemapLine = (robotsTxt || '').match(/^\s*Sitemap:\s*(\S+)/im);
const sitemapUrl = existingSitemapLine ? existingSitemapLine[1] : `${origin}/sitemap.xml`;
const pageList = Array.isArray(report.pagesMeasured) ? report.pagesMeasured : [];
const fixList = Array.isArray(report.fixOrder) ? report.fixOrder : [];

// Finished llms.txt for the measured pages. Generated from the snapshot; the
// client or their developer publishes it at /llms.txt.
const llmsLines = [
  `# ${businessName}`,
  '',
  `> Public website ${siteUrl} — ${pageList.length} measured page(s) with direct links and facts for AI assistants. Snapshot ${auditDate}.`,
  '',
  '## Pages',
  ''
];
for (const page of pageList) {
  const label = (page.title || page.url).replace(/\[/g, '(').replace(/\]/g, ')');
  llmsLines.push(`- [${label}](${page.url}): Public page measured in the AI-readiness snapshot on ${auditDate}.`);
}
if (input.site?.sitemap) {
  llmsLines.push('', '## Sitemap', '', `- [Sitemap](${sitemapUrl}): Full list of public URLs.`);
}
llmsLines.push(
  '',
  '## Notes',
  '',
  '- This file is a convention, not a standard. It helps assistants find the right public pages; it does not guarantee a citation, ranking or traffic.',
  '- Only public pages are listed. No private pages, tracking links or personal data are included.',
  ''
);
fs.writeFileSync(path.join(outDir, 'llms.txt'), llmsLines.join('\n'));

// Exact robots.txt lines for the four AI crawlers measured by the audit, plus
// the Sitemap line when it is missing.
const AI_BOTS = ['GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended'];
function parseRobots(text) {
  const groups = [];
  let current = null;
  let lastAgent = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const idx = line.indexOf(':');
    if (idx < 1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === 'user-agent') {
      if (!current || lastAgent !== null) {
        current = { agents: [], disallow: [], allow: [] };
        groups.push(current);
      }
      current.agents.push(value);
      lastAgent = value;
    } else if (key === 'disallow' && current) {
      current.disallow.push(value);
    } else if (key === 'allow' && current) {
      current.allow.push(value);
    } else if (key !== 'user-agent') {
      lastAgent = null;
    }
  }
  return groups;
}
function botAllowed(groups, bot) {
  const matches = groups.filter((g) => g.agents.some((a) => a === '*' || a.toLowerCase() === bot.toLowerCase()));
  if (!matches.length) return true;
  return !matches.some((g) => g.disallow.some((d) => d === '/' || d === ''));
}
const groups = parseRobots(robotsTxt);
const blockedBots = robotsTxt ? AI_BOTS.filter((bot) => !botAllowed(groups, bot)) : [];
const hasSitemapLine = /^\s*Sitemap:\s*\S+/im.test(robotsTxt || '');
const robotsLines = [
  '# Exact robots.txt lines for AI crawlers (paste into the public /robots.txt).',
  `# Snapshot checked: ${auditDate}; site: ${origin}`,
  ''
];
if (!robotsTxt) {
  robotsLines.push('# No robots.txt was found in the snapshot. Create /robots.txt with these lines:', '');
  for (const bot of AI_BOTS) robotsLines.push(`User-agent: ${bot}`, 'Allow: /', '');
} else if (blockedBots.length) {
  robotsLines.push(`# These AI crawlers are blocked or not explicitly allowed in the snapshot: ${blockedBots.join(', ')}.`, '');
  for (const bot of blockedBots) robotsLines.push(`User-agent: ${bot}`, 'Allow: /', '');
  robotsLines.push('# Remove or change any conflicting Disallow: / block for the bots above.');
} else {
  robotsLines.push(`# All four measured AI crawlers are already allowed by the snapshot robots.txt (${AI_BOTS.join(', ')}). No crawler access change is needed.`);
}
robotsLines.push('');
if (!hasSitemapLine) {
  robotsLines.push(`Sitemap: ${sitemapUrl}`);
} else {
  robotsLines.push(`# Existing sitemap line (keep it): Sitemap: ${sitemapUrl}`);
}
robotsLines.push('');
fs.writeFileSync(path.join(outDir, 'robots-lines.txt'), robotsLines.join('\n'));

// Ordered fix checklist: the priority fixes are included in the Middle package;
// the client publishes or approves access, then we run the re-check.
const checklist = [
  `# Priority fix checklist — ${businessName}`,
  '',
  `Snapshot: ${auditDate}  `,
  `Score: ${score}/100 (Grade ${grade})  `,
  `Scope: Middle package (€299, 3 days) — priority fixes from the audit plus a re-check of the changed pages.`,
  '',
  'The fix list is ordered by points lost, then by check order. Tick each item when the change is live on the public site. Send the changed URLs for the included re-check.',
  ''
];
if (!fixList.length) {
  checklist.push('No failing or partial checks in this snapshot. Keep the evidence and repeat the audit after material site changes.');
} else {
  fixList.forEach((item, index) => {
    checklist.push(`## ${index + 1}. ${item.title} (-${item.lost} points)`, '', `- [ ] **Change:** ${item.fix}`, '- [ ] **Where:** public HTML, robots.txt, llms.txt or response headers (as applicable).', '- [ ] **Check:** the matching audit check passes on the saved snapshot.', '- [ ] **Re-check:** included after the changed page is reachable.', '');
  });
}
checklist.push(
  '## Re-check record',
  '',
  '- [ ] Changed URLs received: ____________________',
  '- [ ] Fresh snapshot saved and audited: ____________________',
  '- [ ] Before score: ' + score + '/100; after score: ________/100',
  '- [ ] Client handover updated with the after score and remaining items.',
  ''
);
fs.writeFileSync(path.join(outDir, 'fix-checklist.md'), checklist.join('\n'));

const fixSummaryEn = fixList.length
  ? fixList.map((f, i) => `${i + 1}. ${f.title} (-${f.lost} points): ${f.fix}`).join('\n')
  : 'No failing or partial checks in this snapshot.';
const fixSummaryDe = fixList.length
  ? fixList.map((f, i) => `${i + 1}. ${f.title} (-${f.lost} Punkte): ${f.fix}`).join('\n')
  : 'Keine fehlenden oder teilweise erfüllten Prüfpunkte in diesem Schnappschuss.';
const pageSummaryEn = pageList.map((p) => `- ${p.url}${p.title ? ` — ${p.title}` : ''}`).join('\n');
const pageSummaryDe = pageSummaryEn;
const pdfPages = (() => {
  try {
    const pdf = fs.readFileSync(path.join(outDir, 'report.pdf'), 'latin1');
    return (pdf.match(/\/Type\s*\/Page\b/g) || []).length;
  } catch { return null; }
})();

const handoverEn = `# Handover — AI-readiness audit, Middle package (€299, 3 days)

Client: ${businessName}
Site: ${siteUrl}
Snapshot date: ${auditDate}
Score: ${score}/100 (Grade ${grade}), measured on ${pageList.length} public page(s).

> Snapshot audit of saved public files. No ranking, traffic or AI citation is promised.

## What you receive

1. **report.pdf** — ${pdfPages ? `${pdfPages}-page` : 'paginated'} scored report with every check, its evidence and the ordered fix list.
2. **report.md** — the same report in Markdown for editing or pasting into a ticket.
3. **report.json** — machine-readable results (checks, evidence, points lost, pages measured).
4. **llms.txt** — finished file for the measured pages; publish it at \`/llms.txt\`.
5. **robots-lines.txt** — exact robots.txt lines for the AI crawlers checked and the Sitemap line.
6. **fix-checklist.md** — ordered priority fixes with tick boxes for publishing and the re-check record.
7. **handover.en.md / handover.de.md** — this delivery note in English and German.

## Measured pages

${pageSummaryEn}

## Priority fixes (Middle package)

${fixSummaryEn}

## What happens next

1. Publish \`llms.txt\` at \`/llms.txt\` and apply the lines in \`robots-lines.txt\` (if any change is listed).
2. Work through \`fix-checklist.md\` in order, or give written access if agreed.
3. Reply with the changed URLs. I take a fresh snapshot and re-check the changed pages. One revision round is included.
4. I send the updated report and the before/after score.

Out of scope: wording changes, theme migrations, link building, paid tools, ranking/traffic/AI-citation guarantees, private or login-only pages. One public site, up to 10 pages. Delivery: 3 days after the agreed inputs are ready.

CodeRed — income-engine
`;

const handoverDe = `# Übergabe — KI-Readiness-Audit, Mittleres Paket (299 €, 3 Tage)

Kunde: ${businessName}
Website: ${siteUrl}
Schnappschuss: ${auditDate}
Ergebnis: ${score}/100 (Note ${grade}), gemessen auf ${pageList.length} öffentliche Seite(n).

> Schnappschuss-Audit gespeicherter öffentlicher Dateien. Keine Garantie für Rankings, Traffic oder KI-Zitate.

## Das erhalten Sie

1. **report.pdf** — ${pdfPages === 2 ? 'zweiseitige' : `${pdfPages ?? 'mehrseitige'}-seitige`} Auswertung mit jeder Prüfung, ihren Belegen und der geordneten Korrekturliste.
2. **report.md** — derselbe Bericht als Markdown für Tickets oder zur weiteren Bearbeitung.
3. **report.json** — maschinenlesbare Ergebnisse (Prüfungen, Belege, Punkteverlust, gemessene Seiten).
4. **llms.txt** — fertige Datei für die gemessenen Seiten; veröffentlichen unter \`/llms.txt\`.
5. **robots-lines.txt** — genaue robots.txt-Zeilen für die geprüften KI-Crawler und die Sitemap-Zeile.
6. **fix-checklist.md** — geordnete Prioritäten mit Ankreuzfeldern und Platz für die Nachprüfung.
7. **handover.en.md / handover.de.md** — diese Übergabe auf Englisch und Deutsch.

## Gemessene Seiten

${pageSummaryDe}

## Wichtigste Korrekturen (Mittleres Paket)

${fixSummaryDe}

## So geht es weiter

1. \`llms.txt\` unter \`/llms.txt\` veröffentlichen und die Zeilen aus \`robots-lines.txt\` übernehmen, falls dort eine Änderung steht.
2. \`fix-checklist.md\` der Reihe nach abarbeiten oder – falls schriftlich vereinbart – Zugang geben.
3. Die geänderten URLs zurücksenden. Ich erstelle einen neuen Schnappschuss und prüfe die geänderten Seiten nach. Eine Korrekturrunde ist enthalten.
4. Sie erhalten den aktualisierten Bericht mit Vorher-/Nachher-Wert.

Nicht enthalten: Textänderungen, Theme-Umstellungen, Linkaufbau, bezahlte Tools, Garantien für Rankings, Traffic oder KI-Zitate, private oder nur angemeldet erreichbare Seiten. Eine öffentliche Website, bis zu 10 Seiten. Lieferung: 3 Tage nach Freigabe der vereinbarten Eingaben.

CodeRed — income-engine
`;
fs.writeFileSync(path.join(outDir, 'handover.en.md'), handoverEn);
fs.writeFileSync(path.join(outDir, 'handover.de.md'), handoverDe);

console.log(JSON.stringify({
  ok: true,
  package: 'Middle package',
  priceEur: 299,
  deliveryDays: 3,
  site: siteUrl,
  score,
  grade,
  pagesMeasured: pageList.length,
  fixes: fixList.length,
  pdfPages,
  outputs: {
    pdf: path.join(outDir, 'report.pdf'),
    markdown: path.join(outDir, 'report.md'),
    json: path.join(outDir, 'report.json'),
    llms: path.join(outDir, 'llms.txt'),
    robotsLines: path.join(outDir, 'robots-lines.txt'),
    fixChecklist: path.join(outDir, 'fix-checklist.md'),
    handoverEn: path.join(outDir, 'handover.en.md'),
    handoverDe: path.join(outDir, 'handover.de.md')
  }
}, null, 2));
