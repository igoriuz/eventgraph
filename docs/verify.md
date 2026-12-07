# Verify

`check` reads the model alone. `verify` holds the model against the code it
points at.

## Drift between graph and code

`src` holds pointers into real source, optionally with a `#symbol` suffix.
`eventgraph verify` checks that those files still exist, so a graph cannot
silently describe code that was renamed away. Nodes marked
`status: implemented` that name no source are reported too.

```
eventgraph verify --root ../          resolve pointers from the repo root
```

## Contracts with an end in each codebase

The same command also checks something no linter can reach from inside one
repository. A command's `rejects` lists the refusals it can answer with; an
actor's `src` says where the caller lives. Put together, the graph
holds both ends of a contract that neither side can see whole:

```yaml
bridge:        { type: actor, src: [bridge-csharp] }
report-party:  { type: command, rejects: [INVALID_PARTY_DATA, RATE_LIMITED] }
```

With an `issues` edge between them, `verify` searches the actor's source for
each code it can be answered with. A code that appears nowhere is reported.

A surface made for a person is a caller too. In an app built around a core, the
person pressing the button has no source; the screen, notification or widget
that `offers` the command is the code that meets the refusal, so its
`src` is searched the same way. A CLI subcommand, an agent tool or
an endpoint passes the code on to its own caller and is not searched. The
failure this catches is mundane and near-invisible: a service gains a rejection,
every test on both sides still passes, and the caller quietly treats the new
code as unknown — dropping the message, or retrying something that will never
succeed.

Matching is a substring search across whatever languages the callers are
written in, and across their spellings: `TOO_FAST`, `tooFast`, `TooFast` and
`too-fast` count as the same code, so a Swift or Kotlin enum case is found. That is the point: a parser per
language is not worth owning to find a constant that is missing entirely. Two honest limits follow. A code
mentioned only in a comment counts as handled, and one assembled at runtime is
not found. It catches the ordinary case, and a false pass is cheaper than a
check nobody runs.

A missing code is often handled after all, just not in the files the model
points at: in a helper the screen calls, or in one shared handler every screen
sends through. So a reported code names, as "maybe handled in", up to three
files the caller's own source refers to — by path in an import, or by a type
named after the file (`AppModel` for `AppModel.swift`) — that contain it.
The side that throws it, tests and configuration are left out. If one of them
is the handler, add it to the caller's `src`; in `--json` the
files are `foundElsewhere` on the issue.

## Subcommands the model claims

The parity lane takes the model's word that a `cli` surface offers a command.
`verify` checks the claim: the command's id has to appear in the surface's own
source, so a subcommand states its name as a literal equal to the id — in
Swift `CommandConfiguration(commandName: "add-expense")`, in commander
`.command('add-expense')`. A name derived from a type name is not found, and
that is the point: the literal is what lets an agent and a reader find the
subcommand from the model.

## Core read-models the screens really read

In an app built around a core, a migration stops halfway without anyone
noticing: the CLI reads the core read-model, the screen still computes the same
answer from raw state, and the model says the screen `reads` it. Name the
core type with a `#symbol` on the read-model's pointer and `verify` holds
every reader to it:

```yaml
todays-session: { type: read-model, src: Sources/Core/ReadModels.swift#TodaysSession }
```

The symbol (the last segment of a dotted one, so `FavoritesCore.favoritesList`
looks for `favoritesList`) must appear as a whole word in the reader's source
or in a file that source refers to, so reading through a repository or a view
model counts. A read-model without a `#symbol` names a question the code
answers under other names and is not checked. In `--json` the result is the
`reads` block `{checked, issues[{reader, readModel, symbol}], unsearchable}`.

## Two codebases, one product

When the same product ships as separate apps, `src` can be keyed by platform,
with the expected set declared in `eventgraph.yaml`:

```yaml
platforms: [ios, android]
```

```yaml
upload-protocol:
  type: command
  src:
    ios: []
    android: [app/src/main/java/protocol/ProtocolUploadWorker.kt]
```

A missing or empty entry is drift. A flat list still means "not
platform-specific", so shared domain nodes never report. This is the one check
no linter or test can perform from inside a single repository, because the
information lives between them.
