import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { qualifiedId, type EventGraph, type Finding } from 'eventgraph-core';

export interface ViewerOptions {
  /** What \`check\` reports, shown on the page of each node it is about. */
  findings?: Finding[];
  /** The node whose page opens first when the URL names none. */
  start?: string;
}

/**
 * One self-contained HTML page: a page per node in plain language and an app
 * map of the screens, rendered in the browser from the embedded model.
 *
 * It replaces a picture of the whole graph, which stopped being readable within
 * a few dozen nodes: formox drew 11,500 px wide, a 690-node model 99,000 px.
 */
export function generateViewerHtml(graph: EventGraph, projectName: string, options: ViewerOptions = {}): string {
  const data = {
    name: projectName,
    start: options.start ?? null,
    nodes: graph.getAllNodes().map(n => ({
      id: qualifiedId(n.context, n.id),
      bare: n.id,
      label: n.label,
      type: n.type,
      context: n.context,
      data: n.data ?? {},
    })),
    edges: graph.getAllEdges().map(({ from, to, type }) => ({ from, to, type })),
    findings: options.findings ?? [],
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>eventgraph — ${escapeHtml(projectName)}</title>
<style>${template('styles.css')}</style>
</head>
<body>
${template('body.html').replace('__NAME__', () => escapeHtml(projectName))}
<script>
const DATA = ${scriptJson(data)};
${template('viewer.js')}
</script>
</body>
</html>
`;
}

function template(name: string): string {
  return readFileSync(join(import.meta.dirname, 'templates', name), 'utf-8');
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

/**
 * JSON is valid JavaScript, but inside a script element a label containing
 * "</script>" would end the element early. \x3c is the same character to the
 * JavaScript parser and invisible to the HTML one.
 */
function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\x3c');
}
