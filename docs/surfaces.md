# Surfaces

A `screen` is the outside edge of the system, wherever an actor touches it. Its
`kind` says which edge: `screen` (the default), `notification`, `widget`,
`endpoint`, `consumer`, `job`, `cli` or `tool`.

## Backends

The core vocabulary is backend vocabulary to begin with — command, event,
aggregate, invariant and policy all come from there. The only app-shaped node
is `screen`, and a screen is really *the outside edge of the system*: where an
actor touches it and where feedback lands. In a backend that edge is an HTTP
endpoint, a queue consumer or a scheduled worker, so it stays one node type
discriminated by `data.kind`:

```yaml
orders-api: { type: screen, label: POST /orders, kind: endpoint }
```

Backend kinds are never navigated to, so reachability, entry and dead-end rules
skip them. Of the three only `endpoint` answers its caller, so only it counts as
feedback — routing an outcome to a `consumer` or a `job` means nobody sees it,
and `command-no-feedback` still fires.

The lane switches itself on as soon as the model declares a backend surface. A
headless service with no inbound surface at all says so in `eventgraph.yaml`:

```yaml
backend: true
```

Nothing else opts in, so adding the lane cannot start reporting on app models.

For several services, the platform lane doubles as contract-drift detection:
declare `platforms: [orders, billing]` and a node implemented in one service but
not the other reports — the same "information lives between the repositories"
problem as iOS versus Android.

## Surfaces without a UI

An app whose domain sits behind a command and query interface can be driven
by an agent or a test as well as by a person — the UI, a CLI and an agent's
tools are then equal surfaces over the same core. Two more kinds model that
edge: `cli` for a command-line subcommand and `tool` for an agent tool, such
as an MCP tool. Both answer their caller, so feedback landing there counts,
and neither is navigated to. They are not backend surfaces: shipping a CLI
next to an app does not turn on the backend lane.

The promise only holds for what the headless side actually exposes, and the
gap is invisible from either side — the UI works, and the CLI works for
everything it has. Once a `cli` or `tool` offers a command or reads a
read-model, the parity lane reports

- `command-ui-only` — a command a screen, widget or notification offers but no
  `cli`, `tool` or `endpoint` does. No agent or test can issue it without
  clicking.
- `read-model-ui-only` — a read-model a person sees but no headless surface
  reads. An agent can act and never find out what came of it.

An endpoint counts as headless access but does not switch the lane on, so a
plain client-server app never starts reporting. Neither does a `cli` or `tool`
that is wired to nothing, which is how `scaffold` leaves them: a seed script
with two subcommands is not a claim that the app runs without its UI. Some things belong to the UI
for good — a drag to reorder, a chart whose numbers are queried elsewhere —
and `ui_only: <reason>` says so.
