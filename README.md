<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/public/mark-dark.svg" />
    <img src="site/public/mark.svg" width="36" height="36" alt="" align="absmiddle" />
  </picture>
  eventgraph
</h1>

<p align="center">
  <img src="site/public/diagrams/hero.svg" width="860"
       alt="Animated: a flow is modelled as a graph, check finds the missing screen, the fix makes the model complete, and one core is reached by tests, a CLI and an agent tool before the UI comes last." />
</p>

**eventgraph is event modelling you can check.** You describe an application's
flows as a graph: who issues which command, which events follow, what is shown
where, which policy reacts. eventgraph then

1. **proves what can be proven about that model** — its structure completely,
   its behaviour over every reachable state within bounds,
2. **maps it across a whole project** — bounded contexts, the flows between them,
   what one change reaches,
3. **turns it into one core that backend and frontend share** — a contract the
   compiler holds the code to, and tests that drive the core before any screen
   exists.

<p align="center">
  <img src="site/public/diagrams/overview.svg" width="860"
       alt="From model to app: model, check, core, test without a screen, then the UI as a thin shell. Under all of it, a map of the whole project." />
</p>

It is built for agents as much as for people. `check` asks *which relationship
is missing* or *which sequence of commands breaks this rule*, questions with an
answer, so an agent can close the loop without taste and without a screenshot.
An agent that only knows the name runs `npx -y eventgraph-cli guide` and is
ready; see [Give it to your agent](#give-it-to-your-agent).

## 1. Event modelling, stored as a graph

Event modelling gets the shape of a flow right: actor → command → event →
read-model → screen, with policies linking one flow to the next. A board holds
that shape as a picture, which fragments the moment a flow spans lanes laid out
for another question. eventgraph keeps it as typed nodes and edges in YAML, one
file per bounded context, and every view is a query over the same graph.

<p align="center">
  <img src="site/public/diagrams/flow.svg" width="860"
       alt="An order flow in event-modelling lanes. Two gaps in red: no screen reads order-summary, and reserve has no failure event." />
</p>

```yaml
context: shop
nodes:
  customer:       { type: actor }
  order:          { type: aggregate, immortal: true }
  place-order:    { type: command }
  order-placed:   { type: event }
  order-summary:  { type: read-model, consistency: immediate }
  checkout:       { type: screen, entry: true }
  reserve-stock:  { type: policy, idempotent: true }
  reserve:        { type: command }
  stock-reserved: { type: event, terminal: shown in the warehouse tool }
  warehouse-api:  { type: service }
edges:
  issues:      { customer: [place-order] }
  sees:        { customer: [checkout] }
  offers:      { checkout: [place-order] }
  produces:    { place-order: [order-placed], reserve: [stock-reserved] }
  acts-on:     { place-order: [order], reserve: [order] }
  belongs-to:  { order-placed: [order], stock-reserved: [order] }
  projects-to: { order-placed: [order-summary] }
  triggers:    { order-placed: [reserve-stock] }
  invokes:     { reserve-stock: [reserve] }
  calls:       { reserve: [warehouse-api] }
```

```
$ eventgraph check
✗ shop.order-summary
  nothing reads this read-model  [read-model-unused]
  → Add a reads edge from a screen or policy, or delete it.

! shop.reserve
  calls a service but models no way for the call to fail  [service-call-unhandled]
  → Produce an event with data.failure for a failed call, list the codes in data.rejects, or point a decision at it with affects to accept the loss.

✗ shop.place-order
  the issuing actor cannot observe this command’s outcome  [command-no-feedback]
  → Project one of its events into a read-model shown on a surface this actor reaches, or mark the events terminal.

2 error(s), 1 warning(s) across 10 nodes
```

The checkout offers the button and the summary gets computed, but no screen the
customer sees shows it — so they never learn whether the order went through.
And when the warehouse is down, nothing says what happens to the reservation.

## 2. Partial formal verification

"Formally verified" is said here only for what is checked exhaustively. The
rest is held, not proven, and the docs say which is which.

<p align="center">
  <img src="site/public/diagrams/verification.svg" width="860"
       alt="Three tiers: structure proven exhaustively, behaviour proven within bounds, code held to the model but not proven." />
</p>

| | What | How | Strength |
| --- | --- | --- | --- |
| Structure | every rule over every node and edge | `check` | proven: the model is finite, a clean result is complete |
| Behaviour | invariants, traps, dead commands, redelivered policies | `check` walks every reachable state; `quint` exports for Apalache/TLC | proven within bounds (small domains, bounded queues) |
| Code | ids and refusal codes as types | `contract --lang ts\|swift\|dart` | held by the compiler |
| | every modelled transition against the real core | `traces` → a test replays the table | held by tests |
| | pointers resolve, every caller handles every refusal | `verify` | text search |

Give an aggregate a few finite fields, refusal conditions and effects, and an
invariant that some sequence of allowed commands breaks comes back as that
sequence. What none of this checks is whether the model says what you meant:
the viewer states every condition and effect in plain words for a person to
read. See [Behaviour](docs/behaviour.md) and [Contract](docs/contract.md).

## 3. A map for larger projects

A project is several bounded contexts, one model file each, with policies and
reads between them. The map answers questions instead of drawing everything at
once: `impact <node>` lists every flow a change sets off and everything that
reads or calls what it changes; `slice` shows one flow; `query` filters;
`view` writes a page per node in plain language, with an app map and the
findings on each page. `scaffold` drafts a first map from existing code
(routes, screens, tables), so a running project does not start from a blank
page.

<p align="center">
  <img src="site/public/diagrams/map.svg" width="860"
       alt="Four bounded contexts; the reach of a change to refund is highlighted across payments, orders, warehouse and notifications." />
</p>

## 4. One core, tested before the UI

The model describes one core: commands in, events and refusals out, read-models
to ask, I/O behind ports. Every way into it is a surface in the model — a
screen, an endpoint, a CLI subcommand, an agent tool — so a test, a CLI and an
agent reach every flow before the first screen is built, and the UI becomes a
thin shell over the same commands. Backend and frontend share the core where
they share a language, and the generated contract where they don't.

<p align="center">
  <img src="site/public/diagrams/core.svg" width="860"
       alt="One core with a generated contract around it and ports below; tests, CLI and agent tools reach it first, backend endpoint and native and web UIs are thin shells." />
</p>

Once a CLI or agent tool is wired, `check`'s parity lane reports any command
or read-model only a screen can reach. The [`core-first`](skills/core-first/SKILL.md) skill for Claude Code is
the loop per flow (model, impact, check, core, shells, test, verify) with
recipes for Swift and Dart. See [Surfaces](docs/surfaces.md).

## Quickstart

```bash
npx eventgraph-cli init --yes      # eventgraph/ with one empty context
npx eventgraph-cli check --next 3  # the gaps worth closing first
```

An empty model is not a finished one, so `check` starts by asking for an actor
and an aggregate. Write the first flow as a document and merge it, or draft one
from code you already have:

```bash
npx eventgraph-cli apply model.yaml               # validated before anything is written
npx eventgraph-cli scaffold | npx eventgraph-cli apply -
npx eventgraph-cli check --next 3                 # fill one gap, run again, repeat
```

Then point nodes at their code with `src`, and let `verify` keep the two
together. [`examples/`](examples/) has complete models to start from.

Install the CLI with `npm install -g eventgraph-cli` to drop the `npx`.

## Give it to your agent

```bash
npx -y eventgraph-cli guide         # what it is, the loop, the next step here
npx -y eventgraph-cli agent-setup   # this project: CLAUDE.md/AGENTS.md section + MCP server in .mcp.json
```

`init` runs `agent-setup` too, so every later agent in the project finds the
model without being told. The section and the MCP entry pin the current minor
version; running `agent-setup` again moves them on. The guide is also served as
[llms.txt](https://igoriuz.github.io/eventgraph/llms.txt).

In Claude Code, the plugin adds the `eventgraph` skill (the loop) and
[`core-first`](skills/core-first/SKILL.md) (a headless core held to the model):

```
/plugin install eventgraph --marketplace igoriuz/eventgraph
```

The MCP server finds the project by walking up from where it starts, so it is
registered per repository. Other clients take the same stdio command; see
[docs/mcp.md](docs/mcp.md).

## Documentation

| | |
| --- | --- |
| **Model** | |
| [Modeling](docs/modeling.md) | node and edge types, the file layout, writing a model |
| [Scaffold](docs/scaffold.md) | drafting a model from existing code |
| **Verify** | |
| [Checking](docs/checking.md) | `validate` vs `check`, the lanes, flags that say "deliberately" |
| [Rules](docs/rules.md) | every rule and why it exists (generated) |
| [Behaviour](docs/behaviour.md) | state, refusal conditions and effects on an aggregate, checked over every reachable state; Quint export |
| **Map** | |
| [Commands](docs/commands.md) | every CLI command, narrowed views, `impact` |
| [MCP](docs/mcp.md) | the server, client setup, its tools |
| **Core** | |
| [Surfaces](docs/surfaces.md) | backends, CLIs and agent tools, the parity lane |
| [Contract](docs/contract.md) | the model as TypeScript, Swift or Dart types, so the compiler holds the code to it |
| [Verify](docs/verify.md) | drift between model and code, contracts across codebases |
| [Examples](examples/) | complete models, each with what `check` says |

The landing page at <https://igoriuz.github.io/eventgraph> has a live viewer.
Working on eventgraph itself: [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT
