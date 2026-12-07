import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { tryCli } from './cli-runner.js';

let root: string;
const model = (codes: string) =>
  'context: app\nnodes:\n  pay: { type: command, rejects: [' + codes + '] }\n  paid: { type: event }\nedges:\n  produces: { pay: [paid] }\n';

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'eventgraph-cli-contract-'));
  mkdirSync(join(root, 'eventgraph', 'contexts', 'app'), { recursive: true });
  writeFileSync(join(root, 'eventgraph', 'eventgraph.yaml'), 'name: t\npreset: event-modeling\ncontexts: [app]\n');
  writeFileSync(join(root, 'eventgraph', 'contexts', 'app', 'model.yaml'), model('DECLINED'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('contract', () => {
  it('writes the contract and passes --check until the model changes', () => {
    expect(tryCli('contract --lang ts -o contract.ts', { cwd: root }).status).toBe(0);
    expect(readFileSync(join(root, 'contract.ts'), 'utf-8')).toContain('"pay": { rejects: ["DECLINED"], emits: ["paid"] },');
    expect(tryCli('contract --lang ts -o contract.ts --check', { cwd: root })).toMatchObject({ status: 0 });

    writeFileSync(join(root, 'eventgraph', 'contexts', 'app', 'model.yaml'), model('DECLINED, EXPIRED'));
    const stale = tryCli('contract --lang ts -o contract.ts --check', { cwd: root });
    expect(stale.status).toBe(1);
    expect(stale.stdout).toContain('contract.ts is stale');
  });

  it('prints Swift to stdout and refuses an unknown language', () => {
    expect(tryCli('contract --lang swift', { cwd: root }).stdout).toContain('public enum PayRejection: String, CaseIterable, Sendable {');
    const bad = tryCli('contract --lang kotlin', { cwd: root });
    expect(bad.status).toBe(1);
    expect(bad.stdout).toContain('--lang must be one of ts, swift, dart');
  });
});
