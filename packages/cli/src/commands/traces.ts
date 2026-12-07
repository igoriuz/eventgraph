import { writeFileSync } from 'node:fs';
import { Command } from 'commander';
import { behaviourOf, lookupId, replayTable } from 'eventgraph-core';
import { loadOrFail } from '../util.js';

/**
 * Writes the replay cases of one aggregate's behaviour: every transition and
 * every refusal the checker saw, as steps with the expected events and state.
 * A test in the app's own language replays them against the real code.
 */
export function registerTracesCommand(program: Command): void {
  program
    .command('traces <aggregate>')
    .description("Write an aggregate's checked transitions as a replay table for tests (JSON)")
    .option('-o, --output <file>', 'write to a file instead of stdout')
    .action((aggregate: string, opts: { output?: string }) => {
      const { graph } = loadOrFail();
      let id: string | undefined;
      try {
        id = lookupId(graph, aggregate);
      } catch (error) {
        console.error('Error: ' + (error as Error).message);
        process.exit(1);
      }
      const behaviour = behaviourOf(graph).find(b => id && graph.getNode(id) === b.aggregate);
      if (!behaviour) {
        console.error('Error: "' + aggregate + '" is not an aggregate with state. See docs/behaviour.md.');
        process.exit(1);
      }
      if (!behaviour.spec) {
        console.error('Error: the behaviour of "' + aggregate + '" is incomplete; run "eventgraph check --lane behaviour".');
        process.exit(1);
      }
      const table = replayTable(behaviour.spec);
      // One state or transition per line: diffable when the model changes, small enough to commit.
      const json = '{\n' + [
        '"aggregate": ' + JSON.stringify(id),
        '"events": ' + JSON.stringify(table.events),
        '"states": [\n' + table.states.map(s => JSON.stringify(s)).join(',\n') + '\n]',
        '"reachedBy": ' + JSON.stringify(table.reachedBy),
        '"transitions": [\n' + table.transitions.map(t => JSON.stringify(t)).join(',\n') + '\n]',
      ].join(',\n') + '\n}\n';
      if (opts.output) {
        writeFileSync(opts.output, json);
        console.log(table.states.length + ' states, ' + table.transitions.length + ' transitions written to ' + opts.output);
      } else {
        process.stdout.write(json);
      }
    });
}
