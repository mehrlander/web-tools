// lib/kits/look.js and lib/gh-boot.js: a walkthrough starts by whatever route
// its address arrives, not only at page load and on a hashchange.
//
// history.pushState and replaceState fire no event, and Back or Forward
// between entries whose query differs fires popstate alone. The app routes a
// dropped or pasted link with pushState (app/index.html, openLinkRoute), so a
// saved walkthrough link dropped on it kept #look= in the address and never
// started (2026-12-08). Pinned here: each of those routes starts the
// walkthrough, at stop 1 unless the address names one; one ask starts one run,
// however many routes report it; a finished walkthrough's keys, which the app
// carries through every later move, do not restart it, while Look.arrive(),
// the app's word that a link just brought this address, does; and gh-boot
// loads the kit for an ask that arrives by pushState, since the app's bundle
// does not carry it.

import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TextEncoder, TextDecoder } from 'node:util';
import path from 'node:path';
import { makeWindow, repoRoot, withBase64 } from './bootstrap.mjs';

// Node's own, before makeWindow points the global at jsdom's.
const NodeEvent = Event;
const KIT = readFileSync(path.join(repoRoot, 'lib/kits/look.js'), 'utf8');
const wait = (ms) => new Promise(r => setTimeout(r, ms));

const open = [];
afterEach(() => { for (const w of open.splice(0)) { try { w.Look?.stop(); } catch {} w.close(); } });

const ID = '261208-iy0dmd';
const PATH = 'looks/2026/12/261208-iy0dmd.json';
const STEPS = [{ at: 'a', say: 'First' }, { at: 'b', say: 'Second' }];
const BODY = '<p data-at="a">A</p><p data-at="b">B</p>';

// The registry as look-store.test.mjs stubs it: every read is counted, so a
// second start of a stored walkthrough shows as a second read.
function fakeGH(files, reads) {
  function GH(conf) { Object.assign(this, conf); }
  GH.prototype.get = async function (p) {
    reads.push(p);
    if (!(p in files)) { const e = new Error('GitHub Error 404: Not Found'); e.status = 404; throw e; }
    return { text: JSON.stringify(files[p]) };
  };
  return withBase64(GH);
}

// The app's address as the observed drop left it: a query naming a file, and
// a page that starts with no look keys at all.
async function realm(hash = '', at = 'https://localhost/app/?repo=o/r&view=files') {
  const reads = [];
  const { window } = makeWindow({
    html: `<!doctype html><html><head></head><body>${BODY}</body></html>`,
    url: at + (hash ? '#' + hash : ''),
  });
  window.Element.prototype.getClientRects = function () { return this.closest('[hidden]') ? [] : [{}]; };
  window.Element.prototype.animate = function () { return { cancel() {} }; };
  window.scrollTo = () => {};
  window.TextEncoder = TextEncoder;
  window.TextDecoder = TextDecoder;
  window.GH = fakeGH({ [PATH]: { id: ID, intro: '', steps: STEPS } }, reads);
  window.TOKEN = 't0ken';
  new window.Function(KIT)();
  open.push(window);
  await new Promise(r => window.document.readyState === 'complete' ? r() : window.addEventListener('load', () => r()));
  await wait(20);
  return { w: window, reads };
}

const card = (w) => w.document.querySelector('[data-look="dock"]');
const said = (w) => card(w)?.querySelector('[data-say]')?.textContent;
const DROPPED = '/app/?repo=o/r&view=files&path=session&file=session/bill-workbook.xlsx#look=' + ID;

test('a link the app routes with pushState starts its walkthrough at stop 1', async () => {
  const { w, reads } = await realm();
  assert.equal(card(w), null, 'nothing runs before the drop');
  w.history.pushState(null, '', DROPPED);
  await wait(40);
  assert.equal(reads.length, 1);
  assert.equal(said(w), 'First');
  assert.match(w.location.hash, /look=261208-iy0dmd&stop=1$/, 'the stop is written as a load writes it');
});

test('a replaceState that brings look keys starts them, and a named stop is honoured', async () => {
  const { w } = await realm('tab=x');
  w.history.replaceState(null, '', '/app/?view=files#tab=x&steps=' + w.Look.encode(STEPS) + '&stop=2');
  await wait(40);
  assert.equal(said(w), 'Second');
});

test('Back and Forward between addresses that differ in the query start the walkthrough they land on', async () => {
  const { w, reads } = await realm();
  w.history.pushState(null, '', DROPPED);
  await wait(40);
  w.Look.stop();
  w.history.pushState(null, '', '/app/?view=map');
  await wait(20);
  w.history.back();
  await wait(60);
  assert.equal(reads.length, 2, 'Back to the link\'s entry is an arrival');
  assert.equal(said(w), 'First');
  w.Look.stop();
  w.history.forward();
  await wait(60);
  w.history.back();
  await wait(60);
  assert.equal(reads.length, 3, 'and so is Forward then Back again');
  assert.equal(said(w), 'First');
});

test('one ask starts one run, however many routes report it', async () => {
  const { w, reads } = await realm();
  w.history.pushState(null, '', DROPPED);
  w.history.replaceState(null, '', DROPPED);   // the app's syncUrl, rewriting in place
  w.Look.arrive();                              // and the app's own word that a link arrived
  await wait(40);
  w.Look.arrive();                              // the same link dropped again while it runs
  w.dispatchEvent(new w.HashChangeEvent('hashchange'));
  await wait(40);
  assert.equal(reads.length, 1);
  assert.equal(said(w), 'First');
});

test('a finished walkthrough\'s keys carried through a later move do not restart it; a new arrival does', async () => {
  const { w, reads } = await realm();
  w.history.pushState(null, '', DROPPED);
  await wait(40);
  w.Look.stop();
  // The app carries its fragment through every move (syncUrl).
  w.history.pushState(null, '', '/app/?repo=o/r&view=files&path=other#look=' + ID);
  await wait(40);
  assert.equal(card(w), null);
  assert.equal(reads.length, 1);
  // The same link dropped again (openLinkRoute calls Look.arrive).
  w.history.pushState(null, '', DROPPED);
  w.Look.arrive();
  await wait(40);
  assert.equal(reads.length, 2);
  assert.equal(said(w), 'First');
});

test('a route that carries the running walkthrough to its next stop is not a second start', async () => {
  const { w } = await realm('steps=' + Buffer.from(JSON.stringify(STEPS)).toString('base64url'));
  await wait(20);
  assert.equal(said(w), 'First');
  const before = card(w);
  // walkthroughUrl re-encodes the steps; the address changes, the walkthrough does not.
  w.history.pushState(null, '', '/app/?view=map#steps=' + w.Look.encode(STEPS.map(s => ({ ...s }))) + '&x=1&stop=1');
  await wait(40);
  assert.equal(card(w), before, 'the same dock, so the run was not replaced');
});

test('steps the link carries win over a stored id beside them, and the same address again is not a second start', async () => {
  const own = [{ at: 'b', say: 'From the link' }];
  const hash = 'look=' + ID + '&steps=' + Buffer.from(JSON.stringify(own)).toString('base64url');
  const { w, reads } = await realm(hash);
  await wait(20);
  assert.equal(said(w), 'From the link');
  const before = card(w);
  w.Look.arrive();
  await wait(40);
  assert.equal(card(w), before, 'the same run');
  assert.equal((await w.Look.resolveHash('#' + hash)).steps.map(s => s.say).join(), 'From the link', 'read without a run, the same answer');
  assert.equal(reads.length, 0, 'and the store is never asked');
});

test('a changed stop= in the fragment moves the running walkthrough there', async () => {
  // A stop on another record of the same page arrives this way: the same
  // steps, with only the page's own keys and the stop changed (2026-11-27).
  const { w } = await realm('id=one&steps=' + Buffer.from(JSON.stringify(STEPS)).toString('base64url'));
  await wait(20);
  assert.equal(said(w), 'First');
  w.location.hash = w.location.hash.replace('id=one', 'id=two').replace(/&stop=1$/, '') + '&stop=2';
  await wait(60);
  assert.equal(said(w), 'Second');
});

test('a page rewriting its own keys with replaceState is not an ask', async () => {
  const { w } = await realm('tab=x');
  w.history.replaceState(null, '', '/app/?view=files#tab=y');
  await wait(40);
  assert.equal(card(w), null);
});

// gh-boot.js, lifted out as gh-boot-look.test.mjs lifts it.
const SRC = readFileSync(path.join(repoRoot, 'lib/gh-boot.js'), 'utf8');
const decl = SRC.match(/const LOOK_BOOT = \[[^\]]*\];/);
const from = SRC.indexOf('function lookOnDemand(');
let depth = 0, end = -1;
for (let j = SRC.indexOf('{', SRC.indexOf(')', from)); j < SRC.length; j++) {
  if (SRC[j] === '{') depth++;
  else if (SRC[j] === '}' && --depth === 0) { end = j + 1; break; }
}
const lookOnDemand = new Function(`${decl[0]}\n${SRC.slice(from, end)}\nreturn lookOnDemand;`)();

test('gh-boot loads the kit for a look key that arrives by pushState or popstate, once', async () => {
  for (const how of ['pushState', 'replaceState', 'popstate']) {
    const loaded = [];
    const win = new EventTarget();
    win.location = { hash: '#tab=x' };
    win.history = {
      pushState(s, t, u) { win.location.hash = new URL(u, 'https://x/').hash; },
      replaceState(s, t, u) { win.location.hash = new URL(u, 'https://x/').hash; },
    };
    lookOnDemand({ load: async (p) => { loaded.push(p); } }, win);
    win.history.pushState(null, '', '/app/?view=map#tab=y');
    await wait(5);
    assert.deepEqual(loaded, [], `${how}: no look key, no load`);
    if (how === 'popstate') { win.location.hash = '#look=' + ID; win.dispatchEvent(new NodeEvent('popstate')); }
    else win.history[how](null, '', DROPPED);
    await wait(5);
    assert.deepEqual(loaded, ['kits/land.js', 'kits/look.js'], how);
    win.history.pushState(null, '', '/app/#show=x');
    await wait(5);
    assert.equal(loaded.length, 2, `${how}: the kit takes later changes itself`);
  }
});
