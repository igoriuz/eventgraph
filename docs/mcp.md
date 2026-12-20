# MCP

```
npx -y eventgraph-cli agent-setup                  this project: .mcp.json entry, pinned via npx

npm install -g eventgraph-mcp

claude mcp add eventgraph -- eventgraph-mcp        Claude Code, this machine
claude mcp add -s project eventgraph -- eventgraph-mcp   committed as .mcp.json
```

Other clients take the same command through their own config — the common
`mcpServers` block (Cursor, Windsurf, Zed, Claude Desktop), `servers` in
`.vscode/mcp.json`, or `[mcp_servers.eventgraph]` in `~/.codex/config.toml`.
Anything that can run a stdio command works; there is no environment, token or port. The server finds the project by walking up from the directory it is started in, so register it per repository.

Tools. Answers are compact JSON; read tools are marked read-only.

| Tool | Does |
| --- | --- |
| `eventgraph_check` | shape errors, then what is missing or broken, most pressing first; 10 by default (`limit: 0` for all), filter by `node` or `context`; each rule's hint once in `hints`; `ok` and `total` speak for the whole model or lane |
| `eventgraph_rules` | why one rule exists, or the rule ids per lane |
| `eventgraph_validate` · `eventgraph_verify` | shape only · the model against the code |
| `eventgraph_query` · `eventgraph_impact` | nodes by filter · what a change reaches; id, type and label per node, `full: true` for whole nodes |
| `eventgraph_get_node` · `eventgraph_slice` · `eventgraph_lifecycle` · `eventgraph_list_contexts` | one node with its data · the flow around an event · an aggregate's events · the contexts |
| `eventgraph_traces` | writes an aggregate's replay table to a file, answers with counts |
| `eventgraph_scaffold` | a model read from code, as YAML; writes nothing |
| `eventgraph_view` | writes the HTML viewer |
| `eventgraph_apply` · `eventgraph_add_node` · `eventgraph_add_edge` · `eventgraph_remove_node` · `eventgraph_init_context` | writes, gated by `agent.write` in the project config (`prompt`, `auto` or `locked`); `remove_node` also removes the edges other contexts hold to the node |

Ids may be bare where unique (`placed`) or qualified (`orders.placed`); an unknown id is an error.
