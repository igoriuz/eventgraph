import { Command } from 'commander';
import { agentGuide, checkGraph, findProjectDir, loadPreset, loadProject, pinnedInvocations, type Invocations } from 'eventgraph-core';
import { cliVersion, presetsDir } from '../util.js';

/**
 * Where the agent stands right now, so the guide ends on the one command worth
 * running next instead of a list of all of them.
 */
function here(run: Invocations): string {
  const cwd = process.cwd();
  const projectDir = findProjectDir(cwd);
  if (!projectDir) {
    return [
      `No eventgraph/ in ${cwd} or above.`,
      `Start one: \`${run.cli} init --yes --context <name>\`; from existing code, then \`${run.cli} scaffold | ${run.cli} apply -\`.`,
    ].join('\n');
  }
  try {
    const { config, graph } = loadProject(projectDir);
    const findings = checkGraph(graph, loadPreset(config.preset, presetsDir()));
    const errors = findings.filter(f => f.severity === 'error').length;
    const size = `Project "${config.name}" in ${projectDir}: ${config.contexts.length} context(s), ${graph.getAllNodes().length} nodes.`;
    if (findings.length === 0) return `${size}\ncheck is clean. Next: \`${run.cli} verify\`, or model the next flow.`;
    return `${size}\ncheck: ${errors} error(s), ${findings.length - errors} warning(s). Next: \`${run.cli} check --next 3\`.`;
  } catch (error) {
    return `The model in ${projectDir} does not load: ${(error as Error).message}\nNext: \`${run.cli} validate\`.`;
  }
}

export function printGuide(general: boolean): void {
  const run = pinnedInvocations(cliVersion());
  const preset = loadPreset('event-modeling', presetsDir());
  console.log(agentGuide(run, preset));
  if (!general) console.log(`## Here\n\n${here(run)}`);
}

export function registerGuideCommand(program: Command): void {
  program
    .command('guide')
    .description('What eventgraph is and how to work with it, for an agent starting cold')
    .option('--general', 'leave out the part about the current directory')
    .action((opts) => printGuide(Boolean(opts.general)));
}
