import { evaluate, holds, namesIn, parseExpr as parseRaw, type Expr, type State } from './expr.js';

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
  | { kind: 'trap'; trace: Step[] }
  /** The command passed its refusals but none of its emits branches applies. */
  | { kind: 'no-branch'; command: string; trace: Step[] };

export interface SemanticsReport {
  states: number;
  transitions: number;
  findings: SemanticsFinding[];
}

export interface Compiled {
  commands: Array<{ name: string; rejects: Array<[string, Expr]>; emits: Array<{ when?: Expr; events: string[] }> }>;
  events: Map<string, Array<[string, Expr]>>;
  invariants: Array<[string, Expr]>;
  inDomain: (field: string, value: unknown) => boolean;
}

function compile(spec: SemanticsSpec): Compiled {
  const known = new Set(['true', 'false', ...Object.keys(spec.state)]);
  for (const domain of Object.values(spec.state)) if (Array.isArray(domain)) domain.forEach(v => known.add(String(v)));
  // A misspelt literal would otherwise be a different literal, and silently false.
  const parseExpr = (source: string): Expr => {
    const expr = parseRaw(source);
    const unknown = namesIn(expr).find(name => !known.has(name));
    if (unknown) throw new Error(`"${unknown}" in "${source}" is neither a state field nor one of their values`);
    return expr;
  };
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

/** What one command does in one state. */
export type Outcome =
  | { kind: 'refused'; code: string }
  | { kind: 'no-branch' }
  | { kind: 'out-of-domain'; events: string[]; field: string; value: unknown; event: string }
  | { kind: 'done'; events: string[]; to: string };

export interface Exploration {
  initial: string;
  /** Reachable states by key, in breadth-first order. */
  states: Map<string, State>;
  /** How each state was first reached; null for the initial one. */
  parent: Map<string, { from: string; command: string; events: string[] } | null>;
  /** Every command tried in every reachable state. */
  outcomes: Array<{ from: string; command: string; outcome: Outcome }>;
  model: Compiled;
}

/**
 * Tries every command in every state reachable from the initial one, breadth
 * first, so each recorded path is a shortest one. Bounded by the domains: the
 * state space is finite by construction, and maxStates guards against a large
 * product.
 */
export function explore(spec: SemanticsSpec, options: { maxStates?: number } = {}): Exploration {
  const model = compile(spec);
  const maxStates = options.maxStates ?? 200_000;
  for (const field of Object.keys(spec.state)) {
    if (!(field in spec.initial)) throw new Error(`initial has no value for "${field}"`);
    if (!model.inDomain(field, spec.initial[field])) throw new Error(`initial "${field}" is outside its domain`);
  }

  const initial = keyOf(spec.initial);
  const states = new Map<string, State>([[initial, spec.initial]]);
  const parent: Exploration['parent'] = new Map([[initial, null]]);
  const outcomes: Exploration['outcomes'] = [];
  const queue = [initial];

  while (queue.length > 0) {
    const from = queue.shift()!;
    const state = states.get(from)!;
    for (const command of model.commands) {
      const outcome = step(model, command, state);
      outcomes.push({ from, command: command.name, outcome });
      if (outcome.kind !== 'done' || states.has(outcome.to)) continue;
      if (states.size >= maxStates) throw new Error(`more than ${maxStates} states: narrow the domains`);
      states.set(outcome.to, JSON.parse(outcome.to) as State);
      parent.set(outcome.to, { from, command: command.name, events: outcome.events });
      queue.push(outcome.to);
    }
  }
  return { initial, states, parent, outcomes, model };
}

function step(model: Compiled, command: Compiled['commands'][number], state: State): Outcome {
  const refusal = command.rejects.find(([, condition]) => holds(condition, state));
  if (refusal) return { kind: 'refused', code: refusal[0] };
  const branch = command.emits.find(b => !b.when || holds(b.when, state));
  if (!branch) return { kind: 'no-branch' };

  let next: State = state;
  for (const event of branch.events) {
    const after: State = { ...next };
    for (const [field, effect] of model.events.get(event)!) {
      const value = evaluate(effect, next);
      if (!model.inDomain(field, value)) return { kind: 'out-of-domain', events: branch.events, field, value, event };
      after[field] = value as number | string;
    }
    next = after;
  }
  return { kind: 'done', events: branch.events, to: keyOf(next) };
}

/** The shortest sequence of steps from the initial state to a reachable one. */
export function pathTo(exploration: Exploration, key: string): Step[] {
  const steps: Step[] = [];
  for (let at = key, link = exploration.parent.get(at); link; at = link.from, link = exploration.parent.get(at)) {
    steps.unshift({ command: link.command, events: link.events, state: exploration.states.get(at)! });
  }
  return steps;
}

/** Explores the state space and reports what is wrong in it. */
export function checkSemantics(spec: SemanticsSpec, options: { maxStates?: number } = {}): SemanticsReport {
  const run = explore(spec, options);
  const findings = [
    ...brokenInvariants(run),
    ...outOfDomain(run),
    ...unusedPaths(run),
    ...(spec.ends?.length ? traps(run, new Set(spec.ends)) : []),
  ];
  const transitions = run.outcomes.filter(o => o.outcome.kind === 'done').length;
  return { states: run.states.size, transitions, findings };
}

type Done = Exploration['outcomes'][number] & { outcome: Extract<Outcome, { kind: 'done' }> };
const isDone = (o: Exploration['outcomes'][number]): o is Done => o.outcome.kind === 'done';

function brokenInvariants(run: Exploration): SemanticsFinding[] {
  return run.model.invariants.flatMap(([name, invariant]) => {
    const broken = [...run.states.keys()].find(key => !holds(invariant, run.states.get(key)!));
    return broken === undefined ? [] : [{ kind: 'invariant' as const, invariant: name, trace: pathTo(run, broken) }];
  });
}

/** One finding per event and field, at the first (shortest) place it happens. */
function outOfDomain(run: Exploration): SemanticsFinding[] {
  const findings: SemanticsFinding[] = [];
  const reported = new Set<string>();
  for (const { from, command, outcome } of run.outcomes) {
    if (outcome.kind !== 'out-of-domain' || reported.has(outcome.event + ' ' + outcome.field)) continue;
    reported.add(outcome.event + ' ' + outcome.field);
    findings.push({
      kind: 'out-of-domain', field: outcome.field, value: outcome.value, event: outcome.event,
      trace: [...pathTo(run, from), { command, events: outcome.events, state: run.states.get(from)! }],
    });
  }
  return findings;
}

/** Commands that never succeed or fall through every branch, refusals never given, events never emitted. */
function unusedPaths(run: Exploration): SemanticsFinding[] {
  const findings: SemanticsFinding[] = [];
  for (const command of run.model.commands) {
    const mine = run.outcomes.filter(o => o.command === command.name);
    const stuck = mine.find(o => o.outcome.kind === 'no-branch');
    if (stuck) findings.push({ kind: 'no-branch', command: command.name, trace: pathTo(run, stuck.from) });
    if (!mine.some(isDone)) findings.push({ kind: 'dead-command', command: command.name });
    for (const [code] of command.rejects) {
      if (!mine.some(o => o.outcome.kind === 'refused' && o.outcome.code === code)) {
        findings.push({ kind: 'unreachable-rejection', command: command.name, code });
      }
    }
  }
  const emitted = new Set(run.outcomes.filter(isDone).flatMap(o => o.outcome.events));
  for (const event of run.model.events.keys()) {
    if (!emitted.has(event)) findings.push({ kind: 'unreached-event', event });
  }
  return findings;
}

/** A reachable state from which no path still emits a lifecycle end; the first one found. */
function traps(run: Exploration, ends: Set<string>): SemanticsFinding[] {
  const done = run.outcomes.filter(isDone);
  const canEnd = new Set(done.filter(o => o.outcome.events.some(e => ends.has(e))).map(o => o.from));
  for (let grew = true; grew; ) {
    grew = false;
    for (const o of done) {
      if (!canEnd.has(o.from) && canEnd.has(o.outcome.to)) {
        canEnd.add(o.from);
        grew = true;
      }
    }
  }
  const trapped = [...run.states.keys()].find(k => !canEnd.has(k));
  return trapped === undefined ? [] : [{ kind: 'trap', trace: pathTo(run, trapped) }];
}
