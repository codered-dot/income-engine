import { AuditError } from './errors.js';

const BLOCKED_HOSTS = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata',
  'metadata.google.internal',
  'instance-data',
  'kubernetes.default',
  'kubernetes.default.svc',
]);

const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.home.arpa', '.svc', '.cluster.local'];

/** True when the host is a private, loopback, link-local or metadata address. */
export function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host) return true;
  if (BLOCKED_HOSTS.has(host)) return true;
  if (BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true;

  if (isIpv4(host)) {
    const [a = 0, b = 0] = host.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  if (host.includes(':')) {
    if (host === '::' || host === '::1') return true;
    if (host.startsWith('fc') || host.startsWith('fd')) return true;
    if (host.startsWith('fe8') || host.startsWith('fe9') || host.startsWith('fea') || host.startsWith('feb')) return true;
    if (host.startsWith('::ffff:')) return isPrivateHost(host.slice(7));
    return false;
  }

  return false;
}

function isIpv4(host: string): boolean {
  const parts = host.split('.');
  return parts.length === 4 && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}

/** Add a scheme, drop the fragment and return a canonical URL. */
export function normalizeUrl(input: string): URL {
  const trimmed = input.trim();
  if (!trimmed) throw new AuditError('invalid-url', 'Enter a website address, for example example.com.');

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new AuditError('invalid-url', `"${input}" is not a valid website address.`);
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new AuditError('invalid-url', 'Only http and https addresses can be audited.');
  }
  if (url.username || url.password) {
    throw new AuditError('invalid-url', 'Addresses with a username or password are not supported.');
  }
  url.hash = '';
  return url;
}

/** Reject SSRF targets. Called for the first URL and for every redirect hop. */
export function validateTargetUrl(url: URL, allowPrivate = false): void {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new AuditError('blocked-url', 'Only http and https addresses can be audited.', { url: url.toString() });
  }
  if (url.username || url.password) {
    throw new AuditError('blocked-url', 'Addresses with a username or password are not supported.', { url: url.toString() });
  }
  if (!allowPrivate) {
    if (isPrivateHost(url.hostname)) {
      throw new AuditError('blocked-url', 'Private and local addresses cannot be audited.', { url: url.toString() });
    }
    if (url.port && url.port !== '80' && url.port !== '443') {
      throw new AuditError('blocked-url', 'Only standard web ports are allowed.', { url: url.toString() });
    }
  }
  if (url.href.length > 2048) {
    throw new AuditError('invalid-url', 'The address is too long.', { url: url.toString() });
  }
}
