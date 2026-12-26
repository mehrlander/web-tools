// window.viewParts (lib/vanilla-bundle.js) on a small component of its own: what a
// part's file adds, when its place draws, and what a part that does not load leaves
// behind. The Stage, Program and Estate parts tests hold what those views do with it.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, startAlpine, tick, until } from './bootstrap.mjs';

const { window } = makeWindow();
const asked = [], toasts = [], notes = [], files = {};
let refused = '';
window.GH = { why: (e) => e.message };
window.gh = { load: async (p, o) => { asked.push(p); assert.ok(o?.retry, 'a file that failed is asked for again'); await tick(); if (p === refused) throw new Error('refused'); files[p]?.(); } };
window.__note = (e, { why }) => notes.push(why);
const Alpine = await startAlpine(window);
Alpine.store('toast', (...a) => toasts.push(a[1]));

let inits = [];
files['k/box.js'] = () => { window.Box = {
  members: (shared) => ({ note: 'from the file', shared, get double() { return this.n * 2; }, async say(...a) { this.said = a; return 'said'; }, async tap(e) { this.tapped = e; return 'tapped'; }, pat() { return 'patted'; }, leave() {} }),
  seats: () => ({ box: '<p data-box x-init="hit(\'box \' + n)" x-text="note + \' \' + double"></p>' }) }; };
files['k/lid.js'] = () => { window.Lid = { members: () => ({ lid: 'on' }) }; };
files['k/left.js'] = () => { window.Left = { members: () => ({ left() { return 'left of ' + this.right(); } }) }; };
files['k/right.js'] = () => { window.Right = { members: () => ({ right: () => 'right' }) }; };
const TABLE = {
  box: { path: 'k/box.js', ns: 'Box', what: 'The box', doors: ['say'], taps: ['tap', 'pat'], rests: ['leave'], ahead: ['k/later.js'] },
  lid: { path: 'k/lid.js', ns: 'Lid', what: 'The lid', needs: ['box'], doors: ['shut'] },
  left: { path: 'k/left.js', ns: 'Left', what: 'The left', needs: ['right'], doors: ['left'] },
  right: { path: 'k/right.js', ns: 'Right', what: 'The right', needs: ['left'] },
};
// One component, with a line that reads the part's `note` from the start.
let own;
window.Alpine.data('parts', () => own = window.viewParts({ n: 2, said: null, tapped: null, hit(what) { inits.push(what); }, line() { return this.note || 'nothing yet'; } }, 'a test', TABLE, { from: 'the view' }));
const view = async () => {
  asked.length = toasts.length = notes.length = 0; refused = ''; inits = [];
  const { el, data: v } = await mount(window, `<div x-data="parts"><b data-note x-text="line()"></b>${window.partSeat(TABLE, 'box', 'box', "openPart('box')")}</div>`);
  return { el, v, at: (s) => el.querySelector(s) };
};

test('a part opens once: what read a name it adds draws again, and its place is drawn by the time the open answers', async () => {
  const { v, at } = await view();
  assert.equal(at('[data-note]').textContent, 'nothing yet');
  let drawn;
  const both = [v.openPart('box').then((ok) => { drawn = at('[data-box]')?.textContent; return ok; }), v.openPart('box')];
  assert.deepEqual(await Promise.all(both), [true, true]);
  assert.equal(drawn, 'from the file 4', 'drawn, not only asked for');
  await until(() => at('[data-note]').textContent === 'from the file', 'the line that read the name first');
  assert.deepEqual(asked.toSorted(), ['k/box.js', 'k/later.js'], 'each file once, the one the part will want beside its own');
  assert.deepEqual(v.shared, { from: 'the view' });
  v.n = 3;
  await until(() => at('[data-box]').textContent === 'from the file 6', 'a getter stays one');
  assert.deepEqual(inits, ['box 2'], 'its markup started once, and a value it read there draws nothing again');
});

test('a place draws once, after itself, however often it is asked, and one gone by the time its part is in draws nothing', async () => {
  const { v, el, at } = await view();
  const here = el.appendChild(window.document.createElement('template')), html = '<i x-init="hit(\'drawn \' + n)"></i>';
  v.drawPart(here, ''); assert.deepEqual(inits, [], 'nothing to draw yet');
  v.drawPart(here, html); v.drawPart(here, html);
  v.n = 3; await tick();   // read as it started
  assert.deepEqual([inits, here.nextElementSibling?.tagName, here.childNodes.length], [['drawn 2'], 'I', 0]);
  const open = v.openPart('box');
  at('[data-part-seat]').remove();
  assert.equal(await open, true);
  assert.deepEqual([inits, at('[data-box]')], [['drawn 2'], null]);
});

test('a call and a tap open their part first, and the tap keeps what it was', async () => {
  const { v } = await view();
  assert.equal(await v.say(1, 'two'), 'said');
  assert.deepEqual([...v.said], [1, 'two']);
  const again = await view(), b = again.at('[data-note]');
  const event = { currentTarget: b, target: b.firstChild, type: 'pointerdown' };
  const answer = again.v.tap(event);
  event.currentTarget = null;   // as a browser does once the event is over
  assert.equal(await answer, 'tapped');
  assert.deepEqual([again.v.tapped.currentTarget === b, again.v.tapped.type], [true, 'pointerdown']);
  // While the file is on its way the last tap alone counts, and leaving drops it.
  const { v: slow } = await view();
  assert.deepEqual(await Promise.all([slow.tap(event), slow.pat()]), [undefined, 'patted']);
  const { v: left } = await view(), dropped = left.tap(event);
  left.leave();
  assert.deepEqual([await dropped, left.tapped], [undefined, null]);
});

test('two parts that need each other open together, and one whose file has run joins without a wait', async () => {
  const { v } = await view();
  assert.equal(v.joinPart('left'), false, 'its file has not run');
  assert.equal(await v.left(), 'left of right');
  assert.deepEqual([{ ...v.partIn }, asked.toSorted()], [{ left: true, right: true }, ['k/left.js', 'k/right.js']]);
  const { v: next } = await view();
  assert.deepEqual([next.joinPart('right'), next.left(), asked], [true, 'left of right', []]);
});

test('a file asked for ahead that does not load is left for the part to say', async () => {
  const { v } = await view();
  refused = 'k/later.js';
  assert.equal(await v.openPart('box'), true);
  assert.deepEqual([v.partErr.box, toasts, notes], ['', [], []]);
});

test('a part whose needed part does not load is not opened, and neither is a call into it; the next ask tries both again', async () => {
  const { v, at } = await view();
  refused = 'k/box.js';
  assert.equal(await v.openPart('lid'), false);
  assert.deepEqual([v.lid, v.partErr.box, v.partErr.lid], [undefined, 'refused', 'a part it needs did not load']);
  assert.deepEqual(toasts, ['The box did not load: refused', 'The lid did not load: a part it needs did not load']);
  assert.deepEqual(notes, ['The box did not load', 'The lid did not load']);
  let calls = 0;
  const open = v.openPart;
  v.openPart = own.openPart = (k) => { if (++calls > 3) throw new Error('asked again and again'); return open(k); };
  assert.equal(await v.say('x'), undefined, 'the call is dropped');
  assert.equal(calls, 1);
  assert.equal(at('[data-box]'), null);
  assert.match(at('[data-part-error]').textContent, /The box did not load: refused/);
  refused = '';
  at('[data-part-error] button').click();
  await until(() => at('[data-box]'), 'the box, on Try again');
  v.openPart = own.openPart = open;
  assert.equal(await v.openPart('lid'), true);
  assert.deepEqual([v.lid, v.partErr.box, v.partErr.lid], ['on', '', '']);
});
