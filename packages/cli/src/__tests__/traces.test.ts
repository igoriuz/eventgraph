import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { tryCli } from './cli-runner.js';

const MODEL = join(import.meta.dirname, '../../../core/src/__tests__/fixtures/workout-session.model.yaml');
let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'eventgraph-cli-traces-'));
  mkdirSync(join(root, 'eventgraph', 'contexts', 'training'), { recursive: true });
  writeFileSync(join(root, 'eventgraph', 'eventgraph.yaml'), 'name: t\npreset: event-modeling\ncontexts: [training]\n');
  copyFileSync(MODEL, join(root, 'eventgraph', 'contexts', 'training', 'model.yaml'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('list --json', () => {
  it('prints the nodes with qualified ids, filters applied', () => {
    const { stdout, status } = tryCli('list --json --type invariant', { cwd: root });
    expect(status).toBe(0);
    expect(JSON.parse(stdout)).toEqual([
      { id: 'training.finished-has-sets', type: 'invariant', label: 'Finished Has Sets', data: { holds: 'phase == finished implies done > 0' } },
    ]);
  });
});

describe('quint', () => {
  it('writes the behaviour as a Quint module', () => {
    const { stdout, status } = tryCli('quint workout-session', { cwd: root });
    expect(status).toBe(0);
    expect(stdout).toContain('module workoutSession {');
    expect(stdout).toContain('val allInvariants = and {');
  });
});

describe('aggregates linked by policies', () => {
  const SHOP = join(import.meta.dirname, '../../../core/src/__tests__/fixtures/shop-policies.model.yaml');
  beforeEach(() => {
    mkdirSync(join(root, 'eventgraph', 'contexts', 'shop'), { recursive: true });
    writeFileSync(join(root, 'eventgraph', 'eventgraph.yaml'), 'name: t\npreset: event-modeling\ncontexts: [shop]\n');
    copyFileSync(SHOP, join(root, 'eventgraph', 'contexts', 'shop', 'model.yaml'));
  });

  it('writes the joint table for either aggregate', () => {
    for (const aggregate of ['order', 'payment']) {
      const { stdout, status } = tryCli('traces ' + aggregate, { cwd: root });
      expect(status, aggregate).toBe(0);
      expect(JSON.parse(stdout).transitions.some((t: { command: string }) => t.command === 'deliver charge-on-order')).toBe(true);
    }
  });

  it('exports the joint module with its queues for either aggregate', () => {
    for (const aggregate of ['order', 'payment']) {
      const { stdout, status } = tryCli('quint ' + aggregate, { cwd: root });
      expect(status, aggregate).toBe(0);
      expect(stdout).toContain('  var pendingChargeOnOrder: int');
      expect(stdout).toContain('    deliverChargeOnOrder,');
    }
  });
});

describe('traces', () => {
  it('writes the checked transitions as a replay table', () => {
    const { stdout, status } = tryCli('traces workout-session -o table.json', { cwd: root });
    expect(status).toBe(0);
    expect(stdout).toMatch(/^\d+ states, \d+ transitions written to table.json/);
    const table = JSON.parse(readFileSync(join(root, 'table.json'), 'utf-8'));
    expect(table.aggregate).toBe('training.workout-session');
    expect(table.states[0]).toEqual({ phase: 'none', exercise: 0, set: 0, done: 0 });
    expect(table.transitions).toContainEqual({ from: 0, command: 'begin-session', events: ['session-started'], to: 1 });
    expect(table.transitions).toContainEqual({ from: 0, command: 'log-set', refused: 'NO_ACTIVE_WORKOUT' });
  });

  it('refuses an aggregate whose behaviour is incomplete', () => {
    const file = join(root, 'eventgraph', 'contexts', 'training', 'model.yaml');
    writeFileSync(file, readFileSync(file, 'utf-8').replace("  warm-up-done: { type: event, effect: { phase: target } }", '  warm-up-done: { type: event }'));
    const { stdout, status } = tryCli('traces workout-session', { cwd: root });
    expect(status).toBe(1);
    expect(stdout).toContain('incomplete');
  });

  it('refuses a node that is not an aggregate with state', () => {
    const { stdout, status } = tryCli('traces log-set', { cwd: root });
    expect(status).toBe(1);
    expect(stdout).toContain('not an aggregate with state');
  });

  it('prints the trace of a behaviour finding under it', () => {
    const file = join(root, 'eventgraph', 'contexts', 'training', 'model.yaml');
    writeFileSync(file, readFileSync(file, 'utf-8').replace('      - when: exercise == 1 and done == 0\n        events: [exercise-skipped, session-discarded]\n', ''));
    const { stdout } = tryCli('check --lane behaviour', { cwd: root });
    expect(stdout).toContain('[invariant-can-break]');
    expect(stdout).toContain('    4. skip-exercise → exercise-skipped, session-finished');
  });
});
