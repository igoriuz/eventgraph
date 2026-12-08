import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { EventGraph } from '../graph.js';
import { parseContextModel } from '../model-file.js';
import { checkGraph } from '../rules/index.js';
import { rejectionCodes } from '../rules/kit.js';
import type { PresetDefinition } from '../schema.js';
import { behaviourOf } from '../semantics/from-graph.js';

const PRESET: PresetDefinition = {
  name: 'test', nodeTypes: [], edgeTypes: [], edgeRules: [],
  rules: ['behaviour-incomplete', 'invariant-can-break', 'state-out-of-range', 'lifecycle-trap',
    'command-never-succeeds', 'refusal-never-happens', 'event-never-happens', 'reaction-refused', 'idempotency-broken'],
};

type Raw = { context: string; nodes: Record<string, Record<string, unknown>>; edges: Record<string, Record<string, string[]>> };
const session = (): Raw => parse(readFileSync(join(import.meta.dirname, 'fixtures/workout-session.model.yaml'), 'utf-8'));

function build(raw: Raw) {
  const model = parseContextModel(raw);
  const graph = new EventGraph();
  for (const n of model.nodes) graph.addNode({ ...n, context: model.context });
  for (const e of model.edges) graph.addEdge({ ...e, from: model.context + '.' + e.from, to: model.context + '.' + e.to });
  return graph;
}
const check = (raw: Raw) => checkGraph(build(raw), PRESET);
const hits = (raw: Raw) => check(raw).map(f => f.rule + ' ' + f.node);

describe('rejectionCodes', () => {
  it('reads codes from a list and from a mapping of conditions', () => {
    const node = (rejects: unknown) => ({ id: 'c', type: 'command', label: 'C', context: 'x', data: { rejects } });
    expect(rejectionCodes(node(['A', 'B']))).toEqual(['A', 'B']);
    expect(rejectionCodes(node({ A: 'phase == open', B: 'true' }))).toEqual(['A', 'B']);
    expect(rejectionCodes(node(undefined))).toEqual([]);
  });
});

const shop = (): Raw => parse(readFileSync(join(import.meta.dirname, 'fixtures/shop-policies.model.yaml'), 'utf-8'));

describe('behaviour across aggregates linked by policies', () => {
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

describe('events of another aggregate', () => {
  /** A switch on the door also lights the lamp; both call a field "on". */
  const hall = (): Raw => parse(`
context: hall
nodes:
  door:
    type: aggregate
    state: { on: [no, yes], shut: [no, yes] }
    initial: { on: no, shut: no }
  lamp:
    type: aggregate
    state: { on: [no, yes], bright: [no, yes] }
    initial: { on: no, bright: no }
  door-stays-off: { type: invariant, holds: on == no }
  shut-door: { type: command, rejects: { SHUT: shut == yes } }
  door-shut: { type: event, ends_lifecycle: true, effect: { shut: yes } }
  lamp-lit: { type: event, effect: { on: yes, bright: yes } }
edges:
  acts-on: { shut-door: [door] }
  produces: { shut-door: [door-shut, lamp-lit] }
  belongs-to: { door-shut: [door], lamp-lit: [lamp] }
  guards: { door-stays-off: [door] }
`);

  it('change nothing on the aggregate whose command emits them', () => {
    const raw = hall();
    raw.nodes['shut-door']!.emits = [{ events: ['door-shut', 'lamp-lit'] }];
    const found = hits(raw);
    expect(found).not.toContain('invariant-can-break hall.door-stays-off');
    expect(found.filter(h => h.startsWith('behaviour-incomplete'))).toEqual([]);
    // A field both share by name is not the door's to change either.
    raw.nodes['lamp-lit']!.effect = { on: 'yes' };
    expect(hits(raw)).not.toContain('invariant-can-break hall.door-stays-off');
  });

  it('change only their owner when policies check both aggregates together', () => {
    const raw = shop();
    raw.nodes['payment-voided'] = { type: 'event', effect: { pstatus: 'failed' } };
    raw.edges['produces']!['cancel-order'] = ['order-cancelled', 'payment-voided'];
    raw.edges['belongs-to']!['payment-voided'] = ['payment'];
    raw.nodes['cancel-order']!.emits = [{ events: ['order-cancelled', 'payment-voided'] }];
    const graph = build(raw);
    const [b] = behaviourOf(graph);
    expect(b!.gaps.map(g => g.message)).toEqual([]);
    expect(b!.spec!.events['payment-voided']).toEqual({ payment__pstatus: 'failed' });
  });
});

describe('refusals that depend only on the input', () => {
  it('are not reported as never happening', () => {
    const raw = session();
    raw.nodes['log-set']!.rejects = { NOT_YOURS: 'input', ...(raw.nodes['log-set']!.rejects as object) };
    expect(check(raw)).toEqual([]);
  });

  it('still report a refusal whose condition is false', () => {
    const raw = session();
    raw.nodes['log-set']!.rejects = { NOT_YOURS: 'false', ...(raw.nodes['log-set']!.rejects as object) };
    expect(hits(raw)).toEqual(['refusal-never-happens training.log-set']);
  });

  it('take input only as the whole condition', () => {
    const raw = session();
    raw.nodes['log-set']!.rejects = { NOT_YOURS: 'input or phase == none' };
    const [f] = check(raw);
    expect(f).toMatchObject({ rule: 'behaviour-incomplete' });
    expect(f!.message).toContain('"input" stands alone');
  });

  it('reserve the name for the marker in aggregates checked together', () => {
    const raw = shop();
    raw.nodes['payment']!.state = { pstatus: ['none', 'pending', 'captured', 'failed'], input: ['no', 'yes'] };
    raw.nodes['payment']!.initial = { pstatus: 'none', input: 'no' };
    raw.nodes['charge']!.rejects = { NOT_YOURS: 'input', ALREADY_CHARGED: 'pstatus != none' };
    const gaps = check(raw).filter(f => f.rule === 'behaviour-incomplete').map(f => f.message);
    expect(gaps.join('\n')).toContain('"input" is reserved');
  });

  it('reserve the name for the marker', () => {
    const raw = session();
    raw.nodes['workout-session']!.state = { ...(raw.nodes['workout-session']!.state as object), input: ['no', 'yes'] };
    raw.nodes['workout-session']!.initial = { ...(raw.nodes['workout-session']!.initial as object), input: 'no' };
    const [f] = check(raw);
    expect(f).toMatchObject({ rule: 'behaviour-incomplete' });
    expect(f!.message).toContain('"input" is reserved');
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
