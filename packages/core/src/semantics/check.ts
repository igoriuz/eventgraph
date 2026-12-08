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
    /** Only a policy issues it; nobody can try it directly. */
    byPolicyOnly?: boolean;
  }>;
  /** Event → field → new value, computed from the state before the event. */
  events: Record<string, Record<string, string>>;
  invariants?: Record<string, string>;
  /**
   * Events that end the lifecycle; from every reachable state one must stay
   * reachable. Aggregates checked together give one list each, by aggregate.
   */
  ends?: string[] | Record<string, { events: string[]; fields: string[] }>;
  /**
   * Reactions: when `on` is emitted, `invoke` runs. A sync policy runs inside
   * the same step (same_transaction); any other waits in a queue and is
   * delivered later, interleaved with everything else, once per emission.
   */
  policies?: Array<{ name: string; on: string; invoke: string; sync?: boolean; idempotent?: boolean }>;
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
  /** owner: the aggregate stuck, when several are checked together. */
  | { kind: 'trap'; owner?: string; trace: Step[] }
  /** The command passed its refusals but none of its emits branches applies. */
  | { kind: 'no-branch'; command: string; trace: Step[] }
  /** A policy's command was refused: the reaction did not happen, and nobody is told. */
  | { kind: 'policy-refused'; policy: string; code: string; trace: Step[] }
  /** A policy declared idempotent changes the state again when its delivery repeats. */
  | { kind: 'not-idempotent'; policy: string; trace: Step[] };

export interface SemanticsReport {
  states: number;
  transitions: number;
  findings: SemanticsFinding[];
}

export interface Compiled {
  commands: Array<{ name: string; rejects: Array<[string, Expr]>; emits: Array<{ when?: Expr; events: string[] }>; byPolicyOnly: boolean }>;
  events: Map<string, Array<[string, Expr]>>;
  invariants: Array<[string, Expr]>;
  inDomain: (field: string, value: unknown) => boolean;
  policies: NonNullable<SemanticsSpec['policies']>;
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
    byPolicyOnly: command.byPolicyOnly === true,
    rejects: Object.entries(command.rejects ?? {}).map(([code, source]): [string, Expr] => [code, parseExpr(String(source))]),
    emits: command.emits.map(branch => {
      for (const event of branch.events) {
        if (!events.has(event)) throw new Error(`command "${name}" emits "${event}", which has no effects entry`);
      }
      return { when: branch.when === undefined ? undefined : parseExpr(String(branch.when)), events: branch.events };
    }),
  }));
  const invariants = Object.entries(spec.invariants ?? {}).map(([name, source]): [string, Expr] => [name, parseExpr(String(source))]);
  const policies = spec.policies ?? [];
  for (const p of policies) {
    if (!events.has(p.on)) throw new Error(`policy "${p.name}" reacts to "${p.on}", which has no effects entry`);
    if (!commands.some(c => c.name === p.invoke)) throw new Error(`policy "${p.name}" invokes "${p.invoke}", which is not a command here`);
  }
  return { commands, events, invariants, policies, inDomain: (field, value) => domains.get(field)!(value) };
}

const keyOf = (state: State) => JSON.stringify(state);

/** What one command, or one delivery of a queued policy, does in one state. */
export type Outcome =
  | { kind: 'refused'; code: string }
  | { kind: 'no-branch' }
  | { kind: 'out-of-domain'; events: string[]; field: string; value: unknown; event: string }
  | { kind: 'done'; events: string[]; to: string; refusedPolicies: Array<{ policy: string; code: string }>; invoked?: string[] };

export interface Exploration {
  initial: string;
  /** Reachable states by key, in breadth-first order. */
  states: Map<string, State>;
  /** How each state was first reached; null for the initial one. */
  parent: Map<string, { from: string; command: string; events: string[] } | null>;
  /** Every command tried in every reachable state; deliveries are named "deliver <policy>". */
  outcomes: Array<{ from: string; command: string; outcome: Outcome }>;
  /** Idempotent policies whose repeated delivery changed the state, with where. */
  repeats: Array<{ policy: string; from: string; to: string }>;
  model: Compiled;
}

/** Queued deliveries per policy are counted up to this; enough to interleave two. */
const MAX_PENDING = 2;
export const pendingField = (policy: string) => 'pending ' + policy;
export const deliverCommand = (policy: string) => 'deliver ' + policy;
const withoutQueues = (state: State) => JSON.stringify(Object.entries(state).filter(([k]) => !k.startsWith('pending ')));

/**
 * Tries every command and every queued delivery in every state reachable from
 * the initial one, breadth first, so each recorded path is a shortest one.
 * Bounded by the domains and the queue bound: the state space is finite by
 * construction, and maxStates guards against a large product.
 */
export function explore(spec: SemanticsSpec, options: { maxStates?: number } = {}): Exploration {
  const model = compile(spec);
  const maxStates = options.maxStates ?? 200_000;
  for (const field of Object.keys(spec.state)) {
    if (!(field in spec.initial)) throw new Error(`initial has no value for "${field}"`);
    if (!model.inDomain(field, spec.initial[field])) throw new Error(`initial "${field}" is outside its domain`);
  }
  const start: State = { ...spec.initial };
  for (const p of model.policies) if (!p.sync) start[pendingField(p.name)] = 0;

  const initial = keyOf(start);
  const states = new Map<string, State>([[initial, start]]);
  const parent: Exploration['parent'] = new Map([[initial, null]]);
  const outcomes: Exploration['outcomes'] = [];
  const repeats: Exploration['repeats'] = [];
  const queue = [initial];
  const record = (from: string, command: string, outcome: Outcome) => {
    outcomes.push({ from, command, outcome });
    if (outcome.kind !== 'done' || states.has(outcome.to)) return;
    if (states.size >= maxStates) throw new Error(`more than ${maxStates} states: narrow the domains`);
    states.set(outcome.to, JSON.parse(outcome.to) as State);
    parent.set(outcome.to, { from, command, events: outcome.events });
    queue.push(outcome.to);
  };

  while (queue.length > 0) {
    const from = queue.shift()!;
    const state = states.get(from)!;
    for (const command of model.commands) if (!command.byPolicyOnly) record(from, command.name, run(model, command.name, state));
    for (const p of model.policies) {
      if (p.sync || (state[pendingField(p.name)] as number) === 0) continue;
      const taken = { ...state, [pendingField(p.name)]: (state[pendingField(p.name)] as number) - 1 };
      const outcome = deliver(model, p, taken);
      record(from, deliverCommand(p.name), outcome);
      if (p.idempotent && outcome.kind === 'done' && outcome.refusedPolicies.length === 0) {
        const again = run(model, p.invoke, JSON.parse(outcome.to) as State);
        if (again.kind === 'done' && withoutQueues(JSON.parse(again.to)) !== withoutQueues(JSON.parse(outcome.to))) {
          repeats.push({ policy: p.name, from, to: outcome.to });
        }
      }
    }
  }
  return { initial, states, parent, outcomes, repeats, model };
}

/** A queued policy's delivery: its command runs; a refusal still uses up the delivery. */
function deliver(model: Compiled, policy: Compiled['policies'][number], state: State): Outcome {
  const outcome = run(model, policy.invoke, state);
  if (outcome.kind === 'refused') return { kind: 'done', events: [], to: keyOf(state), refusedPolicies: [{ policy: policy.name, code: outcome.code }] };
  return outcome;
}

/** One command with everything it sets off in the same step: its events, then sync policies, depth first. */
function run(model: Compiled, name: string, state: State, depth = 0): Outcome {
  const command = model.commands.find(c => c.name === name)!;
  const refusal = command.rejects.find(([, condition]) => holds(condition, state));
  if (refusal) return { kind: 'refused', code: refusal[0] };
  const branch = command.emits.find(b => !b.when || holds(b.when, state));
  if (!branch) return { kind: 'no-branch' };

  let next: State = state;
  const events: string[] = [];
  const refusedPolicies: Array<{ policy: string; code: string }> = [];
  const invoked: string[] = [];
  for (const event of branch.events) {
    const after: State = { ...next };
    for (const [field, effect] of model.events.get(event)!) {
      const value = evaluate(effect, next);
      if (!model.inDomain(field, value)) return { kind: 'out-of-domain', events: branch.events, field, value, event };
      after[field] = value as number | string;
    }
    next = after;
    events.push(event);
    for (const p of model.policies.filter(p => p.on === event)) {
      if (!p.sync) {
        const field = pendingField(p.name);
        next = { ...next, [field]: Math.min(MAX_PENDING, (next[field] as number) + 1) };
        continue;
      }
      if (depth > 8) throw new Error(`policy "${p.name}" sets itself off without end`);
      const inner = run(model, p.invoke, next, depth + 1);
      if (inner.kind === 'refused') refusedPolicies.push({ policy: p.name, code: inner.code });
      else if (inner.kind === 'done') {
        next = JSON.parse(inner.to) as State;
        events.push(...inner.events);
        refusedPolicies.push(...inner.refusedPolicies);
        invoked.push(p.invoke, ...(inner.invoked ?? []));
      } else return inner;
    }
  }
  return { kind: 'done', events, to: keyOf(next), refusedPolicies, invoked };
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
    ...Object.entries(Array.isArray(spec.ends) ? { '': { events: spec.ends, fields: Object.keys(spec.state) } } : spec.ends ?? {})
      .filter(([, life]) => life.events.length > 0)
      .flatMap(([owner, life]) => traps(run, life, owner || undefined)),
    ...policyFindings(run),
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
  const deliveries = new Map(run.model.policies.map(p => [deliverCommand(p.name), p]));
  const refusedVia = run.outcomes.flatMap(o => (o.outcome.kind === 'done' ? o.outcome.refusedPolicies : []));
  for (const command of run.model.commands) {
    const viaPolicy = (o: Exploration['outcomes'][number]) => deliveries.get(o.command)?.invoke === command.name;
    const inSameStep = (o: Exploration['outcomes'][number]) => o.outcome.kind === 'done' && (o.outcome.invoked ?? []).includes(command.name);
    const mine = run.outcomes.filter(o => o.command === command.name || inSameStep(o) || (viaPolicy(o) && o.outcome.kind === 'done' && o.outcome.refusedPolicies.length === 0));
    const stuck = mine.find(o => o.outcome.kind === 'no-branch');
    if (stuck) findings.push({ kind: 'no-branch', command: command.name, trace: pathTo(run, stuck.from) });
    if (!mine.some(isDone)) findings.push({ kind: 'dead-command', command: command.name });
    for (const [code] of command.rejects) {
      const viaRefusal = refusedVia.some(r => r.code === code && run.model.policies.find(p => p.name === r.policy)?.invoke === command.name);
      if (!viaRefusal && !mine.some(o => o.outcome.kind === 'refused' && o.outcome.code === code)) {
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
function traps(run: Exploration, life: { events: string[]; fields: string[] }, owner?: string): SemanticsFinding[] {
  const done = run.outcomes.filter(isDone);
  const ends = new Set(life.events);
  const ending = done.filter(o => o.outcome.events.some(e => ends.has(e)));
  // The aggregate has ended wherever its own fields are as an end left them;
  // what else goes on (another aggregate, a late delivery) cannot trap it.
  const own = (key: string) => JSON.stringify(life.fields.map(f => run.states.get(key)![f]));
  const endedAs = new Set(ending.map(o => own(o.outcome.to)));
  const ended = [...run.states.keys()].filter(key => endedAs.has(own(key)));
  const canEnd = new Set([...ended, ...ending.map(o => o.from)]);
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
  return trapped === undefined ? [] : [{ kind: 'trap', ...(owner ? { owner } : {}), trace: pathTo(run, trapped) }];
}

/** Refused reactions and idempotency claims that do not hold; the first place each happens. */
function policyFindings(run: Exploration): SemanticsFinding[] {
  const findings: SemanticsFinding[] = [];
  const seen = new Set<string>();
  for (const { from, command, outcome } of run.outcomes) {
    if (outcome.kind !== 'done') continue;
    for (const { policy, code } of outcome.refusedPolicies) {
      if (seen.has(policy + ' ' + code)) continue;
      seen.add(policy + ' ' + code);
      findings.push({ kind: 'policy-refused', policy, code, trace: [...pathTo(run, from), { command, events: outcome.events, state: JSON.parse(outcome.to) as State }] });
    }
  }
  for (const policy of new Set(run.repeats.map(r => r.policy))) {
    const first = run.repeats.find(r => r.policy === policy)!;
    findings.push({ kind: 'not-idempotent', policy, trace: [...pathTo(run, first.from), { command: deliverCommand(policy), events: [], state: JSON.parse(first.to) as State }] });
  }
  return findings;
}
