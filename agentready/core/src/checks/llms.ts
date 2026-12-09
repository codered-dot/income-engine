import { makeCheck } from '../scoring.js';
import type { CheckResult, Fix, SiteContext } from '../types.js';

/**
 * 10 points: /llms.txt presence (5), quality (3), and /llms-full.txt (2).
 * Quality means a title line, real links and enough text to explain the site.
 */
export function checkLlmsTxt(context: SiteContext): CheckResult {
  const llms = context.files['llms.txt'];
  const full = context.files['llms-full.txt'];
  const found = llms?.found ?? false;
  const text = llms?.text ?? '';
  const hasTitle = /^#\s+\S/m.test(text);
  const linkCount = text.match(/\]\([^)]+\)/g)?.length ?? 0;
  const substantial = text.trim().length >= 300;

  let score = 0;
  if (found) score += 5;
  if (found && hasTitle) score += 1;
  if (found && linkCount >= 3) score += 1;
  if (found && substantial) score += 1;
  if (full?.found) score += full.bytes >= 500 ? 2 : 1;

  const evidence = [
    {
      label: '/llms.txt',
      value: found
        ? `found (${llms?.bytes ?? 0} bytes, HTTP ${llms?.status})`
        : context.files['llms.txt']?.error
          ? `not available: ${context.files['llms.txt']?.error}`
          : 'not found',
      ok: found,
    },
    { label: 'Title line', value: hasTitle ? 'first heading present' : 'missing "# Site name" heading', ok: hasTitle },
    { label: 'Curated links', value: `${linkCount} Markdown links`, ok: linkCount >= 3 },
    { label: 'Length', value: `${text.trim().length} characters`, ok: substantial },
    {
      label: '/llms-full.txt',
      value: full?.found ? `found (${full.bytes} bytes)` : 'not found',
      ok: full?.found ?? false,
    },
  ];

  const summary = found
    ? `llms.txt found with ${linkCount} links${full?.found ? '' : '; llms-full.txt is missing'}.`
    : 'No llms.txt. Models get navigation and boilerplate instead of a curated map.';

  const fix: Fix | undefined = found && hasTitle && linkCount >= 3 && substantial && full?.found
    ? undefined
    : {
        title: 'Publish /llms.txt and /llms-full.txt',
        detail:
          'llms.txt is a short Markdown map of the site: what the company does, the pages that matter and the canonical facts. Keep each link on one line with a one-sentence description. llms-full.txt holds the long-form text for a full-context read.',
        language: 'markdown',
        code: [
          '# Example Inc',
          '',
          '> Example Inc builds inventory software for independent bike shops.',
          '',
          'Example Inc is based in Leeds, UK. Support: support@example.com.',
          '',
          '## Docs',
          '- [Getting started](https://example.com/docs/start): install and first sync',
          '- [API reference](https://example.com/docs/api): REST endpoints and auth',
          '- [Pricing](https://example.com/pricing): plans and limits',
          '',
          '## Company',
          '- [About](https://example.com/about): team and history',
          '- [Contact](https://example.com/contact): sales and support',
        ].join('\n'),
      };

  return makeCheck('llms-txt', score, summary, evidence, fix);
}
