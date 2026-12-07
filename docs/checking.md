# Checking

`validate` asks whether the graph has a legal *shape*: known node types, a
known `kind` on every surface, known
edge types, edges connecting the types the preset allows.

`check` asks whether it is *complete* — a different question, and the one that
finds real problems. Completeness rules only make sense once a preset fixes the
vocabulary ("this event has no consumer" means nothing without a definition of
event), so they are opt-in per preset via a `rules:` key. A preset without one
keeps shape-only validation.


## Lanes

Rules run in seven lanes, reported in this order; `check --lane <lane>` narrows to
one. Every rule, with why it exists, is in [Rules](rules.md).

| Lane | Asks | Runs |
| --- | --- | --- |
| `bootstrap` | is there anything to check yet: nodes, an actor, an aggregate? | always |
| `structure` | does every node have both halves: an event a consumer, a command an effect, a service call a failure path? | always |
| `ux` | can each actor reach, issue and see the outcome of what they need? Structural only: nothing about visual design, copy or layout | always |
| `backend` | idempotent policies, stated consistency, endpoints with a named caller | once the model declares a backend surface ([Surfaces](surfaces.md#backends)) |
| `behaviour` | can any sequence of allowed commands break an invariant, leave a field's range, or trap an aggregate? Checked over every reachable state | once an aggregate declares `state` ([Behaviour](behaviour.md)) |
| `parity` | can a CLI or agent tool reach everything the UI does? | once a `cli` or `tool` offers or reads something ([Surfaces](surfaces.md#surfaces-without-a-ui)) |
| `platform` | is every node implemented on every declared platform? | once `eventgraph.yaml` declares `platforms` ([Verify](verify.md#two-codebases-one-product)) |

`check --next 3` hands out the most pressing findings: lane first (with no
actor, every other rule is guessing), then errors before warnings, then the
better-connected node, since a gap in something twenty nodes depend on is worth
more than one in a leaf.

## Saying "yes, deliberately"

A rule that cannot be told it is wrong becomes noise. These flags sit on the
node beside `type`, and each one that silences a finding demands a reason:

| Flag | On | Means |
| --- | --- | --- |
| `terminal: <reason>` | event | nothing reacts, deliberately |
| `ends_lifecycle` | event | closes an aggregate — orthogonal to `terminal`, since a closing event is often still displayed |
| `transient: <reason>` | event | no aggregate owns it because no state survives it, e.g. a generated file |
| `immortal` | aggregate | genuinely never ends |
| `detail` | screen | a lightbox; having no action and no way onward is the point |
| `kind` | screen | which surface this is; only `screen` is navigated to |
| `ui_only: <reason>` | command, read-model | belongs to the UI on purpose, so no CLI, tool or endpoint needs to reach it |
| `public: <reason>` | screen | an endpoint deliberately callable without a named caller |
| `triggered_by` | command | issued by a scheduler or by a screen appearing |
| `buried: <reason>` | command | more than three navigations deep on purpose, e.g. behind an onboarding funnel |
| `external: <reason>` | command | hands off to a system surface, so no outcome is observable |
| `failure` | event | records a refusal rather than a success |
| `idempotent` | policy | safe to run twice, as at-least-once delivery requires |
| `same_transaction: <reason>` | policy | the code runs it inside the write of the triggering command, so it is never redelivered and its writes are atomic with that one |
| `consistency` | read-model | `immediate` or `eventual` — whether a reader sees its own write |
| `entry` | screen | where the app opens; reachability is measured from here |
| `headless` | actor | a sensor, scheduler or partner system — nothing to look at, so feedback rules do not apply |
| `retried: <reason>` | actor, command | the sender repeats until it lands, so a refusal is not lost |
| `subscribable: false` | aggregate | the store refuses readers outright, so nothing written here can ever be displayed |
| `rejects: [CODE, …]` | command | the refusals it can answer with; `verify` holds callers to them |

## Actors that cannot look

`command-no-feedback` asks whether the actor who issued a command can see what
became of it. That is a real defect for a person and a category error for a
device: a bridge reading emulator RAM has no screen, so measuring it against
one reports every command it issues and tells you nothing.

Marking the actor `headless` exempts it and asks the question that does apply
instead. A refusal a sensor cannot see is data that silently never arrives, so
`headless-rejection-lost` reports any command it issues that an invariant may
reject, unless either

- the sender retries — `retried` on the actor or the command, or
- a `decision` points at the command with `affects`, owning the loss on
  purpose.

The second is the common answer, because dropping is often correct: retrying a
domain rejection would never succeed. What the flag buys is that the trade-off
is written down where the next reader will find it, rather than implied by a
rule that stayed quiet.

## State nothing may read

`event-no-consumer` says nobody reads this yet. `unreadable-state` says nobody
*can*, because the store refuses readers: a table declared without a public
flag, a collection with no read rule, a private field.

The difference matters because the first is a gap someone closes by writing a
subscription and the second cannot be closed from the reading side at all. Both
halves get built and both work — the writer writes, the display renders — and
the display stays empty forever. Nothing in either file is wrong, which is why
this survives review.

`subscribable: false` on an aggregate turns that into a finding on every
non-terminal event written there. The SpacetimeDB scaffold sets it from the
table declaration, since visibility there is a keyword rather than a guess.

## Systems the core calls

A `service` is a system the code calls out to: an HTTP API, a payment
provider, the OS calendar. A command `calls` it:

```yaml
nodes:
  rates-api:     { type: service, label: Exchange-rate API }
  fetch-rates:   { type: command, rejects: [RATES_UNAVAILABLE] }
edges:
  calls: { fetch-rates: [rates-api] }
```

Calling out is where a flow most often fails without anyone having modelled
it, so `service-call-unhandled` asks every calling command for a failure path:
an event with `failure`, codes in `rejects`, or a decision that `affects` it
and accepts the loss. A policy reaches a service through the command it
invokes. Because `impact` follows `calls` backwards, `impact rates-api` lists
every flow that depends on the API.

`external: <reason>` on a command is something else: the command hands off to
a system surface and has no observable outcome at all.
