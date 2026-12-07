# Commands

```
eventgraph init --yes               scaffold a project, no prompts
eventgraph apply                    merge a model from a file or stdin
eventgraph add / connect            write one node or edge
eventgraph migrate                  rewrite older contexts in the compact form
eventgraph scaffold                 extract a partial model from source
eventgraph list / query             read the graph
eventgraph validate                 shape: are types and edges legal?
eventgraph check                    completeness: what is missing?
eventgraph check --next 3           the most pressing gaps, in priority order
eventgraph verify                   pointers resolve, screens know the rejections, CLI names exist, core read-models are read
eventgraph slice <event>            the swimlane around one event
eventgraph lifecycle <aggregate>    its events, the closing one last
eventgraph impact <node>            what a change sets off, and who depends on it
eventgraph view                     HTML viewer
eventgraph rules                    every rule, and why it exists
```

`--json` for machine-readable output on most of them.

## Don't render everything

A whole-graph picture stops being readable within a few dozen nodes — the same
failure that kills a growing swimlane board. Ask for a part instead:

```
eventgraph view --slice order-placed        the flow around one event
eventgraph view --focus place-order -d 2    two hops around a node
eventgraph view --type command,event        one lane at a time
```

Every view prints how much of the graph it shows, so a narrowed picture is never
mistaken for the whole one. In the viewer, clicking a node dims everything
outside its neighbourhood; Escape clears it.

## Who depends on this

`impact <node>` follows what a change sets off — command to event to
read-model, event to policy to command — and also the edges that point the
other way: a screen or policy that `reads` a changed read-model, a command that
`calls` a changed service. So `impact` on a shared read-model or an external API
lists every flow that uses it. A screen reached because it reads something is
where the walk stops; what it offers and where it leads do not change with it.
