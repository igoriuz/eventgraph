# Concept: the verified spec layer for AI coding agents

Started 2026-12-07. Igor: "lass uns in diese richtung gehen. formale verifikation
wärs absolut." eventgraph has become a tool for agents more than for people; this
concept turns it into the layer that lets an agent's work be *proven*, not
reviewed.

## Goal

An agent writes the model and the code. The tool then answers three questions with
a guarantee instead of a judgement:

1. **Is the model complete?** Every flow has its feedback, its failure path, its
   consumer. *Exists today:* `check` runs its rules over the whole finite model,
   so a clean result is exhaustive, not sampled.
2. **Does the model behave?** No invariant is ever violated, a redelivered policy
   does no harm, no interleaving of two commands loses an update. *New:* needs
   semantics in the model and a model checker.
3. **Does the code match the model?** *Today a heuristic:* `verify` searches the
   source for files and rejection codes. *New:* the contract is generated from the
   model, so the compiler enforces it.

People read the result in the viewer; agents get it through MCP and `check`.

## Where we are

- Structure: 37 rules in six lanes, generated rules page, tested examples.
- Code binding: `src` pointers, `verify` (substring search, "maybe handled in").
- Readers: the page viewer (2026-12-07), MCP tools, CLI.
- Release 3 of [core-concept.md](core-concept.md) ("contract from the model") was
  waiting for a decision; this concept takes it up as R1.

## The three layers of guarantee

### Structure (exists)
No change, except that findings from the new layers land in the same `check`
output, so an agent keeps one loop: `check --next` → fix → `check`.

### Conformance: the contract is generated (R1)
From the model, per target language, generate:
- a closed type per aggregate's commands, events and rejection codes;
- the handler signature per command (input → events or a rejection);
- for every surface that offers a command, a function it must call that forces an
  exhaustive switch over that command's rejections.

The code then fails to compile when a screen ignores a rejection or a handler emits
an event the model does not list. `verify`'s text search becomes the fallback for
languages without a generator. Targets in order: TypeScript, Swift, Dart (the
languages of the trial projects).

### Behaviour: the model gets semantics and a checker (R2)
Today an invariant is a name. For checking, the model needs, per aggregate:
- **state**: a few fields with finite domains (enum, bool, bounded int, set of
  enum);
- **guards**: each invariant as a predicate over state and command input, in a
  small expression language (comparisons, `and`/`or`/`not`, counts, set
  membership; no loops, no calls), so checking stays decidable;
- **effects**: per event, the state change it makes;
- **policies**: already event → command; delivery modes from the flags
  (`idempotent`, `same_transaction`) become the checker's redelivery rules.

Properties checked over all reachable states and interleavings, within bounds:
invariants always hold; every command can succeed from some reachable state (no
dead action); a redelivered event does not change the outcome when the policy is
declared idempotent; lifecycle ends are reachable. A failed property comes back as
a **counterexample trace in model terms** ("Log Set, then End Workout, then Log
Set again: invariant one-active-session violated"), shown in `check`, MCP and the
viewer.

## Alternatives for the checker

| | What | For | Against |
| --- | --- | --- | --- |
| A | Export to TLA+ and run TLC or Apalache | the reference tool, credible "formal" | Java toolchain, TLA+ is foreign to most users |
| B | Export to Quint (TLA+ semantics, programmer syntax) | readable specs, aimed at engineers, uses the TLA+ checkers | younger ecosystem; distribution and API to confirm in the spike |
| C | Export to Alloy | strong on structure and relations | weaker for long temporal sequences |
| D | Own bounded explicit-state checker in TypeScript | no install, counterexamples in model terms for free, fast on small models | "formal" only within bounds; we own its correctness |

**Recommendation:** D as the built-in checker that every user gets, plus B as an
export for users who want the independent, established checker. D keeps the agent
loop fast and dependency-free; B is the answer to "is this really formal". The
spike confirms B's tooling before we promise it.

## Releases

Each stands alone.

1. **R1 Contract generation** (TypeScript first, then Swift, Dart). *Built
   2026-12-07: `eventgraph contract`, all three languages, compile checks in the
   tests; Formox uses the Swift one ([contract.md](contract.md)).* Value without
   R2: model/code drift becomes a compile error. Test on one trial project.
2. **R2 Semantics + bounded checker** on one aggregate first (Formox workout
   session), then the expression language for everyone. Counterexamples in
   `check` output. *Built 2026-12-07: behaviour lane, `traces` replay table,
   Formox session replayed against its core ([behaviour.md](behaviour.md)).*
3. **R3 Quint export** *(built 2026-12-07: `eventgraph quint`; Apalache verifies
   the Formox session; counterexamples in viewer and MCP were already there via
   the finding's trace)* and counterexamples in the viewer and MCP, phrased for
   agents: the trace plus the node to change.
4. **R4 Rebrand and 1.0**: name, logo, site, npm packages (the old names keep a
   deprecation pointer). *Story, site, README, diagrams and docs done 2026-12-10;
   the 1.0 release is open.*

## Decisions

1. R1 language order: TypeScript → Swift → Dart. *Decided 2026-12-07.*
2. Checker: own bounded checker (D) built in, Quint export (B) second. *Recommended; Igor asked which is better, answer pending his ok.*
3. First aggregate for R2: Formox workout session. *Decided 2026-12-07 (Igor: Formox or teeveebuddy, either is fine).*
4. Expression language: own small syntax. *Decided by the R2 spike 2026-12-07
   ([spikes/r2-semantics.md](spikes/r2-semantics.md)).*
5. Name: **keep eventgraph** (decided 2026-12-07); the new direction goes into the tagline, not the name. R4 becomes "1.0 and the new story" without renaming packages. Candidates that were free on npm on 2026-12-07, for the record: `specgraph`, `verigraph`,
   `gapproof`, `provenflow`, `tracespec`, `specloop`, `sealspec`,
   `groundspec`. Taken: proofline, flowspec, flowproof, specward. *Igor.*
6. Wording: say "formally verified" only for what R2/R3 check; until then
   "complete by construction". *Decided 2026-12-07.*

## Assumptions

- Agents write the semantics (state, guards, effects) as readily as the structure,
  since it is the same YAML; people review it in plain language in the viewer.
- Bounded checking (small domains, few instances per aggregate) finds the bugs that
  matter here; the classic small-scope hypothesis.

## Risks

- **Who checks the spec?** A wrong guard is proven just as well as a right one.
  Mitigation: every guard and effect shown in plain words on the node's page, and
  "every command can succeed somewhere" catches over-tight guards.
- **Modelling cost.** If semantics double the model, agents and people stop
  writing it. Measure on the Formox aggregate before generalising.
- **State explosion.** Bounds per aggregate, aggregates checked one at a time,
  policies across aggregates with bounded instances.

## Out of scope

Proving the code itself (Dafny, Lean, Verus). The code is bound to the model by
the compiler (R1); behaviour is proven on the model (R2/R3).
