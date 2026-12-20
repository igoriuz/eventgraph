import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..', '..', '..');
const json = (path: string) => JSON.parse(readFileSync(join(ROOT, path), 'utf-8'));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : name.endsWith('.md') ? [path] : [];
  });
}

/**
 * A release raises versions in several places, and the skills pin the CLI by
 * minor version. A pin left behind sends every agent to the previous release
 * without anyone noticing, so the release cannot pass with one.
 */
describe('release versions', () => {
  const version = json('packages/cli/package.json').version as string;
  const minor = version.split('.').slice(0, 2).join('.');

  it('is the same in every package and in the Claude Code plugin', () => {
    for (const path of ['packages/core/package.json', 'packages/mcp/package.json', 'packages/viewer/package.json', '.claude-plugin/plugin.json']) {
      expect({ path, version: json(path).version }).toEqual({ path, version });
    }
  });

  it('is what every pinned npx call in the skills names', () => {
    const stale = files(join(ROOT, 'skills')).flatMap(path =>
      [...readFileSync(path, 'utf-8').matchAll(/eventgraph-(?:cli|mcp)@(\d+\.\d+)/g)]
        .filter(m => m[1] !== minor)
        .map(m => `${relative(ROOT, path)}: ${m[0]}`),
    );
    expect(stale).toEqual([]);
  });
});
