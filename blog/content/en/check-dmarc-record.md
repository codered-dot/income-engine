A DMARC record is one TXT record at `_dmarc.<domain>`. If that name returns no TXT record, the domain publishes no policy, and a receiver falls back to the parent domain or to no policy at all. The `p=` tag in the answer says whether mail that fails the check is delivered, quarantined or rejected.

## Run the lookup first

Two commands answer most of it:

```bash
dig +short TXT _dmarc.example.com
dig +short TXT example.com
```

The first reads DMARC. The second reads SPF, because DMARC has nothing to enforce until SPF or DKIM passes. This is what the commands returned for two public domains on 10 December 2026:

```text
$ dig +short TXT _dmarc.github.com
"v=DMARC1; p=quarantine; sp=reject; pct=100; rua=mailto:dmarc@github.com; ruf=mailto:dmarc@github.com; fo=1"

$ dig +short TXT _dmarc.google.com
"v=DMARC1; p=reject; rua=mailto:mailauth-reports@google.com"
```

Three details of the format cause most misreadings:

- A TXT record can hold several character-strings. A long record arrives as `"part one" "part two"`, and you join the parts before you read the tags.
- A domain publishes many TXT records: site verification, SPF, vendor tokens. Only the one that starts with `v=DMARC1` is the DMARC record. Tag names and values are case-insensitive.
- An empty answer is an answer. Check the organizational domain next: a receiver falls back to it when the subdomain has no record.

## Read the record tag by tag

A record is a list of `tag=value` pairs. The first tag must be `v=DMARC1`; RFC 7489 discards a record that does not begin with it.

| Tag | Meaning | What to look for |
| --- | --- | --- |
| `v` | Version | Must be `DMARC1` and must come first |
| `p` | Policy for the domain | `none`, `quarantine` or `reject` |
| `sp` | Policy for subdomains | Often stricter than `p`; absent means `p` applies |
| `pct` | Share of mail the policy covers | `100` is full coverage; a lower value leaves the rest to monitoring |
| `rua` | Address for aggregate reports | A `mailto:` address or a report service URL |
| `ruf` | Address for failure reports | Optional; one message per failed delivery |
| `fo` | When a failure report is sent | `0`, `1`, `d` or `s`; `1` sends on any failure |
| `adkim`, `aspf` | Alignment mode for DKIM and SPF | `r` relaxed (default) or `s` strict |

The GitHub record is strict: `p=quarantine`, `sp=reject` for subdomains, full coverage, both report kinds to one mailbox, `fo=1` on every failure. The Google record needs two tags: reject everything, send summaries here.

Alignment is the part people skip. DMARC passes when SPF or DKIM passes **and** the identifier aligns with the `From` domain. With `aspf=r`, a bounce domain under `example.com` still aligns; with `aspf=s` it must be exact.

## p=none, quarantine and reject

- **`p=none`** asks receivers to report failures and deliver the mail anyway. Nothing is blocked. It is the right first state and the wrong permanent one.
- **`p=quarantine`** asks receivers to treat failing mail as suspicious. Most put it in spam, so a newsletter with a broken SPF path lands there.
- **`p=reject`** asks receivers to refuse the message. This is the end state for a domain whose mail paths you know. A false positive is a lost invoice.

The step between them is data, not courage. Reports from `rua=` list each sending IP with its SPF and DKIM result, and two weeks on `p=none` name the system you forgot: a CRM, a helpdesk, an old tool.

## The 10-lookup limit is where SPF fails quietly

SPF allows at most 10 DNS lookups per check (RFC 7208, section 4.6.4). Every `include`, `a`, `mx`, `ptr`, `exists` and `redirect` counts, and an `include` can pull in more of them. Over the limit, the SPF result is a permanent error, so the domain cannot reach DMARC alignment through SPF.

Count the mechanisms before you add one:

```bash
dig +short TXT github.com | tr -d '"' | sed 's/ *include:/ include:/g' | grep -o 'include:' | wc -l
```

The record published for `github.com` on 10 December 2026 answers `8`: outlook, Google netblocks twice, Zendesk, Salesforce, Mailchimp, Mailjet and SendGrid. Eight includes leave two lookups before the limit, and nested includes spend more than one each. The record ends in `~all`, not `-all`, which is the soft-fail choice a large sender makes when it cannot prove every path.

Two `v=spf1` records on one name are also a permanent error. Merge them.

## The one change that matters most

If the record says `p=none`, change `p`. Everything else is preparation. Mail that fails the check is still delivered, so the record documents a problem without fixing it.

Do it in the order the reports allow:

1. Add or fix `rua=` and set `p=none` with `pct=100`, so you see all traffic.
2. Read two weeks of aggregate reports and list every sender that fails.
3. Fix the SPF path of each real sender, or add its DKIM signature.
4. Set `p=quarantine` and keep the reports running.
5. Set `p=reject` when the reports show no legitimate sender failing.

The TTL decides when a change applies. At 3600 seconds receivers may cache the old policy for an hour, so a change is everywhere after about two TTLs.

A lookup by hand gives you the state today only. [Watching a domain's DMARC record for changes](https://actorlanding.codered-engine.workers.dev/directory#email-auth-drift-monitor) is the same check on a schedule, with its price and one real run.

## How to do it with the DMARC and SPF checker

The [DMARC and SPF checker](https://tools.codered-engine.workers.dev/dmarc-check) does both lookups, counts the SPF mechanisms and reads the tags:

1. Enter the domain after the `@` sign, for example `example.com`. Not a full address.
2. Read the SPF line first. A missing record, two records or more than ten lookups stops the rest.
3. Read the DMARC line: policy, subdomain policy, `pct` and `rua`.
4. A `p=reject` over an SPF record that fails the limit cannot pass.
5. Change one record, wait for the TTL, then run the check again.

The free check reads one domain. The [DMARC Monitor](https://apify.com/codered_engine/email-auth-drift-monitor) checks SPF, DKIM, DMARC, BIMI and MTA-STS for a list of domains and reports what changed since the last run. It costs $0.002 per domain, per event, with no subscription.

This page is also [available in German](/de/dmarc-eintrag-pruefen/). If the vendor also publishes a status page, read its JSON too: [how to read a vendor status page from code](/statuspage-api/). For the transport side, see [security headers explained](/security-headers-explained/), and the [AI readiness hub](/ai-readiness/) lists the rest.

## FAQ

### Does a missing DMARC record stop my mail?

No. Receivers have no policy from you and usually deliver as before. The risk runs the other way: anyone can put your domain in the envelope, and nothing tells the receiver to refuse it.

### How long does a policy change take effect?

As long as the TTL on the record plus the receiver's cache. At 3600 seconds, wait an hour and check with a public resolver. Reports arrive daily, so the effect shows up over days.

### Do I need DKIM if SPF is correct?

Either one lets DMARC pass, but two survives forwarding. A forwarded message keeps the DKIM signature and breaks the SPF path, so a domain with only SPF sees failures on real mail.
