# eventgraph-mcp

An MCP server that lets an agent read, check and write an
[eventgraph](https://github.com/igoriuz/eventgraph) model without shelling out
to the CLI.

```json
{
  "mcpServers": {
    "eventgraph": {
      "command": "npx",
      "args": ["-y", "eventgraph-mcp"]
    }
  }
}
```

`npx -y eventgraph-cli agent-setup` writes this entry, pinned to the current
minor version, into a project's `.mcp.json` (`eventgraph init` does it too). The
server sends the modelling loop as its instructions.

Loop on `eventgraph_check`: shape errors first, then what is missing or broken,
10 at a time, each rule's hint once. `eventgraph_rules` explains a rule.
Reading: `eventgraph_query`, `eventgraph_impact` (id, type and label per node;
`full: true` for whole nodes), `eventgraph_get_node`, `eventgraph_slice`,
`eventgraph_lifecycle`, `eventgraph_list_contexts`. Against the code:
`eventgraph_verify`; `eventgraph_traces` writes an aggregate's replay table for
a test. Starting from code: `eventgraph_scaffold` returns a model and writes
nothing.

Writing: `eventgraph_apply` takes a whole context as YAML and validates the
merged result before anything is written. `eventgraph_add_node`,
`eventgraph_add_edge`, `eventgraph_remove_node` (with the edges other contexts
hold to the node) and `eventgraph_init_context` are single edits. Whether writes
apply or propose a diff is `agent.write` in `eventgraph.yaml`; every write
answers with a `status`: `applied`, `planned`, `proposed`, `refused` or
`invalid`.

Answers are compact JSON, ids bare where unique or qualified, and an unknown id
is an error. Full documentation: <https://github.com/igoriuz/eventgraph#readme>

MIT © Igor Kazhdan
