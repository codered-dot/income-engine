import { parseArgs } from 'node:util';
import { resolveColor } from './color.js';

export const USAGE_EXIT_CODE = 64;

export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UsageError';
  }
}

export interface CliOptions {
  url: string;
  json: boolean;
  markdown: boolean;
  minScore: number | null;
  timeoutMs: number | null;
  output: string | null;
  allowPrivate: boolean;
  color: boolean;
  help: boolean;
  version: boolean;
}

export interface ParseContext {
  env?: NodeJS.ProcessEnv;
  isTTY?: boolean;
}

const OPTIONS = {
  json: { type: 'boolean' },
  markdown: { type: 'boolean' },
  'min-score': { type: 'string' },
  timeout: { type: 'string' },
  output: { type: 'string' },
  'no-color': { type: 'boolean' },
  'allow-private': { type: 'boolean' },
  version: { type: 'boolean' },
  help: { type: 'boolean' },
} as const;

function numberOption(value: string | undefined, flag: string, min: number, max: number): number | null {
  if (value === undefined) return null;
  const trimmed = value.trim();
  const parsed = Number(trimmed);
  if (trimmed === '' || !Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new UsageError(`${flag} must be a number between ${min} and ${max}.`);
  }
  return parsed;
}

export function parseCliArgs(argv: readonly string[], context: ParseContext = {}): CliOptions {
  let values: {
    json?: boolean;
    markdown?: boolean;
    'min-score'?: string;
    timeout?: string;
    output?: string;
    'no-color'?: boolean;
    'allow-private'?: boolean;
    version?: boolean;
    help?: boolean;
  };
  let positionals: string[];

  try {
    const parsed = parseArgs({
      args: [...argv],
      options: OPTIONS,
      allowPositionals: true,
      strict: true,
    });
    values = parsed.values;
    positionals = parsed.positionals;
  } catch (error) {
    throw new UsageError(error instanceof Error ? error.message : 'Invalid arguments.');
  }

  const help = values.help === true;
  const version = values.version === true;
  const url = positionals[0] ?? '';

  if (help || version) {
    return {
      url,
      json: values.json === true,
      markdown: values.markdown === true,
      minScore: null,
      timeoutMs: null,
      output: null,
      allowPrivate: values['allow-private'] === true,
      color: false,
      help,
      version,
    };
  }

  if (positionals.length === 0) {
    throw new UsageError('A website address is required.');
  }
  if (positionals.length > 1) {
    throw new UsageError('Only one website address can be audited at a time.');
  }
  if (values.json === true && values.markdown === true) {
    throw new UsageError('Choose either --json or --markdown, not both.');
  }

  const minScore = numberOption(values['min-score'], '--min-score', 0, 100);
  const timeoutMs = numberOption(values.timeout, '--timeout', 1, 600_000);

  const output = values.output?.trim() ?? null;
  if (values.output !== undefined && !output) {
    throw new UsageError('--output needs a file path.');
  }

  return {
    url,
    json: values.json === true,
    markdown: values.markdown === true,
    minScore,
    timeoutMs: timeoutMs === null ? null : Math.round(timeoutMs),
    output,
    allowPrivate: values['allow-private'] === true,
    color: resolveColor(
      values['no-color'] === true,
      context.env ?? process.env,
      context.isTTY ?? Boolean(process.stdout.isTTY),
    ),
    help: false,
    version: false,
  };
}
