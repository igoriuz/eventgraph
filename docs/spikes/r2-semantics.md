# Spike: model semantics and a bounded checker (R2)

Started 2026-12-07, branch `r2-spike`. Concept: [concept-verification.md](../concept-verification.md).

## Question
Can an aggregate's behaviour be written next to the model in a small, decidable
language, and can a built-in checker find real mistakes in it with a trace in
model terms? First aggregate: Formox `workout-session`
(`Packages/FormoxKit/Sources/TrainingCore/WorkoutSession.swift`), checked with
2 exercises × 2 sets.

## Shape under test
```yaml
state:                    # finite domains only
  phase: [none, warm-up, target, logging, resting, finished]
  exercise: 0..1
initial: { phase: none, exercise: 0 }
commands:
  log-set:
    rejects:              # first true condition is the refusal
      NO_ACTIVE_WORKOUT: phase in [none, finished]
      STEP_NOT_ALLOWED: phase != logging
    emits:                # first matching branch
      - when: exercise == 1 and set == 1
        events: [set-logged, session-finished]
      - events: [set-logged]
events:                   # effects, evaluated against the state before the event
  set-logged: { phase: resting, done: done + 1 }
invariants:
  finished-has-sets: phase == finished implies done > 0
```

Expression language (decision 4, spike answer): own, small: integers, enum
literals, field names, `+ -`, `== != < <= > >=`, `in [..]`, `and or not
implies`, `if .. then .. else`. No calls, no loops: every check terminates.

## Properties checked
1. Every invariant holds in every reachable state; else the shortest trace.
2. No effect leaves a field's domain (an out-of-range write is a modelling bug).
3. Every command succeeds from some reachable state (no dead action).
4. Every event is emitted on some path.
5. From every reachable state some lifecycle end is still reachable (no trap).

## Results (2026-12-07)

**It works, and it found real mistakes.** The first draft of the Formox session
(written the way an agent would, from the model and the Swift code) had two
mistakes. The checker found both, each with the shortest sequence:

1. *Out of range:* `begin-session → complete-warm-up → skip-exercise →
   skip-exercise` moves to exercise 2 of 2. Skipping the last exercise must not
   advance.
2. *Invariant broken:* after the fix, the same sequence ends the session as
   **finished with zero sets**. The Swift code handles this case
   (`WorkoutHandlers.swift`: a session without a logged set is *discarded*),
   but the draft didn't. Corrected, the model has the discard branch, and the
   checker reports nothing.

Both are the kind of mistake that reads fine in review: one branch's effect is
right for every exercise but the last.

| Measure | Value |
| --- | --- |
| Model size | 84 lines of YAML for 10 commands, 12 events, 1 invariant (Swift: 266 lines for the session) |
| State space | 34 states, 82 transitions at 2 exercises × 2 sets |
| Check time | milliseconds (whole test file: ~20 ms) |
| Implementation | `packages/core/src/semantics/`: expression language ~170 lines, checker ~200 lines, no dependencies |

Tests (`semantics.test.ts`) seed one mistake per finding kind into the corrected
model and assert the checker reports it: out of range, broken invariant, dead
command, unreachable refusal, unemitted event, trap.

## Answers

- **Decision 4 (expression language): own syntax.** The guards and effects
  needed only comparisons, `in`, `and/or/not/implies`, `+ -` and `if`. A CEL
  subset would add a dependency and a second syntax for no gain.
- **Modelling cost: acceptable.** About a third of the Swift session code, and
  most of it mirrors the `rejects` and `emits` the model already has.

## What it does not show yet

- **The checker proves the model, not the Swift.** The draft matched the code
  only because a person (here: Claude) read the code. Closing that gap is R1
  (generated contract) plus a cheap addition found here: **replay checker traces
  as tests against the real handlers** (model-based testing). Every path the
  checker explores becomes a test that the code reaches the same state and
  emits the same events.
- Left out of the model: swap, replace and postpone (they reorder the exercise
  list; would need a sequence domain), loads and rest times (unbounded values
  that do not affect phase). Commands that only change unmodelled data stay in
  as no-op events so "dead command" still covers them.
- Only one aggregate. Policies across aggregates (redelivery, interleavings)
  are not in the spike.
- A misspelt enum literal (`phase == finshed`) is read as a different literal
  and is silently false. The real format must check every literal against the
  declared domains when the model loads.

## Next

1. Put `state/initial/events/invariants` into the model file format (per
   aggregate) and `rejects/emits` conditions onto the existing command nodes,
   so semantics live in the graph, not a side file.
2. Wire the checker into `check` (a `behaviour` lane) with traces in the output.
3. Trace replay against Formox's Swift handlers as the first conformance test.
