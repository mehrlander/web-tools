// The views over the folders of records (lib/alpineComponents/waiting.js,
// docs-held.js and inquiries.js) on a later visit: the rows as this device last
// read them, with their age, then what moved, in the rows already there. The
// kits' own promises are in kept-folders.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { makeWindow, startAlpine, tick, until } from './bootstrap.mjs';
import { later } from './lists-github.mjs';

const sha = (t) => createHash('sha1').update(t).digest('hex');
const call = (id, more) => JSON.stringify({ schema: 'user-call/1', id, kind: 'decision', status: 'open', created: '2026-12-0' + id.slice(-1) + 'T00:00:00Z', question: 'Question ' + id, options: ['Yes', 'No'], recommend: 'Yes', ...more });
const hold = (id, more) => JSON.stringify({ schema: 'doc-hold/1', id, status: 'held', created: '2026-12-01T00:00:00Z', session: 'aaaa1111', file: 'mehrlander/web-tools:docs/' + id.slice(9) + '.md', edits: [{ from: 'a', to: 'b' }], ...more });
const record = (id, more = '') => `---\nid: ${id}\ntitle: Title ${id}\nstatus: open\nopened: 2026-12-01\n---\n# ${id}\n${more}`;

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
window.TOKEN = 'tkn';
window.CSS = globalThis.CSS = { escape: (x) => String(x).replace(/["\\]/g, '\\$&') };
window.__app = { waitingCount: 0, hasToken: () => true };
let files = {}, gate = null, down = null, puts = [];
window.GH = class {
  static FRESH = { cache: 'no-store' };
  static ago() { return '2h ago'; }
  constructor(o) { Object.assign(this, o); }
  get headers() { return { Authorization: 'Bearer ' + this.token }; }
  readRef() { return 'main'; }
  async get(p) { if (!(p in files)) throw Object.assign(new Error('404'), { status: 404 }); return { text: files[p], sha: sha(files[p]) }; }
  async req(p) {
    const dir = /^git\/trees\/main:(.+)$/.exec(p)?.[1];
    if (gate && dir) await gate.wait;
    if (down && dir) throw Object.assign(new Error('GitHub Error ' + down), { status: down === 'drop' ? 0 : down });
    const at = Object.keys(files).filter((f) => dir && f.startsWith(dir + '/'));
    if (!at.length) throw Object.assign(new Error('404'), { status: 404 });
    return { tree: at.map((f) => ({ path: f.slice(dir.length + 1), type: 'blob', sha: sha(files[f]) })) };
  }
  async _blobBytes(s) { return new TextEncoder().encode(Object.values(files).find((t) => sha(t) === s)); }
};
window.UserCallForm = { prOf: () => null, linkOf: (l) => ({ href: l.ref, label: l.ref, icon: 'ph-link' }),
  postAnswer: async ({ repo, path, entry }) => { puts.push(path); const text = JSON.stringify(entry) + '\n'; window.LastWrite.wrote(repo, path, { was: null, sha: sha(text), text }); } };
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/kits/repo-address.js', 'lib/kits/list-facets.js', 'lib/kits/pill-drag.js',
  'lib/kits/swipe-deck.js', 'lib/kits/notes.js', 'lib/kits/findings.js', 'lib/kits/errands.js', 'lib/kits/last-write.js', 'lib/kits/user-calls.js', 'lib/kits/kept-files.js', 'lib/kits/inquiry-records.js',
  'lib/kits/propositions.js', 'lib/kits/matters.js', 'lib/kits/doc-releases.js', 'lib/alpineComponents/waiting.js', 'lib/alpineComponents/docs-held.js', 'lib/alpineComponents/inquiries.js']);
const KITS = ['UserCalls', 'DocReleases', 'Matters', 'Propositions'];

// A visit: a view mounted, the kits forgetting what this page has read and the
// store of what the device keeps left as it is.
const visit = async (data) => {
  for (const k of KITS) window[k].clear();
  const el = window.document.createElement('div');
  el.setAttribute('x-data', data);
  window.document.body.append(el);
  await tick(3);
  const q = (s) => [...el.querySelectorAll(s)], shown = (n) => !!n && n.style.display !== 'none';
  return { el, d: Alpine.$data(el), q, text: (s) => q(s).filter(shown).map((n) => n.textContent.trim()).join(), end: () => { Alpine.destroyTree(el); el.remove(); } };
};
const first = async (data, now) => {
  window.localStorage.clear(); files = now; gate = down = null; puts = [];
  const v = await visit(data);
  await until(() => !v.d.loadingCalls && !v.d.loading, 'the first read'); await new Promise((r) => setTimeout(r, 30));
  v.end(); gate = later();
};
const CALLS = () => ({ 'user-calls/c1.json': call('c1'), 'user-calls/c2.json': call('c2'), 'user-calls/c3.json': call('c3') });

test('Calls shows its rows at once with their age, then the one that moved, and a half-written note stays', async () => {
  await first('waiting()', CALLS());
  const v = await visit('waiting()');
  try {
    await until(() => v.q('[data-waiting-call]').length === 3 && v.text('[data-waiting-asof]'), 'the kept rows');
    assert.equal(v.text('[data-waiting-asof]'), 'as of 2h ago');
    const rows = v.q('[data-waiting-call]'), cur = v.d.cur.c.id;
    v.d.notes[cur] = 'half a note'; await tick(2);
    files['user-calls/c1.json'] = call('c1', { question: 'Asked anew' });
    gate.go();
    await until(() => !v.d.loadingCalls && !v.text('[data-waiting-asof]'), 'the refresh');
    await tick(3);
    assert.deepEqual(v.q('[data-waiting-call]'), rows, 'the same rows');
    assert.match(rows.map((r) => r.textContent).join(), /Asked anew/);
    assert.deepEqual([v.d.cur.c.id, v.d.notes[cur]], [cur, 'half a note']);
  } finally { v.end(); }
});

test('a call answered while the last rows are shown waits for the refresh, and stays answered through it', async () => {
  await first('waiting()', CALLS());
  const v = await visit('waiting()');
  try {
    await until(() => v.d.calls.length === 3, 'the kept rows');
    const c = v.d.calls.find((x) => x.id === 'c2'), gone = v.d.calls.find((x) => x.id === 'c3');
    const sent = v.d.answer(c, 'Yes'), refused = v.d.answer(gone, 'Yes');
    await tick(3);
    assert.deepEqual(puts, [], 'nothing is sent from a row that may have closed');
    delete files['user-calls/c3.json'];
    gate.go(); await Promise.all([sent, refused]);
    assert.deepEqual(puts, ['user-calls/c2.answers.jsonl']);
    assert.match(v.d.sendErr.c3, /no longer open/);
    assert.equal(v.d.calls.find((x) => x.id === 'c2').open, false);
    await v.d.load(true);
    assert.equal(v.d.calls.find((x) => x.id === 'c2').open, false, 'the folder still answers as it was');
  } finally { v.end(); }
});

test('a refresh that fails keeps the rows with their age and says why; with none kept it says only that', async () => {
  for (const [data, now, row, asof, says] of [
    ['waiting()', CALLS, '[data-waiting-call]', '[data-waiting-asof]', 'Could not refresh: GitHub did not answer'],
    ["docsHeld({ list: 'props' })", () => ({ 'doc-holds/aaaa1111-one.json': hold('aaaa1111-one'), 'matters/m.json': '{}' }), '[data-docs-row]', '[data-docs-asof]', 'Could not refresh the held documents: GitHub did not answer'],
  ]) {
    await first(data, now());
    gate = null; down = 'drop';
    const v = await visit(data);
    try {
      await until(() => !v.d.loadingCalls && !v.d.loading && v.el.textContent.includes(says), says);
      assert.ok(v.q(row).length, 'the rows of ' + data);
      assert.equal(v.text(asof), 'as of 2h ago');
    } finally { v.end(); }
    window.localStorage.clear();
    const none = await visit(data);
    try {
      await until(() => !none.d.loadingCalls && !none.d.loading && /could not be read: GitHub did not answer/.test(none.el.textContent), 'the reason, for ' + data);
      assert.deepEqual([none.q(row).length, none.text(asof)], [0, '']);
    } finally { none.end(); }
  }
});

test('Inquiries keeps the row of a record that has not moved, and reads one that has again in its open card', () => {
  const v = Alpine.reactive(inquiries());
  let drawn = 0;
  Object.assign(v, { redraw() { drawn++; }, markWaiting() {}, el: () => card });
  const card = window.document.createElement('div');
  card.innerHTML = '<div data-calls-for="b-bbbbbb"></div><div x-data="{ take(t) { this.got = t }, got: \'\' }"></div>';
  window.document.body.append(card); Alpine.initTree(card);
  const of = (texts, rev) => ({ dir: 'inquiries', rev, records: Object.entries(texts).map(([id, text]) => ({ name: id + '.md', text })) });
  const texts = { 'a-aaaaaa': record('a-aaaaaa'), 'b-bbbbbb': record('b-bbbbbb') };
  v.take(of(texts, 'r1'));
  const [a, b] = Alpine.raw(v.rows);
  v.take(of(texts, 'r1'));
  assert.equal(drawn, 1, 'the same records are not drawn again');
  v.take({ ...of({ ...texts, 'b-bbbbbb': record('b-bbbbbb', 'More.\n') }, 'r2'), unread: [{ name: 'c-cccccc.md', error: '500' }] });
  assert.deepEqual([Alpine.raw(v.rows)[0] === a, Alpine.raw(v.rows)[1] === b, drawn], [true, false, 2]);
  assert.match(Alpine.$data(card.children[1]).got, /More\./);
  assert.equal(v.err, '1 record could not be read: c-cccccc.md');
});
// The Inquiries component's object, without mounting its view.
function inquiries() {
  let made = null;
  const { data } = Alpine;
  Alpine.data = (name, f) => { if (name === 'inquiries') made = f(); };
  try { window.document.dispatchEvent(new window.CustomEvent('alpine:init')); } finally { Alpine.data = data; }
  return made;
}
