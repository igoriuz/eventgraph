# Review log

Confirmed findings from closing reviews, with why they got past the author, so
a recurring miss becomes a check.

## 2026-12-20, agent first (0.14.0)

- **The guide and the `eventgraph` skill told agents to run `eventgraph rules
  <rule-id>`; `rules` took no argument.** Slipped through because the guide
  was written from memory of the MCP tool (`eventgraph_rules` takes a rule
  id), and its test only checked the YAML example, not the commands it names.
  Fixed by giving `rules` the argument. Check added: `agent-first.test.ts` runs
  `--help` for every `eventgraph <command>` the guide names.
- **`init` printed its next steps as bare `eventgraph …`**, which is not on the
  PATH of anyone who ran `init` through `npx`. Slipped through because `init`'s
  output predates the pinned invocations and was not part of the change. Fixed:
  the steps use the pinned call.
