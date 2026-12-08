import { holds } from './expr.js';
import { deliverCommand, explore, pathTo, type Exploration, type Outcome, type SemanticsSpec, type Step } from './explore.js';

// Judging an explored state space: what is wrong in it, with the shortest way there.

export type SemanticsFinding =
  | { kind: 'invariant'; invariant: string; trace: Step[] }
  | { kind: 'out-of-domain'; field: string; value: unknown; event: string; trace: Step[] }
  | { kind: 'dead-command'; command: string }
  | { kind: 'unreached-event'; event: string }
  | { kind: 'unreachable-rejection'; command: string; code: string }
  /** owner: the aggregate stuck, when several are checked together. */
  | { kind: 'trap'; owner?: string; trace: Step[] }
  /** The command passed its refusals but none of its emits branches applies. */
  | { kind: 'no-branch'; command: string; trace: Step[] }
  /** A policy's command was refused: the reaction did not happen, and nobody is told. */
  | { kind: 'policy-refused'; policy: string; code: string; trace: Step[] }
  /** A policy declared idempotent changes the state again when its delivery repeats. */
  | { kind: 'not-idempotent'; policy: string; trace: Step[] };

export interface SemanticsReport {
  states: number;
  transitions: number;
  findings: SemanticsFinding[];
}

/** Explores the state space and reports what is wrong in it. */
export function checkSemantics(spec: SemanticsSpec, options: { maxStates?: number } = {}): SemanticsReport {
  const run = explore(spec, options);
  const findings = [
    ...brokenInvariants(run),
    ...outOfDomain(run),
    ...unusedPaths(run),
    ...Object.entries(Array.isArray(spec.ends) ? { '': { events: spec.ends, fields: Object.keys(spec.state) } } : spec.ends ?? {})
      .filter(([, life]) => life.events.length > 0)
      .flatMap(([owner, life]) => traps(run, life, owner || undefined)),
    ...policyFindings(run),
  ];
  const transitions = run.outcomes.filter(o => o.outcome.kind === 'done').length;
  return { states: run.states.size, transitions, findings };
}

type Done = Exploration['outcomes'][number] & { outcome: Extract<Outcome, { kind: 'done' }> };
const isDone = (o: Exploration['outcomes'][number]): o is Done => o.outcome.kind === 'done';

function brokenInvariants(run: Exploration): SemanticsFinding[] {
  return run.model.invariants.flatMap(([name, invariant]) => {
    const broken = [...run.states.keys()].find(key => !holds(invariant, run.states.get(key)!));
    return broken === undefined ? [] : [{ kind: 'invariant' as const, invariant: name, trace: pathTo(run, broken) }];
  });
}

/** One finding per event and field, at the first (shortest) place it happens. */
function outOfDomain(run: Exploration): SemanticsFinding[] {
  const findings: SemanticsFinding[] = [];
  const reported = new Set<string>();
  for (const { from, command, outcome } of run.outcomes) {
    if (outcome.kind !== 'out-of-domain' || reported.has(outcome.event + ' ' + outcome.field)) continue;
    reported.add(outcome.event + ' ' + outcome.field);
    findings.push({
      kind: 'out-of-domain', field: outcome.field, value: outcome.value, event: outcome.event,
      trace: [...pathTo(run, from), { command, events: outcome.events, state: run.states.get(from)! }],
    });
  }
  return findings;
}

/** Commands that never succeed or fall through every branch, refusals never given (input-only ones aside), events never emitted. */
function unusedPaths(run: Exploration): SemanticsFinding[] {
  const findings: SemanticsFinding[] = [];
  // Directly, inside another command's step, or delivered by a policy: all count.
  const ran = run.outcomes.filter(isDone).flatMap(o => o.outcome.ran);
  for (const command of run.model.commands) {
    const mine = run.outcomes.filter(o => o.command === command.name);
    const stuck = mine.find(o => o.outcome.kind === 'no-branch');
    if (stuck) findings.push({ kind: 'no-branch', command: command.name, trace: pathTo(run, stuck.from) });
    if (!ran.some(r => r.command === command.name && r.refused === undefined)) findings.push({ kind: 'dead-command', command: command.name });
    for (const [code] of command.rejects) {
      if (command.inputOnly.includes(code)) continue;
      const given = ran.some(r => r.command === command.name && r.refused === code)
        || mine.some(o => o.outcome.kind === 'refused' && o.outcome.code === code);
      if (!given) findings.push({ kind: 'unreachable-rejection', command: command.name, code });
    }
  }
  const emitted = new Set(run.outcomes.filter(isDone).flatMap(o => o.outcome.events));
  for (const event of run.model.events.keys()) {
    if (!emitted.has(event)) findings.push({ kind: 'unreached-event', event });
  }
  return findings;
}

/** A reachable state from which no path still emits a lifecycle end; the first one found. */
function traps(run: Exploration, life: { events: string[]; fields: string[] }, owner?: string): SemanticsFinding[] {
  const done = run.outcomes.filter(isDone);
  const ends = new Set(life.events);
  const ending = done.filter(o => o.outcome.events.some(e => ends.has(e)));
  // The aggregate has ended wherever its own fields are as an end left them;
  // what else goes on (another aggregate, a late delivery) cannot trap it.
  const own = (key: string) => JSON.stringify(life.fields.map(f => run.states.get(key)![f]));
  const endedAs = new Set(ending.map(o => own(o.outcome.to)));
  const ended = [...run.states.keys()].filter(key => endedAs.has(own(key)));
  const canEnd = new Set([...ended, ...ending.map(o => o.from)]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const o of done) {
      if (!canEnd.has(o.from) && canEnd.has(o.outcome.to)) {
        canEnd.add(o.from);
        grew = true;
      }
    }
  }
  const trapped = [...run.states.keys()].find(k => !canEnd.has(k));
  return trapped === undefined ? [] : [{ kind: 'trap', ...(owner ? { owner } : {}), trace: pathTo(run, trapped) }];
}

/** Refused reactions and idempotency claims that do not hold; the first place each happens. */
function policyFindings(run: Exploration): SemanticsFinding[] {
  const findings: SemanticsFinding[] = [];
  const seen = new Set<string>();
  for (const { from, command, outcome } of run.outcomes) {
    if (outcome.kind !== 'done') continue;
    for (const { policy, code } of outcome.refusedPolicies) {
      if (seen.has(policy + ' ' + code)) continue;
      seen.add(policy + ' ' + code);
      findings.push({ kind: 'policy-refused', policy, code, trace: [...pathTo(run, from), { command, events: outcome.events, state: outcome.state }] });
    }
  }
  for (const policy of new Set(run.repeats.map(r => r.policy))) {
    const first = run.repeats.find(r => r.policy === policy)!;
    findings.push({ kind: 'not-idempotent', policy, trace: [...pathTo(run, first.from), { command: deliverCommand(policy), events: [], state: run.states.get(first.to)! }] });
  }
  return findings;
}
