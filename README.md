<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="site/public/mark-dark.svg" />
    <img src="site/public/mark.svg" width="36" height="36" alt="" align="absmiddle" />
  </picture>
  eventgraph
</h1>

**Map how your app works. Find what is missing.**

eventgraph is a command-line tool. It keeps a map of your app in your repository,
as YAML files: who can do what, what happens then, and which screen shows the
result. It checks that map for gaps. It works for an app that already exists and
for one you are still planning.

| What you can do | Command | What you get |
| --- | --- | --- |
| [**Map an app**](#map-an-app-that-already-exists) | `scaffold`, `view` | A first map drafted from your code (screens, endpoints, tables). You or your coding agent add what happens between them. `view` shows it as pages anyone can read. |
| [**Find what is missing**](#find-what-is-missing) | `check` | "The order summary is computed, but no screen shows it." Every gap comes with its fix. |
| [**See what a change affects**](#see-what-a-change-affects) | `impact` | Every screen, event and automatic step that depends on the part you want to change. |
| [**Test your business rules**](#test-your-business-rules) | `check` | You write down a rule. If some sequence of actions breaks it, you get the shortest one. |
| [**Keep code and map in step**](#keep-code-and-map-in-step) | `verify`, `contract` | A report when mapped code is gone or a screen ignores an error it can get, and the names as TypeScript, Swift or Dart types. |
| [**Give your agent the map**](#give-your-agent-the-map) | `agent-setup` | Every coding agent in the project knows the map exists and how to use it. |

Try it in your project:

```bash
npx eventgraph-cli init --yes
npx eventgraph-cli scaffold | npx eventgraph-cli apply -   # only if there is code already
npx eventgraph-cli check --next 3                          # the three most important gaps
npx eventgraph-cli view                                    # read the map in the browser
```

<p align="center">
  <img src="site/public/diagrams/hero.svg" width="860"
       alt="Animated: a flow is modelled as a graph, check finds the missing screen, the fix makes the model complete, and one core is reached by tests, a CLI and an agent tool before the UI comes last." />
</p>

## What is in the map

The map uses the terms of [event modelling](https://eventmodeling.org):

| Term | Plain words | In a shop |
| --- | --- | --- |
| `actor` | who uses the app | customer |
| `command` | something they can do | place order |
| `event` | something that happened | order placed |
| `read-model` | information the app can show | order summary |
| `screen` | where people see it and act; also an endpoint, a CLI command or an agent tool | checkout |
| `policy` | something the app does by itself after an event | reserve stock |
| `aggregate` | the thing that changes | order |

Each area of the app (event modelling calls it a bounded context) is one file:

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

All node and edge types: [Modeling](docs/modeling.md).

## Map an app that already exists

You can map code that was never planned with eventgraph:

1. `scaffold` reads the screens, endpoints, CLI commands and tables from
   TypeScript, JavaScript, Dart and Prisma, each pointing at its file.
2. You or your coding agent go through one flow at a time and add what the code
   does: who starts it, what happens, which screen shows it. For code in other
   languages, this is where you start.
3. `check` then lists the gaps. Each one is either missing on the map or missing
   in the app.
4. `view` writes the map as pages in plain language: for every screen, what it
   shows and where it leads; for every action, everything it sets off.

You don't have to map everything. The flows you are about to change are enough
to start. Step by step: [Mapping an existing app](docs/mapping.md).

## Find what is missing

`check` on the shop above:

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

The customer can place an order, but no screen ever tells them whether it went
through. And nothing says what happens when the warehouse cannot be reached.

A map is finite, so `check` looks at all of it: a clean result means none of
[its rules](docs/rules.md) found a gap. If a gap is intended, you say so in the
map, with a reason.

## See what a change affects

```
$ eventgraph impact order-placed
Direct (3):
  [aggregate] shop.order — Order
  [read-model] shop.order-summary — Order Summary
  [policy] shop.reserve-stock — Reserve Stock

Transitive (2):
  [command] shop.reserve — Reserve
  [event] shop.stock-reserved — Stock Reserved

Upstream, leading here (1):
  [command] shop.place-order — Place Order
```

This works across all areas of a project:

<p align="center">
  <img src="site/public/diagrams/map.svg" width="860"
       alt="Four bounded contexts; the reach of a change to refund is highlighted across payments, orders, warehouse and notifications." />
</p>

`slice` shows one flow from start to end, `query` filters the map.

## Test your business rules

A workout app has the rule "a finished workout has at least one set". You write
down the states a workout can be in and what each action changes. `check` then
tries every sequence of actions and finds the one nobody thought of, skipping
every exercise:

```
✗ training.finished-has-sets
  breaks after 4 step(s), ending in phase=finished, exercise=1, set=0, done=0  [invariant-can-break]
    1. begin-session → session-started
    2. complete-warm-up → warm-up-done
    3. skip-exercise → exercise-skipped
    4. skip-exercise → exercise-skipped, session-finished
  → Add a refusal to a command on the trace, correct an effect, or correct the invariant.
```

This is model checking: complete within the ranges you declare (say, two
exercises and four sets). It covers the map, not the code. How to write rules,
and the export to Quint for an independent check: [Behaviour](docs/behaviour.md).

<p align="center">
  <img src="site/public/diagrams/verification.svg" width="860"
       alt="Three tiers: structure proven exhaustively, behaviour proven within bounds, code held to the model but not proven." />
</p>

## Keep code and map in step

Every entry on the map can point at its code with `src`.

- `verify` reports entries whose file is gone, and screens that never mention an
  error their action can return. It is a text search, not a proof.
- `contract --lang ts|swift|dart` writes the actions, events and error codes as
  types, so the compiler reports code that no longer matches.
- `traces` writes every step of a rule-checked flow as a table, for a test that
  replays it against your real code.

More: [Verify](docs/verify.md), [Contract](docs/contract.md).

## Give your agent the map

```bash
npx -y eventgraph-cli agent-setup   # adds a section to CLAUDE.md/AGENTS.md and the MCP server to .mcp.json
npx -y eventgraph-cli guide         # what an agent reads first: the tool, the steps, the next command here
```

`init` runs `agent-setup` too. Both files pin the current minor version; running
`agent-setup` again moves them on. The guide is also served as
[llms.txt](https://igoriuz.github.io/eventgraph/llms.txt).

To have an agent map your app, tell it:

> Run `npx -y eventgraph-cli guide` and map this app. Start with the flow I use most.

In Claude Code, the plugin adds the `eventgraph` skill and
[`core-first`](skills/core-first/SKILL.md):

```
/plugin install eventgraph --marketplace igoriuz/eventgraph
```

The MCP server finds the project by walking up from where it starts, so it is
registered per repository. Other clients take the same stdio command; see
[docs/mcp.md](docs/mcp.md).

## Starting a new app: logic before screens

With the flows on the map, you can build and test the logic before the first
screen exists. Tests, a CLI and an agent call the same commands the screens will
call later.

<p align="center">
  <img src="site/public/diagrams/overview.svg" width="860"
       alt="From model to app: model, check, core, test without a screen, then the UI as a thin shell. Under all of it, a map of the whole project." />
</p>

<p align="center">
  <img src="site/public/diagrams/core.svg" width="860"
       alt="One core with a generated contract around it and ports below; tests, CLI and agent tools reach it first, backend endpoint and native and web UIs are thin shells." />
</p>

The [`core-first`](skills/core-first/SKILL.md) skill for Claude Code walks
through this per flow, with recipes for Swift and Dart. Once a CLI or agent tool
is on the map, `check` also reports what only a screen can do. See
[Surfaces](docs/surfaces.md).

## Documentation

| | |
| --- | --- |
| **Map** | |
| [Mapping an existing app](docs/mapping.md) | from code to a map, step by step |
| [Modeling](docs/modeling.md) | node and edge types, the file layout, writing a model |
| [Scaffold](docs/scaffold.md) | drafting a model from existing code |
| **Check** | |
| [Checking](docs/checking.md) | `validate` vs `check`, the lanes, flags that say "deliberately" |
| [Rules](docs/rules.md) | every rule and why it exists (generated) |
| [Behaviour](docs/behaviour.md) | state, refusal conditions and effects on an aggregate, checked over every reachable state; Quint export |
| **Use** | |
| [Commands](docs/commands.md) | every CLI command, narrowed views, `impact` |
| [MCP](docs/mcp.md) | the server, client setup, its tools |
| **Code** | |
| [Surfaces](docs/surfaces.md) | backends, CLIs and agent tools, the parity lane |
| [Contract](docs/contract.md) | the model as TypeScript, Swift or Dart types, so the compiler holds the code to it |
| [Verify](docs/verify.md) | drift between model and code, contracts across codebases |
| [Examples](examples/) | complete models, each with what `check` says |

The landing page at <https://igoriuz.github.io/eventgraph> has a live viewer.
Working on eventgraph itself: [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT
