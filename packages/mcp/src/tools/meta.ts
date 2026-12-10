import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import { behaviourSpecFor, checkGraph, loadPreset, loadProject, replayTable, replayTableJson, sourceRootOf } from 'eventgraph-core';
import { generateViewerHtml } from 'eventgraph-viewer';
import { tool } from './define.js';
import { presetsDirPath } from './presets.js';

export function createMetaTools(projectDir: string) {
  return {
    eventgraph_view: tool({
      description:
        'Write the model as one self-contained HTML file for people: a page per node in plain words, an app map, the check findings on each page. Returns its path.',
      input: {},
      async run() {
        // Rendered from the model as it is on disk now, not as it was at startup.
        const { config, graph } = loadProject(projectDir);
        const path = join(projectDir, '..', 'eventgraph-viewer.html');
        const findings = checkGraph(graph, loadPreset(config.preset, presetsDirPath()));
        writeFileSync(path, generateViewerHtml(graph, config.name, { findings }));
        return { path };
      },
    }),

    /**
     * The replay table goes to a file, not into the answer: it holds every
     * reachable state and transition, hundreds of lines for a real aggregate.
     */
    eventgraph_traces: tool({
      description:
        "Write an aggregate's checked transitions as a JSON replay table, for a test in the app's language to replay against the real core. Writes the file, returns counts.",
      input: {
        aggregate: z.string().describe('Aggregate with state, bare or qualified'),
        output: z.string().describe('File to write, relative to the directory holding eventgraph/'),
      },
      async run({ aggregate, output }) {
        const { id, spec } = behaviourSpecFor(loadProject(projectDir).graph, aggregate);
        const table = replayTable(spec);
        const path = resolve(sourceRootOf(projectDir), output);
        writeFileSync(path, replayTableJson(id, table));
        return { aggregate: id, states: table.states.length, transitions: table.transitions.length, path };
      },
    }),
  };
}
