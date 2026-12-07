import type { EventGraph } from '../graph.js';
import type { GraphNode } from '../schema.js';
import { flag, idOf, sources, targets } from '../rules/kit.js';
import { checkSemantics, type SemanticsReport, type SemanticsSpec } from './check.js';

/**
 * Reads an aggregate's behaviour out of the graph, where it sits beside the
 * structure it describes:
 *
 *     aggregate:  state: { phase: [open, closed], items: 0..3 }
 *                 initial: { phase: open, items: 0 }
 *     command:    rejects: { CLOSED: phase == closed }
 *                 emits: [{ when: items == 3, events: [cart-full] }, { events: [item-added] }]
 *     event:      effect: { items: items + 1 }
 *     invariant:  holds: items <= 3
 *
 * Only aggregates with a \`state\` take part, so a model opts in one aggregate
 * at a time. Once one does, everything acting on it has to say what it does:
 * a half-described aggregate would be checked against behaviour nobody wrote.
 */

export interface Gap {
  node: GraphNode;
  message: string;
  hint: string;
}

export interface AggregateBehaviour {
  aggregate: GraphNode;
  /** What is missing or unreadable; when non-empty the aggregate is not checked. */
  gaps: Gap[];
  report?: SemanticsReport;
  /** Spec names back to their nodes. */
  nodes: Map<string, GraphNode>;
  domains: Record<string, string[] | string>;
  /** The spec handed to the checker; absent while there are gaps. */
  spec?: SemanticsSpec;
}

const isMapping = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/**
 * Seven rules read the same exploration. Within one `checkGraph` run it is
 * computed once; outside one it is computed fresh, so a graph edited between
 * two checks is never answered from the first.
 */
let run: Map<EventGraph, AggregateBehaviour[]> | undefined;

export function withBehaviourCache<T>(fn: () => T): T {
  const outer = run;
  run = new Map();
  try {
    return fn();
  } finally {
    run = outer;
  }
}

/** Every aggregate that declares state, read and checked. */
export function behaviourOf(graph: EventGraph): AggregateBehaviour[] {
  const cached = run?.get(graph);
  if (cached) return cached;
  const result = graph.getNodesByType('aggregate').filter(a => flag(a, 'state') !== undefined).map(a => analyse(graph, a));
  run?.set(graph, result);
  return result;
}

function analyse(graph: EventGraph, aggregate: GraphNode): AggregateBehaviour {
  const gaps: Gap[] = [];
  const nodes = new Map<string, GraphNode>();
  const gap = (node: GraphNode, message: string, hint: string) => gaps.push({ node, message, hint });

  const commands = sources(graph, aggregate, 'acts-on', 'command');
  const own = sources(graph, aggregate, 'belongs-to', 'event');
  // An invariant about a command's input (a load above zero) is a refusal, not a property of the state.
  const invariants = sources(graph, aggregate, 'guards', 'invariant').filter(i => !flag(i, 'on_input'));
  const emitted = new Set<GraphNode>(own);
  commands.forEach(c => targets(graph, c, 'produces').forEach(e => emitted.add(e)));

  // Bare ids read best in conditions and traces; a clash falls back to the qualified id.
  const all = [...commands, ...emitted, ...invariants];
  const clash = (n: GraphNode) => all.some(o => o !== n && o.id === n.id);
  const name = (n: GraphNode) => {
    const key = clash(n) ? idOf(n) : n.id;
    nodes.set(key, n);
    return key;
  };

  const state = flag(aggregate, 'state');
  const initial = flag(aggregate, 'initial');
  if (!isMapping(state) || Object.keys(state).length === 0) {
    gap(aggregate, 'state is not a mapping of field to values', 'Write state: { field: [value, value] } or { field: "0..3" }.');
  }
  if (!isMapping(initial)) {
    gap(aggregate, 'state has no initial values', 'Add initial: { field: value } for every state field.');
  }

  const spec: SemanticsSpec = {
    state: (isMapping(state) ? state : {}) as SemanticsSpec['state'],
    initial: (isMapping(initial) ? initial : {}) as SemanticsSpec['initial'],
    commands: {},
    events: {},
    invariants: {},
    ends: flag(aggregate, 'immortal') ? undefined : own.filter(e => flag(e, 'ends_lifecycle') === true).map(name),
  };

  for (const command of commands) {
    const produced = targets(graph, command, 'produces');
    const rejects = flag(command, 'rejects');
    if (Array.isArray(rejects) && rejects.length > 0) {
      gap(command, 'its refusals have no conditions', 'Write rejects as a mapping: { CODE: condition under which it refuses }.');
    }
    const emits = flag(command, 'emits');
    let branches: SemanticsSpec['commands'][string]['emits'];
    if (emits === undefined) {
      const ownProduced = produced.filter(e => own.includes(e));
      if (ownProduced.length > 1) {
        gap(command, 'produces ' + ownProduced.length + ' events of this aggregate but does not say which one when',
          'Add emits: [{ when: condition, events: [...] }, { events: [...] }], first match wins.');
      }
      branches = [{ events: ownProduced.map(name) }];
    } else if (!Array.isArray(emits) || emits.some(b => !isMapping(b) || !Array.isArray(b.events))) {
      gap(command, 'emits is not a list of branches', 'Write emits: [{ when: condition, events: [event-id] }].');
      branches = [];
    } else {
      branches = (emits as Array<{ when?: unknown; events: unknown[] }>).map(b => ({
        when: b.when === undefined ? undefined : String(b.when),
        events: b.events.map(id => {
          const event = produced.find(e => e.id === id || idOf(e) === id);
          if (!event) {
            gap(command, 'emits "' + String(id) + '", which it does not produce', 'Add a produces edge to it, or fix the id.');
            return String(id);
          }
          return name(event);
        }),
      }));
    }
    spec.commands[name(command)] = {
      rejects: isMapping(rejects) ? Object.fromEntries(Object.entries(rejects).map(([k, v]) => [k, String(v)])) : undefined,
      emits: branches,
    };
  }

  for (const event of emitted) {
    const effect = flag(event, 'effect');
    if (own.includes(event) && effect === undefined) {
      gap(event, 'does not say what it changes', 'Add effect: { field: new value }, or effect: {} when it changes nothing in the state.');
    }
    spec.events[name(event)] = isMapping(effect)
      ? Object.fromEntries(Object.entries(effect).map(([k, v]) => [k, String(v)]))
      : {};
  }

  for (const invariant of invariants) {
    const holds = flag(invariant, 'holds');
    if (typeof holds !== 'string' && typeof holds !== 'boolean') {
      gap(invariant, 'is a name without a condition', 'Add holds: the condition that must be true in every state.');
      continue;
    }
    spec.invariants![name(invariant)] = String(holds);
  }

  const result: AggregateBehaviour = { aggregate, gaps, nodes, domains: spec.state, spec };
  if (gaps.length > 0) {
    delete result.spec;
    return result;
  }
  try {
    result.report = checkSemantics(spec);
  } catch (error) {
    delete result.spec;
    gap(aggregate, (error as Error).message, 'Fix the condition or the state declaration it names.');
  }
  return result;
}
