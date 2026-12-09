import { writeFile as writeFileToDisk } from 'node:fs/promises';
import { AuditError, auditSite, VERSION } from '@agentready/core';
import type { AuditOptions, Report } from '@agentready/core';
import { parseCliArgs, UsageError } from './args.js';
import { EXIT, exitCodeForScore } from './exit.js';
import { formatJson, formatMarkdown, formatText } from './format.js';
import { HELP_TEXT } from './help.js';

export interface ProgramIO {
  stdout(text: string): void;
  stderr(text: string): void;
}

export interface ProgramDeps {
  audit(url: string, options: AuditOptions): Promise<Report>;
  writeFile(path: string, data: string): Promise<void>;
}

const defaultIO: ProgramIO = {
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
};

const defaultDeps: ProgramDeps = {
  audit: (url, options) => auditSite(url, options),
  writeFile: (path, data) => writeFileToDisk(path, data, 'utf8'),
};

function formatName(json: boolean, markdown: boolean): string {
  if (json) return 'JSON';
  if (markdown) return 'Markdown';
  return 'text';
}

export async function main(
  argv: readonly string[],
  io: ProgramIO = defaultIO,
  deps: Partial<ProgramDeps> = {},
): Promise<number> {
  const resolved: ProgramDeps = { ...defaultDeps, ...deps };

  let options;
  try {
    options = parseCliArgs(argv);
  } catch (error) {
    if (error instanceof UsageError) {
      io.stderr(`agentready: ${error.message}\n\n${HELP_TEXT}`);
      return EXIT.usage;
    }
    io.stderr('agentready: could not read the command line arguments.\n');
    return EXIT.usage;
  }

  if (options.help) {
    io.stdout(HELP_TEXT);
    return EXIT.ok;
  }
  if (options.version) {
    io.stdout(`agentready ${VERSION}\n`);
    return EXIT.ok;
  }

  const auditOptions: AuditOptions = {};
  if (options.timeoutMs !== null) auditOptions.timeoutMs = options.timeoutMs;
  if (options.allowPrivate) auditOptions.allowPrivate = true;

  let report: Report;
  try {
    report = await resolved.audit(options.url, auditOptions);
  } catch (error) {
    if (error instanceof AuditError) {
      io.stderr(`agentready: ${error.message} (${error.code})\n`);
    } else if (error instanceof Error) {
      io.stderr(`agentready: ${error.message}\n`);
    } else {
      io.stderr('agentready: the audit failed for an unknown reason.\n');
    }
    return EXIT.auditFailed;
  }

  const content = options.json
    ? formatJson(report)
    : options.markdown
      ? formatMarkdown(report)
      : formatText(report, { color: options.color });

  if (options.output) {
    try {
      await resolved.writeFile(options.output, content);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown error';
      io.stderr(`agentready: could not write ${options.output}: ${message}\n`);
      return EXIT.auditFailed;
    }
    io.stdout(`Wrote ${options.output} (${formatName(options.json, options.markdown)} report).\n`);
  } else {
    io.stdout(content);
  }

  const code = exitCodeForScore(report.score, options.minScore);
  if (code === EXIT.belowMinimum) {
    io.stderr(`agentready: score ${report.score} is below the minimum ${options.minScore}.\n`);
  }
  return code;
}
