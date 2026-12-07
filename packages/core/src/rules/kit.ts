import type { EventGraph } from '../graph.js';
import type { GraphNode } from '../schema.js';
import { qualifiedId } from '../schema.js';

export type Severity = 'error' | 'warn';
/** The lanes, in the order `check` reports them — the one list every adapter takes its choices from. */
export const LANES = ['bootstrap', 'structure', 'ux', 'backend', 'behaviour', 'parity', 'platform'] as const;
export type Lane = (typeof LANES)[number];

export interface Finding {
  rule: string;
  severity: Severity;
  lane: Lane;
  /** Qualified node id, or "(graph)" for findings about the graph as a whole. */
  node: string;
  message: string;
  /** The concrete next action — this is what `next` hands to an agent. */
  hint: string;
  /** For behaviour findings: the shortest sequence of commands that reaches the problem. */
  trace?: string[];
}

export interface Rule {
  id: string;
  severity: Severity;
  lane: Lane;
  /** Why the rule exists, shown by `eventgraph rules`. */
  about: string;
  check: (graph: EventGraph) => Finding[];
}

const registry = new Map<string, Rule>();

export function defineRule(spec: Omit<Rule, 'check'>, check: (graph: EventGraph, self: Rule) => Finding[]): Rule {
  if (registry.has(spec.id)) throw new Error(`duplicate rule id "${spec.id}"`);
  const rule: Rule = { ...spec, check: g => check(g, rule) };
  registry.set(spec.id, rule);
  return rule;
}

export function allRules(): Rule[] {
  return [...registry.values()];
}

export function getRule(id: string): Rule | undefined {
  return registry.get(id);
}

export function finding(rule: Rule, node: GraphNode | string, message: string, hint: string): Finding {
  return {
    rule: rule.id,
    severity: rule.severity,
    lane: rule.lane,
    node: typeof node === 'string' ? node : qualifiedId(node.context, node.id),
    message,
    hint,
  };
}

/** Placeholder id for findings that are about the whole graph, not one node. */
export const GRAPH = '(graph)';

// --- traversal helpers, so rules read as intent rather than edge plumbing ---

export const idOf = (node: GraphNode) => qualifiedId(node.context, node.id);

/** Nodes this node points at along `edgeType`. */
export function targets(graph: EventGraph, node: GraphNode, edgeType: string): GraphNode[] {
  return graph
    .getOutgoingEdges(idOf(node))
    .filter(e => e.type === edgeType)
    .map(e => graph.getNode(e.to))
    .filter((n): n is GraphNode => n !== undefined);
}

/** Nodes pointing at this node along `edgeType`, optionally of one node type. */
export function sources(
  graph: EventGraph,
  node: GraphNode,
  edgeType: string,
  fromType?: string
): GraphNode[] {
  return graph
    .getIncomingEdges(idOf(node))
    .filter(e => e.type === edgeType)
    .map(e => graph.getNode(e.from))
    .filter((n): n is GraphNode => n !== undefined && (!fromType || n.type === fromType));
}

/** A node's semantic flag, e.g. `terminal` on an event. */
export function flag<T = unknown>(node: GraphNode, key: string): T | undefined {
  return node.data?.[key] as T | undefined;
}

/**
 * The refusal codes a command declares. `rejects` is a list of codes, or a
 * mapping from code to the condition under which it is the answer (behaviour).
 */
export function rejectionCodes(node: GraphNode): string[] {
  const raw = node.data?.rejects;
  const codes = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? Object.keys(raw) : [];
  return codes.filter((c): c is string => typeof c === 'string' && c.length > 0);
}

export function hasFlag(node: GraphNode, key: string): boolean {
  const value = flag(node, key);
  return value === true || (typeof value === 'string' && value.length > 0);
}

// --- surface kinds ---------------------------------------------------------

/**
 * A `screen` is really the outside edge of the system: where an actor touches
 * it and where feedback lands. In an app that edge is a view; in a backend it
 * is an HTTP endpoint, a queue consumer or a scheduled worker; for an agent or
 * a script it is a CLI subcommand or an agent tool. Same position in the
 * graph, so it stays one node type discriminated by `data.kind`.
 */
export const SURFACE_KINDS = ['screen', 'notification', 'widget', 'endpoint', 'consumer', 'job', 'cli', 'tool'] as const;

/**
 * Surfaces that exist in a backend rather than in front of a human.
 *
 * `cli` and `tool` are deliberately not among them: an app that ships a CLI or
 * an MCP server next to its UI is still an app, and declaring one must not
 * start the backend lane asking about idempotency and consistency windows.
 */
export const BACKEND_KINDS: readonly string[] = ['endpoint', 'consumer', 'job'];

/**
 * Surfaces on which an actor can actually observe an outcome. A consumer or a
 * job runs unattended, so routing feedback there means nobody sees it. A CLI
 * subcommand and an agent tool answer their caller, as an endpoint does.
 */
export const OBSERVABLE_KINDS: readonly string[] = ['screen', 'notification', 'widget', 'endpoint', 'cli', 'tool'];

/** Surfaces made for a person to look at. */
export const HUMAN_KINDS: readonly string[] = ['screen', 'notification', 'widget'];

/**
 * Surfaces an agent, a script or a test can drive without a UI. An endpoint
 * counts: anything that can call HTTP can reach it.
 */
export const HEADLESS_KINDS: readonly string[] = ['cli', 'tool', 'endpoint'];

export const kindOf = (node: GraphNode): string => flag<string>(node, 'kind') ?? 'screen';

/** Only a plain screen is navigated to; every other kind arrives on its own. */
export const isNavigable = (node: GraphNode): boolean => kindOf(node) === 'screen';

// --- actors ----------------------------------------------------------------

/**
 * An actor with nothing to look at: a sensor, a scheduler, a partner system.
 *
 * Feedback rules are written for people — "the user does something and never
 * learns whether it worked" is a UX defect. A device reporting telemetry has no
 * screen by definition, so measuring it against one produces a finding for
 * every command it issues and says nothing. What matters for a headless actor
 * is not whether it can see the outcome but whether a rejected call is lost.
 */
export const isHeadless = (node: GraphNode): boolean => hasFlag(node, 'headless');

/** Whether every actor issuing this command is headless (and at least one does). */
export function issuedOnlyHeadlessly(graph: EventGraph, command: GraphNode): boolean {
  const actors = sources(graph, command, 'issues', 'actor');
  return actors.length > 0 && actors.every(isHeadless);
}
