import { Command } from 'commander';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import {
  AGENT_BLOCK_END,
  AGENT_BLOCK_START,
  agentInstructionsBlock,
  findProjectDir,
  pinnedInvocations,
  type Invocations,
} from 'eventgraph-core';
import { cliVersion } from '../util.js';

const INSTRUCTION_FILES = ['CLAUDE.md', 'AGENTS.md'];

/** A CLAUDE.md that imports AGENTS.md already shows its section; a second copy would load twice. */
const importsAgents = (root: string) => /^@(?:\.\/)?AGENTS\.md\s*$/m.test(readFileSync(join(root, 'CLAUDE.md'), 'utf-8'));

/**
 * The section goes into every instruction file the project already keeps, so
 * whichever agent reads whichever file finds it; a project with neither gets a
 * CLAUDE.md. A second run replaces the section, which is how the pinned
 * version moves on.
 */
function writeInstructions(root: string, run: Invocations): string[] {
  const existing = INSTRUCTION_FILES.filter(name => existsSync(join(root, name))).filter(
    (name, _, all) => !(name === 'CLAUDE.md' && all.includes('AGENTS.md') && importsAgents(root)),
  );
  const targets = existing.length > 0 ? existing : ['CLAUDE.md'];
  const block = agentInstructionsBlock(run);

  return targets.map(name => {
    const path = join(root, name);
    const before = existsSync(path) ? readFileSync(path, 'utf-8') : '';
    const start = before.indexOf(AGENT_BLOCK_START);
    const end = before.indexOf(AGENT_BLOCK_END);
    let after: string;
    if (start >= 0 && end > start) {
      after = before.slice(0, start) + block + before.slice(end + AGENT_BLOCK_END.length);
    } else if (before.trim() === '') {
      after = block + '\n';
    } else {
      after = before.replace(/\n*$/, '\n\n') + block + '\n';
    }
    if (after === before) return `${name}: up to date`;
    writeFileSync(path, after);
    return `${name}: ${start >= 0 ? 'section updated' : before ? 'section added' : 'created'}`;
  });
}

function isOurs(entry: unknown): boolean {
  const e = entry as { command?: unknown; args?: unknown };
  return e?.command === 'npx' && Array.isArray(e.args) && e.args.some(a => typeof a === 'string' && a.startsWith('eventgraph-mcp'));
}

/**
 * Registers the server in the project's .mcp.json, the file Claude Code reads
 * for project servers. An entry someone set up differently (a global binary, a
 * local build) is theirs and stays.
 */
function writeMcp(root: string, run: Invocations): string {
  const path = join(root, '.mcp.json');
  let config: { mcpServers?: Record<string, unknown> } = {};
  if (existsSync(path)) {
    try {
      config = JSON.parse(readFileSync(path, 'utf-8'));
    } catch {
      return '.mcp.json: not valid JSON, left alone';
    }
  }
  const servers = (config.mcpServers ??= {});
  const [command, ...args] = run.mcp.split(' ');
  const wanted = { command, args };
  const current = servers.eventgraph;
  if (current && !isOurs(current)) return '.mcp.json: kept the existing eventgraph entry';
  if (JSON.stringify(current) === JSON.stringify(wanted)) return '.mcp.json: up to date';
  servers.eventgraph = wanted;
  writeFileSync(path, JSON.stringify(config, null, 2) + '\n');
  return `.mcp.json: ${current ? 'updated' : 'added'} eventgraph (${run.mcp})`;
}

/** The directory holding eventgraph/, or the current one before there is a project. */
function projectRoot(): string {
  const projectDir = findProjectDir();
  if (!projectDir) return process.cwd();
  return basename(projectDir) === 'eventgraph' ? dirname(projectDir) : projectDir;
}

export function agentSetup(root: string, opts: { mcp: boolean } = { mcp: true }): string[] {
  const run = pinnedInvocations(cliVersion());
  const lines = writeInstructions(root, run);
  if (opts.mcp) lines.push(writeMcp(root, run));
  return lines;
}

export function registerAgentSetupCommand(program: Command): void {
  program
    .command('agent-setup')
    .description("Point this project's agents at eventgraph: a section in CLAUDE.md/AGENTS.md and the MCP server in .mcp.json")
    .option('-d, --dir <path>', 'Project root (default: the directory holding eventgraph/)')
    .option('--no-mcp', 'leave .mcp.json alone')
    .action((opts) => {
      const root = opts.dir ?? projectRoot();
      for (const line of agentSetup(root, { mcp: opts.mcp })) console.log(line);
    });
}
