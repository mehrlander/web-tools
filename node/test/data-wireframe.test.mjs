// The Data tab's drawing of the page (lib/kits/data-wireframe.js): the page's marks
// and the view's declared slots name each other, a slot reads only declared sources,
// and the drawing keeps the page's lines, counts a repeated set once, and takes each
// kind of item's own files.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, repoRoot, runLib, until } from './bootstrap.mjs';
import { declarations } from '../build/view-models.mjs';

// A card another component or a kit draws carries its marks there.
const ALSO = { inquiries: ['lib/alpineComponents/inquiry-brief.js'], personas: ['lib/kits/memory-list.js'] };
const SLOTTED = declarations().flatMap(d => d.tabs.filter(t => t.slots).map(t => ({ ...t, at: d.id + (t.tab ? '/' + t.tab : ''), file: d.file })));

test('each declared slot is marked on the page, each mark is declared, and each reads a declared source', () => {
  assert.ok(SLOTTED.length, 'no view declares slots');
  for (const v of SLOTTED) {
    const src = [v.file, ...(ALSO[v.at] || [])].map(f => readFileSync(path.join(repoRoot, f), 'utf8')).join('\n'), keys = v.slots.map(s => s.key);
    const marks = new Set([...src.matchAll(/data-prop="([\w-]+)"|\bprop: '([\w-]+)'/g)].map(m => m[1] || m[2]));
    assert.equal(new Set(keys).size, keys.length, `${v.at}: a slot is declared twice`);
    assert.deepEqual([...marks].sort(), [...keys].sort(), `${v.at}: the marks in ${v.file} and the model's slots differ`);
    const paths = v.sources.map(s => s.source.replace(/^[^:/\s]+\/[^:/\s]+:/, ''));
    for (const s of v.slots) for (const [kind, from] of Object.entries(s.from)) for (const f of from) {
      if (f.in) assert.ok(paths.includes(f.in), `${v.at} ${s.key}, ${kind}: ${f.in} is no source of the model`);
      else assert.ok(f.note, `${v.at} ${s.key}, ${kind}: a value from no file says where it comes from`);
    }
    // The flair: a tooltip or a tap on the marked element itself is in the model, and a tooltip's words have a source.
    for (const s of v.slots) for (const f of s.flair?.tip || []) assert.ok(f.in ? paths.includes(f.in) : f.note, `${v.at} ${s.key}: its tooltip's source is not declared`);
    for (const s of v.slots) for (const p of s.panel?.slots || []) assert.ok(p.name && (p.in ? paths.includes(p.in) : p.note), `${v.at} ${s.key}: a value in its panel-tip has no declared source`);
    for (const [tag, key] of src.matchAll(/<[a-z]+ (?:(?!<[a-z]+ )[^\n])*?data-prop="([\w-]+)"(?:(?!<[a-z]+ |<\/)[^\n])*/g)) {
      const fl = v.slots.find(s => s.key === key)?.flair || {};
      if (/data-title-tip=/.test(tag)) assert.ok(fl.tip?.length, `${v.at} ${key}: the page gives it a tooltip the model does not describe`);
      if (/data-row-card=/.test(tag)) assert.ok(v.slots.find(s => s.key === key)?.panel, `${v.at} ${key}: the page gives it a panel-tip the model does not describe`);
    }
  }
});

const RECT = (x, y, w, h) => ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h, x, y });
const open = () => {
  const { window } = makeWindow({ html: `<!doctype html><html><body>
    <div data-props="row" data-box="0,0,400,50"><b data-prop="label" data-box="10,5,50,20">No</b></div>
    <div data-props="row" aria-selected="true" data-box="0,50,400,50"><b data-prop="label" data-box="10,55,50,20">Hand</b><i data-prop="line" data-box="10,75,380,20">Rules</i></div>
    <div data-props="detail" data-box="0,200,400,400">
      <b data-prop="label" data-box="10,205,50,20">Hand</b><span data-prop="motto" data-box="200,206,80,18">Rules</span><span data-prop="gone" data-box="0,0,0,0"></span>
      <ul><li data-prop-each="set" data-box="0,300,400,40"><span data-prop="name" data-box="10,300,90,20">a</span></li>
        <li data-prop-each="set" data-box="0,340,400,40"><span data-prop="name" data-box="10,340,90,20">b</span><span data-prop="why" data-box="10,360,90,20">c</span></li></ul>
      <section data-props="part" data-props-name="Next card" data-box="500,205,300,300"><b data-prop="answer" data-box="510,210,90,20">off</b></section>
      <section data-props="part" data-props-name="Open card" data-box="200,205,190,300"><b data-prop="answer" data-box="210,206,90,20">yes</b></section>
    </div><div id="host"></div></body></html>` });
  // own way: the drawing is read from where each element stands, so each needs its own box
  for (const e of window.document.querySelectorAll('[data-box]')) e.getBoundingClientRect = () => RECT(...e.dataset.box.split(',').map(Number));
  runLib(window, 'lib/vanilla-bundle.js', 'lib/kits/data-wireframe.js');
  return window;
};
const model = { sources: [{ source: 'o/r:p/{name}.json' }, { source: 'o/r:all.csv' }], slots: [
  { key: 'label', from: { member: [{ in: 'all.csv', field: 'rows[{name}].title' }, { or: true, in: 'p/{name}.json', field: 'label' }], voice: [{ in: 'all.csv', field: 'first cell' }] } },
  { key: 'line', from: { member: [{ needs: 'motto', in: 'p/{name}.json', field: 'motto' }, { in: 'p/{name}.json', field: 'figure' }] } },
  { key: 'motto', flair: { icon: 'A quill, for a motto', tip: [{ in: 'all.csv', field: 'rows[{name}].note' }], tap: 'Opens the sheet' }, from: { member: [{ in: 'p/{name}.json', field: 'motto' }] } }, { key: 'name', name: 'resource', from: { member: [{ in: 'p/{name}.json', field: 'items[].at' }] } }] };
const fillIn = (s, f) => [s.replace('{name}', f.name)];

test('the drawing keeps the picked row, the page\'s lines and one item of a repeated set', () => {
  const w = open(), W = w.DataWireframe, [row, detail] = W.measure(w);
  assert.deepEqual([...row.slots.map(s => s.key)], ['label', 'line'], 'the row picked, not the first');
  assert.equal(row.slots[0].els[0].textContent, 'Hand');
  assert.deepEqual(JSON.parse(JSON.stringify(W.lines(detail).map(l => l.slots.map(s => s.key)))), [['label', 'motto'], ['name'], ['why']], 'a value with no size is left out');
  assert.equal(detail.sets.set, 2);
  assert.equal(detail.slots.find(s => s.key === 'why').y, 120, 'a value only the second item has is placed as in the first');
  const [, , part, more] = W.measure(w);
  assert.deepEqual([part.region, part.name, part.slots[0].els[0].textContent, more], ['part', 'Open card', 'yes', undefined], 'the part the detail shows is drawn on its own, a card off its side is not');
});

test('a slot takes the files of the item\'s own kind, and is named for the field it shows', () => {
  const W = open().DataWireframe;
  const hand = W.slotsFor(model, { kind: 'member', fill: { name: 'hand' }, has: { motto: true } }, fillIn);
  assert.deepEqual([hand.label.name, hand.label.from[0].field, hand.label.from[1].file, hand.label.from[1].or], ['title', 'rows[hand].title', 'p/hand.json', true]);
  assert.equal(hand.name.name, 'resource');
  assert.equal(hand.line.name, 'motto');
  assert.equal(W.slotsFor(model, { kind: 'member', fill: { name: 'pepys' }, has: {} }, fillIn).line.name, 'figure', 'a second field shows where the item lacks the first');
  const voice = W.slotsFor(model, { kind: 'voice', fill: {} }, fillIn);
  assert.deepEqual([voice.label.name, voice.motto.from.length], ['label', 0], 'a field in words leaves the slot its key');
});

test('a tap names the file and rings the value on the page, and leaving takes both away', () => {
  const w = open(), d = w.document, host = d.getElementById('host');
  const m = w.DataWireframe.mount(host, { model: () => model, item: () => ({ kind: 'member', fill: { name: 'hand' }, has: { motto: true } }), filled: fillIn });
  assert.deepEqual([...host.querySelectorAll('[data-wire-region="detail"] [data-wire]')].map(b => b.dataset.wire), ['label', 'motto', 'name', 'why']);
  host.querySelector('[data-wire="motto"]').click();
  const tip = d.querySelector('[data-wire-tip="motto"]');
  assert.match(tip.textContent, /Rules\s+p\/hand\.json/);
  assert.equal(d.querySelector('[data-wire-ring]').children.length, 2, 'the motto and the row\'s line');
  assert.deepEqual([...host.querySelectorAll('[data-wire][data-on]')].map(b => b.dataset.wire), ['line', 'motto'], 'the row shows the same field under another key');
  host.querySelector('[data-wire="label"]').click();
  assert.equal(d.querySelectorAll('[data-wire-tip]').length, 1, 'one tip at a time');
  assert.equal(d.querySelector('[data-wire-ring]').children.length, 2, 'the row and the detail are both ringed');
  m.destroy();
  assert.equal(d.querySelector('[data-wire-tip],[data-wire-ring]'), null);
});

const drawn = (w, more = {}) => w.DataWireframe.mount(w.document.getElementById('host'), { model: () => model, item: () => ({ kind: 'member', fill: { name: 'hand' }, has: { motto: true } }), filled: fillIn, ...more });

test('an icon is drawn in its cell, and a tap says what it stands for, where its tooltip comes from and what it does', () => {
  const w = open(), d = w.document, el = d.querySelector('[data-props="detail"] [data-prop="motto"]');
  el.outerHTML = '<a href="#" data-prop="motto" data-title-tip="Said in 1909" data-box="200,206,80,18"><i class="ph ph-feather" data-box="200,206,16,16"></i></a>';
  // own way: the drawing is read from where each element stands, so each needs its own box
  for (const e of d.querySelectorAll('a[data-box], a > [data-box]')) e.getBoundingClientRect = () => RECT(...e.dataset.box.split(',').map(Number));
  const m = drawn(w), cell = d.querySelector('[data-wire-region="detail"] [data-wire="motto"]');
  assert.ok(cell.querySelector('.ph-feather'), 'the page\'s own icon');
  assert.equal(cell.textContent.trim(), '', 'a value the page shows as an icon alone has no name beside it');
  cell.click();
  const said = (k) => d.querySelector(`[data-wire-tip] [data-wire-${k}]`)?.textContent.replace(/\s+/g, ' ').trim();
  assert.equal(said('icon'), 'A quill, for a motto');
  assert.equal(said('tooltip'), '“Said in 1909” rows[hand].note · in all.csv');
  assert.equal(said('tap'), 'Opens the sheet');
  m.destroy();
});

test('a pointer resting on a value opens its card, a press on the card or the value closes it, and the next entry opens it again', async () => {
  const w = open(), d = w.document, m = drawn(w), cell = (k) => d.querySelector(`[data-wire-region="detail"] [data-wire="${k}"]`), tip = () => d.querySelector('[data-wire-tip]')?.dataset.wireTip || '';
  const at = (el, type, pointerType = 'mouse') => { const ev = new w.Event(type, { bubbles: type === 'pointerover' }); Object.defineProperty(ev, 'pointerType', { value: pointerType }); el.dispatchEvent(ev); };
  const enter = (k) => { at(d.getElementById('host'), 'pointerleave'); at(cell(k), 'pointerover'); return until(() => tip() === k, `the card of ${k}`); };
  let now = Date.now(); w.Date.now = () => now;
  at(cell('label'), 'pointerover', 'touch');
  await enter('motto');
  cell('motto').click(); assert.equal(tip(), 'motto', 'a click that lands as the card opens leaves it');
  now += 1000; cell('motto').click(); assert.equal(tip(), '', 'a later one closes it');
  at(cell('motto'), 'pointerover'); await enter('label');
  now += 1000; d.querySelector('[data-wire-tip] a')?.click(); assert.equal(tip(), 'label', 'a link in the card is only followed');
  d.querySelector('[data-wire-tip]').click(); assert.equal(tip(), '', 'a press on the card closes it');
  await enter('label');
  at(d.getElementById('host'), 'pointerleave');
  await until(() => !tip(), 'the card goes when the pointer leaves the drawing');
  m.destroy();
});

test('on the page each value carries its path, and Escape, a tap elsewhere and the chip each take the paths away', async () => {
  const w = open(), d = w.document;
  let back = 0, shown = 0;
  const m = drawn(w, { show: () => shown++, back: () => back++ }), page = () => d.querySelector('[data-wire-page]');
  d.querySelector('[data-wire-over]').click();
  await until(page, 'the paths on the page');
  assert.equal(shown, 1, 'the sidebar steps aside');
  const at = Object.fromEntries([...page().querySelectorAll('[data-over]')].map(b => [b.getAttribute('aria-label'), b.textContent]));
  assert.equal(at.motto, 'motto');
  assert.equal(at.title, 'title', 'a path too long for its place keeps its last part');
  page().querySelector('[aria-label="motto"]').click();
  assert.ok(d.querySelector('[data-wire-tip]'));
  const esc = () => d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  esc(); assert.ok(page() && !d.querySelector('[data-wire-tip]'), 'the tip goes first');
  esc(); assert.equal(page(), null);
  const again = () => w.DataWireframe.overlay(w, { model: () => model, item: () => ({ kind: 'member', fill: { name: 'hand' }, has: {} }), filled: fillIn, back: () => back++ });
  again(); page().click(); assert.equal(page(), null);
  again(); again(); assert.equal(d.querySelectorAll('[data-wire-page]').length, 1);
  d.querySelector('[data-wire-chip]').click();
  assert.deepEqual([page(), back], [null, 1]);
  m.destroy();
});

test('a value says which popup it opens, and a panel-tip names the values it holds', () => {
  const w = open(), d = w.document, more = { ...model, slots: model.slots.map(s => (s.key === 'name' ? { ...s, panel: { each: 'items[]', slots: [{ name: 'address', in: 'p/{name}.json', field: 'items[].at' }, { name: 'owner', in: 'all.csv', field: 'rows[{name}].by' }] } } : s)) };
  d.querySelector('[data-props="detail"] [data-prop="motto"]').dataset.titleTip = 'Said in 1909';
  const m = drawn(w, { model: () => more }), cell = (k) => d.querySelector(`[data-wire-region="detail"] [data-wire="${k}"]`);
  assert.deepEqual(['label', 'motto', 'name'].map(k => cell(k).dataset.wireKind), ['none', 'title', 'panel']);
  assert.match(d.querySelector('[data-wire-key]').textContent, /title-tip.*panel-tip/);
  cell('name').click();
  assert.match(d.querySelector('[data-wire-panel]').textContent.replace(/\s+/g, ' '), /items\[\].*address ?\.at.*owner ?rows\[hand\]\.by ?all\.csv/);
  m.destroy();
});
