# Checking

`validate` asks whether the graph has a legal shape: known node, edge and `kind` types, edges between types the preset allows.

`check` asks whether it is complete. It runs `validate` first and reports its errors as `✗ shape` (JSON: `shape`); a model with shape errors is never ok. Completeness rules need a preset that fixes the vocabulary, so they are opt-in per preset via a `rules:` key. A preset without one keeps shape-only validation.

## Lanes

Rules run in seven lanes, reported in this order; `check --lane <lane>` narrows to one. Every rule is in [Rules](rules.md).

| Lane | Asks | Runs |
| --- | --- | --- |
| `bootstrap` | is there anything to check yet: nodes, an actor, an aggregate? | always |
| `structure` | does every node have both halves: an event a consumer, a command an effect, a service call a failure path? | always |
| `ux` | can each actor reach, issue and see the outcome of what they need? Structural only: nothing about visual design, copy or layout | always |
| `backend` | idempotent policies, stated consistency, endpoints with a named caller | once the model declares a backend surface ([Surfaces](surfaces.md#backends)) |
| `behaviour` | can any sequence of allowed commands break an invariant, leave a field's range, or trap an aggregate? | once an aggregate declares `state` ([Behaviour](behaviour.md)) |
| `parity` | can a CLI or agent tool reach everything the UI does? | once a `cli` or `tool` offers or reads something ([Surfaces](surfaces.md#surfaces-without-a-ui)) |
| `platform` | is every node implemented on every declared platform? | once `eventgraph.yaml` declares `platforms` ([Verify](verify.md#two-codebases-one-product)) |

`check --next 3` hands out the most pressing findings: lane first, then errors before warnings, then the better-connected node.

## Saying "yes, deliberately"

These flags sit on the node beside `type`. Each one that silences a finding demands a reason.

| Flag | On | Means |
| --- | --- | --- |
| `terminal: <reason>` | event | nothing reacts, deliberately |
| `ends_lifecycle` | event | closes an aggregate; independent of `terminal` |
| `transient: <reason>` | event | no aggregate owns it because no state survives it, e.g. a generated file |
| `immortal` | aggregate | genuinely never ends |
| `detail` | screen | a lightbox; having no action and no way onward is the point |
| `kind` | screen | which surface this is; only `screen` is navigated to |
| `ui_only: <reason>` | command, read-model | belongs to the UI on purpose, so no CLI, tool or endpoint needs to reach it |
| `public: <reason>` | screen | an endpoint deliberately callable without a named caller |
| `triggered_by` | command | issued by a scheduler or by a screen appearing |
| `buried: <reason>` | command | more than three navigations deep on purpose |
| `external: <reason>` | command | hands off to a system surface, so no outcome is observable |
| `failure` | event | records a refusal rather than a success |
| `idempotent` | policy | safe to run twice, as at-least-once delivery requires |
| `same_transaction: <reason>` | policy | runs inside the write of the triggering command, so it is never redelivered and is atomic with it |
| `consistency` | read-model | `immediate` or `eventual`: whether a reader sees its own write |
| `entry` | screen | where the app opens; reachability is measured from here |
| `headless` | actor | a sensor, scheduler or partner system; feedback rules do not apply |
| `retried: <reason>` | actor, command | the sender repeats until it lands, so a refusal is not lost |
| `subscribable: false` | aggregate | the store refuses readers, so nothing written here can be displayed |
| `rejects: [CODE, …]` | command | the refusals it can answer with; `verify` holds callers to them |

## Headless actors

`command-no-feedback` asks whether the issuing actor can see the outcome. Mark a device or sensor `headless` to exempt it. `headless-rejection-lost` then reports any command it issues that an invariant may reject, unless

- the sender retries (`retried` on the actor or the command), or
- a `decision` points at the command with `affects`, owning the loss on purpose.

## State nothing may read

`event-no-consumer` means nobody reads the event yet. `unreadable-state` means nobody can, because the store refuses readers (a private table, a collection with no read rule). `subscribable: false` on an aggregate reports every non-terminal event written there. The SpacetimeDB scaffold sets it from the table declaration.

## Services

A command `calls` a `service`:

```yaml
nodes:
  rates-api:     { type: service, label: Exchange-rate API }
  fetch-rates:   { type: command, rejects: [RATES_UNAVAILABLE] }
edges:
  calls: { fetch-rates: [rates-api] }
```

`service-call-unhandled` asks every calling command for a failure path: an event with `failure`, codes in `rejects`, or a decision that `affects` it and accepts the loss. A policy reaches a service through the command it invokes. `impact rates-api` lists every flow that depends on the API.

`external` on a command is different: it hands off to a system surface and has no observable outcome.
