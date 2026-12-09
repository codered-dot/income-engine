import { runChecks } from './checks/index.js';
import { collectSiteContext } from './collect.js';
import { buildReport } from './scoring.js';
import type { AuditOptions, Report } from './types.js';

export { AuditError, describeAuditError, isAuditError, type AuditErrorCode } from './errors.js';
export { parseHtml, innerText, decodeEntities, collapseWhitespace, parseAttrs } from './html.js';
export { parseRobots, robotsDecision, robotsDelay, matchesPath } from './robots.js';
export { collectSiteContext, parseSitemap } from './collect.js';
export {
  CHECK_RUNNERS,
  runChecks,
  checkAnswerSignals,
  checkExtractability,
  checkLlmsTxt,
  checkMachineInterfaces,
  checkMarkdownNegotiation,
  checkMcp,
  checkPerformanceSafety,
  checkRobotsAi,
  checkSemanticHtml,
  checkSitemap,
  checkStructuredData,
} from './checks/index.js';
export { buildFixList, buildReport, gradeFor, makeCheck, statusFor, CHECK_BY_ID, MAX_SCORE } from './scoring.js';
export { normalizeUrl, validateTargetUrl, isPrivateHost } from './url.js';
export { formatBytes } from './util.js';
export * from './types.js';

/**
 * Audit one public URL. This is the only entry point most callers need.
 *
 * @throws AuditError with a user-facing message when the site cannot be audited
 * (bad URL, private address, robots.txt block, login wall, timeout).
 */
export async function auditSite(input: string, options: AuditOptions = {}): Promise<Report> {
  const context = await collectSiteContext(input, options);
  const checks = runChecks(context);
  return buildReport(context, checks);
}
