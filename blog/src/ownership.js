/**
 * Files that prove we own a host.
 *
 * Two kinds sit here: the IndexNow key, which an IndexNow engine fetches from
 * the host root before it accepts a URL list, and the Google Search Console
 * verification files.
 *
 * THE MAP is FILES, below. Each key is the file name exactly as it is requested,
 * after the leading slash and with no query string. Each value is the whole body,
 * byte for byte, with no trailing newline. One line adds one file:
 *
 *   "google0000aaaa1111bbbb.html": "google-site-verification: google0000aaaa1111bbbb.html",
 *
 * A name that is not in FILES gets no answer from this module. The site then
 * answers with its own 404, so a made-up google file can never look verified.
 *
 * This file is the canonical map and lives inside the blog pack, so the blog
 * needs no file from a parent folder. The other five Workers import
 * `static-files/index.js` at the repository root, which re-exports this file.
 */

export const INDEXNOW_KEY = "b0f3a1c9d4e27658a1c3f5d709be2468";

export const FILES = Object.freeze({
  // IndexNow: the key file, at the host root, read by the ping worker.
  "b0f3a1c9d4e27658a1c3f5d709be2468.txt": "b0f3a1c9d4e27658a1c3f5d709be2468",

  // Google Search Console: /google<hex>.html, content as Google issued it.
  "google64b3e330427bb8db.html": "google-site-verification: google64b3e330427bb8db.html",
});

/** The exact body for a path, or null when the path is not in the map. */
export function staticBody(pathname) {
  if (typeof pathname !== "string" || pathname.length < 2) return null;
  const name = pathname.slice(1);
  if (name.includes("/")) return null;
  return Object.hasOwn(FILES, name) ? FILES[name] : null;
}

/**
 * The answer for a mapped path, or null to let the site answer as it does now.
 * GET and HEAD only: any other method falls through to the site's own answer.
 */
export function staticResponse(request) {
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return null;
  }
  const body = staticBody(url.pathname);
  if (body === null) return null;
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const headers = {
    "content-type": "text/plain; charset=utf-8",
    "content-length": String(new TextEncoder().encode(body).length),
    "cache-control": "public, max-age=3600",
  };
  if (request.method === "HEAD") return new Response(null, { status: 200, headers });
  return new Response(body, { status: 200, headers });
}
