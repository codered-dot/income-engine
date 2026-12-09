import { makeCheck } from '../scoring.js';
import type { CheckResult, Fix, ResourceProbe, SiteContext } from '../types.js';

function parseJson(probe: ResourceProbe | undefined): Record<string, unknown> | null {
  if (!probe?.found) return null;
  try {
    const value: unknown = JSON.parse(probe.text);
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function hasCardShape(value: Record<string, unknown> | null): boolean {
  if (!value) return false;
  const hasName = typeof value.name === 'string' && value.name.trim().length > 0;
  const hasSignal =
    typeof value.description === 'string' ||
    typeof value.version === 'string' ||
    typeof value.url === 'string' ||
    Array.isArray(value.tools) ||
    Array.isArray(value.capabilities);
  return hasName && hasSignal;
}

/**
 * 6 points: a published MCP discovery file (3), valid JSON (1), and a usable
 * server card shape (2). Both /.well-known/mcp.json and the SEP-1649
 * /.well-known/mcp/server-card.json location are accepted.
 */
export function checkMcp(context: SiteContext): CheckResult {
  const candidates = [
    { key: 'mcp.json', path: '/.well-known/mcp.json', probe: context.files['mcp.json'] },
    {
      key: 'server-card',
      path: '/.well-known/mcp/server-card.json',
      probe: context.files['mcp-server-card'],
    },
  ];
  const inspected = candidates.map((candidate) => ({
    ...candidate,
    json: parseJson(candidate.probe),
  }));
  const best = inspected.find((candidate) => hasCardShape(candidate.json)) ?? inspected.find((candidate) => candidate.json);
  const found = inspected.some((candidate) => candidate.probe?.found ?? false);
  const validJson = best?.json !== null && best?.json !== undefined;
  const shaped = hasCardShape(best?.json ?? null);

  let score = 0;
  if (found) score += 3;
  if (validJson) score += 1;
  if (shaped) score += 2;

  const evidence = inspected.map((candidate) => ({
    label: candidate.path,
    value: candidate.probe?.found
      ? `found (${candidate.probe.contentType ?? 'unknown type'}, ${candidate.probe.bytes} bytes)`
      : candidate.probe?.error
        ? `not available: ${candidate.probe.error}`
        : 'not found',
    ok: candidate.probe?.found ?? false,
  }));
  evidence.push({
    label: 'Valid JSON',
    value: validJson ? 'parsed' : found ? 'file found but not valid JSON' : 'no file to parse',
    ok: validJson,
  });
  evidence.push({
    label: 'Server card fields',
    value: shaped ? 'name plus description, version, url or tools' : 'name and one discovery field required',
    ok: shaped,
  });

  const summary = shaped
    ? 'MCP server card found. Agents can discover callable tools.'
    : found
      ? 'MCP file found but incomplete. Agents cannot tell what tools exist.'
      : 'No MCP discovery file. Agents can read pages but cannot call tools.';

  const fix: Fix | undefined = shaped
    ? undefined
    : {
        title: 'Publish an MCP server card',
        detail:
          'Serve a JSON server card at /.well-known/mcp/server-card.json. State the server name, what it does, its version and the URL of the MCP endpoint. An agent that finds this can use your tools instead of scraping pages.',
        language: 'json',
        code: JSON.stringify(
          {
            name: 'example-inventory',
            description: 'Read stock levels and open orders for Example Inc customers.',
            version: '1.0.0',
            url: 'https://example.com/mcp',
            transport: { type: 'streamable-http' },
            tools: [
              { name: 'get_stock', description: 'Return stock for one SKU.' },
              { name: 'get_order', description: 'Return one order by ID.' },
            ],
          },
          null,
          2,
        ),
      };

  return makeCheck('mcp', score, summary, evidence, fix);
}
