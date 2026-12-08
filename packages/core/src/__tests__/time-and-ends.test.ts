import { describe, it, expect } from 'vitest';
import { EventGraph } from '../graph.js';
import { checkGraph, ruleCatalog } from '../rules/index.js';
import { lifecycle, slice } from '../projections.js';
import type { GraphEdge, GraphNode, PresetDefinition } from '../schema.js';

const ALL: PresetDefinition = { name: 'test', nodeTypes: [], edgeTypes: [], edgeRules: [], rules: ruleCatalog().map(r => r.id) };

function build(nodes: Array<{ id: string; type: string; data?: GraphNode['data'] }>, edges: Array<[string, string, string]>): EventGraph {
  const graph = new EventGraph();
  for (const n of nodes) graph.addNode({ context: 'app', label: n.id, id: n.id, type: n.type, data: n.data });
  for (const [from, type, to] of edges) graph.addEdge({ from: 'app.' + from, type, to: 'app.' + to } as GraphEdge);
  return graph;
}
const hits = (graph: EventGraph) => checkGraph(graph, ALL).map(f => f.rule + ' ' + f.node);

describe('events that time decides (derived)', () => {
  const graph = (policy: boolean) =>
    build(
      [
        { id: 'event', type: 'aggregate' },
        { id: 'capture-closed', type: 'event', data: { derived: 'now > closes_at' } },
        { id: 'send-reveal-mail', type: 'policy' },
      ],
      [['capture-closed', 'belongs-to', 'event'], ...(policy ? [['capture-closed', 'triggers', 'send-reveal-mail'] as [string, string, string]] : [])]
    );

  it('is not reported as uncaused', () => {
    expect(hits(graph(false))).not.toContain('event-uncaused app.capture-closed');
    expect(hits(build([{ id: 'x', type: 'event' }], []))).toContain('event-uncaused app.x');
  });

  it('cannot set off a policy, since nothing emits it', () => {
    expect(hits(graph(true))).toContain('derived-event-triggers-policy app.send-reveal-mail');
    expect(hits(graph(false)).filter(h => h.startsWith('derived-event-triggers-policy'))).toEqual([]);
  });
});

describe('one event ending several aggregates', () => {
  const graph = () =>
    build(
      [
        { id: 'event', type: 'aggregate' },
        { id: 'shot', type: 'aggregate' },
        { id: 'purge', type: 'command' },
        { id: 'event-purged', type: 'event', data: { ends_lifecycle: true } },
      ],
      [
        ['purge', 'produces', 'event-purged'],
        ['event-purged', 'belongs-to', 'event'],
        ['event-purged', 'belongs-to', 'shot'],
      ]
    );

  it('ends each of them, in check, lifecycle and slice', () => {
    const g = graph();
    expect(hits(g).filter(h => h.startsWith('aggregate-no-lifecycle-end'))).toEqual([]);
    expect(lifecycle(g, 'shot').map(n => n.id)).toEqual(['event-purged']);
    expect(slice(g, 'event-purged').aggregates.map(n => n.id)).toEqual(['event', 'shot']);
  });
});

describe('job-spans-aggregates', () => {
  const graph = (kind: string, data: GraphNode['data'] = {}) =>
    build(
      [
        { id: 'schedule-jobs', type: 'screen', data: { kind } },
        { id: 'start-purge', type: 'command', data },
        { id: 'event', type: 'aggregate' },
        { id: 'shot', type: 'aggregate' },
      ],
      [
        ['schedule-jobs', 'offers', 'start-purge'],
        ['start-purge', 'acts-on', 'event'],
        ['start-purge', 'acts-on', 'shot'],
      ]
    );

  it('warns when a job writes to several aggregates in one command', () => {
    expect(hits(graph('job'))).toContain('job-spans-aggregates app.start-purge');
    expect(hits(graph('consumer'))).toContain('job-spans-aggregates app.start-purge');
  });

  it('leaves commands a person issues, and declared single transactions, alone', () => {
    const screen = build(
      [
        { id: 'api', type: 'screen', data: { kind: 'endpoint' } },
        { id: 'customer', type: 'actor' },
        { id: 'edit', type: 'command' },
        { id: 'a', type: 'aggregate' },
        { id: 'b', type: 'aggregate' },
      ],
      [['api', 'offers', 'edit'], ['customer', 'issues', 'edit'], ['edit', 'acts-on', 'a'], ['edit', 'acts-on', 'b']]
    );
    expect(hits(screen).filter(h => h.startsWith('job-spans'))).toEqual([]);
    expect(hits(graph('job', { same_transaction: 'one DynamoDB transaction' })).filter(h => h.startsWith('job-spans'))).toEqual([]);
  });

  it('warns for a command a headless actor such as a scheduler issues', () => {
    const g = build(
      [
        { id: 'api', type: 'screen', data: { kind: 'endpoint' } },
        { id: 'scheduler', type: 'actor', data: { headless: true } },
        { id: 'purge', type: 'command' },
        { id: 'a', type: 'aggregate' },
        { id: 'b', type: 'aggregate' },
      ],
      [['scheduler', 'issues', 'purge'], ['purge', 'acts-on', 'a'], ['purge', 'acts-on', 'b']]
    );
    expect(hits(g)).toContain('job-spans-aggregates app.purge');
  });
});
