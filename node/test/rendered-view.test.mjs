// The app's Rendered view on a page (lib/alpineComponents/looks.js): By page
// beside the stored walkthroughs, when one is late, fails or is kept. Its rows
// and links are node/test/look-store.test.mjs's, and its reads of pull requests
// node/test/pulls-readers.test.mjs's.

import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeLayout, makeWindow, mount, startAlpine, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

// The view on a page, inside an outer scope as in the app.
const walk = (id, page) => ({ id, intro: 'Walk ' + id, steps: [{ at: 'a' }], page, session: '', made: '2026-12-01T08:00:00Z' });
const onPage = async (o = {}) => {
  const { window: w } = makeWindow({ url: 'https://localhost/app/' });
  fakeLayout(w, { width: 1200 });
  const gh = fakeGH({
    files: { 'docs/components.csv': 'path,pages,kits\n', 'docs/kits.csv': 'path,used_by\n', 'looks/2026/12/261201-aaaaaa.json': walk('261201-aaaaaa', 'pages/x.html'), ...o.files },
    answers: { pulls: [{ number: 9, title: 'Nine', node_id: 'n9', body: '', merged_at: '2026-12-02T00:00:00Z', merge_commit_sha: 'a'.repeat(40) }],
      'pulls/9/files': [{ filename: 'pages/branch.html', status: 'modified' }], ...o.answers },
  });
  Object.assign(w, { GH: gh.GH, TOKEN: 't0ken', gh: { load: async () => {} }, ...o.window });
  await startAlpine(w, ['lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/repo-address.js', 'lib/kits/page-reach.js', 'lib/kits/recent-renders.js', 'lib/kits/user-calls.js', 'lib/kits/kept-files.js',
    'lib/kits/pulls.js', 'lib/kits/title-tip.js', 'lib/kits/swipe-deck.js', 'lib/kits/linked-swiper.js', 'lib/alpineComponents/looks.js']);
  const app = await mount(w, `<div x-data="{ _swiper: ${o.outer || 'null'} }"><div x-data="looks()"></div></div>`);
  const el = app.el.querySelector('[data-looks]').parentElement;
  return { w, gh, app, el, data: w.Alpine.$data(el), drawn: () => [...el.querySelectorAll('[data-rnd]')].map((r) => r.dataset.rnd).join() };
};

test('By page draws its list beside another view\'s, and does not wait for the walkthroughs', async () => {
  let go;
  const held = new Promise((r) => { go = r; });
  const { data, drawn, app, gh } = await onPage({ outer: '{ paint() {}, destroy() {} }', answers: { 'git/trees/main:looks': async () => { await held; return { tree: [] }; } } });
  await until(() => drawn() === 'pages/branch.html', 'the rows, with the walkthroughs still out');
  assert.equal(data.pagesBusy, false);
  assert.ok(!app.data._swiper.pick, 'the outer scope keeps its own strip');
  go(); await until(() => !data.loading);
  app.done();
});

test('a walkthrough that lands late joins the rows, and its page may be the one the address names', async () => {
  const { drawn, data, app } = await onPage({ window: { __app: { setRendered() {}, renderedItem: 'pages/x.html', hasToken: () => true } } });
  await until(() => drawn() === 'pages/branch.html,pages/x.html', 'both rows');
  assert.equal(data.sel, 'pages/x.html');
  app.done();
});

test('By page says when the walkthroughs did not read, and keeps its rows', async () => {
  const { drawn, el, app } = await onPage({ answers: { 'git/trees/main:looks': 500 } });
  await until(() => /looks: .*500/.test(el.querySelector('[data-at="rendered-unread"]').textContent), 'the failure on By page');
  assert.equal(drawn(), 'pages/branch.html');
  app.done();
});

test('signed out, the app\'s stand-in token is not taken for one', async () => {
  const { data, gh, app } = await onPage({ window: { TOKEN: 'a stand-in', __app: { hasToken: () => false } } });
  await until(() => data.error && data.pagesError);
  assert.match(data.error, /^Sign in with a GitHub token/);
  assert.match(data.pagesError, /^Sign in with a GitHub token/);
  assert.equal(gh.requests.length, 0);
  app.done();
});

test('a second visit reads the folder\'s list and no walkthrough', async () => {
  const { w, gh, data, app } = await onPage();
  await until(() => data.rows.length === 1, 'the walkthrough');
  const asked = () => gh.requests.filter((r) => /git\/blobs|graphql/.test(r.path)).length, before = asked();
  assert.equal(before, 1);
  const again = await mount(w, 'looks()');
  await until(() => again.data.rows.length === 1, 'it again');
  assert.equal(asked(), before, 'the text was kept by its sha');
  again.done(); app.done();
});
