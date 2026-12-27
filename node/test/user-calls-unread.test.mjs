// A user call that cannot be read, as the Calls view shows it: the real kit
// (lib/kits/user-calls.js) reading a fake GitHub under the real view
// (lib/alpineComponents/waiting.js). The kit reads one tree and one blob a call;
// a blob that fails leaves its call out, and the view then lists and counts the
// rest. The reader would take a question that waits on them for one nobody asked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, readerSettles, repoRoot, startAlpine } from './bootstrap.mjs';

const call = (id, question) => JSON.stringify({ schema: 'user-call/1', id, kind: 'decision', status: 'open',
  created: '2026-11-01T00:00:00Z', question, options: ['Yes', 'No'], recommend: 'Yes' });
let FILES = {};     // file name -> text
let REFUSED = {};   // file name -> the error its blob read fails with
const notFound = () => Object.assign(new Error('404'), { status: 404 });

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
window.TOKEN = 'tkn';
window.CSS = globalThis.CSS = { escape: (x) => String(x).replace(/["\\]/g, '\\$&') };
window.__app = { waitingCount: 0 };
window.GH = class {
  static FRESH = { cache: 'no-store' };
  static ago() { return '1d ago'; }
  async get() { throw notFound(); }
  async req(p) {
    if (p !== 'git/trees/main:user-calls') throw notFound();
    if (!FILES) throw notFound();
    return { tree: [{ path: 'closed', type: 'tree', sha: 'c' }, ...Object.keys(FILES).map((f) => ({ path: f, type: 'blob', sha: f + '#' + opened }))] };
  }
  async _blobBytes(sha) {
    const f = sha.split('#')[0];
    if (REFUSED[f]) throw REFUSED[f];
    return new TextEncoder().encode(FILES[f]);
  }
};
window.CallAnswer = { prOf: () => null };
window.UserCallForm = { linkOf: (l) => ({ href: l.ref, label: l.ref, icon: 'ph-link' }) };
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js',
  'lib/kits/swipe-deck.js', 'lib/kits/notes.js',
  'lib/kits/findings.js', 'lib/kits/errands.js', 'lib/kits/kept-files.js', 'lib/alpineComponents/waiting.js']);
const kit = readFileSync(path.join(repoRoot, 'lib/kits/user-calls.js'), 'utf8');

// Open the page over these files and take what its reader is shown and told. The
// kit and the view are new each time, as on a reload: the kit keeps the list and
// each blob it has read, so an older one would answer in place of the read.
let opened = 0;
async function shown(files, refused = {}) {
  FILES = files; REFUSED = refused; opened++;
  new window.Function(kit)();
  const said = [];
  Alpine.store('toast', (...a) => said.push(a.slice(0, 2).join(' ')));
  const el = window.document.createElement('div');
  el.setAttribute('x-data', 'waiting()');
  window.document.body.append(el);
  const data = Alpine.$data(el);
  for (let i = 0; i < 100 && (i < 2 || data.loadingCalls); i++) await new Promise((r) => setTimeout(r, 10));
  const out = { sees: await readerSettles(window.document.body), said, count: window.__app.waitingCount };
  Alpine.destroyTree(el);
  el.remove();
  return out;
}
const ONE = { 'c1.json': call('c1', 'Keep the first?') };
const TWO = { ...ONE, 'c2.json': call('c2', 'Keep the second?') };

test('calls that read are listed and counted, and an empty store says none are open', async () => {
  const two = await shown(TWO);
  assert.equal(two.count, 2);
  assert.match(two.sees, /Keep the first\?/);
  assert.match(two.sees, /Keep the second\?/);
  const none = await shown({});
  assert.equal(none.count, 0);
  assert.match(none.sees, /None open|No user call is open/);
  assert.deepEqual(none.said, []);
});

test('a store this token cannot see is not one with no call open', async () => {
  const gone = await shown(null);
  assert.equal(gone.count, '?');
  assert.match(gone.sees, /this token cannot see it/);
  assert.doesNotMatch(gone.sees, /None open|No user call is open/);
});

for (const [why, files, refused] of [
  ['a rate limit (403)', TWO, { 'c2.json': Object.assign(new Error('403: API rate limit exceeded'), { status: 403 }) }],
  ['a file that is not JSON', { ...TWO, 'c2.json': TWO['c2.json'].slice(0, 40) }, {}],
]) test('a call that cannot be read does not look like a call that is not there: ' + why, async () => {
  const without = await shown(ONE);
  const failed = await shown(files, refused);
  assert.match(failed.sees, /Keep the first\?/, 'one unreadable call leaves the others on screen');
  assert.notDeepEqual(failed, without, 'the view and its count read the same as when the call does not exist');
});

test('the only call failing to read is not "None open"', async () => {
  const none = await shown({});
  const failed = await shown(ONE, { 'c1.json': new TypeError('Load failed') });
  assert.notDeepEqual(failed, none, 'the view reads the same as when no call is waiting');
});

test('the view names the call that did not read, and neither the badge nor a tab counts it as none', async () => {
  const some = await shown(TWO, { 'c2.json': new TypeError('Load failed') });
  assert.match(some.sees, /1 call could not be read: c2/);
  assert.match(some.sees, /\[c2: the answer was cut short\]/, 'the reason is in the tip');
  assert.equal(some.count, '1+');
  assert.match(some.sees, /Decisions\n1\+\nMerges\n\?/, 'what did not read could be of either kind');
  const only = await shown(ONE, { 'c1.json': new TypeError('Load failed') });
  assert.match(only.sees, /1 call could not be read: c1/);
  assert.doesNotMatch(only.sees, /Not every user call/, 'the failure is said once, over the list');
  assert.doesNotMatch(only.sees, /None open|No user call is open|^0$/m);
  assert.equal(only.count, '?');
});

test('an answered call whose answers cannot be read is not put to the reader again', async () => {
  const files = { ...TWO, 'c2.answers.jsonl': JSON.stringify({ answer: 'Yes', at: 't' }) };
  const answered = await shown(files);
  assert.equal(answered.count, 1);
  const failed = await shown(files, { 'c2.answers.jsonl': Object.assign(new Error('403: API rate limit exceeded'), { status: 403 }) });
  assert.doesNotMatch(failed.sees, /Keep the second\?/);
  assert.match(failed.sees, /1 call could not be read: c2/);
});

test('a list that does not read at all leaves no count of none', async () => {
  const req = window.GH.prototype.req;
  window.GH.prototype.req = async () => { throw Object.assign(new Error('403: API rate limit exceeded'), { status: 403, rateRemaining: 0 }); };
  try {
    const failed = await shown(TWO);
    assert.match(failed.sees, /User calls could not be read: GitHub's hourly limit is used up \(403\)/);
    assert.equal(failed.count, '?');
  } finally { window.GH.prototype.req = req; }
});
