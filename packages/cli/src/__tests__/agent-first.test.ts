import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GUIDE_EXAMPLE } from 'eventgraph-core';
import { tryCli } from './cli-runner.js';

/**
 * An agent that has only heard the name: the bare command, the guide's own
 * example, and the files that tell the next agent in a project about it.
 */
describe('agent first', () => {
  let dir: string;
  const run = (args: string, input = '') => tryCli(args, { cwd: dir, input });
  const read = (name: string) => readFileSync(join(dir, name), 'utf-8');

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'eventgraph-agent-first-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('prints the guide for the bare command, ending on the next step here', () => {
    const result = run('');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('# eventgraph: event modelling you can check');
    expect(result.stdout).toMatch(/## Here\n\nNo eventgraph\/ in .* or above\./);
  });

  it('names only commands and arguments the CLI accepts', () => {
    const guide = run('guide --general').stdout;
    const commands = new Set([...guide.matchAll(/(?:`|^\s+)eventgraph ([a-z][a-z-]*)/gm)].map(m => m[1]!));
    expect(commands.size).toBeGreaterThan(8);
    for (const command of commands) expect({ command, status: run(`${command} --help`).status }).toEqual({ command, status: 0 });

    expect(run('rules command-no-feedback').stdout).toContain('command-no-feedback');
    expect(run('rules no-such-rule').status).toBe(2);
  });

  it('still reports an unknown command as one', () => {
    const result = run('bogus');
    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain("unknown command 'bogus'");
  });

  it("the guide's example applies to a fresh project and checks clean", () => {
    expect(run('init --yes --context shop --no-agent-setup').status).toBe(0);
    expect(run('apply -', GUIDE_EXAMPLE).status).toBe(0);
    expect(run('check').status).toBe(0);
    expect(run('guide').stdout).toContain('check is clean');
  });

  it('init points the project at eventgraph unless told not to', () => {
    run('init --yes --context shop');
    expect(read('CLAUDE.md')).toContain('<!-- eventgraph:start -->');
    expect(JSON.parse(read('.mcp.json')).mcpServers.eventgraph.args[1]).toMatch(/^eventgraph-mcp@\d+\.\d+$/);

    const other = mkdtempSync(join(tmpdir(), 'eventgraph-agent-first-'));
    tryCli('init --yes --context shop --no-agent-setup', { cwd: other });
    expect(existsSync(join(other, 'CLAUDE.md'))).toBe(false);
    expect(existsSync(join(other, '.mcp.json'))).toBe(false);
    rmSync(other, { recursive: true, force: true });
  });

  it('writes into every instruction file the project keeps, and only once', () => {
    writeFileSync(join(dir, 'CLAUDE.md'), '# App\n');
    writeFileSync(join(dir, 'AGENTS.md'), '# Agents\n');
    run('init --yes --context shop');
    run('agent-setup');

    for (const name of ['CLAUDE.md', 'AGENTS.md']) {
      const text = read(name);
      expect(text.split('<!-- eventgraph:start -->').length).toBe(2);
      expect(text.startsWith(name === 'CLAUDE.md' ? '# App\n\n' : '# Agents\n\n')).toBe(true);
    }
    expect(run('agent-setup').stdout).toBe('CLAUDE.md: up to date\nAGENTS.md: up to date\n.mcp.json: up to date\n');
  });

  it('writes once when CLAUDE.md imports AGENTS.md', () => {
    writeFileSync(join(dir, 'CLAUDE.md'), '@AGENTS.md\n');
    writeFileSync(join(dir, 'AGENTS.md'), '# Agents\n');
    run('init --yes --context shop');
    expect(read('CLAUDE.md')).toBe('@AGENTS.md\n');
    expect(read('AGENTS.md')).toContain('<!-- eventgraph:start -->');
  });

  it('replaces an older section in place, moving the pin on', () => {
    writeFileSync(
      join(dir, 'CLAUDE.md'),
      '# App\n\n<!-- eventgraph:start -->\nold, eventgraph-cli@0.1\n<!-- eventgraph:end -->\n\n## After\n',
    );
    run('init --yes --context shop');
    const text = read('CLAUDE.md');
    expect(text).not.toContain('@0.1\n');
    expect(text.endsWith('<!-- eventgraph:end -->\n\n## After\n')).toBe(true);
  });

  it('keeps an MCP entry someone set up differently, and a .mcp.json it cannot read', () => {
    mkdirSync(join(dir, 'sub'));
    writeFileSync(join(dir, '.mcp.json'), JSON.stringify({ mcpServers: { eventgraph: { command: 'eventgraph-mcp' }, other: { command: 'x' } } }));
    expect(run('agent-setup').stdout).toContain('.mcp.json: kept the existing eventgraph entry');
    expect(JSON.parse(read('.mcp.json')).mcpServers.eventgraph).toEqual({ command: 'eventgraph-mcp' });

    writeFileSync(join(dir, '.mcp.json'), '{ not json');
    expect(run('agent-setup').stdout).toContain('.mcp.json: not valid JSON, left alone');
    expect(read('.mcp.json')).toBe('{ not json');
  });

  it('finds the project root from a subdirectory', () => {
    run('init --yes --context shop --no-agent-setup');
    mkdirSync(join(dir, 'src', 'deep'), { recursive: true });
    tryCli('agent-setup', { cwd: join(dir, 'src', 'deep') });
    expect(existsSync(join(dir, 'CLAUDE.md'))).toBe(true);
    expect(existsSync(join(dir, 'src', 'deep', 'CLAUDE.md'))).toBe(false);
  });
});
