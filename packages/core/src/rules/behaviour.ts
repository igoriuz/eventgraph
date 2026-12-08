import type { EventGraph } from '../graph.js';
import type { SemanticsFinding } from '../semantics/check.js';
import type { Step } from '../semantics/explore.js';
import { behaviourOf, type AggregateBehaviour } from '../semantics/from-graph.js';
import { defineRule, finding, type Finding } from './kit.js';

/**
 * Behaviour: what the aggregates do, not only how they are wired. Silent until
 * an aggregate declares \`state\`; then every command, event and invariant on
 * it says what it does, and a bounded checker walks every reachable state.
 * A clean result is exhaustive within the declared domains, not sampled.
 */

const describe = (step: Step) => step.command + ' → ' + (step.events.join(', ') || 'no event');
const stateText = (state: Record<string, unknown>) =>
  Object.entries(state).map(([k, v]) => k + '=' + String(v)).join(', ');

function withTrace(f: Finding, trace: Step[]): Finding {
  return { ...f, trace: trace.map(describe) };
}

/** Findings of one kind, across every checked aggregate. */
function each<K extends SemanticsFinding['kind']>(
  g: EventGraph,
  kind: K,
  map: (f: Extract<SemanticsFinding, { kind: K }>, b: AggregateBehaviour) => Finding
): Finding[] {
  return behaviourOf(g).flatMap(b =>
    (b.report?.findings ?? []).filter((f): f is Extract<SemanticsFinding, { kind: K }> => f.kind === kind).map(f => map(f, b))
  );
}

const node = (b: AggregateBehaviour, name: string) => b.nodes.get(name) ?? b.aggregate;

defineRule(
  {
    id: 'behaviour-incomplete',
    severity: 'error',
    lane: 'behaviour',
    about:
      'Once an aggregate declares state, everything acting on it has to say what it does: when each refusal applies, which event a command emits when, what each event changes, what each invariant requires. A half-described aggregate would be checked against behaviour nobody wrote, so it is not checked at all until it is whole. The same goes for a state in which a command passes its refusals but none of its emits branches applies: the code does something there, and the model does not say what.',
  },
  (g, self) => [
    ...behaviourOf(g).flatMap(b => b.gaps.map(gap => finding(self, gap.node, gap.message, gap.hint))),
    ...each(g, 'no-branch', (f, b) =>
      withTrace(
        finding(self, node(b, f.command), 'passes its refusals in ' + stateText(f.trace.at(-1)?.state ?? b.spec?.initial ?? {}) + ' but no emits branch applies',
          'Add a branch for that state, a last branch without when, or a refusal.'),
        f.trace
      )
    ),
  ]
);

defineRule(
  {
    id: 'invariant-can-break',
    severity: 'error',
    lane: 'behaviour',
    about:
      'Some sequence of commands, each allowed on its own, ends in a state the invariant forbids. The trace is the shortest such sequence: either a refusal is missing on the way, or an effect is wrong, or the invariant is.',
  },
  (g, self) =>
    each(g, 'invariant', (f, b) => {
      const last = f.trace.at(-1)?.state ?? {};
      return withTrace(
        finding(self, node(b, f.invariant), 'breaks after ' + f.trace.length + ' step(s), ending in ' + stateText(last),
          'Add a refusal to a command on the trace, correct an effect, or correct the invariant.'),
        f.trace
      );
    })
);

defineRule(
  {
    id: 'state-out-of-range',
    severity: 'error',
    lane: 'behaviour',
    about:
      'An event sets a field to a value outside what the state declares, such as moving past the last item. In code this is an index out of range or an enum case nobody handles.',
  },
  (g, self) =>
    each(g, 'out-of-domain', (f, b) =>
      withTrace(
        finding(self, node(b, f.event), 'sets ' + f.field + ' to ' + String(f.value) + ', outside ' + JSON.stringify(b.domains[f.field]),
          'Guard the command that emits it, or make the effect stay in range.'),
        f.trace
      )
    )
);

defineRule(
  {
    id: 'lifecycle-trap',
    severity: 'error',
    lane: 'behaviour',
    about:
      'A state the aggregate can reach but never leave towards its end: no sequence of allowed commands emits an event with ends_lifecycle any more. The user is stuck, or the record stays open forever.',
  },
  (g, self) =>
    each(g, 'trap', (f, b) =>
      withTrace(
        finding(self, f.owner ? node(b, f.owner) : b.aggregate, 'can get stuck in ' + stateText(f.trace.at(-1)?.state ?? {}) + ', with no way to end',
          'Allow a command from that state that leads to an ending event.'),
        f.trace
      )
    )
);

defineRule(
  {
    id: 'reaction-refused',
    severity: 'warn',
    lane: 'behaviour',
    about:
      'In some order of events the command a policy runs is refused, for example because the user acted first. The reaction then does not happen, and since a policy has no screen, nobody is told. The trace is the shortest such order: handle it with a compensating path (a failure event someone sees), or make the refusal impossible.',
  },
  (g, self) =>
    each(g, 'policy-refused', (f, b) =>
      withTrace(
        finding(self, node(b, f.policy), 'its command is refused with ' + f.code + ' after this sequence, and nobody is told',
          'Produce a failure event someone sees when this happens, or refuse the earlier step that makes it possible.'),
        f.trace
      )
    )
);

defineRule(
  {
    id: 'idempotency-broken',
    severity: 'error',
    lane: 'behaviour',
    about:
      'The policy is declared idempotent, but delivering the same event twice changes the state again. At-least-once delivery will do exactly that, so the duplicate charge or row is a matter of time.',
  },
  (g, self) =>
    each(g, 'not-idempotent', (f, b) =>
      withTrace(
        finding(self, node(b, f.policy), 'declared idempotent, but a second delivery changes the state again',
          'Refuse the repeat (a condition on the state the first delivery left), or drop the idempotent flag.'),
        f.trace
      )
    )
);

defineRule(
  {
    id: 'command-never-succeeds',
    severity: 'warn',
    lane: 'behaviour',
    about:
      'In no reachable state does the command get past its refusals. It is either dead, or a refusal condition is wider than intended.',
  },
  (g, self) =>
    each(g, 'dead-command', (f, b) =>
      finding(self, node(b, f.command), 'refused in every reachable state', 'Narrow a refusal condition, or remove the command.'))
);

defineRule(
  {
    id: 'refusal-never-happens',
    severity: 'warn',
    lane: 'behaviour',
    about:
      'A refusal whose condition is false in every state where it would be asked, often because an earlier refusal already covers it. The caller handles a code that never comes. A refusal that only the command\'s input or the caller decides (a wrong token, not the host) is written with the condition input and is not reported.',
  },
  (g, self) =>
    each(g, 'unreachable-rejection', (f, b) =>
      finding(self, node(b, f.command), f.code + ' can never be the answer', 'Drop the code, reorder the refusals if an earlier one hides it, or write its condition as input when only the command\'s input or the caller decides it.'))
);

defineRule(
  {
    id: 'event-never-happens',
    severity: 'warn',
    lane: 'behaviour',
    about: 'No reachable sequence emits the event, so everything reacting to it is dead too.',
  },
  (g, self) =>
    each(g, 'unreached-event', (f, b) =>
      finding(self, node(b, f.event), 'no reachable sequence emits it', 'Check the emits conditions of the commands producing it.'))
);

