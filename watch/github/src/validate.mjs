import { createHash } from "node:crypto";
import { hostOf } from "./text.mjs";

/**
 * What a visitor may submit as a monitor, and what the runner refuses to fetch.
 *
 * The sign-up form is a public GitHub issue, so the URL is attacker-controlled.
 * `publicTargetProblem` keeps the runner off private hosts, IP literals and
 * odd schemes, the same way the old Worker form did.
 */

const HOST_RE = /^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/i;

/** A full URL, or a bare host that becomes https://host/. Null when it is neither. */
export function parseCheckUrl(raw) {
  const value = String(raw ?? "").trim();
  if (!value || value.length > 500) return null;
  if (/\s/.test(value)) return null;

  let url;
  try {
    url = new URL(value);
  } catch {
    if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return null;
    if (!value.includes(".")) return null;
    try {
      url = new URL(`https://${value.replace(/^\/+/, "")}`);
    } catch {
      return null;
    }
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (!url.hostname || !url.hostname.includes(".")) return null;
  url.hash = "";
  return url;
}

function privateIpv4(host) {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return false;
  const a = Number(match[1]);
  const b = Number(match[2]);
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

/** Null when the URL is a public http(s) address, one sentence otherwise. */
export function publicTargetProblem(url) {
  const host = String(url?.hostname || "").toLowerCase();
  if (!host) return "That address has no host name.";
  if (url.username || url.password) return "Do not put a username or password in the URL.";
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".home.arpa")) {
    return "Use a public domain name, not a private host name.";
  }
  if (host.startsWith("[") || host.includes(":") || /^[0-9.]+$/.test(host)) {
    if (privateIpv4(host) || host === "0.0.0.0" || host.startsWith("[") || host.includes(":")) {
      return "Use a public domain name, not an IP address or a private host.";
    }
    return "Use a public domain name, not an IP address.";
  }
  if (privateIpv4(host)) return "Use a public domain name, not a private address.";
  if (!HOST_RE.test(host)) return "That does not look like a domain name. Use an address like https://example.com.";
  return null;
}

/** Validates and normalizes the URL a visitor submits. */
export function normalizeMonitorUrl(raw) {
  const url = parseCheckUrl(raw);
  if (!url) return { ok: false, error: "Use a public address that starts with http:// or https://, for example https://example.com." };
  const problem = publicTargetProblem(url);
  if (problem) return { ok: false, error: problem };
  return { ok: true, url: url.toString() };
}

/** A stable, readable id: host slug plus 8 hex of sha256(url|owner). */
export function monitorIdFor(url, owner) {
  const host = hostOf(url).toLowerCase();
  const slug =
    host
      .replace(/^www\./, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32) || "watch";
  const hash = createHash("sha256").update(`${url}|${String(owner || "").toLowerCase()}`).digest("hex").slice(0, 8);
  return `${slug}-${hash}`;
}

export function cleanMonitorName(raw, url) {
  const name = String(raw ?? "")
    .replace(/[\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  return name || hostOf(url).slice(0, 60) || "Monitor";
}
