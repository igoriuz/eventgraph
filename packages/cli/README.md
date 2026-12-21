# eventgraph-cli

Map how your app works. Find what is missing.

eventgraph keeps a map of your app in your repository: who can do what, what
happens then, and which screen shows the result. This package is the CLI; the
command it installs is `eventgraph`.

- **Map an app**, existing or planned: `scaffold` drafts it from your code, `view` shows it as pages.
- **Find what is missing**: `check` lists every gap with its fix.
- **See what a change affects**: `impact <node>`.
- **Test your business rules**: `check` returns the shortest sequence of actions that breaks one.
- **Keep code and map in step**: `verify`, and `contract` for TypeScript, Swift and Dart types.
- **Give your agent the map**: `agent-setup`.

```
npm install -g eventgraph-cli
eventgraph init --yes
eventgraph scaffold | eventgraph apply -    # only if there is code already
eventgraph check --next 3
```

An agent starting cold runs `npx -y eventgraph-cli guide`: what eventgraph is,
the loop, the vocabulary, and the next command for the directory it is in.

```
eventgraph guide                    what it is and how to work with it, for an agent
eventgraph agent-setup              point a project's CLAUDE.md/AGENTS.md and .mcp.json at eventgraph
eventgraph scaffold                 extract a partial model from source
eventgraph apply                    merge a model from a file or stdin
eventgraph check                    structure and behaviour: what is missing, what breaks?
eventgraph traces <aggregate>       every modelled transition, as a table a test replays
eventgraph quint <aggregate>        the behaviour as a Quint spec for Apalache or TLC
eventgraph contract --lang ts       commands, events and refusal codes as types (ts, swift, dart)
eventgraph verify                   pointers resolve, screens know the rejections, CLI names exist
eventgraph impact <node>            what a change sets off, and who depends on it
eventgraph slice <event>            the swimlane around one event
eventgraph view                     HTML viewer
eventgraph rules                    every rule, and why it exists
```

Full documentation: <https://github.com/igoriuz/eventgraph#readme>

MIT © Igor Kazhdan
