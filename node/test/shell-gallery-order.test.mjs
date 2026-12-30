// The gallery honors `order` on a declared `pages` catalog entry.
//
// The field was half-implemented for as long as it existed: loadEstateSidebar
// sorted app views on it, and the gallery ignored it entirely, so
// web-tools-private's `order: 40` on a non-appView entry did nothing while
// chat-histories' `order: 30` on an app view worked. Nobody noticed because
// the two surfaces are read at different times and a catalog of two entries
// looks fine in either order.
//
// The rules being pinned here, both of which are choices rather than
// inevitabilities:
//   1. Undeclared reads as 0, matching how app views have always treated it.
//   2. The tiebreak is the entry's POSITION in the catalog, not its label. A
//      gallery is one repo's hand-written list, so array order is already an
//      editorial statement; a label sort would silently rearrange every
//      existing catalog to implement a field almost none of them set. That is
//      the regression this test exists to prevent.

import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeGH } from './fake-gh.mjs';
import { makeShell } from './shell.mjs';

const appStub = (over) => ({ configErr: '', hasToken: () => false, repoProjects: () => [], ...over });

// Drive the declared-catalog branch of gallery.load() with no token, so the
// thumb cache short-circuits and nothing reaches the network.
async function catalog(pages) {
  const store = {
    repo: 'mehrlander/example',
    ref: 'main',
    defaultRef: 'main',
    config: { pages },
  };
  const { gallery, win } = makeShell({ browserStore: store });
  win.__app = appStub({ configAt: 'mehrlander/example@main' });
  await gallery.load();
  const group = gallery.groups[0] || { items: [] };
  return group.items.map(i => i.path);
}

const P = (path, order) => (order === undefined ? { path } : { path, order });

test('a catalog declaring no order renders in the order it was written', async () => {
  const paths = await catalog([P('pages/c.html'), P('pages/a.html'), P('pages/b.html')]);
  assert.deepEqual(paths, ['pages/c.html', 'pages/a.html', 'pages/b.html'],
    'array order is an editorial statement and must survive untouched');
});

test('order sorts the catalog ascending', async () => {
  const paths = await catalog([P('pages/c.html', 30), P('pages/a.html', 10), P('pages/b.html', 20)]);
  assert.deepEqual(paths, ['pages/a.html', 'pages/b.html', 'pages/c.html']);
});

test('an undeclared order reads as 0, so it sorts ahead of a declared weight', async () => {
  const paths = await catalog([P('pages/late.html', 40), P('pages/silent.html')]);
  assert.deepEqual(paths, ['pages/silent.html', 'pages/late.html']);
});

test('entries sharing a weight keep their catalog positions, not their alphabetical order', async () => {
  const paths = await catalog([P('pages/z.html', 5), P('pages/a.html', 5), P('pages/m.html', 5)]);
  assert.deepEqual(paths, ['pages/z.html', 'pages/a.html', 'pages/m.html'],
    'a label tiebreak here would rearrange every catalog that never set order');
});

test('a non-numeric order is ignored rather than poisoning the sort', async () => {
  const paths = await catalog([
    { path: 'pages/second.html', order: 10 },
    { path: 'pages/first.html', order: 'soon' },
  ]);
  assert.deepEqual(paths, ['pages/first.html', 'pages/second.html'],
    'NaN must not propagate: Number.isFinite gates the read');
});

// ── What a gallery shows is its own repository's, or why it shows none ──────
const cards = (g) => g.groups.flatMap((x) => x.items.map((i) => i.title || i.label));
const CSV = 'label,title,href,group,top\none,Page one,one.html,Main,main\n';
function hubGallery({ answer, store = { repo: 'mehrlander/web-tools', ref: 'main' } }) {
  const h = makeShell({ browserStore: store }), notes = [], asked = [];
  h.win.__app = appStub({ configAt: 'me/b@main' });
  h.win.__note = (e, { why }) => notes.push(why);
  globalThis.fetch = async (url) => { asked.push(url); return answer(); };
  return { ...h, store, notes, asked };
}

test('a catalog that did not read says so, lists nothing, and is asked for again', async (t) => {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  let answer = () => new Response('<!doctype html>\n<p>Not found</p>', { status: 404 });
  const h = hubGallery({ answer: () => answer() });
  await h.gallery.load();
  assert.deepEqual([h.gallery.loaded, cards(h.gallery), h.notes.length], [false, [], 1]);
  assert.match(h.gallery.err, /pages\.csv answered 404/);
  answer = () => { throw new TypeError('Failed to fetch'); };
  await h.gallery.load();
  assert.match(h.gallery.err, /Failed to fetch/);
  answer = () => new Response(CSV);
  await h.gallery.load();
  assert.deepEqual([h.gallery.loaded, h.gallery.err, cards(h.gallery)], [true, '', ['Page one']]);
  await h.gallery.load();
  assert.equal(h.asked.length, 3, 'and not again once it is here');
});

test('a catalog that arrives after the repository changed is dropped', async (t) => {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  let arrive;
  const h = hubGallery({ answer: () => new Promise((r) => { arrive = () => r(new Response(CSV)); }) });
  const first = h.gallery.load();
  Object.assign(h.store, { repo: 'me/b', config: { pages: [{ path: 'b.html', title: 'B' }] }, defaultRef: 'main' });
  await h.gallery.load();
  arrive();
  await first;
  assert.deepEqual(cards(h.gallery), ['B']);
});

test('two galleries on one page each load, a renamed page is drawn again, and none is drawn before the manifest is read', async () => {
  const store = { repo: 'me/b', ref: 'main', defaultRef: 'main', config: null }, h = makeShell({ browserStore: store });
  assert.ok('_loadKey' in h.gallery, 'declared, or Alpine keeps one for both on the shell');
  h.win.__app = appStub({ configAt: '' });
  await h.gallery.load();
  assert.equal(h.gallery.loaded, false, 'the manifest is still being read');
  Object.assign(h.win.__app, { configAt: 'me/b@main', configErr: '.web-tools.json did not read' });
  await h.gallery.load();
  assert.deepEqual([h.gallery.loaded, h.gallery.err], [false, '.web-tools.json did not read']);
  Object.assign(h.win.__app, { configAt: '', configErr: '' });
  await h.gallery.load();
  h.win.__app.configAt = 'me/b@main';
  await h.gallery.load();
  assert.deepEqual([h.gallery.loaded, cards(h.gallery)], [true, []], 'read, and it declares none');
  for (const title of ['Old name', 'New name']) {
    store.config = { pages: [{ path: 'b.html', title }] };
    await h.gallery.load();
    assert.deepEqual(cards(h.gallery), [title]);
  }
});

test('a card opens its file at a branch with a slash in its name, and asks again for a source that did not come', async () => {
  const store = { repo: 'me/b', ref: 'claude/x-1', defaultRef: 'main', config: { pages: [{ path: 'pages/b.html' }] } };
  const h = makeShell({ browserStore: store }), opened = [];
  h.win.__app = appStub({ configAt: 'me/b@claude/x-1', ensureBrowser: async () => {}, openFile: async (p) => opened.push(p) });
  await h.gallery.load();
  const [card] = h.gallery.groups[0].items;
  await h.gallery.inspect(card);
  await h.gallery.inspect({ repo: 'mehrlander/web-tools', path: null, code: 'https://github.com/mehrlander/web-tools/blob/main/lib/kits/demos/io.html' });
  assert.deepEqual(opened, ['pages/b.html', 'lib/kits/demos/io.html']);
  let answer = 403;
  const { GH } = fakeGH({ files: { 'me/b:pages/b.html': () => answer } });
  store.gh = new GH({ repo: 'me/b', ref: 'claude/x-1' });
  await h.gallery.show(card, 'html');
  assert.match(card.source, /did not read: .*403/);
  answer = '<b>';
  await h.gallery.show(card, 'html');
  await h.gallery.show(card, 'html');
  assert.equal(card.source, '<b>');
});

test('a search that finds nothing in the folder shown counts what the others hold', async () => {
  const { gallery, win } = makeShell();
  win.__app = appStub({});
  const page = (label) => ({ label, title: label, note: '' });
  gallery.groups = [{ top: 'main', items: [page('links')] }, { top: 'kit-demos', items: [page('wring'), page('wring two')] }];
  gallery.filter = 'main'; gallery.q = 'wring';
  assert.deepEqual([gallery.filteredGroups.length, gallery.elsewhere], [0, 2]);
  gallery.filter = 'all';
  assert.deepEqual([gallery.filteredGroups.length, gallery.elsewhere], [1, 0]);
});
