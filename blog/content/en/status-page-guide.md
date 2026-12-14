A status page is a public page that says whether a service works now and what happened recently. It is useful only when its data comes from the same checks that page the on-call engineer, and when incidents are written down while they are still open.

## What belongs on the page

Keep the page small and factual. It needs five things:

- **Current state per component.** One green dot for the whole product hides the database, the API and the dashboard that fail separately.
- **The time of the last check.** A status page without a timestamp is a claim, not a status.
- **Open and recent incidents**, newest first, with start time, affected components and the current state.
- **Planned maintenance**, with a start and end time, and what users will see.
- **A link to more detail**, such as the health endpoint or the changelog for people who want it.

What it does not need: a newsletter signup, a marketing header, or a score without a definition.

## Where the data comes from

The page must read from the monitor, not from a document someone updates by hand. Two systems drift within a week, and the hand-maintained one is always the optimistic one.

There are two ways to connect them:

- **Build the page at request time** from the latest check results and increment a "last updated" value.
- **Build it on a schedule** and serve the result as a static file. This survives an outage of your own platform, which is exactly when the page matters.

Either way, publish the same data in a machine format too. A small JSON document with the component states and the incidents is easy to serve, and an AI agent or a build script can read it. The human page and the JSON should never disagree.

## Write incidents while they are open

An incident note is valuable when it answers: what is affected, what users see, and when the next update comes. Start with those three sentences and stop.

A useful first update looks like this: "The API is returning `502` for requests from Europe. Uploads and reads are affected. We are checking the origin. Next update in 20 minutes."

Add updates to the same incident instead of rewriting it. Keep the original start time. When it is resolved, say what the cause was and how long it lasted, in plain language. If the cause is not known, say that; a later note can add it.

Timestamps in UTC, always, with the time zone shown. "09:12 UTC" is unambiguous in a way that "this morning" is not.

## Do not hide failures

A status page that skips small outages is worse than no page at all, because it makes the real outages look suspicious. These habits break trust quickly:

- deleting an incident after recovery;
- editing the start time so the outage looks shorter;
- labelling an unplanned failure as "scheduled maintenance";
- showing a month of green while the monitor recorded failures.

Partial degradation is still an incident. Slow responses, one broken endpoint and a failed background job all belong in the history.

## Host it away from what it monitors

If the status page runs on the same platform as the service, a platform outage takes both down. The page then shows nothing during the one event it exists for.

Options, in order of cost:

1. A static page on a separate host, built from the monitor data on a schedule.
2. A page on the same host plus a plain text or JSON fallback on another domain.
3. A hosted status service with its own infrastructure.

Also check the access rules. A bot wall, a login or a JavaScript-only page can make the status page unreadable for an agent that wants to know whether the API is running. Serve plain HTML and do not block crawlers.

## Make it reachable

A status page that nobody can find does not do its job. Add the link to the site footer, the documentation, the `llms.txt` file and the README of any client library. If you have a public API, include the status URL in the error message for `5xx` responses, so a developer sees it at the moment it matters.

Keep the health endpoint and the status page separate. The endpoint is a machine check with a strict contract; the status page is a human explanation. Do not use the page as a check target, and do not use the endpoint as the only source of the page.

The job in reverse — following a page that someone else runs — is covered by [watching a status page for new incidents](https://actorlanding.codered-engine.workers.dev/directory#status-page-watch), with the price and one real run.

## How to do it with Website Uptime Monitor

1. Start a run of the [Website Uptime Monitor](https://actorlanding.codered-engine.workers.dev/en/website-uptime-monitor) with the endpoints you want to publish.
2. Keep the check interval short enough that the page is current: five minutes is normal, one minute for a paid API.
3. Feed the run results into the page: component state, last check time and the incident list.
4. Publish the same values as JSON at a fixed URL, and link that URL from the HTML page.
5. Test the page from a network that is not yours, with cookies off, to confirm it loads when your own session does not.

The [uptime monitoring guide](/uptime-monitoring-guide/) covers the thresholds that should create an incident, and the [uptime badge guide](/uptime-badge-guide/) covers the small number many teams put in a README.

## FAQ

### Do I need a status page before I have users?

You need one when someone depends on the service. A status page makes the first outage cheaper to handle, because the explanation already has a place. A single static page with a timestamp is enough to start.

### How often should I update an open incident?

At a fixed rhythm you can keep: every 15 minutes for a major outage, every 30 to 60 minutes for a degraded one. A clear next-update time is more useful than frequent vague notes.

### Should the status page stay public during maintenance?

Yes, with a planned-maintenance entry that states the window and the expected effect. Hiding a planned change makes users report bugs that you already know about.
