/**
 * The expression language of model semantics: guards, effects and invariants.
 *
 * Deliberately small so that every check terminates and every state space is
 * finite: integers, enum literals, field names, + and -, comparisons, "in"
 * lists, and/or/not/implies, and if-then-else. No calls, no loops, no strings
 * beyond enum literals.
 */

export type Value = number | string | boolean | Value[];
export type State = Record<string, number | string>;

export type Expr =
  | { kind: 'num'; value: number }
  | { kind: 'name'; name: string }
  | { kind: 'list'; items: Expr[] }
  | { kind: 'not'; operand: Expr }
  | { kind: 'binary'; op: string; left: Expr; right: Expr }
  | { kind: 'if'; cond: Expr; then: Expr; else: Expr };

const TOKEN = /\s*(\d+|[A-Za-z_][\w-]*|==|!=|<=|>=|[<>+\-()[\],])/y;
const KEYWORDS = new Set(['and', 'or', 'not', 'implies', 'in', 'if', 'then', 'else', 'true', 'false']);

function tokenize(source: string): string[] {
  const tokens: string[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < source.length) {
    if (/^\s*$/.test(source.slice(TOKEN.lastIndex))) break;
    const start = TOKEN.lastIndex;
    const match = TOKEN.exec(source);
    if (!match) throw new Error(`cannot read "${source.slice(start).trim()}" in "${source}"`);
    tokens.push(match[1]!);
  }
  return tokens;
}

/**
 * Parses an expression. A name with a hyphen is one token, so "warm-up" is an
 * enum literal; subtraction needs spaces around the minus ("done - 1").
 */
export function parseExpr(source: string): Expr {
  const tokens = tokenize(String(source));
  let i = 0;
  const peek = () => tokens[i];
  const take = (expected?: string) => {
    const token = tokens[i++];
    if (token === undefined || (expected && token !== expected)) {
      throw new Error(`expected ${expected ?? 'more'} in "${source}"`);
    }
    return token;
  };

  const expr = (): Expr => {
    if (peek() === 'if') {
      take('if');
      const cond = expr();
      take('then');
      const then = expr();
      take('else');
      return { kind: 'if', cond, then, else: expr() };
    }
    return implies();
  };
  const implies = (): Expr => {
    const left = or();
    return peek() === 'implies' ? (take(), { kind: 'binary', op: 'implies', left, right: implies() }) : left;
  };
  const chain = (next: () => Expr, ops: string[]) => (): Expr => {
    let left = next();
    while (ops.includes(peek() ?? '')) left = { kind: 'binary', op: take(), left, right: next() };
    return left;
  };
  const not = (): Expr => (peek() === 'not' ? (take(), { kind: 'not', operand: not() }) : compare());
  const and = chain(not, ['and']);
  const or = chain(and, ['or']);
  const sum = (): Expr => chain(atom, ['+', '-'])();
  const compare = (): Expr => {
    const left = sum();
    const op = peek();
    if (op && ['==', '!=', '<', '<=', '>', '>=', 'in'].includes(op)) {
      take();
      return { kind: 'binary', op, left, right: sum() };
    }
    return left;
  };
  const atom = (): Expr => {
    const token = take();
    if (token === '(') {
      const inner = expr();
      take(')');
      return inner;
    }
    if (token === '[') {
      const items: Expr[] = [];
      while (peek() !== ']') {
        items.push(expr());
        if (peek() === ',') take(',');
      }
      take(']');
      return { kind: 'list', items };
    }
    if (/^\d+$/.test(token)) return { kind: 'num', value: Number(token) };
    if (KEYWORDS.has(token) && token !== 'true' && token !== 'false') throw new Error(`unexpected "${token}" in "${source}"`);
    return { kind: 'name', name: token };
  };

  const result = expr();
  if (i < tokens.length) throw new Error(`unexpected "${tokens[i]}" in "${source}"`);
  return result;
}

/** Replaces names by expressions, e.g. fields by what an earlier event set them to. */
export function substitute(expr: Expr, env: Map<string, Expr>): Expr {
  switch (expr.kind) {
    case 'num': return expr;
    case 'name': return env.get(expr.name) ?? expr;
    case 'list': return { ...expr, items: expr.items.map(e => substitute(e, env)) };
    case 'not': return { ...expr, operand: substitute(expr.operand, env) };
    case 'if': return { ...expr, cond: substitute(expr.cond, env), then: substitute(expr.then, env), else: substitute(expr.else, env) };
    case 'binary': return { ...expr, left: substitute(expr.left, env), right: substitute(expr.right, env) };
  }
}

/** Back to source, fully parenthesised, so it parses to the same tree. */
export function toSource(expr: Expr): string {
  switch (expr.kind) {
    case 'num': return String(expr.value);
    case 'name': return expr.name;
    case 'list': return '[' + expr.items.map(toSource).join(', ') + ']';
    case 'not': return 'not (' + toSource(expr.operand) + ')';
    case 'if': return '(if ' + toSource(expr.cond) + ' then ' + toSource(expr.then) + ' else ' + toSource(expr.else) + ')';
    case 'binary': return '(' + toSource(expr.left) + ' ' + expr.op + ' ' + toSource(expr.right) + ')';
  }
}

/** Every name an expression mentions: fields and enum literals alike. */
export function namesIn(expr: Expr): string[] {
  switch (expr.kind) {
    case 'num': return [];
    case 'name': return [expr.name];
    case 'list': return expr.items.flatMap(namesIn);
    case 'not': return namesIn(expr.operand);
    case 'if': return [...namesIn(expr.cond), ...namesIn(expr.then), ...namesIn(expr.else)];
    case 'binary': return [...namesIn(expr.left), ...namesIn(expr.right)];
  }
}

/** A name is a state field when the state has one, else an enum literal. */
export function evaluate(expr: Expr, state: State): Value {
  switch (expr.kind) {
    case 'num':
      return expr.value;
    case 'name':
      if (expr.name === 'true') return true;
      if (expr.name === 'false') return false;
      return expr.name in state ? state[expr.name]! : expr.name;
    case 'list':
      return expr.items.map(item => evaluate(item, state));
    case 'not':
      return !truthy(evaluate(expr.operand, state));
    case 'if':
      return truthy(evaluate(expr.cond, state)) ? evaluate(expr.then, state) : evaluate(expr.else, state);
    case 'binary': {
      if (expr.op === 'and') return truthy(evaluate(expr.left, state)) && truthy(evaluate(expr.right, state));
      if (expr.op === 'or') return truthy(evaluate(expr.left, state)) || truthy(evaluate(expr.right, state));
      if (expr.op === 'implies') return !truthy(evaluate(expr.left, state)) || truthy(evaluate(expr.right, state));
      const left = evaluate(expr.left, state);
      const right = evaluate(expr.right, state);
      switch (expr.op) {
        case '==': return left === right;
        case '!=': return left !== right;
        case 'in': return Array.isArray(right) && right.includes(left);
        case '+': return number(left) + number(right);
        case '-': return number(left) - number(right);
        case '<': return number(left) < number(right);
        case '<=': return number(left) <= number(right);
        case '>': return number(left) > number(right);
        case '>=': return number(left) >= number(right);
      }
    }
  }
  throw new Error('unknown expression');
}

function truthy(value: Value): boolean {
  if (typeof value !== 'boolean') throw new Error(`expected a condition, got ${JSON.stringify(value)}`);
  return value;
}

function number(value: Value): number {
  if (typeof value !== 'number') throw new Error(`expected a number, got ${JSON.stringify(value)}`);
  return value;
}

export const holds = (expr: Expr, state: State): boolean => truthy(evaluate(expr, state));
