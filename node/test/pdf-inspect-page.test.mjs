// pdf-inspect-page.test.mjs: what pages/pdf-inspect.html says and keeps while
// documents come and go. The page's own component runs here, with made-up
// documents in place of kits/pdf.js; what it draws is pdf-inspect-address.mjs's
// and its neighbours', which need a browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadKit, repoRoot } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const SRC = readFileSync(path.join(repoRoot, 'pages/pdf-inspect.html'), 'utf8');
const code = /<script>\n(\/\/ The colours[\s\S]*?)<\/script>/.exec(SRC)[1];
const { RepoAddress } = loadKit('repo-address.js');

function page({ hash = '', files = {}, kept = [], refused = false } = {}) {
  let make;
  const heard = {}, notes = [], store = { views: kept };
  const window = { RepoAddress, GH: fakeGH({ files }).GH, copy: { text: async () => true }, __note: (e, about) => notes.push(about.why),
    pdf: { loadPdfjs: async () => {}, open: async (bytes) => ({ name: new TextDecoder().decode(bytes), numPages: 3, items: [], pages: [{ getViewport: () => ({ width: 612, height: 792 }) }] }),
      stream: { recurring: () => [] } },
    persistence: { load: async () => { if (refused) throw new Error('no store'); return structuredClone(store.views); }, save: async (_, v) => { store.views = v; } } };
  const Alpine = { data: (_, f) => { make = f; } };
  const document = { addEventListener: (_, f) => f(), getElementById: () => null };
  const location = { hash, search: '' };
  new Function('window', 'document', 'Alpine', 'location', 'addEventListener', code)(window, document, Alpine, location, (n, f) => { heard[n] = f; });
  const self = make();
  self.redraw = async () => {};
  self.loadSample = async () => { self.sample = true; };
  return { self, heard, notes, store, location, window };
}
const later = () => { let go; const wait = new Promise((r) => { go = r; }); return { wait, go }; };

test('the document asked for last is the one shown, whichever comes first', async () => {
  const slow = later();
  const p = page({ files: { 'a.pdf': async () => { await slow.wait; return 'A'; }, 'b.pdf': 'B' }, hash: '#gh=x/y:a.pdf' });
  const first = p.self.loadHash();
  p.location.hash = '#gh=x/y:b.pdf&page=2';
  await p.self.loadHash();
  slow.go();
  await first;
  assert.deepEqual([p.self.docName, p.self.address.path, p.self.pageNum, p.self.busy], ['b.pdf', 'b.pdf', 2, false]);
});

test('a document that does not open leaves the one on screen under its own name', async () => {
  const p = page({ files: { 'a.pdf': 'A' }, hash: '#gh=x/y:a.pdf' });
  await p.self.loadHash();
  p.location.hash = '#gh=x/y:gone.pdf&page=3';
  await p.self.loadHash();
  assert.deepEqual([p.self.docName, p.self.address.path, p.self.pageNum], ['a.pdf', 'a.pdf', 1]);
  assert.equal(p.self.error, 'Could not open gone.pdf: GitHub has no such file, or this token cannot see it (404)');
  assert.deepEqual(p.notes, ['A document is not opened']);
});

test('an address the page cannot read is said, and the sample is for the bare page only', async () => {
  for (const [hash, why] of [['#gh=x/y/a.pdf', /^Not an address: x\/y\/a\.pdf\. Use owner\/repo/], ['#gh=x/y:a.txt', /not a PDF/]]) {
    const p = page({ hash });
    await p.self.init();
    assert.match(p.self.error, why);
    assert.equal(p.self.sample, undefined, hash);
  }
  const odd = page({ hash: '#gh=x/y:50%.pdf', files: { '50%.pdf': 'P' } });
  await odd.self.init();
  assert.equal(odd.self.docName, '50%.pdf');
  const bare = page();
  await bare.self.init();
  assert.equal(bare.self.sample, true);
});

test('a view kept before the kept ones are read joins them, and none is written over unread ones', async () => {
  const p = page({ kept: [{ name: 'one' }, { name: 'two' }] });
  globalThis.prompt = () => 'three';
  p.self.flash = (m) => { p.said = m; };
  p.self.saveView();
  await new Promise((r) => setTimeout(r));
  assert.deepEqual(p.store.views.map((v) => v.name), ['one', 'two', 'three']);
  const q = page({ kept: [{ name: 'one' }], refused: true });
  q.self.flash = (m) => { q.said = m; };
  q.self.saveView();
  await new Promise((r) => setTimeout(r));
  assert.deepEqual(q.store.views.map((v) => v.name), ['one']);
  assert.equal(q.said, 'kept for this session only');
  assert.match(SRC, /x-text="toast"/, 'and what the page flashes is drawn');
});

test('the browser keeps its own shortcuts', async () => {
  const p = page();
  await p.self.init();
  const press = (o) => { let taken = false; p.heard.keydown({ target: { matches: () => false }, preventDefault() { taken = true; }, ...o }); return taken; };
  assert.equal(press({ key: 'c', ctrlKey: true }), false);
  assert.equal(p.self.panel, false);
  assert.equal(press({ key: 'c' }), true);
  assert.equal(p.self.panel, true);
});
