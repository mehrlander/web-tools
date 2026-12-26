// The estate keeps its parts in files of their own, opened as they are wanted
// (lib/alpineComponents/estate.js, ESTATE_PARTS; window.viewParts opens them).
//
// estate.js is what several views read: the caches, the rows made of them, the filters
// and the addresses. holdParts (part-facts.mjs) keeps it one and keeps the parts
// reachable, and the case after it keeps a pane's markup, a panel and a deck in a part.
// The rest start an estate with none of the files in: each opens when it is wanted, once;
// a late one answers the last tap and no hover the pointer has left, and one that does
// not load says so and opens next time.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { deckGeometry, makeWindow, mount, repoRoot, runLib, startAlpine, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { holdParts } from './part-facts.mjs';
import { ESTATE, ESTATE_PARTS } from './estate-source.mjs';

holdParts(test, { component: ESTATE, table: ESTATE_PARTS,
  kits: readdirSync(path.join(repoRoot, 'lib/kits')).filter((f) => /^estate-.*\.js$/.test(f) && f !== 'estate-search.js').map((f) => 'lib/kits/' + f),
  loads: ['kits/panel-tip.js', 'kits/title-tip.js', 'kits/state-files.js', 'kits/session-record.js', 'kits/swipe-deck.js', 'kits/chat-render.js', 'kits/session-render.js', 'kits/session-export.js', 'kits/notes.js'],
  uncalled: ['hoverSessionTopicCard', 'scopedSessions', 'sessionTopicHopPaths', 'sessionTopicDataBarStyle', 'filesTitle'] });

test('a pane, a panel and a deck are drawn by a part, not by estate.js', () => {
  const src = readFileSync(path.join(repoRoot, ESTATE), 'utf8').replace(/^const ESTATE_PARTS = \{[^]*?\n\};/m, '').replace(/^\s*\/\/.*$/gm, '').replace(/<!--[^]*?-->/g, '');
  assert.doesNotMatch(src, /swipeDeck\.open|linkedSwiper\.|new window\.Tabulator| data-part="(?:item|list)"|class="fixed /,
    'a new pane or panel of the estate gets a file of its own: add it to ESTATE_PARTS (estate.js) and give it a seat');
});

test('the app ships the component a slide of an open row mounts', () => {
  const app = readFileSync(path.join(repoRoot, 'dist/app.js'), 'utf8');
  // own way: which files the build holds, read off the build
  for (const f of ['branch-brief', 'session-brief']) assert.ok(app.includes(`"alpineComponents/${f}.js"`),
    `dist/app.js holds no ${f}.js: build-app.mjs finds a component by its name in an x-data, so SLIDES (estate-decks.js) writes each out`);
});

// ── An estate that starts with none of them ──────────────────────────────────
const { window, problems } = makeWindow({ html: '<!doctype html><html><body></body></html>', width: 1280 });
const doc = window.document;
deckGeometry(window);
window.TOKEN = 'tkn';
window.GH = fakeGH({ answers: { '/user/repos': [], commits: [] } }).GH;
const asked = [], said = [], noted = [];
const here = async (p) => { runLib(window, 'lib/' + p); };
let load = here;
window.gh = { load: (p, o) => { asked.push([p, o]); return /^kits\/(estate-(?!search)|swipe-deck|subject-channel|linked-swiper|drag-splitter)/.test(p) ? load(p) : Promise.resolve(); } };
window.__note = (e, at) => noted.push([at.where, at.why]);
window.__app = { REGISTRY_REPO: 'me/registry', DEFAULT_REPO: 'me/tools', quickLinks: [], hasToken: () => true, _authState: 'auth', view: 'inquiries', finePointer: true, HOVER_OPEN_MS: 5, HOVER_CLOSE_MS: 5,
  refreshConfigCache() {}, refreshActivity() {}, refreshSessions() {}, loadRouteJoin: async () => {}, anchorMenu: (ev) => { const el = ev?.nodeType === 1 ? ev : ev?.currentTarget; return el ? { x: 1, y: 1, el } : null; },
  menuStyle: (at) => (at ? 'left:1px' : 'left:-9999px'), goActivity() { this.view = 'branches'; } };
doc.addEventListener('alpine:init', () => { window.__app = window.Alpine.reactive(window.__app); });
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/kits/closing-state.js', 'lib/kits/repo-sessions-cache.js', 'lib/kits/branch-status.js', 'lib/kits/write-kinds.js', 'lib/kits/surface.js', ESTATE]);
Alpine.data('branchBrief', (o) => ({ o, init() { this.$el.textContent = o.branch; } }));
Alpine.store('toast', (icon, text) => { said.push(text); });
const partsAsked = () => asked.map(([p]) => p).filter((p) => /kits\/estate-/.test(p)).map((p) => /estate-([\w-]+)/.exec(p)[1]);
const at = new Date(Date.now() - 7200e3).toISOString();
const branch = (name) => ({ name, date: at, subject: 'work on ' + name, group: 'active', sha: name, aheadBy: 1, behindBy: 1, files: { changed: 1, added: 0 } });
const button = (el, has, n = 0) => [...el.querySelectorAll('button')].filter((b) => (b.getAttribute('@click.stop') || b.getAttribute('@click') || '').includes(has))[n];
// The estate mounted on `view`, over two branches, with no part's file in the window
// yet and `loader` to bring one.
const bench = async (t, view, loader = here) => {
  for (const p of Object.values(ESTATE_PARTS)) delete window[p.ns];
  window.__app.view = 'inquiries';
  load = loader; asked.length = said.length = noted.length = 0;
  const m = await mount(window, 'estate()'), d = m.data;
  t.after(() => { load = here; d.decks.branches?.drop(); m.done(); });
  await until(() => d.authed, 'the estate to load');
  d._loaded = { activity: true, sessions: true, notes: true };
  d.activity = { 'me/tools': { defaultBranch: 'main', scan: { branches: [branch('claude/one'), branch('claude/two')] }, recentCommits: [] } };
  if (view) window.__app.view = view;
  return { ...m, d };
};
const held = () => { let arrive; const wait = new Promise((r) => { arrive = r; }); return { arrive, only: (re) => async (p) => { if (re.test(p)) await wait; return here(p); } }; };
const cards = (el) => el.querySelectorAll('[x-ref="branchCards"] [data-part="item"]').length;

test('a view with none of its panes open asks for no part, and Branches for its own alone', async (t) => {
  const b = await bench(t);
  // own way: that nothing is asked for
  await tick(4);
  assert.deepEqual(partsAsked(), []);
  window.__app.view = 'branches';
  await until(() => cards(b.el) === 2, 'the branches');
  assert.deepEqual(partsAsked().sort(), ['branch-row', 'branches']);
  b.d.branchTab = 'table';
  await until(() => partsAsked().includes('table'), 'the Table');
  b.d.branchTab = 'cards'; window.__app.view = 'writes';
  await until(() => partsAsked().includes('writes'), 'Writes');
  window.__app.view = 'branches';
  await until(() => b.d.tab === 'branches' && cards(b.el) === 2, 'the branches again');
  assert.equal(partsAsked().length, 4, 'and none is asked for twice');
  assert.deepEqual(problems, []);
});

test('a tap opens the card under what was tapped, and of two taps while it is on its way the later one', async (t) => {
  const h = held(), b = await bench(t, 'branches', h.only(/estate-card/));
  await until(() => cards(b.el) === 2, 'the branches');
  button(b.el, "openRowCard(row, 'behind'").click(); button(b.el, "openRowCard(row, 'behind'", 1).click();
  await until(() => partsAsked().includes('card'), 'the card to be asked for');
  assert.equal(b.d.rowCard, undefined, 'nothing is open yet');
  h.arrive();
  await until(() => b.d.rowCard, 'the card');
  assert.equal(b.d.rowCard.name, 'claude/two');
  assert.equal(Alpine.raw(b.d.rowCardAt.el), button(b.el, "openRowCard(row, 'behind'", 1));
  await until(() => b.el.querySelector('[x-ref="rowCardBox"]')?.textContent.includes('behind'), 'what it says');
  button(b.el, "openRowCard(row, 'behind'", 1).click();
  assert.equal(b.d.rowCard, null, 'and the same tap puts it away');
});

test('a hover the pointer has left by the time the card is there opens nothing', async (t) => {
  const h = held(), b = await bench(t, 'branches', h.only(/estate-card/));
  await until(() => cards(b.el) === 2, 'the branches');
  const on = (type) => button(b.el, "openRowCard(row, 'behind'").dispatchEvent(new window.MouseEvent(type));
  on('mouseenter'); on('mouseleave'); h.arrive();
  await until(() => window.EstateCard && b.d.rowCard === null, 'the card part');
  // own way: that nothing opens, over the hover's own five milliseconds
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(b.d.rowCard, null);
  on('mouseenter');
  await until(() => b.d.rowCard, 'the next hover');
  on('mouseleave');
  await until(() => !b.d.rowCard, 'the card to go');
});

test('of two branches opened while the deck is on its way, one deck opens, on the last; and one closed opens none', async (t) => {
  const h = held(), b = await bench(t, 'sessions', h.only(/estate-decks/)), [one, two] = [{ repo: 'me/tools', name: 'claude/one' }, { repo: 'me/tools', name: 'claude/two' }];
  b.d.openBranchDetail(one); b.d.openBranchDetail(two);
  await until(() => partsAsked().includes('decks'), 'the decks');
  assert.equal(b.d.decks.branches, null); assert.equal(b.d.itemRow('branches').name, 'claude/two', 'the address has it already');
  h.arrive();
  await until(() => b.d.decks.branches && doc.body.textContent.includes('claude/two'), 'the deck');
  assert.equal(window.swipeDeck.top() && doc.querySelectorAll('[data-swipe-deck], .swipe-deck').length <= 1, true);
  assert.equal(b.d.itemRow('branches').name, 'claude/two');
  b.d.closeItem('branches');
  const g = held(), c = await bench(t, 'sessions', g.only(/estate-decks/));
  c.d.openBranchDetail(one); c.d.closeItem('branches'); g.arrive();
  await until(() => window.EstateDecks, 'the decks again');
  // own way: that no deck opens
  await tick(4);
  assert.equal(c.d.decks.branches, null);
});

test('a branch an address names opens beside its list, though the list and the strip come after it', async (t) => {
  const h = held(), b = await bench(t, 'branches', h.only(/estate-(branches|decks)/));
  b.d.openBranchDetail({ repo: 'me/tools', name: 'claude/two' });
  await until(() => partsAsked().includes('decks') && partsAsked().includes('branches'), 'both to be asked for');
  h.arrive();
  await until(() => b.d.strips.branches?.swiper, 'the strip');
  assert.equal(b.d.decks.branches, null, 'and not the full view');
  await until(() => b.d.$refs.branchesStripCard.querySelector('[x-data^="branchBrief"]'), 'the branch in it');
  b.d.closeItem('branches');
  assert.equal(b.d.strips.branches, null);
});

test('a pane whose file did not load says why where the pane would be, and Try again draws it', async (t) => {
  let fail = true;
  const b = await bench(t, 'branches', async (p) => { if (/estate-branches/.test(p) && fail) throw new Error('offline'); return here(p); });
  const line = () => [...b.el.querySelectorAll('[data-part-error]')].find((e) => e.style.display !== 'none');
  await until(line, 'the line');
  assert.match(line().textContent, /The Branches list did not load: offline/);
  assert.deepEqual(said, ['The Branches list did not load: offline']);
  assert.deepEqual(noted, [['alpineComponents/estate.js', 'The Branches list did not load']]);
  fail = false;
  line().querySelector('button').click();
  await until(() => cards(b.el) === 2, 'the branches');
  await until(() => !line(), 'the line to go');
  assert.ok(asked.filter(([p]) => /estate-/.test(p)).every(([, o]) => o?.retry), 'the loader is told it is another try');
});
