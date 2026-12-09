import { describe, expect, it } from 'vitest';
import { formatJson, formatMarkdown, formatText, MARKER } from '../src/format.js';
import { makeReport } from './fixture.js';

describe('text formatter', () => {
  const text = formatText(makeReport());

  it('shows the score, grade and host', () => {
    expect(text).toContain('70/100');
    expect(text).toContain('Grade C-');
    expect(text).toContain('https://example.com/');
  });

  it('shows every check with a plain-text status', () => {
    expect(text).toContain('PASS');
    expect(text).toContain('PARTIAL');
    expect(text).toContain('FAIL');
    expect(text.match(/PASS|PARTIAL|FAIL/g)).toHaveLength(11);
  });

  it('shows evidence for failing checks and the top fixes', () => {
    expect(text).toContain('Problem: missing or incomplete');
    expect(text).toContain('1. Fix Structured data (+6 points)');
    expect(text).toContain('Code (html):');
  });

  it('fits 78 columns and contains no ANSI when colour is off', () => {
    for (const line of text.split('\n')) {
      expect(line.length).toBeLessThanOrEqual(78);
    }
    expect(text).not.toContain('\u001b[');
  });
});

describe('markdown formatter', () => {
  const markdown = formatMarkdown(makeReport());

  it('starts with the comment marker and a score heading', () => {
    expect(markdown.startsWith(MARKER)).toBe(true);
    expect(markdown).toContain('## AgentReady score: 70/100 (C-)');
  });

  it('contains all checks in a table', () => {
    expect(markdown).toContain('| Check | Score | Status |');
    expect(markdown).toContain('| AI crawler access | 10/10 | Pass |');
    expect(markdown.match(/^\| .* \| \d+\/\d+ \| (Pass|Partial|Fail) \|$/gm)).toHaveLength(11);
  });

  it('stays short enough for a pull request comment', () => {
    expect(markdown).toContain('### Top fixes');
    expect(markdown).toContain('(+6 points)');
    expect(markdown.split('\n').length).toBeLessThan(60);
  });
});

describe('JSON formatter', () => {
  it('round-trips the report', () => {
    const report = makeReport();
    const parsed: unknown = JSON.parse(formatJson(report));
    expect(parsed).toMatchObject({ score: report.score, grade: report.grade, host: report.host });
  });
});
