import type { RobotsDecision, RobotsGroup, RobotsRule, RobotsTxt } from './types.js';

/**
 * A small, strict robots.txt parser. It follows RFC 9309 closely enough for
 * crawl decisions: group selection by product token, longest-match paths,
 * `*` and `$` wildcards, and Allow winning ties.
 */
export function parseRobots(text: string, sourceUrl = ''): RobotsTxt {
  const groups: RobotsGroup[] = [];
  const sitemaps: string[] = [];
  let current: RobotsGroup | null = null;
  let collectingAgents = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const separator = line.indexOf(':');
    if (separator < 0) continue;
    const field = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();

    if (field === 'user-agent') {
      if (!current || !collectingAgents) {
        current = { agents: [], rules: [], crawlDelay: null };
        groups.push(current);
        collectingAgents = true;
      }
      if (value) current.agents.push(value.toLowerCase());
      continue;
    }

    collectingAgents = false;
    if (field === 'sitemap') {
      if (value) sitemaps.push(value);
      continue;
    }
    if (!current) continue;
    if (field === 'allow' || field === 'disallow') {
      if (value) current.rules.push({ type: field, path: value });
      continue;
    }
    if (field === 'crawl-delay') {
      const delay = Number.parseFloat(value);
      if (Number.isFinite(delay) && delay >= 0) current.crawlDelay = delay;
    }
  }

  return { groups, sitemaps, sourceUrl };
}

function agentMatches(groupAgent: string, botToken: string): boolean {
  if (groupAgent === '*') return true;
  const token = botToken.toLowerCase();
  return token === groupAgent || token.startsWith(groupAgent);
}

/**
 * Decide whether `bot` may fetch `path`. Missing robots.txt means allowed.
 * A 401/403/5xx robots response must be treated as a full disallow by the caller.
 */
export function robotsDecision(robots: RobotsTxt | null, bot: string, path: string): RobotsDecision {
  if (!robots) {
    return { allowed: true, agent: bot, rule: null, reason: 'No robots.txt: crawling is allowed.' };
  }

  const specific = robots.groups.filter((group) => group.agents.some((agent) => agent !== '*' && agentMatches(agent, bot)));
  const wildcard = robots.groups.filter((group) => group.agents.includes('*'));
  const groups = specific.length > 0 ? specific : wildcard;

  if (groups.length === 0) {
    return { allowed: true, agent: bot, rule: null, reason: 'No rule for this bot: crawling is allowed.' };
  }

  let best: { rule: RobotsRule; length: number; allow: boolean } | null = null;
  for (const group of groups) {
    for (const rule of group.rules) {
      if (!matchesPath(rule.path, path)) continue;
      const length = rule.path.length;
      if (!best || length > best.length || (length === best.length && rule.type === 'allow' && !best.allow)) {
        best = { rule, length, allow: rule.type === 'allow' };
      }
    }
  }

  if (!best) {
    return { allowed: true, agent: bot, rule: null, reason: 'No matching Disallow rule for this path.' };
  }
  return {
    allowed: best.allow,
    agent: bot,
    rule: `${best.rule.type === 'allow' ? 'Allow' : 'Disallow'}: ${best.rule.path}`,
    reason: best.allow ? 'Explicitly allowed by robots.txt.' : 'Blocked by robots.txt.',
  };
}

/** Translate a robots path with `*` and `$` into a matcher. */
export function matchesPath(rulePath: string, path: string): boolean {
  if (rulePath === '') return false;
  const anchored = rulePath.endsWith('$');
  const pattern = (anchored ? rulePath.slice(0, -1) : rulePath)
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  const regex = new RegExp(`^${pattern}${anchored ? '$' : ''}`);
  return regex.test(path);
}

/** Parse Crawl-delay for a bot, when the matching group sets one. */
export function robotsDelay(robots: RobotsTxt | null, bot: string): number | null {
  if (!robots) return null;
  const specific = robots.groups.filter((group) => group.agents.some((agent) => agent !== '*' && agentMatches(agent, bot)));
  const groups = specific.length > 0 ? specific : robots.groups.filter((group) => group.agents.includes('*'));
  for (const group of groups) {
    if (group.crawlDelay !== null) return group.crawlDelay;
  }
  return null;
}
