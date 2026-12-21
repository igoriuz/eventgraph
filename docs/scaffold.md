# Scaffold

Drafts a partial model from existing code:

```
eventgraph scaffold --root ../ --context app | eventgraph apply -
```

The document goes to stdout, notes to stderr. Read it before piping: the entry screen, the aggregate names and whether each table owns state are guesses.

## What it reads

- HTTP route registrations: endpoints, screens and the navigation between them.
- ORM table declarations and `CREATE TABLE` inside the languages below: candidate aggregates. `.sql` files are not read.
- TS and JS: commander subcommands and MCP tool registrations become `cli` and `tool` surfaces.
- Screens, wherever the framework declares them: the file tree, a `GoRoute` table, a `<Route>` element. `src` points at the component's own file.
- A route registration binds a handler and a client call does not, so a repository holding both tiers does not count endpoints twice.

Commands, events, policies and invariants are not guessed. `check` points at what is missing.

A subcommand or tool comes out as a surface only; which domain command it offers is left to you. A `.command()` or `.tool()` call counts only in a file importing commander or the MCP SDK (any import form, but not one in a comment); commented-out or quoted calls are not read.

Ids: a subcommand registered in one file is `list-cli`. One registered in several files is prefixed with its file name in all of them (`orders-list-cli`, `remote-list-cli`), and with its directory where file names match (`remote-index-add-cli`). Nesting is not resolved: `remote add` and `tag add` in one file come out as `add-cli` and `add-cli-2`, in source order, with a note.

## SpacetimeDB

For a SpacetimeDB module the scaffold reads the write model: a reducer is a command, the tables it writes are the aggregates it acts on, and an event-log insert names the event. Effects are followed through module-local helpers. On the client, `useTable(tables.encounter)` is a screen reading a projection and `conn.reducers.logEncounter(…)` a screen offering a command, credited to every screen importing the component. Actors, policies, invariants and event ownership are still yours.

## Languages

Reads TypeScript, JavaScript, Dart and Prisma schemas. Other recognised source (Swift, Kotlin, Python, Go and the like) is counted and named in the notes (`unread` in `--json`). `ios/` and `android/` in a Flutter or React Native project are never read. A tree with nothing readable is an error that names the languages found.
