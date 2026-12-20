# eventgraph

Event modelling you can check: a TypeScript monorepo (core, CLI, MCP server,
viewer) that keeps an application's flows as a YAML graph and checks it. What
the tool itself tells an agent: `node packages/cli/dist/index.js guide` (source:
`packages/core/src/guide.ts`).

## Start here

- Open points: [docs/HANDOFF.md](docs/HANDOFF.md). Released versions:
  [CHANGELOG.md](CHANGELOG.md). Trials and past decisions: [docs/history.md](docs/history.md).
- `pnpm install && pnpm build` before anything else: packages reference each
  other's built types, and the MCP server tests run `dist/`.

## Layout

```
packages/core     graph, parser, rules (src/rules), behaviour checker (src/semantics), codegen, scaffold, guide.ts
packages/cli      commander; one file per command in src/commands
packages/mcp      stdio server; tools in src/tools (read, write, meta)
packages/viewer   the HTML pages of `eventgraph view`
presets/          node and edge types, edge rules, the rule list (event-modeling.yaml)
skills/           eventgraph + core-first, shipped as the Claude Code plugin in .claude-plugin/
site/             landing page (Astro); its build regenerates the demo, diagrams and llms.txt from the CLI
examples/         complete models with the real `check` output
```

## Done means

`pnpm build`, `pnpm lint` and `pnpm test` green. After changing a rule's `about`
text or an example: `pnpm docs:gen` (a test fails while they are stale). After
touching `site/scripts/build-diagrams.mjs`: `pnpm build` and commit the SVGs
(CI fails on a stale one).

## Conventions

- Generated, never edited by hand: `docs/rules.md`, the outputs in
  `examples/*/README.md`, `site/public/diagrams/`, `site/public/llms.txt`,
  `site/public/demo.html`.
- A rule's `about` text is its documentation; its hint must name the fix.
- CLI tests go through `cli-runner.ts` (tsx, no network); MCP tests that care
  about the input schema go through stdio (`server.test.ts`).
- A new CLI command goes into `docs/commands.md` and `packages/cli/README.md`;
  a new MCP tool into the table in `docs/mcp.md` and `packages/mcp/README.md`.
- Output an agent parses (`--json`, MCP answers) is an interface: a change to it
  is called out as breaking in the CHANGELOG.

## Release

1. Raise the version in `packages/{core,cli,mcp,viewer}/package.json` and
   `.claude-plugin/plugin.json`. On a new minor, move every
   `eventgraph-cli@X.Y` / `eventgraph-mcp@X.Y` pin in `skills/` with it.
   `release.test.ts` fails while any of them disagree.
2. Add the CHANGELOG entry.
3. Merge to `main`, push, then `git tag vX.Y.Z && git push origin vX.Y.Z`.
   `.github/workflows/release.yml` builds, tests, publishes every package whose
   version is not on npm yet (trusted publishing, no token) and writes the
   GitHub release. Pushing `main` redeploys the site.
4. Projects that use eventgraph move to the new minor with `agent-setup`.
