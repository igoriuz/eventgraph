# Surfaces

A `screen` is the outside edge of the system. Its `kind` says which: `screen` (default), `notification`, `widget`, `endpoint`, `consumer`, `job`, `cli` or `tool`.

## Backends

In a backend the edge is an endpoint, a queue consumer or a scheduled worker:

```yaml
orders-api: { type: screen, label: POST /orders, kind: endpoint }
```

Backend kinds are never navigated to, so reachability, entry and dead-end rules skip them. Only `endpoint` answers its caller, so only it counts as feedback; routing an outcome to a `consumer` or `job` leaves `command-no-feedback` firing.

The backend lane switches on once the model declares a backend surface. A headless service with no inbound surface says so in `eventgraph.yaml`:

```yaml
backend: true
```

For several services, declare `platforms: [orders, billing]`: a node implemented in one service but not the other is reported, as for iOS versus Android.

## Surfaces without a UI

`cli` (a command-line subcommand) and `tool` (an agent tool, such as an MCP tool) make the UI, a CLI and an agent equal surfaces over one core. Both answer their caller, so feedback landing there counts, and neither is navigated to. They are not backend surfaces.

Once a `cli` or `tool` offers a command or reads a read-model, the parity lane reports

- `command-ui-only`: a command a screen, widget or notification offers but no `cli`, `tool` or `endpoint` does.
- `read-model-ui-only`: a read-model a person sees but no headless surface reads.

An `endpoint` counts as headless access but does not switch the lane on. Neither does a `cli` or `tool` wired to nothing, which is how `scaffold` leaves them. `ui_only: <reason>` on a command or read-model marks what belongs to the UI for good.
