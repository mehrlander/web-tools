// app/index.html — wireAppTypeahead, the router that sends a bare printable key
// to a search box.
//
// What is worth pinning here, browser-free, is the ROUTING: which keys the
// router claims, which it leaves alone, which box it picks, and the two
// contracts that join files with nothing else between them. The character's
// journey into the box is layout and default-action behavior and is measured
// in a real browser instead (node/test/app-typeahead.mjs, `npm run
// test:typeahead`), so nothing here asserts about it.
//
// Executed rather than read: makeShell evaluates the shell's inline block and
// records the listeners it registers, which is the only way to fire a keydown
// at a handler the shell otherwise just installs. The harness DOM is extended
// per test with the two things this router reads and the link stub does not
// carry: getElementById and an activeElement that focus() moves.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { makeShell } from './shell.mjs';
import { makeWindow, startAlpine } from './bootstrap.mjs';
import { MAP_FILES } from './map-source.mjs';

// The id the router looks the finder up by, and quick-find's box carries.
const FINDER_ID = 'quick-find-input';

// A finder box the router can find, focus, and write into. `rects` stands in
// for getClientRects().length, which is how the router asks whether an element
// is on screen at all.
function fakeBox({ rects = 1, focusable = true } = {}) {
  const box = {
    value: '', rects, inputs: 0,
    getClientRects(){ return Array(this.rects).fill({}); },
    hasAttribute(){ return false; },
    dispatchEvent(e){ if (e.type === 'input') this.inputs++; return true; },
  };
  box.focus = function (){ if (focusable) box.doc.activeElement = box; };
  return box;
}

// A shell with its typeahead wired, plus the levers each case needs.
function wired({ box = null, viewBoxes = [], sidebarOpen = true, showSidebar = true,
                 dialogOpen = false, deck = 0 } = {}) {
  const win = {};
  const h = makeShell({ win });
  const { shell, doc, fire } = h;
  // Every fake box focuses by writing to the harness document, so each needs
  // to know which one it is in.
  for (const b of [box, ...viewBoxes]) if (b) b.doc = doc;
  doc.activeElement = null;
  doc.getElementById = (id) => (id === FINDER_ID ? box : null);
  doc.querySelector = (sel) => (sel === 'dialog[open]' && dialogOpen ? {} : null);
  doc.querySelectorAll = (sel) => (sel === '[data-find-input]' ? viewBoxes : []);
  if (deck) win.swipeDeck = { stack: Array(deck).fill({}) };
  // Getters on the shell object, so the router's reads answer to the case.
  Object.defineProperty(shell, 'showSidebar', { get: () => showSidebar });
  shell.sidebarOpen = sidebarOpen;
  shell.opened = 0;
  shell.openSidebar = function (){ this.opened++; this.sidebarOpen = true; };
  // Alpine's, and synchronous here: the router's reveal path runs inside it,
  // and the reveal it waits for is faked by the case rather than by a layout.
  shell.$nextTick = (fn) => fn();
  shell.wireAppTypeahead();
  const type = (key, ev = {}) => {
    let prevented = false;
    fire('window', 'keydown', { key, target: null, preventDefault(){ prevented = true; }, ...ev });
    return prevented;
  };
  return { ...h, type, box };
}

test('a bare letter reaches the finder', () => {
  const box = fakeBox();
  const { type, doc } = wired({ box });
  const prevented = type('k');
  assert.equal(doc.activeElement, box, 'focus moves to the finder');
  assert.equal(prevented, false,
    'the default action is left to run, which is what carries the character');
  assert.equal(box.value, '', 'and the router writes nothing itself on this path');
});

test('what the router does not claim', () => {
  // Each of these has a job of its own on a page, and taking it would cost
  // more than the typeahead is worth.
  const cases = [
    ['a modifier combination', 'k', { ctrlKey: true }],
    ['the same with meta', 'k', { metaKey: true }],
    ['the same with alt', 'k', { altKey: true }],
    ['a composition in flight', 'k', { isComposing: true }],
    ['a named key', 'Enter', {}],
    ['a named key', 'Tab', {}],
    ['a named key', 'ArrowDown', {}],
    ['space, which scrolls and activates', ' ', {}],
    ['a key an input already has', 'k', { target: { tagName: 'INPUT' } }],
    ['a key a textarea already has', 'k', { target: { tagName: 'TEXTAREA' } }],
    ['a key a select already has', 'k', { target: { tagName: 'SELECT' } }],
    ['a key a contenteditable already has', 'k', { target: { tagName: 'DIV', isContentEditable: true } }],
  ];
  for (const [why, key, ev] of cases) {
    const box = fakeBox();
    const { type, doc } = wired({ box });
    type(key, ev);
    assert.equal(doc.activeElement, null, `${why} (${key}) is left alone`);
  }
});

test('Ctrl or Cmd+F opens the view\'s filter, and a second press is the browser\'s', () => {
  for (const mod of [{ ctrlKey: true }, { metaKey: true }]) {
    const own = fakeBox();
    const { type, doc } = wired({ box: fakeBox(), viewBoxes: [own] });
    assert.equal(type('f', mod), true, 'the browser\'s find is held back');
    assert.equal(doc.activeElement, own, 'and the view\'s box takes focus');
    assert.equal(type('f', { ...mod, target: { tagName: 'INPUT' } }), false,
      'pressed again in the filter, it is the browser\'s find');
  }
  // With the view's box hoisted, the header's find pill is the filter.
  const pill = fakeBox();
  const h = wired({ box: fakeBox(), viewBoxes: [fakeBox({ rects: 0 })] });
  pill.doc = h.doc;
  h.doc.getElementById = (id) => (id === 'find-pill-box' ? pill : null);
  assert.equal(h.type('F', { ctrlKey: true }), true);
  assert.equal(h.doc.activeElement, pill, 'the pill takes it');
  // No filter on the view: the browser keeps its find.
  const bare = wired({ box: fakeBox(), viewBoxes: [] });
  assert.equal(bare.type('f', { ctrlKey: true }), false);
  assert.equal(bare.doc.activeElement, null);
  // And a shifted or alt combination is someone else's.
  const other = wired({ box: fakeBox(), viewBoxes: [fakeBox()] });
  assert.equal(other.type('f', { ctrlKey: true, shiftKey: true }), false);
});

test('Alt+H opens route history in Traffic unless a modal dialog is open', () => {
  const h = wired({ box: fakeBox() });
  let routed = 0;
  h.shell.goRoutes = () => { routed++; };
  assert.equal(h.type('h', { altKey: true }), true, 'Alt+H is handled');
  assert.equal(routed, 1);
  assert.equal(h.type('H', { altKey: true }), true, 'Alt+H case-insensitive');
  assert.equal(routed, 2);
  assert.equal(h.type('h', { altKey: true, ctrlKey: true }), false, 'Ctrl+Alt+H is ignored');
  assert.equal(routed, 2);
  const modal = wired({ box: fakeBox(), dialogOpen: true });
  let modalRouted = 0;
  modal.shell.goRoutes = () => { modalRouted++; };
  assert.equal(modal.type('h', { altKey: true }), false, 'left alone over an open dialog');
  assert.equal(modalRouted, 0);
});

test('Ctrl+F over a deck goes to the deck find, not to a view box behind it', () => {
  const own = fakeBox();
  const h = wired({ box: fakeBox(), viewBoxes: [own], deck: 1 });
  // No kit loaded: the key is left to the browser, as before.
  assert.equal(h.type('f', { ctrlKey: true }), false);
  assert.equal(h.doc.activeElement, null);
  // With kits/deck-find.js loaded, the router hands it the event and stops.
  const seen = [];
  const withKit = wired({ box: fakeBox(), viewBoxes: [fakeBox()], deck: 1 });
  withKit.win.DeckFind = { key(e){ seen.push(e.key); e.preventDefault(); return true; } };
  assert.equal(withKit.type('f', { metaKey: true }), true);
  assert.deepEqual(seen, ['f']);
  assert.equal(withKit.doc.activeElement, null, 'no view box behind the deck takes focus');
});

test('an overlay that owns the screen takes the key off the router', () => {
  for (const [why, opts] of [['a deck', { deck: 1 }], ['a modal dialog', { dialogOpen: true }]]) {
    const box = fakeBox();
    const { type, doc } = wired({ box, ...opts });
    type('k');
    assert.equal(doc.activeElement, null,
      `${why} is on top, so focus must not move to a box behind it`);
  }
});

test("a view's own search box wins where it is on screen", () => {
  const own = fakeBox();
  const box = fakeBox();
  const { type, doc, shell } = wired({ box, viewBoxes: [own], sidebarOpen: false });
  type('k');
  assert.equal(doc.activeElement, own, 'the view box takes it');
  assert.equal(shell.opened, 0, 'and the sidebar is not opened over the view');
});

test('a view box that is not rendered is skipped for the finder', () => {
  // A filter inside a closed tab still answers the selector. Visibility is the
  // question, not membership.
  const hidden = fakeBox({ rects: 0 });
  const shown = fakeBox();
  const box = fakeBox();
  const { type, doc } = wired({ box, viewBoxes: [hidden, shown] });
  type('k');
  assert.equal(doc.activeElement, shown, 'the first VISIBLE one takes it');
});

test('with no sidebar to open, the key is left where it fell', () => {
  // showSidebar is about content: a signed-out dashboard has no finder to
  // reveal, and seeding a box that stays display:none strands the character
  // with focus still on the body. Measured in the browser 2026-09-04.
  const box = fakeBox({ rects: 0 });
  const { type, doc, shell } = wired({ box, showSidebar: false, sidebarOpen: false });
  type('k');
  assert.equal(doc.activeElement, null);
  assert.equal(box.value, '', 'nothing is seeded into a box that cannot be shown');
  assert.equal(shell.opened, 0, 'and the sidebar is not opened');
});

test('a hidden finder is revealed, and the character is carried by hand', () => {
  const box = fakeBox();
  const { type, doc, shell } = wired({ box, sidebarOpen: false });
  const prevented = type('k');
  assert.equal(shell.opened, 1, 'the sidebar opens');
  assert.equal(doc.activeElement, box, 'and focus lands on the finder');
  assert.equal(prevented, true,
    'the default action has nowhere to go while the box is still hidden');
  assert.equal(box.value, 'k', 'so the router seeds the character itself');
  assert.equal(box.inputs, 1, 'through an input event, so x-model writes it back');
});

test('a reveal that did not take seeds nothing', () => {
  // The character would otherwise sit in a box nobody is looking at, and the
  // next keystroke would append to it.
  const box = fakeBox({ focusable: false });
  const { type, doc } = wired({ box, sidebarOpen: false });
  type('k');
  assert.equal(doc.activeElement, null);
  assert.equal(box.value, '', 'no orphan character');
  assert.equal(box.inputs, 0);
});

test('the id the router names is the id the finder carries', async () => {
  // The only thing joining these two files. quick-find registers no key of its
  // own since the router took `/` over, so a rename here fails silently in the
  // app: the box is simply never found.
  // The router's side is the cases above, whose fake document answers this id alone.
  const { window } = makeWindow({ html: '<!doctype html><html><body><div x-data="quickFind()"></div></body></html>' });
  window.document.querySelector('body');   // jsdom adds key listeners of its own at the first query
  const heard = [];
  for (const target of [window, window.document]) {
    const add = target.addEventListener;
    target.addEventListener = function (type, ...rest) { heard.push(type); return add.call(this, type, ...rest); };
  }
  await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpineComponents/quick-find.js']);
  assert.equal(window.document.getElementById(FINDER_ID)?.getAttribute('x-ref'), 'box');
  assert.ok(!heard.includes('keydown'), 'one owner: quick-find must not register a key listener beside the router');
});

// Which boxes wear data-find-input, held BOTH ways: a declared box that lost its
// attribute fails, and an undeclared file that grew one fails too. The second
// direction is the one worth having. The attribute is for a VIEW's own primary
// search, over the content that view is showing, and only one view is on screen
// at a time, which is what makes "first visible wins" safe. A box inside
// something that OVERLAYS a view breaks that: the fab drawer's debug console
// carries a filter, and marking it would put two boxes on screen with DOM order
// picking between them. So a new declaration has to be argued here first.
//
// THE ESTATE DECLARES TWO, and the argument is the tab strip rather than the
// view. Its Sessions and Chats panes are siblings under one `tab` variable and
// each renders with `hidden` when it is not the open tab, so a hidden pane's
// box has no client rects and the router's "first visible" never sees both.
// That is the same property the one-view-at-a-time rule rests on, one level
// down; it is NOT the overlay case, where both boxes are laid out at once.
const DECLARED = [
  ['lib/alpineComponents/gallery.js', 'the Pages filter', 1],
  ['lib/alpineComponents/project-view.js', 'the project Docs path filter', 1],
  ['lib/alpineComponents/estate.js', "the Activity query, one box above the pane pills", 1],
  // Overview, Distribution, Docs Inventory, Skills, Agents and Peeves are
  // sibling mapTab sections. x-show leaves only the selected section with client
  // rects, so the router still sees exactly one visible primary finder at a time.
  // 7 to 8 on 2026-10-12: the Overview, the Map's front door, finds an address.
  // 8 to 10 on 2026-10-19: Watch's Public and Names, siblings like the rest.
  // 10 to 12 on 2026-10-21: Policy and Data, siblings too, so the header's
  // find pill can drive every Map tab that has a filter.
  // 12 to 13 on 2026-10-23: Overview's Icons. 13 to 14 the same day: Data's
  // Primitives, beside CSVs, which kept its box when it moved under Data.
  // 13 to 14 on 2026-10-29: Data's Attributes, which finds files by path.
  // 15 to 16 on 2026-12-01: Harness's Tools, which finds tools and limits by name or text.
  // 16 to 17 on 2026-12-02: Comments' document lookup, the one Map tab whose
  // box was unmarked, so Ctrl+F there fell through to the browser's find.
  // 16 to 17 on 2026-12-22: Diagrams, which finds a diagram by name, gloss or place.
  // 18 to 19 on 2026-12-25: Kits, which finds a kit by name, namespace or gloss.
  // 19 to 20 on 2027-01-01: Standards, which finds one by name, meaning or part.
  ['lib/alpineComponents/connections-map.js', "the Map's Connections search", 1],
  [MAP_FILES, "the Map's Overview, Icons, Projects, Research, Distribution, Policy, Glossary, Tables, Attributes, Skills, Tools, Agents, Peeves, Public, Emails, Comments, Types, Kits, Diagrams and Standards searches", 20],
  ['lib/alpineComponents/config.js', "the Config view's key filter", 1],
  ['lib/alpineComponents/public-browse.js', 'the public browser file filter', 1],
  ['lib/alpineComponents/inquiries.js', "the Inquiries view's record filter", 1],
  ['lib/alpineComponents/research.js', "the Research pane's entry filter", 1],
  // 2026-12-02: the Sessions program's session search. Only that program's
  // page draws it, and a program page is one view, so it is never laid out
  // beside another view's box.
  ['lib/kits/program-search.js', "the Sessions program's session search", 1],
];

test('every declared view search box carries the attribute', () => {
  for (const [rel, what, n] of DECLARED) {
    const src = [rel].flat().map(f => readFileSync(path.join(repoRoot, f), 'utf8')).join('\n');
    const found = (src.match(/<input\b[^>]*\bdata-find-input\b/g) || []).length;
    assert.equal(found, n, `${rel} should declare ${n} (${what}), found ${found}`);
  }
});

test('and nothing else does', () => {
  // Undeclared is the failing direction on purpose: a filter inside an overlay
  // would work in a test of its own and be wrong on screen.
  const roots = ['app', 'lib'];
  const hits = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== 'node_modules') walk(full); continue; }
      if (!/\.(js|html)$/.test(e.name)) continue;
      // The ATTRIBUTE on an input, not the name: the router's own source and
      // comments say `data-find-input` several times and declare nothing.
      if (/<input\b[^>]*\bdata-find-input\b/.test(readFileSync(full, 'utf8')))
        hits.push(path.relative(repoRoot, full).split(path.sep).join('/'));
    }
  };
  roots.forEach(r => walk(path.join(repoRoot, r)));
  assert.deepEqual(hits.filter(h => !DECLARED.some(d => d[0].includes(h))).sort(), [],
    'a file grew data-find-input without being declared above; read the rule there first');
});
