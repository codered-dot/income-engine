`Strict-Transport-Security` tells the browser that a host must be reached over HTTPS for a set period. After the first HTTPS response with that header, the browser rewrites later `http://` requests to `https://` before they leave the machine. No redirect, no plaintext request, no window for a downgrade attack.

## What the header changes

Without HSTS, the first request to `http://example.com` travels in plaintext and waits for the server to redirect. An attacker on the network can answer first. With HSTS, the browser never sends that request. It connects to the HTTPS port directly.

The header has an effect only when it arrives over HTTPS. A browser ignores `Strict-Transport-Security` on a plaintext response, because anyone on the path could have added it. This is why the header is the second step, not the first: HTTPS must work before HSTS means anything.

The browser stores the policy per host. `example.com`, `www.example.com` and `api.example.com` are separate entries unless `includeSubDomains` is set. The policy survives restarts and applies to later visits in the same browser profile.

## The three parameters

The header takes a small set of directives:

- `max-age=<seconds>` is required. It says how long the browser remembers the rule. One year is `31536000`.
- `includeSubDomains` extends the rule to every subdomain of the host that sent it.
- `preload` asks browser vendors to ship the host in their built-in HSTS list. It has no effect unless the host is actually submitted and accepted.

A conservative progression looks like this:

```text
Strict-Transport-Security: max-age=300
Strict-Transport-Security: max-age=86400
Strict-Transport-Security: max-age=31536000; includeSubDomains
Strict-Transport-Security: max-age=31536000; includeSubDomains; preload
```

Short `max-age` values during the first days let you back out if something breaks. Once the value is large and cached, the decision is effectively fixed for that period.

## Before you add includeSubDomains

`includeSubDomains` is where most incidents come from. It applies to names you may have forgotten:

- A marketing site on `www` that still serves HTTP.
- An internal tool on `intranet.example.com` with a self-signed certificate.
- A wildcard DNS record that points at a third-party service.
- A development host on a subdomain that only speaks HTTP.

Audit the DNS zone first. Every name that a browser might reach must serve a valid certificate and work over HTTPS. If one does not, leave `includeSubDomains` out until it does.

Also confirm that every HTTP URL redirects to the same path on HTTPS, not to the home page. HSTS upgrades the scheme and keeps host and path. A redirect that drops the path breaks bookmarks and API clients even though the scheme is correct.

## Preload is close to permanent

The preload list is a hardcoded list in browsers. A host on the list is treated as HTTPS-only on the first visit, before any header is seen. That protects users who have never visited the site, and it removes your ability to undo the policy quickly.

Browser vendors publish their requirements. In practice a submission needs a valid certificate chain, a redirect from HTTP to HTTPS on the same host, HTTPS on every subdomain, and a `max-age` of at least one year with `includeSubDomains`. Removal requests exist, but browsers ship updates on their own schedule, so removal can take months.

Submit only when the site has run with `includeSubDomains` and a one-year `max-age` for long enough to trust it. For many sites the answer is never, and that is a valid choice: HSTS without preload already protects returning visitors.

## What HSTS does not cover

The header is a browser policy, not a server rule. It does not stop a native mobile client, a command-line tool or a server-to-server call from using HTTP. Those clients follow their own configuration, so the redirect still matters.

It also does not cover other domains. `example.com` and `example.org` are separate policies. A link from one to the other can still start as plaintext. And a host that is reached by IP address is outside the policy, because HSTS is stored for names.

Finally, HSTS does not replace a correct redirect. The redirect handles clients that have no stored policy, and it keeps existing `http://` links working. HSTS removes the first plaintext request for browsers that already visited the site; the two mechanisms solve different halves of the problem.

Its place among the other response headers is covered in [security headers explained without the noise](/security-headers-explained/). The header that usually needs the same staged rollout is [a Content Security Policy you can ship](/csp-guide/).

## Verify the result

Three checks catch most mistakes:

1. **Inspect the header over HTTPS.** `curl -sI https://example.com/` should show the exact value. Check the apex and a subdomain.
2. **Test the upgrade.** In a browser that has visited the site, type `http://example.com` and watch the network panel. The first request should already be HTTPS.
3. **Check the failure path.** A certificate warning is a hard stop with HSTS; there is no "proceed anyway" for the affected host. Make sure certificate renewal is monitored before you lock the policy in.

If the site sits behind a proxy, confirm that the header is not stripped and not duplicated with different values. A browser that sees two values uses the first one, which may not be the one you meant.

## How to do it with the Security headers grader

1. Open the [Security headers grader](https://freetools.codered-engine.workers.dev/tools/security-headers-grader) and enter the HTTPS URL.
2. Check whether `Strict-Transport-Security` appears and read the `max-age`, `includeSubDomains` and `preload` flags.
3. Run it again on a subdomain to confirm the policy reaches further than the apex.
4. Fix certificate and redirect issues before you raise `max-age` or add `includeSubDomains`.
5. Repeat the check after every DNS or certificate change.

The grader reads response headers, so it shows the final value after any CDN or proxy has touched it. That is the value a browser will store.

## FAQ

### Does HSTS work on the first visit?

Only if the host is on the browser's preload list. Otherwise the browser learns the policy from the first HTTPS response and applies it to later requests. The first visit still depends on the initial redirect or a typed HTTPS URL.

### Can I remove HSTS after adding it?

You can send `max-age=0` over HTTPS, but every browser that already stored the policy keeps it until the stored period ends. With a one-year `max-age`, that is up to a year. Preload removal is slower, because it depends on browser releases.

### Should localhost send HSTS?

No. Local development usually runs on HTTP, and a stored policy for `localhost` creates confusing failures. Many browsers treat `localhost` specially, but it is simpler to add the header only in production configuration.
