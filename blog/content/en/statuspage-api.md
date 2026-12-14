Most vendors publish a status page, and most of those pages are a skin over a JSON endpoint you can read without a key. The endpoint name depends on the platform: Statuspage answers on `/api/v2`, Instatus on `/summary.json`, Better Stack on `/index.json`. Read the JSON instead of the page, and you get the state, the components and the open incidents in one request.

## Three platforms, three routes

The page design tells you nothing, but the address usually does. Fetch the page, then try the three routes below.

| Platform | Endpoint | Headline field | Values |
| --- | --- | --- | --- |
| Statuspage | `/api/v2/status.json` | `status.indicator` | `none`, `minor`, `major`, `critical` |
| Instatus | `/summary.json` | `page.status` | `UP`, `HASISSUES`, `UNDERMAINTENANCE` |
| Better Stack | `/index.json` | `data.attributes.aggregate_state` | `operational`, `degraded`, `downtime`, `maintenance` |

A page on Statuspage also answers `/api/v2/components.json`, `/api/v2/incidents.json` and `/api/v2/summary.json`. Instatus keeps its condensed summary small: on 10 December 2026, `https://instat.us/summary.json` returned exactly `{"page":{"name":"Instatus","url":"https://instat.us","status":"UP"}}` and no component list, which lives in a separate endpoint. Better Stack returns a JSON:API document with `data` and `included`, so the components are in `included[]` as `status_page_resource` objects, not under `data`.

If a page answers none of the three, look for an RSS or Atom feed before you write a parser. A hand-built status page with no JSON and no feed cannot be read by code, and a scraper of the HTML will break at the next redesign.

## The two Statuspage endpoints that matter

`/api/v2/status.json` is the cheap one. It is one object and it is safe to poll:

```json
{"page":{"id":"kctbh9vrtdwd","name":"GitHub","url":"https://www.githubstatus.com","time_zone":"Etc/UTC","updated_at":"2026-12-10T05:49:12.898Z"},"status":{"indicator":"none","description":"All Systems Operational"}}
```

That is the response from `https://www.githubstatus.com` on 10 December 2026, shortened only by the line breaks. `indicator` is the field to store. The description is for people and changes without notice.

`/api/v2/incidents.json` is the history: the page object plus an `incidents` array, newest first. Each incident carries `id`, `name`, `status`, `impact`, `created_at`, `started_at`, `resolved_at` and `incident_updates[]`. Use `status` for the lifecycle (`investigating`, `identified`, `monitoring`, `resolved`, `postmortem`) and `impact` for severity (`none`, `minor`, `major`, `critical`). Do not read the incident title; it is prose.

`/api/v2/components.json` is where the detail sits. Each component has its own `status`, separate from the headline: `operational`, `degraded_performance`, `partial_outage`, `major_outage` or `under_maintenance`. A component can be degraded while `status.json` still says `none`, and that is the case a headline-only poll misses.

## What a component-level incident looks like

A real record, from the same page, fetched on 10 December 2026:

```json
{"id":"53t083fsgv4t","name":"Disruption with GitHub Actions","status":"resolved","impact":"critical","started_at":"2026-12-07T19:29:21.272Z","resolved_at":"2026-12-07T20:09:21.968Z","incident_updates":[{"status":"resolved","affected_components":[{"code":"br0l2tvcx85d","name":"Actions","old_status":"operational","new_status":"operational"},{"code":"vg70hn9s2tyj","name":"Pages","old_status":"operational","new_status":"operational"}]}]}
```

Read it in this order:

1. `impact: critical` says the severity the vendor assigned, not the number of users affected.
2. `started_at` is the outage start; `created_at` can be later, when the vendor opened the incident.
3. There are seven updates on this incident. The oldest one names the failure, the newest says `resolved`.
4. `affected_components` inside the update links the prose to a component id. `old_status` and `new_status` show the change the update describes, and on the resolving update both sides are `operational` because the component went back to normal.

For your own alerting, the useful pair is the component `status` from `components.json` plus the open incidents. An incident that stays open for two days with no update is a signal too, and it does not appear in `status.json` at all.

## Poll without being rude

A status page is a free service that someone else pays for. Three rules keep a poll cheap:

- **One request per source per minute.** At 60 seconds you make 1,440 requests a day per page. Faster gives you no new information, because most vendors update their page by hand.
- **Read the smallest endpoint that answers your question.** `status.json` is a few hundred bytes. `incidents.json` for GitHub on the same day was about 290 kB, and it grows with every incident in the history window.
- **Cache and back off.** Keep the last answer and its timestamp. On `429` or `503`, honour `Retry-After` when it is present and double the interval until two polls succeed.

Statuspage documents that its public Status API is not rate-limited, while its Manage API allows 60 requests a minute. That is a statement about the API, not an invitation. If you watch fifty vendors, poll them from one scheduler that spreads the calls, not fifty cron jobs that fire on the same second. Send a user agent that names your service, so an operator can contact you before blocking the range.

If you would rather not run that scheduler yourself, [watching a list of status pages for new incidents](https://actorlanding.codered-engine.workers.dev/directory#status-page-watch) shows the price and one real run.

## How to do it with the status page checker

The [status page checker](https://tools.codered-engine.workers.dev/status-page-check) fetches the page once, detects the platform, and reads the public JSON:

1. Paste the address the vendor gave you, or the bare domain.
2. Read the platform line first. If the tool finds no JSON and no feed, stop: the page cannot be monitored by code.
3. Compare the headline state with the component table. A green headline and a red component is the case worth reporting.
4. Copy the incident start time in UTC into your ticket. Local time in a status page is a source of off-by-hours errors.
5. Run the check again after the incident. The free check keeps no history, so the second read is the only comparison you get.

For the version that runs on a schedule, the [Status Page Monitor](https://apify.com/codered_engine/status-page-watch) keeps a list of pages and reports new incidents, resolutions and component changes as JSON per run. It costs $0.015 per incident, per event, with no subscription. If you run your own checks, [uptime monitoring that reports the truth](/uptime-monitoring-guide/) covers intervals and thresholds, and [a status page without ceremony](/status-page-guide/) covers the page you publish yourself. The [AI readiness hub](/ai-readiness/) lists every article in this set.

## FAQ

### Can I read any status page this way?

Only pages on one of the three platforms, or pages that publish a feed. A vendor who builds a status page by hand and exposes no JSON has no machine-readable state, and a HTML scraper is the only option left.

### Why is the headline green while a component is red?

The headline follows the impact the vendor reports, and some vendors keep it at the lowest level during a partial outage. Read `components.json` for the component states and treat any state other than `operational` as a signal.

### Should I alert on every incident?

No. Alert on the components you depend on, and on incidents with `impact` of `major` or `critical`. An alert for every `minor` incident on a page with fifty components is noise that teaches the team to ignore the channel.
