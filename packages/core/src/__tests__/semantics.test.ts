import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { checkSemantics } from '../semantics/check.js';
import type { SemanticsSpec } from '../semantics/explore.js';
import { evaluate, parseExpr } from '../semantics/expr.js';
import { replayTable } from '../semantics/traces.js';

const formox = (): SemanticsSpec =>
  parse(readFileSync(join(import.meta.dirname, 'fixtures/formox-workout-session.yaml'), 'utf-8'));

describe('expression language', () => {
  const state = { phase: 'warm-up', done: 2 };
  it.each([
    ['phase == warm-up', true],
    ['phase in [none, finished]', false],
    ['done - 1 >= 1 and not (phase == none)', true],
    ['phase == finished implies done > 5', true],
    ['if done == 2 then done + 1 else 0', 3],
  ])('%s', (source, expected) => {
    expect(evaluate(parseExpr(source), state)).toBe(expected);
  });

  it('rejects what it cannot read', () => {
    expect(() => parseExpr('done +')).toThrow();
    expect(() => parseExpr('done ; 1')).toThrow(/cannot read/);
    expect(() => evaluate(parseExpr('phase + 1'), state)).toThrow(/expected a number/);
  });
});

describe('replay table', () => {
  it('reaches every state through a chain that starts at the initial one', () => {
    const table = replayTable(formox());
    expect(table.reachedBy[0]).toBeNull();
    table.states.forEach((state, index) => {
      let at = index;
      for (let hops = 0; table.reachedBy[at] !== null; hops++) {
        const via = table.transitions[table.reachedBy[at]!]!;
        expect(via.to).toBe(at);
        at = via.from;
        expect(hops).toBeLessThan(table.states.length);
      }
      expect(at).toBe(0);
    });
  });

  it('tries every command in every state, refusals included', () => {
    const spec = formox();
    const table = replayTable(spec);
    expect(table.transitions).toHaveLength(table.states.length * Object.keys(spec.commands).length);
    expect(table.transitions.some(t => t.refused === 'STEP_NOT_ALLOWED')).toBe(true);
    expect(table.events).toEqual(Object.keys(spec.events));
  });
});

describe('bounded checker on the Formox workout session', () => {
  it('finds nothing in the corrected model', () => {
    const report = checkSemantics(formox());
    expect(report.findings).toEqual([]);
    expect(report.states).toBeGreaterThan(20);
  });

  it('finds the first draft\'s out-of-range write with the shortest trace', () => {
    const spec = formox();
    spec.events['exercise-skipped'] = { exercise: 'exercise + 1', set: '0' };
    const [finding] = checkSemantics(spec).findings;
    expect(finding).toMatchObject({ kind: 'out-of-domain', field: 'exercise', value: 2, event: 'exercise-skipped' });
    expect(finding!.kind === 'out-of-domain' && finding.trace.map(s => s.command))
      .toEqual(['begin-session', 'complete-warm-up', 'skip-exercise', 'skip-exercise']);
  });

  it('finds the first draft\'s violated invariant: skipping everything finishes a session without sets', () => {
    const spec = formox();
    spec.commands['skip-exercise']!.emits = [
      { when: 'exercise == 1', events: ['exercise-skipped', 'session-finished'] },
      { events: ['exercise-skipped'] },
    ];
    const findings = checkSemantics(spec).findings;
    expect(findings[0]).toMatchObject({ kind: 'invariant', invariant: 'finished-has-sets' });
    expect(findings[0]!.kind === 'invariant' && findings[0]!.trace.at(-1)!.state).toMatchObject({ phase: 'finished', done: 0 });
  });

  it('finds a dead command, an unreachable refusal and an unemitted event', () => {
    const spec = formox();
    spec.commands['end-rest']!.rejects = { STEP_NOT_ALLOWED: 'phase != resting', NEVER: 'done > 4' };
    spec.commands['extend-rest']!.rejects = { STEP_NOT_ALLOWED: 'true' };
    const kinds = checkSemantics(spec).findings.map(f => f.kind + ':' + ('command' in f ? f.command : 'event' in f ? f.event : ''));
    expect(kinds).toEqual(expect.arrayContaining([
      'dead-command:extend-rest', 'unreachable-rejection:end-rest', 'unreached-event:rest-extended',
    ]));
  });

  it('finds a trap: a state from which the session can no longer end', () => {
    const spec = formox();
    spec.events['set-taken-back'] = { phase: 'warm-up', done: 'done - 1' };
    spec.commands['end-workout-early']!.rejects = { NO_ACTIVE_WORKOUT: 'phase in [none, finished, warm-up]' };
    spec.commands['complete-warm-up']!.rejects = { STEP_NOT_ALLOWED: 'phase != warm-up or done > 0' };
    expect(checkSemantics(spec).findings.map(f => f.kind)).toContain('trap');
  });

  it('refuses a model that names a field it does not declare', () => {
    const spec = formox();
    spec.events['set-logged'] = { reps: '1' };
    expect(() => checkSemantics(spec)).toThrow(/unknown field "reps"/);
  });
});
