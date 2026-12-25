// The launcher keeps its parts in files of their own, joined on first use
// (lib/alpineComponents/fab.js, FAB_KITS; inquiry large-files-split-pdi6ly).
//
// fab.js is the launcher at rest and the opening of its two surfaces. These checks
// keep it one, and keep the parts reachable:
//   - every tab and tool of the floor panel is drawn by a file of its own, or
//     by fab-floor.js while INLINE still names it. INLINE only shrinks: a new
//     tab gets a file, and a tab that moves out leaves the list.
//   - every kit registers what the table says, and no name is defined twice.
//   - a name one file reads or sets is there when it does: its own, fab.js's, that
//     of a kit it needs, or a door or a rest, which stand in until the kit joins.
//   - a launcher that starts with no kit loads each through its doors.
// No line limit applies: the owner declined one on 2026-12-11.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { repoRoot } from '../repo-root.mjs';
import { FAB_KITS, FLOOR_PARTS, FRAME, FabParts, KIT_FILES, PART_FILES } from './fab-source.mjs';
import { makeWindow, runLib, startAlpine, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { facts, ownObject, partObject, property, walk } from './part-facts.mjs';

// Traffic is a component of its own already (traffic-view.js), which fab-floor.js
// mounts; Console and Peek are kits (console.js, peek.js) given a place here.
const INLINE = ['traffic', 'console', 'peek'];

const read = f => readFileSync(path.join(repoRoot, f), 'utf8');
const frame = read(FRAME);
const keysOf = (name) => [...frame.slice(frame.indexOf('const ' + name + ' = ['), frame.indexOf('\n];', frame.indexOf('const ' + name + ' = ['))).matchAll(/^  \{ key: '([\w-]+)'/gm)].map(m => m[1]);

// ── What each file defines and reads (part-facts.mjs) ──────────────────────
const kitFacts = Object.fromEntries(Object.entries(FAB_KITS).map(([key, kit]) => [key, facts('lib/' + kit.path, partObject(kit.ns))]));
const core = facts(FRAME, ownObject);
const needsOf = (key, out = new Set([key])) => { for (const k of FAB_KITS[key].needs || []) if (!out.has(k)) { out.add(k); needsOf(k, out); } return out; };
const stubs = new Map(Object.entries(FAB_KITS).flatMap(([key, k]) => [...(k.doors || []), ...(k.rests || [])].map(n => [n, key])));

const kitOf = new Function('return ' + /const FLOOR_KIT = (\{[^}]*\});/.exec(frame)[1])();
test('every floor panel tab and tool is drawn by a file of its own, or by fab-floor.js while INLINE names it', () => {
  const keys = [...keysOf('FLOOR_VIEWS'), ...keysOf('FLOOR_TOOLS'), ...keysOf('FLOOR_LISTS').filter(k => k !== 'prompts')];
  assert.ok(keys.length > 12, 'FLOOR_VIEWS, FLOOR_TOOLS or FLOOR_LISTS parsed short: ' + keys.join(' '));
  const drawn = (k) => [FAB_KITS[kitOf[k]] && 'lib/' + FAB_KITS[kitOf[k]].path, FLOOR_PARTS[k] && 'lib/' + FLOOR_PARTS[k].file].filter(Boolean);
  for (const k of keys) assert.ok(drawn(k).length < 2, k + ' is drawn by two files: ' + drawn(k).join(', '));
  assert.deepEqual(keys.filter(k => !drawn(k).length && !INLINE.includes(k)), [],
    'a new tab of the floor panel gets a file of its own: a kit in FAB_KITS and FLOOR_KIT, or a component in FLOOR_PARTS (fab.js)');
  assert.deepEqual(INLINE.filter(k => !keys.includes(k) || drawn(k).length), [], 'these left fab-floor.js; drop them from INLINE');
});

test('the table and the files name the same kits', () => {
  assert.deepEqual(KIT_FILES.slice().sort(), readdirSync(path.join(repoRoot, 'lib/kits')).filter(f => /^fab-.*\.js$/.test(f)).map(f => 'lib/kits/' + f).sort());
  for (const [key, kit] of Object.entries(FAB_KITS)) {
    assert.equal(kit.path, `kits/fab-${key}.js`);
    for (const n of kit.needs || []) assert.ok(FAB_KITS[n], `${key} needs ${n}, which is no kit`);
    for (const n of [...(kit.doors || []), ...(kit.rests || [])]) assert.equal(kitFacts[key].defs.get(n), 'method', `${key} offers ${n}, which is no method of ${kit.path}`);
  }
});

test('a seat in the markup has a kit that draws it, and each kit\'s seats have a place', () => {
  const all = [core, ...Object.values(kitFacts)].map(f => f.src).join('\n');
  const placed = new Set([...all.matchAll(/FAB_SEAT\('(\w+)'/g), ...all.matchAll(/data-fab-seat="(\w+)"/g)].map(m => m[1]));
  const drawn = Object.values(FAB_KITS).flatMap(kit => { const w = { FabParts }; new Function('window', read('lib/' + kit.path))(w); return Object.keys(w[kit.ns].seats?.() || {}); });
  assert.deepEqual(drawn.slice().sort(), [...new Set(drawn)].sort(), 'two kits draw one seat');
  assert.deepEqual([...placed].sort(), drawn.sort());
});

// A seat's markup is parsed on its own. A closing tag too many in one shuts the
// box it was put in, so what follows it in the sidebar is drawn outside.
test('a seat closes what it opens and nothing else', () => {
  const doc = new JSDOM('').window.document;   // not makeWindow's, whose globals Alpine reads below
  for (const [key, kit] of Object.entries(FAB_KITS)) {
    const w = { FabParts }; new Function('window', read('lib/' + kit.path))(w);
    for (const [name, html] of Object.entries(w[kit.ns].seats?.() || {})) {
      const t = doc.createElement('template'); t.innerHTML = `<div><div data-in>${html}</div><i></i></div>`;
      const [box, after] = t.content.firstElementChild.children;
      assert.ok(box?.matches('[data-in]') && after?.matches('i') && t.content.childElementCount === 1, `${name} in ${kit.path} leaves an element open, or closes one it did not open`);
    }
  }
});

test('no member of the launcher is defined twice', () => {
  const where = new Map(), bad = [...core.twice.map(k => k + ' twice in fab.js')];
  for (const [name, f] of [['fab.js', core], ...Object.entries(kitFacts)]) {
    if (name !== 'fab.js') bad.push(...f.twice.map(k => `${k} twice in ${f.file}`));
    for (const k of f.defs.keys()) { if (where.has(k) && k !== 'openNotes') bad.push(`${k} in ${where.get(k)} and ${f.file}`); where.set(k, f.file); }
  }
  assert.deepEqual(bad, []);
});

for (const [name, f, reach] of [['fab.js', core, []], ...Object.entries(kitFacts).map(([k, f]) => [k, f, [...needsOf(k)]]),
]) test(`${name}: every launcher member it reads or sets is there when it does`, () => {
  const owner = new Map(); for (const [k, kf] of Object.entries(kitFacts)) for (const n of kf.defs.keys()) owner.set(n, k);
  const bad = [];
  for (const [n, { soft }] of f.reads) {
    if (!owner.has(n) || core.defs.has(n) || reach.includes(owner.get(n)) || stubs.has(n) || soft) continue;
    bad.push(`${n}, of ${owner.get(n)}`);
  }
  // A kit brings its members' starting values, so one set before it joins is lost.
  for (const n of f.sets) if (owner.has(n) && !core.defs.has(n) && !reach.includes(owner.get(n))) bad.push(`${n}, set, of ${owner.get(n)}`);
  assert.deepEqual(bad, [], `${name} reads members of a kit that may not have joined: give the reader the kit in \`needs\`, or make the name a door or a rest (fab.js, FAB_KITS)`);
});

test('a name the launcher\'s code reads is one it defines or sets', () => {
  const all = [core, ...Object.values(kitFacts)];
  const known = new Set(all.flatMap(f => [...f.defs.keys(), ...f.sets, ...(f.src.match(/Object\.assign\(this, \{[^}]*\}/g) || []).join(' ').match(/\w+(?=:)/g) || []]));
  const bad = [], ours = /^(?!\$)(_|.*[a-z][A-Z]|[A-Z][A-Z_]{3,}$)/;
  for (const f of all) for (const n of f.reads.keys()) if (ours.test(n) && !known.has(n) && !stubs.has(n)) bad.push(`${n} in ${f.file}`);
  assert.deepEqual(bad, []);
});

for (const f of PART_FILES) test(`${path.basename(f)}: the launcher members it reads come with the kit it needs`, () => {
  const key = Object.keys(FLOOR_PARTS).find(k => 'lib/' + FLOOR_PARTS[k].file === f), reach = needsOf(FLOOR_PARTS[key].needs);
  const owner = new Map(); for (const [k, kf] of Object.entries(kitFacts)) for (const n of kf.defs.keys()) owner.set(n, k);
  const part = facts(f, (ast) => { let out = null; walk(ast, n => { if (n.type === 'ObjectExpression' && property(n, 'template')) out ??= n; }); return out; });
  assert.deepEqual([...part.reads].filter(([n, { soft }]) => !soft && !part.defs.has(n) && !core.defs.has(n) && owner.has(n) && !reach.has(owner.get(n)) && !stubs.has(n)).map(([n]) => `${n}, of ${owner.get(n)}`), []);
});

// ── A launcher that starts with none of them ────────────────────────────────
const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>', width: 1280 });
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/swipe-deck.js',
  'lib/alpineComponents/path-picker.js', FRAME], { kits: false });
const doc = window.document, asked = [];
let refuse = () => false;
window.gh = { load: async (p) => { asked.push(p); await tick(1); if (refuse(p)) throw new Error('404'); if (/^(kits|alpineComponents)\//.test(p)) new window.Function(read('lib/' + p))(); } };
const forget = () => { for (const k of Object.values(FAB_KITS)) delete window[k.ns]; asked.length = 0; };
const mount = async () => {
  forget();
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  doc.body.appendChild(host); Alpine.initTree(host); await tick(3);
  return { host, d: Alpine.$data(host.firstElementChild), gone: () => { host.remove(); return tick(2); } };
};
const kitsAsked = () => asked.filter(p => p.startsWith('kits/fab-'));

test('at rest it asks for no kit, and holds none of their markup', async () => {
  const { host, d, gone } = await mount();
  try {
    assert.deepEqual(kitsAsked(), []);
    assert.deepEqual(Object.keys(d.kitIn), []);
    assert.equal(host.querySelector('[data-fab-radial], [data-fab-notes], [data-fab-dock], [data-fab-pad], [data-fab-floor-footer], [data-fab-floor-track], [data-fab-drag-wash], [data-fab-tab], [data-fab-newer]'), null);
    assert.equal(host.querySelectorAll('[data-fab-bottom-head] [data-floor-key]').length, keysOf('FLOOR_VIEWS').length, 'the footer names every tab');
    d.closeRadial(); d.noteViewportFit(); d.close();
    assert.deepEqual(kitsAsked(), [], 'a rest asks for nothing');
  } finally { await gone(); }
});

// A renderer that starts Alpine for its own use can start it first (pages/toss-render.html).
test('a mount Alpine reached before the launcher\'s file was in is started by the file', async () => {
  Alpine.data('fab', () => ({}));   // what a mount holds when its component is not there
  const { host, d, gone } = await mount();
  try {
    assert.equal(d.openDrawer, undefined);
    runLib(window, FRAME);
    await until(() => host.querySelector('[data-web-tools-fab] [data-fab-wrap]'), 'the launcher');
    assert.equal(typeof Alpine.$data(host.firstElementChild).openDrawer, 'function');
  } finally { await gone(); }
});

test('the sidebar opens on the tap, says it is loading, and is drawn when its files are in', async () => {
  const { host, d, gone } = await mount();
  try {
    d.openDrawer(); await tick(1);
    assert.equal(d.open, true, 'open before any file is in');
    assert.match(host.querySelector('[data-fab-drawer-wait]').textContent, /Loading/);
    await until(() => host.querySelector('[data-fab-dock]'), 'the sidebar\'s body');
    await until(() => host.querySelector('[data-fab-drawer-wait]').style.display === 'none', 'the waiting line to go');
    assert.ok(host.querySelector('[data-render-version]'), 'the Render tab\'s head has its seat');
    assert.equal(d.kitIn.text, undefined, 'the Text tab\'s file waits for the tab');
    d.setTab('text');
    await until(() => d.kitIn.text && d.textScanned !== undefined, 'the Text tab');
  } finally { d.close(); await gone(); }
});

test('a door makes the call it was given once its kit has joined, and at once from then on', async () => {
  const { host, d, gone } = await mount();
  try {
    const p = d.openRadial();
    assert.equal(typeof p?.then, 'function');
    await p;
    assert.equal(d.radial, true);
    await until(() => host.querySelector('[data-fab-radial-item="floor"]'), 'the ring\'s circles');
    d.closeRadial();
    assert.equal(d.radial, false, 'the rest gave way to the kit\'s own method');
    assert.equal(d.openRadial(), undefined);
    assert.equal(d.radial, true);
    assert.equal(asked.filter(x => x === 'kits/fab-ring.js').length, 1, 'read once');
  } finally { d.closeRadial(); await gone(); }
});

test('a note asked for on a phone never opens the sidebar on the way to the form', async () => {
  const { d, gone } = await mount();
  try {
    d._narrow = () => true;
    window.dispatchEvent(new window.CustomEvent('web-tools:open-drawer', { detail: { tab: 'about', note: true } }));
    assert.equal(d.open, false, 'closed before the notes\' file is in');
    await until(() => d.bottom === 'notes', 'the Notes tab');
    assert.equal(d.open, false); assert.equal(d.opened, false, 'and never built');
  } finally { await gone(); }
});

test('each floor panel tab a kit draws is drawn when it is opened', async (t) => {
  // The tabs beside an open one are drawn too, and Matters asks the client what it left out.
  const was = window.GH;
  t.after(() => { window.GH = was; });
  window.GH = fakeGH().GH;
  const { host, d, gone } = await mount();
  try {
    const marks = { branches: '[data-fab-floor-older]', new: '[data-fab-pages-list]', search: '[x-ref="floorSearchInput"]', stage: '[data-fab-stage-bar], [data-fab-stage-away]',
      notes: '[data-fab-note-form]', probe: '[data-fab-bridge]' };
    assert.deepEqual(Object.keys(marks).sort(), Object.keys(kitOf).sort(), 'the tabs FLOOR_KIT names');
    for (const [tab, mark] of Object.entries(marks)) {
      d.openFloor(tab);
      const page = host.querySelector(`[data-fab-floor-page="${tab}"]`) || host;
      await until(() => page.querySelector(mark), tab + '\'s markup');
      // Its page says it is loading, or could not, by the kit that draws it.
      const kit = FAB_KITS[kitOf[tab]], html = Object.values(window[kit.ns].seats?.() || {}).join('');
      assert.ok(mark.split(', ').some(m => html.includes(m.slice(1, -1))), `FLOOR_KIT gives ${tab} ${kit.path}, which draws none of it`);
    }
  } finally { d.closeFloor(); await gone(); }
});

test('the floor panel is up on the tap, asks for its own file and the tab\'s together, and is drawn when they are in', async (t) => {
  const was = window.GH;
  t.after(() => { window.GH = was; });
  window.GH = fakeGH().GH;
  const { host, d, gone } = await mount();
  const arrive = later('kits/fab-floor.js'), line = () => host.querySelector('[data-fab-floor-wait]');
  try {
    d.openFloor('threads');
    assert.equal(d.bottom, 'threads', 'up before any file is in');
    assert.ok(['kits/fab-floor.js', 'kits/fab-finds.js', 'alpineComponents/floor-threads.js'].every(p => asked.includes(p) || p.endsWith('fab-floor.js')), 'none waits for another: ' + asked);
    await until(() => /Loading/.test(line()?.textContent), 'the panel to say it is loading');
    await arrive();
    await until(() => host.querySelector('[data-fab-floor-page="threads"] [data-fab-floor-part]'), 'the tab');
    assert.equal(line(), null, 'the line is gone');
    assert.ok(host.querySelector('[data-fab-floor-footer] [data-fab-bottom-console]'), 'with the tools along its foot');
  } finally { await arrive(); d.closeFloor(); await gone(); }
});

test('a panel whose own file cannot be read says so, and the next opening asks again', async () => {
  const { host, d, gone } = await mount();
  try {
    refuse = p => p === 'kits/fab-floor.js';
    d.openFloor('console');
    await until(() => /could not be loaded/.test(host.querySelector('[data-fab-floor-wait]')?.textContent), 'the line in the panel');
    d.closeFloor(); await tick(2); refuse = () => false;
    d.openFloor('console');
    await until(() => host.querySelector('[data-fab-floor-footer]'), 'the panel, opened again');
  } finally { refuse = () => false; d.closeFloor(); await gone(); }
});

test('a drag that began before the panel\'s file was in is taken up when it comes', async () => {
  const { host, d, gone } = await mount(), head = host.querySelector('[data-fab-bottom-head]');
  const arrive = later('kits/fab-floor.js');
  const at = (type, y, target = head) => target.dispatchEvent(new window.MouseEvent(type, { bubbles: true, clientX: 100, clientY: y }));
  try {
    at('pointerdown', 700); d.floorPrebuild(); await tick(1);
    at('pointermove', 600);
    assert.equal(d.bottom, '', 'nothing to answer it yet');
    await arrive();
    at('pointermove', 500);
    assert.equal(d.bottom, d.FLOOR_HOME, 'a drag up opens the panel');
    at('pointerup', 500);
    d.closeFloor(); await tick(2);
    at('pointermove', 400);
    assert.equal(d.bottom, '', 'and a move after the release opens nothing');
  } finally { await arrive(); d.closeFloor(); await gone(); }
});

test('a press let go before the panel\'s file was in starts no drag', async () => {
  const { host, d, gone } = await mount(), head = host.querySelector('[data-fab-bottom-head]');
  const arrive = later('kits/fab-floor.js');
  const at = (type, y, target = head) => target.dispatchEvent(new window.MouseEvent(type, { bubbles: true, clientX: 100, clientY: y }));
  try {
    at('pointerdown', 700); d.floorPrebuild(); at('pointerup', 700, window);
    await arrive(); at('pointermove', 500);
    assert.equal(d.bottom, '');
  } finally { await arrive(); d.closeFloor(); await gone(); }
});

test('a file that would not load leaves a line that says so, and the next opening asks again', async () => {
  const { host, d, gone } = await mount();
  try {
    refuse = p => p === 'kits/fab-search.js';
    d.openFloor('search');
    await until(() => d.kitError.search, 'the error');
    assert.match(host.querySelector('[data-fab-floor-page="search"] [data-fab-floor-part-loading]').textContent, /could not be loaded/);
    refuse = () => false;
    d.openFloor('new'); await tick(2); d.openFloor('search');
    await until(() => d.kitIn.search, 'the second ask');
  } finally { refuse = () => false; d.closeFloor(); await gone(); }
});

test('a kit that joins after the view moved under the open sidebar is told what moved', async () => {
  const { d, gone } = await mount();
  try {
    d._kitsTell('subjectChanged', { repo: true, ref: false, path: false });   // closed: opening it reads the view it is on
    d.open = true;
    d._kitsTell('subjectChanged', { repo: false, ref: true, path: false });
    d._kitsTell('subjectChanged', { repo: false, ref: false, path: true });
    d.open = false;
    await d._kitLoad('refs');
    let heard = null; const was = window.FabText?.subjectChanged;
    await window.gh.load('kits/fab-text.js'); window.FabText.subjectChanged = (m) => { heard = m; };
    await d._kitLoad('text');
    assert.deepEqual({ ...heard }, { repo: false, ref: true, path: true });
    window.FabText.subjectChanged = was;
  } finally { await gone(); }
});

// ── A kit that is late, missing, or here before its launcher ────────────────
const later = (path) => { let go; const at = new Promise(r => { go = r; }); const load = window.gh.load; window.gh.load = async (p, o) => { if (p === path) await at; return load(p, o); }; return () => { window.gh.load = load; go(); return tick(8); }; };

test('what a door puts up gives way to what the reader opened while its file was on its way', async () => {
  for (const [path, late, then, held] of [
    ['kits/fab-notes.js', d => d.openNotes(), d => { d.openFloor('console'); }, d => d.bottom === 'console'],
    ['kits/fab-probe.js', d => d.openProbe(), d => { d.openFloor('threads'); }, d => d.bottom === 'threads' && !d.probeArmed],
    ['kits/fab-ring.js', d => d.openRadial(), d => { d.tap(null); }, d => d.open && !d.radial],
    ['kits/fab-pad.js', d => d.raisePad('left'), d => { d.tap(null); }, d => d.open && !d.padOn],
  ]) {
    const { d, gone } = await mount();
    const arrive = later(path);
    try {
      const p = late(d); await tick(1);
      then(d); await tick(1);
      await arrive(); await p; await tick(4);
      assert.ok(held(d), `${path} arrived late and took the reader off what they had opened`);
    } finally { await arrive(); d.closeFloor(); d.close(); await gone(); }
  }
});

test('a tap that waited for its file is answered when nothing else was opened', async () => {
  const { d, gone } = await mount();
  const arrive = later('kits/fab-notes.js');
  try {
    d.openFloor('new'); await tick(2);
    const p = d.openNotes(); await tick(1); await arrive(); await p;
    assert.equal(d.bottom, 'notes');
  } finally { await arrive(); d.closeFloor(); await gone(); }
});

test('the drop\'s ears stay shut when the drag ended before their file was in', async () => {
  const { d, gone } = await mount();
  const arrive = later('kits/fab-drop.js');
  const drag = active => window.dispatchEvent(new window.CustomEvent('web-tools:link-drag', { detail: { active } }));
  try {
    drag(true); const p = d.openDropWheel(); await tick(1); drag(false);
    await arrive(); await p;
    assert.equal(d.linkOver, false);
    drag(true); d.openDropWheel();
    assert.equal(d.linkOver, true, 'a drag in flight opens them');
  } finally { drag(false); await arrive(); await gone(); }
});

test('what was typed while the notes\' file was on its way is in the note', async () => {
  const { host, d, gone } = await mount();
  const arrive = later('kits/fab-notes.js');
  try {
    const p = d.openNotes();
    const foot = host.querySelector('[x-ref="noteProxy"]');
    foot.value = 'hello'; foot.dispatchEvent(new window.Event('input', { bubbles: true }));
    await arrive(); await p; await tick(3);
    assert.equal(d.noteText, 'hello');
    assert.equal(foot.value, '');
  } finally { await arrive(); d.closeFloor(); await gone(); }
});

test('a passage taken before the notes\' file is in puts the focus in the foothold inside the tap', async () => {
  const { host, d, gone } = await mount();
  try {
    doc.body.insertAdjacentHTML('beforeend', '<p id="passage">A passage worth a note</p>');
    const range = doc.createRange(); range.selectNodeContents(doc.getElementById('passage'));
    d.tap({ range, doc });
    assert.equal(doc.activeElement, host.querySelector('[x-ref="noteProxy"]'), 'iOS raises the keyboard only for a focus made there');
    await until(() => d.bottom === 'notes', 'the note on the passage');
  } finally { doc.getElementById('passage').remove(); d.closeFloor(); await gone(); }
});

test('a tap whose file could not be read says so', async () => {
  const { host, d, gone } = await mount(), note = host.querySelector('[data-fab-door-note]');
  try {
    refuse = p => /fab-(ring|notes|text)\.js$/.test(p);
    assert.equal(note.style.display, 'none');
    await d.openRadial(); await tick(2);
    assert.match(note.textContent, /could not be loaded/);
    await until(() => note.style.display !== 'none', 'the line over the launcher');
    d.doorNote = ''; await d.openNotes();
    assert.match(d.doorNote, /could not be loaded/);
    d.doorNote = '';
    d.openDrawer(); await until(() => d.kitIn.drawer, 'the sidebar');
    d.setTab('text'); await until(() => d.kitError.text, 'the Text tab\'s error');
    const line = host.querySelector('[data-fab-pane-wait]');
    await until(() => line.style.display !== 'none' && /could not be loaded/.test(line.textContent), 'the line in the Text tab');
    assert.equal(d.doorNote, '', 'the tab says it in its own place');
  } finally { refuse = () => false; d.close(); await gone(); }
});

test('a kit here before its launcher is told once that it joined', async () => {
  const first = await mount(); await first.d._kitLoad('traffic'); await first.gone();
  const T = window.FabTraffic, was = T.joined; let n = 0;
  T.joined = function () { n++; was.call(this); };
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  doc.body.appendChild(host); Alpine.initTree(host); await tick(3);
  const d = Alpine.$data(host.firstElementChild);
  try {
    assert.equal(n, 1);
    await d._kitLoad('ring');
    assert.equal(n, 1, 'and not again when another joins');
  } finally { host.remove(); await tick(2); T.joined = was; }
});

test('a kit that arrives after its launcher was taken down does not join it', async () => {
  const { host, d, gone } = await mount();
  const arrive = later('kits/fab-traffic.js');
  const p = d._kitLoad('traffic'); Alpine.destroyTree(host); await gone();
  let n = 0; const add = window.addEventListener; window.addEventListener = function (t, ...a) { if (t === 'traffic') n++; return add.call(this, t, ...a); };
  try { await arrive(); assert.equal(await p, false); assert.equal(n, 0); } finally { window.addEventListener = add; }
});

// The page's loader (lib/gh-boot.js) answers a path that failed with the same
// failure, unless the call asks for another try.
test('a kit whose first read is dropped is read again', async () => {
  const { d, gone } = await mount(), load = window.gh.load, kept = new Map(); let reads = 0;
  window.gh.load = (p, o) => {
    if (p !== 'kits/fab-ring.js') return load(p, o);
    if (!kept.has(p) || o?.retry) kept.set(p, reads++ ? load(p, o) : Promise.reject(new Error('dropped')));
    return kept.get(p);
  };
  try { assert.equal(await d._kitLoad('ring'), true); assert.equal(reads, 2); } finally { window.gh.load = load; await gone(); }
});

test('a floor tab whose own file cannot be read says so and is asked for again only when it is opened again', async () => {
  const { host, d, gone } = await mount(), reads = () => asked.filter(p => p === 'alpineComponents/floor-threads.js').length;
  if (window.__floorParts) delete window.__floorParts.threads;
  try {
    refuse = p => p === 'alpineComponents/floor-threads.js';
    d.openFloor('threads'); await until(() => d.floorPartError.threads, 'the error');
    const n = reads(); await tick(20);
    assert.equal(reads(), n, 'the tab in view kept asking');
    assert.match(host.querySelector('[data-fab-floor-page="threads"] [data-fab-floor-part-loading]').textContent, /could not be loaded/);
    refuse = () => false; d.openFloor('new'); await tick(2); d.openFloor('threads');
    await until(() => d.floorPartReady.threads, 'the tab, opened again');
  } finally { refuse = () => false; d.closeFloor(); await gone(); }
});

test('an idle page that read the launcher by address reads the panel\'s file ahead of a tap, and draws none of it', async (t) => {
  const was = window.requestIdleCallback;
  t.after(() => { window.requestIdleCallback = was; delete window.__ghFiles; });
  window.requestIdleCallback = fn => queueMicrotask(fn);
  for (const [inlined, wanted] of [[false, ['kits/fab-floor.js']], [true, []]]) {
    window.__ghFiles = { 'lib/alpineComponents/fab.js': { inlined } };
    const { host, d, gone } = await mount();
    try {
      if (!inlined) await until(() => d.kitIn.floor, 'the panel\'s file');
      assert.deepEqual(kitsAsked(), wanted, inlined ? 'a pre-build holds it already' : 'that one alone');
      assert.equal(host.querySelector('[data-fab-floor-track], [data-fab-floor-footer]'), null);
    } finally { await gone(); }
  }
});

// ── What a few visits need, asked for by what they do ───────────────────────
// The report on a tap of a case above that its launcher did not live to finish comes
// late, and is none of these.
const brought = () => [...new Set(kitsAsked())].filter(p => p !== 'kits/fab-crash.js');
const drag = (win, type, types = ['text/uri-list']) => {
  const e = new win.Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, 'dataTransfer', { value: { types, getData: () => '' } });
  win.document.body.dispatchEvent(e);
};
test('a link dragged over a page outside the app, or over a frame in it, brings the file that hears it', async () => {
  // A frame whose load is past when the launcher starts.
  const frame = doc.createElement('iframe'), here = new Promise(r => frame.addEventListener('load', r)); doc.body.appendChild(frame); await here;
  for (const win of [frame.contentWindow, window]) {
    const { host, d, gone } = await mount();
    try {
      drag(win, 'dragenter', ['Files']); await tick(2);
      assert.deepEqual(brought(), [], 'a file dragged over it asks for nothing');
      drag(win, 'dragenter');
      await until(() => d._recv, 'the launcher to listen');
      drag(win, 'dragover'); await tick(2);
      assert.equal(d.linkDrop, true, 'the drag\'s next move lights it');
      assert.ok(host.querySelector('[data-fab-drag-wash]') && host.querySelector('[data-fab-floor-face]'), 'with the panel a target');
    } finally { d._recvEnd?.(); await gone(); }
  }
  frame.remove();
});

test('a view off the default branch, a mark pad, a deck and a walkthrough each bring their own file', async () => {
  const root = doc.documentElement;
  const cases = [
    ['newer', () => { window.localStorage.setItem('ghToken', 'x'); window.history.replaceState(null, '', '?use=claude/x'); },
      () => { window.localStorage.removeItem('ghToken'); window.history.replaceState(null, '', window.location.pathname); }, d => d.kitIn.newer],
    ['tuck', () => window.dispatchEvent(new window.CustomEvent('mark-pad', { detail: { shown: true } })), () => {}, d => d.tuckNow],
    ['tuck', () => root.setAttribute('data-deck-open', ''), () => root.removeAttribute('data-deck-open'), d => d.deckOpen],
    ['dock', () => window.dispatchEvent(new window.CustomEvent('look:start')), () => {}, d => d.kitIn.dock],
  ];
  for (const [key, make, undo, held] of cases) {
    if (key === 'newer') make();
    const { d, gone } = await mount();
    try {
      if (key !== 'newer') { assert.deepEqual(brought(), [], key + ' is asked for by nothing else'); make(); }
      await until(() => held(d), key);
      assert.deepEqual(brought(), [`kits/fab-${key}.js`]);
    } finally { undo(); await gone(); }
  }
});
