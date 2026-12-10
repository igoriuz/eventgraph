import { describe, it, expect, afterEach } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execCli, tryCli } from './cli-runner.js';

/** check used to say ok on a model validate rejects, so an agent looping on check never saw it. */
describe('check on a model with shape errors', () => {
  let dir: string;
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const setup = () => {
    dir = mkdtempSync(join(tmpdir(), 'eventgraph-check-shape-'));
    mkdirSync(join(dir, 'eventgraph', 'contexts', 'a'), { recursive: true });
    writeFileSync(join(dir, 'eventgraph', 'eventgraph.yaml'), 'name: t\nversion: 1\npreset: event-modeling\ncontexts:\n  - a\n');
    writeFileSync(
      join(dir, 'eventgraph', 'contexts', 'a', 'model.yaml'),
      'context: a\nnodes:\n  user: { type: actor }\n  order: { type: aggregate, immortal: true }\n  place: { type: command }\nedges:\n  produces: { place: [nowhere] }\n',
    );
    return dir;
  };

  it('reports them first and fails', () => {
    const result = tryCli('check', { cwd: setup() });
    expect(result.status).toBe(1);
    expect(result.stdout).toMatch(/^✗ shape .*\[dangling-edge\]/);
  });

  it('puts them in the JSON and is not ok', () => {
    const result = tryCli('check --json', { cwd: setup() });
    const json = JSON.parse(result.stdout);
    expect(json.ok).toBe(false);
    expect(json.shape).toEqual([expect.objectContaining({ type: 'dangling-edge' })]);
  });

  it('fails on errors even when --next shows none of them', () => {
    const result = tryCli('check --next 0', { cwd: setup() });
    expect(result.status).toBe(1);
    expect(result.stdout).not.toContain('✓');
  });

  it('prints the version from package.json', () => {
    const pkg = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', 'package.json'), 'utf-8'));
    expect(execCli('--version', { cwd: setup() }).trim()).toBe(pkg.version);
  });
});
