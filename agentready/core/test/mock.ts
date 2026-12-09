import type { FetchLike } from '../src/types.js';

export interface MockRoute {
  status?: number;
  body?: string;
  headers?: Record<string, string>;
  location?: string;
  delayMs?: number;
  never?: boolean;
}

export type MockRouteValue = MockRoute | string | ((url: URL, accept: string) => MockRoute | string);
export type Routes = Record<string, MockRouteValue>;

export interface MockFetch extends FetchLike {
  calls: Array<{ url: string; accept: string }>;
}

/** Pick the route for a URL, falling back from full URL to path. */
export function resolveRoute(routes: Routes, url: URL, accept: string): MockRoute | string | undefined {
  const candidate =
    routes[url.toString()] ??
    routes[`${url.pathname}${url.search}`] ??
    routes[url.pathname] ??
    (url.pathname === '/' ? routes[`${url.origin}/`] : undefined);
  if (typeof candidate === 'function') return candidate(url, accept);
  return candidate;
}

/** Build a fetch implementation that serves the given routes and records calls. */
export function createMockFetch(routes: Routes): MockFetch {
  const calls: Array<{ url: string; accept: string }> = [];

  const fetchFn = async (input: string, init?: RequestInit): Promise<Response> => {
    const url = new URL(input);
    const headers = new Headers(init?.headers);
    const accept = headers.get('accept') ?? '';
    calls.push({ url: url.toString(), accept });

    const value = resolveRoute(routes, url, accept);
    if (value === undefined) {
      return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } });
    }
    const route: MockRoute = typeof value === 'string' ? { body: value } : value;

    if (route.never) {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    }
    if (route.delayMs) {
      await new Promise((resolve) => setTimeout(resolve, route.delayMs));
    }
    if (route.location) {
      return new Response(null, {
        status: route.status ?? 302,
        headers: { location: route.location },
      });
    }
    const responseHeaders = new Headers(route.headers ?? { 'content-type': 'text/html; charset=utf-8' });
    return new Response(route.body ?? '', { status: route.status ?? 200, headers: responseHeaders });
  };

  return Object.assign(fetchFn, { calls });
}
