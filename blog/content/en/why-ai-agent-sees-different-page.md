An AI agent sees a different page than your browser when a rule in front of the HTML answers the two clients with different bytes. The usual causes are a bot challenge, an A/B test, a consent wall, a geo or personalisation rule, a cache variant or a client-side render. HTTP allows a server to answer one URL in several ways. What it does not do is keep the facts identical for you, and that is the part you have to check.

## Same URL, different bytes

A response can depend on the request headers, on cookies and on the network the request came from. The `Vary` header exists so a cache knows which request fields changed the answer ([RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html)). A server that varies by `User-Agent` and does not say so can hand one client's copy to another.

Six causes produce this difference:

| What differs | What the agent gets | How to confirm it |
| --- | --- | --- |
| Bot challenge or firewall | `403`, `429`, or `200` with a challenge script | The same URL with a crawler user agent returns a short body |
| A/B test or experiment | One variant, usually the control | The response sets a variant cookie and the body changes |
| Personalisation or geo rule | Another currency, store or language | Changing `Accept-Language` changes the body |
| Consent wall | The banner instead of the text | The body starts with the consent markup |
| Client-side render | A root element and script tags | The body holds no paragraph text |
| Cache variant | An old copy, or a copy made for another client | `age`, `cf-cache-status` or `x-cache` headers, and no `Vary` |

## The test: two requests and one hash

Fetch the page once as a browser and once as a crawler. Keep the headers and the bodies.

```bash
UA_BROWSER='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
UA_BOT='Mozilla/5.0 (compatible; GPTBot/1.0; +https://openai.com/gptbot)'

curl -sS -A "$UA_BROWSER" -D h1.txt -o b1.html https://example.com/pricing
curl -sS -A "$UA_BOT"     -D h2.txt -o b2.html https://example.com/pricing

sha256sum b1.html b2.html
grep -i '^vary:' h1.txt h2.txt
diff <(sed 's/<[^>]*>/ /g' b1.html | tr -s ' \n' ' \n') \
     <(sed 's/<[^>]*>/ /g' b2.html | tr -s ' \n' ' \n') | head -40
```

Read the result in three steps. The two hashes are equal: both clients got the same page, and the difference you saw is elsewhere. The hashes differ and the text diff is empty: the difference is in styles, scripts or image formats, which is normal. The text diff shows a missing paragraph, another price or another language: the cause is in the table above.

Run the same test with a second page. A difference on one URL and not on another points at a template or a campaign, which is easier to fix than a global rule.

## What may differ, and what may not

A page can vary and stay honest. These differences do not change what the page says:

- **Assets.** A crawler that sends no `Accept` header can get an older image format. CSS and script bundles can differ.
- **Personalised extras.** Recommendations, a recently viewed list, a banner for a returning visitor.
- **Layout for small screens.** The same text, a different arrangement.

These differences change the facts, and an agent that receives them sees a different site:

- Price, currency, tax treatment, stock or delivery time.
- The answer paragraph, a definition, a date, an author or a source.
- Contact details, opening hours, policy text, or a limit that a decision depends on.

A crawler that receives a page without the answer cannot quote the answer. It can only quote what arrived, and if what arrived is a consent banner and a menu, the summary is about a consent banner and a menu.

## Fix it at the source, not with a bot page

The safe fix is one HTML body with the same facts for every client. Render the text on the server, keep the same data source for every render, and let the CSS and the scripts do the personalisation.

If a difference is deliberate, two rules keep it clean. First, name the request field that caused it in `Vary`, so caches stop mixing copies. Second, keep the facts outside the varying part. A price that changes with the visitor's country is a second fact, not a variation, and the page should say which one it is showing.

Do not build a second page for crawlers. When the content a crawler receives differs from the content a visitor receives, that is cloaking, and Google's spam policies name it as a violation ([Google spam policies](https://developers.google.com/search/docs/essentials/spam-policies)). A separate render for bots also goes stale unnoticed, because nobody reads it in a browser.

If you block crawlers on purpose, block them at the edge and record the decision in [robots.txt](/block-gptbot-keep-googlebot/). A block is visible and reversible. A quiet difference in content is neither.

## How to do it with the AI readability checker

The [AI readability checker](https://freetools.codered-engine.workers.dev/tools/ai-readability-checker) fetches one URL the way a client without scripts does and shows what came back.

1. Paste the URL of a page whose facts matter: a price page, a service page, a policy page.
2. Read the extracted text, not the score. Compare it with what the browser shows.
3. Check the headings and the links in the response. Missing sections are a render problem, not a parser problem.
4. Note the status code. A `403` is a block; a `200` with no text is a render.
5. Fix one cause, deploy, and run the same URL again.

For the files around the page, the [free AI-readiness score](https://freetools.codered-engine.workers.dev/score) reads the home page, robots.txt, llms.txt and sitemap.xml and returns one number with a line of evidence per check. It does not compare two clients. That comparison is the step above.

The rendering side of the same question is in [how to make a single-page app readable by AI crawlers](/spa-readable-by-ai-crawlers/). Once the facts arrive, the next job is the wording, and [how to write a page an AI assistant can quote](/write-a-page-ai-can-quote/) covers that.

## FAQ

### Why does my browser show a price that an agent cannot find?

Either the price is rendered in the browser after load, or a geo rule serves a page without it. Fetch the URL with a crawler user agent and a browser user agent and compare the text. The two responses answer your question.

### Is it cloaking to serve crawlers a faster page?

Only if the facts change. A page that omits images, ads or a chat widget for a client without scripts still states the same price, date and terms. A page that hides a product or a policy from one client is cloaking, whatever its speed.

### Does a fake user agent prove that a crawler is blocked?

No. It changes one request header and nothing else. A firewall that matches on the network, on a verified bot identity or on a JavaScript challenge will still block the real crawler while your test returns `200`. Use the test to find a user-agent rule, then check the server or edge log for the truth.
