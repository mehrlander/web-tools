// The Map view's Lifetimes tab (lib/alpineComponents/map-lifetimes.js) and its data,
// docs/environment/lifetimes.json.
//
// The tab draws what docs/environment/container.md establishes: the layers a
// web session runs on and what each event does to each of them. The facts are
// owned there, not here, so an effect can cite its passage, and this
// check holds three things a reader of the tab cannot see for themselves:
//
//   every citation lands on a heading that exists, so a renamed section in
//   container.md breaks this rather than leaving the tab pointing at nothing;
//   the effect table is complete, one effect per event per layer and per item,
//   so a new layer or event cannot ship half-drawn;
//   every state the data names is one the tab knows how to colour, since an
//   unknown state renders as a band with no tone and no error.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { repoRoot as ROOT } from '../repo-root.mjs';
import { makeWindow, until } from './bootstrap.mjs';
import { mountMap } from './map-fixture.mjs';

const DATA_PATH = 'docs/environment/lifetimes.json';
const data = JSON.parse(readFileSync(path.join(ROOT, DATA_PATH), 'utf8'));

const STATES = ['kept', 'partial', 'lost', 'new', 'used', 'untouched', 'unknown'];
const layerIds = data.layers.map(l => l.id);
const eventIds = data.events.map(e => e.id);

// GitHub's heading anchor: lower-case, punctuation dropped, spaces to hyphens.
const slug = h => h.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-');
const anchorsOf = file => {
  const out = new Set();
  let fence = false;
  for (const line of readFileSync(path.join(ROOT, file), 'utf8').split('\n')) {
    if (/^\s*```/.test(line)) fence = !fence;
    const m = !fence && line.match(/^#{1,6}\s+(.*?)\s*#*\s*$/);
    if (m) out.add(slug(m[1]));
  }
  return out;
};

const checkCited = (where, e) => {
  if (!e.evidence) return assert.ok(['untouched', 'unknown'].includes(e.state), `${where}: a reading with no evidence`);
  assert.ok(data.evidence[e.evidence], `${where}: unknown evidence kind ${e.evidence}`);
  assert.ok(data.sources[e.source], `${where}: evidence without a known source (${e.source})`);
};

test('the tab reads this data file and colours every state it names', async () => {
  const { window } = makeWindow({ html: '<!doctype html><html><body><div id="map" x-data="map()"></div></body></html>' });
  const { default: Alpine } = await import('alpinejs/dist/module.esm.js');
  window.Alpine = Alpine;
  const { data: map, el } = await mountMap(window, Alpine);
  const get = window.GH.prototype.get;
  window.GH.prototype.get = async function (p) { return p === DATA_PATH ? { text: JSON.stringify(data) } : get.call(this, p); };
  map.setTab('lifetimes');
  const dots = () => [...el.querySelectorAll('[data-diagram="map-lifetimes-effects"] [data-part="item"] [data-part="summary"] span')];
  await until(() => dots().length);
  assert.equal(dots().length, data.events.length * data.layers.length, `the tab reads ${DATA_PATH} and draws a dot per event and layer`);
  const named = data.events.flatMap(ev => data.layers.map(l => ev.effects[l.id].state));
  const tones = {};
  dots().forEach((d, i) => { (tones[named[i]] ||= new Set()).add(d.className.replace('w-3.5 h-3.5 rounded', '').trim()); });
  assert.deepEqual(Object.keys(tones).sort(), [...STATES].sort(), 'the data uses every state');
  assert.ok(Object.values(tones).every(t => t.size === 1), 'a state has one tone');
  assert.equal(new Set(Object.values(tones).flatMap(t => [...t])).size, STATES.length, 'and no other state has it');
});

test('every source exists, and every anchor is a real heading', () => {
  for (const [id, s] of Object.entries(data.sources)) {
    assert.ok(existsSync(path.join(ROOT, s.path)), `source ${id}: ${s.path} does not exist`);
    if (s.anchor) {
      assert.ok(anchorsOf(s.path).has(s.anchor), `source ${id}: ${s.path} has no heading #${s.anchor}`);
    }
  }
});

test('each event has exactly one effect per layer, each a known state', () => {
  assert.equal(new Set(layerIds).size, layerIds.length, 'duplicate layer id');
  assert.equal(new Set(eventIds).size, eventIds.length, 'duplicate event id');
  for (const ev of data.events) {
    assert.deepEqual(Object.keys(ev.effects).sort(), [...layerIds].sort(), `event ${ev.id}: effects do not cover the layers`);
    for (const [layer, e] of Object.entries(ev.effects)) {
      assert.ok(STATES.includes(e.state), `${ev.id}/${layer}: unknown state ${e.state}`);
      assert.ok(e.label, `${ev.id}/${layer}: no label`);
      checkCited(`${ev.id}/${layer}`, e);
    }
  }
});

test('lifetime spans and ticks are well formed', () => {
  for (const l of data.layers) {
    for (const s of l.span) {
      assert.ok(['solid', 'dashed'].includes(s.style), `${l.id}: span style ${s.style}`);
      assert.ok(s.to === 'lasting' || s.to > s.from, `${l.id}: span ends before it starts`);
    }
    for (const t of l.ticks) checkCited(`${l.id} tick ${t.label}`, t);
  }
});

test('each item names its layer and how it arrives, and answers every event', () => {
  const ids = data.items.map(it => it.id);
  assert.equal(new Set(ids).size, ids.length, 'duplicate item id');
  for (const L of data.layers) assert.ok(data.items.some(it => it.layer === L.id), `${L.id}: holds no items`);
  for (const it of data.items) {
    assert.ok(layerIds.includes(it.layer), `${it.id}: unknown layer ${it.layer}`);
    assert.ok(data.arrivals[it.arrives], `${it.id}: unknown arrival ${it.arrives}`);
    assert.ok(it.name && it.gloss, `${it.id}: needs a name and a gloss`);
    if (['copy', 'script'].includes(it.arrives)) assert.ok(it.from, `${it.id}: a copy or script output names what it comes from`);
    for (const k of ['reverts', 'saved']) if (k in it) assert.ok(typeof it[k] === 'string' && it[k], `${it.id}: the ${k} mark carries its reason`);
    assert.deepEqual(Object.keys(it.effects).sort(), [...eventIds].sort(), `${it.id}: effects do not cover the events`);
    for (const [ev, e] of Object.entries(it.effects)) {
      assert.ok(STATES.includes(e.state) && e.label, `${it.id}/${ev}: an effect needs a known state and a label`);
      // A lost, partial or new effect is an imposition, and the tab shows an
      // imposition as a badge; without one the item would sit among the
      // unaffected while its layer said otherwise.
      if (['lost', 'partial', 'new'].includes(e.state)) assert.ok(e.badge, `${it.id}/${ev}: an imposition needs a badge`);
      if (e.badge) assert.ok(e.badge.split(' ').length <= 2, `${it.id}/${ev}: a badge is a word or two, not "${e.badge}"`);
    }
  }
});

test('the nest holds every layer once, and a box of its own says what it is', () => {
  const boxes = data.nest.flatMap(g => [...g.boxes, ...(g.inner?.boxes || [])]);
  assert.deepEqual(boxes.filter(b => b.layer).map(b => b.layer).sort(), [...layerIds].sort());
  for (const b of boxes) assert.ok(b.short, `nest box ${b.layer || b.name}: no short lifetime`);
  for (const b of boxes.filter(b => !b.layer)) assert.ok(b.name && b.icon && b.lifetime && b.holds?.length, `nest box ${b.name}: incomplete`);
});

test('levers name known layers', () => {
  for (const v of data.levers) assert.ok(layerIds.includes(v.layer), `lever "${v.goal}": unknown layer ${v.layer}`);
});

test('the week draws only lanes and events that exist', () => {
  const lanes = new Set(data.week.lanes.map(l => l.id));
  const all = [
    ...data.week.bars.map(b => ['bar', b.lane, b]),
    ...data.week.marks.map(m => ['mark', m.lane, m]),
    ...data.week.links.flatMap(l => [['link', l.from, l], ['link', l.to, l]]),
  ];
  for (const [kind, lane, el] of all) {
    assert.ok(lanes.has(lane), `${kind} on unknown lane ${lane}`);
    for (const [ev, st] of Object.entries(el.ev || {})) {
      assert.ok(eventIds.includes(ev), `${kind} on ${lane}: unknown event ${ev}`);
      assert.ok(STATES.includes(st), `${kind} on ${lane}: unknown state ${st}`);
    }
  }
});
