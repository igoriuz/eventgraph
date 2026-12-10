// Draws the explanatory diagrams in site/public/diagrams/ (used by the README
// and the landing page). Run: node site/scripts/build-diagrams.mjs
// Colours are the viewer's node colours (packages/viewer/src/templates/styles.css).
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'diagrams');

const C = {
  actor: '#475467', screen: '#7c3aed', 'read-model': '#0e9f6e', command: '#2563eb',
  event: '#e8820c', policy: '#db2777', aggregate: '#0891b2', service: '#64748b',
  notification: '#7c3aed',
  ink: '#14161d', soft: '#565d70', faint: '#8a90a0', rule: '#d5d8e1', ruleStrong: '#b9bec9',
  bg: '#f8f9fb', wall: '#eceef3', error: '#b8322a', proven: '#0e9f6e', bounded: '#0891b2',
  held: '#a16207', accent: '#945704',
};
const MONO = "'IBM Plex Mono', ui-monospace, 'SF Mono', Menlo, Consolas, monospace";
const SANS = "'IBM Plex Sans', system-ui, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function text(x, y, s, { size = 13, color = C.ink, weight = 400, anchor = 'start', font = SANS, spacing, opacity } = {}) {
  const extra = (spacing ? ' letter-spacing="' + spacing + '"' : '') + (opacity ? ' opacity="' + opacity + '"' : '');
  return '<text x="' + x + '" y="' + y + '" font-family="' + font + '" font-size="' + size + '" font-weight="' + weight +
    '" fill="' + color + '" text-anchor="' + anchor + '"' + extra + '>' + esc(s) + '</text>';
}
const lines = (x, y, arr, opts = {}, lh = (opts.size ?? 13) * 1.45) => arr.map((s, i) => text(x, y + i * lh, s, opts)).join('');

function svg(w, h, title, desc, body) {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h +
    '" role="img" aria-labelledby="title desc">' +
    '<title id="title">' + esc(title) + '</title><desc id="desc">' + esc(desc) + '</desc>' +
    '<defs>' +
    marker('arrow', C.soft) + marker('arrow-red', C.error) + marker('arrow-hot', C.event) + marker('arrow-faint', C.ruleStrong) +
    '</defs>' +
    '<rect x="0.5" y="0.5" width="' + (w - 1) + '" height="' + (h - 1) + '" rx="12" fill="' + C.bg + '" stroke="' + C.rule + '"/>' +
    body + '</svg>\n';
}
function marker(id, color) {
  return '<marker id="' + id + '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">' +
    '<path d="M0 0 L10 5 L0 10 z" fill="' + color + '"/></marker>';
}
function path(d, { color = C.soft, width = 1.4, dashed = false, marker = 'arrow', opacity } = {}) {
  return '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="' + width + '"' +
    (dashed ? ' stroke-dasharray="5 4"' : '') + (marker ? ' marker-end="url(#' + marker + ')"' : '') +
    (opacity ? ' opacity="' + opacity + '"' : '') + '/>';
}
function rect(x, y, w, h, { fill = '#fff', stroke = C.rule, width = 1, rx = 6, dashed = false, opacity } = {}) {
  return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + rx + '" fill="' + fill + '" stroke="' + stroke +
    '" stroke-width="' + width + '"' + (dashed ? ' stroke-dasharray="5 4"' : '') + (opacity ? ' opacity="' + opacity + '"' : '') + '/>';
}

/** A sticky in event-modelling style: the type small on top, the id below. */
function sticky(cx, cy, type, label, { missing = false, w = 112, h = 46 } = {}) {
  const color = missing ? C.error : C[type];
  const x = cx - w / 2, y = cy - h / 2;
  return rect(x, y, w, h, { fill: missing ? '#fdf2f1' : color + '14', stroke: color, width: 1.5, dashed: missing }) +
    text(x + 9, y + 16, missing ? 'missing' : type, { size: 10, color, font: MONO, weight: 500, spacing: '0.04em' }) +
    text(x + 9, y + 35, label, { size: 12, font: MONO });
}

function header(title, sub) {
  return text(32, 42, title, { size: 19, weight: 600 }) + text(32, 66, sub, { size: 13.5, color: C.soft });
}

// --- 1. flow: event modelling stored as a graph --------------------------------
function flow() {
  const W = 1000, H = 500;
  const col = [84, 228, 364, 500, 636, 772, 908];
  const A = 150, B = 255, Cc = 360; // lane centres
  const lanes = [
    [100, 'actors · surfaces · services'], [205, 'commands · read-models · policies'], [310, 'events · aggregate order'],
  ];
  let b = header('Event modelling, stored as a graph', 'The shop example from the README. Red is what eventgraph check reports as missing.');
  b += lanes.map(([y], i) => rect(24, y, W - 48, 105, { fill: i % 2 ? '#ffffff' : C.wall, stroke: 'none', rx: 4, opacity: i % 2 ? 0.7 : 0.55 })).join('');
  // Lane labels go on top of the edges, on a patch of their lane's colour.
  const laneLabels = lanes.map(([y, l], i) =>
    rect(32, y + 5, l.length * 6.6 + 8, 15, { fill: i % 2 ? '#fcfcfd' : '#f0f1f5', stroke: 'none', rx: 2 }) +
    text(36, y + 16, l, { size: 10, color: C.faint, font: MONO, spacing: '0.06em' })).join('');
  const lbl = (x, y, s, o = {}) => text(x, y, s, { size: 10.5, color: C.soft, font: MONO, ...o });
  // edges
  b += path('M140 ' + A + ' H170') + lbl(156, A + 15, 'sees', { anchor: 'middle' });
  b += path('M228 ' + (A + 23) + ' V' + (B - 25)) + lbl(235, A + 46, 'offers');
  b += path('M228 ' + (B + 23) + ' V' + Cc + ' H306') + lbl(235, B + 50, 'produces');
  b += path('M364 ' + (Cc - 23) + ' V' + B + ' H442') + lbl(368, B - 7, 'projects-to');
  b += path('M420 ' + (Cc + 8) + ' H636 V' + (B + 25)) + lbl(480, Cc + 2, 'triggers');
  b += path('M692 ' + B + ' H714') + lbl(704, B - 30, 'invokes', { anchor: 'middle' });
  b += path('M772 ' + (B - 23) + ' V' + A + ' H850') + lbl(779, A + 50, 'calls');
  b += path('M828 ' + B + ' H908 V' + (Cc - 25)) + lbl(836, B - 7, 'produces');
  b += path('M500 ' + (B - 23) + ' V' + (A + 25), { color: C.error, dashed: true, marker: 'arrow-red' }) + lbl(507, A + 46, 'reads?', { color: C.error });
  b += path('M772 ' + (B + 23) + ' V' + (Cc - 25), { color: C.error, dashed: true, marker: 'arrow-red' }) + lbl(779, B + 50, 'produces?', { color: C.error });
  b += laneLabels;
  // nodes
  b += sticky(col[0], A, 'actor', 'customer');
  b += sticky(col[1], A, 'screen', 'checkout');
  b += sticky(col[1], B, 'command', 'place-order');
  b += sticky(col[2], Cc, 'event', 'order-placed');
  b += sticky(col[3], B, 'read-model', 'order-summary');
  b += sticky(col[3], A, 'screen', 'a screen', { missing: true });
  b += sticky(col[4], B, 'policy', 'reserve-stock');
  b += sticky(col[5], B, 'command', 'reserve');
  b += sticky(col[6], A, 'service', 'warehouse-api');
  b += sticky(col[6], Cc, 'event', 'stock-reserved');
  b += sticky(col[5], Cc, 'event', 'a failure', { missing: true });
  // findings
  const fy = 440;
  b += text(32, fy, '✗', { size: 13, color: C.error, weight: 600 }) +
    text(50, fy, 'read-model-unused, command-no-feedback: the summary is computed, but no screen the customer sees shows it.', { size: 13 });
  b += text(32, fy + 24, '!', { size: 13, color: C.held, weight: 600 }) +
    text(50, fy + 24, 'service-call-unhandled: when the warehouse is down, nothing says what happens to the reservation.', { size: 13 });
  return svg(W, H, 'Event modelling, stored as a graph',
    'An order flow as event-modelling lanes: customer sees checkout, which offers place-order; it produces order-placed, which projects to order-summary and triggers the reserve-stock policy; that invokes reserve, which calls warehouse-api and produces stock-reserved. Two gaps are marked: no screen reads order-summary, and reserve has no failure event.', b);
}

// --- 2. overview: from model to app, UI last --------------------------------
function overview() {
  const W = 1000, H = 420;
  const stations = [
    ['1', 'Model', 'flows as a graph', ['actor · command · event', 'read-model · screen', 'policy · aggregate'], 'apply · scaffold'],
    ['2', 'Check', 'proven on the model', ['structure: every node', 'behaviour: every', 'reachable state'], 'check · quint'],
    ['3', 'Core', 'built to the contract', ['types from the model', 'TypeScript · Swift', 'Dart'], 'contract'],
    ['4', 'Test', 'driven without a screen', ['tests replay every', 'modelled step; CLI', 'and agent tools'], 'traces · verify'],
    ['5', 'UI', 'a thin shell, last', ['sends commands,', 'shows read-models,', 'holds view state'], ''],
  ];
  const x0 = 32, gap = 26, cw = (W - 2 * x0 - 4 * gap) / 5, y = 132, ch = 176;
  let b = header('From model to app, with the UI last', 'Steps 1 to 4 need no screen: an agent or a test drives the core through the same commands a person will.');
  // bracket over 1-4
  const bx2 = x0 + 4 * cw + 3 * gap;
  b += path('M' + x0 + ' 112 V102 H' + bx2 + ' V112', { color: C.accent, marker: null, width: 1.2 });
  b += rect((x0 + bx2) / 2 - 96, 92, 192, 20, { fill: C.bg, stroke: 'none', rx: 2 });
  b += text((x0 + bx2) / 2, 106, 'no screen needed', { size: 12, color: C.accent, font: MONO, anchor: 'middle', weight: 500 });
  stations.forEach(([n, name, tag, body, cmd], i) => {
    const x = x0 + i * (cw + gap);
    const last = i === 4;
    b += rect(x, y, cw, ch, { fill: last ? C.bg : '#fff', stroke: last ? C.ruleStrong : C.rule, dashed: last, rx: 8 });
    b += text(x + 14, y + 26, n, { size: 13, color: C.accent, font: MONO, weight: 600 });
    b += text(x + 32, y + 26, name, { size: 16, weight: 600, color: last ? C.soft : C.ink });
    b += text(x + 14, y + 48, tag, { size: 12.5, color: C.soft });
    b += '<line x1="' + (x + 14) + '" y1="' + (y + 60) + '" x2="' + (x + cw - 14) + '" y2="' + (y + 60) + '" stroke="' + C.rule + '"/>';
    b += lines(x + 14, y + 82, body, { size: 12.5, color: last ? C.soft : C.ink });
    if (cmd) b += text(x + 14, y + ch - 16, cmd, { size: 11.5, color: C.accent, font: MONO });
    if (i < 4) b += path('M' + (x + cw + 3) + ' ' + (y + ch / 2) + ' H' + (x + cw + gap - 3), { color: C.soft });
  });
  // map band
  const my = 336;
  b += rect(x0, my, W - 2 * x0, 52, { fill: C.wall, stroke: C.rule, rx: 8 });
  b += text(x0 + 14, my + 22, 'Map', { size: 14, weight: 600 });
  b += text(x0 + 60, my + 22, 'across the whole project: one model per bounded context, the flows between them, what a change reaches.', { size: 12.5, color: C.ink });
  b += text(x0 + 60, my + 40, 'impact · slice · query · view for people · MCP for agents', { size: 11.5, color: C.accent, font: MONO });
  return svg(W, H, 'From model to app, with the UI last',
    'Five steps: model the flows as a graph, check structure and behaviour on the model, build the core against a contract generated from it, test it without a screen through traces, CLI and agent tools, then add the UI as a thin shell. Under all five: a map of the whole project.', b);
}

// --- 3. verification: what is proven, what is held --------------------------------
function verification() {
  const W = 1000, H = 500;
  let b = header('What is proven, and what is only held', 'eventgraph verifies the model formally where it can, and holds the code to it everywhere else.');
  const rows = [
    ['proven', C.proven, 'Structure', 'check',
      ['Every rule over every node and edge. A model is finite, so a clean', 'check is complete, not a sample: no event without a consumer, no', 'command whose outcome its actor never sees, no unhandled service call.']],
    ['proven within bounds', C.bounded, 'Behaviour', 'check · traces · quint',
      ['Every reachable state of an aggregate, and of the aggregates its policies', 'link: invariants hold, nothing traps, every command and refusal can', 'happen. A break comes back as the shortest sequence of commands.', 'The same spec exports to Quint, for Apalache or TLC to check independently.']],
    ['held, not proven', C.held, 'Code', 'contract · traces · verify',
      ['The compiler holds the code to the model’s ids and refusal codes;', 'tests replay every modelled transition against the real core; a text', 'search checks pointers and that each caller handles each refusal.']],
  ];
  let y = 92;
  rows.forEach(([badge, color, name, cmd, body], i) => {
    const h = i === 1 ? 118 : 100;
    b += rect(32, y, W - 64, h, { fill: '#fff', stroke: C.rule, rx: 8 });
    b += '<rect x="32" y="' + y + '" width="5" height="' + h + '" fill="' + color + '"/>';
    const bw = badge.length * 7 + 16;
    b += rect(52, y + 16, bw, 20, { fill: color + '1a', stroke: color, rx: 10 });
    b += text(52 + bw / 2, y + 30, badge, { size: 11, color, font: MONO, anchor: 'middle', weight: 500 });
    b += text(52, y + 62, name, { size: 17, weight: 600 });
    b += text(52, y + 84, cmd, { size: 11.5, color: C.accent, font: MONO });
    b += lines(262, y + 28, body, { size: 13 }, 20);
    y += h + 14;
  });
  // mini state space on the behaviour row
  const sx = 830, sy = 272;
  const pts = [[sx, sy], [sx + 40, sy - 26], [sx + 40, sy + 26], [sx + 82, sy - 30], [sx + 82, sy + 4], [sx + 120, sy - 10]];
  const ed = [[0, 1], [0, 2], [1, 3], [2, 4], [3, 5], [1, 4]];
  const hot = new Set(['0-2', '2-4']);
  b += ed.map(([a, c]) => {
    const h = hot.has(a + '-' + c);
    return '<line x1="' + pts[a][0] + '" y1="' + pts[a][1] + '" x2="' + pts[c][0] + '" y2="' + pts[c][1] + '" stroke="' + (h ? C.error : C.ruleStrong) + '" stroke-width="' + (h ? 2 : 1.2) + '"/>';
  }).join('');
  b += pts.map(([x, yy], i) => '<circle cx="' + x + '" cy="' + yy + '" r="' + (i === 4 ? 7 : 5.5) + '" fill="' + (i === 4 ? C.error : i === 0 ? C.bounded : '#fff') +
    '" stroke="' + (i === 4 || i === 2 ? C.error : C.bounded) + '" stroke-width="1.5"/>').join('');
  b += text(956, sy + 46, 'shortest trace to a break', { size: 10.5, color: C.error, font: MONO, anchor: 'end' });
  b += lines(32, 474, ['Not covered by any of it: whether the model says what you meant. The viewer states every condition and effect in plain words for a person to check.'], { size: 13, color: C.soft });
  return svg(W, H, 'What is proven, and what is only held',
    'Three tiers. Structure is proven exhaustively by check. Behaviour is proven within bounds by a model checker over every reachable state, with a Quint export for independent checking. Code is held to the model by generated types, replayed traces and a text search, but not proven.', b);
}

// --- 4. map: contexts and the reach of one change --------------------------------
function map() {
  const W = 1000, H = 500;
  let b = header('A map of the whole project', 'Bounded contexts, the flows between them, and what one change reaches: eventgraph impact refund.');
  const ctx = (x, y, w, h, name) => rect(x, y, w, h, { fill: '#fff', stroke: C.ruleStrong, dashed: true, rx: 10 }) +
    text(x + 14, y + 22, name, { size: 11, color: C.faint, font: MONO, spacing: '0.06em' });
  b += ctx(32, 92, 300, 316, 'context: orders');
  b += ctx(366, 92, 290, 176, 'context: payments');
  b += ctx(366, 284, 290, 124, 'context: warehouse');
  b += ctx(690, 92, 278, 176, 'context: notifications');
  const chip = (x, y, type, label, hot) => {
    const w = 190, h = 32;
    return rect(x, y, w, h, { fill: hot ? '#fff7ed' : '#fff', stroke: hot ? C.event : C.rule, width: hot ? 2 : 1, rx: 6 }) +
      '<circle cx="' + (x + 15) + '" cy="' + (y + h / 2) + '" r="5" fill="' + C[type] + '"/>' +
      text(x + 28, y + 21, label, { size: 12, font: MONO, color: hot ? C.ink : C.soft });
  };
  // orders (left column x 52)
  const O = [[52, 124, 'screen', 'checkout', 0], [52, 176, 'command', 'place-order', 0], [52, 228, 'event', 'order-placed', 0],
    [52, 280, 'read-model', 'order-summary', 1], [52, 332, 'screen', 'order-history', 1]];
  const P = [[386, 124, 'command', 'charge', 0], [386, 176, 'command', 'refund', 1], [386, 228, 'event', 'refunded', 1]];
  const Wh = [[386, 316, 'policy', 'release-stock', 1], [386, 364, 'command', 'restock', 1]];
  const N = [[710, 124, 'policy', 'notify-customer', 1], [710, 176, 'command', 'send-mail', 1], [710, 228, 'service', 'mail-provider', 0]];
  // faint edges inside orders
  const faint = { color: C.ruleStrong, marker: 'arrow-faint' };
  b += path('M147 156 V174', faint) + path('M147 208 V226', faint) + path('M147 260 V278', faint);
  const hot = { color: C.event, marker: 'arrow-hot', width: 1.8 };
  b += path('M481 208 V226', hot);                         // refund -> refunded
  b += path('M386 244 C 330 244, 300 270, 244 292', hot);   // refunded -> order-summary
  b += path('M147 312 V330', hot);                         // order-summary -> order-history (read by)
  b += path('M560 260 V314', hot);                         // refunded -> release-stock
  b += path('M481 348 V362', hot);                         // release-stock -> restock
  b += path('M576 244 C 640 244, 640 140, 708 140', hot);   // refunded -> notify-customer
  b += path('M805 156 V174', hot) + path('M805 208 V226', faint);
  b += [...O, ...P, ...Wh, ...N].map(([x, y, t, l, h]) => chip(x, y, t, l, h)).join('');
  // impact result
  b += rect(690, 284, 278, 124, { fill: C.wall, stroke: C.rule, rx: 8 });
  b += text(706, 308, '$ eventgraph impact refund', { size: 12, font: MONO, color: C.accent });
  b += lines(706, 334, ['Risk: HIGH (9 affected nodes)', 'Affected contexts: payments, orders,', '  warehouse, notifications', 'Direct (2) · Transitive (7)'], { size: 12, font: MONO }, 18);
  b += lines(32, 448, ['Each context is one model file; ids are unique per context. query, slice and impact answer about one part, view draws a page per node,',
    'scaffold drafts a first map from existing code. The model scales by context, not by drawing.'], { size: 12.5, color: C.soft }, 19);
  return svg(W, H, 'A map of the whole project',
    'Four bounded contexts: orders, payments, warehouse, notifications. The change to refund is highlighted: refunded updates order-summary shown on order-history, triggers release-stock in the warehouse and notify-customer, which sends a mail through the mail provider.', b);
}

// --- 5. core: one core, many shells --------------------------------
function core() {
  const W = 1000, H = 500;
  let b = header('One core, many shells', 'Backend and frontend share the core where they share a language, and the contract generated from the model where they don’t.');
  const shells = [
    ['tests', 'traces replayed', 1], ['CLI', 'a subcommand each', 1], ['agent tool', 'MCP, same commands', 1],
    ['endpoint', 'backend, HTTP', 0], ['iOS · Android', 'native UI', 2], ['web', 'browser UI', 2],
  ];
  const x0 = 32, gap = 14, sw = (W - 2 * x0 - 5 * gap) / 6, sy = 112;
  shells.forEach(([name, sub, kind], i) => {
    const x = x0 + i * (sw + gap);
    const color = kind === 1 ? C.proven : kind === 2 ? C.screen : C.service;
    b += rect(x, sy, sw, 58, { fill: kind === 2 ? C.bg : '#fff', stroke: color, width: 1.4, dashed: kind === 2, rx: 8 });
    b += text(x + 12, sy + 24, name, { size: 14, weight: 600, color: kind === 2 ? C.soft : C.ink });
    b += text(x + 12, sy + 43, sub, { size: 11.5, color: C.soft });
    b += path('M' + (x + sw / 2 - 12) + ' ' + (sy + 62) + ' V' + 226, { color: C.command, width: 1.3 });
    b += path('M' + (x + sw / 2 + 12) + ' 226 V' + (sy + 64), { color: C['read-model'], width: 1.3 });
  });
  b += text(x0, sy - 12, 'available before any screen', { size: 11, color: C.proven, font: MONO, weight: 500 });
  b += text(x0 + 4 * (sw + gap), sy - 12, 'thin shells, built last', { size: 11, color: C.screen, font: MONO, weight: 500 });
  b += text(x0 + 3 * (sw + gap), sy - 12, 'shell too', { size: 11, color: C.service, font: MONO, weight: 500 });
  // contract band + core
  b += rect(x0, 230, W - 2 * x0, 150, { fill: C.wall, stroke: C.ruleStrong, rx: 10 });
  b += text(x0 + 14, 250, 'contract generated from the model: commands, events, refusal codes as types (TypeScript · Swift · Dart)', { size: 11.5, font: MONO, color: C.accent });
  b += text(W - 150, 250, '↓ command', { size: 11, font: MONO, color: C.command, anchor: 'end' }) + text(W - 46, 250, '↑ read-model', { size: 11, font: MONO, color: C['read-model'], anchor: 'end' });
  b += rect(x0 + 14, 262, W - 2 * x0 - 28, 104, { fill: '#fff', stroke: C.ink, width: 1.4, rx: 8 });
  b += text(x0 + 30, 288, 'core', { size: 16, weight: 600 });
  const cols = [
    ['command', 'handle(command)', ['load state, check the rules,', 'then write and emit events', 'or refuse with a CODE']],
    ['policy', 'policies', ['an event sets off', 'the next command:', 'the only link between flows']],
    ['read-model', 'read-models', ['queries over the same', 'store, what shells show', 'and agents read']],
  ];
  cols.forEach(([t, name, body], i) => {
    const x = x0 + 120 + i * 270;
    b += '<circle cx="' + x + '" cy="' + 284 + '" r="5" fill="' + C[t] + '"/>';
    b += text(x + 12, 289, name, { size: 13, font: MONO, weight: 500 });
    b += lines(x + 12, 310, body, { size: 12.5, color: C.soft }, 17);
  });
  // ports
  const ports = ['Store', 'Clock', 'Http', 'Notify'];
  const pw = 120;
  ports.forEach((p, i) => {
    const x = x0 + 120 + i * (pw + 16);
    b += path('M' + (x + pw / 2) + ' 368 V' + 404, { color: C.ruleStrong, marker: null, width: 1.2 });
    b += rect(x, 404, pw, 34, { fill: '#fff', stroke: C.ruleStrong, rx: 6 });
    b += text(x + pw / 2, 426, p, { size: 12.5, font: MONO, anchor: 'middle' });
  });
  b += lines(x0 + 120 + 4 * (pw + 16) + 8, 418, ['ports: real in the app,', 'fakes in tests and the CLI'], { size: 12.5, color: C.soft }, 17);
  b += text(x0, 476, 'Once a CLI or agent tool is wired, check’s parity lane reports any command or read-model only a screen can reach.', { size: 12.5, color: C.soft });
  return svg(W, H, 'One core, many shells',
    'A core handles commands, runs policies and answers read-models, with I/O behind ports. A contract generated from the model wraps it. Tests, a CLI and agent tools reach it before any screen exists; a backend endpoint and the native and web UIs are thin shells over the same core.', b);
}

mkdirSync(out, { recursive: true });
const all = { overview, flow, verification, map, core };
for (const [name, draw] of Object.entries(all)) writeFileSync(join(out, name + '.svg'), draw());
console.log('wrote ' + Object.keys(all).map(n => n + '.svg').join(', ') + ' to ' + out);
