import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { LANES, ruleCatalog, type Lane } from '../rules/index.js';

/**
 * docs/rules.md is generated from the rules themselves, so a rule whose
 * wording changes cannot leave a stale page behind. Regenerate with
 * `pnpm docs:gen`.
 */
const docPath = fileURLToPath(new URL('../../../../docs/rules.md', import.meta.url));
const presetPath = fileURLToPath(new URL('../../../../presets/event-modeling.yaml', import.meta.url));

/** When each lane runs; the rules themselves say why they exist. */
const LANE_INTRO: Record<Lane, string> = {
  bootstrap: 'Always on. An empty graph must not report success, or the plan-forward loop has nothing to pull on.',
  structure: 'Always on. Every node has both halves: what causes it and what consumes it.',
  ux: 'Always on. Structural only: nothing about visual design, copy or layout, which are not graph problems.',
  backend:
    'Silent until the model declares an endpoint, consumer or job, or `backend: true` in eventgraph.yaml. See [Surfaces](surfaces.md#backends).',
  behaviour:
    'Silent until an aggregate declares `state`. See [Behaviour](behaviour.md).',
  parity:
    'Silent until a `cli` or `tool` surface offers or reads something. See [Surfaces](surfaces.md#surfaces-without-a-ui).',
  platform: 'Silent until eventgraph.yaml declares `platforms`. See [Verify](verify.md#two-codebases-one-product).',
};

/** Rule texts are prose; a pipe or a line break would end the table cell. */
const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');
const code = (id: string) => '`' + id + '`';

export function renderRulesDoc(): string {
  const rules = ruleCatalog();
  const preset = parse(readFileSync(presetPath, 'utf-8')) as { rules: string[] };
  const off = rules.filter(r => !preset.rules.includes(r.id)).map(r => code(r.id));

  const lines = [
    '<!-- Generated from the rule definitions by `pnpm docs:gen`. Do not edit by hand. -->',
    '',
    '# Rules',
    '',
    `${rules.length} rules in ${LANES.length} lanes. The lanes come in the order ${code('check')} reports them, the rules within one alphabetically. ` +
      `The ${code('event-modeling')} preset enables ${off.length ? `all but ${off.join(', ')}` : 'all of them'}; ` +
      'a preset without a `rules:` key checks shape only. ' +
      'How to silence a finding on purpose is in [Checking](checking.md#saying-yes-deliberately).',
    '',
    '✗ is an error, ! a warning. `eventgraph rules` prints the same list.',
  ];
  for (const lane of LANES) {
    lines.push('', `## ${lane}`, '', LANE_INTRO[lane], '', '| Rule | | Why |', '| --- | --- | --- |');
    for (const rule of rules.filter(r => r.lane === lane)) {
      lines.push(`| ${code(rule.id)} | ${rule.severity === 'error' ? '✗' : '!'} | ${cell(rule.about)} |`);
    }
  }
  return lines.join('\n') + '\n';
}

describe('docs/rules.md', () => {
  it('matches the rule definitions', () => {
    const rendered = renderRulesDoc();
    if (process.env.EVENTGRAPH_WRITE_DOCS) return writeFileSync(docPath, rendered);
    expect(readFileSync(docPath, 'utf-8'), 'docs/rules.md is stale: run pnpm docs:gen').toBe(rendered);
  });
});
