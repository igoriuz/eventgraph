import { Command } from 'commander';
import { checkGraph, LANES, loadPreset, ruleCatalog, unknownRuleIds, validateGraph, type Finding, type Lane } from 'eventgraph-core';
import { loadOrFail, presetsDir } from '../util.js';

function print(findings: Finding[], total: number): void {
  for (const f of findings) {
    console.log(`${f.severity === 'error' ? '✗' : '!'} ${f.node}`);
    console.log(`  ${f.message}  [${f.rule}]`);
    f.trace?.forEach((step, i) => console.log(`    ${i + 1}. ${step}`));
    console.log(`  → ${f.hint}\n`);
  }
  const errors = findings.filter(f => f.severity === 'error').length;
  console.log(`${errors} error(s), ${findings.length - errors} warning(s) across ${total} nodes`);
}

export function registerCheckCommand(program: Command): void {
  program
    .command('check')
    .description('Check the graph for completeness gaps, not just shape')
    .option('-l, --lane <lane>', `restrict to one lane (${LANES.join(', ')})`)
    .option('-n, --next [count]', 'show only the most pressing gaps')
    .option('--json', 'machine-readable output')
    .action((opts) => {
      const lane = opts.lane as Lane | undefined;
      if (lane && !LANES.includes(lane)) {
        console.error(`Error: --lane must be one of ${LANES.join(', ')}`);
        process.exit(2);
      }

      const { graph, config } = loadOrFail();
      const preset = loadPreset(config.preset, presetsDir());

      // Shape comes first: a model validate rejects is not complete, whatever the rules say.
      const shape = validateGraph(graph, preset).map(e => ({ type: e.type, message: e.message }));
      if (!opts.json) for (const e of shape) console.log(`✗ shape  ${e.message}  [${e.type}]\n`);

      const unknown = unknownRuleIds(preset);
      if (unknown.length > 0) {
        console.error(`Warning: preset "${preset.name}" names unimplemented rules: ${unknown.join(', ')}`);
      }
      if (!preset.rules?.length) {
        console.error(
          `Preset "${preset.name}" declares no completeness rules, so there is nothing to check beyond shape.\n` +
            `Run "eventgraph validate" for shape, or switch to a preset that defines rules.`
        );
        process.exitCode = shape.length > 0 ? 1 : 0;
        return;
      }

      const all = checkGraph(graph, preset, { lane });
      // Decided before --next cuts the list: the verdict is about the model, not the excerpt.
      const ok = shape.length === 0 && all.every(f => f.severity !== 'error');
      const total = graph.getAllNodes().length;
      let findings = all;

      if (opts.next) {
        const limit = opts.next === true ? 3 : Number(opts.next);
        findings = all.slice(0, Number.isFinite(limit) ? limit : 3);
      }

      if (opts.json) {
        console.log(JSON.stringify({ ok, nodes: total, shape, findings }, null, 2));
      } else if (all.length === 0 && shape.length === 0) {
        console.log(`✓ ${total} nodes, no findings`);
      } else {
        print(findings, total);
        if (findings.length < all.length) console.log(`(${all.length - findings.length} more not shown)`);
      }

      // exitCode, not exit(): exiting at once cuts output still on its way through a pipe.
      process.exitCode = ok ? 0 : 1;
    });

  program
    .command('rules')
    .description('List the completeness rules and why each exists, or one of them')
    .argument('[rule-id]', 'only this rule, e.g. the id a finding names')
    .option('--json', 'machine-readable output')
    .action((ruleId: string | undefined, opts) => {
      const catalog = ruleCatalog().filter(rule => !ruleId || rule.id === ruleId);
      if (catalog.length === 0) {
        console.error(`Error: no rule "${ruleId}". \`eventgraph rules\` lists them all.`);
        process.exit(2);
      }
      if (opts.json) {
        console.log(JSON.stringify(catalog.map(({ id, lane, severity, about }) => ({ id, lane, severity, about })), null, 2));
        return;
      }
      let lane = '';
      for (const rule of catalog) {
        if (rule.lane !== lane) {
          lane = rule.lane;
          console.log(`\n── ${lane} ──\n`);
        }
        console.log(`${rule.severity === 'error' ? '✗' : '!'} ${rule.id}\n  ${rule.about}\n`);
      }
    });
}
