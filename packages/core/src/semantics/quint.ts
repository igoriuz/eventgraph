import type { SemanticsSpec } from './check.js';
import { parseExpr, type Expr } from './expr.js';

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

function substitute(expr: Expr, env: Map<string, Expr>): Expr {
  switch (expr.kind) {
    case 'num': return expr;
    case 'name': return env.get(expr.name) ?? expr;
    case 'list': return { ...expr, items: expr.items.map(e => substitute(e, env)) };
    case 'not': return { ...expr, operand: substitute(expr.operand, env) };
    case 'if': return { ...expr, cond: substitute(expr.cond, env), then: substitute(expr.then, env), else: substitute(expr.else, env) };
    case 'binary': return { ...expr, left: substitute(expr.left, env), right: substitute(expr.right, env) };
  }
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

export function renderQuint(spec: SemanticsSpec, moduleName: string): string {
  const fields = Object.keys(spec.state);
  const print = printer(new Set(fields));
  const domain = (field: string, value: string) => {
    const d = spec.state[field]!;
    if (Array.isArray(d)) return 'Set(' + d.map(v => JSON.stringify(v)).join(', ') + ').contains(' + value + ')';
    const [min, max] = String(d).split('..');
    return '(' + value + ' >= ' + min + ' and ' + value + ' <= ' + max + ')';
  };
  const literal = (v: unknown) => (typeof v === 'number' ? String(v) : JSON.stringify(v));

  const actions: string[] = [];
  const commandNames: string[] = [];
  for (const [name, command] of Object.entries(spec.commands)) {
    const refusals = Object.values(command.rejects ?? {}).map(c => print(parseExpr(c)));
    const earlier: string[] = [];
    const branches: string[] = [];
    command.emits.forEach((branch, i) => {
      // The events' effects, composed: each reads the state the previous one left.
      let env = new Map<string, Expr>(fields.map(f => [f, { kind: 'name', name: f } as Expr]));
      for (const event of branch.events) {
        const next = new Map(env);
        for (const [field, source] of Object.entries(spec.events[event] ?? {})) next.set(field, substitute(parseExpr(String(source)), env));
        env = next;
      }
      const when = branch.when === undefined ? undefined : print(parseExpr(branch.when));
      const guards = [...refusals.map(r => 'not(' + r + ')'), ...earlier.map(e => 'not(' + e + ')'), ...(when ? [when] : [])];
      if (when) earlier.push(when);
      const id = quintName(name) + (command.emits.length > 1 ? '_' + (i + 1) : '');
      branches.push(id);
      actions.push(
        '  // ' + name + (branch.when ? ' when ' + branch.when : '') + ' -> ' + (branch.events.join(', ') || 'no event'),
        '  action ' + id + ' = all {',
        ...guards.map(g => '    ' + g + ','),
        ...fields.map(f => '    ' + quintName(f) + "' = " + print(env.get(f)!) + ','),
        '  }',
        '',
      );
    });
    if (branches.length > 1) actions.push('  action ' + quintName(name) + ' = any { ' + branches.join(', ') + ' }', '');
    if (branches.length > 0) commandNames.push(quintName(name));
  }

  const invariants = Object.entries(spec.invariants ?? {}).map(([name, source]) => ({ id: quintName(name), body: print(parseExpr(source)) }));
  return [
    '// Generated by eventgraph from the behaviour of ' + moduleName + '. Do not edit: change the model and run',
    '// eventgraph quint <aggregate> -o <this file>.',
    '//   quint run ' + moduleName + '.qnt --invariant=allInvariants      (random simulation)',
    '//   quint verify ' + moduleName + '.qnt --invariant=allInvariants   (bounded model checking with Apalache)',
    'module ' + quintName(moduleName) + ' {',
    ...fields.map(f => '  var ' + quintName(f) + ': ' + (Array.isArray(spec.state[f]) ? 'str' : 'int')),
    '',
    '  action init = all {',
    ...fields.map(f => '    ' + quintName(f) + "' = " + literal(spec.initial[f]) + ','),
    '  }',
    '',
    ...actions,
    '  action step = any {',
    ...commandNames.map(c => '    ' + c + ','),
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
