# Modeling

A model describes flows: who issues which command, which events follow, which read-models they update, which screens show them, which policy reacts, which service is called.

## Layout

```
eventgraph/
  eventgraph.yaml            name, preset, contexts, platforms
  contexts/<name>/model.yaml nodes and edges for one bounded context
```

Node ids are unique within a context. Commands accept bare ids (`placed`) when unambiguous, or qualified ones (`app.placed`).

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

A node is `type`, an optional `label` (derived from the id when absent), an optional `src` pointing at real code, and semantic flags. Naming `src` makes a node implemented, so no separate `status` line is needed. Edges group by type, then by source. The preset decides which types an edge may connect.

## Vocabulary

| Node | Is |
| --- | --- |
| `actor` | who acts: a person, or with `headless` a sensor, scheduler or partner system |
| `command` | an intent to change something; may be refused (`rejects`) |
| `event` | what happened; `failure` when it records a refusal |
| `aggregate` | the state a command changes, and its lifecycle |
| `invariant` | a rule a command must uphold |
| `read-model` | what can be shown or queried, built from events |
| `policy` | reacts to an event by issuing a command |
| `screen` | the outside edge: screen, notification, widget, endpoint, consumer, job, CLI subcommand or agent tool (`kind`) |
| `service` | a system the code calls out to: an API, a payment provider, the OS calendar |
| `decision`, `question` | a choice made on purpose, a question still open |

Edges:

| Edge | From to |
| --- | --- |
| `issues` | actor to command |
| `produces` | command to event |
| `projects-to` | event to read-model |
| `triggers` | event to policy |
| `invokes` | policy to command |
| `reads` | screen or policy to read-model; command or invariant to another aggregate; read-model to invariant (a filter rule) |
| `offers` | screen to command |
| `navigates-to` | screen to screen |
| `belongs-to` | event to aggregate (one event may belong to several: a purge that ends them all) |
| `acts-on` | command to aggregate |
| `enforces` | command to invariant |
| `guards` | invariant to aggregate |
| `sees` | actor to screen |
| `calls` | command or read-model to service |
| `affects` | decision to anything |
| `blocks` | question to anything |

The preset rejects any other combination.

A moment that time decides (capture closed, offer expired) is an event with `derived: "now > closes_at"` and no producing command. It counts for the lifecycle and may end it; the behaviour check treats it as a step that can happen at any time (`time: capture-closed` in a trace). Nothing emits it, so a policy cannot react to it: a job that runs at that moment issues a command, and the policy reacts to that command's event.

Flags such as `terminal` or `idempotent` tell a rule that a gap is deliberate; [Checking](checking.md#saying-yes-deliberately) lists them all.

## Writing a model

```
eventgraph apply model.yaml         merge it in
eventgraph apply -                  the same, from stdin
eventgraph apply - --dry-run        what would change
eventgraph apply - --replace        replace the named contexts wholesale
```

Several contexts can arrive in one input, separated by `---`; a context the project does not have is created and registered. The merged result is validated before anything is written, so one bad edge leaves the project untouched.

Single edits:

```
eventgraph add screen orders-api --set kind=endpoint --src src/api.ts
eventgraph connect orders-api place-order --type offers
```

Edits go through the YAML document tree, so comments survive. `eventgraph migrate` rewrites contexts in the older list form (`- id:` with a `data:` block) into the compact form above.
