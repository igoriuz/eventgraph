import { Command } from 'commander';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { exec } from 'node:child_process';
import { generateViewerHtml } from 'eventgraph-viewer';
import { checkGraph, loadPreset, lookupId } from 'eventgraph-core';
import { loadOrFail, presetsDir } from '../util.js';

export function registerViewCommand(program: Command): void {
  program
    .command('view')
    .description('Generate and open the HTML viewer')
    .option('-o, --output <path>', 'Output file path')
    .option('--no-open', 'Do not open in browser')
    .option('-f, --focus <node>', 'Open on the page of this node')
    .action((opts: { output?: string; open?: boolean; focus?: string }) => {
      const { projectDir, config, graph } = loadOrFail();

      let start: string | undefined;
      if (opts.focus) {
        try {
          start = lookupId(graph, opts.focus);
        } catch (error) {
          console.error(`Error: ${(error as Error).message}`);
          process.exit(1);
        }
        if (!start) {
          console.error(`Error: unknown node "${opts.focus}"`);
          process.exit(1);
        }
      }

      const findings = checkGraph(graph, loadPreset(config.preset, presetsDir()));
      const html = generateViewerHtml(graph, config.name, { findings, start });
      const outputPath = opts.output ?? join(projectDir, '..', 'eventgraph-viewer.html');

      writeFileSync(outputPath, html);
      console.log(`Viewer generated: ${outputPath}`);
      console.log(`  ${graph.getAllNodes().length} nodes, ${findings.length} finding(s)`);

      if (opts.open !== false) {
        const openCmd =
          process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open';
        exec(`${openCmd} "${outputPath}"`);
      }
    });
}
