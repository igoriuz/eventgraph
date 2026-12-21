# Handoff

Last updated: 2026-12-21

How to work in this repo, and how to release: [CLAUDE.md](../CLAUDE.md).
Released versions: [CHANGELOG.md](../CHANGELOG.md). Trials, past decisions and
the work log up to 0.13: [history.md](history.md).

Released is 0.14.1 (2026-12-21): the guide explains mapping an existing app,
`scaffold` fix for packages named `app`. Before it 0.14.0 (2026-12-20): agent first. `eventgraph guide`, `agent-setup`
(also run by `init`), MCP instructions, the `eventgraph` skill and a Claude Code
plugin with both skills. On this machine the plugin replaced the
`~/.claude/skills/core-first` symlink.

## Open points

### Igor decides

- **From the trials, never built** (details in history.md): `unreachable:
  [CODE]` per offer (codes a caller's own gate makes impossible; Formox ~15 gate
  comments, teeveebuddy `NOT_FAVORITE`), and parity scoped to what a surface
  claims or `check --only <ids>` (teeveebuddy: 223 parity findings for one
  migrated flow). Both wait for a project that asks again.
- **The 1.0 release** (rest of R4 in `concept-verification.md`): the story and
  docs are done; what 1.0 promises is not decided.

### Claude next, in other projects

- **`agent-setup` has run in all five projects (2026-12-21, 0.14):** Evemly, Taime,
  Kochwoche, Formox, Boxseat. Found on the way with 0.14: Formox `verify` reports
  8 refusals no screen names; Boxseat `check` has 1 error
  (`recording-index-write-failed` reaches nobody); Evemly still pins 0.12 in
  `package.json` and `eventgraph/quint.sh`, its model has no errors on 0.14.
- **Evemly:** do not run `agent-setup` again before the `@AGENTS.md` fix is
  released, it would write the section a second time into CLAUDE.md.
- **Evemly** can drop the 0.10 workarounds (fake sign commands, per-aggregate
  purge events, scheduler stand-ins) and decide on `job-spans-aggregates` for
  `retention.start-purge` and `payments.handle-stripe-event`.
- **jetphrase:** 13 `command-buried` warnings; marking `learning.dashboard`
  `entry` should clear most (untried). **pkmn-soullink-tracker:** 4
  `command-unoffered`.

### Later on purpose

- From the mapping trial (2026-12-21, feedback-portal): `scaffold` does not read
  tables from `.sql` migrations, and endpoint ids are poor when routes are
  registered under a prefix (`root-endpoint-2`). The guide says to rename and add.

- Filed in the review of 2026-12-08, not fixed: `job-spans-aggregates` also
  warns when a person's screen offers the same command; `time:` steps run after
  the end; a refusal inside a `same_transaction` policy does not roll back the
  outer command; `MAX_PENDING=2` drops a third queued emission.

- `derived: <reason>` on commands/policies (Formox `end-block`, joint swaps):
  no rule today asks for a write, so the flag would change nothing `check`
  says; model as is until a rule needs it.
- A rule against `ui_only` commands producing events: wrong, `ui_only` means
  "no headless surface needed", not "no state change" (a drag to reorder
  writes). Formox's `pause-session`/`resume-session` events are a model fix
  there.
- Maintenance from the 2026-11-17 pass: the CLI verify printer touches four
  places per check (clean line, issues, unsearchable, summary), one table per
  check would end that; the hint search in `contract.ts` could be its own
  file; two whole-word matchers (`refersTo`, `namesSymbol`); `verify`
  walks the source tree twice when both new checks need it.

- Inferring `issues`/`sees` when exactly one non-headless actor exists
  (Formox trial: 22 + 19 edges of boilerplate). Not built: it saves typing
  only, and implicit edges make the model say less than it reads.
- `command-no-feedback` counts as satisfied when only an agent tool reads the
  outcome, even if a human issued the command. Left as is until a real model
  gets it wrong.
- Generating the core contract (command types, rejection codes, stubs) from the
  model. Changes what the product is; only after the parity lane and scaffold
  have proven themselves on a real project.
- Scaling features for large projects, by expected value: `check --baseline`;
  `check --since <git-ref>` and graph diff (same finding comparison as
  baseline); reverse drift (scaffold vs. model as a check); `check --context`
  and cross-context rules; more scaffold sources (Kotlin/Ktor, Swift, Godot)
  per concrete project only.
- Maintenance, not bugs: the list of languages scaffold reads exists as
  `SOURCE_EXT` in core, as the `READ` string in the CLI, in an MCP tool
  description and in the README (export one list from core); surface-kind
  properties are spread over five lists plus a hardcoded `'cli' || 'tool'`
  (one table per kind); `scaffold()` in `scaffold/index.ts` repeats one block
  per extractor; `presetsDir` is written once in the CLI and once in MCP;
  `extractSpacetime` (CCN 40) and three other extractors are over the
  complexity limit.
- From the review of 2026-11-14, left as they are: the MCP server exits at
  startup on a model file that does not parse, so such a file cannot be
  repaired through it; `command-buried` still reports a command four screens
  deep that a `cli` also offers; apply stages its files and moves them into
  place, which narrows a failed write to one context but is not a transaction
  across several; a CLI and an MCP server writing at the same moment are
  unguarded.
