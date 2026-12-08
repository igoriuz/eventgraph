import { describe, it, expect } from 'vitest';
import { EventGraph, type Finding } from 'eventgraph-core';
import { generateViewerHtml } from '../generate.js';

function shop(): EventGraph {
  const graph = new EventGraph();
  graph.addNode({ id: 'checkout', type: 'screen', label: 'Checkout', context: 'shop', data: { entry: true } });
  graph.addNode({ id: 'place-order', type: 'command', label: 'Place Order', context: 'shop' });
  graph.addNode({ id: 'order-placed', type: 'event', label: 'Order Placed', context: 'shop' });
  graph.addEdge({ from: 'shop.checkout', to: 'shop.place-order', type: 'offers' });
  graph.addEdge({ from: 'shop.place-order', to: 'shop.order-placed', type: 'produces' });
  return graph;
}

/** The DATA the page script reads, parsed back out of the generated page. */
function embedded(html: string) {
  const script = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
  return new Function(script.trimStart().replace(/\n[\s\S]*$/, '') + '\nreturn DATA;')();
}

const finding: Finding = {
  rule: 'event-no-consumer',
  severity: 'error',
  lane: 'structure',
  node: 'shop.order-placed',
  message: 'no read-model or policy consumes this event',
  hint: 'Add a projects-to edge.',
};

describe('generateViewerHtml', () => {
  it('embeds nodes with qualified ids, edges and findings', () => {
    const data = embedded(generateViewerHtml(shop(), 'shop', { findings: [finding] }));

    expect(data.name).toBe('shop');
    expect(data.nodes.map((n: { id: string }) => n.id)).toEqual(['shop.checkout', 'shop.place-order', 'shop.order-placed']);
    expect(data.nodes[0]).toMatchObject({ bare: 'checkout', type: 'screen', data: { entry: true } });
    expect(data.edges).toContainEqual({ from: 'shop.place-order', to: 'shop.order-placed', type: 'produces' });
    expect(data.findings).toEqual([finding]);
    expect(data.start).toBeNull();
  });

  it('opens on the start node when one is given', () => {
    expect(embedded(generateViewerHtml(shop(), 'shop', { start: 'shop.place-order' })).start).toBe('shop.place-order');
  });

  it('ships a page script that parses', () => {
    const html = generateViewerHtml(shop(), 'shop');
    const script = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
    expect(() => new Function(script)).not.toThrow();
  });

  it('renders the page of every node and the home page without throwing', () => {
    // A stand-in for the browser: the page only ever writes innerHTML, so
    // elements that remember it are enough to run every page through.
    const elements = new Map<string, { innerHTML: string; scrollTop: number; hidden: boolean; value: string }>();
    const element = (id: string) => {
      if (!elements.has(id)) elements.set(id, { innerHTML: '', scrollTop: 0, hidden: true, value: '', addEventListener() {} } as never);
      return elements.get(id)!;
    };
    const document = { getElementById: element, addEventListener() {}, querySelectorAll: () => [], body: { addEventListener() {} } };
    const location = { hash: '' };
    const window = { addEventListener() {} };

    const graph = shop();
    graph.addNode({ id: 'shopper', type: 'actor', label: 'Shopper', context: 'shop' });
    graph.addNode({ id: 'summary', type: 'read-model', label: 'Summary', context: 'shop' });
    graph.addNode({ id: 'order', type: 'aggregate', label: 'Order', context: 'shop' });
    graph.addNode({ id: 'notify', type: 'policy', label: 'Notify', context: 'shop' });
    graph.addEdge({ from: 'shop.shopper', to: 'shop.place-order', type: 'issues' });
    graph.addEdge({ from: 'shop.order-placed', to: 'shop.summary', type: 'projects-to' });
    graph.addEdge({ from: 'shop.checkout', to: 'shop.summary', type: 'reads' });
    graph.addEdge({ from: 'shop.order-placed', to: 'shop.notify', type: 'triggers' });
    const html = generateViewerHtml(graph, 'shop', { findings: [finding] });
    const script = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
    const { render } = new Function('document', 'window', 'location', script + '\nreturn { render };')(document, window, location);

    for (const node of embedded(html).nodes) {
      location.hash = 'n=' + encodeURIComponent(node.id);
      expect(() => render(), node.id).not.toThrow();
      expect(element('page').innerHTML).toContain(node.label);
    }
    location.hash = '';
    render();
    expect(element('page').innerHTML).toContain('App map');
  });

  it('says an aggregate\'s behaviour in words and shows a finding\'s trace', () => {
    const page = { innerHTML: '', scrollTop: 0 };
    const stub = { innerHTML: '', scrollTop: 0, hidden: true, value: '', addEventListener() {} };
    const document = { getElementById: (id: string) => (id === 'page' ? page : stub), addEventListener() {}, querySelectorAll: () => [], body: { addEventListener() {} } };
    const graph = shop();
    graph.addNode({ id: 'order', type: 'aggregate', label: 'Order', context: 'shop', data: { state: { status: ['open', 'placed'] }, initial: { status: 'open' } } });
    const command = graph.getNode('shop.place-order')!;
    command.data = { rejects: { NOT_YOURS: 'input', ALREADY_PLACED: 'status == placed' }, emits: [{ events: ['order-placed'] }] };
    graph.getNode('shop.order-placed')!.data = { effect: { status: 'placed' } };
    const broken: Finding = { ...finding, rule: 'invariant-can-break', lane: 'behaviour', node: 'shop.place-order', trace: ['place-order → order-placed'] };
    const html = generateViewerHtml(graph, 'shop', { findings: [broken] });
    const script = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
    const location = { hash: 'n=' + encodeURIComponent('shop.place-order') };
    const { render } = new Function('document', 'window', 'location', script + '\nreturn { render };')(document, { addEventListener() {} }, location);

    render();
    expect(page.innerHTML).toContain('Refused with <b>ALREADY_PLACED</b> when status is placed');
    expect(page.innerHTML).toContain('Refused with <b>NOT_YOURS</b> when the input or the caller says so');
    expect(page.innerHTML).toContain('<li>place-order → order-placed</li>');
    location.hash = 'n=' + encodeURIComponent('shop.order');
    render();
    expect(page.innerHTML).toContain('<b>status</b>: open · placed, starts at <b>open</b>');
    location.hash = 'n=' + encodeURIComponent('shop.order-placed');
    render();
    expect(page.innerHTML).toContain('Sets <b>status</b> to placed');
  });

  it('draws the app map when no screen is marked as the entry', () => {
    const graph = new EventGraph();
    graph.addNode({ id: 'a', type: 'screen', label: 'A', context: 'x' });
    graph.addNode({ id: 'b', type: 'screen', label: 'B', context: 'x' });
    graph.addEdge({ from: 'x.a', to: 'x.b', type: 'navigates-to' });
    const html = generateViewerHtml(graph, 'x');
    const script = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
    const page = { innerHTML: '', scrollTop: 0 };
    const stub = { innerHTML: '', scrollTop: 0, hidden: true, value: '', addEventListener() {} };
    const document = { getElementById: (id: string) => (id === 'page' ? page : stub), addEventListener() {}, querySelectorAll: () => [], body: { addEventListener() {} } };
    new Function('document', 'window', 'location', script)(document, { addEventListener() {} }, { hash: '' });

    expect(page.innerHTML).toContain('App map');
    expect(page.innerHTML).not.toContain('NaN');
  });

  it('cannot be broken out of by a label or a project name', () => {
    const graph = shop();
    graph.addNode({ id: 'x', type: 'event', label: '</script><img src=x onerror=alert(1)>', context: 'shop' });
    const html = generateViewerHtml(graph, '<b>name</b>');

    expect(html.match(/<\/script>/g)).toHaveLength(1);
    expect(html).not.toContain('<b>name</b>');
    expect(embedded(html).nodes.at(-1).label).toBe('</script><img src=x onerror=alert(1)>');
  });
});
