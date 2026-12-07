import { evaluate, holds, parseExpr, type Expr, type State } from './expr.js';

/**
 * The behaviour of one aggregate, as written next to the model: finite state,
 * refusals and outcomes per command, the state change per event, invariants.
 */
export interface SemanticsSpec {
  /** Field → enum values, or an integer range "min..max". */
  state: Record<string, string[] | string>;
  initial: State;
  commands: Record<string, {
    /** Refusal code → the condition under which it is the answer; the first that holds wins. */
    rejects?: Record<string, string>;
    /** Outcomes, the first branch whose condition holds (none = always). */
    emits: Array<{ when?: string; events: string[] }>;
  }>;
  /** Event → field → new value, computed from the state before the event. */
  events: Record<string, Record<string, string>>;
  invariants?: Record<string, string>;
  /** Events that end the lifecycle; from every reachable state one must stay reachable. */
  ends?: string[];
}

export interface Step {
  command: string;
  events: string[];
  state: State;
}

export type SemanticsFinding =
  | { kind: 'invariant'; invariant: string; trace: Step[] }
  | { kind: 'out-of-domain'; field: string; value: unknown; event: string; trace: Step[] }
  | { kind: 'dead-command'; command: string }
  | { kind: 'unreached-event'; event: string }
  | { kind: 'unreachable-rejection'; command: string; code: string }
  | { kind: 'trap'; trace: Step[] };

export interface SemanticsReport {
  states: number;
  transitions: number;
  findings: SemanticsFinding[];
}

interface Compiled {
  commands: Array<{ name: string; rejects: Array<[string, Expr]>; emits: Array<{ when?: Expr; events: string[] }> }>;
  events: Map<string, Array<[string, Expr]>>;
  invariants: Array<[string, Expr]>;
  inDomain: (field: string, value: unknown) => boolean;
}

function compile(spec: SemanticsSpec): Compiled {
  const domains = new Map(Object.entries(spec.state).map(([field, domain]) => {
    if (Array.isArray(domain)) return [field, (v: unknown) => domain.includes(v as string)] as const;
    const range = /^(\d+)\.\.(\d+)$/.exec(String(domain));
    if (!range) throw new Error(`field "${field}": a domain is a list of values or "min..max"`);
    const [min, max] = [Number(range[1]), Number(range[2])];
    return [field, (v: unknown) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max] as const;
  }));
  const events = new Map(Object.entries(spec.events).map(([name, effects]) => [
    name,
    Object.entries(effects ?? {}).map(([field, source]): [string, Expr] => {
      if (!domains.has(field)) throw new Error(`event "${name}" writes unknown field "${field}"`);
      return [field, parseExpr(String(source))];
    }),
  ]));
  const commands = Object.entries(spec.commands).map(([name, command]) => ({
    name,
    rejects: Object.entries(command.rejects ?? {}).map(([code, source]): [string, Expr] => [code, parseExpr(String(source))]),
    emits: command.emits.map(branch => {
      for (const event of branch.events) {
        if (!events.has(event)) throw new Error(`command "${name}" emits "${event}", which has no effects entry`);
      }
      return { when: branch.when === undefined ? undefined : parseExpr(String(branch.when)), events: branch.events };
    }),
  }));
  const invariants = Object.entries(spec.invariants ?? {}).map(([name, source]): [string, Expr] => [name, parseExpr(String(source))]);
  return { commands, events, invariants, inDomain: (field, value) => domains.get(field)!(value) };
}

const keyOf = (state: State) => JSON.stringify(state);

/**
 * Explores every state reachable from the initial one, breadth first, so each
 * counterexample is a shortest trace. Bounded by the domains: the state space
 * is finite by construction, and maxStates guards against a large product.
 */
export function checkSemantics(spec: SemanticsSpec, options: { maxStates?: number } = {}): SemanticsReport {
  const model = compile(spec);
  const maxStates = options.maxStates ?? 200_000;
  const findings: SemanticsFinding[] = [];
  const parent = new Map<string, { from: string; command: string; events: string[] } | null>();
  const states = new Map<string, State>();
  const edges = new Map<string, Array<{ to: string; events: string[] }>>();
  const succeeded = new Set<string>();
  const emitted = new Set<string>();
  const rejectedWith = new Set<string>();
  const brokenInvariants = new Set<string>();
  const outOfDomain = new Set<string>();
  let transitions = 0;

  const trace = (key: string): Step[] => {
    const steps: Step[] = [];
    for (let at = key, link = parent.get(at); link; at = link.from, link = parent.get(at)) {
      steps.unshift({ command: link.command, events: link.events, state: states.get(at)! });
    }
    return steps;
  };

  const start = keyOf(spec.initial);
  states.set(start, spec.initial);
  parent.set(start, null);
  const queue = [start];

  while (queue.length > 0) {
    const key = queue.shift()!;
    const state = states.get(key)!;

    for (const [name, invariant] of model.invariants) {
      if (!brokenInvariants.has(name) && !holds(invariant, state)) {
        brokenInvariants.add(name);
        findings.push({ kind: 'invariant', invariant: name, trace: trace(key) });
      }
    }

    for (const command of model.commands) {
      const refusal = command.rejects.find(([, condition]) => holds(condition, state));
      if (refusal) {
        rejectedWith.add(command.name + ' ' + refusal[0]);
        continue;
      }
      const branch = command.emits.find(b => !b.when || holds(b.when, state));
      if (!branch) continue;

      let next: State = state;
      let valid = true;
      for (const event of branch.events) {
        const after: State = { ...next };
        for (const [field, effect] of model.events.get(event)!) {
          const value = evaluate(effect, next);
          if (!model.inDomain(field, value)) {
            const id = event + ' ' + field;
            if (!outOfDomain.has(id)) {
              outOfDomain.add(id);
              findings.push({ kind: 'out-of-domain', field, value, event, trace: [...trace(key), { command: command.name, events: branch.events, state }] });
            }
            valid = false;
          }
          after[field] = value as number | string;
        }
        next = after;
      }
      if (!valid) continue;

      succeeded.add(command.name);
      branch.events.forEach(e => emitted.add(e));
      transitions++;
      const to = keyOf(next);
      if (!edges.has(key)) edges.set(key, []);
      edges.get(key)!.push({ to, events: branch.events });
      if (!states.has(to)) {
        if (states.size >= maxStates) throw new Error(`more than ${maxStates} states: narrow the domains`);
        states.set(to, next);
        parent.set(to, { from: key, command: command.name, events: branch.events });
        queue.push(to);
      }
    }
  }

  for (const command of model.commands) {
    if (!succeeded.has(command.name)) findings.push({ kind: 'dead-command', command: command.name });
    for (const [code] of command.rejects) {
      if (!rejectedWith.has(command.name + ' ' + code)) findings.push({ kind: 'unreachable-rejection', command: command.name, code });
    }
  }
  for (const event of model.events.keys()) {
    if (!emitted.has(event)) findings.push({ kind: 'unreached-event', event });
  }

  // Traps: states from which no path still emits a lifecycle end.
  if (spec.ends?.length) {
    const ends = new Set(spec.ends);
    const good = new Set<string>();
    for (const [from, out] of edges) if (out.some(e => e.events.some(ev => ends.has(ev)))) good.add(from);
    let grew = true;
    while (grew) {
      grew = false;
      for (const [from, out] of edges) {
        if (!good.has(from) && out.some(e => good.has(e.to))) {
          good.add(from);
          grew = true;
        }
      }
    }
    const trapped = [...states.keys()].find(k => !good.has(k));
    if (trapped) findings.push({ kind: 'trap', trace: trace(trapped) });
  }

  return { states: states.size, transitions, findings };
}
