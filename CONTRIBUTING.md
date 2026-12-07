# Contributing

```
pnpm install
pnpm build                         packages reference each other's built types
pnpm test                          the whole suite
pnpm lint                          typecheck every package
pnpm docs:gen                      regenerate docs/rules.md and the example outputs
```

Packages: `core` (graph, rules, projections, verify), `cli`, `mcp`, `viewer`.
Core carries no dependencies beyond `yaml` and `ajv`; the others are thin
adapters over it. `site/` is the landing page; its findings are regenerated
from `site/demo` on every deploy.

A rule's `about` text is its documentation: `eventgraph rules` prints it and
[docs/rules.md](docs/rules.md) is generated from it. The READMEs in
[examples/](examples/) show real CLI output the same way. A test fails while
either is out of date.

Design notes live beside the user docs: [docs/HANDOFF.md](docs/HANDOFF.md) for
the current state and open points, [docs/core-concept.md](docs/core-concept.md)
for the headless-core concept, [docs/trials/](docs/trials/) for the trial runs.
