# Verify

`check` reads the model alone. `verify` holds the model against the code it points at.

## Drift between graph and code

`src` holds pointers into real source, optionally with a `#symbol` suffix. `verify` reports pointers to files that no longer exist, and nodes marked `status: implemented` that name no source.

```
eventgraph verify --root ../          resolve pointers from the repo root
```

## Refusal codes in the caller

A command's `rejects` lists its refusals; an actor's `src` says where the caller lives.

```yaml
bridge:        { type: actor, src: [bridge-csharp] }
report-party:  { type: command, rejects: [INVALID_PARTY_DATA, RATE_LIMITED] }
```

With an `issues` edge between them, `verify` searches the actor's source for each code and reports any that appears nowhere.

A surface made for a person is a caller too: the screen, notification or widget that `offers` the command is searched through its `src`. A CLI subcommand, an agent tool or an endpoint passes the code on to its own caller and is not searched.

Matching is a substring search in any language, across spellings: `TOO_FAST`, `tooFast`, `TooFast` and `too-fast` are the same code. Limits: a code mentioned only in a comment counts as handled, and one assembled at runtime is not found.

A reported code lists as "maybe handled in" up to three files the caller's source refers to (by path in an import, or by a type named after the file) that contain it. The side that throws it, tests and configuration are left out. If one is the handler, add it to the caller's `src`. In `--json` these are `foundElsewhere` on the issue.

## Subcommands

The parity lane takes the model's word that a `cli` surface offers a command. `verify` checks that the command's id appears in the surface's own source as a literal, e.g. Swift `CommandConfiguration(commandName: "add-expense")` or commander `.command('add-expense')`. A name derived from a type name is not found.

## Core read-models the screens read

Name the core type with a `#symbol` on the read-model's pointer and `verify` holds every reader to it:

```yaml
todays-session: { type: read-model, src: Sources/Core/ReadModels.swift#TodaysSession }
```

The symbol (the last segment of a dotted one: `FavoritesCore.favoritesList` looks for `favoritesList`) must appear as a whole word in the reader's source or in a file that source refers to. A read-model without a `#symbol` is not checked. In `--json` the result is the `reads` block `{checked, issues[{reader, readModel, symbol}], unsearchable}`.

## Two codebases, one product

When one product ships as separate apps, key `src` by platform and declare the set in `eventgraph.yaml`:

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

A missing or empty entry is drift. A flat list means "not platform-specific", so shared domain nodes never report.
