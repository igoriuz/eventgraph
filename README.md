<p align="center">
  <a href="https://igoriuz.github.io/eventgraph">
    <img src="site/public/og.png" width="680"
         alt="eventgraph — Find the gaps a review cannot see." />
  </a>
</p>

Model an application as a queryable graph instead of a diagram nobody
maintains — and let it tell you what is missing.

You describe the flows of an app: who issues which command, which events it
produces, which read-models those update, which screens show them, which policy
reacts, which outside service gets called. eventgraph checks that description
for the gaps a review does not see, because every file looks fine on its own:

```yaml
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

## What it is for

- **Find gaps before they are code.** `check` asks which relationship is
  missing: an event nothing consumes, a command whose outcome nobody sees, a
  screen no path reaches, a policy that is not idempotent.
- **Prove the behaviour.** Give an aggregate its state, refusal conditions and
  effects, and `check` walks every reachable state: an invariant that some
  sequence of allowed commands breaks comes back with that sequence.
  `traces` turns the same walk into a table a test replays against the real
  code. See [Behaviour](docs/behaviour.md).
- **See what a change reaches.** `impact <node>` lists every flow a change sets
  off and everything that reads or calls what it changes.
- **Keep model and code together.** `verify` checks that the model's pointers
  into the code resolve and that every caller handles each refusal it can get.
  `scaffold` drafts a model from existing code.
- **Plan an app around a headless core.** UI, CLI and agent tools as equal
  surfaces over one core; the parity lane reports anything only the UI reaches.

Built for agents as much as for people: `check` asks *which relationship is
missing* rather than *does this look right*, a question with an answer. So the
loop needs no taste and no screenshot.

## Quickstart

```bash
npx eventgraph-cli init --yes      # eventgraph/ with one empty context
npx eventgraph-cli check --next 3  # the gaps worth closing first
```

An empty model is not a finished one, so `check` starts by asking for an actor
and an aggregate. Write the first flow as a document and merge it:

```bash
npx eventgraph-cli apply model.yaml   # validated before anything is written
npx eventgraph-cli check --next 3     # fill one gap, run again, repeat
```

Then point nodes at their code with `src`, and let `verify` keep the two
together. [`examples/`](examples/) has complete models to start from.

Install the CLI with `npm install -g eventgraph-cli` to drop the `npx`.

## Give it to your agent

```bash
npm install -g eventgraph-mcp
claude mcp add eventgraph -- eventgraph-mcp
```

The server finds the project by walking up from where it starts, so register it
per repository. Other clients take the same stdio command; see
[docs/mcp.md](docs/mcp.md).

For building an app around a headless core with eventgraph as its map, there is
a Claude Code skill in [`skills/core-first`](skills/core-first/SKILL.md): the
loop per flow (model, impact, check, core, shells, test, verify) with recipes for
Swift and Dart. Symlink or copy the folder into `~/.claude/skills/`.

## Documentation

| | |
| --- | --- |
| [Modeling](docs/modeling.md) | node and edge types, the file layout, writing a model |
| [Commands](docs/commands.md) | every CLI command, narrowed views, `impact` |
| [Checking](docs/checking.md) | `validate` vs `check`, the lanes, flags that say "deliberately" |
| [Rules](docs/rules.md) | every rule and why it exists (generated) |
| [Surfaces](docs/surfaces.md) | backends, CLIs and agent tools, the parity lane |
| [Behaviour](docs/behaviour.md) | state, refusal conditions and effects on an aggregate, checked over every reachable state |
| [Contract](docs/contract.md) | the model as TypeScript, Swift or Dart types, so the compiler holds the code to it |
| [Verify](docs/verify.md) | drift between model and code, contracts across codebases |
| [Scaffold](docs/scaffold.md) | drafting a model from existing code |
| [MCP](docs/mcp.md) | the server, client setup, its tools |
| [Examples](examples/) | complete models, each with what `check` says |

The landing page at <https://igoriuz.github.io/eventgraph> has a live viewer.
Working on eventgraph itself: [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT
