import { resolve } from "./pages.js";
import { affiliateRedirect } from "./affiliate.js";
import { SECURITY_HEADERS } from "./headers.js";
import { REPORT_PATHS, fetchLiveReport } from "./report.js";
// The ownership files (IndexNow key, Google verification) live in one map in
// this pack. `static-files/index.js` at the repo root re-exports it for the
// other five Workers.
import { staticResponse } from "./ownership.js";
import { handleDigestBuild, isDigestPath, loadDigestContext, loadDigestEditions } from "./digest.js";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // A key file or a verification file answers with its exact bytes. Any other
    // path, and any other method, falls through to the site as before.
    const ownership = staticResponse(request);
    if (ownership) return ownership;

    // Counted hop to a partner. Handled before the method gate because a
    // redirect is a GET and must not get the page 405 text.
    if (url.pathname.startsWith("/go/")) {
      return affiliateRedirect(request, env, ctx, url);
    }

    // The one write path. It builds or refreshes one ISO week and writes at
    // most two KV keys. It sits before the method gate because it is a POST,
    // and it never runs on a page view.
    if (url.pathname.replace(/\/+$/, "") === "/admin/digest/build") {
      return handleDigestBuild(request, env);
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed. This site serves GET and HEAD only.\n", {
        status: 405,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          allow: "GET, HEAD",
          ...SECURITY_HEADERS,
        },
      });
    }

    // The living report reads the index API on each request. Cloudflare caches
    // that subrequest for one hour, so the page stays current without hammering
    // the index. On any failure the build-time snapshot is used instead.
    // The audit page reads ?site= from the query so a visitor who just checked
    // a domain sees it in the buy box. Every other page ignores it.
    const options = { search: url.search };
    if (REPORT_PATHS.includes(url.pathname.replace(/\/+$/, "").toLowerCase() || "/")) {
      const report = await fetchLiveReport();
      if (report) options.report = report;
    }

    // The digest pages read the stored editions; the sitemap and llms.txt also
    // list them. A page view only reads KV, never writes it.
    if (isDigestPath(url.pathname)) {
      const context = await loadDigestContext(env, url.pathname);
      options.digestEditions = context.editions;
      if (context.edition) options.digestEdition = context.edition;
    } else if (url.pathname === "/sitemap.xml" || url.pathname === "/llms.txt") {
      options.digestEditions = await loadDigestEditions(env);
    }

    const result = resolve(url.pathname, options);
    const headers = new Headers();
    headers.set("content-type", result.type);
    headers.set("cache-control", result.cache || "public, max-age=300");
    headers.set("link", '</llms.txt>; rel="describedby"; type="text/plain"');
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) headers.set(name, value);
    for (const [name, value] of Object.entries(result.headers || {})) headers.set(name, value);

    // A page body is text; the report PDF is a byte array. Both get an exact
    // content-length, and the bytes are passed through untouched.
    if (request.method === "HEAD") {
      const length = result.body instanceof Uint8Array ? result.body.byteLength : new TextEncoder().encode(result.body).length;
      headers.set("content-length", String(length));
      return new Response(null, { status: result.status, headers });
    }

    return new Response(result.body, { status: result.status, headers });
  },
};
