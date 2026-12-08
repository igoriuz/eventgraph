# Commands

```
eventgraph init --yes               scaffold a project, no prompts
eventgraph apply                    merge models from files or stdin; several files are validated together, all or nothing
eventgraph add / connect            write one node or edge
eventgraph migrate                  rewrite older contexts in the compact form
eventgraph scaffold                 extract a partial model from source
eventgraph list / query             read the graph
eventgraph validate                 shape: are types and edges legal?
eventgraph check                    completeness: what is missing?
eventgraph check --next 3           the most pressing gaps, in priority order
eventgraph traces <aggregate>       its checked transitions as a replay table for tests (behaviour)
eventgraph quint <aggregate>        its behaviour as a Quint module for Apalache (behaviour)
eventgraph contract --lang ts       command, event and refusal ids as types (ts, swift, dart); --check in CI
eventgraph verify                   pointers resolve, screens know the rejections, CLI names exist, core read-models are read
eventgraph slice <event>            the swimlane around one event
eventgraph lifecycle <aggregate>    its events, the closing one last
eventgraph impact <node>            what a change sets off, and who depends on it
eventgraph view                     the model as browsable pages
eventgraph rules                    every rule, and why it exists
```

`--json` for machine-readable output on most of them.

## The viewer

`eventgraph view` writes one HTML file and opens it. It draws no picture of the
whole graph, which stops being readable within a few dozen nodes. Instead every
node has a page in plain language:

- a screen: where you come from, what it shows, what you can do there, where it
  leads, and what each of its actions sets off;
- an action: who does it, where, what happens, which shown data it updates,
  where that becomes visible, and what runs automatically after it;
- anything with [behaviour](behaviour.md): its refusal conditions, branches,
  effects or state, in words, so a person can check what the checker proves;
- an event or a read-model: what causes it and where it ends up.

The home page has an app map: the plain screens in columns by how many steps
they are from the entry screen. Findings from `check` appear on the page of
the node they are about. `/` searches; the open page is in the URL, so the back
button and links work.

```
eventgraph view --focus place-order    open on the page of one node
eventgraph view -o model.html --no-open
```

## Who depends on this

`impact <node>` follows what a change sets off — command to event to
read-model, event to policy to command — and also the edges that point the
other way: a screen or policy that `reads` a changed read-model, a command that
`calls` a changed service. So `impact` on a shared read-model or an external API
lists every flow that uses it. A screen reached because it reads something is
where the walk stops; what it offers and where it leads do not change with it.
