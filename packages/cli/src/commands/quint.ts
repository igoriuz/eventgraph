import { writeFileSync } from 'node:fs';
import { Command } from 'commander';
import { renderQuint } from 'eventgraph-core';
import { behaviourSpecOrExit } from './traces.js';

/**
 * Writes an aggregate's behaviour as a Quint module, for an independent check
 * with Quint's simulator or Apalache (\`quint verify\`).
 */
export function registerQuintCommand(program: Command): void {
  program
    .command('quint <aggregate>')
    .description("Write an aggregate's behaviour as a Quint module for an independent model checker")
    .option('-o, --output <file>', 'write to a file instead of stdout')
    .action((aggregate: string, opts: { output?: string }) => {
      const { id, spec } = behaviourSpecOrExit(aggregate);
      let code: string;
      try {
        code = renderQuint(spec, id.split('.').pop()!.replace(/-/g, '_'));
      } catch (error) {
        console.error('Error: ' + (error as Error).message);
        process.exit(1);
      }
      if (opts.output) {
        writeFileSync(opts.output, code);
        console.log('Quint module written to ' + opts.output + '; check it with: quint verify ' + opts.output + ' --invariant=allInvariants');
      } else {
        process.stdout.write(code);
      }
    });
}
