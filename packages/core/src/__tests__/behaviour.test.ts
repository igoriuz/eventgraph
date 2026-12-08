import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { EventGraph } from '../graph.js';
import { parseContextModel } from '../model-file.js';
import { checkGraph } from '../rules/index.js';
import { rejectionCodes } from '../rules/kit.js';
import type { PresetDefinition } from '../schema.js';

const PRESET: PresetDefinition = {
  name: 'test', nodeTypes: [], edgeTypes: [], edgeRules: [],
  rules: ['behaviour-incomplete', 'invariant-can-break', 'state-out-of-range', 'lifecycle-trap',
    'command-never-succeeds', 'refusal-never-happens', 'event-never-happens', 'reaction-refused', 'idempotency-broken'],
};

type Raw = { context: string; nodes: Record<string, Record<string, unknown>>; edges: Record<string, Record<string, string[]>> };
const session = (): Raw => parse(readFileSync(join(import.meta.dirname, 'fixtures/workout-session.model.yaml'), 'utf-8'));

function check(raw: Raw) {
  const model = parseContextModel(raw);
  const graph = new EventGraph();
  for (const n of model.nodes) graph.addNode({ ...n, context: model.context });
  for (const e of model.edges) graph.addEdge({ ...e, from: model.context + '.' + e.from, to: model.context + '.' + e.to });
  return checkGraph(graph, PRESET);
}
const hits = (raw: Raw) => check(raw).map(f => f.rule + ' ' + f.node);

describe('rejectionCodes', () => {
  it('reads codes from a list and from a mapping of conditions', () => {
    const node = (rejects: unknown) => ({ id: 'c', type: 'command', label: 'C', context: 'x', data: { rejects } });
    expect(rejectionCodes(node(['A', 'B']))).toEqual(['A', 'B']);
    expect(rejectionCodes(node({ A: 'phase == open', B: 'true' }))).toEqual(['A', 'B']);
    expect(rejectionCodes(node(undefined))).toEqual([]);
  });
});

describe('behaviour across aggregates linked by policies', () => {
  const shop = (): Raw => parse(readFileSync(join(import.meta.dirname, 'fixtures/shop-policies.model.yaml'), 'utf-8'));

  it('finds the reaction that is refused when the customer cancels before the payment is captured', () => {
    const findings = check(shop());
    const refused = findings.find(f => f.rule === 'reaction-refused' && f.node === 'shop.mark-paid-on-capture');
    expect(refused?.message).toContain('NOT_PLACED');
    expect(refused?.trace).toEqual([
      'place-order → order-placed',
      'cancel-order → order-cancelled',
      'deliver charge-on-order → payment-requested',
      'capture-payment → payment-captured',
      'deliver mark-paid-on-capture → no event',
    ]);
    expect(findings.filter(f => f.rule === 'invariant-can-break')).toEqual([]);
  });

  it('checks an invariant that reads the other aggregate', () => {
    const raw = shop();
    raw.nodes['ship-order']!.rejects = { NOT_PAID: 'status == none' };
    const [broken] = check(raw).filter(f => f.rule === 'invariant-can-break');
    expect(broken).toMatchObject({ node: 'shop.shipped-is-paid' });
    expect(broken!.message).toContain('order__status=shipped');
  });

  it('runs a same_transaction policy inside the step that sets it off', () => {
    const raw = shop();
    raw.nodes['charge-on-order']!.same_transaction = 'charged in the order write';
    const findings = check(raw);
    const refused = findings.find(f => f.node === 'shop.mark-paid-on-capture');
    expect(refused?.trace?.[0]).toBe('place-order → order-placed, payment-requested');
  });

  it('lets time end an aggregate through a derived event', () => {
    const raw = shop();
    raw.nodes['order-cancelled']!.ends_lifecycle = false;
    raw.nodes['order-shipped']!.ends_lifecycle = false;
    raw.nodes['order-archived'] = { type: 'event', derived: 'now > placed_at + 90 days', ends_lifecycle: true, effect: { status: 'cancelled' } };
    (raw.edges as Record<string, Record<string, string[]>>)['belongs-to']!['order-archived'] = ['order'];
    const found = hits(raw);
    expect(found).not.toContain('event-never-happens shop.order-archived');
    // The order can always end now; time may close it before it is placed, which leaves the payment never requested.
    expect(found).not.toContain('lifecycle-trap shop.order');
  });

  it('reports a policy declared idempotent whose repeat changes the state', () => {
    const raw = shop();
    raw.nodes['payment']!.state = { pstatus: ['none', 'pending', 'captured', 'failed'], attempts: '0..3' };
    raw.nodes['payment']!.initial = { pstatus: 'none', attempts: 0 };
    raw.nodes['charge']!.rejects = { ALREADY_CHARGED: 'pstatus == captured' };
    raw.nodes['payment-requested']!.effect = { pstatus: 'pending', attempts: 'if attempts == 3 then 3 else attempts + 1' };
    expect(hits(raw)).toContain('idempotency-broken shop.charge-on-order');
  });
});

describe('behaviour lane', () => {
  it('is silent for the workout session as modelled', () => {
    expect(check(session())).toEqual([]);
  });

  it('is silent for an aggregate without state', () => {
    const raw = session();
    delete raw.nodes['workout-session']!.state;
    raw.nodes['log-set']!.rejects = ['STEP_NOT_ALLOWED'];
    expect(check(raw)).toEqual([]);
  });

  it('reports a broken invariant with the shortest trace', () => {
    const raw = session();
    raw.nodes['skip-exercise']!.emits = [
      { when: 'exercise == 1', events: ['exercise-skipped', 'session-finished'] },
      { events: ['exercise-skipped'] },
    ];
    const [f] = check(raw).filter(x => x.rule === 'invariant-can-break');
    expect(f).toMatchObject({ node: 'training.finished-has-sets', severity: 'error', lane: 'behaviour' });
    expect(f!.message).toContain('phase=finished');
    expect(f!.trace).toEqual([
      'begin-session → session-started',
      'complete-warm-up → warm-up-done',
      'skip-exercise → exercise-skipped',
      'skip-exercise → exercise-skipped, session-finished',
    ]);
  });

  it('reports an effect that leaves its range on the event', () => {
    const raw = session();
    raw.nodes['exercise-skipped']!.effect = { exercise: 'exercise + 1', set: 0 };
    expect(hits(raw)).toContain('state-out-of-range training.exercise-skipped');
  });

  it('reports what is missing instead of checking a half-described aggregate', () => {
    const raw = session();
    delete raw.nodes['set-completed']!.effect;
    raw.nodes['end-rest']!.rejects = ['STEP_NOT_ALLOWED'];
    delete raw.nodes['end-workout-early']!.emits;
    delete raw.nodes['finished-has-sets']!.holds;
    raw.nodes['log-set']!.emits = [{ events: ['rest-ended'] }];
    expect(hits(raw).sort()).toEqual([
      'behaviour-incomplete training.end-rest',
      'behaviour-incomplete training.end-workout-early',
      'behaviour-incomplete training.finished-has-sets',
      'behaviour-incomplete training.log-set',
      'behaviour-incomplete training.set-completed',
    ]);
  });

  it('reports a command for which no branch applies in some state', () => {
    const raw = session();
    raw.nodes['end-workout-early']!.emits = [{ when: 'done == 0', events: ['session-discarded'] }];
    const [f] = check(raw).filter(x => x.message.includes('no emits branch'));
    expect(f).toMatchObject({ rule: 'behaviour-incomplete', node: 'training.end-workout-early' });
    expect(f!.message).toContain('done=1');
  });

  it('reports a misspelt value as a gap, not as a silently false condition', () => {
    const raw = session();
    raw.nodes['log-set']!.rejects = { STEP_NOT_ALLOWED: 'phase != loging' };
    const [f] = check(raw);
    expect(f).toMatchObject({ rule: 'behaviour-incomplete', node: 'training.workout-session' });
    expect(f!.message).toContain('"loging"');
  });

  it('reports a dead command, a refusal hidden by an earlier one, an event nobody reaches and a trap', () => {
    const raw = session();
    raw.nodes['complete-set']!.rejects = { NO_ACTIVE_WORKOUT: 'phase in [none, finished]', STEP_NOT_ALLOWED: 'phase != target', TOO_LATE: 'phase == finished' };
    raw.nodes['end-workout-early']!.rejects = { NO_ACTIVE_WORKOUT: 'phase != resting' };
    raw.nodes['skip-exercise']!.rejects = { NOT_NOW: 'true' };
    expect(hits(raw)).toEqual(expect.arrayContaining([
      'command-never-succeeds training.skip-exercise',
      'refusal-never-happens training.complete-set',
      'event-never-happens training.exercise-skipped',
    ]));
    const trapped = session();
    trapped.nodes['end-workout-early']!.rejects = { NO_ACTIVE_WORKOUT: 'phase in [none, finished, logging]' };
    trapped.nodes['log-set']!.rejects = { NO_ACTIVE_WORKOUT: 'true' };
    expect(hits(trapped)).toContain('lifecycle-trap training.workout-session');
  });
});
