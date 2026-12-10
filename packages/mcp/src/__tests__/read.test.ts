import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createReadTools } from '../tools/read.js';

const TMP = join(tmpdir(), 'eventgraph-mcp-test-' + Date.now());

function setupTestProject() {
  const egDir = join(TMP, 'eventgraph');
  mkdirSync(join(egDir, 'contexts', 'payments'), { recursive: true });
  writeFileSync(join(egDir, 'eventgraph.yaml'), `
name: test
version: 1
preset: event-modeling
agent:
  write: prompt
contexts:
  - payments
`);
  writeFileSync(join(egDir, 'contexts', 'payments', 'model.yaml'), `
context: payments
nodes:
  - id: place-order
    type: command
    label: Place Order
  - id: order-placed
    type: event
    label: Order Placed
  - id: order-summary
    type: read-model
    label: Order Summary
edges:
  - from: place-order
    to: order-placed
    type: produces
  - from: order-placed
    to: order-summary
    type: projects-to
`);
  return egDir;
}

describe('MCP read tools', () => {
  let projectDir: string;

  beforeEach(() => {
    projectDir = setupTestProject();
  });

  afterEach(() => {
    rmSync(TMP, { recursive: true, force: true });
  });

  it('eventgraph_query returns matching nodes', async () => {
    const tools = createReadTools(projectDir);

    const result = await tools.eventgraph_query.run({ expr: 'type:event' });
    expect(result.nodes).toHaveLength(1);
    expect(result.nodes[0]).toEqual({ id: 'payments.order-placed', type: 'event', label: 'Order Placed' });
  });

  it('eventgraph_impact returns impact analysis', async () => {
    const tools = createReadTools(projectDir);

    const result = await tools.eventgraph_impact.run({ nodeId: 'order-placed' });
    expect(result.totalAffected).toBe(1);
    expect(result.risk).toBe('low');
  });

  it('eventgraph_impact refuses a bare id that names a node in two contexts', async () => {
    mkdirSync(join(TMP, 'eventgraph', 'contexts', 'shipping'), { recursive: true });
    writeFileSync(join(TMP, 'eventgraph', 'eventgraph.yaml'), 'name: test\nversion: 1\npreset: event-modeling\ncontexts: [payments, shipping]\n');
    writeFileSync(join(TMP, 'eventgraph', 'contexts', 'shipping', 'model.yaml'), 'context: shipping\nnodes:\n  order-placed: { type: event }\n');
    const tools = createReadTools(projectDir);

    await expect(tools.eventgraph_impact.run({ nodeId: 'order-placed' })).rejects.toThrow(/ambiguous/);
  });

  it('eventgraph_get_node returns a single node', async () => {
    const tools = createReadTools(projectDir);

    const result = await tools.eventgraph_get_node.run({ nodeId: 'payments.place-order' });
    expect(result.node?.label).toBe('Place Order');
  });

  it('eventgraph_list_contexts returns all contexts', async () => {
    const tools = createReadTools(projectDir);

    const result = await tools.eventgraph_list_contexts.run({});
    expect(result.contexts).toEqual(['payments']);
  });

  it('eventgraph_validate returns validation result', async () => {
    const tools = createReadTools(projectDir);

    const result = await tools.eventgraph_validate.run({});
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });
});
