import { connect as tlsConnect } from "node:tls";

/**
 * The real check: one GET with redirects, a timeout and a capped body read,
 * plus the days left on the TLS certificate for an https target.
 *
 * `runCheck` never throws. A target that fails is a result with
 * `state: "down"` and a readable summary, not an exception. Node's fetch does
 * the HTTP work, so this runs on a plain GitHub runner with no dependency.
 */

const DAY_MS = 86_400_000;
const MAX_BODY_CHARS = 100_000;

export const USER_AGENT = "CoderedWatch/1.0 (https://github.com/codered-dot/income-engine; website monitoring)";

export function describeError(error) {
  if (error && typeof error === "object") {
    if (error.name === "TimeoutError" || error.name === "AbortError") return "Request timed out";
    if (typeof error.message === "string" && error.message) return error.message;
    if (typeof error.code === "string" && error.code) return error.code;
    if (typeof error.cause === "object" && error.cause && typeof error.cause.code === "string") return error.cause.code;
  }
  return String(error);
}

function decodeEntities(value) {
  return value
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&");
}

export function extractTitle(html) {
  const match = /<title[^>]*>([\s\S]{0,400}?)<\/title>/i.exec(String(html ?? ""));
  if (!match) return null;
  const title = decodeEntities(match[1].replace(/\s+/g, " ").trim());
  return title.slice(0, 200) || null;
}

export function daysLeftFromValidTo(validTo, now = Date.now()) {
  const ts = Date.parse(validTo);
  if (!Number.isFinite(ts)) return null;
  return Math.floor((ts - now) / DAY_MS);
}

/**
 * Reads the peer certificate of `hostname` and returns the days left, or null.
 * Any failure is null: a TLS problem never turns into a failed check by itself.
 */
export function tlsDaysLeft(hostname, opts = {}) {
  const port = opts.port ?? 443;
  const timeoutMs = opts.timeoutMs ?? 6000;
  const now = opts.now ?? Date.now();
  const host = String(hostname || "").toLowerCase();
  if (!host) return Promise.resolve(null);
  return new Promise((resolve) => {
    let done = false;
    let socket = null;
    const timer = setTimeout(() => finish(null), timeoutMs + 1000);
    if (typeof timer.unref === "function") timer.unref();
    function finish(value) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        socket?.destroy();
      } catch {
        // nothing to clean up
      }
      resolve(value);
    }
    try {
      socket = tlsConnect(
        { host, port, servername: host, rejectUnauthorized: false, timeout: timeoutMs },
        () => {
          try {
            const cert = socket.getPeerCertificate();
            finish(cert && cert.valid_to ? daysLeftFromValidTo(cert.valid_to, now) : null);
          } catch {
            finish(null);
          }
        },
      );
    } catch {
      finish(null);
      return;
    }
    socket.on("timeout", () => finish(null));
    socket.on("error", () => finish(null));
  });
}

function tlsText(days) {
  if (days === null || days === undefined) return "";
  const n = Number(days);
  return `, TLS certificate valid for ${n} more day${n === 1 ? "" : "s"}`;
}

function downResult(now, error, latencyMs) {
  const summary = `Request failed: ${error}`;
  return {
    checked_at: now,
    ok: false,
    state: "down",
    status_code: null,
    latency_ms: latencyMs,
    tls_days_left: null,
    title: null,
    final_url: null,
    summary,
    error,
  };
}

/**
 * Runs one check. Options exist for tests: `fetchImpl` replaces fetch,
 * `tlsProbe` replaces the certificate lookup, `timeoutMs` shortens the wait.
 */
export async function runCheck(rawUrl, opts = {}) {
  const now = opts.now ?? Date.now();
  const timeoutMs = opts.timeoutMs ?? 10_000;
  const maxHops = opts.maxHops ?? 5;
  const fetchImpl = opts.fetchImpl ?? globalThis.fetch;
  const tlsProbe = opts.tlsProbe ?? tlsDaysLeft;

  let current;
  try {
    current = new URL(rawUrl);
  } catch {
    return downResult(now, "Not a valid URL", null);
  }
  if (current.protocol !== "http:" && current.protocol !== "https:") {
    return downResult(now, `Unsupported address scheme: ${current.protocol}`, null);
  }

  const started = Date.now();
  const headers = {
    "user-agent": USER_AGENT,
    accept: "text/html,application/xhtml+xml,application/xml,application/json;q=0.9,*/*;q=0.8",
    "accept-language": "en",
  };

  let res = null;
  let error = null;
  try {
    for (let hop = 0; hop <= maxHops; hop += 1) {
      const response = await fetchImpl(current.toString(), {
        method: "GET",
        redirect: "manual",
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (location) {
          if (hop === maxHops) {
            res = response;
            break;
          }
          const next = new URL(location, current);
          if (next.protocol !== "http:" && next.protocol !== "https:") {
            throw new Error(`Redirect to an unsupported address: ${next.protocol}`);
          }
          try {
            await response.body?.cancel?.();
          } catch {
            // the body was not readable; the next hop is what matters
          }
          current = next;
          continue;
        }
      }
      res = response;
      break;
    }
  } catch (err) {
    error = describeError(err);
  }

  const latencyMs = Math.max(0, Date.now() - started);
  if (!res) return downResult(now, error || "No response", latencyMs);

  const statusCode = res.status;
  const ok = statusCode >= 200 && statusCode < 400;
  const contentType = res.headers.get("content-type") || "";
  let body = "";
  try {
    const text = await res.text();
    body = text.length > MAX_BODY_CHARS ? text.slice(0, MAX_BODY_CHARS) : text;
  } catch {
    body = "";
  }
  const title = /html|xml/i.test(contentType) || !contentType ? extractTitle(body) : null;

  let tlsDays = null;
  if (current.protocol === "https:") {
    try {
      tlsDays = await tlsProbe(current.hostname, { now, timeoutMs: Math.min(6000, timeoutMs) });
    } catch {
      tlsDays = null;
    }
    if (tlsDays === undefined) tlsDays = null;
  }

  const summary = ok
    ? `HTTP ${statusCode} in ${latencyMs} ms${tlsText(tlsDays)}`
    : `HTTP ${statusCode} in ${latencyMs} ms`;

  return {
    checked_at: now,
    ok,
    state: ok ? "up" : "down",
    status_code: statusCode,
    latency_ms: latencyMs,
    tls_days_left: tlsDays,
    title,
    final_url: current.toString(),
    summary,
    error: ok ? null : summary,
  };
}
