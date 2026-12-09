import { AuditError } from './errors.js';
import type { AuditOptions, FetchLike, ResourceProbe } from './types.js';
import { validateTargetUrl } from './url.js';

const HTML_ACCEPT = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

interface RequestConfig {
  accept: string;
  maxBytes: number;
}

export interface HttpClientOptions {
  timeoutMs: number;
  totalTimeoutMs: number;
  maxBytes: number;
  maxRequests: number;
  userAgent: string;
  allowPrivate: boolean;
  fetcher: FetchLike;
}

export function headersToObject(headers: Headers): Record<string, string> {
  const output: Record<string, string> = {};
  headers.forEach((value, key) => {
    output[key.toLowerCase()] = value;
  });
  return output;
}

export function createHttpClientOptions(options: AuditOptions = {}): HttpClientOptions {
  return {
    timeoutMs: options.timeoutMs ?? 8_000,
    totalTimeoutMs: options.totalTimeoutMs ?? 25_000,
    maxBytes: options.maxBytes ?? 2 * 1024 * 1024,
    maxRequests: options.maxRequests ?? 14,
    userAgent: options.userAgent ?? 'AgentReadyBot/0.1 (+https://github.com/codered-dot/income-engine)',
    allowPrivate: options.allowPrivate ?? false,
    fetcher: options.fetcher ?? ((input, init) => globalThis.fetch(input, init)),
  };
}

/**
 * A deliberately small HTTP client.
 *
 * Rules it enforces:
 * - one request per URL and Accept combination, cached for the audit
 * - a hard timeout per request and a soft deadline for the whole audit
 * - a cap on the total number of requests
 * - every redirect hop is re-validated against SSRF rules
 * - a clear, identifying user agent; no cookies, no auth
 */
export class HttpClient {
  private readonly options: HttpClientOptions;
  private readonly deadline: number;
  private readonly cache = new Map<string, Promise<ResourceProbe>>();
  private requestCount = 0;
  private guard: ((url: URL) => void | Promise<void>) | null = null;

  constructor(options: HttpClientOptions) {
    this.options = options;
    this.deadline = Date.now() + options.totalTimeoutMs;
  }

  get requests(): number {
    return this.requestCount;
  }

  /**
   * Run a check before every request, including each redirect hop. The collector
   * uses this to enforce robots.txt on the first fetch and on redirects.
   */
  setGuard(guard: ((url: URL) => void | Promise<void>) | null): void {
    this.guard = guard;
  }

  async get(url: string, config: Partial<RequestConfig> = {}, cacheKey?: string): Promise<ResourceProbe> {
    const accept = config.accept ?? HTML_ACCEPT;
    const maxBytes = config.maxBytes ?? this.options.maxBytes;
    const key = cacheKey ?? `${url}\n${accept}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    const promise = this.request(url, { accept, maxBytes });
    this.cache.set(key, promise);
    return promise;
  }

  private async request(url: string, config: RequestConfig): Promise<ResourceProbe> {
    if (this.requestCount >= this.options.maxRequests) {
      throw new AuditError('too-many-requests', 'This page needs too many requests to audit. Try a smaller page.');
    }
    this.requestCount += 1;

    let current: URL;
    try {
      current = new URL(url);
    } catch {
      throw new AuditError('invalid-url', 'The address is not valid.', { url });
    }

    const startedAt = Date.now();
    for (let hop = 0; hop <= 5; hop += 1) {
      validateTargetUrl(current, this.options.allowPrivate);
      if (this.guard) await this.guard(current);
      const remaining = this.deadline - Date.now();
      if (remaining <= 0) {
        throw new AuditError('timeout', 'The site took too long to answer. Try again or raise the timeout.', { url: url });
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(new Error('timeout')), Math.min(this.options.timeoutMs, remaining));
      let response: Response;
      const requestStart = Date.now();
      try {
        response = await this.options.fetcher(current.toString(), {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'user-agent': this.options.userAgent,
            accept: config.accept,
            'accept-language': 'en;q=0.9,*;q=0.5',
            'cache-control': 'no-cache',
          },
          signal: controller.signal,
        });
      } catch (error) {
        clearTimeout(timeout);
        if (controller.signal.aborted) {
          throw new AuditError('timeout', 'The site did not answer in time.', { url: current.toString(), cause: error });
        }
        throw new AuditError('network', 'Could not connect to the site. Check the address and try again.', {
          url: current.toString(),
          cause: error,
        });
      }
      const ttfbMs = Date.now() - requestStart;

      const location = response.headers.get('location');
      if (REDIRECT_STATUSES.has(response.status) && location) {
        clearTimeout(timeout);
        await response.body?.cancel().catch(() => undefined);
        try {
          current = new URL(location, current);
        } catch {
          throw new AuditError('http-error', 'The site redirected to an invalid address.', { url: url });
        }
        continue;
      }

      const headers = headersToObject(response.headers);
      let body: { text: string; bytes: number; truncated: boolean };
      try {
        body = await readBody(response, config.maxBytes);
      } catch (error) {
        clearTimeout(timeout);
        if (controller.signal.aborted) {
          throw new AuditError('timeout', 'The site started to answer but did not finish in time.', {
            url: current.toString(),
            cause: error,
          });
        }
        throw new AuditError('network', 'The connection dropped while reading the page.', {
          url: current.toString(),
          cause: error,
        });
      }
      clearTimeout(timeout);

      const found = response.status >= 200 && response.status < 300 && body.text.trim().length > 0;
      return {
        url,
        path: current.pathname + current.search,
        status: response.status,
        ok: response.status >= 200 && response.status < 300,
        found,
        contentType: headers['content-type'] ?? null,
        headers,
        bytes: body.bytes,
        text: body.text,
        ms: Date.now() - startedAt,
        ttfbMs,
        finalUrl: current.toString(),
        truncated: body.truncated,
        error: null,
      };
    }

    throw new AuditError('http-error', 'The site redirected too many times.', { url });
  }
}

async function readBody(response: Response, maxBytes: number): Promise<{ text: string; bytes: number; truncated: boolean }> {
  if (!response.body) return { text: '', bytes: 0, truncated: false };
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  let truncated = false;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      if (bytes + value.byteLength > maxBytes) {
        chunks.push(value.subarray(0, maxBytes - bytes));
        bytes = maxBytes;
        truncated = true;
        await reader.cancel().catch(() => undefined);
        break;
      }
      chunks.push(value);
      bytes += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { text: new TextDecoder('utf-8', { fatal: false }).decode(merged), bytes, truncated };
}

export { HTML_ACCEPT };
