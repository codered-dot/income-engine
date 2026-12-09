import { describe, expect, it } from 'vitest';
import { AuditError } from '../src/errors.js';
import { isPrivateHost, normalizeUrl, validateTargetUrl } from '../src/url.js';

describe('URL safety', () => {
  it('adds https and removes fragments', () => {
    expect(normalizeUrl('example.com/path#top').toString()).toBe('https://example.com/path');
    expect(normalizeUrl('  https://example.com/  ').toString()).toBe('https://example.com/');
  });

  it('rejects unsupported schemes and credentials', () => {
    expect(() => normalizeUrl('ftp://example.com/file')).toThrow(AuditError);
    expect(() => normalizeUrl('javascript:alert(1)')).toThrow(AuditError);
    expect(() => normalizeUrl('https://user:pass@example.com/')).toThrow(AuditError);
    expect(() => normalizeUrl('')).toThrow(AuditError);
  });

  it('detects private and metadata hosts', () => {
    expect(isPrivateHost('localhost')).toBe(true);
    expect(isPrivateHost('api.internal')).toBe(true);
    expect(isPrivateHost('127.0.0.1')).toBe(true);
    expect(isPrivateHost('10.1.2.3')).toBe(true);
    expect(isPrivateHost('172.20.0.1')).toBe(true);
    expect(isPrivateHost('192.168.1.1')).toBe(true);
    expect(isPrivateHost('169.254.169.254')).toBe(true);
    expect(isPrivateHost('[::1]')).toBe(true);
    expect(isPrivateHost('example.com')).toBe(false);
    expect(isPrivateHost('8.8.8.8')).toBe(false);
  });

  it('blocks private targets unless explicitly allowed', () => {
    const url = new URL('http://127.0.0.1:8080/');
    expect(() => validateTargetUrl(url, false)).toThrow(AuditError);
    expect(() => validateTargetUrl(url, true)).not.toThrow();
  });

  it('blocks unusual ports for public audits', () => {
    expect(() => validateTargetUrl(new URL('https://example.com:8443/'), false)).toThrow(AuditError);
    expect(() => validateTargetUrl(new URL('https://example.com:443/'), false)).not.toThrow();
  });
});
