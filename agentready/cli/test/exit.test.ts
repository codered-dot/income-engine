import { describe, expect, it } from 'vitest';
import { EXIT, exitCodeForScore } from '../src/exit.js';

describe('exit codes', () => {
  it('has the documented values', () => {
    expect(EXIT).toEqual({ ok: 0, auditFailed: 1, belowMinimum: 2, usage: 64 });
  });

  it('returns 0 with no threshold', () => {
    expect(exitCodeForScore(12, null)).toBe(0);
  });

  it('returns 2 below the threshold and 0 at the threshold', () => {
    expect(exitCodeForScore(69, 70)).toBe(2);
    expect(exitCodeForScore(70, 70)).toBe(0);
    expect(exitCodeForScore(95, 70)).toBe(0);
  });
});
