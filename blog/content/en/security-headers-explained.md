Security headers are HTTP response headers that tell the browser to restrict what a page can do: no MIME sniffing, no framing by another site, no referrer leakage, no downgrade to HTTP. Most of them are one line of configuration, and the hard part is not adding them but adding them in an order that does not break the site.

## What each header actually prevents

A header is only worth adding when you can name the failure it stops. These are the common ones:

- `Strict-Transport-Security` tells the browser to use HTTPS for this host for a fixed period, even if a link says `http://`. It closes the gap between the first request and the redirect.
- `X-Content-Type-Options: nosniff` stops the browser from guessing that a file is JavaScript or CSS when the server declared another type. That guess is how an uploaded image can become a script.
- `Referrer-Policy` controls how much of the current URL travels to other sites in the `Referer` header. `strict-origin-when-cross-origin` is a sound default: full path for same-origin requests, origin only for cross-origin HTTPS, nothing on downgrade.
- `X-Frame-Options: DENY` blocks framing. `Content-Security-Policy: frame-ancestors 'none'` does the same job with a modern header, and it can name allowed parents. Send both during the transition; older browsers read the first, current ones read the second.
- `Permissions-Policy` disables browser features the page does not use, such as camera, microphone or geolocation. It limits the damage from an injected script that tries to call them.
- `Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy` separate your page from other origins. They matter when you use `SharedArrayBuffer`, and they reduce the reach of cross-window attacks.

There is no single correct set. A site that embeds a payment iframe cannot send `frame-ancestors 'none'`, and a site that serves user-uploaded files has different needs from a marketing page.

## Add the safe headers first

Start with the headers that cannot break rendering:

1. `X-Content-Type-Options: nosniff`.
2. `Referrer-Policy: strict-origin-when-cross-origin`.
3. `X-Frame-Options: DENY`, plus `frame-ancestors 'none'` once you have a CSP.
4. `Permissions-Policy` with a short deny list for features you do not use.

These four are low risk. Test them on a preview deployment, then move on to the two that need planning: `Content-Security-Policy`, which can block scripts, styles or images, and `Strict-Transport-Security`, which cannot be undone quickly once it is cached and preloaded. Both have their own articles: [a Content Security Policy you can ship](/csp-guide/) and [HSTS and transport security, step by step](/hsts-and-transport-security/).

## What a header grade can and cannot tell you

A grading tool fetches one URL and scores the headers it finds. That is useful as a checklist and a regression test. It cannot see what the application needs. A missing `frame-ancestors` may be a real gap or a deliberate choice for an embedded checkout.

Read a grade as three lists:

- **Missing and safe to add.** Add them today.
- **Missing and risky.** Write a policy, test it in report-only mode, then enforce.
- **Present but weak.** A HSTS `max-age` of 300 seconds, a CSP with `unsafe-inline` in `script-src`, or a referrer policy of `unsafe-url` all count as present. The grade may credit them; a reviewer should not.

Also check the headers on error pages, redirects and static assets. A common pattern is a strong header on the HTML route and nothing on the 404 or the API. Test `https://example.com/does-not-exist` as well as the home page.

## Headers that are not security headers

Some headers show up in audits and mean something else. `Access-Control-Allow-Origin` decides who may read a response; it is not a defence against cross-site requests, and a wildcard is a decision about data sharing. `X-XSS-Protection` was an old browser filter, now removed from current browsers and best set to `0` or left out. The `Server` header is fingerprinting surface: remove the version when you can, but do not mistake it for a vulnerability. `Cache-Control: no-store` on authenticated pages limits what a shared machine keeps, which is useful, but it is not part of the header baseline either.

Keeping the list honest matters because a grade can reward a header set that does little. Add a header when you can name the failure it prevents, and remove the ones that only exist because a checklist said so.

## Keep it working over time

Headers are configuration, and configuration drifts. Three habits keep them honest:

- **Test from the outside.** `curl -sI https://example.com/` shows what the edge actually sends, not what the config file intends.
- **Cover the whole host.** If `www` redirects to the apex, check the headers on the redirect response and on both names.
- **Add a regression check.** One request per deploy, compared with the expected values, catches the plugin or proxy change that silently removed a header.

One subtlety: when a response carries more than one `Content-Security-Policy` header, the browser enforces all of them. A proxy that appends a second policy does not relax the first one, it narrows it. That behaviour is useful for defence in depth and confusing when you debug a blocked script.

## How to do it with the security headers grader

1. Open the free security headers grader and give it the public URL you want to test.
2. Read the report per header: present, missing, or present with a weak value.
3. Fix the safe headers first and deploy.
4. Re-run the check on the home page, one inner page and a 404 URL.
5. Keep the final report as a baseline. Run it again after each infrastructure change.

The grader works on the response, so it also shows what a proxy or CDN adds or removes. That is often the difference between the config you wrote and the headers a visitor receives.

Check it yourself: run the [security headers grader](https://codered-dot.github.io/income-engine/tools/security-headers-grader/) on the home page, one inner page and a 404 URL. It grades each header and names the weak values.

## FAQ

### Do security headers improve search rankings?

No. They are not a ranking factor. They reduce the chance that your site is used as an attack surface or framed by another site, and they make the site's behaviour predictable for browsers and automated clients.

### Is X-Frame-Options still needed?

It is no longer the primary control, but it is cheap and old browsers still read it. Send `X-Frame-Options: DENY` together with `frame-ancestors 'none'` unless you need to be framed.

### Why does my header not appear in the response?

Usually because a proxy or CDN rewrites response headers, or because the header is set only on the application route and not on static files. Check the raw response with `curl -sI`, then follow the request path from the edge to the origin.
