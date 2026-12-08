# Concept: six modelling gaps from Evemly

Started 2026-12-08. Source: the Evemly modelling session's friction report
(~/Private/evemly/docs/reviews/2026-12-07-eventgraph-findings.md, "Friction with
eventgraph"; 320 nodes on 0.5). Four smaller items from the same report are fixed
in 0.6.0 (rejects satisfy command-no-rejection, `resolved: <answer>`, dotted ids,
`list --json`).

## Goal

A real model like Evemly's says everything it needs without workarounds, and
`impact` sees every dependency in it. Each gap below today forces a fake node,
a duplicated event or a silent miss.

## The six gaps, with alternatives

### 1. A command or rule reads another aggregate
*Today:* the edit lock (an event's settings may not change after the first shot)
lives on `events.event` but reads capture state; `access.can-see-shot` filters
every roll. No edge says so, so `impact events.event` misses the edit lock, and
`impact access.can-see-shot` misses every roll (Evemly F3, F6).

| | What the modeller writes | Cost |
| --- | --- | --- |
| **A. Reuse `reads`** | `reads: { edit-settings: [capture.shot], roll: [access.can-see-shot] }`, allowed from command, invariant and read-model to aggregate and invariant | edge rules + impact; `reads` already counts as "depends on" in impact |
| B. New edge `checks` | the same with a new word | a second word for one idea; every reader learns it |
| C. Derive it from behaviour | nothing extra once aggregates declare `state` | only works with behaviour, which Evemly does not use |

**Recommend A**: one word for "depends on the data of", already understood by impact.

### 2. A read-model calls a service
*Today:* issuing signed photo URLs is a read with a side call; it had to become
a command with a `transient` event.

| | | |
| --- | --- | --- |
| **A. Allow `calls` from a read-model** | `calls: { roll: [cloudfront-signer] }` | edge rule; `service-unused` and impact count it; no failure rule (a failed read shows as an error to its reader anyway) |
| B. Keep the command workaround, document it | nothing new | a fake command and event per signed read |

**Recommend A.**

### 3. State that time decides
*Today:* capture closed, revealed and expired are timestamps compared on read;
no event, so `lifecycle events.event` shows only stored facts, and a scheduler
actor plus questions stand in.

| | | |
| --- | --- | --- |
| **A. Event flag `derived: <how>`** | `capture-closed: { type: event, derived: "now > closes_at" }` | counts in `lifecycle` and for `ends_lifecycle`; not "uncaused"; a policy reacting to it needs a `job` surface that notices the moment (new check) |
| B. A `timer` node type | new type with `fires` edges | heavier; time becomes a second kind of cause everywhere |
| C. Keep scheduler actor + command | as today | a job that does nothing but flip a flag that is never stored |

**Recommend A**: one flag, says the truth (computed on read), and the one real
risk (reacting to a moment nothing observes) gets a rule.

### 4. One purge ends several aggregates
*Today:* `ends_lifecycle` is read per event, so a cascading purge is written as
`shots-purged`, `memberships-purged`, ... one per aggregate.

| | | |
| --- | --- | --- |
| **A. One event belonging to several aggregates** | `belongs-to: { event-purged: [event, shot, membership] }` + `ends_lifecycle: true` | to verify: `aggregate-no-lifecycle-end` may already accept it; `lifecycle` output and docs need it, and nothing may treat several `belongs-to` as an error |
| B. Keep one event per aggregate | as today | six events for one fact |

**Recommend A.**

### 5. The same span issued directly by a scheduler
*Today:* `policy-spans-aggregates` warns when a policy writes to several
aggregates; the same six-aggregate purge issued directly by the scheduler raises
nothing.

| | | |
| --- | --- | --- |
| **A. Warn for a job- or consumer-issued command acting on several aggregates** | same flag to silence: `same_transaction: <reason>` | catches the purge; leaves user commands alone, whose handler normally writes in one transaction |
| B. Warn for every command acting on several aggregates | | many warnings on ordinary handlers that are atomic |
| C. Leave it | | the riskiest case (unattended, many writes) stays unchecked |

**Recommend A.**

### 6. `apply` with fragments across contexts
*Today:* `apply` validates the whole project after each file, so fragments that
point at each other across contexts are refused one by one; only one multi-doc
file works. It also writes new nodes in block style next to compact ones.

| | | |
| --- | --- | --- |
| **A. `apply a.yaml b.yaml ...` validates once, all or nothing** | several files in one call | small; matches how agents produce fragments |
| B. Document the multi-doc workaround | | keeps the trap |

**Recommend A.** The block style is a plain bug: new nodes are written inline
when they fit, like the rest of the file (no decision needed).

## Decided

2026-12-08, Igor: "1-6 ja", all as recommended (A).

## Decisions (as asked)

1. Cross-aggregate reads: reuse `reads` (A). Other answer: a new edge word.
2. Read-models may `calls` a service (A).
3. Time-decided state: event flag `derived: <how>` plus the rule for reacting to it (A).
4. One event may belong to and end several aggregates (A).
5. Scheduler/consumer-issued commands on several aggregates warn like policies (A).
6. `apply` takes several files, validated together (A).

## Built

- 2026-12-08: 1 (`reads` from command and invariant to aggregate, read-model to invariant), 2 (`calls` from read-model), 6 (`apply a.yaml b.yaml`, fragments of one context merged, validated once). The block-style point turned out to be already handled: `setNodeInDocument` writes a node inline when it fits (`applyFlowIfShort`); nothing changed.
- 2026-12-08: 3 (`derived` events: not uncaused, a time step in the behaviour check, new rule `derived-event-triggers-policy`), 4 (several `belongs-to`: lifecycle and the end rule already worked; `slice` now lists `aggregates`, also in its JSON and the MCP tool, replacing `aggregate`), 5 (rule `job-spans-aggregates`: a command offered by a job or consumer surface, or issued only by headless actors, acting on several aggregates). Not covered: an event belonging to two aggregates that both declare `state` (its effect would name fields of both).

## Releases

1. **0.10.0, the plumbing (1 to 2 days):** 1, 2, 6 and the block-style fix.
   Edge rules, impact, apply. Assumes impact needs no change beyond accepting
   the new `reads` sources.
2. **0.11.0, lifecycles (1 to 2 days):** 3, 4, 5. Assumes `lifecycle` and the
   structure rules only need to read the new flag and several `belongs-to`.
3. **Evemly picks them up:** its session removes the workarounds (fake commands,
   per-aggregate purge events, stand-in questions) and checks again.

## Out of scope

Behaviour (`state`) for Evemly; the Quint export of policies.
