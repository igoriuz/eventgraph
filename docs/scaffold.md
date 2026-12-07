# Scaffold

Transcribing an existing application by hand is the expensive part, and most of
it is mechanical:

```
eventgraph scaffold --root ../ --context app | eventgraph apply -
```

It reads HTTP route registrations into endpoints, screens and the navigation
between them, and ORM table declarations into candidate aggregates; in TS and JS,
commander subcommands and MCP tool registrations become `cli` and `tool`
surfaces. Screens are
found however the framework declares them: in the file tree, in a `GoRoute`
table, or in a `<Route>` element — and a router names screens without
implementing any, so `src` points at the component's own file. A
route registration binds a handler and a client call does not, which is how a
repository holding both tiers avoids counting every endpoint twice.

Commands, events, policies and invariants are deliberately *not* guessed. Those
are the modelling, and a graph that invented them would look finished while
being wrong — which is worse than one that is obviously partial. What comes out
is a skeleton with `check` pointing at everything still missing.

That includes a subcommand or a tool. `orders place` reads like a command and
`orders list` reads like one too, but only the first changes anything, so both
come out as surfaces and which domain command each offers is left to you. A
`.command()` or `.tool()` call counts only in a file importing commander or the
MCP SDK, since plenty of other libraries have a method by that name. Any
import will do — a type-only one, a `require`, a dynamic `import()` — but not
one in a comment, and a call that is commented out or merely quoted in a
string is not read.

Ids stay put as the code grows. A subcommand registered in one file is
`list-cli`; one registered in several is prefixed with its file name in all
of them (`orders-list-cli`, `remote-list-cli`), and with its directory too
where the file names match (`remote-index-add-cli`), so no file can take an
id over from another. Nesting is not resolved: `remote add` and `tag add` in one
file come out as `add-cli` and `add-cli-2`, in source order, with a note.

## When the module already says it

Some backends write the domain down rather than leaving it to be inferred. A
SpacetimeDB module is the clear case: a reducer *is* a command, the tables it
writes are the aggregates it acts on, and where the module keeps an event log
the inserted row names the event outright. There the scaffold reads the write
model instead of guessing it, and says so.

Two things make the difference between that working and half-working. Effects
are followed through module-local helpers, because a codebase that has been
deduplicated at all has moved its interesting writes out of the reducers — read
only the reducer body and you miss exactly the paths worth factoring out. And
on the client the seam is the subscription: `useTable(tables.encounter)` is a
screen reading a projection and `conn.reducers.logEncounter(…)` is a screen
offering a command, each credited to every screen importing the component it
sits in.

Even here the graph stays partial. Actors, policies, invariants, and which
aggregate an event belongs to are still the modelling — an event row carrying
three foreign keys does not say which one owns it.

Scaffold reads TypeScript, JavaScript, Dart and Prisma schemas. Source in any
other language it recognises by extension — Swift, Kotlin, Python, Go and the
like — is counted and named in the notes (and as `unread` in `--json`) instead
of being passed over, so a model missing half the product is not mistaken for a
product with half the surfaces. That includes `ios/` and `android/`, which are
never read because they are generated wrappers in a Flutter or React Native
project, and for that reason print a file or two there. A tree holding nothing
readable is an error that says which languages it found.

The document goes to stdout and the notes to stderr, so it is worth reading the
middle before piping it: the entry screen, the aggregate names and whether each
table really owns state are all guesses.
