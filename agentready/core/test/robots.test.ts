import { describe, expect, it } from 'vitest';
import { matchesPath, parseRobots, robotsDecision, robotsDelay } from '../src/robots.js';

describe('robots.txt parser', () => {
  const text = `
# comment
User-agent: GPTBot
User-agent: ClaudeBot
Disallow: /private
Allow: /private/public
Crawl-delay: 2

User-agent: *
Disallow: /admin
Allow: /admin/login
Sitemap: https://example.com/sitemap.xml
`;

  it('groups consecutive user agents and reads sitemaps', () => {
    const robots = parseRobots(text);
    expect(robots.groups).toHaveLength(2);
    expect(robots.groups[0]?.agents).toEqual(['gptbot', 'claudebot']);
    expect(robots.groups[0]?.crawlDelay).toBe(2);
    expect(robots.sitemaps).toEqual(['https://example.com/sitemap.xml']);
  });

  it('uses the longest matching rule and lets Allow win ties', () => {
    const robots = parseRobots(text);
    expect(robotsDecision(robots, 'GPTBot', '/private').allowed).toBe(false);
    expect(robotsDecision(robots, 'GPTBot', '/private/public').allowed).toBe(true);
    expect(robotsDecision(robots, 'GPTBot', '/').allowed).toBe(true);
  });

  it('prefers a specific bot group over the wildcard group', () => {
    const robots = parseRobots(text);
    expect(robotsDecision(robots, 'GPTBot', '/admin').allowed).toBe(true);
    expect(robotsDecision(robots, 'ClaudeBot', '/admin').allowed).toBe(true);
    expect(robotsDecision(robots, 'PerplexityBot', '/admin').allowed).toBe(false);
  });

  it('handles wildcards and end anchors', () => {
    const robots = parseRobots('User-agent: *\nDisallow: /*.pdf$\nDisallow: /tmp*\n');
    expect(matchesPath('/*.pdf$', '/papers/report.pdf')).toBe(true);
    expect(matchesPath('/*.pdf$', '/papers/report.pdf.html')).toBe(false);
    expect(robotsDecision(robots, 'GPTBot', '/tmp/data').allowed).toBe(false);
    expect(robotsDecision(robots, 'GPTBot', '/docs/report.pdf').allowed).toBe(false);
    expect(robotsDecision(robots, 'GPTBot', '/docs/').allowed).toBe(true);
  });

  it('allows everything when robots.txt is missing', () => {
    const decision = robotsDecision(null, 'GPTBot', '/');
    expect(decision.allowed).toBe(true);
    expect(robotsDecision(null, 'GPTBot', '/anything').reason).toMatch(/No robots\.txt/);
  });

  it('reads crawl delay for the matching group', () => {
    const robots = parseRobots(text);
    expect(robotsDelay(robots, 'GPTBot')).toBe(2);
    expect(robotsDelay(robots, 'CCBot')).toBeNull();
  });
});
