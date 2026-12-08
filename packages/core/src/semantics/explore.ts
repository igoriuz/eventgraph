import { evaluate, holds, namesIn, parseExpr as parseRaw, type Expr, type State } from './expr.js';

// Walking the state space of a behaviour spec; check.ts judges what it finds.

/**
 * The behaviour of one aggregate, as written next to the model: finite state,
 * refusals and outcomes per command, the state change per event, invariants.
 */
export interface SemanticsSpec {
  /** Field → enum values, or an integer range "min..max". */
  state: Record<string, string[] | string>;
  initial: State;
  commands: Record<string, {
    /**
     * Refusal code → the condition under which it is the answer; the first that holds wins.
     * The whole condition `input` (INPUT_ONLY) marks a refusal only the command's input or the caller decides.
     */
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

export interface Compiled {
  commands: Array<{
    name: string;
    rejects: Array<[string, Expr]>;
    /** Codes whose condition is input: never the answer in a state, and not expected to be. */
    inputOnly: string[];
    emits: Array<{ when?: Expr; events: string[] }>;
    byPolicyOnly: boolean;
  }>;
  events: Map<string, Array<[string, Expr]>>;
  invariants: Array<[string, Expr]>;
  inDomain: (field: string, value: unknown) => boolean;
  /** The spec's own fields, without the queues the checker adds. */
  fields: string[];
  policies: NonNullable<SemanticsSpec['policies']>;
}

/**
 * A refusal written with the whole condition `input` depends only on the
 * command's input or on who asks (a wrong token, not the host): no state makes
 * it the answer, and the check does not expect one to.
 */
export const INPUT_ONLY = 'input';
export const isInputOnly = (condition: unknown) => String(condition).trim() === INPUT_ONLY;
/** The refusal's condition as the state sees it: an input-only one never holds. */
export const stateCondition = (condition: unknown) => (isInputOnly(condition) ? 'false' : String(condition));

function compile(spec: SemanticsSpec): Compiled {
  const known = new Set(['true', 'false', ...Object.keys(spec.state)]);
  for (const domain of Object.values(spec.state)) if (Array.isArray(domain)) domain.forEach(v => known.add(String(v)));
  // A misspelt literal would otherwise be a different literal, and silently false.
  const parseExpr = (source: string): Expr => {
    const expr = parseRaw(source);
    const unknown = namesIn(expr).find(name => !known.has(name));
    if (unknown === INPUT_ONLY) throw new Error(`"${INPUT_ONLY}" stands alone in "${source}": as the whole condition it marks a refusal only the command's input or the caller decides`);
    if (unknown) throw new Error(`"${unknown}" in "${source}" is neither a state field nor one of their values`);
    return expr;
  };
  const domains = new Map(Object.entries(spec.state).map(([field, domain]) => {
    // A plain name, as conditions write it; it also keeps clear of the queues ("pending <policy>").
    if (!/^[A-Za-z_][\w-]*$/.test(field)) throw new Error(`field "${field}" is not a name a condition can use`);
    if (field === INPUT_ONLY) throw new Error(`field "${field}" is reserved: a refusal whose whole condition is ${INPUT_ONLY} depends only on the command's input`);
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
    rejects: Object.entries(command.rejects ?? {}).map(([code, source]): [string, Expr] => [code, parseExpr(stateCondition(source))]),
    inputOnly: Object.entries(command.rejects ?? {}).filter(([, source]) => isInputOnly(source)).map(([code]) => code),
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
  return { commands, events, invariants, policies, fields: [...domains.keys()], inDomain: (field, value) => domains.get(field)!(value) };
}

const keyOf = (state: State) => JSON.stringify(state);

/** What one command, or one delivery of a queued policy, does in one state. */
export type Outcome =
  | { kind: 'refused'; code: string }
  | { kind: 'no-branch' }
  | { kind: 'out-of-domain'; events: string[]; field: string; value: unknown; event: string }
  | {
      kind: 'done';
      events: string[];
      /** The state after, and its key. */
      to: string;
      state: State;
      /** Every command the step ran, its own first, then those policies ran inside it; refused ones with their code. */
      ran: Array<{ command: string; refused?: string }>;
      refusedPolicies: Array<{ policy: string; code: string }>;
    };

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
export const MAX_PENDING = 2;
export const pendingField = (policy: string) => 'pending ' + policy;
export const deliverCommand = (policy: string) => 'deliver ' + policy;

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
    states.set(outcome.to, outcome.state);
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
        const again = run(model, p.invoke, outcome.state);
        const own = (s: State) => JSON.stringify(model.fields.map(f => s[f]));
        if (again.kind === 'done' && own(again.state) !== own(outcome.state)) {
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
  if (outcome.kind === 'refused') {
    return { kind: 'done', events: [], to: keyOf(state), state, ran: [{ command: policy.invoke, refused: outcome.code }], refusedPolicies: [{ policy: policy.name, code: outcome.code }] };
  }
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
  const ran: Array<{ command: string; refused?: string }> = [{ command: name }];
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
      if (inner.kind === 'refused') {
        refusedPolicies.push({ policy: p.name, code: inner.code });
        ran.push({ command: p.invoke, refused: inner.code });
      } else if (inner.kind === 'done') {
        next = inner.state;
        events.push(...inner.events);
        refusedPolicies.push(...inner.refusedPolicies);
        ran.push(...inner.ran);
      } else return inner;
    }
  }
  return { kind: 'done', events, to: keyOf(next), state: next, ran, refusedPolicies };
}

/** The shortest sequence of steps from the initial state to a reachable one. */
export function pathTo(exploration: Exploration, key: string): Step[] {
  const steps: Step[] = [];
  for (let at = key, link = exploration.parent.get(at); link; at = link.from, link = exploration.parent.get(at)) {
    steps.unshift({ command: link.command, events: link.events, state: exploration.states.get(at)! });
  }
  return steps;
}

