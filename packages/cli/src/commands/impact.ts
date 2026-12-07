import { Command } from 'commander';
import { analyzeImpact, lookupId } from 'eventgraph-core';
import { loadOrFail, formatNode } from '../util.js';

export function registerImpactCommand(program: Command): void {
  program
    .command('impact')
    .argument('<node-id>', 'Node ID (e.g., order-placed or payments.order-placed)')
    .description('Analyze impact: what a change sets off, and who reads or calls what it changes')
    .option('--depth <n>', 'Max traversal depth', '100')
    .action((nodeId, opts) => {
      const { graph } = loadOrFail();

      let qualifiedId: string | undefined;
      try {
        qualifiedId = lookupId(graph, nodeId);
      } catch (error) {
        console.error(`Error: ${(error as Error).message}`);
        process.exit(1);
      }
      if (!qualifiedId) {
        console.error(`Node not found: ${nodeId}`);
        process.exit(1);
      }

      const maxDepth = Number(opts.depth);
      if (!Number.isInteger(maxDepth) || maxDepth < 1) {
        console.error(`--depth must be a positive whole number, got "${opts.depth}"`);
        process.exit(1);
      }
      const result = analyzeImpact(graph, qualifiedId, { maxDepth });

      const riskColors: Record<string, string> = {
        low: '\x1b[32m',
        medium: '\x1b[33m',
        high: '\x1b[31m',
      };
      const reset = '\x1b[0m';

      console.log(`\nImpact Analysis: ${qualifiedId}`);
      console.log(`Risk: ${riskColors[result.risk]}${result.risk.toUpperCase()}${reset} (${result.totalAffected} affected nodes)`);
      console.log(`Cross-context: ${result.crossContext ? 'yes' : 'no'}`);
      console.log(`Affected contexts: ${result.affectedContexts.join(', ') || 'none'}`);

      if (result.direct.length > 0) {
        console.log(`\nDirect (${result.direct.length}):`);
        for (const node of result.direct) {
          console.log('  ' + formatNode(node));
        }
      }

      if (result.transitive.length > 0) {
        console.log(`\nTransitive (${result.transitive.length}):`);
        for (const node of result.transitive) {
          console.log('  ' + formatNode(node));
        }
      }

      if (result.upstreamDependents.length > 0) {
        console.log(`\nUpstream, leading here (${result.upstreamDependents.length}):`);
        for (const node of result.upstreamDependents) {
          console.log('  ' + formatNode(node));
        }
      }
    });
}
