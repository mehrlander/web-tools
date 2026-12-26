// Verifies kits/told.js, what a model is told at each stage, and the part
// kits/diagram-series.js gives it in a step: the instruction word for word with
// its slots named, one stage shown at a time, and the door to its real cases.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, runLib } from './bootstrap.mjs';

const mark = '<rect x="0" y="0" width="9" height="9"/>';
const STAGES = [
  { id: 'turns', step: 'record', title: 'Each turn', icon: 'ph-chat-text', model: 'small', file: 'a.md', text: '## Turns\n\n⟦turns⟧\n\nSay <b>what</b> happened.',
    slots: { turns: { icon: 'ph-chats', label: 'the turns' } }, limits: [{ icon: 'ph-chat-text', label: 'one turn', value: 12000, unit: 'characters' }], cases: 'p/told/turns.json' },
  { id: 'day', step: 'record', title: 'A day', icon: 'ph-calendar', model: 'small', file: 'b.py', text: 'Write a day.', slots: {}, limits: [],
    also: [{ when: 'A second try adds', text: 'Leave the number out.' }], cases: 'p/told/day.json', trial: 'huge' },
];
const SERIES = { read: '2026-12-24', told: STAGES, overview: { title: 'T', rows: [{ deck: 'record', title: 'A record', h: 50, svg: mark }, { deck: 'lists', title: 'Lists', h: 50, svg: mark }] },
  decks: [{ key: 'record', title: 'A record', cards: [{ id: 'record-1', n: 1, title: 'One', h: 50, svg: mark }] },
    { key: 'lists', title: 'Lists', read: '2026-12-25', cards: [{ id: 'lists-1', n: 1, title: 'Two', h: 50, svg: mark }] }] };

const page = () => {
  const w = makeWindow({ html: '<!doctype html><html><body><div id="x"></div></body></html>' }).window;
  runLib(w, 'lib/vanilla-bundle.js', 'lib/kits/told.js', 'lib/kits/linked-swiper.js', 'lib/kits/diagram-series.js');
  return w;
};

test('the instruction is shown as written, with its slots named and its markup inert', () => {
  const w = page(), x = w.document.getElementById('x');
  x.innerHTML = w.Told.html(STAGES, { data: 'o/r@main' });
  const words = x.querySelector('[data-told-stage="turns"] [data-told-words]');
  assert.equal(words.textContent, '## Turns\n\nthe turns\n\nSay <b>what</b> happened.');
  assert.match(x.textContent, /12,000 characters/);
  assert.match(x.querySelector('[data-told-stage="day"]').textContent, /A second try adds[\s\S]*Leave the number out/);
  assert.equal(w.Told.usable([{ id: 'a', title: 'A' }]), false);
});

test('the route the answers record stands first, and the other keeps what picks it', () => {
  const w = page(), x = w.document.getElementById('x');
  x.innerHTML = w.Told.html([{ ...STAGES[1], routes: [{ route: 'api', model: 'big', when: 'a key is set', used: true, said: '74 accounts' }, { route: 'worker', model: 'small', when: 'no key is set' }] }]);
  const [used, other] = [...x.querySelectorAll('[data-told-route]')].map(e => e.textContent.replace(/\s+/g, ' ').trim());
  assert.equal(used, 'bigAPI, a key is set in use: 74 accounts');
  assert.equal(other, 'smalltext worker, no key is set');
});

test('a name shows its stage, and the door opens that stage\'s cases on the data ref', () => {
  const w = page(), x = w.document.getElementById('x'), opened = [];
  w.swipeDeck = { open: o => opened.push(o) };
  x.innerHTML = w.Told.html(STAGES, { data: 'o/r@b' });
  const shown = () => [...x.querySelectorAll('[data-told-stage]')].filter(e => !e.hidden).map(e => e.dataset.toldStage);
  assert.deepEqual(shown(), ['turns']);
  x.querySelector('[data-told-pick="day"]').click();
  assert.deepEqual(shown(), ['day']);
  assert.match(x.querySelector('[data-told-stage="day"]').textContent, /trial/);
  x.querySelector('[data-told-cases="day"]').click();
  const el = w.document.createElement('div');
  opened[0].render(0, el);
  assert.match(el.querySelector('iframe').src, /inspection\.html.*#src=o\/r@b:p\/told\/day\.json$/);
  assert.equal(el.querySelector('[data-told-cases]'), null, 'no door inside its own room');
});

test('a step where a model is told something has that part, and another step has none', () => {
  const w = page(), D = w.DiagramSeries;
  assert.equal(D.usable(SERIES), true);
  assert.ok(D.find(SERIES, 'record-told'));
  assert.equal(D.find(SERIES, 'lists-told'), null);
});
