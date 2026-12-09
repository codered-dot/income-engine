import { makeCheck } from '../scoring.js';
import type { CheckResult, Fix, SiteContext } from '../types.js';

/**
 * 8 points: a real Markdown content type (6) and a body that is actually
 * Markdown (2). A plain-text response with Markdown structure earns 4 + 2.
 */
export function checkMarkdownNegotiation(context: SiteContext): CheckResult {
  const probe = context.markdown;
  const contentType = (probe.contentType ?? '').toLowerCase();
  const isMarkdownType =
    contentType.includes('text/markdown') ||
    contentType.includes('text/x-markdown') ||
    contentType.includes('application/markdown');
  const isPlainText = contentType.includes('text/plain');
  const bodyLooksMarkdown = probe.status >= 200 && probe.status < 300 && (/^#{1,6}\s+\S/m.test(probe.text) || /\[[^\]]+\]\([^)]+\)/.test(probe.text));

  let score = 0;
  if (isMarkdownType) score += 6;
  else if (isPlainText && probe.isMarkdown) score += 4;
  if (bodyLooksMarkdown && probe.isMarkdown) score += 2;

  const evidence = [
    {
      label: 'Accept: text/markdown',
      value: probe.status > 0 ? `HTTP ${probe.status}` : probe.error ? `failed: ${probe.error}` : 'not requested',
      ok: probe.status >= 200 && probe.status < 300,
    },
    {
      label: 'Content-Type',
      value: probe.contentType ?? 'missing',
      ok: isMarkdownType || (isPlainText && probe.isMarkdown),
    },
    {
      label: 'Markdown body',
      value: bodyLooksMarkdown ? `Markdown structure in ${probe.bytes} bytes` : 'no heading or link syntax found',
      ok: bodyLooksMarkdown,
    },
    {
      label: 'Response size',
      value: `${probe.bytes} bytes`,
      ok: probe.bytes > 0,
    },
  ];

  const summary = isMarkdownType
    ? 'The server returns Markdown when asked. Agents get clean text, not parsed HTML.'
    : isPlainText && probe.isMarkdown
      ? 'The server returns plain text with Markdown structure. Set the Markdown content type.'
      : 'The server ignores Accept: text/markdown and returns HTML.';

  const fix: Fix | undefined = score >= 8
    ? undefined
    : {
        title: 'Return Markdown when Accept asks for it',
        detail:
          'Inspect the Accept header. If it contains text/markdown, return the same content as Markdown with Content-Type: text/markdown; charset=utf-8 and Vary: Accept. Cache both variants separately.',
        language: 'ts',
        code: [
          "const accept = request.headers.get('accept') ?? '';",
          "if (accept.includes('text/markdown')) {",
          "  const markdown = await renderMarkdown(new URL(request.url).pathname);",
          '  return new Response(markdown, {',
          "    headers: { 'content-type': 'text/markdown; charset=utf-8', vary: 'Accept' },",
          '  });',
          '}',
        ].join('\n'),
      };

  return makeCheck('markdown-negotiation', score, summary, evidence, fix);
}
