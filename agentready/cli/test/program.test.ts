import { AuditError } from '@agentready/core';
import { describe, expect, it } from 'vitest';
import type { ProgramDeps, ProgramIO } from '../src/program.js';
import { main } from '../src/program.js';
import { makeReport } from './fixture.js';

function capture(): { io: ProgramIO; stdout(): string; stderr(): string } {
  let out = '';
  let err = '';
  return {
    io: {
      stdout: (text) => {
        out += text;
      },
      stderr: (text) => {
        err += text;
      },
    },
    stdout: () => out,
    stderr: () => err,
  };
}

function deps(overrides: Partial<ProgramDeps> = {}): Partial<ProgramDeps> {
  return {
    audit: async () => makeReport(),
    writeFile: async () => undefined,
    ...overrides,
  };
}

describe('program', () => {
  it('prints help and version without an audit', async () => {
    const help = capture();
    expect(await main(['--help'], help.io)).toBe(0);
    expect(help.stdout()).toContain('Usage:');

    const version = capture();
    expect(await main(['--version'], version.io)).toBe(0);
    expect(version.stdout()).toContain('agentready 0.1.0');
  });

  it('returns 64 for a usage error', async () => {
    const program = capture();
    expect(await main([], program.io)).toBe(64);
    expect(program.stderr()).toContain('A website address is required.');
    expect(program.stderr()).toContain('Usage:');
  });

  it('prints a text report and returns 0', async () => {
    const program = capture();
    expect(await main(['example.com'], program.io, deps())).toBe(0);
    expect(program.stdout()).toContain('70/100');
    expect(program.stdout()).toContain('TOP FIXES');
  });

  it('returns 2 below --min-score', async () => {
    const program = capture();
    expect(await main(['example.com', '--min-score', '80'], program.io, deps())).toBe(2);
    expect(program.stderr()).toContain('score 70 is below the minimum 80');
  });

  it('returns 2 when the score is just below the threshold', async () => {
    const program = capture();
    expect(await main(['example.com', '--min-score', '70.5'], program.io, deps())).toBe(2);
  });

  it('returns 0 when the score meets the threshold', async () => {
    const program = capture();
    expect(await main(['example.com', '--min-score', '70'], program.io, deps())).toBe(0);
  });

  it('returns 1 for an audit error without a stack trace', async () => {
    const error = new AuditError('timeout', 'The site did not answer in time.');
    const program = capture();
    const code = await main(['example.com'], program.io, deps({ audit: async () => Promise.reject(error) }));
    expect(code).toBe(1);
    expect(program.stderr()).toContain('The site did not answer in time. (timeout)');
    expect(program.stderr()).not.toContain('at AuditError');
  });

  it('writes Markdown to a file and confirms on stdout', async () => {
    const writes: Array<{ path: string; data: string }> = [];
    const program = capture();
    const code = await main(
      ['example.com', '--markdown', '--output', 'report.md'],
      program.io,
      deps({
        writeFile: async (path, data) => {
          writes.push({ path, data });
        },
      }),
    );
    expect(code).toBe(0);
    expect(writes[0]?.path).toBe('report.md');
    expect(writes[0]?.data).toContain('<!-- agentready-report -->');
    expect(program.stdout()).toBe('Wrote report.md (Markdown report).\n');
  });

  it('prints valid JSON', async () => {
    const program = capture();
    expect(await main(['example.com', '--json'], program.io, deps())).toBe(0);
    expect(JSON.parse(program.stdout())).toMatchObject({ score: 70, host: 'example.com' });
  });

  it('passes timeout and allow-private to the engine', async () => {
    let received: { url: string; timeoutMs?: number; allowPrivate?: boolean } | null = null;
    const program = capture();
    await main(
      ['127.0.0.1', '--timeout', '1500', '--allow-private'],
      program.io,
      deps({
        audit: async (url, options) => {
          received = { url, timeoutMs: options.timeoutMs, allowPrivate: options.allowPrivate };
          return makeReport();
        },
      }),
    );
    expect(received).toEqual({ url: '127.0.0.1', timeoutMs: 1500, allowPrivate: true });
  });

  it('returns 1 when the output file cannot be written', async () => {
    const program = capture();
    const code = await main(
      ['example.com', '--output', '/nope/report.txt'],
      program.io,
      deps({
        writeFile: async () => Promise.reject(new Error('permission denied')),
      }),
    );
    expect(code).toBe(1);
    expect(program.stderr()).toContain('could not write /nope/report.txt: permission denied');
  });
});
