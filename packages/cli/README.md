# eventgraph-cli

Event modelling you can check. Describe an application's flows as a graph;
eventgraph proves its structure and, within bounds, its behaviour, maps it
across a whole project, and holds one shared core to it before any UI exists.
This package is the CLI; the command it installs is `eventgraph`.

```
npm install -g eventgraph-cli
eventgraph init --yes
eventgraph check --next 3
```

An agent starting cold runs `npx -y eventgraph-cli guide`: what eventgraph is,
the loop, the vocabulary, and the next command for the directory it is in.

Whoever writes the model — agent or human — gets told which relationship is
missing and which sequence of commands breaks an invariant, so the loop becomes
`check --next` → fill one gap → `check` → repeat.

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
