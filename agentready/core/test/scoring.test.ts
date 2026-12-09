import { describe, expect, it } from 'vitest';
import { CHECK_DEFINITIONS } from '../src/types.js';
import { buildFixList, gradeFor, makeCheck, MAX_SCORE, statusFor } from '../src/scoring.js';

describe('scoring', () => {
  it('has 11 checks that add up to 100 points', () => {
    expect(CHECK_DEFINITIONS).toHaveLength(11);
    expect(MAX_SCORE).toBe(100);
  });

  it('maps scores to letter grades', () => {
    expect(gradeFor(100)).toBe('A+');
    expect(gradeFor(93)).toBe('A');
    expect(gradeFor(90)).toBe('A-');
    expect(gradeFor(83)).toBe('B');
    expect(gradeFor(73)).toBe('C');
    expect(gradeFor(60)).toBe('D-');
    expect(gradeFor(59)).toBe('F');
  });

  it('marks pass at 90 percent and partial at 50 percent', () => {
    expect(statusFor(9, 10)).toBe('pass');
    expect(statusFor(5, 10)).toBe('partial');
    expect(statusFor(4, 10)).toBe('fail');
  });

  it('clamps check scores to the documented weight', () => {
    const check = makeCheck('mcp', 99, 'summary', []);
    expect(check.score).toBe(6);
    expect(check.maxScore).toBe(6);
  });

  it('sorts fixes by the points they recover', () => {
    const fixes = buildFixList([
      makeCheck('mcp', 3, 'a', [], { title: 'A', detail: 'a' }),
      makeCheck('structured-data', 0, 'b', [], { title: 'B', detail: 'b' }),
      makeCheck('sitemap', 6, 'c', []),
    ]);
    expect(fixes.map((fix) => fix.checkId)).toEqual(['structured-data', 'mcp']);
    expect(fixes[0]?.points).toBe(12);
  });
});
