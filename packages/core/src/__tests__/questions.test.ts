import { describe, it, expect } from 'vitest';
import { EventGraph } from '../graph.js';
import { checkGraph } from '../rules/index.js';
import type { PresetDefinition } from '../schema.js';

const PRESET: PresetDefinition = { name: 'test', nodeTypes: [], edgeTypes: [], edgeRules: [], rules: ['open-question-blocking'] };

function blocking(resolved: unknown): EventGraph {
  const graph = new EventGraph();
  graph.addNode({ id: 'pay', type: 'command', label: 'Pay', context: 'app' });
  graph.addNode({ id: 'which-psp', type: 'question', label: 'Which PSP?', context: 'app', data: resolved === undefined ? {} : { resolved } });
  graph.addEdge({ from: 'app.which-psp', to: 'app.pay', type: 'blocks' });
  return graph;
}

describe('open-question-blocking', () => {
  it('fires for an open question that blocks something', () => {
    expect(checkGraph(blocking(undefined), PRESET).map(f => f.rule)).toEqual(['open-question-blocking']);
    expect(checkGraph(blocking(false), PRESET).map(f => f.rule)).toEqual(['open-question-blocking']);
  });

  it('takes the answer itself as resolved, not only true', () => {
    expect(checkGraph(blocking(true), PRESET)).toEqual([]);
    expect(checkGraph(blocking('Stripe Checkout, decided 2026-12-07'), PRESET)).toEqual([]);
  });
});
