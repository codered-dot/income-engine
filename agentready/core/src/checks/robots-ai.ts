import { robotsDecision } from '../robots.js';
import { makeCheck } from '../scoring.js';
import { AI_BOTS, type CheckResult, type Evidence, type Fix, type SiteContext } from '../types.js';

/**
 * 10 points: two for each of the five crawlers that feed AI answer engines.
 * Access is decided on the path that was audited, not just "/".
 */
export function checkRobotsAi(context: SiteContext): CheckResult {
  const path = context.path || '/';
  const rows = AI_BOTS.map((bot) => ({ bot, decision: robotsDecision(context.robots.parsed, bot, path) }));
  const blocked = rows.filter((row) => !row.decision.allowed);
  const allowedCount = rows.length - blocked.length;
  const score = allowedCount * 2;

  const evidence: Evidence[] = rows.map((row) => ({
    label: row.bot,
    value: row.decision.allowed
      ? context.robots.source === 'missing'
        ? 'allowed (no robots.txt)'
        : 'allowed'
      : `blocked by ${row.decision.rule ?? 'robots.txt'}`,
    ok: row.decision.allowed,
  }));
  evidence.push({
    label: 'robots.txt',
    value:
      context.robots.source === 'missing'
        ? 'not found — all crawlers are allowed by default'
        : context.robots.source === 'robots.txt'
          ? `found at ${context.origin}/robots.txt`
          : 'unreachable',
    ok: context.robots.source !== 'unreachable',
  });

  const summary =
    blocked.length === 0
      ? `All 5 AI crawlers may read ${path}.`
      : `${blocked.length} of 5 AI crawlers are blocked from ${path}. Those engines cannot cite this page.`;

  if (blocked.length === 0) return makeCheck('robots-ai', score, summary, evidence);

  const blockedBots = blocked.map((row) => row.bot);
  const fix: Fix = {
    title: `Allow ${blockedBots.join(' and ')} in robots.txt`,
    detail:
      'Add a group for each blocked crawler with "Allow: /". A group for one bot replaces the wildcard group for that bot. Keep private paths out of the allow list. Per-bot blocking is the most common reason a site never appears in AI answers.',
    language: 'text',
    code: [...blockedBots.map((bot) => `User-agent: ${bot}\nAllow: /`), `Sitemap: ${context.origin}/sitemap.xml`].join('\n\n'),
  };

  return makeCheck('robots-ai', score, summary, evidence, fix);
}
