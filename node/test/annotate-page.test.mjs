// pages/annotate.html: the name, the text, the link and the notes always belong to one
// document, a paste is not replaced by a file still on its way, and a document that
// could not be read is said without hiding the one on the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { openPage } from './open-page.mjs';

const { window } = makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/annotate.html' });
// Alpine reads x-data="annotatePage()" from the test's own globals.
Object.defineProperty(globalThis, 'annotatePage', { get: () => window.annotatePage });
let subject, address, libraries;
const loads = { 'kits/dictate.js': null, 'kits/peek.js': null, 'kits/src-doc.js': null,
  'kits/md-doc.js': () => { window.mdDoc = { enhance: (el, text, { addr } = {}) => { address = addr; } }; },
  'kits/annotate.js': () => { window.Annotate = { _state: {}, enable: (o) => { subject = o.subject; } }; } };
const files = () => ({ 'docs/a.md': '# A\n\nThe words of A.', 'docs/b.md': '# B\n\nThe words of B.', 'docs/a#b notes.md': '# Odd\n\nOdd words.' });
async function open(gh, o = {}) {
  subject = address = undefined;
  window.markdownHtml.load = () => libraries;
  const p = await openPage(window, 'annotate.html', { gh, loads, hash: '#doc=docs/a.md', ...o });
  return { p, d: p.data(), doc: () => window.document.getElementById('doc').textContent };
}
// A file whose answer waits until go().
const slow = (gh, name) => { let go; const wait = new Promise((r) => { go = r; }), text = gh.files[name]; gh.files[name] = async () => { await wait; return text; }; return go; };
test.beforeEach(() => { libraries = Promise.resolve(); delete window.__refFor; });

test('a document asked for later is not replaced by the one before, whatever the field says meanwhile', async () => {
  const gh = fakeGH({ files: files() }), go = slow(gh, 'docs/a.md'), { p, d, doc } = await open(gh);
  d.spec = 'docs/b.md';
  await d.load();
  go();
  await tick(30);
  assert.match(doc(), /words of B/);
  assert.match(subject.url, /docs\/b\.md$/);

  const g2 = fakeGH({ files: files() }), go2 = slow(g2, 'docs/a.md'), o = await open(g2);
  o.d.spec = 'docs/b';   // half typed as the answer comes
  go2();
  await until(() => subject, 'the document');
  assert.deepEqual([subject.title, /words of A/.test(o.doc())], ['docs/a.md', true]);
});

test('a paste stays when the first document answers after it', async () => {
  const gh = fakeGH({ files: files() }), go = slow(gh, 'docs/a.md'), { d, doc } = await open(gh);
  Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { readText: async () => 'My own text.' } });
  if (globalThis.navigator !== window.navigator) Object.defineProperty(globalThis.navigator, 'clipboard', { configurable: true, value: window.navigator.clipboard });
  await d.paste();
  go();
  await tick(30);
  assert.deepEqual([doc(), subject.title, d.loading], ['My own text.', 'pasted text', false]);
});

test('the section menu and the link name the version the text was read at', async () => {
  const gh = fakeGH({ files: { 'mehrlander/web-tools@try-this:docs/a.md': '# A\n\nThe words of A on the branch.' } });
  window.__refFor = () => 'try-this';
  const { d, doc } = await open(gh);
  await until(() => address, 'the document');
  assert.match(doc(), /on the branch/);
  assert.deepEqual([address.ref, d.from.ref, /blob\/try-this\//.test(subject.url)], ['try-this', 'try-this', true]);
});

test('a name with a # in it is read whole', async () => {
  const { doc } = await open(fakeGH({ files: files() }), { hash: '#doc=' + encodeURIComponent('mehrlander/web-tools:docs/a#b notes.md') });
  await until(() => /Odd words/.test(doc()), 'the document');
});

test('a document that cannot be read says why, and what is still on the page', async () => {
  const gh = fakeGH({ files: { ...files(), 'docs/bad.md': 500 } }), { p, d, doc } = await open(gh);
  await until(() => subject, 'the document');
  for (const [spec, why] of [['docs/bad.md', 'GitHub had a fault of its own (500)'], ['docs/none.md', 'GitHub has no such file']]) {
    d.spec = spec;
    await d.load();
    await p.says(spec + ' could not be read: ' + why);
    assert.match(d.err, /docs\/a\.md is still on the page\.$/);
    assert.match(doc(), /words of A/);
  }
});

test('the page starts before its Markdown libraries are in, and draws when they are', async () => {
  let come;
  libraries = new Promise((r) => { come = r; });
  const { p, doc } = await open(fakeGH({ files: files() }));
  assert.ok(p.button('Paste') && /Loading/.test(doc()));
  come();
  await until(() => /words of A/.test(doc()), 'the document');
});
