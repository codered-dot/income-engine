import { describe, expect, it } from 'vitest';
import { parseCliArgs, UsageError } from '../src/args.js';
import { resolveColor } from '../src/color.js';

const plain = { env: {}, isTTY: false };

describe('argument parsing', () => {
  it('reads a URL and default options', () => {
    const options = parseCliArgs(['example.com'], plain);
    expect(options).toMatchObject({
      url: 'example.com',
      json: false,
      markdown: false,
      minScore: null,
      timeoutMs: null,
      output: null,
      allowPrivate: false,
      color: false,
    });
  });

  it('reads every option', () => {
    const options = parseCliArgs(
      [
        'https://example.com/path',
        '--json',
        '--min-score',
        '80',
        '--timeout',
        '2500',
        '--output',
        'report.json',
        '--allow-private',
      ],
      plain,
    );
    expect(options).toMatchObject({
      url: 'https://example.com/path',
      json: true,
      minScore: 80,
      timeoutMs: 2500,
      output: 'report.json',
      allowPrivate: true,
    });
  });

  it('accepts --markdown and --no-color', () => {
    const options = parseCliArgs(['example.com', '--markdown', '--no-color'], { env: {}, isTTY: true });
    expect(options.markdown).toBe(true);
    expect(options.color).toBe(false);
  });

  it('requires exactly one URL', () => {
    expect(() => parseCliArgs([], plain)).toThrow(UsageError);
    expect(() => parseCliArgs(['a.com', 'b.com'], plain)).toThrow(/one website/i);
  });

  it('rejects unknown options and missing values', () => {
    expect(() => parseCliArgs(['example.com', '--wat'], plain)).toThrow(UsageError);
    expect(() => parseCliArgs(['example.com', '--min-score'], plain)).toThrow(UsageError);
  });

  it('rejects an invalid score or timeout', () => {
    expect(() => parseCliArgs(['example.com', '--min-score', '101'], plain)).toThrow(/between 0 and 100/);
    expect(() => parseCliArgs(['example.com', '--min-score', 'abc'], plain)).toThrow(/between 0 and 100/);
    expect(() => parseCliArgs(['example.com', '--timeout', '0'], plain)).toThrow(/between 1/);
  });

  it('rejects two output formats at once', () => {
    expect(() => parseCliArgs(['example.com', '--json', '--markdown'], plain)).toThrow(/either --json or --markdown/);
  });

  it('allows --help and --version without a URL', () => {
    expect(parseCliArgs(['--help'], plain).help).toBe(true);
    expect(parseCliArgs(['--version'], plain).version).toBe(true);
  });

  it('honours NO_COLOR and the terminal check', () => {
    expect(resolveColor(false, {}, true)).toBe(true);
    expect(resolveColor(false, { NO_COLOR: '' }, true)).toBe(false);
    expect(resolveColor(false, {}, false)).toBe(false);
    expect(parseCliArgs(['example.com'], { env: { NO_COLOR: '1' }, isTTY: true }).color).toBe(false);
  });
});
