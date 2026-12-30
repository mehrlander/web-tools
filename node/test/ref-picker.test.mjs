// alpineComponents/ref-picker.js — pick a ref of a GIVEN repo: the repo is
// read fresh on every access (a host's scope moves under a mounted picker), the
// scan runs once per repo and re-runs when the repo changes, a GraphQL
// failure degrades to the REST list and says so rather than reporting an error,
// the default branch is handed back as '' rather than by name, and a typed
// value is offered only when the list does not already hold it. GH is stubbed;
// no network, no pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, readerSees, startAlpine, tick, until } from './bootstrap.mjs';

const { window } = makeWindow({
  html: `<!doctype html><html><body></body></html>`,
});

// An answer from GitHub takes longer than a frame. Alpine loses the last hide when
// a hide, a show and a hide all fall inside one.
const frames = () => new Promise(r => window.requestAnimationFrame(() => window.requestAnimationFrame(r)));
let DATED_FAILS = false;
let CALLS = [];
let GONE = '';     // a repo neither read can list
let HELD = null;   // a read waits on this while it is set
class FakeGH {
  constructor(conf = {}) { this.token = conf.token; this.repo = conf.repo || ''; this.ref = 'main'; }
  async branchesDated() {
    CALLS.push(['dated', this.repo]);
    const { repo } = this;
    await (HELD || frames());
    if (DATED_FAILS || repo === GONE) throw new Error('graphql down');
    if (repo === 'me/home') return [{ name: 'only-at-home', ago: '1d', subject: '' }];
    return [
      { name: 'claude/newer', ago: '2h', subject: 'newest work' },
      { name: 'main', ago: '3d', subject: 'the default' },
      { name: 'claude/older', ago: '9d', subject: 'older work' },
    ];
  }
  async branches() {
    CALLS.push(['rest', this.repo]);
    if (this.repo === GONE) throw new Error('404 Not Found');
    return [{ name: 'claude/older' }, { name: 'claude/newer' }, { name: 'main' }];
  }
}

// The host stands in for a view that scopes to a repo: it owns the scope and
// takes the pick.
window.__host = { repo: 'me/tools', ref: '', defaultRef: 'main', picked: [] };
const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js',
  'lib/alpineComponents/ref-picker.js',
]);
Alpine.store('browser').gh = new FakeGH({ token: 't', repo: 'me/tools' });

const host = window.__host;
const { el, data: p } = await mount(window, `refPicker({ repo: () => window.__host.repo, ref: () => window.__host.ref,
                                       defaultRef: () => window.__host.defaultRef,
                                       onPick: (r) => window.__host.picked.push(r) })`);
// Scan again, whatever an earlier case left loaded.
const scan = async () => { p.loadedFor = ''; await p.load(); await tick(); };

test('the scope is read fresh, so a host switching repos moves the picker with it', async () => {
  assert.equal(p.repo, 'me/tools');
  host.repo = 'me/home';
  assert.equal(p.repo, 'me/home', 'a value captured at mount would still say me/tools');
  host.repo = 'me/tools';
});

test('an unset ref reads as what unset MEANS, and off-default is marked', () => {
  assert.equal(p.label, 'main', "'' is the default branch, so the trigger says which one that is");
  assert.equal(p.offDefault, false);
  host.ref = 'claude/newer';
  assert.equal(p.label, 'claude/newer');
  assert.equal(p.offDefault, true);
  host.ref = '';
});

test('the scan runs once per repo, and again when the repo changes', async () => {
  CALLS = []; p.loadedFor = '';
  await p.load();
  await p.load();
  assert.deepEqual([...CALLS], [['dated', 'me/tools']], 'a second load on the same repo is free');
  host.repo = 'me/home';
  await p.load();
  assert.deepEqual([...CALLS.at(-1)], ['dated', 'me/home']);
  host.repo = 'me/tools';
});

test('the default branch is not repeated in the list; it has its own row', async () => {
  await scan();
  assert.deepEqual([...p.matches.map(b => b.name)], ['claude/newer', 'claude/older']);
  assert.ok(p.rows.some(b => b.name === 'main'), 'the scan still carries it');
});

test('the filter narrows the list; a name it holds is not also offered as typed', async () => {
  await scan();
  p.typed = 'newer';
  assert.deepEqual([...p.matches.map(b => b.name)], ['claude/newer']);
  assert.equal(p.typedIsNew, false, 'offering "Use claude/newer" one line above the row itself is noise');
  p.typed = 'v2.1.0';
  assert.equal(p.matches.length, 0);
  assert.equal(p.typedIsNew, true, 'a tag the scan cannot see is exactly what the box is for');
  p.typed = '';
});

test('the default branch is handed back as an empty ref, never by name', () => {
  host.picked = [];
  p.pick('');
  assert.deepEqual([...host.picked], ['']);
  // Picking it BY NAME resolves to the same empty, so a scope meaning "whatever
  // this repo calls its default" keeps meaning that when the repo changes.
  p.pick('main');
  assert.equal(host.picked.at(-1), '');
  p.pick('claude/newer');
  assert.equal(host.picked.at(-1), 'claude/newer');
  assert.equal(p.open, false, 'picking closes');
});

test('a GraphQL failure degrades to the REST list and says so, rather than erroring', async () => {
  await scan();
  p.toggle();
  await until(() => /newer/.test(readerSees(el)), 'the rows');
  assert.doesNotMatch(readerSees(el), /Undated/, 'a dated list says nothing of the kind');
  p.toggle();
  DATED_FAILS = true; CALLS = [];
  await scan();
  p.toggle();
  assert.equal(p.error, '', 'a poorer list is not a failure to report');
  assert.equal(p.dated, false, 'but it is a fact');
  await until(() => /Undated and alphabetical/.test(readerSees(el)), 'the line under the rows that says so');
  assert.deepEqual([...CALLS.map(c => c[0])], ['dated', 'rest']);
  assert.ok(p.matches.length);
  DATED_FAILS = false; p.open = false;
});

test('a repo that cannot be listed offers no branch of the repo before it', async () => {
  await scan();
  host.repo = GONE = 'me/gone';
  p.toggle();
  await until(() => /Could not list branches/.test(readerSees(el)), 'the failure, said');
  assert.doesNotMatch(readerSees(el), /newer|older/);
  assert.equal(p.matches.length, 0);
  p.toggle();
  host.repo = 'me/tools'; GONE = '';
  await p.load();
  assert.deepEqual([p.error, ...p.matches.map(b => b.name)], ['', 'claude/newer', 'claude/older'], 'back on a repo that lists, the failure goes');
});

test('an answer that lands after the host moved is not the list of where it moved to', async () => {
  p.loadedFor = '';
  let land; HELD = new Promise(r => { land = r; });
  const first = p.load();
  host.repo = 'me/home';
  HELD = null; land();
  await first;
  await until(() => p.loadedFor === 'me/home', 'the read of me/home');
  assert.deepEqual([...p.matches.map(b => b.name)], ['only-at-home']);
  host.repo = 'me/tools';
});

test('a branch prefix is dimmed rather than dropped, since two can share a tail', async () => {
  assert.equal(p.prefix('claude/newer'), 'claude/');
  assert.equal(p.tail('claude/newer'), 'newer');
  assert.equal(p.prefix('main'), '');
  assert.equal(p.tail('main'), 'main');
  await scan();
  const [name] = [...el.querySelectorAll('[data-title-tip="newest work"]')];
  assert.equal(name.textContent.trim(), 'claude/newer');
  // own way: the dimming is what the case is about
  assert.deepEqual([...name.children].map((s) => [s.textContent, s.classList.contains('opacity-40')]), [['claude/', true], ['newer', false]]);
});

test('no repo means no list, and the trigger says so instead of offering one', async () => {
  host.repo = '';
  CALLS = [];
  await p.load();
  assert.deepEqual([...CALLS], [], 'there is no branch list for "no repo"');
  const none = await mount(window, "refPicker({ repo: () => '', ref: () => '' })");
  assert.equal(none.el.querySelector('button').dataset.titleTip, 'Pick a repo first');
  none.done();
  p.toggle();
  assert.equal(p.open, false);
  host.repo = 'me/tools';
});
