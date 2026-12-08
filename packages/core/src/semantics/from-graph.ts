import type { EventGraph } from '../graph.js';
import type { GraphNode } from '../schema.js';
import { flag, hasFlag, idOf, sources, targets } from '../rules/kit.js';
import { checkSemantics, type SemanticsReport } from './check.js';
import { INPUT_ONLY, type SemanticsSpec } from './explore.js';
import { parseExpr, substitute, toSource, type Expr } from './expr.js';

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
  /** The aggregates checked together with it (policies link them); itself alone otherwise. */
  members: GraphNode[];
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

/**
 * Every aggregate that declares state, read and checked. Aggregates that
 * policies connect (an event of one sets off a command on another) are checked
 * together, in one state space, so the interleavings between them count.
 */
export function behaviourOf(graph: EventGraph): AggregateBehaviour[] {
  const cached = run?.get(graph);
  if (cached) return cached;
  const stateful = graph.getNodesByType('aggregate').filter(a => flag(a, 'state') !== undefined);
  const result = groups(graph, stateful).map(group => {
    // Names are chosen once for the group: a bare id two of them share would merge two nodes into one.
    const peers = group.length > 1 ? group.flatMap(a => involved(graph, a).all) : [];
    const parts = group.map(a => analyse(graph, a, peers));
    return parts.length === 1 && policiesOf(graph, group).length === 0 ? check(parts[0]!) : check(merge(graph, group, parts));
  });
  run?.set(graph, result);
  return result;
}

const statefulTarget = (graph: EventGraph, command: GraphNode) =>
  targets(graph, command, 'acts-on').find(a => flag(a, 'state') !== undefined);
const ownerOf = (graph: EventGraph, event: GraphNode) =>
  targets(graph, event, 'belongs-to').find(a => flag(a, 'state') !== undefined)
  ?? sources(graph, event, 'produces', 'command').map(c => statefulTarget(graph, c)).find(Boolean);

/** Policies from an event of one aggregate in the group to a command on one. */
function policiesOf(graph: EventGraph, group: GraphNode[]) {
  return graph.getNodesByType('policy').flatMap(policy =>
    sources(graph, policy, 'triggers', 'event').flatMap(event =>
      targets(graph, policy, 'invokes').filter(c => c.type === 'command').flatMap(command => {
        const from = ownerOf(graph, event);
        const to = statefulTarget(graph, command);
        return from && to && group.includes(from) && group.includes(to) ? [{ policy, event, command }] : [];
      })
    )
  );
}

/** Connected parts: two stateful aggregates are linked when a policy runs from one into the other. */
function groups(graph: EventGraph, stateful: GraphNode[]): GraphNode[][] {
  const link = new Map(stateful.map(a => [a, a]));
  const root = (a: GraphNode): GraphNode => (link.get(a) === a ? a : root(link.get(a)!));
  for (const { event, command } of policiesOf(graph, stateful)) {
    link.set(root(ownerOf(graph, event)!), root(statefulTarget(graph, command)!));
  }
  const byRoot = new Map<GraphNode, GraphNode[]>();
  for (const a of stateful) byRoot.set(root(a), [...(byRoot.get(root(a)) ?? []), a]);
  return [...byRoot.values()];
}

function check(result: AggregateBehaviour): AggregateBehaviour {
  if (result.gaps.length > 0 || !result.spec) {
    delete result.spec;
    return result;
  }
  try {
    result.report = checkSemantics(result.spec);
  } catch (error) {
    result.gaps.push({ node: result.aggregate, message: (error as Error).message, hint: 'Fix the condition or the state declaration it names.' });
    delete result.spec;
  }
  return result;
}

/**
 * One spec for aggregates linked by policies. Fields get their aggregate as a
 * prefix (order__status), since two aggregates may both call a field status;
 * every condition and effect is rewritten to match.
 */
function merge(graph: EventGraph, group: GraphNode[], parts: AggregateBehaviour[]): AggregateBehaviour {
  const gaps = parts.flatMap(p => p.gaps);
  const nodes = new Map(parts.flatMap(p => [...p.nodes]));
  const single = group.length === 1;
  const prefix = (a: GraphNode, field: string) => (single ? field : a.id.replace(/-/g, '_') + '__' + field);
  const ends: Record<string, { events: string[]; fields: string[] }> = {};
  const spec: SemanticsSpec = { state: {}, initial: {}, commands: {}, events: {}, invariants: {}, policies: [] };
  // An invariant may read any aggregate of the group (an order shipped only when its payment is captured).
  const anyField = new Map<string, Expr>();
  parts.forEach((part, i) => Object.keys(part.spec?.state ?? {}).forEach(f => anyField.has(f) || anyField.set(f, { kind: 'name', name: prefix(group[i]!, f) })));
  parts.forEach((part, i) => {
    if (!part.spec) return;
    const a = group[i]!;
    const env = new Map<string, Expr>(Object.keys(part.spec.state).map(f => [f, { kind: 'name', name: prefix(a, f) }]));
    const rename = (source: string) => toSource(substitute(parseExpr(source), env));
    for (const [f, d] of Object.entries(part.spec.state)) spec.state[prefix(a, f)] = d;
    for (const [f, v] of Object.entries(part.spec.initial)) spec.initial[prefix(a, f)] = v;
    for (const [name, c] of Object.entries(part.spec.commands)) {
      spec.commands[name] = {
        rejects: c.rejects && Object.fromEntries(Object.entries(c.rejects).map(([code, w]) => [code, rename(w)])),
        emits: c.emits.map(b => ({ when: b.when === undefined ? undefined : rename(b.when), events: b.events })),
      };
    }
    for (const [name, effect] of Object.entries(part.spec.events)) {
      const renamed = Object.fromEntries(Object.entries(effect).map(([f, v]) => [prefix(a, f), rename(v)]));
      // An event two aggregates know (one produces it, the other owns it): only the owner gives it effects.
      spec.events[name] = { ...(spec.events[name] ?? {}), ...renamed };
    }
    const across = new Map([...anyField, ...env]);
    for (const [name, holds] of Object.entries(part.spec.invariants ?? {})) spec.invariants![name] = toSource(substitute(parseExpr(holds), across));
    // Each aggregate has to stay able to end; one that can does not cover another.
    if (Array.isArray(part.spec.ends) && part.spec.ends.length > 0) {
      ends[idOf(a)] = { events: part.spec.ends, fields: Object.keys(part.spec.state).map(field => prefix(a, field)) };
      nodes.set(idOf(a), a);
    }
  });
  if (Object.keys(ends).length > 0) spec.ends = ends;
  const keyOf = (n: GraphNode) => [...nodes].find(([, node]) => node === n)?.[0] ?? n.id;
  const links = policiesOf(graph, group);
  for (const { policy, event, command } of links) {
    const invoke = keyOf(command);
    // A policy with several triggers or commands is one delivery per pair, each with its own queue.
    const base = nodes.has(policy.id) && nodes.get(policy.id) !== policy ? idOf(policy) : policy.id;
    const name = links.filter(l => l.policy === policy).length > 1 ? base + ' (' + keyOf(event) + ' → ' + invoke + ')' : base;
    if (spec.commands[invoke]) {
      const issued = sources(graph, command, 'issues').length + sources(graph, command, 'offers').length > 0;
      spec.commands[invoke]!.byPolicyOnly = !issued;
    }
    nodes.set(name, policy);
    spec.policies!.push({ name, on: keyOf(event), invoke, sync: hasFlag(policy, 'same_transaction'), idempotent: flag(policy, 'idempotent') === true });
  }
  return { aggregate: group[0]!, members: group, gaps, nodes, domains: spec.state, spec };
}

/** The nodes one aggregate's behaviour is written in. */
function involved(graph: EventGraph, aggregate: GraphNode) {
  const commands = sources(graph, aggregate, 'acts-on', 'command');
  const own = sources(graph, aggregate, 'belongs-to', 'event');
  // An invariant about a command's input (a load above zero) is a refusal, not a property of the state.
  const invariants = sources(graph, aggregate, 'guards', 'invariant').filter(i => !flag(i, 'on_input'));
  const emitted = new Set<GraphNode>(own);
  commands.forEach(c => targets(graph, c, 'produces').forEach(e => emitted.add(e)));
  return { commands, own, invariants, emitted, all: [...commands, ...emitted, ...invariants] };
}

/** One aggregate's behaviour as a spec, with what is missing; not yet checked. Peers: nodes of the aggregates checked with it. */
function analyse(graph: EventGraph, aggregate: GraphNode, peers: GraphNode[] = []): AggregateBehaviour {
  const gaps: Gap[] = [];
  const nodes = new Map<string, GraphNode>();
  const gap = (node: GraphNode, message: string, hint: string) => gaps.push({ node, message, hint });
  const { commands, own, invariants, emitted, all: mine } = involved(graph, aggregate);

  // Bare ids read best in conditions and traces; a clash falls back to the qualified id.
  const all = [...mine, ...peers];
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
  if (isMapping(state) && INPUT_ONLY in state) {
    // Checked together with others, fields get a prefix, and the marker would quietly read this field.
    gap(aggregate, `field "${INPUT_ONLY}" is reserved: a refusal whose whole condition is ${INPUT_ONLY} depends only on the command's input`,
      'Rename the field.');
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

  for (const command of commands) spec.commands[name(command)] = readCommand(graph, command, own, name, gap);

  // Time decides a derived event: it can happen in any state, as its own step.
  for (const event of own.filter(e => hasFlag(e, 'derived'))) {
    spec.commands['time: ' + name(event)] = { emits: [{ events: [name(event)] }] };
  }

  for (const event of emitted) {
    // An event that belongs to another aggregate changes nothing here; checked
    // together with its owner (policies link them), the owner's part applies it.
    const foreign = !own.includes(event) && targets(graph, event, 'belongs-to').length > 0;
    const effect = foreign ? {} : flag(event, 'effect');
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

  return { aggregate, members: [aggregate], gaps, nodes, domains: spec.state, spec };
}

/** A command's refusals and outcome branches, with what is missing reported as gaps. */
function readCommand(
  graph: EventGraph,
  command: GraphNode,
  own: GraphNode[],
  name: (n: GraphNode) => string,
  gap: (node: GraphNode, message: string, hint: string) => void
): SemanticsSpec['commands'][string] {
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
  return {
    rejects: isMapping(rejects) ? Object.fromEntries(Object.entries(rejects).map(([k, v]) => [k, String(v)])) : undefined,
    emits: branches,
  };
}
