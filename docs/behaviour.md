# Behaviour

Structure says *what is connected*: this command produces that event. Behaviour
says *what happens*: when the command refuses, which event it emits in which
state, and what the event changes. With both in the model, `check` walks every
state an aggregate can reach and proves, within the declared ranges, that

- no sequence of allowed commands breaks an invariant,
- no event sets a field outside its declared values,
- the aggregate can always still end,
- every command can succeed somewhere, every refusal can happen, every event
  can be emitted.

A broken property comes back with the **shortest sequence of commands** that
breaks it, in the model's own words.

## Opting in

Behaviour is per aggregate. Give it `state` and `initial`; from then on
everything acting on it says what it does. An aggregate without `state` is not
touched, so a model opts in one aggregate at a time.

```yaml
nodes:
  workout-session:
    type: aggregate
    state:                          # every field has a finite set of values
      phase: [none, warm-up, target, logging, resting, finished]
      exercise: 0..1                # an integer range
      done: 0..4
    initial: { phase: none, exercise: 0, done: 0 }

  finished-has-sets:
    type: invariant                 # guards workout-session
    holds: phase == finished implies done > 0

  log-set:
    type: command                   # acts-on workout-session
    rejects:                        # code: when it is the answer; first match wins
      NO_ACTIVE_WORKOUT: phase in [none, finished]
      STEP_NOT_ALLOWED: phase != logging
    emits:                          # first branch whose condition holds
      - when: exercise == 1 and done == 3
        events: [set-logged, session-finished]
      - events: [set-logged]

  set-logged:
    type: event                     # belongs-to workout-session
    effect: { phase: resting, done: done + 1 }
  session-finished:
    type: event
    ends_lifecycle: true
    effect: { phase: finished }
```

What each node type carries:

| Node | Key | Means |
| --- | --- | --- |
| aggregate | `state` | field → list of values, or `"min..max"` |
| aggregate | `initial` | the value of every field before the first command |
| command (`acts-on`) | `rejects` | refusal code → condition, checked in order; `input` for one only the input or the caller decides |
| command (`acts-on`) | `emits` | branches `{ when, events }`; may be left out when the command produces exactly one event of the aggregate |
| event (`belongs-to`) | `effect` | field → new value, computed from the state before the event; `{}` when it changes nothing modelled |
| invariant (`guards`) | `holds` | condition true in every reachable state |
| invariant (`guards`) | `on_input: <reason>` | the rule is about a command's input (a load above zero), so it lives in that command's `rejects`, not in the state |

Events a command emits that belong to another aggregate (a "next loads decided"
in the training log) are allowed in `emits` and change nothing here, even where
the two aggregates share a field name. When policies link the two aggregates
(see [Policies and several aggregates](#policies-and-several-aggregates)), the
event's `effect` changes its owner's fields. Events with
`ends_lifecycle` are the ends the aggregate must always still reach, unless it
is `immortal`.

## Conditions

A small language with nothing that can loop, so every check terminates:

| | |
| --- | --- |
| values | numbers, the values listed in `state`, field names, `true`, `false` |
| arithmetic | `done + 1`, `done - 1` (spaces around the minus: `warm-up` is one value) |
| comparison | `== != < <= > >=`, `phase in [none, finished]` |
| logic | `and or not implies`, parentheses |
| choice | `if set == 1 then 0 else set + 1` |

A name that is neither a field nor one of their values is reported, so a
misspelt `finshed` cannot quietly make a condition false.

### Refusals the state does not decide

Some refusals depend only on what the command carries or on who sends it: a
join token of no event, a wrong password, a caller who is not the host. No
state makes them the answer, so a condition `false` would be honest but is
reported as `refusal-never-happens`. Write the whole condition as `input`
instead:

```yaml
  join-event:
    type: command
    rejects:
      JOIN_TOKEN_INVALID: input       # the token belongs to no event
      CAPTURE_CLOSED: capture in [closed, over]
```

The checker treats it as never holding in a state and does not expect it to;
`quint` writes it as `false`, `traces` never answers with it, and
`contract` still lists the code, since the caller has to handle it. `input`
stands alone: a refusal that is partly state (`purged`, else not the owner)
keeps its state part as the condition. A state field may not be called `input`.

## What a finding looks like

```
✗ training.finished-has-sets
  breaks after 4 step(s), ending in phase=finished, exercise=1, set=0, done=0  [invariant-can-break]
    1. begin-session → session-started
    2. complete-warm-up → warm-up-done
    3. skip-exercise → exercise-skipped
    4. skip-exercise → exercise-skipped, session-finished
  → Add a refusal to a command on the trace, correct an effect, or correct the invariant.
```

The same trace is in the finding's `trace` field for agents (MCP
`eventgraph_check`, `check --json`). The rules are listed under
[behaviour in Rules](rules.md#behaviour).

## Policies and several aggregates

A policy whose triggering event and invoked command both touch aggregates with
`state` takes part in the check. Aggregates that policies link are checked
together, in one state space, with their fields prefixed by the aggregate
(`order__status`, `payment__pstatus`), so an invariant on one may read the
other (`status == shipped implies pstatus == captured`).

- A policy with `same_transaction` runs inside the step that sets it off.
- Any other waits in a queue (up to two per policy) and is delivered later,
  interleaved with every other command: `deliver <policy>` in a trace.
- A command only a policy invokes is never tried directly.

Two more rules then apply:

| Rule | Finds |
| --- | --- |
| `reaction-refused` | an order of events in which the policy's command is refused, e.g. the customer cancels before the payment is captured: the money is taken and nobody is told |
| `idempotency-broken` | a policy declared `idempotent` whose second delivery changes the state again |

`quint` exports policies too (see [Checking it again with Quint](#checking-it-again-with-quint)).

## Choosing the ranges

The check is exhaustive *within* the declared ranges: `exercise: 0..1` checks a
workout of two exercises, not of twenty. Most mistakes in this kind of logic sit
at the edges (the last exercise, an empty session), and they show up with two
or three of each, which keeps the state space small and the check fast. Fields
whose exact value never changes what is allowed (a load in kilograms, a rest
time) stay out of the state.

## What it proves and what it does not

It proves the model. Whether the code does what the model says is the job of
[verify](verify.md) and of tests; `eventgraph traces` writes every checked
transition as a path a test can replay against the real code
(see [Replaying traces](#replaying-traces)).

## Checking it again with Quint

eventgraph's own checker is small and fast, which is what an agent's loop needs.
For an independent answer from an established tool, export the same behaviour
as a [Quint](https://quint-lang.org) module:

```bash
eventgraph quint workout-session -o workout_session.qnt
npx @informalsystems/quint run    workout_session.qnt --invariant=allInvariants   # random simulation
npx @informalsystems/quint verify workout_session.qnt --invariant=allInvariants   # Apalache, needs Java
```

Every field becomes a variable, every emits branch one action (enabled when no
refusal holds, its own condition holds and no earlier branch's does), and
`allInvariants` joins the invariants with "every field stays in its range".
Policies follow the explorer: a `same_transaction` policy runs inside the
action that sets it off, one action per way the step can go (its command's
branches, or its refusal, which leaves the state as it was); any other gets a
counter variable for its queue (up to two) and `deliver` actions guarded by
it. A `stay` action lets an ended lifecycle stand still instead of
deadlocking Apalache. Quint checks the invariants; `reaction-refused` and `idempotency-broken`
are about steps, not states, and stay with `check`.
On the Formox workout session, Apalache finds no violation in any run of up to
15 steps; on the first draft (the missing discard branch) it returns the same
four-step counterexample as `check`.

## Replaying traces

```bash
eventgraph traces workout-session -o Tests/workout-session.traces.json
```

writes the checked state space as a table: every reachable state, every command
tried in every one of them with the events it emits or the code it is refused
with, and for each state the transition that first reached it. A test in the
app's own language walks that chain from the initial state, runs the command
against the real code, and compares events, refusal and state. One test then
covers every transition the checker saw, and regenerating the table after a
model change turns every new or changed rule into a failing test until the
code follows.

What the test has to provide is the mapping in both directions: model command
→ real command (with an argument where one is needed), real event → model id,
and real state → model fields. Formox's `WorkoutSessionModelTests.swift` does
this in about 150 lines for 660 transitions.
