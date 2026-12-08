import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import type { SemanticsSpec } from '../semantics/explore.js';
import { quintName, renderQuint } from '../semantics/quint.js';

const formox = (): SemanticsSpec =>
  parse(readFileSync(join(import.meta.dirname, 'fixtures/formox-workout-session.yaml'), 'utf-8'));
/** The first draft's mistake: skipping every exercise finishes a session without a set. */
const firstDraft = (): SemanticsSpec => {
  const spec = formox();
  spec.commands['skip-exercise']!.emits = spec.commands['skip-exercise']!.emits.filter(b => b.when !== 'exercise == 1 and done == 0');
  return spec;
};

const dirs: string[] = [];
afterAll(() => dirs.forEach(d => rmSync(d, { recursive: true, force: true })));

describe('Quint export', () => {
  it('keeps clear of Quint keywords and built-ins', () => {
    expect(quintName('log-set')).toBe('logSet');
    expect(quintName('set')).toBe('set_');
    expect(quintName('all')).toBe('all_');
  });

  it('turns each emits branch into an action guarded by the refusals and the earlier branches', () => {
    const quint = renderQuint(formox(), 'workout_session');
    expect(quint).toContain('module workoutSession {');
    expect(quint).toContain('  var phase: str');
    expect(quint).toContain('  var set_: int');
    expect(quint).toContain('  action logSet_2 = all {\n    not(Set("none", "finished").contains(phase)),\n    not((phase != "logging")),\n    not(((exercise == 1) and (set_ == 1))),');
    expect(quint).toContain('  action logSet = any { logSet_1, logSet_2 }');
    // set-logged then session-finished: phase ends finished, done counts the set.
    expect(quint).toContain("    phase' = \"finished\",\n    exercise' = exercise,\n    set_' = set_,\n    done' = (done + 1),");
    expect(quint).toContain('  val finishedHasSets = ((phase == "finished") implies (done > 0))');
  });

  // Runs Quint through npx, so it needs the network once: EVENTGRAPH_QUINT=1 pnpm test.
  it.skipIf(!process.env.EVENTGRAPH_QUINT)('passes Quint for the corrected model and fails it for the first draft', () => {
    const dir = mkdtempSync(join(tmpdir(), 'eventgraph-quint-'));
    dirs.push(dir);
    const run = (spec: SemanticsSpec) => {
      writeFileSync(join(dir, 'session.qnt'), renderQuint(spec, 'session'));
      return spawnSync('npx', ['-y', '@informalsystems/quint', 'run', join(dir, 'session.qnt'), '--invariant=allInvariants', '--max-steps=30', '--max-samples=2000'], { encoding: 'utf-8' });
    };
    expect(run(formox()).stdout).toContain('[ok] No violation found');
    expect(run(firstDraft()).stdout).toContain('[violation]');
  }, 120_000);
});
