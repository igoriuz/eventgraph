import { resolve } from 'node:path';
import { z } from 'zod';
import {
  type GraphNode,
  loadProject,
  QueryEngine,
  analyzeImpact,
  validateGraph,
  loadPreset,
  checkGraph,
  slice,
  lifecycle,
  sourceRootOf,
  verifyAll,
  collectSources,
  unreadLanguages,
  scaffold,
  stringifyContextModel,
  EXTRACTORS,
  LANES,
  lookupId,
  ruleCatalog,
} from 'eventgraph-core';
import { tool } from './define.js';
import { presetsDirPath } from './presets.js';

/**
 * Every tool reads the model from disk rather than closing over one loaded at
 * startup. A long-lived server that held the graph in memory could not see its
 * own writes — an agent adding a node and querying for it got the state from
 * before — and could not see edits made by the CLI in another terminal either.
 * The model is a handful of small YAML files, so re-reading is cheaper than
 * any scheme for deciding when the copy went stale.
 */
export function createReadTools(projectDir: string) {
  const open = () => loadProject(projectDir);
  // Source lives beside the eventgraph directory, so that is where a pointer
  // or a relative root is resolved from — not from wherever the server runs.
  const sourceRoot = (root?: string) => resolve(sourceRootOf(projectDir), root ?? '.');
  const ids = (nodes: GraphNode[]) => nodes.map(n => `${n.context}.${n.id}`);
  /** What an agent needs to pick its next call; get_node has the rest. */
  const rows = (nodes: GraphNode[], full?: boolean) =>
    full ? nodes : nodes.map(n => ({ id: `${n.context}.${n.id}`, type: n.type, label: n.label }));
  /** A bare or qualified id, or an error: an empty answer would read as "nothing there". */
  const resolveId = (graph: ReturnType<typeof open>['graph'], id: string) => {
    const found = lookupId(graph, id);
    if (!found) throw new Error(`unknown node "${id}"`);
    return found;
  };
  const FULL = z.boolean().optional().describe('Return whole nodes with their data instead of id, type and label');

  return {
    eventgraph_query: tool({
      description:
        'Find nodes by filter: "type:event", "context:payments", "downstream:order-placed", "upstream:<id>", "path:<from>..<to>", or free text in ids and labels; filters combine with spaces. Returns id, type and label per node.',
    annotations: { readOnlyHint: true },
      input: { expr: z.string().describe('Query expression'), full: FULL },
      async run({ expr, full }) {
        const nodes = new QueryEngine(open().graph).query(expr);
        return { count: nodes.length, nodes: rows(nodes, full) };
      },
    }),

    eventgraph_impact: tool({
      description:
        'What a change to one node reaches: the flows it sets off (direct, transitive) and what leads to it or reads/calls it (upstream), with the contexts touched and a risk level.',
    annotations: { readOnlyHint: true },
      input: {
        nodeId: z.string().describe('Node id, bare or qualified (order-placed or payments.order-placed)'),
        depth: z.number().optional().describe('Max traversal depth'),
        full: FULL,
      },
      async run({ nodeId, depth, full }) {
        const { graph } = open();
        const result = analyzeImpact(graph, resolveId(graph, nodeId), { maxDepth: depth });
        return {
          direct: rows(result.direct, full),
          transitive: rows(result.transitive, full),
          upstream: rows(result.upstreamDependents, full),
          affectedContexts: result.affectedContexts,
          crossContext: result.crossContext,
          totalAffected: result.totalAffected,
          risk: result.risk as string,
        };
      },
    }),

    eventgraph_get_node: tool({
      description: 'One node with all its data (flags, state, rejects, src). Use after query or impact, which return ids only.',
    annotations: { readOnlyHint: true },
      input: { nodeId: z.string().describe('Node id, bare or qualified (e.g. payments.order-placed)') },
      async run({ nodeId }) {
        const { graph } = open();
        return { node: graph.getNode(resolveId(graph, nodeId)) };
      },
    }),

    eventgraph_list_contexts: tool({
      description: 'The bounded contexts of the project, one model file each.',
    annotations: { readOnlyHint: true },
      input: {},
      async run() {
        return { contexts: open().graph.getContexts() };
      },
    }),

    /**
     * The swimlane around one event, rebuilt on demand. Asking for a part of
     * the model beats rendering all of it, which stops being readable within a
     * few dozen nodes.
     */
    eventgraph_slice: tool({
      description:
        'Rebuild the swimlane around one event: who triggers it, which command produces it, what projects from it and where that is shown. Prefer this over reading the whole graph.',
    annotations: { readOnlyHint: true },
      input: { eventId: z.string().describe('Event id, qualified or bare') },
      async run({ eventId }) {
        const s = slice(open().graph, eventId);
        return {
          event: `${s.event.context}.${s.event.id}`,
          actors: ids(s.actors),
          screens: ids(s.screens),
          causedBy: ids(s.causedBy),
          aggregates: ids(s.aggregates),
          readModels: ids(s.readModels),
          policies: ids(s.policies),
          shownOn: ids(s.shownOn),
        };
      },
    }),

    eventgraph_lifecycle: tool({
      description: "An aggregate's events in order, the one that ends its life last.",
    annotations: { readOnlyHint: true },
      input: { aggregateId: z.string().describe('Aggregate id, qualified or bare') },
      async run({ aggregateId }) {
        return {
          events: lifecycle(open().graph, aggregateId).map(e => ({
            id: `${e.context}.${e.id}`,
            label: e.label,
            endsLifecycle: e.data?.ends_lifecycle === true,
          })),
        };
      },
    }),

    /**
     * Completeness gaps, most pressing first. This is the plan-forward loop an
     * agent drives: check what is missing, fill one gap, check again. `limit`
     * turns it into "what should I do next".
     */
    eventgraph_check: tool({
      description:
        'What is missing or broken: shape errors first, then completeness and behaviour findings, most pressing first. Loop on this: fix one, check again. Returns 10 by default (limit: 0 for all); filter by node or context to re-check what you just changed. Hints are given once per rule.',
    annotations: { readOnlyHint: true },
      input: {
        lane: z.enum(LANES).optional().describe('Restrict to one lane of rules'),
        limit: z.number().optional().describe('How many findings to return, most pressing first (default 10, 0 for all)'),
        node: z.string().optional().describe('Only findings on this node, bare or qualified'),
        context: z.string().optional().describe('Only findings in this context'),
      },
      async run({ lane, limit, node, context }) {
        const { config, graph } = open();
        const preset = loadPreset(config.preset, presetsDirPath());
        const shape = validateGraph(graph, preset).map(e => ({ type: e.type, message: e.message }));
        const only = node ? resolveId(graph, node) : undefined;
        const all = checkGraph(graph, preset, { lane }).filter(
          f => (!only || f.node === only) && (!context || f.node.startsWith(`${context}.`)),
        );
        const shown = limit === 0 ? all : all.slice(0, limit ?? 10);
        const hints: Record<string, string> = {};
        for (const f of shown) hints[f.rule] = f.hint;
        return {
          ok: shape.length === 0 && !all.some(f => f.severity === 'error'),
          nodes: graph.getAllNodes().length,
          ...(shape.length > 0 ? { shape } : {}),
          remaining: all.length,
          findings: shown.map(({ hint: _hint, ...f }) => f),
          hints,
        };
      },
    }),

    eventgraph_rules: tool({
      description: 'Why a rule exists and what silences it on purpose. Without id: the rule ids per lane.',
    annotations: { readOnlyHint: true },
      input: { id: z.string().optional().describe('Rule id, as in a check finding') },
      async run({ id }) {
        const catalog = ruleCatalog();
        if (!id) {
          const lanes: Record<string, string[]> = {};
          for (const r of catalog) (lanes[r.lane] ??= []).push(r.id);
          return { lanes };
        }
        const rule = catalog.find(r => r.id === id);
        if (!rule) throw new Error(`unknown rule "${id}"`);
        return { id: rule.id, lane: rule.lane, severity: rule.severity, about: rule.about };
      },
    }),

    eventgraph_validate: tool({
      description: 'Shape only: unknown node or edge types, edges the preset forbids, dangling edges. check runs this first; use it alone after a bulk edit.',
    annotations: { readOnlyHint: true },
      input: {},
      async run() {
        const { config, graph } = open();
        const errors = validateGraph(graph, loadPreset(config.preset, presetsDirPath()));
        return { valid: errors.length === 0, errors: errors.map(e => ({ type: e.type, message: e.message })) };
      },
    }),

    /**
     * The model against the code, which `check` cannot see: pointers that no
     * longer resolve, and callers that do not know a rejection they can get.
     */
    eventgraph_verify: tool({
      description:
        'Check the model against the code: source pointers that no longer resolve, callers that do not handle a rejection code a command can answer with, and CLI surfaces whose source never names a command they offer.',
    annotations: { readOnlyHint: true },
      input: {
        root: z
          .string()
          .optional()
          .describe('Where source pointers resolve from, relative to the directory holding eventgraph/ (default: that directory)'),
      },
      async run({ root }) {
        const { graph } = open();
        const from = sourceRoot(root);
        return { sourceRoot: from, ...verifyAll(graph, from) };
      },
    }),

    /**
     * A partial model read from source, returned rather than written: a guess
     * that lands in the project unseen is indistinguishable from a decision.
     * The agent reviews it and hands it to eventgraph_apply.
     */
    eventgraph_scaffold: tool({
      description:
        'Extract a partial model from source: surfaces, navigation, aggregates, and declared commands and events. Returns YAML to review and pass to eventgraph_apply; writes nothing. Reads TypeScript, JavaScript, Dart and Prisma only, and names the languages it walked past.',
    annotations: { readOnlyHint: true },
      input: {
        root: z.string().optional().describe('Directory to scan, relative to the directory holding eventgraph/ (default: that directory)'),
        context: z.string().optional().describe('Context name for the returned model (default: core)'),
        only: z.array(z.enum(EXTRACTORS)).optional().describe('Limit the extractors'),
      },
      async run({ root, context, only }) {
        const from = sourceRoot(root);
        const sources = collectSources(from);
        const unread = unreadLanguages(from);
        if (sources.length === 0) {
          return { scanned: 0, model: null, notes: [`no source files scaffold can read under ${from}`], counts: null, unread };
        }
        const report = scaffold(sources, { context: context ?? 'core', only });
        return {
          scanned: sources.length,
          // The scaffolded context as YAML, ready for eventgraph_apply; null when nothing was recognised.
          model: report.model.nodes.length > 0 ? stringifyContextModel(report.model) : null,
          notes: report.notes,
          counts: report.counts,
          unread,
        };
      },
    }),
  };
}
