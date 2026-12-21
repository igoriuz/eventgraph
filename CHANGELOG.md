# Changelog

How to release: [CLAUDE.md](CLAUDE.md#release).

## Unreleased

- Fixed: `agent-setup` wrote its section into both files when CLAUDE.md only
  imports AGENTS.md (`@AGENTS.md`), so it loaded twice.

## 0.14.1 (2026-12-21): mapping an existing app

- `eventgraph guide` explains how to map an app that already exists, and
  `init` names `scaffold` in its next steps. Docs: `docs/mapping.md`.
- Fixed: `scaffold` read a package named `app` (`apps/app` in a monorepo) as a
  route tree and turned every file in it into a screen.
- README and landing page open with what the tool does, in plain words.

## 0.14.0 (2026-12-20): agent first

- `eventgraph` with no arguments, and `eventgraph guide`, print a primer for an
  agent starting cold: what eventgraph is, the loop, the vocabulary from the
  preset, and the next command for the current directory. `--general` leaves
  out the last part; the site serves that as `llms.txt`.
- `eventgraph agent-setup` keeps a section in the project's CLAUDE.md and/or
  AGENTS.md (CLAUDE.md is created when neither exists) and registers the MCP
  server in `.mcp.json` as `npx -y eventgraph-mcp@<minor>`. Running it again
  moves the pin on; an MCP entry set up differently is left alone.
- `init` runs `agent-setup` unless `--no-agent-setup`. **Changed for anyone
  scripting `init`:** it now writes CLAUDE.md and `.mcp.json` next to `eventgraph/`.
- The MCP server sends the modelling loop as its `instructions`.
- `eventgraph rules <rule-id>` shows one rule, as `eventgraph_rules` already did.
- `init` prints its next steps with the pinned `npx` call, which works without a
  global install.
- New skill `eventgraph` (the tool and the loop); `core-first` keeps the
  architecture. The repository is a Claude Code marketplace with one plugin
  holding both: `/plugin install eventgraph --marketplace igoriuz/eventgraph`.

## 0.13.0 and earlier

Moved here from the handoff on 2026-12-20, unchanged.

What 0.13.0 changes (from the MCP audit, `docs/audits/2026-12-10-mcp.md`):
- **Breaking for MCP clients:** answers are compact JSON; `eventgraph_check` returns
  10 findings by default (`limit: 0` for all), `total` instead of `remaining`,
  hints once per rule in `hints`, shape errors in `shape`, filters `node` and
  `context`; `query`/`impact` return `{ id, type, label }` rows with qualified
  ids (`full: true` for whole nodes), `impact` adds `upstream`; unknown ids,
  empty filter values and unknown contexts are errors.
- **Breaking for the CLI:** `check` runs `validate` first and fails on shape errors;
  `query` refuses unknown nodes, empty filter values and a `path:` without two ids.
- Fixed: `eventgraph_remove_node` removes the edges other contexts hold to the
  node. New MCP tools `eventgraph_rules` and `eventgraph_traces`; tool annotations.

What 0.12.0 fixes and adds: the Quint export types true/false fields as bool; an event's effects apply only to the aggregate that owns it (as docs/behaviour.md says); new refusal condition `input` for refusals the state does not decide (no refusal-never-happens warning for them).

What 0.11.0 adds: `eventgraph quint` exports policies (sync ones inside the action, queued ones as counters with `deliver` actions) and a `stay` step, so Apalache no longer reports an ended lifecycle as a deadlock.

What 0.10.1 fixes: the behaviour check across aggregates linked by policies (a trap per aggregate, group-wide names, one queue per policy and command) and `traces`/`quint` for such aggregates.

What 0.10.0 adds: the six Evemly modelling gaps (docs/concept-modelling-gaps.md): `reads` across aggregates, read-models `calls` services, `apply` with several files, `derived` events, one event ending several aggregates, `job-spans-aggregates`. Breaking: `slice` JSON and the MCP slice tool return `aggregates` (list) instead of `aggregate`.

What 0.9.0 adds: policies across aggregates in the behaviour lane (`reaction-refused`, `idempotency-broken`); an aggregate that has ended is no longer a trap. Only models with `state` on aggregates linked by policies see new findings.

What 0.8.0 adds (additive): `eventgraph quint <aggregate> [-o]`.

What 0.7.0 adds (additive): `eventgraph contract --lang ts|swift|dart [-o] [--check]`.

What 0.6.0 changed for someone on 0.5.x:
- **Breaking for `view`:** the swimlane view is gone with `--slice`, `--type` and
  `--depth`; `view` writes plain-language pages with an app map, `--focus`
  opens one node's page.
- New `behaviour` lane (seven rules, silent until an aggregate declares
  `state`), `eventgraph traces`, `list --json`, traces in `check` output and
  in the finding's `trace` field.
- `rejects` may be a mapping code → condition; every reader takes both forms.
- `command-no-rejection` is satisfied by codes in `rejects`;
  `open-question-blocking` takes `resolved: <answer>`; `validate` refuses
  dotted node ids; ambiguous bare ids in `query`/`impact` are refused instead
  of resolved silently.

What 0.5.0 changed for someone on 0.4.1 (all additive; no verdict changes
unless a read-model pointer carries a `#symbol`):
- `verify`: an unhandled rejection code names up to three "maybe handled in"
  files the caller's source refers to; JSON `contract.issues[].foundElsewhere`.
- `verify`: readers of a read-model whose pointer has a `#symbol` must name
  that symbol in their source or one hop away; new JSON block `reads`
  `{checked, issues[{reader, readModel, symbol}], unsearchable}`, counted in
  `ok`.
- Policy flag `same_transaction: <reason>` silences `policy-not-idempotent`
  and `policy-spans-aggregates`.

What 0.4.0 changed for someone on 0.3.0:
- Node type `service` and edge `calls` (command → service) in the
  event-modeling preset, with the rules `service-call-unhandled` and
  `service-unused` (structure lane, warnings).
- `impact` follows `reads` and `calls` backwards: a changed read-model lists
  the screens and policies reading it, a changed service every command calling
  it. A screen reached that way is a leaf. Totals and risk are higher than on
  0.3.0 for the same model; "Upstream dependents" in the CLI is now
  "Upstream, leading here" and leaves out what is already affected.
- `verify`: screens, notifications and widgets that `offer` a command are held
  to its `rejects` like actors (headless surfaces are not, they pass codes on);
  codes match across spellings (`TOO_FAST`, `tooFast`, `TooFast`,
  `too-fast`); a `cli` surface must name every command it offers.
- JSON of `verify` (CLI `--json` and MCP): `contract.actors` is now
  `contract.callers`, `contract.issues[].actor` is `caller`; new `cli` block
  `{checked, issues[{surface, command, name}], unsearchable}`.

What 0.4.1 changed: `verifyAll` in core decides what fails `verify` for CLI
and MCP alike, and `verify --json` carries `ok`; `verify` warns about source it
could not search also when everything else is clean; `impact --depth` refuses
anything but a positive whole number; `check`, `verify`, `validate` and
`apply` no longer cut their output at 64 KiB when it goes through a pipe
(they exited before the pipe drained).
