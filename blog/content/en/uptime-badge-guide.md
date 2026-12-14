An uptime badge is a small image that states a monitored URL and a result, usually a percentage. It is useful when it comes from real checks and refreshes on its own. It is harmful when it is a static picture of a number nobody measured.

## What a badge claims

Every badge makes three claims, whether or not the author intended them:

1. This URL is monitored.
2. This number is the share of successful checks over a stated window.
3. The number is current.

A badge that says "99.9% uptime" without a window and a timestamp makes a claim that cannot be checked. A reader cannot tell whether it covers a week, a year or a demo. State the window in the badge text or directly next to the image, for example "99.94% / 30 days".

The badge is also a visual promise. It sits in a README or a footer where people read it as a quality signal, so it must not be treated as decoration.

## Where the number comes from

Use the same monitor that pages you. A badge from a second tool will disagree with your status page, and the disagreement will be found at the worst moment.

The calculation is simple and should be written down: successful checks divided by total checks, over a fixed window, from a named set of locations. Exclude planned maintenance windows if your monitor marks them, and say that you do. Do not round `99.94` up to `100`.

If the monitor has no data for part of the window, show that instead of a number. "No data" is honest. A dash that looks like a perfect score is not.

## Generate the image

An SVG badge is the usual format: small, sharp at any size, and a single HTTP request. It should contain:

- the label, usually the product or endpoint name;
- the value, with the window;
- a colour that follows a rule you can explain, not a mood.

Keep it readable at the size it will appear. A badge 20 pixels high with 6-pixel text is unreadable on a retina screen. Test it at the real size, on a light and a dark background.

The image needs a text alternative. If the badge is the only place the number appears, give the image an `alt` that says the URL, the value and the window: "Uptime for api.example.com: 99.94 percent over 30 days". If the same sentence is already in the text next to it, an empty `alt` is correct so a screen reader does not repeat it. The [alt text guide](/alt-text-guide/) covers that decision in detail.

## Serve and cache it correctly

A badge is fetched far more often than a page: every README view, every documentation render. Treat it like an API response.

- **Content type:** `image/svg+xml; charset=utf-8`.
- **Cache:** a short `Cache-Control`, such as 60 to 300 seconds. A day-long cache makes the badge stale, and a stale badge is the failure mode you want to avoid.
- **No cookies and no login.** The image must load in a plain `<img>` tag from another origin.
- **Cheap generation.** Read the last stored result; do not run a live check on every image request.
- **CORS:** an image does not need CORS, but a badge fetched by a script does. Add `Access-Control-Allow-Origin: *` only if you actually fetch it.

If your site has a strict `Content-Security-Policy`, add the badge host to `img-src`, or the image will be blocked. The [CSP guide](/csp-guide/) shows where that directive goes without weakening the rest of the policy.

## Where to put it, and where not to

Good places: the top of a README, the documentation footer, the status page header, an internal dashboard. Always link the image to the status page or the monitor, so a reader can see more than one number.

Poor places: a marketing hero, a pricing table, or anywhere it reads as an endorsement. A self-hosted badge is a report about your own monitoring, not a third-party audit. Do not use a badge to imply certification, a customer count or an award.

If the service is new and the monitor has little history, show the window honestly, for example "7 days". A short window is fine. A hidden one is not.

## Test the badge before you publish it

Four checks catch almost every problem:

1. Open the image URL in a private window with no cookies. It should render, with the current timestamp encoded in the response headers or in the number.
2. Stop one monitored URL, or use a test URL that returns `500`, and confirm the badge changes within the cache window.
3. Look at the badge at 100 percent zoom and at the size it appears in the README. Check contrast and that the label does not clip.
4. Run the page through an accessibility check to confirm the `alt` text and the link name. A linked image needs a link name that makes sense on its own.

## How to do it with Uptime badge

1. Open the [Uptime badge](https://tools.codered-engine.workers.dev/uptime-badge) tool.
2. Enter the URL you monitor and the label you want on the badge.
3. Choose the window, then generate the SVG.
4. Copy the image URL into the README or page, and link the image to the status page.
5. Confirm the content type and the cache header with a request, then check the badge again after the next check cycle.

The monitor side is covered in the [uptime monitoring guide](/uptime-monitoring-guide/), and the public page it should link to is covered in the [status page guide](/status-page-guide/).

## FAQ

### Is an uptime badge proof that a service is reliable?

No. It is a report from the operator's own monitor. It becomes meaningful when the window, the interval and the locations are stated and the numbers match a status page.

### Why does my badge show 100 percent when there were incidents?

The window is probably short, or maintenance was excluded, or the badge reads a different monitor. Check the window and the data source before you change the display.

### Can I publish a badge without monitoring the URL?

You can render an image, but the number would be invented. Publish a badge only for a URL that a monitor actually checks, and show "no data" until the first results exist.
