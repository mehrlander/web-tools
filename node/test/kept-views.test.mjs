// The views over the folders of records (lib/alpineComponents/waiting.js,
// docs-held.js and inquiries.js) on a later visit: the rows as this device last
// read them, with their age, then what moved, in the rows already there. The
// kits' own promises are in kept-folders.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, startAlpine, tick, until } from './bootstrap.mjs';
import { blobSha, fakeGH } from './fake-gh.mjs';
import { later } from './lists-github.mjs';

const call = (id, more) => JSON.stringify({ schema: 'user-call/1', id, kind: 'decision', status: 'open', created: '2026-12-0' + id.slice(-1) + 'T00:00:00Z', question: 'Question ' + id, options: ['Yes', 'No'], recommend: 'Yes', ...more });
const hold = (id, more) => JSON.stringify({ schema: 'doc-hold/1', id, status: 'held', created: '2026-12-01T00:00:00Z', session: 'aaaa1111', file: 'mehrlander/web-tools:docs/' + id.slice(9) + '.md', edits: [{ from: 'a', to: 'b' }], ...more });
const record = (id, more = '') => `---\nid: ${id}\ntitle: Title ${id}\nstatus: open\nopened: 2026-12-01\n---\n# ${id}\n${more}`;

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
window.TOKEN = 'tkn';
window.CSS = globalThis.CSS = { escape: (x) => String(x).replace(/["\\]/g, '\\$&') };
window.__app = { waitingCount: 0, hasToken: () => true };
// GitHub: `gate`, what a listing waits on, and `down`, the status that refuses it.
let gate = null, down = null, puts = [];
const listing = async (r) => {
  await gate?.wait;
  if (down != null) return down;
  const dir = r.path.slice('git/trees/main:'.length) + '/', at = Object.keys(files).filter((f) => f.startsWith(dir));
  return at.length ? { tree: at.map((f) => ({ path: f.slice(dir.length), type: 'blob', sha: blobSha(files[f]) })) } : 404;
};
const { GH, files } = fakeGH({ answers: { 'POST /graphql': 404, 'git/trees/main:*': listing, 'git/trees/main': async () => { await gate?.wait; } } });
GH.ago = () => '2h ago';
window.GH = GH;
const holds = (now) => { for (const f in files) delete files[f]; Object.assign(files, now); };
window.UserCallForm = { linkOf: (l) => ({ href: l.ref, label: l.ref, icon: 'ph-link' }) };
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/kits/repo-address.js', 'lib/kits/list-facets.js', 'lib/kits/pill-drag.js',
  'lib/kits/swipe-deck.js', 'lib/kits/notes.js', 'lib/kits/findings.js', 'lib/kits/errands.js', 'lib/kits/last-write.js', 'lib/kits/user-calls.js', 'lib/kits/kept-files.js', 'lib/kits/state-files.js', 'lib/kits/csv.js', 'lib/kits/inquiry-records.js',
  'lib/kits/propositions.js', 'lib/kits/matters.js', 'lib/kits/doc-releases.js', 'lib/kits/call-answer.js', 'lib/kits/word-counts.js', 'lib/alpineComponents/waiting.js', 'lib/alpineComponents/docs-held.js', 'lib/alpineComponents/inquiries.js']);
Object.assign(window.CallAnswer, { prOf: () => null, logPath: (c, p) => p.replace(/\.json$/, '.answers.jsonl'),
  postAnswer: async ({ repo, path, entry }) => { puts.push(path); const text = JSON.stringify(entry) + '\n'; window.LastWrite.wrote(repo, path, { was: null, sha: blobSha(text), text }); } });
const KITS = ['UserCalls', 'DocReleases', 'Matters', 'Propositions'];

// A visit: a view mounted, the kits forgetting what this page has read and the
// store of what the device keeps left as it is.
const visit = async (data) => {
  for (const k of KITS) window[k].clear();
  window.dispatchEvent(new window.Event('web-tools:token-changed'));   // state-files.js's copy, which is the page's
  const { el, data: d, done: end } = await mount(window, data);
  const q = (s) => [...el.querySelectorAll(s)], shown = (n) => !!n && n.style.display !== 'none';
  return { el, d, q, text: (s) => q(s).filter(shown).map((n) => n.textContent.trim()).join(), end };
};
const first = async (data, now) => {
  window.localStorage.clear(); holds(now); gate = down = null; puts = [];
  const v = await visit(data);
  await until(() => !v.d.loadingCalls && !v.d.loading, 'the first read'); await tick(2);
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
    await tick(2);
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
    await tick(2);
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

test('Props draws its kept rows once, under the matters they are grouped by, and a refresh draws over the row that moved', async () => {
  const ids = Array.from({ length: 30 }, (_, i) => 'aaaa1111-h' + i), props = "docsHeld({ list: 'props' })";
  const matter = JSON.stringify({ schema: 'matter/1', id: 'm1', title: 'One matter', why: 'Why', status: 'open', created: '2026-12-01T00:00:00Z', updated: '2026-12-02T00:00:00Z', sessions: ['aaaa1111'], releases: ids.map((id) => ({ id })) });
  await first(props, { 'matters/m1.json': matter, ...Object.fromEntries(ids.map((id) => ['doc-holds/' + id + '.json', hold(id)])) });
  const v = await visit(props);
  try {
    const heads = new Set(), stop = Alpine.effect(() => { for (const g of v.d.groups) heads.add(g.label); });
    await until(() => v.q('[data-docs-row]').length === 30, 'the kept rows');
    assert.equal(v.text('[data-docs-asof]'), 'as of 2h ago');
    assert.deepEqual([...heads], ['One matter'], 'no row is drawn outside its matter first');
    const rows = v.q('[data-docs-row]'), over = new Set();
    // The rows any element of which is built again.
    const watch = new window.MutationObserver((list) => { for (const m of list) if ([...m.addedNodes].some((n) => n.nodeType === 1)) over.add(m.target.closest('[data-docs-row]')?.dataset.docsRow); });
    watch.observe(v.el.querySelector('[data-docs-group]'), { subtree: true, childList: true });
    files['doc-holds/' + ids[3] + '.json'] = hold(ids[3], { edits: [{ from: 'a', to: 'b' }, { from: 'c', to: 'd e' }] });
    gate.go();
    await until(() => !v.d.loading && !v.text('[data-docs-asof]') && v.d.shown.find((r) => r.id === ids[3]).call.edits.length === 2, 'the refresh');
    await tick(2); watch.disconnect(); Alpine.release(stop);
    assert.deepEqual(v.q('[data-docs-row]'), rows, 'the same elements');
    assert.deepEqual([...over], [ids[3]]);
  } finally { v.end(); }
});

test('Documents draws the list once from what this device kept, then the one row that moved, and sorts it once however many rows it adds', async () => {
  const docs = "docsHeld({ list: 'docs', registry: () => 'me/store', select() {}, selected: () => '' })";
  const index = (words) => ({ repos: { 'me/home': { dirs: { notes: Object.fromEntries(Array.from({ length: 60 }, (_, i) => ['n' + String(i).padStart(2, '0') + '.md', [i === 3 ? words : 10, 'x']])) } } } });
  await first(docs, { 'state/docs.json': index(5), '.web-tools.json': { programs: [] }, 'docs/docs.csv': 'path,words\ndocs/APP.md,1694\n' });
  const L = window.ListFacets, group = L.group;
  let sorts = 0;
  L.group = (rows, ...a) => { if (rows.length) sorts++; return group(rows, ...a); };
  const v = await visit(docs);
  try {
    await until(() => v.q('[data-docs-row]').length === 61, 'the kept rows, all of them drawn');
    assert.equal(sorts, 1, 'the rows after the first screenful sort nothing again');
    const rows = Array.from(v.d.docRows);
    files['state/docs.json'] = index(7);
    gate.go();
    await until(() => v.d.docRows.find((r) => r.path === 'notes/n03.md').words === 7, 'the refresh');
    assert.deepEqual(rows.flatMap((r, i) => r === v.d.docRows[i] ? [] : [r.path]), ['notes/n03.md'], 'the other rows are the ones on screen');
  } finally { L.group = group; v.end(); }
});

test('Documents waits for the grouping kit without a fault, then draws', async () => {
  const L = window.ListFacets, load = window.gh, faults = [];
  let come;
  const heard = (e) => faults.push(e.message || e.error?.message);
  await first("docsHeld({ list: 'docs', registry: () => 'me/store', select() {}, selected: () => '' })", { 'state/docs.json': { repos: { 'me/home': { dirs: { '': { 'a.md': [1, 'x'] } } } } }, '.web-tools.json': {}, 'docs/docs.csv': 'path,words\n' });
  window.ListFacets = undefined;
  window.gh = { load: async (k) => /list-facets/.test(k) && new Promise((r) => { come = () => { window.ListFacets = L; r(); }; }) };
  window.addEventListener('error', heard);
  gate = null;
  const v = await visit("docsHeld({ list: 'docs', registry: () => 'me/store', select() {}, selected: () => '' })");
  try {
    await until(() => v.d.docRows.length, 'the documents');
    assert.deepEqual([v.d.groups.length, v.d.order.length, v.d.more], [0, 0, 0]);
    come();
    await until(() => v.q('[data-docs-row]').length === 1, 'the row');
    assert.deepEqual(faults, []);
  } finally { window.ListFacets = L; window.gh = load; window.removeEventListener('error', heard); v.end(); }
});

test('a refresh that fails keeps the rows with their age and says why; with none kept it says only that', async () => {
  for (const [data, now, row, asof, says] of [
    ['waiting()', CALLS, '[data-waiting-call]', '[data-waiting-asof]', 'Could not refresh: GitHub did not answer'],
    ["docsHeld({ list: 'props' })", () => ({ 'doc-holds/aaaa1111-one.json': hold('aaaa1111-one'), 'matters/m.json': '{}' }), '[data-docs-row]', '[data-docs-asof]', 'Could not refresh the held documents: GitHub did not answer'],
  ]) {
    await first(data, now());
    gate = null; down = 0;
    const v = await visit(data);
    try {
      await until(() => !v.d.loadingCalls && !v.d.loading && v.el.textContent.includes(says), says);
      assert.ok(v.q(row).length, 'the rows of ' + data);
      await until(() => v.text(asof) === 'as of 2h ago', 'the age of ' + data);
    } finally { v.end(); }
    window.localStorage.clear();
    const none = await visit(data);
    try {
      await until(() => !none.d.loadingCalls && !none.d.loading && /could not be read: GitHub did not answer/.test(none.el.textContent), 'the reason, for ' + data);
      assert.deepEqual([none.q(row).length, none.text(asof)], [0, '']);
    } finally { none.end(); }
  }
});

test('Inquiries keeps the row of a record that has not moved, and reads one that has again in its open card', async () => {
  const v = Alpine.reactive(inquiries());
  let drawn = 0;
  Object.assign(v, { redraw() { drawn++; }, markWaiting() {}, el: () => card });
  const { el: card } = await mount(window, '<div><div data-calls-for="b-bbbbbb"></div><div x-data="{ take(t) { this.got = t }, got: \'\' }"></div></div>');
  const of = (texts, rev) => ({ dir: 'inquiries', rev, records: Object.entries(texts).map(([id, text]) => ({ name: id + '.md', text })) });
  const texts = { 'a-aaaaaa': record('a-aaaaaa'), 'b-bbbbbb': record('b-bbbbbb') };
  v.take(of(texts, 'r1'));
  const [a, b] = Alpine.raw(v.rows);
  v.take(of(texts, 'r1'));
  assert.equal(drawn, 1, 'the same records are not drawn again');
  v.take({ ...of({ ...texts, 'b-bbbbbb': record('b-bbbbbb', 'More.\n') }, 'r2'), unread: [{ id: 'c-cccccc.md', error: '500' }] });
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
