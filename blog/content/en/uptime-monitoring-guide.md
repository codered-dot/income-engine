An uptime monitor sends a request to a URL at a fixed interval, from one or more locations, and records the status code and the response time. The interval, the number of locations and the failure threshold decide whether one slow answer becomes an incident. Get those three settings right and the rest is bookkeeping.

## Decide what one check measures

A check is not "is the site up". It is "did this request, from this place, get this answer in this time". Write down what you test before you pick a tool.

- **Method.** `HEAD` is cheap, but some servers and CDNs answer `HEAD` differently from `GET`, or not at all. Prefer a small `GET` against a page that does real work, such as the home page or a health endpoint.
- **Status code.** A final `2xx` is healthy. Follow up to three redirects and judge the last one. A `401` or `403` can mean the page is protected, not broken, so do not put a protected page behind a plain check.
- **Latency.** Record time to first byte and total time. The average hides the pain; watch the 95th percentile over a day.
- **Body check.** A page can answer `200` with "maintenance in progress" or a soft 404. If that matters, assert on a short string in the body.
- **Transport.** A valid certificate chain and a current DNS record are part of uptime. A site that answers but has an expired certificate is down for many users.

Keep the test light. A monitor that runs a full page load every minute is a small load test, not a health check.

## Pick an interval that matches the promise

The useful number is detection time: interval multiplied by the failure threshold. A check every 60 seconds with three consecutive failures finds an outage in about three minutes. A check every five minutes with one failure can alert within five minutes but will also alert on a single hiccup.

Two rules keep this sane:

1. **Do not alert on the first failure.** Networks drop packets. Use at least two consecutive failures, and let a second location confirm.
2. **Do not retry inside the same probe.** If you retry three times from one machine you hide the problem and add load. Let another location make its own request.

Maintenance windows belong in the monitor, not in a calendar reminder. A deploy that restarts the server should not page anyone at 02:00.

## Probe from more than one location

A single probe answers one question: can this one machine reach the site. Users are everywhere, and routing differs by network, country and IP version.

- **Two or three regions** catch a CDN edge or a regional load balancer that fails alone.
- **IPv4 and IPv6** behave differently more often than teams expect. A broken AAAA record is invisible to an IPv4-only probe.
- **Different network types** catch bot protection. A datacenter probe may get `403` from a WAF that allows residential traffic, and the reverse can also happen.
- **Agreement matters.** If two of three locations fail twice, treat it as real. If one of three fails while the others are clean, check that probe's network before you wake someone.

More locations cost more requests. For a small site, three is enough.

## Watch what fails quietly

Hard downtime is easy. These failures are the ones that reach users first:

- **Certificate expiry.** Alert 30 and 14 days before the date, then daily in the last week.
- **DNS expiry or a removed record.** A domain that lapses can take a day to recover.
- **Redirect chains.** Each added hop costs time and can loop. Fail a chain longer than three.
- **`200` with the wrong page.** Cache or origin errors often keep the status code and change the content. A body assertion catches it.
- **Health endpoints that always say ok.** If `/health` returns `200` without checking the database, it measures nothing. Make the endpoint test its dependencies and return `503` when they fail.
- **A dependent service.** If the site calls an API, monitor that API separately so the incident points at the right system.

## Route alerts somewhere a human sees them

An alert has one job: give the person on call enough to act. Include the URL, the failing status, the location, the time, the last successful check and a link to the status page.

Then reduce noise:

- one channel per severity, not five;
- a resolved message when the check recovers;
- deduplication so one outage is one thread;
- a named owner for each monitored URL.

Test the path once by forcing a failure. An alert that has never fired is a guess.

## Keep history and review it monthly

Store every check, not only the alerts, for at least 30 days. Then the monthly review has data:

- incidents with start, end and duration;
- the slowest endpoints at the 95th percentile;
- checks that failed and recovered within one interval (flapping);
- certificate and DNS dates that are coming up.

Define uptime as successful checks divided by total checks, and always state the interval and the locations next to the number. A percentage from a five-minute check in one region is not comparable with one from a one-minute check in four regions.

## How to do it with Website Uptime Monitor

1. Open the [Website Uptime Monitor](https://actorlanding.codered-engine.workers.dev/en/website-uptime-monitor) and start a run with the URLs you want to watch.
2. Set the interval and choose more than one location, so a single network cannot decide the result.
3. Set the failure threshold to at least two consecutive failures.
4. Add a webhook or the output you already read, so the result reaches your alerting.
5. Schedule the Actor, then read the dataset after the first day to confirm both the successes and the timing.

Pair it with a [status page that reports the same data](/status-page-guide/) so users and agents see one version of the truth. If you want the short version of the monitoring setup, read [the uptime badge guide](/uptime-badge-guide/) before you publish a number anywhere.

## FAQ

### What uptime percentage should I aim for?

There is no universal target. Pick a number that matches what users need, then measure it with a stated interval and set of locations. A monthly review of incidents is more useful than a single percentage.

### Should a check use HEAD or GET?

Use `GET` against a small page that does real work. `HEAD` is cheaper, but some stacks answer it from a cache or not at all, so a `HEAD` failure does not always mean a user is affected.

### Why does the monitor report downtime when the site opens fine for me?

The probe is somewhere else. Check DNS, the certificate, the status code it received and whether a WAF blocks datacenter IPs. Open the same URL from a second network before you change anything.
