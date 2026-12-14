A Content Security Policy is a response header that lists where a page may load scripts, styles, images, fonts and frames from. It turns a successful script injection from a working attack into a blocked request. It does not fix the injection itself, and it will break a site if you enforce it before you know what the site loads.

## What a policy can and cannot do

CSP restricts sources. `script-src 'self'` means a script from another origin does not run. `object-src 'none'` removes plugin content. `base-uri 'self'` stops an injected `<base>` tag from rewriting every relative URL on the page. `form-action 'self'` stops a form from posting credentials to an attacker's host.

It cannot stop a vulnerability on the server, a leaked API key, or an attacker who can already run code inside an allowed script. A policy is a second line of defence. Input validation and output encoding are the first.

One property matters during rollout: when a response has several `Content-Security-Policy` headers, the browser enforces all of them at once. Adding a policy never loosens an existing one, it only narrows. That makes a gradual introduction safe if you use separate policies for separate concerns.

## Start in report-only mode

The `Content-Security-Policy-Report-Only` header tells the browser to check requests against the policy and send a report, without blocking anything. Nothing breaks, and you get a list of what the real site loads.

A reasonable first policy for many sites:

```text
Content-Security-Policy-Report-Only: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; report-uri /csp-report
```

Treat that as a starting point, not a template to deploy unchanged. If the site loads fonts from a font CDN, adds an analytics script, or embeds a video, the policy must name those sources or the site will fail when you enforce it.

## Build the policy from real traffic

Report-only mode is only useful if you read the reports. Give the reports an endpoint you control, then wait for a full traffic cycle: weekday and weekend, logged-in and logged-out, every page template.

For each report, ask one question: is this a legitimate request that the policy must allow, or a real violation?

- A blocked font from your own CDN is a legitimate request. Add the origin to `font-src`.
- A blocked inline script from a tag manager is legitimate but needs a nonce or hash, not `unsafe-inline`.
- A blocked script from a domain nobody recognises is exactly what the policy is for. Do not add it without finding the source.

Grouping reports by `blocked-uri` and `document-uri` turns thousands of lines into a short list. Most sites settle on a policy with a handful of origins.

## Handle inline scripts with nonces or hashes

`'unsafe-inline'` in `script-src` cancels most of the protection, because an injected inline script is allowed again. Two mechanisms replace it:

- **Nonce.** Generate a random value per response, put it in the header as `'nonce-<value>'`, and add the same value to each legitimate inline `<script nonce="...">`. The nonce must be unpredictable and must change on every response.
- **Hash.** For a fixed inline script, compute the SHA-256 of its exact contents and add `'sha256-...'` to the policy. Any change to the script changes the hash.

Most frameworks have a supported way to inject a nonce into their script tags. Use it rather than editing templates by hand, or the next framework upgrade will drop it.

`'strict-dynamic'` goes further: it lets a script that already has a nonce load further scripts, and ignores host allowlists in browsers that support it. It suits applications with a trusted loader. It is a poor fit for a site that relies on host allowlists and no nonces.

## Roll out without breaking the site

A rollout that ends in enforcement, not in a permanent report-only header:

1. Deploy report-only with a reporting endpoint.
2. Fix or allow each legitimate violation. Add nonces where inline scripts are real.
3. Re-check the reports until the only entries are noise or attacks.
4. Switch to enforcing `Content-Security-Policy`.
5. Keep a second, narrow report-only policy for upgrades such as `require-trusted-types-for 'script'`.

Step 5 is optional. Steps 1 to 4 are not. Many sites stay in report-only for years, which produces reports and no protection.

## Expect these breakages

- **Inline event handlers.** `onclick="..."` needs `'unsafe-inline'`. Rewrite them as event listeners.
- **`eval` and `new Function`.** They need `'unsafe-eval'`. Some older libraries require it; most modern ones do not.
- **Third-party widgets.** Chat, maps and payment frames need their origins in `script-src`, `frame-src` and `connect-src`.
- **Inline styles.** `style="..."` attributes need `'unsafe-inline'` in `style-src`, or a hash, or a refactor to classes.
- **Report noise.** Browser extensions inject scripts into pages and generate violations that are not yours. Filter reports by `source-file` before you chase them.

## How to do it with the Security headers builder

1. Open the [Security headers builder](https://tools.codered-engine.workers.dev/security-headers).
2. Select the directives you need and enter the origins the site actually loads.
3. Copy the generated header value into your server, CDN or Worker configuration.
4. Deploy it as `Content-Security-Policy-Report-Only` first and collect reports.
5. When the reports are clean, rename the header to `Content-Security-Policy`.
6. Verify with `curl -sI https://example.com/` and confirm the header arrives on HTML pages, not only on the API.

If you are still deciding which headers to add, the overview in [security headers explained without the noise](/security-headers-explained/) puts CSP next to HSTS, framing and referrer rules. If HTTPS itself is not settled yet, read [HSTS and transport security, step by step](/hsts-and-transport-security/) before you enforce a policy that assumes HTTPS everywhere.

## FAQ

### Does CSP stop cross-site scripting completely?

No. It blocks scripts from sources the policy does not allow, which stops many injection payloads. It does not remove the vulnerability, and it does not protect against an allowed script that is itself compromised. Fix the injection too.

### Should I use report-only or enforce the policy?

Use report-only to learn what the site loads, then enforce. A policy that stays in report-only mode protects nothing. The transition usually takes a few days to a few weeks, depending on how many templates and third parties the site has.

### Why do I see violations from browser extensions?

Extensions run code in the page and can trigger requests that the policy blocks. Their reports often have a `chrome-extension://` or similar source. Filter them out before you change the policy; do not add extension origins to it.
