import { MAX_PENDING, deliverCommand, pendingField, stateCondition, type SemanticsSpec } from './explore.js';
import { parseExpr, substitute, type Expr } from './expr.js';

/**
 * Writes an aggregate's behaviour as a Quint module, so an established checker
 * (Quint's simulator, or Apalache through \`quint verify\`) can check the same
 * properties independently of eventgraph's own explorer.
 *
 * Every field becomes a variable, every value of an enum field a string. Each
 * emits branch of a command becomes one action: enabled when no refusal holds,
 * its own condition holds and no earlier branch's does; the events' effects
 * are composed into one assignment per field. Refusals change nothing, so
 * they are simply the states in which the action is not enabled.
 *
 * Policies follow eventgraph's own explorer. A same_transaction policy runs
 * inside the action that sets it off: every combination of the branches the
 * step can take (including the policy's command being refused, which leaves the
 * state as it was) is one action, its conditions read the state the earlier
 * events left. Any other policy gets a queue, a counter variable up to
 * MAX_PENDING, and one `deliver` action per outcome.
 */

const RESERVED = new Set(['module', 'import', 'export', 'from', 'as', 'const', 'var', 'val', 'def', 'pure', 'action', 'run', 'temporal', 'nondet', 'assume', 'type', 'if', 'else', 'all', 'any', 'and', 'or', 'not', 'iff', 'implies', 'match', 'init', 'step', 'Set', 'List', 'Map', 'Int', 'Bool', 'str', 'int', 'bool', 'true', 'false',
  // Built-in operators a variable may not shadow.
  'set', 'get', 'put', 'keys', 'contains', 'in', 'size', 'map', 'filter', 'fold', 'exists', 'forall', 'union', 'head', 'tail', 'length', 'append', 'concat', 'range', 'to', 'fail', 'assert', 'next', 'always', 'eventually', 'enabled', 'orKeep', 'mustChange', 'weakFair', 'strongFair', 'then', 'reps', 'expect', 'with', 'nth', 'replaceAt', 'slice', 'indices', 'select', 'foldl', 'foldr', 'flatten', 'powerset', 'subseteq', 'exclude', 'intersect', 'isFinite', 'chooseSome', 'oneOf', 'getOnlyElement', 'allLists', 'allListsUpTo', 'setOfMaps', 'mapBy', 'setToMap', 'iadd', 'isub', 'imul', 'idiv', 'imod', 'ipow', 'ilt', 'igt', 'ilte', 'igte', 'iuminus', 'eq', 'neq', 'item', 'tuples', 'field', 'fieldNames', 'with', 'label', 'q', 'debug']);

export function quintName(id: string): string {
  const words = id.split(/[^A-Za-z0-9]+/).filter(Boolean).map(w => (/^[A-Z0-9]+$/.test(w) ? w.toLowerCase() : w));
  const name = words.map((w, i) => (i === 0 ? w[0]!.toLowerCase() + w.slice(1) : w[0]!.toUpperCase() + w.slice(1))).join('');
  const safe = /^[0-9]/.test(name) ? 'n' + name : name;
  return RESERVED.has(safe) ? safe + '_' : safe;
}

function printer(fields: Set<string>) {
  const print = (expr: Expr): string => {
    switch (expr.kind) {
      case 'num': return String(expr.value);
      case 'name':
        if (expr.name === 'true' || expr.name === 'false') return expr.name;
        return fields.has(expr.name) ? quintName(expr.name) : JSON.stringify(expr.name);
      case 'list': return 'Set(' + expr.items.map(print).join(', ') + ')';
      case 'not': return 'not(' + print(expr.operand) + ')';
      case 'if': return '(if (' + print(expr.cond) + ') ' + print(expr.then) + ' else ' + print(expr.else) + ')';
      case 'binary':
        if (expr.op === 'in') return print(expr.right) + '.contains(' + print(expr.left) + ')';
        return '(' + print(expr.left) + ' ' + expr.op + ' ' + print(expr.right) + ')';
    }
  };
  return print;
}

/** One way through a step: what must hold in the state before it, and what each field becomes. */
export interface Path {
  guards: Expr[];
  env: Map<string, Expr>;
  trail: string[];
}

const not = (e: Expr): Expr => ({ kind: 'not', operand: e });
const anyOf = (es: Expr[]): Expr => es.reduce((left, right) => ({ kind: 'binary', op: 'or', left, right }));
const name = (n: string): Expr => ({ kind: 'name', name: n });
const num = (value: number): Expr => ({ kind: 'num', value });

/**
 * Every way a command can go from the state the env describes, with the sync
 * policies its events set off and the queues they fill, as the explorer runs it.
 * A refused top-level command is no step at all; a refused policy command
 * leaves the state as it was.
 */
function paths(spec: SemanticsSpec, command: string, env: Map<string, Expr>, refused: 'block' | 'keep', depth = 0): Path[] {
  const c = spec.commands[command]!;
  const refusals = Object.values(c.rejects ?? {}).map(s => substitute(parseExpr(stateCondition(s)), env));
  const out: Path[] = refused === 'keep' && refusals.length > 0 ? [{ guards: [anyOf(refusals)], env, trail: [command + ' refused'] }] : [];
  const earlier: Expr[] = [];
  for (const branch of c.emits) {
    const when = branch.when === undefined ? undefined : substitute(parseExpr(String(branch.when)), env);
    let ways: Path[] = [{
      guards: [...refusals.map(not), ...earlier.map(not), ...(when ? [when] : [])],
      env,
      trail: [command + (branch.when ? ' when ' + branch.when : '') + ' -> ' + (branch.events.join(', ') || 'no event')],
    }];
    for (const event of branch.events) {
      // Each effect reads the state the previous event left.
      ways = ways.map(w => {
        const next = new Map(w.env);
        for (const [field, source] of Object.entries(spec.events[event] ?? {})) next.set(field, substitute(parseExpr(String(source)), w.env));
        return { ...w, env: next };
      });
      for (const p of (spec.policies ?? []).filter(p => p.on === event)) {
        if (!p.sync) {
          const field = pendingField(p.name);
          ways = ways.map(w => {
            const more: Expr = { kind: 'binary', op: '+', left: w.env.get(field)!, right: num(1) };
            const capped: Expr = { kind: 'if', cond: { kind: 'binary', op: '>', left: more, right: num(MAX_PENDING) }, then: num(MAX_PENDING), else: more };
            return { ...w, env: new Map(w.env).set(field, capped) };
          });
          continue;
        }
        if (depth > 8) throw new Error(`policy "${p.name}" sets itself off without end`);
        ways = ways.flatMap(w => paths(spec, p.invoke, w.env, 'keep', depth + 1).map(inner => ({
          guards: [...w.guards, ...inner.guards],
          env: inner.env,
          trail: [...w.trail, 'policy ' + p.name + ': ' + inner.trail.join('; ')],
        })));
      }
    }
    out.push(...ways);
    // The explorer takes the first branch that applies: one without a condition ends the list.
    if (!when) break;
    earlier.push(when);
  }
  return out;
}

/**
 * The behaviour as guarded transitions: per step (a command tried directly, or
 * a delivery from a policy's queue) every way it can go. renderQuint prints
 * them; a test replays them against the explorer.
 */
export function transitions(spec: SemanticsSpec): { fields: string[]; queues: Set<string>; steps: Array<{ label: string; ways: Path[] }> } {
  const policies = spec.policies ?? [];
  for (const p of policies) {
    if (!spec.events[p.on]) throw new Error(`policy "${p.name}" reacts to "${p.on}", which has no effects entry`);
    if (!spec.commands[p.invoke]) throw new Error(`policy "${p.name}" invokes "${p.invoke}", which is not a command here`);
  }
  const queued = policies.filter(p => !p.sync);
  const fields = [...Object.keys(spec.state), ...queued.map(p => pendingField(p.name))];
  const isQueue = new Set(queued.map(p => pendingField(p.name)));
  const identity = () => new Map<string, Expr>(fields.map(f => [f, name(f)]));
  const steps: Array<{ label: string; ways: Path[] }> = [];
  for (const [command, c] of Object.entries(spec.commands)) {
    // A command only a policy issues is never tried on its own.
    if (!c.byPolicyOnly) steps.push({ label: command, ways: paths(spec, command, identity(), 'block') });
  }
  for (const p of queued) {
    // A delivery takes one from the queue; a refusal still uses it up.
    const field = pendingField(p.name);
    const taken = identity().set(field, { kind: 'binary', op: '-', left: name(field), right: num(1) });
    const ready: Expr = { kind: 'binary', op: '>', left: name(field), right: num(0) };
    steps.push({ label: deliverCommand(p.name), ways: paths(spec, p.invoke, taken, 'keep').map(w => ({ ...w, guards: [ready, ...w.guards] })) });
  }
  return { fields, queues: isQueue, steps };
}

/** A range is an int; a list of values is a bool, int or str by what YAML gave its values. */
function typeOf(field: string, domain: string[] | string): string {
  if (!Array.isArray(domain)) return 'int';
  const kinds = new Set(domain.map(v => typeof v));
  if (kinds.size > 1) throw new Error(`field "${field}" mixes ${[...kinds].join(' and ')} values, which Quint cannot hold in one variable`);
  const kind = [...kinds][0];
  return kind === 'boolean' ? 'bool' : kind === 'number' ? 'int' : 'str';
}

export function renderQuint(spec: SemanticsSpec, moduleName: string): string {
  const { fields, queues: isQueue, steps } = transitions(spec);
  // Quint has one namespace per module; two of ours may meet in it.
  const taken = new Map<string, string>([['inDomain', 'the range check'], ['allInvariants', 'the joined invariants'], ['stay', 'the stutter step']]);
  for (const own of [...fields, ...steps.map(s => s.label), ...Object.keys(spec.invariants ?? {})]) {
    const id = quintName(own);
    if (taken.has(id)) throw new Error(`"${taken.get(id)}" and "${own}" both become the Quint name "${id}"`);
    taken.set(id, own);
  }
  const print = printer(new Set(fields));
  const domain = (field: string, value: string) => {
    if (isQueue.has(field)) return '(' + value + ' >= 0 and ' + value + ' <= ' + MAX_PENDING + ')';
    const d = spec.state[field]!;
    if (Array.isArray(d)) return 'Set(' + d.map(v => JSON.stringify(v)).join(', ') + ').contains(' + value + ')';
    const [min, max] = String(d).split('..');
    return '(' + value + ' >= ' + min + ' and ' + value + ' <= ' + max + ')';
  };
  const literal = (v: unknown) => (typeof v === 'number' ? String(v) : JSON.stringify(v));
  const initial = (f: string) => (isQueue.has(f) ? '0' : literal(spec.initial[f]));

  const actions: string[] = [];
  const stepNames: string[] = [];
  for (const { label, ways } of steps) {
    const ids = ways.map((_, i) => quintName(label) + (ways.length > 1 ? '_' + (i + 1) : ''));
    ways.forEach((way, i) => actions.push(
      '  // ' + way.trail.join('; '),
      '  action ' + ids[i] + ' = all {',
      ...way.guards.map(g => '    ' + print(g) + ','),
      ...fields.map(f => '    ' + quintName(f) + "' = " + print(way.env.get(f)!) + ','),
      '  }',
      '',
    ));
    if (ids.length > 1) actions.push('  action ' + quintName(label) + ' = any { ' + ids.join(', ') + ' }', '');
    if (ids.length > 0) stepNames.push(quintName(label));
  }

  const invariants = Object.entries(spec.invariants ?? {}).map(([n, source]) => ({ id: quintName(n), body: print(parseExpr(source)) }));
  return [
    '// Generated by eventgraph from the behaviour of ' + moduleName + '. Do not edit: change the model and run',
    '// eventgraph quint <aggregate> -o <this file>.',
    '//   quint run ' + moduleName + '.qnt --invariant=allInvariants      (random simulation)',
    '//   quint verify ' + moduleName + '.qnt --invariant=allInvariants   (bounded model checking with Apalache)',
    'module ' + quintName(moduleName) + ' {',
    ...fields.map(f => '  var ' + quintName(f) + ': ' + (isQueue.has(f) ? 'int' : typeOf(f, spec.state[f]!))),
    '',
    '  action init = all {',
    ...fields.map(f => '    ' + quintName(f) + "' = " + initial(f) + ','),
    '  }',
    '',
    ...actions,
    '  // An ended lifecycle stays as it is instead of deadlocking Apalache; whether an',
    '  // end stays reachable is eventgraph check\'s lifecycle-trap.',
    '  action stay = all {',
    ...fields.map(f => '    ' + quintName(f) + "' = " + quintName(f) + ','),
    '  }',
    '',
    '  action step = any {',
    ...stepNames.map(c => '    ' + c + ','),
    '    stay,',
    '  }',
    '',
    '  // Every field stays within what the state declares.',
    '  val inDomain = and {',
    ...fields.map(f => '    ' + domain(f, quintName(f)) + ','),
    '  }',
    ...invariants.flatMap(i => ['', '  val ' + i.id + ' = ' + i.body]),
    '',
    '  val allInvariants = and {',
    '    inDomain,',
    ...invariants.map(i => '    ' + i.id + ','),
    '  }',
    '}',
    '',
  ].join('\n');
}
