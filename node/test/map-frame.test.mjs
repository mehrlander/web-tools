// What the Map gives every tab (lib/alpineComponents/map.js, "What the Map
// gives a tab"): one read, one list beside its cards, one panel. Each case is
// about the piece, through a tab that uses it, so a tab needs none of its own.

import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeClock, tick, until } from './bootstrap.mjs';
import { committed, HUB, mapPage } from './map-page.mjs';

const GLOSS = committed('docs/glossary/terms.csv', 'docs/glossary/senses.csv', 'docs/glossary/stats.csv');
const { window, gh, notes, refused, open } = await mapPage();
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
