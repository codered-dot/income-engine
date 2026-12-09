import type { CheckId, CheckResult, SiteContext } from '../types.js';
import { CHECK_DEFINITIONS } from '../types.js';
import { checkAnswerSignals } from './answer-signals.js';
import { checkExtractability } from './extractability.js';
import { checkLlmsTxt } from './llms.js';
import { checkMachineInterfaces } from './machine-interfaces.js';
import { checkMarkdownNegotiation } from './markdown.js';
import { checkMcp } from './mcp.js';
import { checkPerformanceSafety } from './performance-safety.js';
import { checkRobotsAi } from './robots-ai.js';
import { checkSemanticHtml } from './semantic-html.js';
import { checkSitemap } from './sitemap.js';
import { checkStructuredData } from './structured-data.js';

export const CHECK_RUNNERS: Record<CheckId, (context: SiteContext) => CheckResult> = {
  'robots-ai': checkRobotsAi,
  'llms-txt': checkLlmsTxt,
  mcp: checkMcp,
  'markdown-negotiation': checkMarkdownNegotiation,
  sitemap: checkSitemap,
  'structured-data': checkStructuredData,
  'semantic-html': checkSemanticHtml,
  extractability: checkExtractability,
  'answer-signals': checkAnswerSignals,
  'machine-interfaces': checkMachineInterfaces,
  'performance-safety': checkPerformanceSafety,
};

/** Run all checks in their documented order. */
export function runChecks(context: SiteContext): CheckResult[] {
  return CHECK_DEFINITIONS.map((definition) => CHECK_RUNNERS[definition.id](context));
}

export {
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
};
