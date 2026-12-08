import { writeFileSync } from 'node:fs';
import { Command } from 'commander';
import { behaviourOf, lookupId, replayTable, type SemanticsSpec } from 'eventgraph-core';
import { loadOrFail } from '../util.js';

/** The checked behaviour of one aggregate, or exit with why there is none. */
export function behaviourSpecOrExit(aggregate: string): { id: string; spec: SemanticsSpec } {
  const { graph } = loadOrFail();
  let id: string | undefined;
  try {
    id = lookupId(graph, aggregate);
  } catch (error) {
    console.error('Error: ' + (error as Error).message);
    process.exit(1);
  }
  const behaviour = behaviourOf(graph).find(b => id && b.members.includes(graph.getNode(id)!));
  if (!behaviour) {
    console.error('Error: "' + aggregate + '" is not an aggregate with state. See docs/behaviour.md.');
    process.exit(1);
  }
  if (!behaviour.spec) {
    console.error('Error: the behaviour of "' + aggregate + '" is incomplete; run "eventgraph check --lane behaviour".');
    process.exit(1);
  }
  return { id: id!, spec: behaviour.spec };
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
