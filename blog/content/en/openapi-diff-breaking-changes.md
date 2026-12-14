A breaking API change is easiest to catch by comparing two copies of the OpenAPI document, not by reading release notes. Store the document you build against, fetch the published one on a schedule, and diff the JSON. Four kinds of change break a generated client, and each appears as a small difference in the file.

## Two documents, one diff

An OpenAPI document is JSON, or YAML that converts to JSON. Save the version you depend on, then save the new one. Here the old file is an invoice API and the new file is the same API a month later:

```json
{
  "openapi": "3.1.0",
  "info": { "title": "Billing", "version": "1.4.0" },
  "paths": {
    "/v1/invoices/{id}": {
      "get": {
        "parameters": [
          { "name": "id", "in": "path", "required": true, "schema": { "type": "string" } },
          { "name": "expand", "in": "query", "schema": { "type": "string" } }
        ],
        "responses": { "200": { "description": "Invoice" } }
      }
    },
    "/v1/tax-rates": { "get": { "responses": { "200": { "description": "Rates" } } } }
  },
  "components": {
    "schemas": {
      "Invoice": {
        "type": "object",
        "properties": {
          "id": { "type": "string" },
          "amount": { "type": "number" },
          "customer_id": { "type": "string" }
        }
      }
    }
  }
}
```

The new file drops the tax-rate path, adds a required query parameter, changes one type and renames one field. A plain diff shows all four in a few lines:

```diff
--- billing-1.4.0.json
+++ billing-1.5.0.json
@@
-    "version": "1.4.0"
+    "version": "1.5.0"
@@
-          { "name": "expand", "in": "query" }
+          { "name": "expand", "in": "query" },
+          { "name": "account_id", "in": "query", "required": true,
+            "schema": { "type": "string" } }
@@
-    "/v1/tax-rates": { "get": { "responses": { "200": { "description": "Rates" } } } }
@@
-          "amount": { "type": "number" },
-          "customer_id": { "type": "string" }
+          "amount": { "type": "integer" },
+          "customer": { "type": "string" }
```

A structural diff groups the same facts by location, and the grouping matters: these four changes break a client in four ways.

## The four changes that break a client

| Change | Example above | What breaks |
| --- | --- | --- |
| Path removed | `/v1/tax-rates` is gone | Every call to it returns 404, and a generated client keeps the method |
| New required parameter | `account_id` on `GET /v1/invoices/{id}` | Calls without it get 400, and old clients never send it |
| Narrowed type | `amount` from `number` to `integer` | A value like `19.99` fails validation or is truncated on the client |
| Renamed field | `customer_id` becomes `customer` | The old property is now absent, so a strict client reads null |

### A removed path

Removal is the loudest change and still the most common cause of a broken deploy. A generated client keeps a method for the path; it compiles and fails at runtime. The number in `info.version` does not protect you, because nothing reads it.

### A new required parameter

Adding an optional parameter is safe. Setting `required: true` is not: every existing call becomes invalid. The same applies to a new required property in a request body. A vendor can ship this as a minor version and break every caller.

### A narrowed type

`number` to `integer` looks like a cleanup. It removes every fractional value, so a price of `19.99` is invalid. Removing an enum value or shortening a `maxLength` does the same. A wider type is usually safe; a narrower one rejects data that used to be accepted.

### A renamed field

A rename appears as one removal and one addition, which a line-by-line comparison reports as two harmless changes. Deserialize with the old name and you get a missing field: the call fails under `required`, or the value is quietly null.

## What is safe, and what only looks safe

Additive changes are usually safe: a new optional query parameter, a new optional response property, a new endpoint, a changed description. A client that ignores unknown fields keeps working.

Three changes look additive and are not:

- **A new enum value in a response.** A strict enum mapping rejects the response or crashes on the unknown case.
- **A new response code.** `201` where the client handles only `200` falls into the default branch.
- **A new required header.** A generated client does not send it, so every call misses it.

Treat those as breaking for your client even when the vendor calls them compatible. Compatibility is about the wire format, not about your deserializer.

## Watch it on a schedule

A diff needs a copy you kept. Vendors publish in place: yesterday's document is gone after the next deploy.

1. Convert YAML to JSON once per run. Most publishers also offer a JSON version.
2. Store the file with its fetch date in the name, and keep the previous one.
3. Hash the file before you diff. An unchanged hash means the vendor did not publish, not that nothing changed inside.
4. Diff against the last stored file, not the first one you saved, or an old change stays in the report forever.
5. Alert on the four breaking kinds only. A daily mail about description edits gets filtered within a week.

Run the fetch daily. A document changes rarely, and a day of delay is cheaper than a poll every minute. If the vendor version is in Git, diff the tags and skip the fetch.

If you would rather not run that job yourself, [watching an API for breaking changes on a schedule](https://actorlanding.codered-engine.workers.dev/directory#api-contract-drift-monitor) shows the price and one real run.

## How to do it with the API diff tool

The [OpenAPI diff tool](https://tools.codered-engine.workers.dev/api-diff) takes both documents and separates breaking changes from additive ones:

1. Paste the old document and the new one, or their URLs.
2. Read the removed paths first. Each fails for an existing caller.
3. Read the parameter changes next. A new `required: true` breaks calls that worked yesterday.
4. Treat every narrowing as a break, even a fix.
5. Save the result next to the document, so the next diff has a baseline.

For several APIs on a schedule, the [API Contract Drift Monitor](https://apify.com/codered_engine/api-contract-drift-monitor) fetches each target, compares it with the previous run and reports removed fields, changed types and new fields as JSON per run. It costs $0.002 per target, per event, with no subscription. For the endpoints you publish yourself, [the audit API in ten minutes](/audit-api-quickstart/) shows a small API with a documented contract. [How to read a vendor status page from code](/statuspage-api/) covers the other public document a vendor owes you, and the [AI readiness hub](/ai-readiness/) lists the rest.

## FAQ

### Is a version bump a breaking change?

Not reliably. The example above went from `1.4.0` to `1.5.0` and broke all four ways. A version number describes intent; the diff shows what happened.

### Does this work for GraphQL or gRPC?

The idea does, the file does not. GraphQL needs a schema diff and gRPC a `.proto` diff, because the field rules differ. This covers REST APIs with an OpenAPI document.

### How often should the check run?

Once a day for most vendors, once an hour for an API you ship against weekly. A missed change costs a broken client; a frequent poll costs a scheduled job.
