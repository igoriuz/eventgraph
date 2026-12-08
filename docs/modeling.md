# Modeling

An eventgraph model describes the flows of an application: who issues which
command, which events it produces, which read-models those update, which screens
show them, which policy reacts, which outside service gets called.

## Why a graph

Event modeling is right about the *shape* of a flow — actor → command → event →
read-model → screen — and wrong about the *storage*. A swimlane board is a
view, not a data structure, which is why it fragments once cross-cutting
concerns show up. Here the graph is the storage and the board is one projection
of it, rebuilt on demand around whatever you ask about.

## Layout

```
eventgraph/
  eventgraph.yaml            name, preset, contexts, platforms
  contexts/<name>/model.yaml nodes and edges for one bounded context
```

Node ids are unique within a context, so a `booking` aggregate and a `booking`
screen can coexist. Commands accept bare ids (`placed`) when unambiguous, or
qualified ones (`app.placed`).

```yaml
context: app
nodes:
  customer:     { type: actor }
  place-order:  { type: command, src: src/orders/place.ts }
  order-placed: { type: event, src: src/orders/place.ts, terminal: nothing reacts yet }
edges:
  issues:   { customer: [place-order] }
  produces: { place-order: [order-placed] }
```

A node is `type`, an optional `label` (derived from the id when absent), an
optional `src` pointing at real code, and then whatever semantic flags apply.
Naming `src` is what makes a node implemented, so there is no separate `status`
line to keep in sync. Edges group by type, then by source.

Edges are first-class and typed, and the preset decides which type may connect
which — a command that "produces" an actor fails validation rather than quietly
producing a nonsense graph.

## Vocabulary

| Node | Is |
| --- | --- |
| `actor` | who acts: a person, or with `headless` a sensor, scheduler or partner system |
| `command` | an intent to change something; may be refused (`rejects`) |
| `event` | what happened; `failure` when it records a refusal |
| `aggregate` | the state a command changes, and its lifecycle |
| `invariant` | a rule a command must uphold |
| `read-model` | what can be shown or queried, built from events |
| `policy` | reacts to an event by issuing a command — how one flow sets off another |
| `screen` | the outside edge: a screen, notification, widget, endpoint, consumer, job, CLI subcommand or agent tool (`kind`) |
| `service` | a system the code calls out to: an API, a payment provider, the OS calendar |
| `decision`, `question` | a choice made on purpose, a question still open |

Edges: actor `issues` command, command `produces` event, event
`projects-to` read-model, event `triggers` policy, policy `invokes` command,
screen or policy `reads` read-model, command or invariant `reads` another
aggregate, read-model `reads` invariant (a filter rule), screen `offers`
command, screen `navigates-to` screen, event `belongs-to` aggregate (one
event may belong to several: a purge that ends them all), command `acts-on`
aggregate, command `enforces` invariant, invariant `guards` aggregate, actor
`sees` screen, command or read-model `calls` service, decision `affects` and
question `blocks` anything. The preset rejects any other combination.

A moment that time decides (capture closed, offer expired) is an event with
`derived: "now > closes_at"` and no producing command. It counts for the
lifecycle and may end it; the behaviour check treats it as a step that can
happen at any time (`time: capture-closed` in a trace). Since nothing emits
it, a policy cannot react to it: a job that runs at that moment issues a
command, and the policy reacts to that command's event.

A node carries semantic flags beside `type`, `label` and `src`, e.g.
`terminal` on an event or `idempotent` on a policy. Most of them tell a rule
that a gap is deliberate; [Checking](checking.md#saying-yes-deliberately) lists
them all.

## Writing a model

Describing an application one `add` at a time takes hundreds of calls, so the
bulk path is a document:

```
eventgraph apply model.yaml         merge it in
eventgraph apply -                  the same, from stdin
eventgraph apply - --dry-run        what would change
eventgraph apply - --replace        replace the named contexts wholesale
```

Several contexts can arrive in one input, separated by `---`, and a context the
input names but the project does not have is created and registered. The merged
result is validated *before* anything is written, so a batch with one bad edge
leaves the project exactly as it was rather than half-applied.

Single edits still work and now reach the whole vocabulary:

```
eventgraph add screen orders-api --set kind=endpoint --src src/api.ts
eventgraph connect orders-api place-order --type offers
```

Edits go through the YAML document tree, so the comments around a change
survive it.

`eventgraph migrate` rewrites contexts written in the older list form (`- id:`
with a `data:` block) into the compact form above.
