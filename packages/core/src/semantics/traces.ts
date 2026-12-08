import { explore, type SemanticsSpec } from './explore.js';
import type { State } from './expr.js';

/**
 * Turns the checked state space into a table a test can replay against the
 * real code. The checker proves the model; replaying its transitions proves
 * the code does the same thing, one transition at a time.
 *
 * The table holds every reachable state, every command tried in every one of
 * them (transitions and refusals alike), and for each state the transition
 * that first reached it. A replay test walks that chain back to the initial
 * state to set up the state, then runs the command and compares.
 */

export interface ReplayTransition {
  /** Index into states. */
  from: number;
  command: string;
  /** The events the model emits, in order; absent when the command is refused. */
  events?: string[];
  refused?: string;
  /** Index into states; absent when refused. */
  to?: number;
}

export interface ReplayTable {
  /** Every event the aggregate's commands can emit; a replay compares only these. */
  events: string[];
  /** Reachable states, breadth first; index 0 is the initial state. */
  states: State[];
  /** For each state, the index of the transition that first reached it; null for the initial state. */
  reachedBy: Array<number | null>;
  transitions: ReplayTransition[];
}

export function replayTable(spec: SemanticsSpec): ReplayTable {
  const run = explore(spec);
  const keys = [...run.states.keys()];
  const index = new Map(keys.map((k, i) => [k, i]));
  const transitions: ReplayTransition[] = [];
  const reachedBy: Array<number | null> = keys.map(() => null);

  for (const { from, command, outcome } of run.outcomes) {
    if (outcome.kind === 'refused') {
      transitions.push({ from: index.get(from)!, command, refused: outcome.code });
    } else if (outcome.kind === 'done') {
      const to = index.get(outcome.to)!;
      const link = run.parent.get(outcome.to);
      if (link && link.from === from && link.command === command && reachedBy[to] === null) reachedBy[to] = transitions.length;
      transitions.push({ from: index.get(from)!, command, events: outcome.events, to });
    }
  }
  return { events: Object.keys(spec.events), states: keys.map(k => run.states.get(k)!), reachedBy, transitions };
}
