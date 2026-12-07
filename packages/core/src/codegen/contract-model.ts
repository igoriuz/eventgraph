import type { EventGraph } from '../graph.js';
import type { GraphNode } from '../schema.js';
import { idOf, kindOf, rejectionCodes, targets } from '../rules/kit.js';

/**
 * The part of the model the code has to agree with, independent of language:
 * which commands exist, which codes each can refuse with, which events each
 * can emit, and which commands each surface offers. Renderers turn it into
 * types so the compiler, not a text search, holds the code to the model.
 *
 * Ids are bare where they are unique in the graph and qualified where two
 * contexts share one, so a single-context project reads as it is written.
 */
export interface ContractModel {
  commands: Array<{ id: string; rejects: string[]; emits: string[] }>;
  events: string[];
  /** Every refusal code in the model, sorted. */
  codes: string[];
  surfaces: Array<{ id: string; kind: string; offers: string[] }>;
}

export function contractModel(graph: EventGraph): ContractModel {
  const all = graph.getAllNodes();
  const key = (n: GraphNode) => (all.some(o => o !== n && o.id === n.id && o.type === n.type) ? idOf(n) : n.id);
  const byKey = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);

  const commands = graph
    .getNodesByType('command')
    .map(c => ({
      id: key(c),
      rejects: rejectionCodes(c),
      emits: targets(graph, c, 'produces').map(key),
    }))
    .sort(byKey);
  const events = graph.getNodesByType('event').map(key).sort();
  const codes = [...new Set(commands.flatMap(c => c.rejects))].sort();
  const surfaces = graph
    .getNodesByType('screen')
    .map(s => ({ id: key(s), kind: kindOf(s), offers: targets(graph, s, 'offers').filter(c => c.type === 'command').map(key) }))
    .filter(s => s.offers.length > 0)
    .sort(byKey);
  return { commands, events, codes, surfaces };
}
