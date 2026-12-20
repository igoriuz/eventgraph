---
name: eventgraph
description: Model, check and change an app's flows with eventgraph, the event-modelling checker (actor, command, event, read-model, screen, policy as a YAML graph). Use when a project has an eventgraph/ folder, when eventgraph, an event model or "check the model" comes up, or before changing a flow to see what it reaches. Triggers on "eventgraph", "event model", "model the flow", "impact", "Modell prüfen", "was hängt dran". Architecture of the code itself: core-first.
---

# eventgraph

eventgraph keeps an application's flows as a typed graph in YAML and checks it:
what is missing, which sequence of commands breaks an invariant, where model and
code disagree. Every finding names its fix.

## Start cold

Run the tool before reading its docs:

```
npx -y eventgraph-cli@0.14 guide
```

It prints what eventgraph is, the loop, the full vocabulary from the preset and,
at the end, where this directory stands and the next command. Below,
`eventgraph` means that pinned `npx` call unless `command -v eventgraph` finds
an installed one.

Where the project has the MCP server registered (`.mcp.json`, tools named
`eventgraph_*`), use the tools instead of the CLI: same operations, compact
JSON answers.

## The loop, per flow

1. **Model it.** One YAML fragment per flow (actor, command, events, aggregate,
   read-models, the screen or surface that offers it), merged with
   `eventgraph apply fragment.yaml` (`--dry-run` first). Prefer one fragment
   over many `add` / `connect` calls.
2. **Ask what it reaches.** `eventgraph impact <node>` for the command and for
   every read-model or service the flow reuses. Each listed node is changed on
   purpose or needs a look.
3. **Close the gaps.** `eventgraph check --next 3` until clean. A deliberate gap
   gets the flag the finding names, with a real reason. `eventgraph rules <id>`
   says why a rule exists.
4. **Hold the code to it.** `src: <path>` on the nodes that have code, then
   `eventgraph verify`.

Done = `check` and `verify` clean, model committed in the same commit as the
code.

## In a project that does not use it yet

`eventgraph init --yes --context <name>` creates `eventgraph/` and, unless
`--no-agent-setup`, a section in CLAUDE.md/AGENTS.md and the MCP server in
`.mcp.json`. For existing code, `eventgraph scaffold | eventgraph apply -`
drafts a first model. For an older project that has `eventgraph/` but no
section yet, `eventgraph agent-setup` adds it.

## Not here

- Where logic belongs, the headless core, CLI and agent surfaces, stack
  recipes: the `core-first` skill.
- Behaviour (state, refusal conditions, effects; `traces`, `quint`) and the
  generated contract: `docs/behaviour.md` and `docs/contract.md` in the
  eventgraph repository (https://github.com/igoriuz/eventgraph).
