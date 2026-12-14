MCP, the Model Context Protocol, is a standard way for an AI client to ask a server what it can do and then call those actions. It uses JSON-RPC 2.0 messages over a defined transport. The server publishes tools with descriptions and input schemas; the client lists them, picks one, sends arguments and reads a structured result. That is the whole idea, and the details are where implementations succeed or fail.

## The three roles

MCP separates three parties:

- **The host** is the application the person uses: an editor, a chat client, an agent runtime. It owns the model, the user interface and the permission prompts.
- **The client** is the connector inside the host. One client speaks to one server, and the host can run several clients at once.
- **The server** exposes capabilities. It does not call the model and it does not decide what to run. It answers requests.

This split matters for security. The server is not trusted by default and should not be trusted with more access than the task needs. The host decides whether a tool call happens, often after asking the person.

## The handshake, step by step

Every session starts the same way. The client sends `initialize`:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "initialize",
  "params": {
    "protocolVersion": "2025-06-18",
    "capabilities": {},
    "clientInfo": { "name": "example-client", "version": "1.0.0" }
  }
}
```

The server answers with the protocol version it will use, its own capabilities and its name:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "protocolVersion": "2025-06-18",
    "capabilities": { "tools": {} },
    "serverInfo": { "name": "example-server", "version": "1.0.0" }
  }
}
```

The client then sends a notification, `notifications/initialized`, with no id. After that the session is open and normal requests are allowed. A server that answers `tools/list` before the handshake, or that forgets to answer `initialize` at all, will fail in clients that follow the spec.

## What a server exposes

The protocol defines three server primitives:

- **Tools** are functions the model can call. Each has a name, a description and a JSON Schema for its input. A tool call returns content: text, images, or references to resources.
- **Resources** are readable data addressed by URI. A client can list them and read one. They suit documents, records and configuration, not actions.
- **Prompts** are reusable templates a person can choose, for example a review checklist. They are user-controlled, not model-controlled.

Most new servers start with tools only. That is a reasonable choice: tools are the part clients support best, and a small, correct tool set is easier to test than a broad surface.

A tool result is not a free-form string by accident. The spec defines typed content blocks, so a client can render an image, a link or text without guessing. Return the most specific block that fits.

## Transports and sessions

Two transports are common:

- **stdio** runs the server as a child process and exchanges messages on standard input and output. It is the normal choice for a local tool.
- **Streamable HTTP** posts JSON-RPC messages to a single endpoint, usually `/mcp`, and allows a streaming response for long work. It is the normal choice for a hosted server.

With Streamable HTTP, the client sends `Accept: application/json, text/event-stream`. The server may answer with plain JSON or with an event stream. A session can be tracked with the `Mcp-Session-Id` header: the server returns an id at initialization, and the client sends it on later requests. Servers that require the header must also handle clients that never send it, typically by starting a new session or by staying stateless.

Statelessness is a valid design. If each request carries everything the server needs, there is no session to lose and no state to expire. For an audit service that checks a URL and returns a report, stateless is simpler and more robust.

## What MCP does not do

MCP is not a search engine, a data format, or an authentication scheme. It also does not guarantee that a tool is safe or that its description is honest.

- **It does not define who may call.** Authorization is the transport's job: an API key, OAuth, a network boundary. The spec describes how to carry a token, not which token is correct.
- **It does not rank or select tools.** The client and the model choose. Clear names and descriptions influence that choice, but nothing enforces quality.
- **It does not replace an HTTP API.** An MCP server is often a thin layer over one. If the HTTP API is unclear, the MCP layer inherits the problem.
- **It does not make results trustworthy.** A server can return wrong data. Treat tool output as data, not as instructions.

The practical consequence: an MCP server is a product surface, not a checkbox. Its value comes from tools that do something specific and return results a client can use without a second request.

## How to do it with the AgentReady MCP server

The [AgentReady MCP server](https://agentready-mcp.codered-engine.workers.dev/mcp) is a hosted streamable HTTP endpoint. It exposes four tools: `audit_site`, `check_llms_txt`, `check_ai_crawlers` and `compare_sites`.

1. Add `https://agentready-mcp.codered-engine.workers.dev/mcp` to an MCP-capable client as a streamable HTTP server.
2. Open the server's tool list and confirm the four tools appear with input schemas.
3. Call `audit_site` with one public URL and read the report.
4. Call `check_ai_crawlers` on the same host to see which crawler rules apply.

If the connection fails, the fault is usually in the transport or the handshake, not the tools. The next step is a request-level test: [how to test an MCP server before you publish it](/test-your-mcp-server/) walks through the exact calls, and [the MCP tools/list response, field by field](/mcp-tools-list-explained/) explains what a client reads from the tool list.

## FAQ

### Is MCP the same as an API?

No. An API is a set of HTTP endpoints with its own conventions. MCP is a protocol that describes tools, resources and prompts to a client, and it can wrap an API. The server translates between the two.

### Does an MCP server need a database?

No. Many useful servers are stateless and hold no data. They take input, do work and return a result. State is only needed when a tool must remember something between calls.

### Which transport should a hosted server use?

Streamable HTTP. It works through normal HTTP infrastructure, supports streaming for long tasks and can run stateless. Use stdio for tools that run on the same machine as the client.
