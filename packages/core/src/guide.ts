import type { PresetDefinition } from './schema.js';
import { SURFACE_KINDS } from './rules/kit.js';

/**
 * What an agent needs to know before its first command, in one place: the CLI
 * prints it (`eventgraph`, `eventgraph guide`), the site serves it as
 * llms.txt, and `agent-setup` points a project's agent instructions at it.
 * The vocabulary comes from the preset, so it cannot drift from what
 * `validate` accepts.
 */

export interface Invocations {
  /** How to run the CLI without installing it, pinned to this minor version. */
  cli: string;
  /** The same for the MCP server. */
  mcp: string;
}

export function pinnedInvocations(version: string): Invocations {
  const minor = version.split('.').slice(0, 2).join('.');
  return { cli: `npx -y eventgraph-cli@${minor}`, mcp: `npx -y eventgraph-mcp@${minor}` };
}

/** The first flow of the guide; a test applies it to a fresh project. */
export const GUIDE_EXAMPLE = `context: shop
nodes:
  customer:      { type: actor }
  order:         { type: aggregate, immortal: true }
  checkout:      { type: screen, entry: true }
  place-order:   { type: command, rejects: [OUT_OF_STOCK] }
  order-placed:  { type: event }
  order-summary: { type: read-model, consistency: immediate }
edges:
  issues:      { customer: [place-order] }
  sees:        { customer: [checkout] }
  offers:      { checkout: [place-order] }
  acts-on:     { place-order: [order] }
  produces:    { place-order: [order-placed] }
  belongs-to:  { order-placed: [order] }
  projects-to: { order-placed: [order-summary] }
  reads:       { checkout: [order-summary] }
`;

function edgeLines(preset: PresetDefinition): string[] {
  const byType = new Map<string, string[]>();
  for (const rule of preset.edgeRules) {
    const pairs = byType.get(rule.type) ?? [];
    pairs.push(`${rule.from} → ${rule.to === '*' ? 'anything' : rule.to}`);
    byType.set(rule.type, pairs);
  }
  return [...byType].map(([type, pairs]) => `- \`${type}\`: ${pairs.join(', ')}`);
}

export function agentGuide(run: Invocations, preset: PresetDefinition): string {
  const eg = 'eventgraph';
  return `# eventgraph: event modelling you can check

eventgraph keeps an application's flows as a typed graph in YAML (actor →
command → event → read-model → screen, with policies linking one flow to the
next) and checks it: which relationship is missing, which sequence of commands
breaks an invariant, where model and code disagree. Every finding names its fix,
so an agent can close the loop on its own.

Below, \`eventgraph\` stands for \`${run.cli}\`, the CLI pinned to this version
without installing it (\`npm install -g eventgraph-cli\` makes it a real command).
Every command takes \`--help\`; most take \`--json\`.

## Where the model lives

    eventgraph/eventgraph.yaml                 name, preset, contexts
    eventgraph/contexts/<context>/model.yaml   nodes and edges of one bounded context

Ids are unique per context; a bare id works where it is unambiguous, otherwise
\`context.id\`.

## The loop, per flow

1. Model it as a YAML fragment and merge it; the result is validated before
   anything is written:

${GUIDE_EXAMPLE.trimEnd().split('\n').map(l => '       ' + l).join('\n')}

       ${eg} apply fragment.yaml        (or \`apply -\` from stdin, \`--dry-run\` first)

2. \`${eg} impact <node>\`: what a change sets off and who reads what it changes.
3. \`${eg} check --next 3\`: the most pressing gaps, each with its fix. Repeat
   until clean. A gap that is deliberate gets the flag the finding names
   (\`terminal\`, \`idempotent\`, \`ui_only\`, …) with a reason, never silence.
   \`${eg} rules <rule-id>\` says why a rule exists.
4. Write the code, point nodes at it with \`src: <path>\`, then \`${eg} verify\`.

Done = \`check\` and \`verify\` clean, and the model committed with the code.

## Map an app that already exists

1. \`${eg} init --yes --context <area>\` in the repository root.
2. \`${eg} scaffold --context <area> > draft.yaml\` reads screens, endpoints, CLI
   commands and tables from TypeScript, JavaScript, Dart and Prisma (not from .sql
   files). It is a draft: rename ids that say little, delete what is not a real
   screen or stores nothing of its own, then \`${eg} apply draft.yaml\`. Code in
   another language: skip this step and start with the first flow.
3. One flow at a time, the most used first. Start at the code that handles the
   action, follow what it writes and who reads that, and apply a fragment of what
   the code does today, not of what it should do. Put \`src: <path>\` on every node.
   The model file is plain YAML; rename or delete later by editing it.
4. \`${eg} verify\` after each flow: every \`src\` still points at real code.
5. \`${eg} check\`: a finding is a hole in the map or a hole in the app; read the
   code to tell which. Complete the map for the first. Report the second to the
   person you work for; do not model it away.
6. \`${eg} view\` writes the map as pages a person can read and correct.

One context per area of the app (orders, payments, accounts), each mapped on its
own. A map of the three flows you are about to change is already useful.

## Vocabulary

Nodes: ${preset.nodeTypes.map(t => `\`${t}\``).join(', ')}. A \`screen\` is any
outside edge; \`kind\` says which (${SURFACE_KINDS.join(', ')}).

Edges (from → to):

${edgeLines(preset).join('\n')}

## Beyond the loop

- Behaviour: give an aggregate \`state\` and \`initial\`, commands \`rejects\`
  (code → condition) and \`emits\`, events \`effect\`, invariants \`holds\`;
  \`check\` then walks every reachable state. \`eventgraph traces <aggregate>\` writes a
  replay table for a test against the real code, \`eventgraph quint <aggregate>\`
  exports for Apalache.
- \`eventgraph contract --lang ts|swift|dart\`: command, event and refusal ids as types.
- \`eventgraph scaffold | eventgraph apply -\`: a first model drafted from existing code.
- \`eventgraph view\`: the model as plain-language pages for people.
- MCP server with the same operations as tools: \`${run.mcp}\`.
  \`${eg} agent-setup\` registers it for a project and adds these pointers to
  its CLAUDE.md or AGENTS.md (\`init\` does both).
- Docs: https://github.com/igoriuz/eventgraph/tree/main/docs
`;
}

/** Shorter than the guide: the client already lists every tool with its description. */
export function mcpInstructions(): string {
  return [
    'eventgraph: event modelling you can check. The model is a typed graph of flows (actor → command → event → read-model → screen, policies between flows) in eventgraph/contexts/<context>/model.yaml.',
    'Loop per flow: eventgraph_apply a YAML fragment of the flow; eventgraph_impact on what it changes; eventgraph_check until clean (every finding names its fix; eventgraph_rules explains a rule); write the code, set src on the nodes, eventgraph_verify.',
    'Done = check and verify clean, model committed with the code. A deliberate gap gets the flag the finding names, with a reason.',
  ].join('\n');
}

export const AGENT_BLOCK_START = '<!-- eventgraph:start -->';
export const AGENT_BLOCK_END = '<!-- eventgraph:end -->';

/** The section \`agent-setup\` keeps in a project's CLAUDE.md or AGENTS.md. */
export function agentInstructionsBlock(run: Invocations): string {
  return `${AGENT_BLOCK_START}
## eventgraph

This project's flows are modelled in \`eventgraph/\` with eventgraph (event
modelling you can check). \`${run.cli} guide\` explains the tool and the loop;
the MCP server \`eventgraph\` offers the same as tools.

- Before changing a flow: \`impact <node>\` shows what the change reaches.
- Model and code change together. Done = \`check\` and \`verify\` clean.

Written by \`eventgraph agent-setup\`; run it again to update this section.
${AGENT_BLOCK_END}`;
}
