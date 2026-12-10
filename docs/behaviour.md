# Behaviour

Structure says what is connected. Behaviour says what happens: when a command refuses, which event it emits in which state, and what the event changes. With both in the model, `check` walks every state an aggregate can reach and proves, within the declared ranges, that

- no sequence of allowed commands breaks an invariant,
- no event sets a field outside its declared values,
- the aggregate can always still end,
- every command can succeed somewhere, every refusal can happen, every event can be emitted.

A broken property comes back with the shortest sequence of commands that breaks it.

## Opting in

Behaviour is per aggregate. An aggregate without `state` is not touched.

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

| Node | Key | Means |
| --- | --- | --- |
| aggregate | `state` | field → list of values, or `"min..max"` |
| aggregate | `initial` | the value of every field before the first command |
| command (`acts-on`) | `rejects` | refusal code → condition, checked in order; `input` for one only the input or the caller decides |
| command (`acts-on`) | `emits` | branches `{ when, events }`; may be left out when the command produces exactly one event of the aggregate |
| event (`belongs-to`) | `effect` | field → new value, computed from the state before the event; `{}` when it changes nothing modelled |
| invariant (`guards`) | `holds` | condition true in every reachable state |
| invariant (`guards`) | `on_input: <reason>` | the rule is about a command's input, so it lives in that command's `rejects`, not in the state |

Events a command emits that belong to another aggregate are allowed in `emits` and change nothing here, unless policies link the two aggregates (see [Policies and several aggregates](#policies-and-several-aggregates)). Events with `ends_lifecycle` are the ends the aggregate must always still reach, unless it is `immortal`.

## Conditions

No loops, so every check terminates.

| | |
| --- | --- |
| values | numbers, the values listed in `state`, field names, `true`, `false` |
| arithmetic | `done + 1`, `done - 1` (spaces around the minus: `warm-up` is one value) |
| comparison | `== != < <= > >=`, `phase in [none, finished]` |
| logic | `and or not implies`, parentheses |
| choice | `if set == 1 then 0 else set + 1` |

A name that is neither a field nor one of their values is reported.

### Refusals the state does not decide

A refusal that depends only on the command's input or the sender (a wrong token, a caller who is not the host) is written `input`. A condition `false` would be reported as `refusal-never-happens`.

```yaml
  join-event:
    type: command
    rejects:
      JOIN_TOKEN_INVALID: input       # the token belongs to no event
      CAPTURE_CLOSED: capture in [closed, over]
```

The checker treats it as never holding and does not expect it to; `quint` writes it as `false`, `traces` never answers with it, `contract` still lists the code. `input` stands alone: a refusal that is partly state keeps its state part as the condition. A state field may not be called `input`.

## A finding

```
✗ training.finished-has-sets
  breaks after 4 step(s), ending in phase=finished, exercise=1, set=0, done=0  [invariant-can-break]
    1. begin-session → session-started
    2. complete-warm-up → warm-up-done
    3. skip-exercise → exercise-skipped
    4. skip-exercise → exercise-skipped, session-finished
  → Add a refusal to a command on the trace, correct an effect, or correct the invariant.
```

The trace is also in the finding's `trace` field (MCP `eventgraph_check`, `check --json`). Rules: [behaviour in Rules](rules.md#behaviour).

## Policies and several aggregates

A policy whose triggering event and invoked command both touch aggregates with `state` takes part in the check. Aggregates that policies link are checked together, with fields prefixed by the aggregate (`order__status`, `payment__pstatus`), so an invariant may read both (`status == shipped implies pstatus == captured`).

- A policy with `same_transaction` runs inside the step that sets it off.
- Any other waits in a queue (up to two per policy) and is delivered later, interleaved with every other command: `deliver <policy>` in a trace.
- A command only a policy invokes is never tried directly.

| Rule | Finds |
| --- | --- |
| `reaction-refused` | an order of events in which the policy's command is refused, e.g. the customer cancels before the payment is captured |
| `idempotency-broken` | a policy declared `idempotent` whose second delivery changes the state again |

## Choosing the ranges

The check is exhaustive within the declared ranges: `exercise: 0..1` checks a workout of two exercises. Mistakes sit at the edges and show up with two or three of each. Leave out fields whose exact value never changes what is allowed (a load in kilograms).

The check proves the model, not the code. [Verify](verify.md) and tests cover the code; `traces` below writes the checked transitions for a test.

## Quint

For an independent answer from an established tool, export the behaviour as a [Quint](https://quint-lang.org) module:

```bash
eventgraph quint workout-session -o workout_session.qnt
npx @informalsystems/quint run    workout_session.qnt --invariant=allInvariants   # random simulation
npx @informalsystems/quint verify workout_session.qnt --invariant=allInvariants   # Apalache, needs Java
```

Every field becomes a variable, every emits branch one action (enabled when no refusal holds, its own condition holds and no earlier branch's does). `allInvariants` joins the invariants with "every field stays in its range". A `same_transaction` policy runs inside the action that sets it off; any other gets a queue counter (up to two) and `deliver` actions. A `stay` action lets an ended lifecycle stand still. `reaction-refused` and `idempotency-broken` are about steps, not states, and stay with `check`.

## Replaying traces

```bash
eventgraph traces workout-session -o Tests/workout-session.traces.json
```

Writes every reachable state, every command tried in each with the events it emits or the code it is refused with, and for each state the transition that first reached it. A test in the app's language walks that chain from the initial state, runs each command against the real code, and compares events, refusal and state. After a model change, regenerate the table: every new or changed rule becomes a failing test until the code follows.

The test provides the mapping: model command → real command (with an argument where needed), real event → model id, real state → model fields.
