// fab-link-drop.test.mjs — the FAB as a drop target for a link (the inquiry
// app-link-drop-jur75f in web-tools-private, question 6 (A)). The app
// announces a link drag with 'web-tools:link-drag' (app/index.html,
// noteLinkDrag); the launcher lights while one is in flight, and grows while
// the pointer is over it. The drop itself is the app's: shell-intake.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const doc = window.document;
const Alpine = await startAlpine(window, [
  'lib/kits/csv.js', 'lib/kits/repo-address.js', 'lib/kits/guide-render.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
]);

test('a link drag in the app lights the launcher, and the pointer over it marks it', async () => {
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="app/index.html"></div>';
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const announce = (active) => window.dispatchEvent(new window.CustomEvent('web-tools:link-drag', { detail: { active } }));
  const launcher = () => host.querySelector('[role="button"][aria-label]');
  try {
    assert.equal(launcher().getAttribute('data-link-drop'), null, 'at rest it is no drop target');
    announce(true); await tick(2);
    assert.equal(launcher().getAttribute('data-link-drop'), 'lit');
    assert.match(launcher().className, /ring-\[var\(--color-info\)\]/);
    assert.equal(launcher().getAttribute('aria-label'), 'Drop a link here to see what it is');
    assert.ok(launcher().querySelector('i.ph-info'), 'the info glyph replaces the mark');
    launcher().dispatchEvent(new window.Event('dragenter', { bubbles: true })); await tick(2);
    assert.equal(launcher().getAttribute('data-link-drop'), 'over');
    assert.match(launcher().className, /scale-110/);
    launcher().dispatchEvent(new window.Event('dragleave', { bubbles: true })); await tick(2);
    assert.equal(launcher().getAttribute('data-link-drop'), 'lit');
    announce(false); await tick(2);
    assert.equal(launcher().getAttribute('data-link-drop'), null, 'the cue ends with the drag');
    assert.doesNotMatch(launcher().className, /color-info/);
  } finally { host.remove(); }
});

test('a dragenter with no link drag in flight leaves the launcher alone', async () => {
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="app/index.html"></div>';
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  try {
    const l = host.querySelector('[role="button"][aria-label]');
    l.dispatchEvent(new window.Event('dragenter', { bubbles: true })); await tick(2);
    assert.equal(l.getAttribute('data-link-drop'), null);
  } finally { host.remove(); }
});

// The drop ears (the owner, 2026-12-08, after the two-segment wheel): over the
// launcher a link drag raises round icon buttons, Stage, Go and Open (the
// owner, 2026-12-11, added Go in the centre), with
// no backing disc and a one-word label inside each circle, under its icon, each marked data-fab-drop for the app's
// drop (app/index.html, fabDropChoice) and lit while the pointer is over it.
// The disc itself is 'info', the reception card. No text hint stands beside
// the launcher (the owner, 2026-12-08).
//
// x-show defers each show and hide to an animation frame, which jsdom runs as
// a timer, so on a loaded machine (a CI shard) a count of zero-delay ticks
// can pass before it lands. Each visibility check therefore waits for its
// condition (until), then asserts it.
test('the launcher raises two drop ears that light under the pointer', async () => {
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="app/index.html"></div>';
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const announce = (active, quiet = false) => window.dispatchEvent(new window.CustomEvent('web-tools:link-drag', { detail: { active, quiet } }));
  const launcher = () => host.querySelector('[role="button"][aria-label]');
  const ear = (k) => host.querySelector(`[data-fab-drop-wheel] [data-fab-drop="${k}"]`);
  const shown = (el) => !!el && el.style.display !== 'none';
  const hint = () => host.querySelector('[data-fab-drop-hint]');
  try {
    assert.equal(host.querySelector('[data-fab-wrap]').getAttribute('data-drop-reach'), '144', 'the wrapper declares the ears\' reach');
    announce(true);
    await until(() => launcher().getAttribute('data-fab-drop') === 'info');
    assert.equal(launcher().getAttribute('data-fab-drop'), 'info', 'the disc opens the reception card');
    assert.equal(hint(), null, 'no text hint beside the launcher');
    assert.equal(launcher().getAttribute('title'), null, 'and no tooltip text on the launcher');
    assert.ok(!shown(ear('go')), 'a launcher that stays home keeps the ears down until the pointer reaches it');
    launcher().dispatchEvent(new window.Event('dragenter', { bubbles: true, cancelable: true }));
    await until(() => ['go', 'open'].every(k => shown(ear(k))));
    assert.deepEqual(['go', 'open'].map(k => shown(ear(k))), [true, true], 'two ears');
    assert.equal(ear('stage'), null, 'no Stage ear: the floor panel is Stage');
    assert.deepEqual(['go', 'open'].map(k => ear(k).querySelector('[data-fab-drop-label]').textContent.trim()), ['Go', 'Open'], 'one-word labels');
    // The owner, 2026-12-08: "a little bigger", "the text label is inside the circle".
    assert.match(ear('go').className, /\bsize-20\b/, 'an 80px ear');
    assert.doesNotMatch(ear('go').querySelector('[data-fab-drop-label]').className, /\b(absolute|top-full)\b/, 'the label sits in the circle, not under it');
    // Named by aria-label and its visible label; no native title (html-style
    // rule 10), which a drag in flight never shows anyway.
    assert.deepEqual(['go', 'open'].map(k => !!ear(k).getAttribute('aria-label') && ear(k).getAttribute('title') === null), [true, true], 'each named by aria-label, with no native title');
    assert.ok(ear('go').querySelector('i.ph-arrow-square-in') && ear('open').querySelector('i.ph-arrow-square-out'));
    const back = host.querySelector('[data-fab-drop-wheel] > [data-fab-drop=""]');
    assert.doesNotMatch(back.className, /bg-/, 'the hit area behind the ears has no backing');
    assert.equal(ear('tab'), null, 'no New tab ear');
    assert.equal(hint(), null, 'still no hint once the ears are up');
    assert.equal(host.querySelectorAll('[data-fab-drop-wheel] [data-fab-drop].bg-info').length, 0, 'over the disc no ear is lit');
    ear('go').dispatchEvent(new window.Event('dragover', { bubbles: true, cancelable: true }));
    await until(() => /bg-info/.test(ear('go').className));
    assert.match(ear('go').className, /bg-info.*scale-110/, 'the ear under the pointer lights and grows');
    assert.doesNotMatch(ear('go').className, /transition-all|duration-150/, 'no colour transition: the ear lights at once');
    assert.doesNotMatch(ear('open').className, /bg-info/, 'one ear lit at a time');
    back.dispatchEvent(new window.Event('dragover', { bubbles: true, cancelable: true }));
    await until(() => !host.querySelector('[data-fab-drop-wheel] [data-fab-drop].bg-info'));
    assert.equal(host.querySelectorAll('[data-fab-drop-wheel] [data-fab-drop].bg-info').length, 0, 'between ears nothing is lit');
    // Moving between the launcher's own parts keeps the ears up; leaving drops them.
    const leave = (to) => { const e = new window.Event('dragleave', { bubbles: true }); Object.defineProperty(e, 'relatedTarget', { value: to }); ear('go').dispatchEvent(e); };
    // An absence to hold: give a deferred hide longer than a frame to land.
    leave(launcher()); await new Promise(r => setTimeout(r, 100));
    assert.ok(shown(ear('go')));
    ear('go').dispatchEvent(new window.Event('dragover', { bubbles: true, cancelable: true }));
    leave(doc.body);
    await until(() => !shown(ear('go')));
    assert.equal(Alpine.$data(host.querySelector('[data-fab-wrap]')).dropAim, '', 'leaving clears the aim');
    assert.ok(!shown(ear('go')), 'the ears drop as the pointer leaves');
    assert.equal(launcher().getAttribute('data-link-drop'), 'lit');
    announce(false);
    await until(() => launcher().getAttribute('data-fab-drop') === null);
    assert.equal(launcher().getAttribute('data-fab-drop'), null);
  } finally { host.remove(); }
});

test('the ears stand symmetrically above a centred launcher, and into the page from a corner', async () => {
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="app/index.html"></div>';
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  try {
    const c = Alpine.$data(host.querySelector('[data-fab-wrap]'));
    const deg = (g) => Math.round(Math.atan2(g.dy, g.dx) * 180 / Math.PI);
    // Centred: dropCentred needs the shift and a drag in flight.
    c.dropShift = { dx: 0, dy: 0 }; c.linkDrop = true; c.linkQuiet = false;
    assert.deepEqual([...c.dropEars.map(g => g.key)], ['go', 'open'], 'two ears: Stage is the floor panel\'s');
    assert.deepEqual([...c.dropEars.map(deg)], [-118, -62], 'Go up-left, Open up-right, 56 degrees apart');
    assert.equal(c.dropEars[0].dy, c.dropEars[1].dy, 'Go and Open level');
    assert.equal(c.dropEars[0].dx, -c.dropEars[1].dx, 'mirrored about the vertical axis');
    // A page's buttons join after the built-ins, and the arc stays centred on the axis.
    c.dropExtras = [{ id: 'pin', label: 'Pin', icon: 'ph-push-pin' }];
    assert.deepEqual([...c.dropEars.map(g => g.key)], ['go', 'open', 'page:pin']);
    assert.deepEqual([...c.dropEars.map(deg)], [-146, -90, -34]);
    // Six ears, the most there can be, keep the step and radius and wrap
    // down around the disc.
    c.dropExtras = ['a', 'b', 'c', 'd'].map(id => ({ id, label: id, icon: 'ph-push-pin' }));
    assert.deepEqual([...c.dropEars.map(deg)], [130, -174, -118, -62, -6, 50]);
    assert.equal(c.dropSpread.r, 104);
    c.dropExtras = [];
    // At rest in a corner, the arc points along the diagonal into the page.
    c.dropShift = null;
    const signs = (dir) => { c.dropDir = dir; return JSON.parse(JSON.stringify(c.dropEars.map(g => [Math.sign(g.dx), Math.sign(g.dy)]))); };
    assert.deepEqual([...c.dropEars.map(deg)], [-163, -107], 'from bottom right: either side of the diagonal up-left');
    assert.deepEqual(signs({ x: -1, y: -1 }), [[-1, -1], [-1, -1]], 'from bottom right: up and left');
    assert.deepEqual(signs({ x: 1, y: 1 }), [[1, 1], [1, 1]], 'from top left: down and right');
    assert.deepEqual(signs({ x: 1, y: -1 }), [[1, -1], [1, -1]], 'from bottom left: up and right');
    // At a corner more ears stay within a quarter turn: the step narrows and
    // the radius grows so neighbours still clear each other.
    c.dropDir = { x: -1, y: -1 };
    c.dropExtras = [{ id: 'pin', label: 'Pin', icon: 'ph-push-pin' }];
    assert.deepEqual([...c.dropEars.map(deg)], [180, -135, -90]);
    const [a, b] = c.dropEars;
    assert.ok(Math.hypot(a.dx - b.dx, a.dy - b.dy) >= c.DROP_CHORD - 1, 'neighbours a lit ear\'s width and 8px apart');
    c.dropExtras = [];
  } finally { host.remove(); }
});

// A page's own drop buttons (inquiries/drop-reception-ty6mwn.md,
// question 4 (C)): one shape, { id, label, icon }, declared on an element or
// from a 'web-tools:drop-buttons' listener, read at the drag's start, and
// handed the drop as a 'web-tools:drop-button' event.
test('a page declares drop buttons by attribute or event, and receives the drop', async () => {
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="app/index.html"></div>'
    + '<div hidden data-drop-button=\'{"id":"pin","label":"Pin to the board","icon":"ph-push-pin"}\'></div>'
    + '<div hidden data-drop-button=\'{"id":"bad id","label":"Rejected"}\'></div>'
    + '<div hidden data-drop-button="not json"></div>';
  doc.body.appendChild(host);
  const declare = (e) => e.detail.buttons.push({ id: 'note', label: 'Note it', icon: 'javascript:x' }, { id: 'open', label: 'Shadows a built-in' }, { id: 'pin', label: 'A second pin' });
  window.addEventListener('web-tools:drop-buttons', declare);
  const got = [];
  const take = (e) => got.push(e.detail);
  window.addEventListener('web-tools:drop-button', take);
  Alpine.initTree(host);
  await tick(3);
  const ear = (k) => host.querySelector(`[data-fab-drop-wheel] [data-fab-drop="${k}"]`);
  try {
    const c = Alpine.$data(host.querySelector('[data-fab-wrap]'));
    window.dispatchEvent(new window.CustomEvent('web-tools:link-drag', { detail: { active: true } }));
    await until(() => c.dropExtras.length === 2);
    assert.deepEqual(JSON.parse(JSON.stringify(c.dropExtras)), [
      { id: 'pin', label: 'Pin to the board', icon: 'ph-push-pin' },
      { id: 'note', label: 'Note it', icon: 'ph-lightning' },
    ], 'malformed ids, built-in ids and repeats are dropped; an unknown icon gets the default');
    await until(() => !!ear('page:pin'));
    assert.equal(ear('page:pin').getAttribute('aria-label'), 'Pin to the board');
    assert.ok(ear('page:pin').querySelector('i.ph-push-pin'));
    assert.equal(c.deliverDrop('pin', { uri: 'https://example.com/a', text: 'A' }), true);
    assert.deepEqual(JSON.parse(JSON.stringify(got)), [{ id: 'pin', uri: 'https://example.com/a', text: 'A' }]);
    assert.equal(c.deliverDrop('nobody', {}), false, 'an undeclared id reaches no page');
    window.dispatchEvent(new window.CustomEvent('web-tools:link-drag', { detail: { active: false } }));
  } finally {
    window.removeEventListener('web-tools:drop-buttons', declare);
    window.removeEventListener('web-tools:drop-button', take);
    host.remove();
  }
});

// Framed in the app, a page's declarations travel by postMessage: the launcher
// asks every frame at the drag's start, a frame that loads fab.js answers with
// its page's declarations, and a drop goes back to that frame, which hands it
// to its page as the same window event. The frame half runs on a stub window;
// the launcher half on a real jsdom frame.
test('a framed page answers the launcher by postMessage and receives the drop', async () => {
  const sent = [], events = [], on = {};
  const parentWin = { postMessage: (m, o) => sent.push([m, o]) };
  const frame = { top: parentWin, document: { querySelectorAll: () => [] }, CustomEvent: window.CustomEvent,
    addEventListener: (t, fn) => { on[t] = fn; },
    dispatchEvent: (e) => { if (e.type === 'web-tools:drop-buttons') e.detail.buttons.push({ id: 'pin', label: 'Pin', icon: 'ph-push-pin' }); else events.push(e.detail); return true; } };
  window.FabDropButtons.wireDropButtonFrame(frame);
  const stranger = { postMessage() {} };
  on.message({ data: { type: 'web-tools:drop-button', id: 'pin', uri: 'u' }, source: parentWin, origin: 'https://a.test' });
  assert.equal(events.length, 0, 'no drop is taken before the launcher has asked');
  on.message({ data: { type: 'web-tools:drop-buttons?' }, source: parentWin, origin: 'https://a.test' });
  assert.deepEqual(JSON.parse(JSON.stringify(sent)), [[{ type: 'web-tools:drop-buttons', buttons: [{ id: 'pin', label: 'Pin', icon: 'ph-push-pin' }] }, 'https://a.test']]);
  on.message({ data: { type: 'web-tools:drop-button', id: 'pin', uri: 'u' }, source: stranger, origin: 'https://a.test' });
  on.message({ data: { type: 'web-tools:drop-button', id: 'pin', uri: 'u' }, source: parentWin, origin: 'https://b.test' });
  assert.equal(events.length, 0, 'only the asker, at its origin, hands over a drop');
  on.message({ data: { type: 'web-tools:drop-button', id: 'pin', uri: 'u', text: 't' }, source: parentWin, origin: 'https://a.test' });
  assert.deepEqual(JSON.parse(JSON.stringify(events)), [{ id: 'pin', uri: 'u', text: 't' }]);

  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="app/index.html"></div><iframe></iframe>';
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  try {
    const c = Alpine.$data(host.querySelector('[data-fab-wrap]'));
    const fw = host.querySelector('iframe').contentWindow;
    const asked = [];
    fw.postMessage = (m) => asked.push(m);
    window.dispatchEvent(new window.CustomEvent('web-tools:link-drag', { detail: { active: true } }));
    await tick(2);
    assert.ok(asked.some(m => m?.type === 'web-tools:drop-buttons?'), 'the launcher asks each frame');
    const answer = (source) => c._dropButtonsHeard({ data: { type: 'web-tools:drop-buttons', buttons: [{ id: 'pin', label: 'Pin', icon: 'ph-push-pin' }] }, source, origin: 'https://a.test' });
    answer({ postMessage() {} });
    assert.equal(c.dropExtras.length, 0, 'an answer from a window that is not a frame here is ignored');
    answer(fw);
    assert.deepEqual(JSON.parse(JSON.stringify(c.dropExtras)), [{ id: 'pin', label: 'Pin', icon: 'ph-push-pin' }]);
    const delivered = [];
    fw.postMessage = (m, o) => delivered.push([m, o]);
    assert.equal(c.deliverDrop('pin', { uri: 'https://example.com/a', text: 'A' }), true);
    assert.deepEqual(JSON.parse(JSON.stringify(delivered)), [[{ type: 'web-tools:drop-button', id: 'pin', uri: 'https://example.com/a', text: 'A' }, 'https://a.test']]);
    window.dispatchEvent(new window.CustomEvent('web-tools:link-drag', { detail: { active: false } }));
  } finally { host.remove(); }
});

// The reception card (questions 1 (B), 2 (A), 3 (A), 6 (B), and the owner's
// 2026-12-15 22:07Z review): a drop on the disc opens it in the floor panel
// about the thing the link names, its referent, not the link. The card's body
// is one link that opens the referent; the other choices are icons on a muted
// provenance line, with no ⋯ menu; the lookup line speaks only when the
// lookup could not answer; putting it away returns the panel to what it showed.
const cardParts = (card) => ({
  primary: card.querySelector('[data-fab-drop-primary]'),
  icons: [...card.querySelectorAll('[data-fab-drop-choices] a')].map(a => a.getAttribute('data-fab-drop-do') || 'link:' + a.getAttribute('href')),
  iconLabels: [...card.querySelectorAll('[data-fab-drop-choices] a')].map(a => a.getAttribute('aria-label')),
  noun: card.querySelector('[data-fab-drop-noun]').textContent,
  title: card.querySelector('[data-fab-drop-title]').textContent,
  lookupShown: card.querySelector('[data-fab-drop-lookup]').style.display !== 'none',
  chips: [...card.querySelectorAll('[data-fab-drop-chips] .badge')].map(b => b.textContent.trim()),
});
const pullReading = { kind: 'pull request', repo: 'mehrlander/web-tools', pr: '12', opens: '/web-tools/app/?app=x',
  where: 'Branch page, mehrlander/web-tools pull request #12', view: 'Branch page' };
test('a drop on the disc opens a card about what the link names, on the floor panel\'s Stage page', async () => {
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="app/index.html"></div>';
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const taken = [];
  window.__app = { takeDropped: async (drop, how) => { taken.push([drop.uri, how]); } };
  const card = () => host.querySelector('[data-fab-floor-drop]');
  try {
    const c = Alpine.$data(host.querySelector('[data-fab-wrap]'));
    c.dropExtras = [{ id: 'pin', label: 'Pin to the board', icon: 'ph-push-pin' }];
    let answer;
    c.receiveDrop({ uri: 'https://github.com/mehrlander/web-tools/pull/12', text: '', reading: pullReading,
      referent: new Promise(r => { answer = r; }) });
    await until(() => !!card());
    assert.equal(c.bottom, 'stage');
    assert.ok(card().closest('[data-fab-floor-page="stage"]'), 'the card leads the Stage page');
    assert.equal(card().getAttribute('data-kind'), 'pull request');
    assert.doesNotMatch(card().textContent, /Pull request link|Web Tools app link|Open here/, 'no talk of the link, and no Open here button');
    assert.equal(card().querySelector('[data-fab-drop-uri]').textContent, 'github.com/mehrlander/web-tools/pull/12', 'the dropped link, quietly');
    assert.equal(card().querySelector('[data-fab-drop-busy]').style.display, '', 'a spinner while the referent is read');
    answer({ noun: 'Pull request', icon: 'ph-git-merge', img: '', title: 'Drop card shows the referent', sub: 'web-tools#12 · claude/x',
      note: '', preview: '', state: { label: 'Merged', tone: 'secondary' }, chips: [] });
    await until(() => cardParts(card()).title === 'Drop card shows the referent');
    let p = cardParts(card());
    assert.equal(p.noun, 'Pull request');
    assert.equal(card().querySelector('[data-fab-drop-state]').textContent, 'Merged');
    await until(() => card().querySelector('[data-fab-drop-busy]').style.display === 'none');
    assert.equal(p.lookupShown, false, 'no lookup for a pull request: the line says nothing');
    assert.equal(p.primary.getAttribute('data-fab-drop-do'), 'go', 'a tap on the card opens it in the app');
    assert.match(p.primary.getAttribute('data-title-tip'), /Branch page/);
    assert.equal(card().querySelector('[data-fab-drop-more], [data-fab-drop-menu], .ph-dots-three'), null, 'no ⋯ menu');
    assert.deepEqual(p.icons, ['stage', 'link:https://github.com/mehrlander/web-tools/pull/12']);
    assert.deepEqual(p.iconLabels, ['Stage', 'Open on GitHub']);
    assert.deepEqual([...card().querySelectorAll('[data-fab-drop-choices] > button[data-fab-drop-do^="page:"]')].map(b => b.getAttribute('data-fab-drop-do')), ['page:pin'], 'a page\'s own button stays beside them');
    card().querySelector('[data-fab-drop-choices] [data-fab-drop-do="stage"]').click();
    await until(() => taken.length === 1);
    assert.deepEqual(taken, [['https://github.com/mehrlander/web-tools/pull/12', 'stage']]);
    assert.equal(c.dropCard, null);
    assert.equal(c.bottom, 'stage', 'the panel stays on the Stage page');

    c.receiveDrop({ uri: 'https://mehrlander.github.io/web-tools/app/?view=docs#look=261215-dl2a00',
      reading: { kind: 'app address', opens: '/web-tools/app/?view=docs#look=261215-dl2a00', where: 'Context view', view: 'Context' },
      referent: { noun: 'Walkthrough', icon: 'ph-footprints', img: '', title: 'Held documentation edits grouped by matter', sub: '4 steps · Opens Context view',
        note: 'Each group opens on its matter\'s why.', preview: '', state: null, chips: [{ icon: 'ph-books', label: 'Context view' }] } });
    await until(() => !!card() && cardParts(card()).noun === 'Walkthrough');
    p = cardParts(card());
    assert.equal(p.title, 'Held documentation edits grouped by matter');
    assert.equal(card().querySelector('[data-fab-drop-note]').textContent, 'Each group opens on its matter\'s why.');
    assert.deepEqual(p.chips, ['Context view']);
    assert.equal(p.primary.getAttribute('data-fab-drop-do'), 'go');
    assert.deepEqual(p.icons, ['stage'], 'a new tab would reach the same address, so only Stage');
    p.primary.click();
    await until(() => taken.length === 2);
    assert.deepEqual(taken[1], ['https://mehrlander.github.io/web-tools/app/?view=docs#look=261215-dl2a00', 'go']);

    c.openFloor('branches');
    await until(() => c.bottomLast === 'calls');
    c.receiveDrop({ uri: 'https://example.com/a/b' });
    await until(() => !!card() && !!cardParts(card()).primary);
    p = cardParts(card());
    assert.equal(p.title, 'example.com', 'with no referent given, the sketch names the page by its host');
    assert.equal(p.primary.getAttribute('href'), 'https://example.com/a/b', 'an outside page opens itself, in a new tab');
    assert.equal(p.primary.getAttribute('target'), '_blank');
    assert.deepEqual(p.icons, ['stage']);
    card().querySelector('[data-fab-drop-close]').click();
    await until(() => !card());
    assert.equal(c.bottom, 'stage', 'putting the card away leaves the Stage page showing');
    assert.equal(taken.length, 2, 'and stages nothing');
  } finally { delete window.__app; host.remove(); }
});

// The card's lookup (the owner, 2026-12-11: "show info about the session right
// there so we can tell if it worked. Or if it matches session format but
// doesn't match a session it could show that"): busy while the app looks,
// then the record drawn as the referent, or one line and claude.ai.
test('the reception card draws a session\'s record, or says it has none yet', async () => {
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="app/index.html"></div>';
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const card = () => host.querySelector('[data-fab-floor-drop]');
  const state = () => Alpine.$data(host.querySelector('[data-fab-wrap]')).dropCard?.lookup?.state;
  try {
    const c = Alpine.$data(host.querySelector('[data-fab-wrap]'));
    let answer;
    c.receiveDrop({ uri: 'https://claude.ai/code/session_01Known', reading: { kind: 'session', opens: 'its deck in Sessions (session_01Known)', where: 'Sessions view, session_01Known', view: 'Sessions' },
      lookup: new Promise(r => { answer = r; }) });
    await until(() => state() === 'pending' && !!card());
    assert.equal(card().querySelector('[data-fab-drop-busy]').style.display, '', 'a running lookup shows as the spinner');
    assert.equal(cardParts(card()).lookupShown, false, 'and not as a line');
    answer({ state: 'found', source: 'the sessions cache', rows: [['Title', 'Search'], ['Record', 'a5dce315'], ['State', 'idle']] });
    await until(() => state() === 'found' && cardParts(card()).title === 'Search');
    assert.equal(card().querySelector('[data-fab-drop-state]').textContent, 'idle');
    assert.match(card().querySelector('[data-fab-drop-sub]').textContent, /a5dce315/);
    let p = cardParts(card());
    assert.equal(p.primary.getAttribute('data-fab-drop-do'), 'go', 'the card opens its deck');
    assert.deepEqual(p.icons, ['stage', 'link:https://claude.ai/code/session_01Known'], 'Stage, and the session on claude.ai');
    c.receiveDrop({ uri: 'https://claude.ai/code/session_01Unknown', reading: { kind: 'session', opens: 'its deck in Sessions (session_01Unknown)', where: 'Sessions view, session_01Unknown', view: 'Sessions' },
      lookup: { state: 'missing', note: 'No published record yet; records appear when a session stops.', link: 'https://claude.ai/code/session_01Unknown', linkLabel: 'Open on claude.ai' } });
    await until(() => state() === 'missing' && cardParts(card()).lookupShown);
    assert.match(card().querySelector('[data-fab-drop-lookup]').textContent, /No published record yet/);
    p = cardParts(card());
    assert.equal(p.primary.getAttribute('href'), 'https://claude.ai/code/session_01Unknown', 'with no record, the card opens the session on claude.ai');
    assert.equal(p.primary.getAttribute('data-fab-drop-do'), null);
    assert.deepEqual(p.icons, ['stage']);
    assert.equal(card().querySelector('[data-fab-drop-state]').textContent, 'No record yet');
    c.receiveDrop({ uri: 'mehrlander/web-tools@claude/x-1', reading: { kind: 'branch', repo: 'mehrlander/web-tools', ref: 'claude/x-1', opens: 'the branch deck (mehrlander/web-tools@claude/x-1)' },
      lookup: { state: 'found', source: 'the activity cache, mehrlander/web-tools', rows: [['Branch', 'claude/x-1']] } });
    await until(() => state() === 'found' && cardParts(card()).primary?.getAttribute('data-fab-drop-do') === 'go');
    assert.deepEqual(cardParts(card()).icons, ['stage', 'link:https://github.com/mehrlander/web-tools/tree/claude/x-1'], 'a branch found in the cache: its deck, and GitHub');
  } finally { host.remove(); }
});

// The launcher comes to the drop (the owner, 2026-12-08): while a link drag is
// in flight and no page zone takes it, the wrapper's transform carries it to
// the viewport's centre, and drops it back when the drag ends or a zone takes
// it. jsdom lays nothing out, so the resting rect is stubbed.
test('a link drag carries the launcher to the centre and back', async () => {
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="app/index.html"></div>';
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const announce = (active, quiet = false) => window.dispatchEvent(new window.CustomEvent('web-tools:link-drag', { detail: { active, quiet } }));
  const wrap = host.querySelector('[data-fab-wrap]');
  const c = Alpine.$data(wrap);
  const W = window.innerWidth, H = window.innerHeight;
  // Resting in the bottom-right corner: a 56px box 24px in from each edge.
  wrap.getBoundingClientRect = () => ({ left: W - 80, top: H - 80, width: 56, height: 56, right: W - 24, bottom: H - 24 });
  const shift = () => wrap.style.transform;
  try {
    const rest = shift(), at0 = [c.x, c.y];
    announce(true);
    await until(() => shift() !== rest);
    assert.equal(shift(), `translate(${c.x + W / 2 - (W - 52)}px,${c.yShown + H / 2 - (H - 52)}px)`, 'centred on the viewport');
    const ear = (k) => host.querySelector(`[data-fab-drop-wheel] [data-fab-drop="${k}"]`);
    const shown = (el) => !!el && el.style.display !== 'none';
    await until(() => ['go', 'open'].every(k => shown(ear(k))));
    assert.deepEqual(['go', 'open'].map(k => shown(ear(k))), [true, true], 'centred, the ears are up before the pointer reaches the launcher');
    assert.match(wrap.className, /transition-transform/);
    assert.match(wrap.className, /motion-reduce:transition-none/, 'reduced motion jumps');
    c.readDropDir();
    assert.deepEqual({ ...c.dropDir }, { x: -1, y: -1 }, 'at the centre the wheel opens up and left');
    announce(true, true);
    await until(() => shift() === rest);
    assert.equal(shift(), rest, 'a page zone that takes the drag sends it home');
    await until(() => !shown(ear('go')));
    assert.ok(!shown(ear('go')), 'and lowers the ears');
    announce(true, false);
    await until(() => shift() !== rest);
    announce(false);
    await until(() => shift() === rest);
    assert.equal(shift(), rest, 'home when the drag ends');
    assert.equal(c.dropShift, null);
    assert.deepEqual([c.x, c.y], at0, 'the resting place itself never moved');
  } finally { host.remove(); }
});

// RECEPTION OFF THE APP (inquiries/drop-reception-ty6mwn.md, question 5 (A)):
// with no window.__app the launcher announces a link drag for itself, from
// this document and from a same-origin frame, and takes a drop on its own
// targets; with an app present it stands aside. The browser run with
// toss-render is node/test/fab-drop-reception.mjs.
const linkDrag = (type, uri) => {
  const e = new window.Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, 'dataTransfer', { value: { types: ['text/uri-list', 'text/plain'], getData: (t) => t === 'text/uri-list' || t === 'text/plain' ? uri : '' } });
  return e;
};
const mountOff = async () => {
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/toss-render.html"></div>';
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  await new Promise(r => setTimeout(r, 5));
  return { host, c: Alpine.$data(host.querySelector('[data-fab-wrap]')), launcher: () => host.querySelector('[role="button"][aria-label]') };
};

test('off the app, a link drag over the page or a same-origin frame lights the launcher', async () => {
  const { host, c, launcher } = await mountOff();
  const frame = doc.createElement('iframe');
  doc.body.appendChild(frame);
  await tick(2);
  try {
    assert.ok(c._recv, 'this launcher receives');
    doc.body.dispatchEvent(linkDrag('dragover', 'https://example.com/a'));
    await tick(2);
    assert.equal(launcher().getAttribute('data-link-drop'), 'lit');
    c._recvEnd(); await tick(2);
    assert.equal(launcher().getAttribute('data-link-drop'), null);
    c._recvFrames(doc);
    const fd = frame.contentWindow.document;
    fd.body.dispatchEvent(linkDrag('dragover', 'https://example.com/b'));
    await tick(2);
    assert.equal(launcher().getAttribute('data-link-drop'), 'lit', 'a drag inside the frame lights the launcher above it');
    const e = linkDrag('drop', 'https://example.com/b');
    fd.body.dispatchEvent(e);
    await tick(2);
    assert.equal(e.defaultPrevented, false, 'a drop on the framed page stays the page\'s');
    assert.equal(launcher().getAttribute('data-link-drop'), null);
  } finally { frame.remove(); host.remove(); await tick(2); }
});

test('off the app, a drop on an ear is taken by the launcher; in the app it stands aside', async () => {
  const { host, c } = await mountOff();
  const went = [];
  c._recvGo = (href) => went.push(href);
  try {
    doc.body.dispatchEvent(linkDrag('dragover', 'https://example.com/a'));
    await until(() => !!host.querySelector('[data-fab-drop-wheel] [data-fab-drop="open"]'));
    const open = host.querySelector('[data-fab-drop-wheel] [data-fab-drop="open"]');
    const drop = linkDrag('drop', 'https://example.com/a');
    open.dispatchEvent(drop);
    assert.equal(drop.defaultPrevented, true);
    await until(() => went.length === 1);
    assert.equal(went[0], 'https://example.com/a', 'Open leaves for the link itself');
    const off = linkDrag('drop', 'https://example.com/a');
    doc.body.dispatchEvent(off);
    assert.equal(off.defaultPrevented, false, 'off the launcher the page keeps its default');
    window.__app = {};
    doc.body.dispatchEvent(linkDrag('dragover', 'https://example.com/a'));
    await tick(2);
    assert.equal(c.linkDrop, false, 'with the app present the launcher announces nothing');
  } finally { delete window.__app; host.remove(); await tick(2); }
});

// THE OPEN FLOOR PANEL IS THE STAGE TARGET: while a link drag is in flight
// it carries data-fab-drop 'stage', so the app's fabDropChoice stages a drop
// there, even a Web Tools link; off the app the launcher takes it itself and
// sends the link to the app to stage (#take=). Its drop face (a border, a
// tint and the label "Stage" over the panel) is lit, and turns 'over' with
// the pointer on the panel (the owner, 2026-12-16: "Should maybe be
// clearer"; 2026-12-17: "the drop zone label there should just be
// 'Stage'"). The face covers the panel's body only, not its header or
// footer (the owner, 2026-12-17: "the reception hover effect should stay
// within the body of the floor panel"). Shut, the panel rises for the drag
// (next test).
test('the open floor panel is a lit Stage target, and off the app sends the drop to be staged', async () => {
  const { host, c } = await mountOff();
  const went = [];
  c._recvGo = (href) => went.push(href);
  const panel = () => host.querySelector('[data-fab-bottom]');
  try {
    doc.body.dispatchEvent(linkDrag('dragover', 'https://example.com/a'));
    await tick(2);
    assert.equal(c.linkDrop, true);
    if (!c.footerOn) assert.equal(panel().getAttribute('data-fab-drop'), null, 'a shut panel with no footer is no target until it rises');
    c._recvEnd(); await tick(2);
    c.openFloor('new');
    await tick(3);
    doc.body.dispatchEvent(linkDrag('dragover', 'https://example.com/a'));
    await tick(2);
    assert.equal(panel().getAttribute('data-fab-drop'), 'stage', 'the open panel is Stage');
    const face = () => host.querySelector('[data-fab-floor-face]');
    await until(() => face().style.display !== 'none');
    assert.equal(face().getAttribute('data-state'), 'lit', 'its drop face shows, available');
    assert.match(face().className, /border-dashed/);
    assert.equal(face().textContent.trim(), 'Stage', 'the face reads Stage');
    assert.match(face().className, /pointer-events-none/, 'the face takes no events: the panel under it does');
    assert.doesNotMatch(face().className, /\binset-0\b/, 'the face is not over the whole panel');
    assert.match(face().className, /\btop-5\.5\b/, 'it starts below the open header');
    assert.match(face().className, /bottom-\[calc\(1\.25rem\+1px\+env\(safe-area-inset-bottom\)\)\]/, 'and ends above the footer');
    assert.equal(c.floorRise, false, 'an open panel does not rise');
    const over = linkDrag('dragover', 'https://example.com/a');
    panel().querySelector('[data-fab-floor-page="new"]').dispatchEvent(over);
    assert.equal(over.defaultPrevented, true, 'the panel accepts the drag, so the browser delivers a drop');
    await until(() => face().getAttribute('data-state') === 'over');
    assert.match(face().className, /border-solid/, 'with the pointer over the panel the face is stronger');
    const away = new window.Event('dragleave', { bubbles: true });
    Object.defineProperty(away, 'relatedTarget', { value: doc.body });
    panel().dispatchEvent(away);
    await until(() => face().getAttribute('data-state') === 'lit');
    panel().querySelector('[data-fab-floor-page="new"]').dispatchEvent(linkDrag('dragover', 'https://example.com/a'));
    const drop = linkDrag('drop', 'https://example.com/a');
    panel().querySelector('[data-fab-floor-page="new"]').dispatchEvent(drop);
    assert.equal(drop.defaultPrevented, true, 'off the app, the launcher takes the drop');
    await until(() => went.length === 1);
    assert.equal(went[0], 'https://mehrlander.github.io/web-tools/app/#take=' + encodeURIComponent('https://example.com/a'), 'staged in the app');
    assert.equal(host.querySelector('[data-fab-floor-drop]'), null, 'no reception card');
    await until(() => panel().getAttribute('data-fab-drop') === null);
    assert.equal(panel().getAttribute('data-fab-drop'), null, 'the drag over, the panel is no target');
  } finally { host.remove(); await tick(2); }
});

// THE SHUT PANEL RISES (the owner, 2026-12-17: "the floor panel itself
// comes up when you drag over, so that we don't need the extra box above it
// when it's closed ... And it would go back down if you didn't drop into
// it"): a link drag reaching the standing footer, or the rise strip where no
// footer stands, raises the panel as the open panel's target, without
// touching the reader's saved state or tab. Off the pointer for 400 ms it
// goes down; a drop in it stages and holds it up for the Stage page.
test('the shut floor panel rises for a link drag, goes down when left, and stages a drop', async () => {
  const { host, c } = await mountOff();
  const went = [];
  c._recvGo = (href) => went.push(href);
  const panel = () => host.querySelector('[data-fab-bottom]');
  const strip = () => host.querySelector('[data-fab-floor-rise]');
  const face = () => host.querySelector('[data-fab-floor-face]');
  const wash = () => host.querySelector('[data-fab-drag-wash]');
  const zone = () => (c.footerOn ? panel() : strip());
  const leave = () => { const e = new window.Event('dragleave', { bubbles: true });
    Object.defineProperty(e, 'relatedTarget', { value: doc.body }); panel().dispatchEvent(e); };
  try {
    assert.equal(host.querySelector('[data-fab-floor-box]'), null, 'no floor box');
    assert.equal(wash().getAttribute('data-state'), null, 'no wash at rest');
    assert.match(wash().className, /opacity-0/);
    c.bottomLast = 'search';
    doc.body.dispatchEvent(linkDrag('dragover', 'https://example.com/b'));
    await tick(2);
    assert.equal(c.linkDrop, true);
    assert.equal(wash().getAttribute('data-state'), 'on', 'the page goes pale');
    assert.match(wash().className, /pointer-events-none/);
    assert.match(wash().className, /bg-base-100\/40/);
    assert.equal(c.floorRise, false, 'a drag elsewhere on the page does not raise the panel');
    if (!c.footerOn) await until(() => strip().style.display !== 'none');
    const enter = linkDrag('dragenter', 'https://example.com/b');
    zone().dispatchEvent(enter);
    assert.equal(enter.defaultPrevented, true, 'the bottom zone accepts the drag');
    await tick(2);
    assert.equal(c.floorRise, true, 'the panel rises');
    assert.equal(c.bottom, '', 'the saved open or shut state is untouched');
    assert.equal(c.bottomLast, 'search', 'and so is the tab');
    assert.equal(panel().getAttribute('data-fab-drop'), 'stage');
    assert.match(panel().className, /translate-y-0/, 'up');
    await until(() => face().style.display !== 'none');
    assert.equal(face().textContent.trim(), 'Stage');
    panel().dispatchEvent(linkDrag('dragover', 'https://example.com/b'));
    await until(() => face().getAttribute('data-state') === 'over');
    leave();
    await tick(2);
    assert.equal(c.floorRise, true, 'not at once: a pointer that comes back in time keeps it up');
    panel().dispatchEvent(linkDrag('dragenter', 'https://example.com/b'));
    await new Promise(r => setTimeout(r, 450));
    assert.equal(c.floorRise, true, 'back in time, it stays');
    leave();
    doc.body.dispatchEvent(linkDrag('dragover', 'https://example.com/b'));
    await until(() => c.floorRise === false, 'the panel to go down', 1500);
    assert.doesNotMatch(panel().className, /translate-y-0/, 'left, it goes down');
    zone().dispatchEvent(linkDrag('dragenter', 'https://example.com/b'));
    await tick(2);
    assert.equal(c.floorRise, true, 'it rises again');
    const drop = linkDrag('drop', 'https://example.com/b');
    panel().querySelector('[data-fab-bottom-head]').parentElement.dispatchEvent(drop);
    assert.equal(drop.defaultPrevented, true, 'off the app, the launcher takes the drop');
    await until(() => went.length === 1);
    assert.equal(went[0], 'https://mehrlander.github.io/web-tools/app/#take=' + encodeURIComponent('https://example.com/b'), 'staged in the app');
    await new Promise(r => setTimeout(r, 200));
    assert.equal(c.floorRise, true, 'a drop in it holds it up for what staged');
    c.openFloor('stage');
    await tick(3);
    assert.equal(c.floorRise, false, 'the Stage page opening releases the hold');
    assert.equal(c.bottom, 'stage');
    assert.equal(wash().getAttribute('data-state'), null, 'the wash goes with the drag');
  } finally { host.remove(); await tick(2); }
});

// THE WHEEL'S KEEP (kits/fab-drop.js, dropKeeps and dropKeep): a box for the disc and
// one for each ear as when lit, and the invisible hit area between the ears
// clipped to their bounding box, so with the ears above the disc it takes
// nothing below the disc (the open floor panel's top, the dock pads).
test('the wheel\'s keep boxes its disc and ears, and the hit area is clipped to them', async () => {
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="app/index.html"></div>';
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const d = Alpine.$data(host.querySelector('[data-fab-wrap]'));
  try {
    d.linkDrop = true;
    d.dropShift = { dx: 0, dy: 0 };
    await tick(2);
    assert.equal(d.dropCentred, true);
    const ks = d.dropKeeps;
    assert.equal(ks.length, 3, 'the disc and two ears');
    assert.deepEqual({ ...ks[0] }, { l: -31, t: -31, r: 31, b: 31 }, 'the disc, 56px grown 10%');
    for (const k of ks.slice(1)) assert.equal(k.r - k.l, 88, 'an ear, 80px grown 10%');
    assert.ok(ks.slice(1).every(k => k.b < 0), 'centred, every ear stands above the disc\'s centre');
    const k = d.dropKeep;
    assert.equal(k.b, 43, 'the keep ends 12px below the lit disc');
    const st = d.dropBackdropStyle;
    const r = -parseInt(st.left, 10);
    assert.equal(st.clipPath, `inset(${r + k.t}px ${r - k.r}px ${r - k.b}px ${r + k.l}px)`);
  } finally { host.remove(); await tick(2); }
});
