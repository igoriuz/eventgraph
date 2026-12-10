import { writeFileSync } from 'node:fs';
import { Command } from 'commander';
import { behaviourSpecFor, replayTable, replayTableJson, type SemanticsSpec } from 'eventgraph-core';
import { loadOrFail } from '../util.js';

/** The checked behaviour of one aggregate, or exit with why there is none. */
export function behaviourSpecOrExit(aggregate: string): { id: string; spec: SemanticsSpec } {
  const { graph } = loadOrFail();
  try {
    return behaviourSpecFor(graph, aggregate);
  } catch (error) {
    console.error('Error: ' + (error as Error).message);
    process.exit(1);
  }
}

/**
 * Writes the replay table of one aggregate's behaviour: every state the
 * checker reached and every command tried in it, with the expected events.
 * A test in the app's own language replays it against the real code.
 */
export function registerTracesCommand(program: Command): void {
  program
    .command('traces <aggregate>')
    .description("Write an aggregate's checked transitions as a replay table for tests (JSON)")
    .option('-o, --output <file>', 'write to a file instead of stdout')
    .action((aggregate: string, opts: { output?: string }) => {
      const { id, spec } = behaviourSpecOrExit(aggregate);
      const table = replayTable(spec);
      const json = replayTableJson(id, table);
      if (opts.output) {
        writeFileSync(opts.output, json);
        console.log(table.states.length + ' states, ' + table.transitions.length + ' transitions written to ' + opts.output);
      } else {
        process.stdout.write(json);
      }
    });
}
