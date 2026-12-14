Test an MCP server in the order a client uses it: transport, handshake, tool list, one real call, then the failure paths. Most broken servers fail at step one or two, and a test that starts with the tools hides the cause. A request-level check with `curl` takes a few minutes and tells you more than a green light in one client.

## Step 1: test the transport and the handshake

Send an `initialize` request to the endpoint. Use the same headers a streamable HTTP client sends: JSON content type and an accept header that allows both JSON and an event stream.

```bash
curl -sS https://example.com/mcp \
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

A correct answer is a JSON-RPC result that names a protocol version, a capabilities object and a server name. Two details matter:

- **The protocol version must be one the server supports.** If the server only knows older versions, it should answer with a version it supports, and the client decides whether to continue.
- **An event-stream answer is valid.** If the body starts with `data: `, parse the JSON after that prefix. A plain JSON body is also valid.

A server that returns an HTML page, a 404 or a 405 has a routing problem. One that returns JSON-RPC error `-32601` has a method-dispatch problem. Neither is about the tools.

If the response includes an `Mcp-Session-Id` header, keep it. Later requests that need the session must send it back. If it does not, the server is stateless, which is fine as long as it accepts requests without the header.

## Step 2: check tools/list as a client would

After the handshake, a client sends `tools/list`. Some servers accept it without the `notifications/initialized` step; a spec-compliant client sends the notification first, so test with it.

Look for four things in the result:

1. **A non-empty `tools` array.** An empty list is a valid response but a useless server.
2. **Unique names.** Two tools with the same name make selection ambiguous.
3. **A description for each tool.** It is optional in the schema and essential in practice. The model reads it.
4. **An `inputSchema` object for each tool.** A tool with no schema forces the client to guess arguments.

Read one entry closely and check that the schema is JSON Schema with a type, properties and required fields. A schema that is a string, or that uses `"type": "any"`, is a warning sign: the tool will be called with the wrong arguments.

The next article covers the fields in detail: [the MCP tools/list response, field by field](/mcp-tools-list-explained/).

## Step 3: call one tool with real input

Pick the tool with the smallest, clearest input and call it:

```bash
curl -sS https://example.com/mcp \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -H 'mcp-session-id: <id-from-initialize>' \
  -d '{
    "jsonrpc": "2.0",
    "id": 2,
    "method": "tools/call",
    "params": {
      "name": "check_url",
      "arguments": { "url": "https://example.com" }
    }
  }'
```

Check the result for `content`, an array of typed blocks. A text block should contain something a reader can act on. An empty array, a bare `"ok"` or a stack trace are all failures, even if the response is technically valid.

Also check timing. A call that takes longer than the client's timeout will be abandoned, and the server may keep working after the client gave up. Long jobs need a job id and a status tool, not a single call that blocks for minutes.

## Step 4: test the failure paths

The happy path is one test. The errors decide whether a client can recover.

- **Unknown tool.** Send a name that does not exist. Expect a JSON-RPC error, not an empty result.
- **Missing required argument.** Omit a required field. Expect `-32602` invalid params with a message that names the field.
- **Malformed argument type.** Send a string where the schema expects a number. Expect a validation error.
- **Unreachable target.** Ask the tool to check a host that does not resolve. Expect a structured error, not a crash.
- **Oversized input.** Send a body above the server limit. Expect a clear rejection.

A server that returns `200` with `isError: true` is using the tool-level error convention, which is valid for problems inside the tool. A server that returns a JSON-RPC error for the same case is also valid. What is not valid is a `500` with an HTML error page, because the client cannot tell whether the tool ran.

## Step 5: test with a real client

Request-level tests catch protocol problems. A real client catches UX problems: a description the model misreads, an argument the model fills badly, a result the client cannot render.

Connect one client, ask a question that should trigger the tool, and watch the call. Then ask a question that should not trigger it, and confirm the model does not call the server anyway. Tool descriptions that are too broad cause the second failure, and it is common.

## How to do it with the MCP checker

The [MCP checker](https://tools.codered-engine.workers.dev/mcp-checker) is free and needs no account. It sends the handshake and the tool list and prints the answer.

1. Open the checker and paste the MCP endpoint URL, for example `https://agentready-mcp.codered-engine.workers.dev/mcp`.
2. Run it. It posts `initialize`, then `tools/list`.
3. Read the answer: transport reachability, handshake result, tool count and the errors found.
4. Fix the server, then run the checker again on the same URL.
5. Keep the run in your release checklist so a change to the tool list is tested before clients see it.

If you are building the server rather than checking one, start with [what an MCP server does, in plain terms](/what-is-mcp/) for the handshake order and the transport choices.

## FAQ

### Can I test an MCP server with curl?

Yes. Send `initialize`, keep the session id if one is returned, then send `tools/list` and `tools/call` as JSON-RPC requests. The only detail to handle is an event-stream response, where the JSON follows a `data: ` prefix.

### Why does tools/list return an empty array?

The server started but registered no tools, or registration happens after the handshake and failed silently. Check the server log and confirm that tool registration runs before the transport accepts requests.

### Does an MCP server need to support sessions?

No. Stateless servers are valid and simpler to run. Sessions are useful when a tool must remember context between calls, for example a multi-step job.
