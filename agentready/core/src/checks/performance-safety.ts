import { makeCheck } from '../scoring.js';
import type { CheckResult, Fix, SiteContext } from '../types.js';
import { formatBytes } from '../util.js';

/**
 * 6 points: HTTPS (1), TTFB (1), page weight (1), compression (1),
 * security headers (1) and a clean page without interstitials (1).
 */
export function checkPerformanceSafety(context: SiteContext): CheckResult {
  const { headers } = context;
  const https = new URL(context.finalUrl).protocol === 'https:';

  let ttfbScore = 0;
  if (context.ttfbMs <= 1000) ttfbScore = 1;
  else if (context.ttfbMs <= 2500) ttfbScore = 0.5;

  let sizeScore = 0;
  if (context.htmlBytes <= 500 * 1024) sizeScore = 1;
  else if (context.htmlBytes <= 1024 * 1024) sizeScore = 0.5;

  const encoding = (headers['content-encoding'] ?? '').toLowerCase();
  const compressed = /^(br|gzip|zstd|deflate)\b/.test(encoding);

  const csp = headers['content-security-policy'] ?? '';
  const securityHeaders = [
    Boolean(headers['strict-transport-security']),
    Boolean(csp),
    Boolean(headers['x-content-type-options']),
    Boolean(headers['referrer-policy']),
    Boolean(headers['permissions-policy']),
    Boolean(headers['x-frame-options']) || /frame-ancestors/i.test(csp),
  ].filter(Boolean).length;
  let headerScore = 0;
  if (securityHeaders >= 3) headerScore = 1;
  else if (securityHeaders >= 1) headerScore = 0.5;

  const clean = context.dom.interstitials.length === 0 && !context.dom.noindex && !context.dom.metaRefresh;
  const cleanScore = clean ? 1 : 0;

  const score = (https ? 1 : 0) + ttfbScore + sizeScore + (compressed ? 1 : 0) + headerScore + cleanScore;

  const evidence = [
    { label: 'HTTPS', value: https ? 'yes' : 'no — plain HTTP', ok: https },
    { label: 'TTFB', value: `${context.ttfbMs} ms`, ok: context.ttfbMs <= 1000 },
    { label: 'HTML weight', value: formatBytes(context.htmlBytes), ok: context.htmlBytes <= 500 * 1024 },
    { label: 'Compression', value: encoding || 'no content-encoding header', ok: compressed },
    {
      label: 'Security headers',
      value: `${securityHeaders} of 6 present (HSTS, CSP, nosniff, referrer, permissions, frame)`,
      ok: securityHeaders >= 3,
    },
    {
      label: 'Interstitials and indexing',
      value: !clean
        ? [
            context.dom.interstitials.length > 0 && `overlay: ${context.dom.interstitials.join(', ')}`,
            context.dom.noindex && 'meta robots noindex',
            context.dom.metaRefresh && 'meta refresh',
          ]
            .filter(Boolean)
            .join('; ')
        : 'no blocking overlay, no noindex, no redirect meta',
      ok: clean,
    },
  ];

  const issues = [
    !https && 'no HTTPS',
    ttfbScore < 1 && 'slow TTFB',
    sizeScore < 1 && 'heavy HTML',
    !compressed && 'no compression',
    headerScore < 1 && 'few security headers',
    !clean && 'interstitial or noindex',
  ].filter((value): value is string => Boolean(value));

  const summary =
    score >= 6
      ? 'Fast, compressed, HTTPS with security headers and no blocking overlay.'
      : `Performance and safety issues: ${issues.join(', ')}.`;

  const fix: Fix | undefined = score >= 6
    ? undefined
    : {
        title: 'Trim the page and set security headers',
        detail:
          'Compress HTML with brotli or gzip, keep the first response fast and under 500 KB, and serve only over HTTPS. Add HSTS, a content security policy, X-Content-Type-Options: nosniff and a referrer policy. Do not show a full-screen cookie or newsletter overlay before the content.',
        language: 'text',
        code: [
          '# Cloudflare Pages _headers',
          '/*',
          '  Strict-Transport-Security: max-age=31536000; includeSubDomains',
          "  Content-Security-Policy: default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'",
          '  X-Content-Type-Options: nosniff',
          '  Referrer-Policy: strict-origin-when-cross-origin',
          '  Permissions-Policy: camera=(), microphone=(), geolocation=()',
          '  X-Frame-Options: DENY',
        ].join('\n'),
      };

  return makeCheck('performance-safety', score, summary, evidence, fix);
}
