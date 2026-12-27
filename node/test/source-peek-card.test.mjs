// The card a hover opens over a file's address (kits/source-peek.js): what the
// pointer, the keyboard, a tap and a failed read do to it. What it says of each
// kind of file is source-peek.test.mjs's.

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, runLib, until, fakeClock } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const doc = window.document;
runLib(window, 'lib/vanilla-bundle.js', 'lib/kits/repo-address.js', 'lib/kits/source-peek.js');
window.matchMedia = () => ({ matches: true });
window.SourcePeek.install();
let gh, link, notes;
const on = (el, type, relatedTarget = null) => el.dispatchEvent(Object.assign(new window.MouseEvent(type, { bubbles: true, relatedTarget })));
const card = () => doc.getElementById('wt-source-peek');
const open = () => card().style.display !== 'none';

beforeEach(() => {
  notes = []; window.__note = (e, o) => notes.push(o.why);
  gh = fakeGH({ files: { 'a.js': 'const a = 1;' } });
  window.GH = gh.GH;
  link = doc.createElement('a');
  link.setAttribute('data-peek', 'me/app@main:a.js');
  link.innerHTML = '<i></i>';
  doc.body.append(link);
  window.SourcePeek._cache.clear();
});
afterEach(() => { doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' })); link.remove(); });

test('a card still loading when the pointer moves onto it is drawn when its file comes', async (t) => {
  const clock = fakeClock(t, window);
  let let_go;
  gh.files['a.js'] = () => new Promise((go) => { let_go = () => go('const a = 1;'); });
  on(link, 'pointerover'); await clock.advance(1000);
  await until(() => let_go, 'the read');
  assert.match(card().textContent, /Loading/);
  on(link, 'pointerout', doc.body);
  card().dispatchEvent(new window.MouseEvent('pointerenter'));
  let_go();
  await until(() => /const a = 1/.test(card().textContent), 'the file');
});

test('moving from the icon to its own link does not close the card', async (t) => {
  const clock = fakeClock(t, window);
  on(link, 'pointerover'); await clock.advance(1000);
  await until(() => /const a/.test(card().textContent), 'the file');
  on(link.firstChild, 'pointerout', link);
  on(link, 'pointerover');
  await clock.advance(1000);
  assert.ok(open());
});

test('a read that failed is noted, and asked again at the next hover', async () => {
  gh.files['b.js'] = 500;
  const out = await window.SourcePeek.read('me/app@main:b.js');
  assert.match(out.err, /GitHub had a fault/);
  assert.equal(notes.length, 1);
  gh.files['b.js'] = 'ok';
  assert.equal((await window.SourcePeek.read('me/app@main:b.js')).text, 'ok');
});

test('a tap focuses the control and opens nothing; the keyboard opens it', async () => {
  link.matches = (s) => s !== ':focus-visible' && window.Element.prototype.matches.call(link, s);
  link.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true }));
  assert.equal(open(), false);
  assert.equal(gh.reads.length, 0);
  link.matches = (s) => s === ':focus-visible' || window.Element.prototype.matches.call(link, s);
  link.dispatchEvent(new window.FocusEvent('focusin', { bubbles: true }));
  await until(open, 'the card');
  await until(() => /const a/.test(card().textContent), 'the file');
});

test('the card goes with a control that was redrawn away, and its Escape reaches nothing under it', async (t) => {
  const clock = fakeClock(t, window);
  let under = 0;
  const heard = (e) => { if (e.key === 'Escape') under++; };
  window.addEventListener('keydown', heard);
  on(link, 'pointerover'); await clock.advance(1000);
  await until(() => /const a/.test(card().textContent), 'the file');
  doc.body.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(open(), false);
  assert.equal(under, 0);
  on(link, 'pointerover'); await clock.advance(1000);
  await until(open, 'the card again');
  link.remove();
  on(doc.body, 'pointerover');
  assert.equal(open(), false);
  window.removeEventListener('keydown', heard);
});
