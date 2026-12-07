import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { Command } from 'commander';
import { contractModel, renderDart, renderSwift, renderTypeScript } from 'eventgraph-core';
import { loadOrFail } from '../util.js';

const RENDERERS = { ts: renderTypeScript, swift: renderSwift, dart: renderDart } as const;

/**
 * Generates the contract between model and code: command, event and refusal
 * ids as types. With --check it only compares, so CI fails when the model
 * changed and the generated file did not follow.
 */
export function registerContractCommand(program: Command): void {
  program
    .command('contract')
    .description('Generate the model contract as code (ts, swift, dart): ids and refusal codes the compiler can hold the code to')
    .requiredOption('--lang <lang>', 'ts, swift or dart')
    .option('-o, --output <file>', 'write to a file instead of stdout')
    .option('--check', 'fail when the file given with -o differs from what the model generates')
    .action((opts: { lang: string; output?: string; check?: boolean }) => {
      const render = RENDERERS[opts.lang as keyof typeof RENDERERS];
      if (!render) {
        console.error('Error: --lang must be one of ' + Object.keys(RENDERERS).join(', '));
        process.exit(1);
      }
      const { graph } = loadOrFail();
      const code = render(contractModel(graph));

      if (opts.check) {
        if (!opts.output) {
          console.error('Error: --check needs the file to compare with, given with -o');
          process.exit(1);
        }
        const current = existsSync(opts.output) ? readFileSync(opts.output, 'utf-8') : undefined;
        if (current === code) {
          console.log('✓ ' + opts.output + ' matches the model');
          return;
        }
        console.error('✗ ' + opts.output + (current === undefined ? ' does not exist' : ' is stale') +
          '; run "eventgraph contract --lang ' + opts.lang + ' -o ' + opts.output + '"');
        process.exitCode = 1;
        return;
      }

      if (opts.output) {
        writeFileSync(opts.output, code);
        console.log('contract written to ' + opts.output);
      } else {
        process.stdout.write(code);
      }
    });
}
