import { formatBytes } from '@agentready/core';
import type { CheckResult, Report } from '@agentready/core';
import { createPalette, type Palette } from './color.js';

export const MARKER = '<!-- agentready-report -->';

export interface TextFormatOptions {
  color?: boolean;
}

const MAX_WIDTH = 78;

function statusLabel(status: CheckResult['status']): string {
  if (status === 'pass') return 'PASS';
  if (status === 'partial') return 'PARTIAL';
  return 'FAIL';
}

function markdownStatus(status: CheckResult['status']): string {
  if (status === 'pass') return 'Pass';
  if (status === 'partial') return 'Partial';
  return 'Fail';
}

function colourStatus(palette: Palette, status: CheckResult['status'], text: string): string {
  if (status === 'pass') return palette.green(text);
  if (status === 'partial') return palette.yellow(text);
  return palette.red(text);
}

function gradeColour(palette: Palette, grade: string, text: string): string {
  if (grade.startsWith('A')) return palette.green(text);
  if (grade.startsWith('B')) return palette.cyan(text);
  if (grade.startsWith('C')) return palette.yellow(text);
  return palette.red(text);
}

function wrapText(text: string, width: number, indent: string): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length === 0) return [];
  const available = Math.max(1, width - indent.length);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if (word.length > available) {
      if (line) {
        lines.push(`${indent}${line}`);
        line = '';
      }
      for (let index = 0; index < word.length; index += available) {
        lines.push(`${indent}${word.slice(index, index + available)}`);
      }
      continue;
    }
    if (!line) line = word;
    else if (line.length + 1 + word.length <= available) line += ` ${word}`;
    else {
      lines.push(`${indent}${line}`);
      line = word;
    }
  }
  if (line) lines.push(`${indent}${line}`);
  return lines;
}

function truncate(value: string, width: number): string {
  return value.length <= width ? value : `${value.slice(0, Math.max(0, width - 3))}...`;
}

function timestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function checkRow(palette: Palette, check: CheckResult): string {
  const status = colourStatus(palette, check.status, statusLabel(check.status).padEnd(8));
  const score = `${check.score}/${check.maxScore}`.padStart(6);
  return `${status} ${score}  ${check.title}`;
}

/**
 * Human-readable report. Plain ASCII, 78 columns, and fully readable with
 * colour turned off. Colour only ever wraps labels, never information.
 */
export function formatText(report: Report, options: TextFormatOptions = {}): string {
  const palette = createPalette(options.color === true);
  const lines: string[] = [];

  lines.push(
    `${palette.bold('AgentReady')}  ${palette.bold(`${report.score}/100`)}  ${gradeColour(palette, report.grade, `Grade ${report.grade}`)}`,
  );
  lines.push(truncate(report.finalUrl, MAX_WIDTH));
  if (report.page.title) lines.push(palette.dim(truncate(report.page.title, MAX_WIDTH)));
  lines.push(
    palette.dim(
      truncate(
        `${timestamp(report.fetchedAt)} | HTTP ${report.stats.statusCode} | ${report.stats.ttfbMs} ms | ${report.stats.requests} requests | ${formatBytes(report.stats.htmlBytes)} HTML`,
        MAX_WIDTH,
      ),
    ),
  );
  lines.push('');

  lines.push(palette.bold('CHECKS'));
  for (const check of report.checks) {
    lines.push(checkRow(palette, check));
    if (check.status === 'pass') continue;

    lines.push(...wrapText(check.summary, MAX_WIDTH, '  '));
    const evidence = check.evidence.filter((item) => item.ok === false).slice(0, 3);
    const shown = evidence.length > 0 ? evidence : check.evidence.slice(0, 2);
    for (const item of shown) {
      const evidenceLines = wrapText(`${item.label}: ${item.value}`, MAX_WIDTH, '  - ');
      lines.push(...evidenceLines);
    }
  }

  lines.push('');
  lines.push(palette.bold('TOP FIXES'));
  const fixes = report.fixes.slice(0, 5);
  if (fixes.length === 0) {
    lines.push('None. The site passes every check.');
  } else {
    fixes.forEach((fix, index) => {
      lines.push(`${index + 1}. ${fix.title} (+${fix.points} points)`);
      lines.push(...wrapText(fix.detail, MAX_WIDTH, '   '));
      if (fix.code) {
        lines.push(`   Code (${fix.language ?? 'text'}):`);
        const codeLines = fix.code.split('\n');
        for (const line of codeLines.slice(0, 4)) {
          lines.push(`     ${truncate(line, MAX_WIDTH - 5)}`);
        }
        if (codeLines.length > 4) lines.push('     ...');
      }
      if (index < fixes.length - 1) lines.push('');
    });
  }

  lines.push('');
  lines.push(palette.dim(truncate(`Full report: agentready ${report.finalUrl} --json`, MAX_WIDTH)));
  return `${lines.join('\n')}\n`;
}

function inline(value: string): string {
  return value.replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim();
}

/** Markdown report sized for a pull request comment. */
export function formatMarkdown(report: Report): string {
  const lines: string[] = [];
  const pass = report.checks.filter((check) => check.status === 'pass').length;
  const partial = report.checks.filter((check) => check.status === 'partial').length;
  const fail = report.checks.filter((check) => check.status === 'fail').length;

  lines.push(MARKER);
  lines.push('');
  lines.push(`## AgentReady score: ${report.score}/100 (${report.grade})`);
  lines.push('');
  lines.push(
    `Audited <${report.finalUrl}> on ${timestamp(report.fetchedAt)}. ${pass} pass, ${partial} partial, ${fail} fail.`,
  );
  lines.push('');
  lines.push('| Check | Score | Status |');
  lines.push('| --- | ---: | --- |');
  for (const check of report.checks) {
    lines.push(`| ${inline(check.title)} | ${check.score}/${check.maxScore} | ${markdownStatus(check.status)} |`);
  }

  lines.push('');
  if (report.fixes.length === 0) {
    lines.push('### Top fixes');
    lines.push('');
    lines.push('None. The site passes every check.');
  } else {
    lines.push('### Top fixes');
    lines.push('');
    report.fixes.slice(0, 5).forEach((fix, index) => {
      lines.push(`${index + 1}. **${inline(fix.title)}** (+${fix.points} points)`);
      lines.push(`   ${inline(fix.detail)}`);
      lines.push('');
    });
  }

  lines.push(`<sub>AgentReady v${report.version} | [${report.host}](${report.finalUrl})</sub>`);
  return `${lines.join('\n')}\n`;
}

export function formatJson(report: Report): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}
