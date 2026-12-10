import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createReadTools } from '../tools/read.js';
import { createWriteTools } from '../tools/write.js';
import { createMetaTools } from '../tools/meta.js';

/**
 * From the MCP audit of 2026-12-10: a write that left the model invalid, wrong
 * input answered with silence, and answers bigger than an agent needs.
 */
describe('MCP answers', () => {
  let root: string;
  let dir: string;

  const setup = (write: 'auto' | 'prompt', contexts: Record<string, string>) => {
    root = mkdtempSync(join(tmpdir(), 'eventgraph-mcp-answers-'));
    dir = join(root, 'eventgraph');
    const names = Object.keys(contexts);
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, 'eventgraph.yaml'),
      `name: test\nversion: 1\npreset: event-modeling\nagent:\n  write: ${write}\ncontexts:\n${names.map(n => `  - ${n}\n`).join('')}`,
    );
    for (const [name, body] of Object.entries(contexts)) {
      mkdirSync(join(dir, 'contexts', name), { recursive: true });
      writeFileSync(join(dir, 'contexts', name, 'model.yaml'), body);
    }
  };
  const file = (context: string) => readFileSync(join(dir, 'contexts', context, 'model.yaml'), 'utf-8');

  const TWO = {
    a: 'context: a\nnodes:\n  user: { type: actor }\n  order: { type: aggregate, immortal: true }\n  place: { type: command }\n  placed: { type: event }\nedges:\n  issues: { user: [place] }\n  produces: { place: [placed] }\n  belongs-to: { placed: [order] }\n  acts-on: { place: [order] }\n',
    b: 'context: b\nnodes:\n  notify: { type: policy, idempotent: true }\nedges:\n  triggers: { a.placed: [notify] }\n',
  };

  afterEach(() => rmSync(root, { recursive: true, force: true }));

  describe('eventgraph_remove_node', () => {
    it('removes the edges other contexts hold to the node, so the model stays valid', async () => {
      setup('auto', TWO);
      const result = await createWriteTools(dir).eventgraph_remove_node.run({ nodeId: 'a.placed' });
      expect(result).toEqual({ status: 'applied', contexts: ['a', 'b'] });
      expect(file('b')).not.toContain('a.placed');
      expect(await createReadTools(dir).eventgraph_validate.run({})).toEqual({ valid: true, errors: [] });
    });

    it('leaves a context alone that holds no edge to the node, whatever its formatting', async () => {
      setup('auto', { ...TWO, c: 'context: c\nnodes:\n  other:   {type: policy,   idempotent: true}\nedges: {}\n' });
      const before = file('c');
      const result = await createWriteTools(dir).eventgraph_remove_node.run({ nodeId: 'a.placed' });
      expect(result).toEqual({ status: 'applied', contexts: ['a', 'b'] });
      expect(file('c')).toBe(before);
    });

    it('shows the change to every file it touches in prompt mode', async () => {
      setup('prompt', TWO);
      const before = file('b');
      const result = await createWriteTools(dir).eventgraph_remove_node.run({ nodeId: 'placed' });
      expect(result.status).toBe('proposed');
      const diff = (result as { pendingDiff: string }).pendingDiff;
      expect(diff).toContain('--- contexts/a/model.yaml');
      expect(diff).toContain('--- contexts/b/model.yaml');
      expect(file('b')).toBe(before);
    });
  });

  describe('wrong input is an error, not an empty answer', () => {
    beforeEach(() => setup('auto', TWO));

    it('get_node takes a bare id like the other read tools', async () => {
      const result = await createReadTools(dir).eventgraph_get_node.run({ nodeId: 'placed' });
      expect(result.node).toMatchObject({ id: 'placed', context: 'a', type: 'event' });
    });

    it('get_node, impact and query refuse a node that does not exist', async () => {
      const read = createReadTools(dir);
      await expect(read.eventgraph_get_node.run({ nodeId: 'nope' })).rejects.toThrow('unknown node "nope"');
      await expect(read.eventgraph_impact.run({ nodeId: 'nope' })).rejects.toThrow('unknown node "nope"');
      await expect(read.eventgraph_query.run({ expr: 'downstream:nope' })).rejects.toThrow('unknown node "nope"');
    });

    it('query refuses a filter without a value and a path without two ends', async () => {
      const read = createReadTools(dir);
      await expect(read.eventgraph_query.run({ expr: 'downstream:' })).rejects.toThrow('needs a value');
      await expect(read.eventgraph_query.run({ expr: 'path:placed' })).rejects.toThrow('path needs two ids');
    });

    it('check refuses an unknown context', async () => {
      await expect(createReadTools(dir).eventgraph_check.run({ context: 'nope' })).rejects.toThrow('unknown context "nope"');
    });
  });

  describe('eventgraph_check', () => {
    it('reports shape errors and is not ok when validate rejects the model', async () => {
      setup('auto', { a: 'context: a\nnodes:\n  place: { type: command }\nedges:\n  produces: { place: [nowhere] }\n' });
      const result = await createReadTools(dir).eventgraph_check.run({});
      expect(result.ok).toBe(false);
      expect(result.shape).toEqual([expect.objectContaining({ type: 'dangling-edge' })]);
    });

    it('returns 10 findings by default, each hint once, and filters by node', async () => {
      const nodes = Array.from({ length: 12 }, (_, i) => `  e${i}: { type: event }\n`).join('');
      setup('auto', { a: `context: a\nnodes:\n  user: { type: actor }\n  order: { type: aggregate, immortal: true }\n${nodes}edges: {}\n` });
      const check = createReadTools(dir).eventgraph_check;

      const first = await check.run({});
      expect(first.findings).toHaveLength(10);
      expect(first.total).toBeGreaterThan(10);
      for (const f of first.findings) expect(f).not.toHaveProperty('hint');
      expect(Object.keys(first.hints).sort()).toEqual([...new Set(first.findings.map(f => f.rule))].sort());

      expect((await check.run({ limit: 0 })).findings).toHaveLength(first.total);
      const one = await check.run({ node: 'e3', limit: 0 });
      // ok speaks for the model, not for the filtered view.
      expect(one.ok).toBe(first.ok);
      expect(one.findings.length).toBeGreaterThan(0);
      expect(one.findings.every(f => f.node === 'a.e3')).toBe(true);
    });
  });

  describe('query and impact', () => {
    beforeEach(() => setup('auto', TWO));

    it('return id, type and label unless asked for whole nodes', async () => {
      const read = createReadTools(dir);
      expect((await read.eventgraph_query.run({ expr: 'type:policy' })).nodes).toEqual([{ id: 'b.notify', type: 'policy', label: 'Notify' }]);
      expect((await read.eventgraph_query.run({ expr: 'type:policy', full: true })).nodes[0]).toHaveProperty('data');
      const impact = await read.eventgraph_impact.run({ nodeId: 'place' });
      expect(impact.direct).toContainEqual({ id: 'a.placed', type: 'event', label: 'Placed' });
      expect(impact.upstream).toContainEqual({ id: 'a.user', type: 'actor', label: 'User' });
    });
  });

  describe('eventgraph_rules', () => {
    beforeEach(() => setup('auto', TWO));

    it('explains one rule, or lists the ids per lane', async () => {
      const rules = createReadTools(dir).eventgraph_rules;
      expect(await rules.run({ id: 'event-no-consumer' })).toMatchObject({ id: 'event-no-consumer', lane: 'structure', about: expect.any(String) });
      expect((await rules.run({})).lanes?.structure).toContain('event-no-consumer');
      await expect(rules.run({ id: 'nope' })).rejects.toThrow('unknown rule');
    });
  });

  describe('eventgraph_traces', () => {
    it('refuses a path outside the project and a locked project', async () => {
      setup('auto', TWO);
      const traces = createMetaTools(dir).eventgraph_traces;
      await expect(traces.run({ aggregate: 'order', output: '../escaped.json' })).rejects.toThrow('must stay inside');
      writeFileSync(join(dir, 'eventgraph.yaml'), readFileSync(join(dir, 'eventgraph.yaml'), 'utf-8').replace('write: auto', 'write: locked'));
      await expect(traces.run({ aggregate: 'order', output: 'x.json' })).rejects.toThrow('locked');
    });

    it('writes the replay table to a file and answers with counts', async () => {
      setup('auto', {
        a: 'context: a\nnodes:\n  user: { type: actor }\n  lamp: { type: aggregate, immortal: true, state: { on: [false, true] }, initial: { on: false } }\n  switch-on: { type: command, rejects: { ALREADY_ON: on == true } }\n  switched-on: { type: event, effect: { on: true } }\nedges:\n  issues: { user: [switch-on] }\n  produces: { switch-on: [switched-on] }\n  acts-on: { switch-on: [lamp] }\n  belongs-to: { switched-on: [lamp] }\n',
      });
      const result = await createMetaTools(dir).eventgraph_traces.run({ aggregate: 'lamp', output: 'tests/lamp.traces.json' });
      expect(result).toMatchObject({ aggregate: 'a.lamp', states: 2, transitions: 2 });
      expect(existsSync(join(root, 'tests', 'lamp.traces.json'))).toBe(true);
      expect(JSON.parse(readFileSync(join(root, 'tests', 'lamp.traces.json'), 'utf-8')).aggregate).toBe('a.lamp');
    });
  });
});
