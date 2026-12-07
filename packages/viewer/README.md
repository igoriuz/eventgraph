# eventgraph-viewer

Renders an [eventgraph](https://github.com/igoriuz/eventgraph) model as one
self-contained HTML page — one file, no server, no build step. Used by
`eventgraph view`; install the CLI unless you are embedding the output yourself.

```ts
import { generateViewerHtml } from 'eventgraph-viewer';

const html = generateViewerHtml(graph, 'my-project', { findings, start: 'app.place-order' });
```

Every node gets a page in plain language: a screen says where it comes from,
what it shows, what you can do there and where it leads; an action tells its
story from who does it to where the outcome becomes visible. The home page has an
app map of the screens. Findings from `check` appear on the page of the node
they are about. Search with `/`; the open page is in the URL.

MIT © Igor Kazhdan
