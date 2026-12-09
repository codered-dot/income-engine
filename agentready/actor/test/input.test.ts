import { describe, expect, it } from 'vitest';
import { normalizeInput } from '../src/input.js';

describe('Actor input normalization', () => {
  it('normalizes schemes, deduplicates and rejects private or invalid URLs', () => {
    const input = normalizeInput({
      urls: ['example.com', 'https://example.com/', 'ftp://example.com/file', 'http://localhost:3000'],
    });
    expect(input.urls).toEqual(['https://example.com/']);
    expect(input.duplicates).toBe(1);
    expect(input.invalid).toBe(2);
  });

  it('accepts {url} objects for startUrl-style input', () => {
    const input = normalizeInput({
      urls: [{ url: 'https://a.example/page' }, { url: 'https://b.example' }, { nope: true }],
    });
    expect(input.urls).toEqual(['https://a.example/page', 'https://b.example/']);
    expect(input.invalid).toBe(1);
  });

  it('caps the list at 500 unique URLs', () => {
    const urls = Array.from({ length: 620 }, (_, index) => `https://site-${index}.example`);
    const input = normalizeInput({ urls });
    expect(input.urls).toHaveLength(500);
    expect(input.overLimit).toBe(120);
  });

  it('clamps timeout, concurrency and minimum score', () => {
    const input = normalizeInput({
      urls: ['https://example.com'],
      timeoutSecs: 1,
      maxConcurrency: 99,
      minScore: 140,
    });
    expect(input.timeoutSecs).toBe(5);
    expect(input.maxConcurrency).toBe(5);
    expect(input.minScore).toBe(100);
  });

  it('uses safe defaults and keeps evidence unless explicitly disabled', () => {
    const defaults = normalizeInput({ urls: ['https://example.com'] });
    expect(defaults.timeoutSecs).toBe(15);
    expect(defaults.maxConcurrency).toBe(2);
    expect(defaults.minScore).toBeNull();
    expect(defaults.includeEvidence).toBe(true);

    const compact = normalizeInput({ urls: ['https://example.com'], includeEvidence: false });
    expect(compact.includeEvidence).toBe(false);
  });

  it('handles a single URL string and empty input', () => {
    expect(normalizeInput({ urls: 'https://example.com' }).urls).toEqual(['https://example.com/']);
    expect(normalizeInput({}).urls).toEqual([]);
    expect(normalizeInput({ urls: [] }).urls).toEqual([]);
  });
});
