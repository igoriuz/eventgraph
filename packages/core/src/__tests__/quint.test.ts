import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { EventGraph } from '../graph.js';
import { parseContextModel } from '../model-file.js';
import { explore, type SemanticsSpec } from '../semantics/explore.js';
import { evaluate, holds } from '../semantics/expr.js';
import { behaviourOf } from '../semantics/from-graph.js';
import { quintName, renderQuint, transitions } from '../semantics/quint.js';

const formox = (): SemanticsSpec =>
  parse(readFileSync(join(import.meta.dirname, 'fixtures/formox-workout-session.yaml'), 'utf-8'));
/** The first draft's mistake: skipping every exercise finishes a session without a set. */
const firstDraft = (): SemanticsSpec => {
  const spec = formox();
  spec.commands['skip-exercise']!.emits = spec.commands['skip-exercise']!.emits.filter(b => b.when !== 'exercise == 1 and done == 0');
  return spec;
};

type Raw = { context: string; nodes: Record<string, Record<string, unknown>>; edges: Record<string, Record<string, string[]>> };
/** The order and its payment, checked together: three queued policies. */
const shop = (change: (raw: Raw) => void = () => {}): SemanticsSpec => {
  const raw: Raw = parse(readFileSync(join(import.meta.dirname, 'fixtures/shop-policies.model.yaml'), 'utf-8'));
  change(raw);
  const model = parseContextModel(raw);
  const graph = new EventGraph();
  for (const n of model.nodes) graph.addNode({ ...n, context: model.context });
  for (const e of model.edges) graph.addEdge({ ...e, from: model.context + '.' + e.from, to: model.context + '.' + e.to });
  return behaviourOf(graph).find(b => b.spec)!.spec!;
};
const chargeInTheOrderWrite = (raw: Raw) => { raw.nodes['charge-on-order']!.same_transaction = 'charged in the order write'; };
const shipUnpaid = (raw: Raw) => { raw.nodes['ship-order']!.rejects = { NOT_PAID: 'status == none' }; };

/**
 * Replays the exported transitions in every state the explorer reached: the
 * same steps must lead to the same states, and at most one way of each step
 * may be enabled, as in the explorer.
 */
function expectSameAsExplorer(spec: SemanticsSpec) {
  const exploration = explore(spec);
  const { fields, steps } = transitions(spec);
  const key = (state: Record<string, unknown>) => JSON.stringify(fields.map(f => state[f]));
  for (const [from, state] of exploration.states) {
    const expected = exploration.outcomes
      .filter(o => o.from === from && o.outcome.kind === 'done')
      .map(o => o.command + ' ' + key((o.outcome as { state: Record<string, unknown> }).state));
    const actual = steps.flatMap(({ label, ways }) => {
      const enabled = ways.filter(w => w.guards.every(g => holds(g, state)));
      expect(enabled.length, label + ' in ' + from).toBeLessThanOrEqual(1);
      return enabled.map(w => label + ' ' + key(Object.fromEntries(fields.map(f => [f, evaluate(w.env.get(f)!, state)]))));
    });
    expect(actual.sort(), 'from ' + from).toEqual(expected.sort());
  }
}

const dirs: string[] = [];
afterAll(() => dirs.forEach(d => rmSync(d, { recursive: true, force: true })));

describe('Quint export', () => {
  it('keeps clear of Quint keywords and built-ins', () => {
    expect(quintName('log-set')).toBe('logSet');
    expect(quintName('set')).toBe('set_');
    expect(quintName('all')).toBe('all_');
  });

  it('turns each emits branch into an action guarded by the refusals and the earlier branches', () => {
    const quint = renderQuint(formox(), 'workout_session');
    expect(quint).toContain('module workoutSession {');
    expect(quint).toContain('  var phase: str');
    expect(quint).toContain('  var set_: int');
    expect(quint).toContain('  action logSet_2 = all {\n    not(Set("none", "finished").contains(phase)),\n    not((phase != "logging")),\n    not(((exercise == 1) and (set_ == 1))),');
    expect(quint).toContain('  action logSet = any { logSet_1, logSet_2 }');
    // A finished session stays finished instead of deadlocking Apalache.
    expect(quint).toContain("  action stay = all {\n    phase' = phase,");
    expect(quint).toContain('    stay,\n  }');
    // set-logged then session-finished: phase ends finished, done counts the set.
    expect(quint).toContain("    phase' = \"finished\",\n    exercise' = exercise,\n    set_' = set_,\n    done' = (done + 1),");
    expect(quint).toContain('  val finishedHasSets = ((phase == "finished") implies (done > 0))');
  });

  it('gives each queued policy a counter and a delivery that a refusal still uses up', () => {
    const quint = renderQuint(shop(), 'shop');
    expect(quint).toContain('  var pendingChargeOnOrder: int');
    expect(quint).toContain('    pendingChargeOnOrder\' = 0,');
    expect(quint).toContain("  action placeOrder = all {\n    not((orderStatus != \"none\")),\n    orderStatus' = \"placed\",\n    paymentPstatus' = paymentPstatus,\n    pendingChargeOnOrder' = (if (((pendingChargeOnOrder + 1) > 2)) 2 else (pendingChargeOnOrder + 1)),");
    expect(quint).toContain("  // mark-paid refused\n  action deliverMarkPaidOnCapture_1 = all {\n    (pendingMarkPaidOnCapture > 0),\n    (orderStatus != \"placed\"),\n    orderStatus' = orderStatus,");
    expect(quint).toContain('    (pendingMarkPaidOnCapture >= 0 and pendingMarkPaidOnCapture <= 2),');
    // mark-paid is issued by a policy only: no action of its own in step.
    expect(quint).not.toMatch(/action markPaid\b/);
  });

  it('runs a same_transaction policy inside the action, one action per way it can go', () => {
    const quint = renderQuint(shop(chargeInTheOrderWrite), 'shop');
    expect(quint).not.toContain('pendingChargeOnOrder');
    expect(quint).toContain("  // place-order -> order-placed; policy charge-on-order: charge -> payment-requested\n  action placeOrder_2 = all {\n    not((orderStatus != \"none\")),\n    not((paymentPstatus != \"none\")),\n    orderStatus' = \"placed\",\n    paymentPstatus' = \"pending\",");
    expect(quint).toContain('  // place-order -> order-placed; policy charge-on-order: charge refused');
  });

  it('takes the same steps to the same states as the explorer', () => {
    expectSameAsExplorer(formox());
    expectSameAsExplorer(firstDraft());
    expectSameAsExplorer(shop());
    expectSameAsExplorer(shop(chargeInTheOrderWrite));
    expectSameAsExplorer(shop(shipUnpaid));
  });

  it('refuses two names that meet in Quint', () => {
    const spec = formox();
    spec.invariants = { ...spec.invariants, 'log set': 'true' };
    expect(() => renderQuint(spec, 'session')).toThrow('"log-set" and "log set" both become the Quint name "logSet"');
  });

  // Runs Quint through npx, so it needs the network once: EVENTGRAPH_QUINT=1 pnpm test.
  it.skipIf(!process.env.EVENTGRAPH_QUINT)('passes Quint for the corrected model and fails it for the first draft', () => {
    const dir = mkdtempSync(join(tmpdir(), 'eventgraph-quint-'));
    dirs.push(dir);
    const run = (spec: SemanticsSpec) => {
      writeFileSync(join(dir, 'session.qnt'), renderQuint(spec, 'session'));
      return spawnSync('npx', ['-y', '@informalsystems/quint', 'run', join(dir, 'session.qnt'), '--invariant=allInvariants', '--max-steps=30', '--max-samples=2000'], { encoding: 'utf-8' });
    };
    expect(run(formox()).stdout).toContain('[ok] No violation found');
    expect(run(firstDraft()).stdout).toContain('[violation]');
    expect(run(shop()).stdout).toContain('[ok] No violation found');
    expect(run(shop(chargeInTheOrderWrite)).stdout).toContain('[ok] No violation found');
    expect(run(shop(shipUnpaid)).stdout).toContain('[violation]');
  }, 120_000);
});
