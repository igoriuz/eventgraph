// The viewer page. DATA ({ name, start, nodes, edges, findings }) is defined by
// the page that embeds this script; see generate.ts.
const byId = new Map(DATA.nodes.map(n => [n.id, n]));
const out = new Map(), inc = new Map();
for (const e of DATA.edges) {
  if (!out.has(e.from)) out.set(e.from, []); out.get(e.from).push(e);
  if (!inc.has(e.to)) inc.set(e.to, []); inc.get(e.to).push(e);
}
const findingsOf = new Map();
for (const f of DATA.findings) { if (!findingsOf.has(f.node)) findingsOf.set(f.node, []); findingsOf.get(f.node).push(f); }
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const color = t => 'var(--' + t + ')';
const WORD = { actor: 'who', screen: 'screen', 'read-model': 'shown data', command: 'action', event: 'what happened', policy: 'automatic reaction', aggregate: 'stored state', invariant: 'rule', service: 'outside system', decision: 'decision', question: 'open question' };
const kindWord = n => n.type === 'screen' ? ({ screen: 'screen', cli: 'CLI command', tool: 'agent tool', endpoint: 'API endpoint', notification: 'notification', widget: 'widget', job: 'scheduled job', consumer: 'message consumer' }[n.data.kind || 'screen']) : WORD[n.type] || n.type;
const nodesOut = (id, type, t) => (out.get(id) || []).filter(e => e.type === type).map(e => byId.get(e.to)).filter(n => n && (!t || n.type === t));
const nodesIn = (id, type, t) => (inc.get(id) || []).filter(e => e.type === type).map(e => byId.get(e.from)).filter(n => n && (!t || n.type === t));
const uniq = ns => [...new Map(ns.map(n => [n.id, n])).values()];
const link = n => `<a data-id="${esc(n.id)}" style="--c:${color(n.type)}">${esc(n.label)}</a>`;
const list = ns => ns.length === 0 ? '' : ns.length === 1 ? link(ns[0]) : ns.length > 4 ? ns.slice(0, 3).map(link).join(', ') + ' and ' + (ns.length - 3) + ' more' : ns.slice(0, -1).map(link).join(', ') + ' and ' + link(ns[ns.length - 1]);
const badge = id => { const fs = findingsOf.get(id); return fs ? `<span class="badge ${fs.some(f => f.severity === 'error') ? 'error' : ''}">${fs.length}</span>` : ''; };
const card = (n, me) => `<div class="card ${me ? 'me' : ''}" data-id="${esc(n.id)}" style="--c:${color(n.type)}"><div class="t">${esc(kindWord(n))}</div>${esc(n.label)}${badge(n.id)}</div>`;
const step = (title, ns, empty) => `<div class="step"><h5>${title}</h5>${ns.length ? ns.slice(0, 8).map(n => card(n)).join('') + (ns.length > 8 ? `<div class="none">+ ${ns.length - 8} more</div>` : '') : `<div class="none">${empty}</div>`}</div>`;
const strip = steps => '<div class="strip">' + steps.join('<div class="arrow">→</div>') + '</div>';
const humans = ['screen', 'notification', 'widget'];

// ---------- one flow = what one action sets off ----------
function flowOf(cmd) {
  const events = nodesOut(cmd.id, 'produces');
  const updates = uniq(events.flatMap(e => nodesOut(e.id, 'projects-to')));
  const shownOn = uniq(updates.flatMap(r => nodesIn(r.id, 'reads', 'screen')));
  const reactions = uniq(events.flatMap(e => nodesOut(e.id, 'triggers')));
  const next = uniq(reactions.flatMap(p => nodesOut(p.id, 'invokes')));
  return { events, updates, shownOn, reactions, next };
}

function commandPage(n) {
  const who = nodesIn(n.id, 'issues', 'actor');
  const where = nodesIn(n.id, 'offers');
  const f = flowOf(n);
  const rejects = Array.isArray(n.data.rejects) ? n.data.rejects : Object.keys(n.data.rejects || {});
  const services = nodesOut(n.id, 'calls');
  const failures = f.events.filter(e => e.data.failure);
  const ok = f.events.filter(e => !e.data.failure);
  const sentence = `${who.length ? list(who) : 'Someone'} ${where.length ? 'uses ' + list(where.filter(s => humans.includes(s.data.kind || 'screen'))) || 'triggers it' : 'triggers it'}${where.some(s => !humans.includes(s.data.kind || 'screen')) ? ` (also via ${list(where.filter(s => !humans.includes(s.data.kind || 'screen')))})` : ''} to <b>${esc(n.label)}</b>.
    ${ok.length ? `Then ${list(ok)} ${ok.length > 1 ? 'happen' : 'happens'}` : 'Nothing is recorded'}${f.updates.length ? `, which updates ${list(f.updates)}` : ''}${f.shownOn.length ? `, visible on ${list(f.shownOn)}` : ''}.
    ${f.reactions.length ? `Automatically, ${list(f.reactions)} ${f.next.length ? `then runs ${list(f.next)}` : 'reacts'}.` : ''}
    ${rejects.length || failures.length ? `It can fail${rejects.length ? ` (${rejects.map(esc).join(', ')})` : ''}${failures.length ? `, recorded as ${list(failures)}` : ''}.` : ''}`;
  return head(n) + `<p class="lead">${sentence}</p>` + strip([
    step('Who', who, 'nobody named'),
    step('Where', where, 'no screen offers it'),
    step('Does', [n], ''),
    step('What happens', f.events, 'nothing recorded'),
    step('Updates', f.updates, 'no shown data'),
    step('Visible on', f.shownOn, 'no screen shows it'),
    ...(f.reactions.length ? [step('Then automatically', [...f.reactions, ...f.next], '')] : []),
  ]) + extras(n, services.length ? `<div class="box"><h3>Calls out to</h3>${list(services)}</div>` : '');
}

function screenPage(n) {
  const kind = n.data.kind || 'screen';
  const who = nodesIn(n.id, 'sees', 'actor');
  const shows = nodesOut(n.id, 'reads');
  const actions = nodesOut(n.id, 'offers');
  const goes = nodesOut(n.id, 'navigates-to');
  const from = nodesIn(n.id, 'navigates-to');
  const lead = `${who.length ? list(who) + ' can open this ' + esc(kindWord(n)) : 'Nobody is named who opens this ' + esc(kindWord(n))}${from.length ? ` from ${list(from)}` : n.data.entry ? ' — it is where the app starts' : ''}.
    It shows ${shows.length ? list(shows) : 'no data'} and offers ${actions.length ? list(actions) : 'no action'}${goes.length ? `; from here you go to ${list(goes)}` : ''}.`;
  return head(n) + `<p class="lead">${lead}</p>` + strip([
    step('Comes from', from, n.data.entry ? 'app start' : 'no way in'),
    step('Shows', shows, 'no data'),
    step('Can do here', actions, 'no action'),
    step('Goes to', goes, 'nowhere'),
  ]) + (actions.length ? `<div class="box"><h3>What each action here sets off</h3><ul>${actions.map(a => { const f = flowOf(a); return `<li>${link(a)} → ${f.events.length ? list(f.events) : '<i>nothing recorded</i>'}${f.shownOn.length ? ` → visible on ${list(f.shownOn)}` : ''}</li>`; }).join('')}</ul></div>` : '') + extras(n);
}

function eventPage(n) {
  const by = nodesIn(n.id, 'produces');
  const updates = nodesOut(n.id, 'projects-to');
  const shownOn = uniq(updates.flatMap(r => nodesIn(r.id, 'reads', 'screen')));
  const reactions = nodesOut(n.id, 'triggers');
  const owner = nodesOut(n.id, 'belongs-to');
  const lead = `<b>${esc(n.label)}</b> ${n.data.failure ? 'records a failure' : 'is recorded'} when ${by.length ? list(by) + ' runs' : 'nothing (no action produces it)'}${owner.length ? `, as part of ${list(owner)}` : ''}.
    ${updates.length ? `It updates ${list(updates)}` : 'It updates no shown data'}${shownOn.length ? `, visible on ${list(shownOn)}` : ''}.${reactions.length ? ` ${list(reactions)} ${reactions.length > 1 ? 'react' : 'reacts'} to it.` : ''}${n.data.terminal ? ` Nothing reacts on purpose: ${esc(n.data.terminal)}.` : ''}`;
  return head(n) + `<p class="lead">${lead}</p>` + strip([step('Caused by', by, 'no action'), step('Recorded', [n], ''), step('Updates', updates, 'nothing'), step('Visible on', shownOn, 'nowhere'), step('Reactions', reactions, 'none')]) + extras(n);
}

function readModelPage(n) {
  const fed = nodesIn(n.id, 'projects-to');
  const readers = nodesIn(n.id, 'reads');
  const lead = `<b>${esc(n.label)}</b> is built from ${fed.length ? list(fed) : 'nothing (no event feeds it)'} and read by ${readers.length ? list(readers) : 'nobody'}.${n.data.consistency ? ` Readers see a change ${n.data.consistency === 'immediate' ? 'immediately' : 'after a moment (eventual)'}.` : ''}`;
  return head(n) + `<p class="lead">${lead}</p>` + strip([step('Caused by', uniq(fed.flatMap(e => nodesIn(e.id, 'produces'))), 'nothing'), step('Built from', fed, 'nothing'), step('Shown', [n], ''), step('Read by', readers, 'nobody')]) + extras(n);
}

function genericPage(n) {
  const ins = (inc.get(n.id) || []).map(e => `<li>${link(byId.get(e.from))} <span class="sub">${esc(e.type)}</span> this</li>`);
  const outs = (out.get(n.id) || []).map(e => `<li>this <span class="sub">${esc(e.type)}</span> ${link(byId.get(e.to))}</li>`);
  let lead = '';
  if (n.type === 'actor') { const does = nodesOut(n.id, 'issues'), sees = nodesOut(n.id, 'sees'); lead = `${esc(n.label)} can do ${does.length} action(s) and sees ${sees.length} surface(s).`; return head(n) + `<p class="lead">${lead}</p>` + `<div class="grid2"><div class="box"><h3>Sees</h3>${sees.map(s => card(s)).join('') || '<div class="none">nothing</div>'}</div><div class="box"><h3>Can do</h3>${does.map(s => card(s)).join('') || '<div class="none">nothing</div>'}</div></div>` + extras(n); }
  if (n.type === 'aggregate') { const acts = nodesIn(n.id, 'acts-on'), evs = nodesIn(n.id, 'belongs-to'); lead = `${esc(n.label)} is changed by ${acts.length ? list(acts) : 'no action'}; its history is ${evs.length ? list(evs) : 'empty'}.`; }
  if (n.type === 'policy') { const on = nodesIn(n.id, 'triggers'), runs = nodesOut(n.id, 'invokes'); lead = `When ${list(on) || 'nothing'} happens, this runs ${list(runs) || 'nothing'} on its own.`; }
  return head(n) + (lead ? `<p class="lead">${lead}</p>` : '') + `<div class="grid2"><div class="box"><h3>Connected</h3><ul>${[...ins, ...outs].join('') || '<li>nothing</li>'}</ul></div></div>` + extras(n);
}

// The context only tells something apart when there is more than one.
const multiContext = new Set(DATA.nodes.map(n => n.context)).size > 1;
// ---------- behaviour, in words, so a person can check what the checker proves ----------
const say = c => esc(String(c)).replace(/ == /g, ' is ').replace(/ != /g, ' is not ').replace(/ in \[/g, ' is one of [').replace(/ implies /g, ', then ');
function behaviourBox(n) {
  const d = n.data, rows = [];
  if (n.type === 'aggregate' && d.state && typeof d.state === 'object') {
    rows.push(...Object.entries(d.state).map(([k, v]) => `<li><b>${esc(k)}</b>: ${Array.isArray(v) ? v.map(esc).join(' · ') : 'from ' + esc(String(v)).replace('..', ' to ')}${d.initial && k in d.initial ? `, starts at <b>${esc(d.initial[k])}</b>` : ''}</li>`));
  }
  if (d.rejects && !Array.isArray(d.rejects) && typeof d.rejects === 'object') {
    rows.push(...Object.entries(d.rejects).map(([code, c]) => `<li>Refused with <b>${esc(code)}</b> when ${String(c).trim() === 'input' ? 'the input or the caller says so' : say(c)}</li>`));
  }
  if (Array.isArray(d.emits)) {
    rows.push(...d.emits.map(b => `<li>${b.when ? 'When ' + say(b.when) : 'Otherwise'}: ${(b.events || []).map(id => byId.get(id) ? link(byId.get(id)) : esc(id)).join(', ')}</li>`));
  }
  if (d.effect && typeof d.effect === 'object') {
    const changes = Object.entries(d.effect);
    rows.push(changes.length ? `<li>Sets ${changes.map(([k, v]) => `<b>${esc(k)}</b> to ${say(v)}`).join(', ')}</li>` : '<li>Changes nothing in the state</li>');
  }
  if (d.holds !== undefined) rows.push(`<li>Always true: ${say(d.holds)}</li>`);
  if (d.on_input) rows.push(`<li>About the input of a command, not the state: ${esc(d.on_input)}</li>`);
  return rows.length ? `<div class="box"><h3>Behaviour</h3><ul class="behaviour">${rows.join('')}</ul></div>` : '';
}

function head(n) {
  return `<div class="kicker" style="--c:${color(n.type)}">${esc(kindWord(n))}${multiContext ? ' · ' + esc(n.context) : ''}</div><h1>${esc(n.label)}</h1>`;
}
function extras(n, more = '') {
  more = behaviourBox(n) + more;
  const fs = findingsOf.get(n.id) || [];
  const src = n.data.implemented_by ? [].concat(Array.isArray(n.data.implemented_by) ? n.data.implemented_by : Object.entries(n.data.implemented_by).map(([p, v]) => p + ': ' + [].concat(v).join(', '))) : [];
  return more + (fs.length ? `<div class="box"><h3>⚠ What eventgraph thinks is missing</h3>${fs.map(f => `<div class="finding ${f.severity}">${esc(f.message)}${f.trace ? `<ol class="trace">${f.trace.map(s => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}<small>${esc(f.hint)}</small></div>`).join('')}</div>` : '') +
    `<div class="box"><h3>In the code</h3>${src.length ? src.map(s => `<div class="mono">${esc(s)}</div>`).join('') : '<div class="none">not linked to code yet</div>'}<div class="mono" style="margin-top:8px">id: ${esc(n.id)}</div></div>`;
}

function appMap() {
  // Plain screens only: notifications and widgets arrive on their own and would crowd the first column.
  const screens = DATA.nodes.filter(n => n.type === 'screen' && (n.data.kind || 'screen') === 'screen');
  if (!screens.length) return '';
  const ids = new Set(screens.map(s => s.id));
  const nav = DATA.edges.filter(e => e.type === 'navigates-to' && ids.has(e.from) && ids.has(e.to));
  const next = new Map(screens.map(s => [s.id, []])), prev = new Map(screens.map(s => [s.id, []]));
  for (const e of nav) { next.get(e.from).push(e.to); prev.get(e.to).push(e.from); }
  // Columns: steps from where the app opens. Notifications and widgets open it from outside, so they start too.
  const level = new Map();
  // Without a declared entry, start from screens nothing leads to, or anywhere at all in a cycle.
  const entries = screens.filter(s => s.data.entry);
  const roots = screens.filter(s => prev.get(s.id).length === 0);
  const starts = entries.length ? entries : roots.length ? roots : [screens[0]];
  const queue = starts.map(s => [s.id, 0]);
  while (queue.length) { const [id, l] = queue.shift(); if (level.has(id)) continue; level.set(id, l); for (const t of next.get(id)) if (!level.has(t)) queue.push([t, l + 1]); }
  const maxL = Math.max(0, ...level.values());
  for (const s of screens) if (!level.has(s.id)) level.set(s.id, maxL + 1);
  const cols = Array.from({ length: Math.max(...level.values()) + 1 }, () => []);
  for (const s of screens) cols[level.get(s.id)].push(s.id);
  // Order each column by where its predecessors sit, so lines run mostly straight.
  const rank = new Map();
  cols.forEach(c => c.forEach((id, i) => rank.set(id, i)));
  for (let pass = 0; pass < 4; pass++) for (let l = 1; l < cols.length; l++) {
    const c = cols[l]; if (!c) continue;
    const bary = id => { const ps = prev.get(id).filter(p => level.get(p) < l); return ps.length ? ps.reduce((a, p) => a + rank.get(p), 0) / ps.length : rank.get(id); };
    c.sort((a, b) => bary(a) - bary(b)); c.forEach((id, i) => rank.set(id, i));
  }
  const W = 190, GX = 64, H = 54, GY = 14, TOP = 38, LEFT = 18;
  const pos = new Map();
  const tallest = Math.max(...cols.map(c => c?.length || 0));
  cols.forEach((c, l) => (c || []).forEach((id, i) => {
    const offset = (tallest - c.length) * (H + GY) / 2;
    pos.set(id, { x: LEFT + l * (W + GX), y: TOP + offset + i * (H + GY) });
  }));
  const width = LEFT * 2 + cols.length * (W + GX) - GX, height = TOP + tallest * (H + GY) + 10;
  const paths = nav.map(e => {
    const a = pos.get(e.from), b = pos.get(e.to); const fwd = b.x > a.x;
    const x1 = fwd ? a.x + W : a.x + W / 2, y1 = fwd ? a.y + H / 2 : a.y + H, x2 = fwd ? b.x : b.x + W / 2, y2 = fwd ? b.y + H / 2 : b.y + H;
    const d = fwd ? `M${x1},${y1} C${x1 + GX / 2},${y1} ${x2 - GX / 2},${y2} ${x2},${y2}` : `M${x1},${y1} C${x1},${y1 + 40} ${x2},${y2 + 40} ${x2},${y2}`;
    return `<path class="edge ${fwd ? '' : 'back'}" data-from="${esc(e.from)}" data-to="${esc(e.to)}" d="${d}"/>`;
  }).join('');
  const heads = cols.map((c, l) => `<div class="colhead" style="left:${LEFT + l * (W + GX)}px">${l === 0 ? 'Opens here' : l > maxL ? 'No way in' : l + (l === 1 ? ' step' : ' steps') + ' in'}</div>`).join('');
  const cards = screens.map(s => { const p = pos.get(s.id); const acts = nodesOut(s.id, 'offers').length; return `<div class="mnode" data-id="${esc(s.id)}" data-map="${esc(s.id)}" style="left:${p.x}px;top:${p.y}px;--c:${color('screen')}" title="${esc(s.label)}"><span class="ml">${esc(s.label)}</span><small>${s.data.kind && s.data.kind !== 'screen' ? esc(s.data.kind) + ' · ' : ''}${acts} action(s)</small>${badge(s.id)}</div>`; }).join('');
  return `<h2 class="section">App map: screens and how you move between them</h2><div class="map"><div class="inner" style="width:${width}px;height:${height}px"><svg width="${width}" height="${height}">${paths}</svg>${heads}${cards}</div></div>`;
}
document.addEventListener('mouseover', e => {
  const m = e.target.closest('[data-map]'); const id = m?.dataset.map;
  document.querySelectorAll('.map .edge').forEach(p => p.classList.toggle('hot', !!id && (p.dataset.from === id || p.dataset.to === id)));
  if (!id) { document.querySelectorAll('.mnode.dim').forEach(n => n.classList.remove('dim')); return; }
  const near = new Set([id]);
  document.querySelectorAll('.map .edge.hot').forEach(p => { near.add(p.dataset.from); near.add(p.dataset.to); });
  document.querySelectorAll('.mnode').forEach(n => n.classList.toggle('dim', !near.has(n.dataset.map)));
});

function homePage() {
  const screens = DATA.nodes.filter(n => n.type === 'screen' && humans.includes(n.data.kind || 'screen'));
  const entry = screens.filter(s => s.data.entry);
  const errs = DATA.findings.filter(f => f.severity === 'error').length;
  return `<div class="kicker" style="--c:var(--accent)">overview</div><h1>${esc(DATA.name)}</h1>
  <p class="lead">${screens.length} screens, ${DATA.nodes.filter(n => n.type === 'command').length} actions, ${DATA.nodes.filter(n => n.type === 'event').length} things that can happen. ${DATA.findings.length ? `eventgraph sees ${DATA.findings.length} gaps (${errs} serious).` : 'eventgraph sees no gaps.'} Pick a screen to see what you can do there, or search with <kbd>/</kbd>.</p>
  ` + appMap() + `<h2 class="section">All screens</h2><div class="tiles">${[...entry, ...screens.filter(s => !s.data.entry)].map(s => { const acts = nodesOut(s.id, 'offers').length, shows = nodesOut(s.id, 'reads').length; return `<div class="tile" data-id="${esc(s.id)}" style="--c:var(--screen)"><b>${esc(s.label)} ${s.data.entry ? '· start' : ''}</b><span>${acts} action(s), shows ${shows} thing(s)</span> ${badge(s.id)}</div>`; }).join('')}</div>`;
}

function page(n) {
  if (!n) return homePage();
  return ({ command: commandPage, screen: screenPage, event: eventPage, 'read-model': readModelPage })[n.type]?.(n) ?? genericPage(n);
}

// ---------- nav ----------
function navHtml(sel) {
  const group = (title, ns, open = true) => ns.length ? `<details ${open ? 'open' : ''}><summary>${title} · ${ns.length}</summary>${ns.sort((a, b) => a.label.localeCompare(b.label)).map(n => `<div class="row ${sel === n.id ? 'sel' : ''}" data-id="${esc(n.id)}"><span class="dot" style="background:${color(n.type)}"></span><span class="lbl">${esc(n.label)}</span>${badge(n.id)}</div>`).join('')}</details>` : '';
  const of = t => DATA.nodes.filter(n => n.type === t);
  const screens = of('screen').filter(n => humans.includes(n.data.kind || 'screen'));
  const other = of('screen').filter(n => !humans.includes(n.data.kind || 'screen'));
  return group('Screens', screens) + group('Actions', of('command'), of('command').length < 60) + group('Other ways in (CLI, API, jobs)', other, false) +
    group('Things that happen', of('event'), false) + group('Shown data', of('read-model'), false) + group('Automatic reactions', of('policy'), false) + group('Who', of('actor'), false) + group('Stored state', of('aggregate'), false);
}

function render() {
  const m = /n=([^&]+)/.exec(location.hash);
  const id = m ? decodeURIComponent(m[1]) : location.hash ? null : DATA.start;
  const n = id ? byId.get(id) : null;
  document.getElementById('page').innerHTML = page(n);
  document.getElementById('page').scrollTop = 0;
  const nav = document.getElementById('navlist');
  const st = nav.scrollTop; nav.innerHTML = navHtml(n?.id); nav.scrollTop = st;
}
window.addEventListener('hashchange', render);
document.body.addEventListener('click', e => {
  const t = e.target.closest('[data-id],[data-home]');
  if (!t) return;
  location.hash = t.dataset.home !== undefined ? '' : 'n=' + encodeURIComponent(t.dataset.id);
  results.hidden = true;
});

const q = document.getElementById('q'), results = document.getElementById('results');
let hits = [], hi = 0;
function renderResults() {
  results.hidden = !q.value.trim();
  results.innerHTML = hits.length ? hits.map((n, i) => `<div class="row ${i === hi ? 'hi' : ''}" data-id="${esc(n.id)}"><span class="dot" style="background:${color(n.type)}"></span><span class="lbl">${esc(n.label)}</span><span class="sub">${esc(kindWord(n))}</span></div>`).join('') : '<div class="none" style="padding:10px">Nothing matches.</div>';
}
q.addEventListener('input', () => {
  const t = q.value.trim().toLowerCase();
  const words = t.split(/\s+/);
  hits = t ? DATA.nodes.map(n => { const l = n.label.toLowerCase(), b = n.bare; const s = l.startsWith(t) || b.startsWith(t) ? 0 : l.includes(t) || b.includes(t) ? 1 : words.every(w => l.includes(w) || b.includes(w)) ? 2 : -1; return [s, n]; }).filter(x => x[0] >= 0).sort((a, b) => a[0] - b[0] || a[1].label.localeCompare(b[1].label)).slice(0, 25).map(x => x[1]) : [];
  hi = 0; renderResults();
});
q.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') { hi = Math.min(hi + 1, hits.length - 1); renderResults(); e.preventDefault(); }
  else if (e.key === 'ArrowUp') { hi = Math.max(hi - 1, 0); renderResults(); e.preventDefault(); }
  else if (e.key === 'Enter' && hits[hi]) { location.hash = 'n=' + encodeURIComponent(hits[hi].id); q.value = ''; results.hidden = true; q.blur(); }
  else if (e.key === 'Escape') { q.value = ''; results.hidden = true; q.blur(); }
});
document.addEventListener('keydown', e => { if (document.activeElement !== q && (e.key === '/' || (e.key === 'k' && (e.metaKey || e.ctrlKey)))) { q.focus(); e.preventDefault(); } });
render();
