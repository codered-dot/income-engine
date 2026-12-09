const RESET = '\u001b[0m';

const CODES = {
  bold: 1,
  dim: 2,
  red: 31,
  green: 32,
  yellow: 33,
  cyan: 36,
} as const;

export interface Palette {
  enabled: boolean;
  bold(text: string): string;
  dim(text: string): string;
  red(text: string): string;
  green(text: string): string;
  yellow(text: string): string;
  cyan(text: string): string;
}

function paint(enabled: boolean, code: number, text: string): string {
  return enabled ? `\u001b[${code}m${text}${RESET}` : text;
}

export function createPalette(enabled: boolean): Palette {
  return {
    enabled,
    bold: (text) => paint(enabled, CODES.bold, text),
    dim: (text) => paint(enabled, CODES.dim, text),
    red: (text) => paint(enabled, CODES.red, text),
    green: (text) => paint(enabled, CODES.green, text),
    yellow: (text) => paint(enabled, CODES.yellow, text),
    cyan: (text) => paint(enabled, CODES.cyan, text),
  };
}

/**
 * Color is opt-in only when the output is a terminal. NO_COLOR (any value) and
 * --no-color always win, so piping and CI logs stay plain text.
 */
export function resolveColor(noColor: boolean, env: NodeJS.ProcessEnv, isTTY: boolean): boolean {
  if (noColor) return false;
  if ('NO_COLOR' in env) return false;
  return isTTY;
}
