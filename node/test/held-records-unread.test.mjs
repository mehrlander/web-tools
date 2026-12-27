// A matter, proposition or held document that cannot be read, as the Props tab,
// the Documents tab and the floor panel's Matters tab show it: the real kits
// (kits/matters.js, doc-releases.js, propositions.js) read a fake GitHub under
// the real views. A record left out in silence looks like one nobody filed, and
// a hold without its decisions looks like one still waiting on the owner.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { floorPartFiles } from '../build/floor-anatomy.mjs';
import { makeWindow, readerSees, readerSettles, repoRoot, startAlpine, tick, until, STATE_FILES } from './bootstrap.mjs';

const T0 = '2026-12-10T00:00:00Z';
const hold = (id, file) => JSON.stringify({ schema: 'doc-hold/1', id, status: 'held', created: T0, file: 'acme/widget:' + file,
  summary: 'Reword ' + file, edits: [{ from: 'a b', to: 'a c' }] });
const matter = (id, title, rid) => JSON.stringify({ schema: 'matter/1', id, title, why: 'The page is vague.', status: 'open',
  created: T0, updated: T0, releases: [{ id: rid }], sessions: ['aaaa1111'] });
const prop = (n, title) => JSON.stringify({ schema: 'proposition/1', n, title, why: 'The page is vague.', status: 'open', created: T0, updated: T0,
  sessions: ['aaaa1111'], pairs: ['prescriptive-new'], documents: [{ status: 'held', draft: 1, session: 'aaaa1111', slug: 'p' + n,
    file: 'acme/widget:docs/p' + n + '.md', created: T0, summary: 'Reword', edits: [{ from: 'a', to: 'b' }] }] });
const decided = JSON.stringify({ answer: 'approved', at: T0, document: 1, draft: 1, decisions: [{ edit: 1, decision: 'confirmed' }] }) + '\n';
const LIMIT = () => Object.assign(new Error('403: API rate limit exceeded'), { status: 403, rateRemaining: 0 });
const notFound = () => Object.assign(new Error('404'), { status: 404 });

const ONE = { 'doc-holds/aaaa1111-one.json': hold('aaaa1111-one', 'docs/one.md'), 'matters/m-one.json': matter('m-one', 'Matter the first', 'aaaa1111-one') };
const TWO = { ...ONE, 'doc-holds/aaaa1111-two.json': hold('aaaa1111-two', 'docs/two.md'), 'matters/m-two.json': matter('m-two', 'Matter the second', 'aaaa1111-two') };
const PROPS = { ...ONE, 'propositions/7.json': prop(7, 'Proposition the seventh') };

let FILES = {}, REFUSED = {}, opened = 0;   // path -> text, path -> its read's error
const { window } = makeWindow({ url: 'https://localhost/web-tools/app/?view=props' });
window.TOKEN = 'tkn';
window.CSS = globalThis.CSS = { escape: (x) => String(x).replace(/["\\]/g, '\\$&') };
window.__app = { propsCount: 0, floorMoved() {} };
window.GH = class {
  static FRESH = { cache: 'no-store' };
  static ago() { return '1d ago'; }
  async get(p) { if (REFUSED[p]) throw REFUSED[p]; if (p in FILES) return { text: FILES[p] }; throw notFound(); }
  async req(p) {
    const dir = p.replace('git/trees/main:', '');
    if (REFUSED[dir]) throw REFUSED[dir];
    const tree = Object.keys(FILES).filter((f) => f.startsWith(dir + '/'));
    if (!tree.length) throw notFound();
    return { tree: tree.map((f) => ({ path: f.slice(dir.length + 1), type: 'blob', sha: f + '#' + opened })) };
  }
  async _blobBytes(sha) { const f = sha.split('#')[0]; if (REFUSED[f]) throw REFUSED[f]; return new TextEncoder().encode(FILES[f]); }
};
const FAB = readFileSync(path.join(repoRoot, 'lib/alpineComponents/fab.js'), 'utf8');
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/kits/csv.js', 'lib/kits/list-facets.js', 'lib/kits/pill-drag.js',
  'lib/kits/swipe-deck.js', 'lib/kits/notes.js', 'lib/kits/findings.js', 'lib/kits/errands.js', 'lib/kits/guide-render.js', 'lib/kits/peek.js',
  'lib/kits/repo-address.js', 'lib/kits/matter-docket.js', 'lib/kits/watch-feed.js', 'lib/kits/repo-sessions-cache.js', 'lib/kits/word-counts.js',
  'lib/kits/user-calls.js', ...STATE_FILES, 'lib/kits/call-answer.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/waiting.js', 'lib/alpineComponents/docs-held.js', 'lib/alpineComponents/fab.js', ...floorPartFiles(FAB)]);
Alpine.data('heldDoc', () => ({}));
const KITS = ['user-calls', 'propositions', 'matters', 'doc-releases'].map((k) => readFileSync(path.join(repoRoot, 'lib/kits/' + k + '.js'), 'utf8'));
// The kits new over these files, as on a reload: each keeps what it has read.
const over = (files, refused) => { FILES = files; REFUSED = refused; opened++; for (const k of KITS) new window.Function(k)(); window.MatterDocket.clear(); window.__app.propsCount = 0; };

async function open(html, busy = () => false) {
  const el = window.document.createElement('div');
  el.innerHTML = html;
  window.document.body.append(el);
  Alpine.initTree(el);
  await tick(3);
  await until(() => !busy(el), 'the view to be read');
  const sees = await readerSettles(window.document.body);
  return { sees, el, shut: async () => { Alpine.destroyTree(el); el.remove(); await tick(2); } };
}
async function props(files, refused = {}, mode = 'props') {
  over(files, refused);
  const v = await open(`<div x-data="waiting({ mode: '${mode}' })"></div>`, (el) => {
    const d = el.querySelector('[data-docs-held]')?.parentElement;
    return !d || Alpine.$data(d).loading || Alpine.$data(el.firstElementChild).loadingCalls;
  });
  const out = { sees: v.sees, badge: window.__app.propsCount };
  await v.shut();
  return out;
}
async function matters(files, refused = {}) {
  over(files, refused);
  const v = await open('<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>');
  const fab = Alpine.$data(v.el.firstElementChild);
  fab._savedToken = () => 'token';
  fab.openFloor('matters');
  const part = () => v.el.querySelector('[data-fab-floor-part="matters"]');
  await until(() => part() && Alpine.$data(part()).mattersAt && !Alpine.$data(part()).mattersLoading, 'the matters to be read');
  await readerSettles(window.document.body);
  const out = { sees: readerSees(part()), heads: Array.from(v.el.querySelectorAll('[data-fab-matters-count]'), (x) => x.textContent.trim()) };
  await v.shut();
  return out;
}

test('the kits name what they left out, a decided hold is never read as open, and a missing folder is not a failure', async () => {
  const ids = (list) => JSON.parse(JSON.stringify({ read: Array.from(list, (x) => x.id).sort(), unread: (list.unread || []).map((u) => u.id + ': ' + u.error) }));
  over(TWO, {});
  assert.deepEqual(ids(await window.DocReleases.list()), { read: ['aaaa1111-one', 'aaaa1111-two'], unread: [] });
  const logged = { ...ONE, 'doc-holds/aaaa1111-one.decisions.jsonl': decided };
  over(logged, {});
  assert.equal((await window.DocReleases.list())[0].open, false);
  for (const [files, refused, why] of [[logged, { 'doc-holds/aaaa1111-one.decisions.jsonl': LIMIT() }, "GitHub's hourly limit is used up (403)"],
    [{ ...logged, 'doc-holds/aaaa1111-one.decisions.jsonl': '<html>' }, {}, 'the decision log is not JSON'],
    [{ ...logged, 'doc-holds/aaaa1111-one.decisions.jsonl': '{"answer":"sent back"}\n' + decided.slice(0, 40) }, {}, 'the decision log is not JSON']]) {
    over(files, refused);
    assert.deepEqual(ids(await window.DocReleases.list()), { read: [], unread: ['aaaa1111-one: ' + why] });
  }
  // The copy in doc-releases/ is an old one, so it does not stand in for it.
  over({ ...logged, 'doc-releases/aaaa1111-one.json': hold('aaaa1111-one', 'docs/one.md') }, { 'doc-holds/aaaa1111-one.json': LIMIT() });
  assert.deepEqual(ids(await window.DocReleases.list()), { read: [], unread: ["aaaa1111-one: GitHub's hourly limit is used up (403)"] });

  over({ ...TWO, 'matters/m-two.json': '{"schema":"matter/1"}' }, {});
  assert.deepEqual(ids(await window.Matters.list()), { read: ['m-one'], unread: ['m-two: id is a lowercase slug'] });
  const seven = { ...PROPS, 'propositions/7.decisions.jsonl': decided };
  over(seven, {});
  assert.equal((await window.DocReleases.list()).find((r) => r.id === '7-1').open, false);
  over({ ...seven, 'doc-holds/aaaa1111-one.json': hold('aaaa1111-one', 'docs/one.md').replace(T0, '2026-12-11T00:00:00Z') }, {});
  assert.deepEqual(Array.from(await window.DocReleases.list(), (r) => r.id), ['aaaa1111-one', '7-1'], 'newest first, a proposition among the holds');
  over(seven, { 'propositions/7.decisions.jsonl': LIMIT() });
  assert.deepEqual(ids(await window.DocReleases.list()), { read: ['aaaa1111-one'], unread: ["7: GitHub's hourly limit is used up (403)"] });
  assert.deepEqual(ids(await window.Matters.list()), { read: ['m-one'], unread: ["7: GitHub's hourly limit is used up (403)"] });
  over({ ...seven, 'propositions/7.decisions.jsonl': '{"answer":"sent back","document":1,"draft":1}\n' + decided.slice(0, 40) }, {});
  assert.deepEqual(ids(await window.DocReleases.list()), { read: ['aaaa1111-one'], unread: ['7: the decision log is not JSON'] });
  over({ ...seven, 'propositions/7.json': '{"n":7' }, {});
  await assert.rejects(async () => window.Propositions.one('7'), /^Error: 7 could not be read: /);
});

test('the Props tab names the record that did not read, and its count is not the whole', async () => {
  const both = await props(TWO);
  assert.equal(both.badge, 2);
  assert.match(both.sees, /Matter the first/);
  assert.match(both.sees, /Matter the second/);
  assert.doesNotMatch(both.sees, /could not be read/);
  const some = await props(TWO, { 'doc-holds/aaaa1111-two.json': LIMIT() });
  assert.match(some.sees, /1 record could not be read: aaaa1111-two/);
  assert.match(some.sees, /\[aaaa1111-two: GitHub's hourly limit is used up \(403\)\]/, 'the reason is in the tip');
  assert.equal(some.badge, '1+');
  const prop7 = await props(PROPS, { 'propositions/7.json': LIMIT() });
  assert.match(prop7.sees, /1 record could not be read: 7\n/, 'a proposition is named once, though it is a matter and a hold');
  const none = await props(ONE, { 'doc-holds/aaaa1111-one.json': LIMIT() });
  assert.equal(none.badge, '?');
  assert.doesNotMatch(none.sees, /No documentation is held/);
  assert.match(none.sees, /1 record could not be read: aaaa1111-one/);
  assert.doesNotMatch(none.sees, /Not every held document/, 'the failure is said once, over the list');
  assert.match((await props({})).sees, /No documentation is held\./);
});

test('the documents the list draws are the ones the card steps through, in its order', async () => {
  over(TWO, {});
  const v = await open(`<div x-data="waiting({ mode: 'props' })"></div>`), d = Alpine.$data(v.el.firstElementChild);
  const listed = () => [...v.el.querySelectorAll('[data-docs-held] [data-doc-row]')].map((r) => r.dataset.docRow);
  await until(() => d.docTotal === 2, 'the list to say how many it holds');
  assert.deepEqual([...d.docOrder].sort(), ['aaaa1111-one', 'aaaa1111-two']);
  assert.deepEqual([...d.rows].map((r) => r.key), [...d.docOrder]);
  assert.equal(d.stripOf(d.docOrder[1]).pos(), '2/2');
  await v.shut();
});

test('no matter reading is not every document having none', async () => {
  const failed = await props(TWO, { matters: LIMIT() });
  assert.match(failed.sees, /The propositions could not be read: GitHub's hourly limit is used up \(403\)/);
  const holds = await props(TWO, { 'doc-holds': LIMIT() });
  assert.match(holds.sees, /The held documents could not be read: GitHub's hourly limit is used up \(403\)/);
  assert.doesNotMatch(holds.sees, /No documentation is held/);
});

test('the Documents tab says a held record did not read, since its mark is missing', async () => {
  const failed = await props(TWO, { 'doc-holds/aaaa1111-two.json': LIMIT() }, 'docs');
  assert.match(failed.sees, /1 record could not be read: aaaa1111-two/);
  assert.doesNotMatch((await props(TWO, {}, 'docs')).sees, /could not be read/);
});

test('Documents says which of its reads failed', async () => {
  const failed = await props(TWO, { 'state/docs.json': LIMIT(), 'docs/docs.csv': LIMIT(), '.web-tools.json': LIMIT() }, 'docs');
  assert.match(failed.sees, /Could not be read: /);
  for (const what of ['the document index', "the hub's documents", 'the programs']) assert.ok(failed.sees.includes(what), what);
});

test('a refresh that fails keeps the matters drawn and says it was the refresh', async () => {
  over(TWO, {});
  const v = await open('<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>');
  const fab = Alpine.$data(v.el.firstElementChild);
  fab._savedToken = () => 'token';
  fab.openFloor('matters');
  const part = await until(() => v.el.querySelector('[data-fab-floor-part="matters"]'), 'the tab'), d = Alpine.$data(part);
  await until(() => d.mattersAt && !d.mattersLoading, 'the matters');
  REFUSED = { matters: LIMIT() };
  await d.loadMatters(true);
  await until(() => /Could not refresh the propositions: GitHub's hourly limit is used up \(403\)/.test(readerSees(part)), 'the words');
  assert.match(readerSees(part), /Matter the first/);
  await v.shut();
});

test('the Matters tab names the record that did not read, and its counts are not the whole', async () => {
  const both = await matters(TWO);
  assert.deepEqual(both.heads, ['2']);
  assert.doesNotMatch(both.sees, /could not be read/);
  const some = await matters(TWO, { 'matters/m-two.json': LIMIT() });
  assert.match(some.sees, /Matter the first/);
  assert.match(some.sees, /1 record could not be read: m-two/);
  assert.match(some.sees, /\[m-two: GitHub's hourly limit is used up \(403\)\]/);
  assert.deepEqual(some.heads, ['1+']);
  const held = await matters(TWO, { 'doc-holds/aaaa1111-two.json': LIMIT() });
  assert.match(held.sees, /1 record could not be read: aaaa1111-two/);
  assert.deepEqual(held.heads, ['2'], 'every matter was read');
  const PAIRS = window.Matters.PAIRS_CSV;
  assert.doesNotMatch((await matters({ ...ONE, [PAIRS]: 'id,primary,pairs\n' })).sees, /could not be read/);
  const marks = await matters(ONE, { [PAIRS]: LIMIT(), 'docs/doc-versions.csv': LIMIT() });
  assert.match(marks.sees, /2 records could not be read: matter-pairs-2026-12-23.csv, doc-versions.csv/, 'a matter without its marks says why');
  assert.deepEqual(marks.heads, ['1'], 'the matters themselves were read');
  const none = await matters(ONE, { 'matters/m-one.json': LIMIT() });
  assert.match(none.sees, /1 record could not be read: m-one/);
  assert.doesNotMatch(none.sees, /No proposition is open/);
  assert.match((await matters({ 'doc-holds/aaaa1111-one.json': ONE['doc-holds/aaaa1111-one.json'] })).sees, /No proposition is open/);
});
