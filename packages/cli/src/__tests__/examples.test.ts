import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { tryCli } from './cli-runner.js';

/**
 * The example READMEs show real output. Each `<!-- run: <args> -->` block is
 * the output of `eventgraph <args>` and each `<!-- file: <path> -->` block the
 * content of that file, taken in document order on a scratch copy of the
 * example, so a run can build on the one before it (apply a fix, then check).
 * Regenerate with `pnpm docs:gen`, which rewrites them along with the rules page.
 */
const examples = join(import.meta.dirname, '..', '..', '..', '..', 'examples');
const BLOCK = /<!-- (run|file): (.+?) -->\n[\s\S]*?<!-- \/\1 -->/g;
const fence = '```';

const scratch = mkdtempSync(join(tmpdir(), 'eventgraph-examples-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

function render(name: string, readme: string): string {
  const dir = join(scratch, name);
  cpSync(join(examples, name), dir, { recursive: true });
  return readme.replace(BLOCK, (_, kind: string, arg: string) => {
    const body =
      kind === 'run'
        ? `${fence}\n$ eventgraph ${arg}\n${tryCli(arg, { cwd: dir }).stdout.trimEnd()}\n${fence}`
        : `${fence}yaml\n${readFileSync(join(dir, arg), 'utf-8').trimEnd()}\n${fence}`;
    return `<!-- ${kind}: ${arg} -->\n${body}\n<!-- /${kind} -->`;
  });
}

const names = readdirSync(examples, { withFileTypes: true })
  .filter(d => d.isDirectory())
  .map(d => d.name);

describe('examples', () => {
  it.each(names)('%s/README.md shows what the CLI really says', name => {
    const path = join(examples, name, 'README.md');
    const readme = readFileSync(path, 'utf-8');
    const rendered = render(name, readme);
    if (process.env.EVENTGRAPH_WRITE_DOCS) return writeFileSync(path, rendered);
    expect(readme, `${name}/README.md is stale: run pnpm docs:gen`).toBe(rendered);
  });
});
