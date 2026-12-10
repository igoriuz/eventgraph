# Handoff

Last updated: 2026-12-10

The `core-first` skill lives in `skills/core-first` since 2026-11-21 (before: an
unversioned folder in `~/.claude/skills`, now a symlink to this one). It pins the CLI
as `npx -y eventgraph-cli@0.13`; bump that pin with each minor release.

## Open points

### Igor decides

- **Evemly on 0.13 (2026-12-10):** its model has 3 shape errors (`validate`:
  edge-rule-violations on `enforces`/`projects-to`/`reads`) that `check` let
  pass until 0.13; its next session should fix them when it moves to 0.13.

### Claude next

- **Logo (2026-12-10, done):** a near-black sticky note with its corner cut and an
  amber check running along the cut (event modelling + "you can check"). Picked
  by Igor from Gemini concepts (round 2 in
  `~/Private/applogodesigner/work/eventgraph/gemini/`), rebuilt by hand as SVG:
  `site/public/mark.svg` (ink #0f172a), `mark-dark.svg` (ink #e2e8f0, README
  dark mode via `<picture>`), `favicon.svg` (switches with
  prefers-color-scheme); PNG icons rendered from it with rsvg-convert; og.png
  patched (mark swapped, still no source file).
- **Animated hero (2026-12-10):** `hero()` in `site/scripts/build-diagrams.mjs`
  draws `site/public/diagrams/hero.svg`, a 12 s CSS loop (model → check finds
  the gap → fixed → core before the UI), static final frame under
  prefers-reduced-motion. README opens with a 36 px mark + name and the loop;
  the landing page shows it under the install box.

- **The story (2026-12-10):** README and landing page lead with "event modelling
  you can check" and four parts (model, partial formal verification, map, core
  before the UI), each with a diagram from `site/scripts/build-diagrams.mjs`
  (the site build regenerates them; CI fails when a committed SVG in
  `site/public/diagrams/` differs from its script; node colours come from the
  viewer's styles.css, alt text and height from each SVG's desc and viewBox). Social card tagline changed in og.png (patched, no
  source file). Reference docs stripped from 828 to 536 lines. This is most of R4
  in `concept-verification.md`; the 1.0 release itself is still open.

- **New direction (2026-12-07): the verified spec layer for AI agents.** Igor:
  rebrand toward an AI tool, "formale verifikation wärs absolut"; name stays
  eventgraph. Concept: `docs/concept-verification.md`.
  - **R2 built (2026-12-07, unreleased):** `behaviour` lane. Aggregates declare
    `state`/`initial`, commands `rejects` as code → condition and `emits`
    branches, events `effect`, invariants `holds` (or `on_input`). A bounded
    checker (`packages/core/src/semantics/`) walks every reachable state; seven
    rules report broken invariants, out-of-range writes, traps, dead commands,
    unreachable refusals, unemitted events and gaps, with the shortest trace.
    `eventgraph traces <aggregate>` writes the replay table; the viewer says
    conditions and effects in words. Docs: `docs/behaviour.md`.
  - **First real use: Formox** `workout-session` (merged in ~/Private/formox):
    15 commands × 44 states = 660 transitions, all replayed against
    `Core.handle` by `WorkoutSessionModelTests`, green; a seeded mismatch is
    caught (466 of 660 differ).
  - **Evemly friction (2026-12-07, from the Evemly session, report in
    ~/Private/evemly/docs/reviews/2026-12-07-eventgraph-findings.md):** fixed:
    `command-no-rejection` accepts `rejects`, `resolved` takes the answer as a
    string, `validate` refuses dotted node ids, `list --json`. Open, need
    design: an edge for "command/read-model reads another aggregate" (impact
    misses cross-aggregate invariants and access rules); read-models calling a
    service; time-derived state (closed/revealed/expired without an event) in
    lifecycles; one purge ending several aggregates; `policy-spans-aggregates`
    ignores the same span issued directly by a scheduler; `apply` validates per
    file (fragments across contexts need one multi-doc file) and writes new
    nodes in block style.
  - **Released in 0.6.0 (2026-12-07).**
  - **R1 built (2026-12-07, released in 0.7.0):** `eventgraph contract --lang
    ts|swift|dart [-o file] [--check]` (`packages/core/src/codegen/`). Tests
    compile the output with tsc, swiftc and `dart analyze` (the latter two skip
    where the tool is missing, e.g. CI). Formox: `ModelContract.generated.swift`
    + `ModelContractTests` (Rejection equals the model's codes). Docs:
    `docs/contract.md`. 
  - **R3 built (2026-12-08, released in 0.8.0):** `eventgraph quint <aggregate>`
    (`packages/core/src/semantics/quint.ts`). Quint 0.35 via npx and Apalache
    (Java 21) both pass the Formox session and catch the seeded first-draft bug
    with the same 4-step trace. The real-Quint test runs only with
    `EVENTGRAPH_QUINT=1` (needs network). Next: policies across aggregates in
    the checker: built 2026-12-08, released in 0.9.0. Aggregates linked by
    policies are checked in one state space (prefixed fields, invariants may
    read the other aggregate); same_transaction policies run in the step,
    others through a bounded queue (`deliver <policy>` steps); new rules
    `reaction-refused` and `idempotency-broken`; fixture
    `shop-policies.model.yaml`. Also fixed: an aggregate that had ended
    (state equal to an end event's effects) no longer counts as a trap.
    Policies in the Quint export built 2026-12-08 (released in 0.11.0): sync policies
    inside the action, one action per way; queued ones as counter variables and
    `deliver` actions; a `stay` stutter step so an ended lifecycle does not
    deadlock Apalache. A test replays the exported transitions against the
    explorer in every reachable state; Apalache passes the shop fixture and
    finds the seeded ship-unpaid break. Review 2026-12-08 (logic-review +
    maintenance) fixed: a trap per aggregate in a group (ended = own fields as
    an end left them), group-wide names, one queue per policy and command,
    `traces`/`quint` for linked aggregates; check.ts split into explore.ts
    (walking) and check.ts (judging). Filed, not fixed: job-spans-aggregates
    also warns when a person's screen offers the same command; `time:` steps
    run after the end; a refusal inside a same_transaction policy does not roll
    back the outer command; MAX_PENDING=2 drops a third queued emission. Next: the Evemly design questions
    (Igor ok 2026-12-08): concept `docs/concept-modelling-gaps.md`, six
    all six decided 2026-12-08 ("1-6 ja"); all six built
    2026-12-08 (unreleased; `slice` JSON/MCP: `aggregate` became
    `aggregates`). Released in 0.10.0. The Evemly session had ended, so nobody there
    knows yet: its next session should move to 0.10 and drop the workarounds
    (fake sign commands, per-aggregate purge events, scheduler stand-ins) and
    decide on job-spans-aggregates for retention.start-purge and
    payments.handle-stripe-event.

- **Behaviour/export fixes from Evemly (2026-12-08, branch fix-behaviour-export, unmerged,
  unreleased):** Quint types true/false fields as bool; an event owned by another aggregate
  changes nothing on the emitting one (as behaviour.md says) and only its owner's fields in a
  policy group; the refusal condition `input` marks a refusal only the input or the caller
  decides (no refusal-never-happens). Verified on Evemly: quint typecheck + run pass for
  membership, shot and event without hand patches; traces unchanged; marking Evemly's 52
  `"false"` refusals would take check from 136 to 84 warnings (41 of them are input/caller by
  their comments; 11 are unbuilt checks, other members or a failing port). Open: whether
  those 11 deserve their own marker; start-purge's refusals are reported once per aggregate it
  acts on (3x).
- **Docs overhaul (2026-12-07), agreed order: README + docs → examples → code
  audit.** Steps 1 and 2 are merged: the README is down from 678 to ~130 lines
  (hook, quickstart, agent setup, a docs table); the reference moved to
  `docs/` (modeling, commands, checking, surfaces, verify, scaffold, mcp);
  `docs/rules.md` is generated from the rules' `about` texts; `examples/`
  holds shop, notes and payments, each with a `fix.yaml`. Rules page and example
  outputs are regenerated by `pnpm docs:gen` and held by tests
  (`rules-doc.test.ts`, `examples.test.ts`).
  Step 3 done (2026-12-07): all five maintenance findings fixed, one commit each.
  Ambiguous bare ids now fail in query, CLI `impact` and MCP `eventgraph_impact`
  (`lookupId` in projections.ts); hints say `src`; surfaces.ts uses the shared
  lexer in text.ts (a regex literal no longer drops a route); `extractSpacetime`
  split into section functions (scaffold output byte-identical on pkmn, jetphrase,
  teeveebuddy); one BFS in graph.ts. `dead-code-sweep` not run: needs knip.
  The landing page does not link the new docs
  yet; the npm package READMEs still point at the repo README only.
- **verify hints, read-model reads and `same_transaction` (merged 2026-11-17,
  released in 0.5.0).** From the trial feedback, item 1 of the release-3 prep (parity
  scoped to a surface, `unreachable: [CODE]`) skipped on purpose while the
  Formox and teeveebuddy sessions keep testing; ask them before building it.
  What went in:
  - An unhandled code now names, as "maybe handled in", up to 3 files the
    caller's source refers to (path in an import, or a type named after the
    file) that contain it; the throwing side, tests and config are left out.
    JSON: `foundElsewhere` on the contract issue. Whole-repo search was
    rejected: REFUSED alone hits 28 files in teeveebuddy.
  - `verify` holds every reader of a read-model whose pointer has a `#symbol`
    to that symbol, in its own source or one hop away (not the defining file).
    Opt-in on purpose: teeveebuddy's read-models name questions, 160 of 184
    reads would fail an id search. JSON: `reads` block. Formox can opt in
    by adding `#TodaysSession` etc. to its read-model pointers.
  - Policy flag `same_transaction: <reason>` silences
    `policy-not-idempotent` and `policy-spans-aggregates` (Formox's three
    one-write chains).
  - No change in verdict on teeveebuddy, Formox, jetphrase, pkmn (pkmn: 18
    unhandled as before, now with hints).
- **Release 2 of the core concept: two trials**, each run in its own project
  with the handoff and start prompt in `docs/trials/` — `formox.md` (Swift,
  the whole app, done) and `teeveebuddy.md` (Flutter, favourites only, done).
  Both friction summaries are below; together they decide release 3 (contract
  generation) — see "Igor decides".
- **Formox trial done (2026-11-17).** Every Formox command goes through
  `Core.handle`; `AppModel` has no generic `update`; 25 commands are offered
  by the `formox` CLI, 3 are `ui_only` with a reason, the rest are issued by
  timers or policies. Every read-model is a core type the CLI prints. `check`
  reports no findings, `verify` is clean, `make test` green (125 core tests,
  CLI flow script, 32 app tests). Full log: Formox `docs/core-first-friction.md`.
  What it says for release 3:
  - **Boilerplate per command: 8 touch points** (`Command` case, dispatch
    arm, handler, `Event` cases, `Rejection` raw values, CLI subcommand of
    ~10 lines, `rejects`/`src` in the model, a gate comment per offering
    screen). Mechanical, but never the hard part: the cost was in judging
    events and refusals. The twelve workout steps are near-identical. Weak
    case for generating the contract on this trial alone; decide with
    teeveebuddy.
  - **Policies the code does in one write.** The model chains
    `report-pain` → policy → `exclude-exercise`, `session-finished` →
    `apply-progression` → `decide-next-loads`, `finish-after-last-set` →
    `finish-session`; the code is one atomic write each, and the handler
    emits both events. Three times the same shape: worth a rule or a
    modelling convention (a policy whose two commands write the same aggregate
    in the same transaction).
  - **Derived, not written.** `end-block` and the joint-swap policies have no
    write; the state is computed when read. The model cannot say "derived".
  - **`ui_only` commands that still emit events** (`pause-session`,
    `resume-session`): `check` accepts them; their events describe nothing.
  - **`verify` and gates.** Screens are held to every code of what they
    offer, also codes their own gate makes impossible: ~15 gate comments.
    Proposal: `unreachable: [CODE]` per offer. Refusals land in one shared
    handler (`AppModel.send`), which `verify` cannot point at.
  - **Read-model parity is invisible.** The core read-models are used by the
    CLI only; screens still compute from the log (e.g. muscle coverage).
    `verify` checks the `src` exists, not that the screen reads it.
  - **The CLI paid off at once:** it found a pre-existing bug (deleting the
    store failed under "Application Support", a percent-encoded path).
- **Formox second pass (2026-11-18): screens read the core.** Every Formox
  screen now reads core read-models instead of the stored log, and the model
  follows the code (119 → 104 nodes). Full log: Formox
  `docs/core-first-friction.md`, section "Second pass". What it says for
  eventgraph:
  - **`verify` checks no `reads` edge — the largest gap.** A model clean on
    `check` and `verify` had about a dozen wrong or missing `reads` edges
    (session-overview, today, you, progress, warm-up, set-log, mini-routine,
    onboarding, session-summary, block-end). Every one was found by reading
    code. Candidate rule: hold a screen's `src` to the type of each read-model
    it reads, as `verify` already does for CLI subcommand names. The `cli`
    surface has the same gap: its read-model edges are not checked against
    subcommands.
  - **`projects-to` is unchecked against what a fetch reads.** Six edges were
    wrong (`set-logged` → `last-time`/`muscle-coverage`, `mini-routine-done`
    → `week-progress`, missing `session-finished`/`block-started`). A derived
    value (the plan, computed from profile, add-on and block) has no node, so
    every read-model built on it repeats the fan-in by hand.
  - **Every policy collapsed.** All Formox aggregates live in one stored value,
    so each "policy or one handler" call went to one handler; the model now has
    no policies. eventgraph cannot declare one consistency boundary over several
    aggregates, nor conditional or exclusive `produces` (`log-set` finishes
    the session only on the last set).
  - **Things the model cannot say,** each worked around: state derived on read
    (block end; `immortal` as the workaround); a navigation-only action
    (`ui_only` still needs an event, so pause/resume became edges); a screen
    that only collects command parameters fails `screen-empty`; a read-model
    fed by a command's outcome (`workout-summary`), read as a snapshot when a
    screen opens, or applied to a draft (the onboarding picker); a third
    gate-comment case for per-offer unreachable codes.
  - **A domain rule in a screen is invisible to both tools.** The red-flag rule
    sat in the pain check because the contract dropped its input
    (`redFlag: Bool`); only an app test pinned it.
  - **The CLI's JSON is a contract nothing states.** Modelling a mode as one
    Swift enum needed hand-written coding to keep the JSON; synthesized enum
    coding prints `{"_0": …}`.
- **teeveebuddy trial done (2026-11-17).** Favourites go through a pure-Dart
  core (`packages/boxseat_core`: the Drift store moved in, `FavoritesCore.handle`,
  the order behind a key-value port, one policy) with a Dart CLI offering
  `toggle-favorite`, `move-favorite` and four read subcommands; state-stored,
  events are emitted, not kept. No visible change; analyze clean, 2489 app
  tests and 17 package tests green, `verify` clean (718 pointers), the trial's
  own `check` findings closed. Dart recipe: skill `references/dart.md`. Full
  log: teeveebuddy `docs/plans/2026-11-17-core-first-trial.md`. What it says
  for release 3:
  - **The parity lane is unusable for a partial migration.** With one `cli`
    surface, `check` reports 139 `command-ui-only` and 84
    `read-model-ui-only` — every UI node — and the trial's own were found
    only with `check --json | jq` on ids. Wanted: parity scoped to what a
    surface claims, or `check --only <ids>`; the full list stays the backlog.
  - **Composed read-models cannot be partly headless.** `home-channel-row` is
    favourites + recents + now/next; the core answers only the favourites
    part, yet the CLI `reads` the whole node. Recipe advice: split read-models
    by question (`favorite-channels` read by Home, Live, Guide and the CLI).
  - **Codes a caller cannot meet** (again, as in Formox): a `NOT_FAVORITE` on
    `move-favorite` is right for the CLI and impossible from the screen;
    worked around with event-less no-ops. Same fix: `unreachable: [CODE]`.
  - **Handling in a helper file.** `verify` reported `REFUSED` as unhandled on
    the player; it is handled in `record_action.dart`. Fixed by adding the
    file to `src`; the message could suggest exactly that. Formox's shared
    `AppModel.send` is the same shape.
  - **Undeclared reactions and second writers are invisible.** A stream
    subscription was a hidden policy; a backup restore and a playlist delete
    write the favourite order too. Only reading the code found them.
  - **Boilerplate: 6 places per command**, all derivable from the model's ids
    (command class + `id`, CLI `addCommand` + `case`, event class + `id` +
    `toJson`, `switch` arm). Evidence for generating the contract, not the
    handlers.
  - **A command's `src` changes meaning mid-migration** (issuing UI → core
    handler). A convention — command → handler, screen → UI — would make a
    half-migrated model readable.

Released is 0.13.0 (tag `v0.13.0`, 2026-12-10). A release needs the
versions raised in the four `package.json` files (CLI and MCP read theirs at
runtime since 2026-12-10), then a tag `v*`; npm trusted publishing is
set up for all four packages.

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

### Igor decides

- **Viewer redesign (2026-12-07): built.** `eventgraph view` (and the MCP
  `eventgraph_view` tool) now writes prototype B from `docs/viewer-prototype/`:
  a page per node in plain language, an app map of the plain screens on the home
  page, `check` findings on each node's page, search on `/`, the node in the URL
  hash. The swimlane layout (layout.ts, elkjs) is gone, and with it `view --slice`,
  `--type` and `--depth`; `--focus` now opens a node's page. Not released yet.
  Ideas not built: a flow view per event, edge-type filter, open `src` in the
  editor, `view --watch`.
- **Release 3 scope, after both trials.** Recommendation: generate the
  contract only — command and event types with their ids, rejection enums and
  the CLI subcommand names — from the model (Formox: 8 touch points per
  command, teeveebuddy: 6, all mechanical); handlers stay hand-written, the
  judgement was always there. Before it, two small rule changes both trials
  asked for: parity scoped to what a surface claims (or `check --only`), and
  `unreachable: [CODE]` per offer. Smaller: a `verify` hint to add the
  handling file to `src`; a modelling convention for policies written in one
  transaction and for derived state (Formox).
- **jetphrase: 13 `command-buried` warnings** since the rule was enabled in
  the preset on 2026-11-14. Most come from the model: the only `entry` screen
  is `trips.onboarding-welcome`, so every depth is measured through the
  onboarding funnel; marking `learning.dashboard` as `entry` too should clear
  those (untried). What is then left (`register-account`, `sign-in` behind
  five onboarding screens) is intended — accept it with `buried: <reason>` on
  the command.
- **Open findings from `command-unoffered` in other projects** (rule merged
  2026-11-14; counts offers on reachable screens and on endpoints, not on
  notifications or widgets): pkmn-soullink-tracker 4 (`log-failed-encounter`,
  `delete-encounter`, `mark-failed`, `update-nickname` — issued by the
  trainer, offered nowhere). teeveebuddy no longer shows one on 0.4.1
  (2026-11-17); its open findings are in `docs/trials/teeveebuddy.md`.

### Later on purpose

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


## The parity lane (merged 2026-11-14, unreleased)

Surface kinds `cli` and `tool`; lane `parity` (`packages/core/src/rules/parity.ts`)
with `command-ui-only` and `read-model-ui-only`, silenced by `ui_only: <reason>`;
scaffold extractor `headless` (`packages/core/src/scaffold/headless.ts`) reads
commander subcommands and MCP SDK tool registrations as `cli`/`tool` surfaces.
The extractor kept its name on purpose: it finds headless surfaces, and only
the lane collided with the `headless` actor flag.

The lane switches on once a `cli` or `tool` surface offers or reads something,
graph-wide. `validate` rejects a `kind` outside `SURFACE_KINDS` (an error —
`validate` has no warnings). `command-unoffered` counts offers on `cli` and
`tool` like those on endpoints.

Known limits of the extractor, all stated in its header or the README:
same-named nested subcommands in one file are numbered in source order; a
type-only import of commander counts as importing it, deliberately; a name
registered in several files is prefixed with file name and, where those match,
directory, so a prefix only changes when a new file collides with an existing
one on both; `blank` tells a regex literal from a division by what precedes
it, which JSX text can fool within one line.

Why it exists: the "headless core" architecture puts an app's domain logic
behind a command/query interface with UI, CLI, API and agent tools as equal
surfaces. The parity lane makes eventgraph enforce that an agent or test can
reach what the UI can.
