// What the Map gives every tab (lib/alpineComponents/map.js, "What the Map
// gives a tab"): one read, one list beside its cards, one panel. Each case is
// about the piece, through a tab that uses it, so a tab needs none of its own.

import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeClock, readerSees, readerSettles, runLib, tick, until } from './bootstrap.mjs';
import { committed, HUB, mapPage, REGISTRY } from './map-page.mjs';

const GLOSS = committed('docs/glossary/terms.csv', 'docs/glossary/senses.csv', 'docs/glossary/stats.csv');
const { window, gh, notes, refused, open } = await mapPage({ answers: { '': r => ({ full_name: r.repo, private: false }) } });
const { document } = window;

test('a read that fails is said on the tab and noted, and the next visit reads again', async () => {
  const m = await open('glossary', { files: { ...GLOSS, [HUB + ':docs/glossary/senses.csv']: 500 } });
  await until(() => m.part.glossErr, 'the failure');
  assert.equal(m.part.glossErr, 'Glossary load failed: GitHub had a fault of its own (500)');
  await until(() => /Glossary load failed/.test(m.sees()), 'the reader to see it');
  assert.equal(m.part.glossLoading, false);
  assert.ok(notes.includes('Glossary did not load'), notes.join());
  Object.assign(gh.files, GLOSS);
  await m.frame.loadTab('glossary');
  assert.equal(m.part.glossErr, '');
  assert.ok(m.part.glossary.terms.length > 5);
  const reads = gh.reads.length;
  await m.frame.loadTab('glossary');
  assert.equal(gh.reads.length, reads, 'a tab that holds its rows asks for nothing');
  m.done();
});

test('a failure to read one repository is said once, and goes when another reads', async () => {
  const tree = { tree: [{ type: 'blob', path: 'a.js' }] }, HOME = 'mehrlander/home';
  gh.answers['git/trees/*'] = (r) => r.repo === HOME ? 500 : tree;
  const m = await open('attributes', { host: '' });
  await until(() => m.part.attrData, 'the hub');
  const line = () => readerSees(m.el.querySelector('[data-map-left-out]'));
  m.part.selectAttrRepo(HOME);
  await until(() => /home load failed/.test(m.sees()), 'the failure');
  await tick(2);
  assert.equal(line(), '', 'the tab says it itself');
  m.frame.goesWithout('attributes', '.gitattributes of ' + HOME + ' did not load', 'a fault', 'attrErr');
  await until(line, 'the line above the tab');
  m.part.selectAttrRepo(HUB);
  await until(() => m.part.attrData && line() === '', 'the line gone');
  delete gh.answers['git/trees/*'];
  m.done();
});

test('two askers share one read, and one forgotten on its way lands nothing', async () => {
  const m = await open('glossary', { files: GLOSS });
  await until(() => m.part.glossary, 'the terms');
  const held = [], read = () => new Promise(done => held.push(done));
  m.part.readAgain('glossary', 'gloss');
  const [a, b] = [1, 2].map(() => m.part.readOnce('glossary', 'gloss', 'Glossary', read));
  assert.equal(held.length, 1);
  m.part.readAgain('glossary', 'gloss');
  const c = m.part.readOnce('glossary', 'gloss', 'Glossary', read);
  held[1]({ terms: [], said: 'new' }); await c;
  held[0]({ terms: [], said: 'old' }); await Promise.all([a, b]);
  assert.equal(m.part.glossary.said, 'new', 'the answer to the read that was dropped does not land');
  m.done();
});

test('the newest pick is drawn, whichever answer comes last, and one already read is kept', async () => {
  const m = await open('glossary', { files: GLOSS });
  await until(() => m.part.glossary, 'the terms');
  const held = {}, pick = key => m.part.readPick('glossary', 'gloss', 'Glossary', key, () => new Promise((yes, no) => { held[key] = { yes, no }; }));
  const said = () => m.part.glossary.said;
  const first = pick('a'), second = pick('b');
  held.b.yes({ terms: [], said: 'b' }); await second;
  held.a.yes({ terms: [], said: 'a' }); await first;
  assert.equal(said(), 'b');
  assert.equal(m.part.glossLoading, false);
  delete held.a;
  await pick('a');
  assert.equal(said(), 'a');
  assert.equal(held.a, undefined, 'its read was kept');
  const failed = pick('c');
  held.c.no(Object.assign(new Error('x'), { status: 500 })); await failed;
  assert.match(m.part.glossErr, /Glossary load failed: GitHub had a fault/);
  m.done();
});

test('a pointer opens a panel and takes it away with it; a press keeps it until it is pressed away', async t => {
  const matches = window.matchMedia;
  window.matchMedia = q => ({ matches: /hover|pointer/.test(q), addEventListener() {}, removeEventListener() {} });
  const m = await open('icons', { host: '', files: committed('docs/icon-families.csv') });
  const { part } = m, sym = { name: 'x' }, other = { name: 'y' };
  const button = document.createElement('button');
  m.el.append(button);
  // jsdom stops its frames with the real clearInterval, so none may be waiting
  // when the clock is taken over: that one would keep the process alive.
  for (let i = 0; i < 3; i++) await new Promise(r => requestAnimationFrame(r));
  const clock = fakeClock(t, window);
  try {
    part.tipHover('iconTip', { f: {}, m: sym }, button);
    await clock.advance(150); await tick(2);
    assert.equal(part.iconTip?.pinned, false);
    part.tipLeave('iconTip'); part.tipStay('iconTip');
    await clock.advance(300);
    assert.ok(part.iconTip, 'the pointer reached the panel in time');
    part.tipLeave('iconTip');
    await clock.advance(300);
    assert.equal(part.iconTip, null);
    await part.tipToggle('iconTip', { f: {}, m: sym }, button); await tick(1);
    assert.equal(part.iconTip.pinned, true);
    part.tipLeave('iconTip'); await clock.advance(300);
    assert.ok(part.iconTip, 'a pinned panel outlives the pointer');
    part.tipHover('iconTip', { f: {}, m: other }, button); await clock.advance(300);
    assert.equal(part.iconTip.pinned, true, 'and a pointer over another does not take its place');
    part.tipClose('iconTip', true);
    assert.equal(part.iconTip, null);
    assert.equal(document.activeElement, button, 'focus goes back to what opened it');
  } finally { window.matchMedia = matches; m.done(); }
});

test('a panel does not open for a tab the reader has left', async () => {
  const m = await open('icons', { host: '', files: committed('docs/icon-families.csv') });
  const button = document.createElement('button');
  m.el.append(button);
  m.part.TIPS.iconTip.tabs.splice(0, 9, 'elsewhere');
  await m.part.tipShow('iconTip', { f: {}, m: { name: 'x' } }, button);
  assert.equal(m.part.iconTip, null);
  m.done();
});

const PEEVES = committed('skills/peeves/peeves.csv');
const cards = m => m.el.querySelector('[data-map-part="peeves"] [data-part="detail"]');
test('a tapped row, a card stepped to and the cards full screen hold one pick', async () => {
  const m = await open('peeves', { host: '', files: PEEVES });
  const rows = await until(() => { const r = m.part.peeveRows; return r.length > 3 && r; }, 'the peeves');
  await until(() => m.part.peeveSel && cards(m).textContent.includes(rows[0].name), 'the first card');
  m.el.querySelector(`[data-row="${rows[2].id}"]`).click();
  await tick(2);
  assert.equal(m.part.peeveSel, rows[2].id);
  assert.ok(cards(m).textContent.includes(rows[2].name));
  const opened = [], was = window.swipeDeck.open;
  window.swipeDeck.open = o => { const d = { o, went: [], close: () => o.onClose(), drop() {}, deck: { go: i => d.went.push(i) } }; opened.push(d); return d; };
  try {
    m.el.querySelector('[data-swipe-cards]').click();
    await until(() => opened.length, 'the deck');
    assert.equal(opened[0].o.start, 2, 'full screen opens at the pick');
    opened[0].o.onSlide(1);
    assert.equal(m.part.peeveSel, rows[1].id, 'a slide moves the list');
    assert.deepEqual(opened[0].went, [], 'and does not come back to the deck as a pick');
  } finally { window.swipeDeck.open = was; m.done(); }
});

test('FAB\'s cards full screen name their signal, and a slide moves the list', async () => {
  const opened = [], was = window.swipeDeck.open;
  window.swipeDeck.open = o => { opened.push(o); return { o, close: () => o.onClose(), drop() {}, deck: { go() {} } }; };
  const fab = await open('fab', { host: '', files: committed('docs/fab-signals.csv') });
  try {
    const rows = await until(() => fab.part.fabSel && fab.part.fabRows, 'the signals');
    fab.el.querySelector('[data-map-part="showing"] [data-swipe-cards]').click();
    await until(() => opened.length, 'the deck');
    opened[0].onSlide(1);
    assert.equal(fab.part.fabSel, rows[1].id);
    const slide = document.createElement('div');
    opened[0].render(1, slide);
    assert.equal(slide.querySelector('h2').textContent, rows[1].title);
  } finally { window.swipeDeck.open = was; fab.done(); }
});

test('Emails\' card follows the domain tapped in its list', async () => {
  const rows = [['a@one.org', 3], ['b@two.org', 4]].map(([text, line]) => ({ text, domain: text.split('@')[1], path: 'a.md', line }));
  const m = await open('names', { host: '', token: true, files: { ...committed('docs/machines.csv'), [REGISTRY + ':data/design/triggers.csv']: 'id,machine,path\n',
    [REGISTRY + ':state/watch.json']: { marks: [], sources: {}, public: { repo: HUB, files: [] }, names: { home: rows } } } });
  const list = await until(() => m.part.namesSel && m.part.namesDomains, 'the domains');
  m.el.querySelector(`[data-row="${list[1].domain}"]`).click();
  await tick(2);
  assert.equal(m.part.namesSel, list[1].domain);
  await until(() => m.el.querySelector('[data-names-root] [data-part="detail"]').textContent.includes(list[1].addrs[0].text), 'its card');
  m.done();
});

test('a repository pressed in Routes opens its panel, and a second press shuts it', async () => {
  const m = await open('reach', { host: '', files: { ...committed('docs/portable.csv', 'docs/outposts.csv'), [HUB + ':.web-tools.json']: { note: 'The hub itself' } } });
  const hub = await until(() => m.el.querySelector('[data-reach-hub]'), 'the hub\'s box');
  const panel = m.el.querySelector('[role="dialog"][x-ref="reachTipPanel"]');
  hub.click();
  await until(() => /The hub itself/.test(readerSees(panel)), 'its note in the panel');
  assert.match(readerSees(panel), /source[\s\S]*\/plugin install[\s\S]*\d+ shipped/, 'its verdict, its install line and its counts');
  assert.equal(hub.getAttribute('aria-expanded'), 'true');
  hub.click();
  await until(() => m.part.reachTip === null, 'the panel shut');
  assert.equal(hub.getAttribute('aria-expanded'), 'false');
  m.done();
});

test('where the cards\' kit does not load, the column beside the list says so', async () => {
  const kit = window.linkedSwiper;
  delete window.linkedSwiper;
  refused.add('kits/linked-swiper.js');
  const m = await open('peeves', { host: '', files: PEEVES });
  try {
    await until(() => /The cards could not be drawn: GitHub had a fault/.test(cards(m)?.textContent), 'the word in the column');
    assert.ok(notes.includes('A list\'s cards are left out'), notes.join());
  } finally { refused.clear(); window.linkedSwiper = kit; m.done(); }
});

test('a row tapped before the cards\' kit is in is the one picked once it is', async () => {
  const kit = window.linkedSwiper, load = window.gh.load;
  delete window.linkedSwiper;
  let arrive;
  const wait = new Promise((r) => { arrive = r; });
  window.gh.load = async (k, ...a) => { if (k !== 'kits/linked-swiper.js') return load.call(window.gh, k, ...a); await wait; window.linkedSwiper = kit; };
  const m = await open('peeves', { host: '', files: PEEVES }), rows = () => [...m.el.querySelectorAll('[data-part="list"] [data-row]')];
  try {
    await until(() => rows().length > 1, 'two rows');
    await readerSettles(m.el, { quiet: 60 });
    const key = rows()[1].dataset.row;
    rows()[1].click();
    arrive();
    await until(() => cards(m)?.textContent.trim(), 'the cards');
    assert.equal(rows().find((r) => r.getAttribute('aria-selected') === 'true')?.dataset.row, key);
  } finally { window.linkedSwiper = kit; window.gh.load = load; m.done(); }
});

// ── The file reader (lib/kits/map-deck.js) ─────────────────────────────────
const HOME = 'mehrlander/home', page = (name) => '# ' + name + '\n\nSee [the folder](sub/) and [the next](two.md).\n';
const READER = { 'docs/one.md': page('One'), 'docs/two.md': page('Two'), 'docs/three.md': page('Three'), 'docs/sub/x.md': '# X' };
const reader = async () => {
  window.marked ??= (await import('marked')).marked;
  window.DOMPurify ??= (await import('dompurify')).default(window);
  runLib(window, 'lib/kits/doc-kinds.js', 'lib/kits/md-doc.js');
  const files = Object.fromEntries(Object.entries(READER).flatMap(([p, t]) => [[HUB + ':' + p, t], [HOME + ':' + p, t]]));
  const m = await open('icons', { host: '', files: { ...committed('docs/icon-families.csv'), ...files } });
  const heads = () => [...document.querySelectorAll('.sd-header')].map(h => h.textContent.trim());
  const show = (paths, start, key) => m.frame.openFileDeck(paths.map(path => ({ path })), start, { icon: 'ph-file', key, label: f => ({ title: f.path.split('/').pop() }) });
  const close = async () => { m.frame._deck?.close(); await until(() => !heads().length, 'the deck to close'); m.done(); };
  return { m, heads, show, close };
};

test('a second list opened over a docked deck takes its place, and one tap of Back leaves', async () => {
  const { m, heads, show } = await reader();
  await show(['docs/one.md', 'docs/two.md'], 0, 'a');
  await show(['docs/three.md'], 0, 'b');
  assert.equal(heads().length, 1);
  assert.match(heads()[0], /three\.md/);
  assert.equal(m.frame._deckKey, 'b');
  window.history.back();
  await until(() => !heads().length, 'the deck to close');
  assert.equal(m.frame._deck, null);
  m.done();
});

test('a tapped row opens its own file though the open deck holds the list as it was before a filter', async () => {
  const { m, show, close } = await reader();
  await show(['docs/one.md', 'docs/two.md', 'docs/three.md'], 0, 'a');
  const deck = m.frame._deck;
  await show(['docs/three.md'], 0, 'a');
  assert.equal(m.frame.deckPath(), 'docs/three.md');
  assert.equal(m.frame._deck, deck, 'at its own slide of the deck already open');
  await close();
  const { m: n, show: again, close: shut } = await reader();
  await again(['docs/one.md'], 0, 'a');
  await again(['docs/two.md', 'docs/three.md'], 1, 'a');
  await until(() => n.frame.deckPath() === 'docs/three.md', 'the file, in a deck opened anew where the one before did not hold it');
  await shut();
});

test('a document of any repository links its own files and folders, and copies its own address', async () => {
  const { m, show, close } = await reader();
  // GitHub lists folders beside the files.
  gh.answers['git/trees/**'] = { tree: [...Object.keys(READER).map(path => ({ path, type: 'blob' })), { path: 'docs', type: 'tree' }, { path: 'docs/sub', type: 'tree' }] };
  for (const [name, repo] of [['docs/one.md', HUB], [HUB + '@main:docs/one.md', HUB], [HOME + '@main:docs/one.md', HOME]]) {
    await show([name], 0, name);
    const links = await until(() => { const a = [...(m.frame.deckBox()?.querySelectorAll('a[href]') || [])]; return a.some(x => /github/.test(x.href)) && a; }, 'the links of ' + name);
    const to = links.map(a => a.getAttribute('href')).filter(h => /docs\//.test(h));
    assert.deepEqual(to, ['docs/sub', 'docs/two.md'].map(p => 'https://github.com/' + repo + '/blob/main/' + p), name);
    assert.deepEqual([m.frame.docDeckAddr(name).path, m.frame.docDeckAddr(name).url], ['docs/one.md', 'https://github.com/' + repo + '/blob/main/docs/one.md']);
  }
  delete gh.answers['git/trees/**'];
  await close();
});

test('a tree that did not read leaves the links as written, is noted, and is asked for by the next slide', async () => {
  const { m, close } = await reader();
  gh.answers['git/trees/**'] = 500;
  const src = { repo: 'mehrlander/other', ref: 'main' };
  try {
    assert.equal((await m.frame.deckRepoPaths(src)).size, 0);
    assert.ok(notes.some(n => /links of a document in mehrlander\/other/.test(n)), notes.join());
  } finally { delete gh.answers['git/trees/**']; }
  gh.files['mehrlander/other:a.md'] = 'x';
  assert.ok((await m.frame.deckRepoPaths(src)).has('a.md'));
  await close();
});

test('the menu on an open file copies its address, path, link or contents, and opens it in the Files view', async () => {
  const { m, heads, show } = await reader();
  const copied = [], said = [], went = [], was = { hasFocus: document.hasFocus, toast: window.Alpine.store('toast') };
  let refuse = false;
  window.copy.text = async (t) => !refuse && !!copied.push(t);
  window.Alpine.store('toast', (icon, text) => { said.push(text); });
  Object.assign(window.__app, { ensureBrowser: async (repo, ref) => { went.push(repo + '@' + ref); }, openFile: async (p) => { went.push(p); } });
  await show(['docs/one.md', HOME + '@' + 'a'.repeat(40) + ':docs/two.md'], 0, 'a');
  const menu = () => m.frame._deck.el.querySelector(':scope > .w-64');
  const button = () => [...document.querySelectorAll('.sd-header button')].find((b) => /Reference and actions/.test(b.outerHTML));
  const opened = async () => { button().click(); await new Promise(window.requestAnimationFrame); };
  const choose = async (label) => { await opened(); const b = await until(() => [...menu()?.querySelectorAll('button') || []].find((x) => x.textContent.includes(label)), label); b.click(); assert.equal(menu(), null, 'the menu goes once ' + label + ' is chosen'); };
  await choose('Copy address'); await choose('Copy path'); await choose('Copy GitHub link'); await choose('Copy contents');
  await until(() => said.length === 4, 'the four copies');
  assert.deepEqual(copied, [HUB + '@main:docs/one.md', 'docs/one.md', 'https://github.com/' + HUB + '/blob/main/docs/one.md', READER['docs/one.md']]);
  assert.deepEqual(said, ['Address copied', 'Path copied', 'Link copied', 'Contents copied']);
  refuse = true;
  await choose('Copy path');
  await until(() => said[4] === 'Could not copy: the browser refused it', 'the refusal');
  await opened();
  assert.match(menu().textContent, /…@main:docs\/one\.md/);
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(menu(), null);
  assert.equal(heads().length, 1, 'Escape shuts the menu and leaves the file open');
  await opened();
  menu().dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
  assert.ok(menu(), 'a press inside keeps it');
  document.body.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
  assert.equal(menu(), null, 'a press outside shuts it');
  m.frame._deck.deck.go(1);
  await until(() => /two\.md/.test(heads()[0]), 'the second file');
  await opened();
  assert.match(menu().textContent, /…@aaaaaaa:docs\/two\.md/);
  button().click();
  assert.equal(menu(), null, 'a second press on the button shuts it');
  await choose('Open in the files view');
  await until(() => went.length === 2, 'the Files view');
  assert.deepEqual(went, [HOME + '@' + 'a'.repeat(40), 'docs/two.md']);
  await until(() => !heads().length, 'the deck to close');
  window.Alpine.store('toast', was.toast);
  m.done();
});

test('a link to a heading opens its file there, and a file that did not read says why', async () => {
  const { m, heads, show, close } = await reader();
  gh.files[HUB + ':docs/one.md'] = '# One\n\nSee [the end](far.md#the-end).\n';
  gh.files[HUB + ':docs/far.md'] = '# Far\n\nText.\n\n## The end\n\nLast.\n';
  gh.files[HUB + ':docs/gone.md'] = 500;
  await show(['docs/one.md', 'docs/gone.md'], 0, 'a');
  const marked = [];
  const mark = m.frame.markLead;
  m.frame.markLead = (el) => { marked.push(el.textContent.trim()); };
  (await until(() => m.frame.deckBox()?.querySelector('a[data-repo-hash]'), 'the link')).click();
  await until(() => /far\.md/.test(heads().at(-1)), 'the file linked');
  await until(() => marked.length, 'the heading');
  assert.match(marked[0], /The end/);
  m.frame.markLead = mark;
  window.history.back();
  await until(() => m.frame.deckPath() === 'docs/one.md', 'the list again');
  await until(() => heads().length === 1, 'one deck');
  m.frame._deck.deck.go(1);
  await until(() => /Load failed: GitHub had a fault/.test(m.frame.deckBox()?.textContent), 'the reason');
  assert.ok(notes.includes('docs/gone.md is not shown'), notes.join());
  await close();
});

test('where the reader\'s kit does not load, a file opens in the Files view', async () => {
  const { m, show } = await reader();
  const kit = window.swipeDeck, went = [];
  delete window.swipeDeck;
  refused.add('kits/swipe-deck.js');
  Object.assign(window.__app, { ensureBrowser: async (repo) => { went.push(repo); }, openFile: async (p) => { went.push(p); } });
  try {
    await show(['docs/one.md', 'docs/two.md'], 1, 'a');
    assert.deepEqual(went, [HUB, 'docs/two.md']);
    assert.ok(notes.includes('A file opens in the Files view'), notes.join());
  } finally { refused.clear(); window.swipeDeck = kit; m.done(); }
});
