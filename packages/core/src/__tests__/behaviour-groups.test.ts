import { describe, it, expect } from 'vitest';
import { EventGraph } from '../graph.js';
import { behaviourOf } from '../semantics/from-graph.js';
import { checkGraph, ruleCatalog } from '../rules/index.js';
import type { GraphNode, PresetDefinition } from '../schema.js';

// Aggregates that policies link are checked together; these are the ways the
// merge used to get wrong (logic review 2026-12-08).

const ALL: PresetDefinition = { name: 'test', nodeTypes: [], edgeTypes: [], edgeRules: [], rules: ruleCatalog().map(r => r.id) };
type N = { id: string; type: string; ctx?: string; data?: GraphNode['data'] };

function build(nodes: N[], edges: Array<[string, string, string]>): EventGraph {
  const g = new EventGraph();
  for (const n of nodes) g.addNode({ context: n.ctx ?? 'app', label: n.id, id: n.id, type: n.type, data: n.data });
  const q = (id: string) => (id.includes('.') ? id : 'app.' + id);
  for (const [from, type, to] of edges) g.addEdge({ from: q(from), type, to: q(to) });
  return g;
}
const behaviour = (g: EventGraph) => checkGraph(g, ALL, { lane: 'behaviour' }).map(f => f.rule + ' ' + f.node);

describe('aggregates checked together', () => {
  it('still reports a trap in one aggregate when another linked one can end', () => {
    const g = build(
      [
        { id: 'a', type: 'aggregate', data: { state: { s: ['open', 'closed'] }, initial: { s: 'open' } } },
        { id: 'b', type: 'aggregate', data: { state: { t: ['idle', 'stuck', 'done'] }, initial: { t: 'idle' } } },
        { id: 'u', type: 'actor' },
        { id: 'close', type: 'command', data: { rejects: { C: 's == closed' } } },
        { id: 'closed', type: 'event', data: { ends_lifecycle: true, effect: { s: 'closed' } } },
        { id: 'jam', type: 'command', data: { rejects: { N: 't != idle' } } },
        { id: 'jammed', type: 'event', data: { effect: { t: 'stuck' } } },
        { id: 'finish', type: 'command', data: { rejects: { N: 't != idle' } } },
        { id: 'finished', type: 'event', data: { ends_lifecycle: true, effect: { t: 'done' } } },
        { id: 'react', type: 'policy' },
      ],
      [
        ['u', 'issues', 'close'], ['u', 'issues', 'jam'], ['u', 'issues', 'finish'],
        ['close', 'acts-on', 'a'], ['close', 'produces', 'closed'], ['closed', 'belongs-to', 'a'],
        ['jam', 'acts-on', 'b'], ['jam', 'produces', 'jammed'], ['jammed', 'belongs-to', 'b'],
        ['finish', 'acts-on', 'b'], ['finish', 'produces', 'finished'], ['finished', 'belongs-to', 'b'],
        ['closed', 'triggers', 'react'], ['react', 'invokes', 'finish'],
      ]
    );
    expect(behaviour(g)).toContain('lifecycle-trap app.b');
    expect(behaviour(g)).not.toContain('lifecycle-trap app.a');
  });

  it('keeps commands and events of the same id in two contexts apart', () => {
    const g = build(
      [
        { id: 'a', type: 'aggregate', ctx: 'x', data: { state: { s: ['open', 'closed'] }, initial: { s: 'open' } } },
        { id: 'b', type: 'aggregate', ctx: 'y', data: { state: { t: ['open', 'closed'] }, initial: { t: 'open' } } },
        { id: 'u', type: 'actor' },
        { id: 'cancel', type: 'command', ctx: 'x', data: { rejects: { A_CLOSED: 's == closed' } } },
        { id: 'cancelled', type: 'event', ctx: 'x', data: { ends_lifecycle: true, effect: { s: 'closed' } } },
        { id: 'cancel', type: 'command', ctx: 'y', data: { rejects: { B_CLOSED: 't == closed' } } },
        { id: 'cancelled', type: 'event', ctx: 'y', data: { ends_lifecycle: true, effect: { t: 'closed' } } },
        { id: 'p', type: 'policy', ctx: 'x' },
      ],
      [
        ['u', 'issues', 'x.cancel'], ['u', 'issues', 'y.cancel'],
        ['x.cancel', 'acts-on', 'x.a'], ['x.cancel', 'produces', 'x.cancelled'], ['x.cancelled', 'belongs-to', 'x.a'],
        ['y.cancel', 'acts-on', 'y.b'], ['y.cancel', 'produces', 'y.cancelled'], ['y.cancelled', 'belongs-to', 'y.b'],
        ['x.cancelled', 'triggers', 'x.p'], ['x.p', 'invokes', 'y.cancel'],
      ]
    );
    const [merged] = behaviourOf(g);
    expect(Object.keys(merged!.spec!.commands).sort()).toEqual(['x.cancel', 'y.cancel']);
    expect(merged!.spec!.events['x.cancelled']).toEqual({ a__s: 'closed' });
    expect(merged!.spec!.events['y.cancelled']).toEqual({ b__t: 'closed' });
  });

  it('delivers a policy that invokes two commands once to each', () => {
    const g = build(
      [
        { id: 'a', type: 'aggregate', data: { state: { s: ['open', 'closed'] }, initial: { s: 'open' } } },
        { id: 'b', type: 'aggregate', data: { state: { n: '0..3', m: '0..3' }, initial: { n: 0, m: 0 }, immortal: true } },
        { id: 'u', type: 'actor' },
        { id: 'close', type: 'command', data: { rejects: { C: 's == closed' } } },
        { id: 'closed', type: 'event', data: { ends_lifecycle: true, effect: { s: 'closed' } } },
        { id: 'inc-n', type: 'command', data: { rejects: { DONE: 'n == 1' } } },
        { id: 'n-up', type: 'event', data: { effect: { n: 'n + 1' } } },
        { id: 'inc-m', type: 'command', data: { rejects: { DONE: 'm == 1' } } },
        { id: 'm-up', type: 'event', data: { effect: { m: 'm + 1' } } },
        { id: 'p', type: 'policy' },
      ],
      [
        ['u', 'issues', 'close'], ['close', 'acts-on', 'a'], ['close', 'produces', 'closed'], ['closed', 'belongs-to', 'a'],
        ['inc-n', 'acts-on', 'b'], ['inc-n', 'produces', 'n-up'], ['n-up', 'belongs-to', 'b'],
        ['inc-m', 'acts-on', 'b'], ['inc-m', 'produces', 'm-up'], ['m-up', 'belongs-to', 'b'],
        ['closed', 'triggers', 'p'], ['p', 'invokes', 'inc-n'], ['p', 'invokes', 'inc-m'],
      ]
    );
    const found = behaviour(g);
    expect(found.filter(f => /command-never-succeeds|reaction-refused/.test(f))).toEqual([]);
    // DONE really is unreachable: each command runs once.
    expect(found).toContain('refusal-never-happens app.inc-n');
    expect(found).toContain('refusal-never-happens app.inc-m');
  });
});
