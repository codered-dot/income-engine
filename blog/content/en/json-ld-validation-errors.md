Most JSON-LD failures are ordinary JSON mistakes, not deep schema problems: a trailing comma, a value that should be an object, a date in the wrong format, or a URL that points nowhere. A validator reports the first error it finds, and fixing it often reveals a second one behind it. Work through the list below in order, from syntax to meaning, and the block will end up valid and true.

## Syntax errors come first

A block that is not valid JSON cannot be read at all. These are the five failures that appear most often.

- **A trailing comma.** JSON does not allow a comma before a closing brace or bracket. A JavaScript object does, which is why the block can work in the code and fail in the page.
- **Single quotes.** JSON strings use double quotes. A block copied from a script that used single quotes is not JSON.
- **An unescaped quote inside a string.** An answer that contains `"` must escape it as `\"`.
- **A raw `</script>` inside a string.** The browser closes the script tag there and the JSON ends early. Use `\u003c/script\u003e`.
- **A comment.** `//` and `/* */` are not part of JSON.

The fix is rarely manual editing. Build the block with `JSON.stringify` or an equivalent, so the structure is valid by construction. If the block is hand-written, parse it before deploying. A one-line check in the build is enough to stop the class of error for good.

## Wrong types for the field

Once the JSON parses, the next failures are type errors. Schema.org expects particular shapes, and a string where an object belongs is the usual case.

- **`author` as a string.** `"author": "Alex Meyer"` is read by some parsers and ignored by others. Use `{"@type": "Person", "name": "Alex Meyer"}`.
- **`publisher` as a string.** Same problem, same fix with an `Organization` object.
- **`mainEntity` as an object.** `FAQPage.mainEntity` is an array of questions. One question still goes in an array.
- **`@type` as a number or a bare word.** The type is a string, or an array of strings. `"BlogPosting"` without the `@type` key is a property name, not a type.
- **A date as a Unix timestamp.** `datePublished` wants an ISO 8601 string, not seconds since the epoch.
- **`image` as an object with a string URL missing.** An `ImageObject` needs a `url`. A plain string is simpler and accepted.

A validator that reports "expected object" or "expected array" is telling you the JSON is fine and the shape is not. Change the shape, not the key name.

## Missing required properties

Different consumers require different properties. Google's documentation for Article rich results lists `headline`, `image`, `datePublished`, `author` and `publisher`. Schema.org itself is looser, so a block can be valid JSON-LD and still fail a specific consumer's check.

The properties that cause the most trouble:

1. **`publisher.logo`.** Many checks want an `ImageObject` with a URL, not a string. The URL must return 200.
2. **`author.url`.** Optional for schema.org, useful for a consumer that wants to resolve the person. A URL that 404s is worse than no URL.
3. **`mainEntityOfPage`.** Without it, a block inside a shared template can be ambiguous about which page it describes.
4. **`acceptedAnswer.text`.** An `Answer` with an empty text value passes a naive parser and fails a strict one.

If a consumer publishes a required list, treat it as the target. If not, cover the properties above and keep the block honest.

## URLs and dates that do not resolve

The block can be structurally perfect and still describe a page that does not exist.

- **Relative URLs.** `"/logo.png"` resolves against the page in some parsers and fails in others. Always use the absolute URL with the scheme and host.
- **A canonical mismatch.** If the page's canonical link says `/post/` and `mainEntityOfPage` says `/post?utm_source=feed`, the block describes a different URL. Align them.
- **A logo or image that 404s.** Fetch every URL in the block once. A blocked image, a redirect to an HTML error page and a missing file all look the same to a validator that only reads the URL string.
- **A future `datePublished`.** A publish date after the current time is a data error unless the page is scheduled and not yet public.
- **A `dateModified` before `datePublished`.** This happens when one field is updated and the other is not.
- **A date without a timezone.** `2026-11-19` is valid ISO 8601, but a time of day without `Z` or an offset is ambiguous. Add the zone.

One check catches most of these: take every URL in the block and request it, then compare every date against the page and the current time.

## When the block disagrees with the page

The last class of error is invisible to a syntax validator: the block is valid JSON, has the right types, resolves, and still says something the page does not.

Common examples:

- The headline in the block is longer than the H1 and contains keywords the page does not use.
- The author in the block is a person who is not on the byline.
- The FAQ block lists five questions while the page shows three.
- The breadcrumb names a category that does not exist in the navigation.

A consumer that compares the block with the visible page treats the mismatch as a reason to distrust the page. The fix is to generate the block from the same data that renders the page, not from a separate spreadsheet or a hand-edited example.

For per-type guidance, see [Article schema without the guesswork](/article-schema-guide/) and [FAQPage schema that stays valid](/faq-schema-guide/). Both cover the properties that fail most often.

## How to do it with the JSON-LD checker

1. Open the free JSON-LD checker.
2. Enter the URL of the failing page.
3. Note whether the report shows a syntax error, a type error or a missing property. Fix in that order.
4. Correct the template that produced the block, then redeploy.
5. Run the checker again on the same page and on one other page from the same template.
6. Fetch the image and logo URLs by hand and confirm they return 200.

Repeat after any template change. A layout edit that moves the block into a partial can drop a property that was present before.

Check it yourself: open the [JSON-LD checker](https://codered-dot.github.io/income-engine/tools/json-ld-checker/) on the failing page. It parses every block and names the missing fields.

## FAQ

### Why does my JSON-LD work in the browser but fail a validator?

The browser may be running JavaScript that builds or repairs the block. A validator that fetches the HTML sees the server response, where the block may be missing or malformed. View the page source, not the rendered DOM.

### Is a trailing comma really fatal?

Yes. JSON has no trailing commas, and a parser stops at the first one. The error message usually names the line and column, which makes the fix quick.

### Can a page have several JSON-LD blocks?

Yes. Separate `script` tags are valid, and each can describe a different entity. Keep them independent, or connect them with `@id` when the relation is real.
