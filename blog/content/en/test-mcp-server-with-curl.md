Send an `initialize` request to the endpoint with `curl`, keep the `Mcp-Session-Id` header from the response, then call `tools/list` with that header. If both return JSON-RPC results, the transport and the protocol work; if either fails, the error tells you which layer is broken.

## Read the endpoint first

Three facts decide whether the test can work at all:

- **The URL.** An MCP endpoint is a single path such as `/mcp`, not a REST resource tree. If someone gives you a base URL, ask for the endpoint path.
- **The transport.** Streamable HTTP is the current transport: JSON-RPC posted to one URL, answered with JSON or an event stream. An older HTTP+SSE server has two endpoints, one for the stream and one for messages, and the test order differs.
- **The auth.** A token in a header, an OAuth flow or nothing. Send the same header a client would send. A `401` on the first call is an auth result, not a protocol result.

A quick `HEAD` or GET is often unhelpful: many servers accept only POST and answer `405` to everything else. Treat that as normal and go straight to the handshake.

## Step 1: send initialize

The first request opens the session and states the protocol version the client speaks.

```bash
curl -sS -D headers.txt https://example.com/mcp \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "initialize",
    "params": {
      "protocolVersion": "2025-06-18",
      "capabilities": {},
      "clientInfo": { "name": "curl-check", "version": "1.0.0" }
    }
  }'
```

Three outcomes, three meanings:

1. **A JSON-RPC result with `protocolVersion`, `capabilities` and `serverInfo`.** The handshake works. Note the version the server answers with; use that value in later requests if the server exposes a version header.
2. **A JSON-RPC error.** The server is reachable and parsing JSON, but rejected the request. `-32600` means a bad envelope, `-32601` an unknown method, `-32602` bad params.
3. **HTML, a redirect loop or a timeout.** The request never reached MCP code. Check the path, the proxy and the TLS chain.

If the body starts with `data: `, the server answered with an event stream. The JSON follows that prefix, sometimes over more than one `data:` line. `curl -sS ... | grep '^data:' | sed 's/^data: //'` gives you the JSON.

## Step 2: keep the session id

Look at the response headers you saved. A server that uses sessions returns a header like this:

```text
mcp-session-id: 4f1c2a9e-8b7d-4a61-9d3e-2f6b0c5e1a77
```

Read it into a shell variable so the next calls cannot drift:

```bash
session=$(grep -i '^mcp-session-id:' headers.txt | tr -d '\r' | awk '{print $2}')
echo "$session"
```

No header means a stateless server. That is valid, and common for servers that keep no per-client state. Send the next requests without the header. A server that returns a session id but forgets it between requests shows up in step 3 as `-32600` or a `404`. That is a server bug, not a client mistake.

## Step 3: send the initialized notification, then tools/list

A spec-compliant client tells the server that initialization is complete. The notification has no id and expects no body, usually a `202`.

```bash
curl -sS -o /dev/null -w '%{http_code}\n' https://example.com/mcp \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -H "mcp-session-id: $session" \
  -d '{"jsonrpc":"2.0","method":"notifications/initialized"}'
```

Then ask for the tool list:

```bash
curl -sS https://example.com/mcp \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -H "mcp-session-id: $session" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' \
  | grep '^data:' | sed 's/^data: //'
```

The `grep` only matters for an event-stream answer. For a plain JSON body, drop it and pipe into `jq` instead: `| jq '.result.tools | length'`.

Read the result for four things:

- **A non-empty `tools` array.** An empty array is a valid answer and a useless server.
- **Unique names.** Two tools with the same name make the client's choice a coin flip.
- **A description per tool.** Optional in the schema, decisive in practice, because the model reads it.
- **An `inputSchema` per tool.** A missing schema means the client guesses the arguments.

A tool whose `inputSchema` is not valid JSON Schema will still be listed. It fails later, at the call, with an error that looks like the model's fault. That is why the list check deserves a careful read rather than a count.

## Step 4: one real call

Pick the tool with the smallest input and call it.

```bash
curl -sS https://example.com/mcp \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -H "mcp-session-id: $session" \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call",
       "params":{"name":"check_url","arguments":{"url":"https://example.com"}}}'
```

A pass returns a `content` array with typed blocks and text a reader can act on. A failure returns a JSON-RPC error, or a result with `isError: true` and a message that explains the problem. Both are valid conventions. An empty array or a stack trace is not useful, even when the HTTP status is `200`.

Check the time as well. A call that runs past the client timeout is abandoned while the server keeps working.

## The test sequence as a table

| Step | Method | What a pass looks like |
| --- | --- | --- |
| 1 | `initialize` | JSON-RPC result with `protocolVersion`, `capabilities`, `serverInfo` |
| 2 | response headers | `mcp-session-id` present, or a stateless server that accepts requests without it |
| 3 | `notifications/initialized` | `202` with an empty body |
| 4 | `tools/list` | Non-empty `tools` array, unique names, a schema per tool |
| 5 | `tools/call` | `content` blocks with text, within the client timeout |
| 6 | `tools/call` with a bad argument | JSON-RPC error that names the field, not a crash |

If step 1 and step 4 pass, the server is usable. Steps 5 and 6 decide whether it is good.

## How to do it with the MCP checker

The [MCP checker](https://tools.codered-engine.workers.dev/mcp-checker) sends the handshake and the tool list for you and prints the answer, which is useful when you want a second opinion without retyping the header chain.

1. Open the checker and paste the MCP endpoint URL.
2. Run it. It posts `initialize` and then `tools/list`.
3. Read the tool count and the errors. A transport error and a tool-schema error look different in the report.
4. Fix the server, then run it again on the same URL so the two reports compare.
5. Add the check to the release steps, before a client sees the server.

For a scheduled check rather than a one-off, [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/en/agentready-audit) scores the MCP endpoint as one of its 11 checks, at $30 per 1,000 sites, and returns the failed checks with the fix.

Access and markup are covered in [the AI readiness hub](/ai-readiness/), rendering in [How to make a single-page app readable by AI crawlers](/spa-readable-by-ai-crawlers/), and the wider sequence in [How to make your site readable by AI agents](/make-site-readable-by-ai-agents/).

## FAQ

### Why does tools/list fail after initialize worked?

Most often the session header is missing or the server dropped the session. Send the `mcp-session-id` value exactly as received, and check that the initialized notification returned `202`. A server that requires the notification will reject the list request without it.

### Do I need to send the initialized notification?

A strict client does, so test with it. Some servers accept `tools/list` straight after `initialize`, but that tolerance is not part of the protocol, and a client that follows the spec will send the notification anyway.

### What does an event-stream response look like in curl?

The body has lines that start with `data: `, each holding a JSON-RPC message. Strip the prefix and parse the JSON. A single response can be split over several `data:` lines, so join them before parsing if the first attempt fails.
