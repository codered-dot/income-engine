export const HELP_TEXT = `agentready - can AI agents read and use your website?

Usage:
  agentready <url> [options]

Options:
  --json              Print the full report as JSON
  --markdown          Print a Markdown report, ready for a pull request comment
  --min-score <n>     Exit with code 2 when the score is below n (0-100)
  --timeout <ms>      Timeout per request in milliseconds (default 8000)
  --output <file>     Write the report to a file
  --no-color          Disable ANSI colour
  --allow-private     Allow localhost and private addresses (local development only)
  --version           Print the version
  --help              Show this help

Exit codes:
  0   Audit finished and met --min-score (when set)
  1   The audit could not finish
  2   The score is below --min-score
  64  Usage error

Examples:
  npx agentready-audit example.com
  npx agentready-audit example.com --markdown --min-score 80
  npx agentready-audit example.com --json --output report.json

After a global install (npm install -g agentready-audit):
  agentready example.com
`;
