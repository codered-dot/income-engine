`tools/list` returns the array of tools a client may call. Each entry has a `name`, a `description`, an `inputSchema` and, in current protocol revisions, optional `outputSchema` and `annotations`. The client puts the whole list into the model's context and chooses from it, so the list is not documentation: it is the interface. A vague description or a loose schema directly causes wrong calls.

## The shape of the response

A typical response, shortened:

```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "result": {
    "tools": [
      {
        "name": "audit_site",
        "title": "Audit a site",
        "description": "Check one public URL for agent-readiness signals and return a score with fixes.",
        "inputSchema": {
          "type": "object",
          "properties": {
            "url": { "type": "string", "format": "uri" }
          },
          "required": ["url"],
          "additionalProperties": false
        },
        "annotations": {
          "readOnlyHint": true,
          "openWorldHint": true
        }
      }
    ]
  }
}
```

The list can be paginated. If the result includes a `nextCursor`, the client sends `tools/list` again with that cursor. A server with many tools that ignores pagination still works, but the first response gets large.

## name: stable and unique

The `name` is the identifier the client sends back in `tools/call`. Two rules follow:

- **Unique inside the server.** Duplicate names make selection ambiguous, and behavior depends on which entry the client keeps.
- **Stable across releases.** Renaming a tool breaks saved prompts and cached tool choices. If the behavior changes, prefer a new tool over a silent rename.

The schema limits names to a short string of letters, digits, underscores, hyphens and dots. Use lowercase with underscores. Namespace prefixes such as `docs_search` or `crm_lookup` help when a client connects several servers and the model must tell them apart.

Do not encode arguments in the name, for example `search_by_title_and_date`. That is what the schema is for, and the name becomes unreadable.

## title and description: what the model reads

The `description` is the most important field and the easiest to get wrong. It tells the model what the tool does, when to use it and what it returns. Three patterns work:

1. **Start with the action and the object.** "Check one public URL for agent-readiness signals" beats "Agent readiness utility".
2. **State the return value.** "Returns a score from 0 to 100 with a list of fixes" tells the model what it will get and whether a second call is needed.
3. **State the limits.** "One URL per call; the page must be publicly reachable" prevents a call that cannot succeed.

Leave out marketing. The model does not need "powerful" or "comprehensive", and those words crowd out the information that decides the call.

`title` is a short display label. Use it when the name is technical and a person will see it in a client menu. It does not replace the description.

## inputSchema: a contract, not a hint

`inputSchema` is a JSON Schema object. Clients use it to validate arguments before the call, and models use it to build the arguments. A weak schema produces weak calls.

- **Set `type: "object"` at the top.** A schema that allows any type cannot be validated.
- **Declare every field in `properties`.** Undeclared fields cannot be filled reliably.
- **Use `required` for fields the tool cannot work without.** A field that is optional in the schema but mandatory in code will fail at runtime.
- **Use `enum` for fixed choices.** A list of allowed values is easier to follow than a sentence in the description.
- **Add `format` where it helps.** `uri`, `date` and `email` give the client a cheap check.
- **Close the object with `additionalProperties: false`** unless you truly accept more fields. Otherwise typos pass validation and vanish.

Keep the schema flat where possible. Deeply nested objects are hard for a model to fill and hard for a client to render.

## outputSchema and annotations

Recent protocol revisions added `outputSchema` and structured tool results. An `outputSchema` lets a client validate and render the result, for example a table of findings instead of a paragraph of text. It is optional; add it when the result has a fixed shape and a client can use it.

`annotations` are hints, not guarantees:

- `readOnlyHint` says the tool does not change state.
- `destructiveHint` warns that it can delete or overwrite.
- `idempotentHint` says repeated calls with the same input have the same effect.
- `openWorldHint` says the tool reaches the open internet.

Clients may use these hints to decide when to ask for confirmation. A server that marks a destructive tool as read-only is lying, and a client that trusts the hint will skip a confirmation it should have shown. Hints are a promise about behavior; keep them accurate.

## What a client does with the list

The list goes into the model's context. From there:

- The model compares the request with the descriptions and picks a tool.
- The client validates the arguments against `inputSchema`.
- The client sends `tools/call` and renders the result blocks.
- If the result is an error, the model may retry with different arguments or tell the user.

Each step depends on the fields above. A description that hides the tool's limits causes a call that cannot work. A schema that accepts anything causes a retry loop. An output that is one long string forces the client to guess.

A useful exercise: give the tool list to a person who has not seen the server, and ask which tool they would call for three tasks. If they hesitate, the descriptions need work.

## How to do it with the MCP checker

1. Open the [MCP checker](https://tools.codered-engine.workers.dev/mcp-checker).
2. Enter the MCP endpoint, for example `https://agentready-mcp.codered-engine.workers.dev/mcp`.
3. Run the check and read the tool list it returns: names, descriptions and input schemas.
4. Fix any tool with a missing description, a schema that is not an object, or a duplicate name.
5. Run it again and compare the list with what your release notes say changed.

For the handshake and the call tests around this step, see [how to test an MCP server before you publish it](/test-your-mcp-server/). If you are new to the protocol, [what an MCP server does, in plain terms](/what-is-mcp/) explains the roles and the message order first.

## FAQ

### Does tools/list need to include every tool?

Yes, or the client cannot call what it cannot see. If the list is long, paginate with a cursor. Hiding tools behind a feature flag means clients must reconnect after the flag changes.

### Is a description required for each tool?

The schema marks it optional, but clients and models rely on it. A tool without a description is usually called at the wrong time or not at all.

### Can one server expose tools for different products?

Yes. Use name prefixes and short, specific descriptions. A client connected to several servers still needs to tell the tools apart, and the prefix is the cheapest signal.
