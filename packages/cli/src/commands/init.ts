import { Command } from 'commander';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { stringify as stringifyYaml } from 'yaml';
import inquirer from 'inquirer';
import { isPlainName, pinnedInvocations } from 'eventgraph-core';
import { cliVersion } from '../util.js';
import { agentSetup } from './agent-setup.js';

const WRITE_MODES = ['prompt', 'auto', 'locked'] as const;
type WriteMode = (typeof WRITE_MODES)[number];

interface Answers {
  name: string;
  preset: string;
  agentWrite: WriteMode;
  contexts: string[];
}

/**
 * Everything the prompts ask for is also a flag, and `--yes` skips the prompts
 * entirely. An agent cannot answer an inquirer prompt, so an interactive-only
 * init meant the very first step of the workflow needed a human.
 */
function optionAnswers(opts: Record<string, unknown>): Answers | null {
  if (!opts.yes) return null;
  const contexts = String(opts.context ?? 'core')
    .split(',')
    .map(c => c.trim())
    .filter(Boolean);

  return {
    name: String(opts.name ?? 'my-project'),
    preset: String(opts.preset ?? 'event-modeling'),
    agentWrite: (opts.agentWrite ?? 'prompt') as WriteMode,
    contexts: contexts.length > 0 ? contexts : ['core'],
  };
}

async function promptAnswers(opts: Record<string, unknown>): Promise<Answers> {
  const answers = await inquirer.prompt([
    { type: 'input', name: 'name', message: 'Project name:', default: opts.name ?? 'my-project' },
    {
      type: 'list',
      name: 'preset',
      message: 'Choose a preset:',
      choices: ['event-modeling', 'generic'],
      default: opts.preset ?? 'event-modeling',
    },
    {
      type: 'list',
      name: 'agentWrite',
      message: 'Agent write mode:',
      choices: [
        { name: 'prompt — Agent proposes changes, you confirm', value: 'prompt' },
        { name: 'auto — Agent writes directly', value: 'auto' },
        { name: 'locked — Read-only for agents', value: 'locked' },
      ],
      default: opts.agentWrite ?? 'prompt',
    },
    {
      type: 'input',
      name: 'firstContext',
      message: 'Bounded contexts (comma-separated):',
      default: opts.context ?? 'core',
    },
  ]);

  return {
    name: answers.name,
    preset: answers.preset,
    agentWrite: answers.agentWrite,
    contexts: String(answers.firstContext).split(',').map((c: string) => c.trim()).filter(Boolean),
  };
}

export function registerInitCommand(program: Command): void {
  program
    .command('init')
    .description('Initialize a new eventgraph project')
    .option('-d, --dir <path>', 'Target directory', process.cwd())
    .option('-y, --yes', 'Skip the prompts and use the flags below')
    .option('-n, --name <name>', 'Project name')
    .option('-p, --preset <preset>', 'Preset (event-modeling or generic)')
    .option('-c, --context <names>', 'Bounded contexts, comma-separated')
    .option('--agent-write <mode>', `Agent write mode (${WRITE_MODES.join(', ')})`)
    .option('--no-agent-setup', 'leave CLAUDE.md, AGENTS.md and .mcp.json alone')
    .action(async (opts) => {
      const targetDir = join(opts.dir, 'eventgraph');

      if (existsSync(join(targetDir, 'eventgraph.yaml'))) {
        console.error('Error: eventgraph project already exists in this directory.');
        process.exit(1);
      }

      if (opts.agentWrite && !WRITE_MODES.includes(opts.agentWrite)) {
        console.error(`Error: --agent-write must be one of ${WRITE_MODES.join(', ')}`);
        process.exit(2);
      }

      const answers = optionAnswers(opts) ?? (await promptAnswers(opts));

      const config = {
        name: answers.name,
        version: 1,
        preset: answers.preset,
        agent: { write: answers.agentWrite },
        contexts: answers.contexts,
      };

      const unusable = answers.contexts.filter(c => !isPlainName(c));
      if (unusable.length > 0) {
        console.error(`Error: a context name must be a plain name (letters, digits, "-" and "_"): ${unusable.join(', ')}`);
        process.exit(2);
      }

      for (const context of answers.contexts) {
        mkdirSync(join(targetDir, 'contexts', context), { recursive: true });
        writeFileSync(
          join(targetDir, 'contexts', context, 'model.yaml'),
          `context: ${context}\nnodes: {}\nedges: {}\n`
        );
      }
      writeFileSync(join(targetDir, 'eventgraph.yaml'), stringifyYaml(config, { lineWidth: 120 }));

      console.log(`\nEventgraph project initialized at ${targetDir}`);
      console.log(`  Preset: ${answers.preset}`);
      console.log(`  Agent mode: ${answers.agentWrite}`);
      console.log(`  Contexts: ${answers.contexts.join(', ')}`);
      if (opts.agentSetup) {
        console.log(`\nFor agents (eventgraph agent-setup):`);
        for (const line of agentSetup(opts.dir)) console.log(`  ${line}`);
      }
      // Pinned like the guide: whoever ran init through npx has no `eventgraph` on the PATH.
      const eg = pinnedInvocations(cliVersion()).cli;
      console.log(`\nNext steps:`);
      console.log(`  1. Existing code: ${eg} scaffold --context ${answers.contexts[0]} > draft.yaml, review it, then ${eg} apply draft.yaml`);
      console.log(`     New app:       ${eg} apply model.yaml`);
      console.log(`  2. Find the gaps: ${eg} check --next 3`);
      console.log(`  3. How it works:  ${eg} guide`);
    });
}
