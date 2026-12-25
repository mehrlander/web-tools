import test from 'node:test';
import assert from 'node:assert/strict';
import { marked } from 'marked';
import createDOMPurify from 'dompurify';
import { makeWindow, startAlpine, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body><div id="surface"></div><aside id="shell">Shell</aside></body></html>' });
window.marked = marked;
window.DOMPurify = createDOMPurify(window);
window.gh = { load: async () => {}, ref: 'main' };
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/kits/data-payload.js', 'lib/alpineComponents/viewer.js', 'lib/alpineComponents/data-view.js']);
window.ViewRegistry.loadAsset = async () => {};
const root = window.document.getElementById('surface');
let mounted;
let answer = '# Addressed\n';
const gh = fakeGH({ files: { 'other/repo@content-branch:docs/readme.md': () => answer, 'other/repo:old/notes.md': '# Notes\n' } });
window.GH = gh.GH;
const loader = new gh.GH({ token: 'tok' });
async function mount(opts) {
  mounted?.destroy();
  mounted = window.DataViewHost.mount(root, { loader, ...opts });
  await mounted.ready;
  assert.equal(mounted.state.error, '');
  return mounted.state;
}

test('an addressed file mounts the real viewer directly and preserves its content ref', async () => {
  const seen = [];
  await mount({ src: 'other/repo@content-branch:docs/readme.md', onItem: (item, ref) => seen.push({ item, ref }) });
  const viewer = root.querySelector('#dv-viewer').__viewer;
  assert.equal(root.querySelector('iframe'), null);
  assert.equal(viewer.mode, 'preview');
  assert.equal(viewer.fileContext.repo, 'other/repo');
  assert.equal(viewer.fileContext.ref, 'content-branch');
  assert.equal(seen[0].ref, 'content-branch');
  assert.match(root.textContent, /Addressed/);
});

test('an address that names no branch is read at the repository\'s own default one', async () => {
  gh.requests.length = 0;
  await mount({ src: 'other/repo:old/notes.md' });
  assert.match(root.textContent, /Notes/);
  const reads = gh.requests.filter(r => r.path === 'contents/old/notes.md');
  assert.deepEqual(reads.map(r => r.query.ref), [undefined], 'GitHub picks the branch where the request names none');
});

test('an envelope retains notes, item selection, and local identity for inline items', async () => {
  const addresses = [], seen = [];
  const payload = { kind: 'data-view/1', title: 'Bundle', note: 'Bundle note', items: [
    { name: 'first.md', content: '# First\n', note: 'Item note' },
    { src: 'other/repo@content-branch:docs/readme.md' },
  ] };
  const state = await mount({ text: JSON.stringify(payload), item: 'readme.md', onItem: item => seen.push(item.spec), onAddress: name => addresses.push(name) });
  assert.equal(state.sel, 1);
  assert.equal(state.hasNotes, true);
  assert.equal(seen[0].repo, 'other/repo');
  await state.open(0);
  assert.equal(seen[1], null);
  assert.equal(root.querySelector('#dv-viewer').__viewer.fileContext.local, true);
  assert.deepEqual(addresses, ['readme.md', 'first.md']);
  assert.match(root.textContent, /Bundle note/);
});

test('notes start tucked away on a phone, and the info button shows them', async () => {
  await mount({ text: JSON.stringify({ kind: 'data-view/1', title: 'Bundle', note: 'Bundle note', items: [
    { name: 'first.md', content: '# First\n', note: 'Item note' }, { name: 'second.md', content: '# Second\n' },
  ] }) });
  const notes = ['Bundle note', 'Item note'].map(text => [...root.querySelectorAll('p')].find(p => p.textContent === text));
  const tucked = () => notes.map(p => p.classList.contains('hidden'));
  assert.deepEqual(tucked(), [true, true], 'both notes start tucked away');
  root.querySelector('header button').click();
  await window.Alpine.nextTick();
  assert.deepEqual(tucked(), [false, false], 'and the button shows both');
});

test('a real item-strip click uses the host viewer rather than the clicked button', async () => {
  const state = await mount({ text: JSON.stringify({ kind: 'data-view/1', items: [
    { name: 'first.md', content: '# First\n' }, { name: 'second.md', content: '# Second\n' },
  ] }) });
  const buttons = [...root.querySelectorAll('button')];
  const second = buttons.find(button => button.textContent.trim() === 'second.md');
  assert.ok(second);
  second.click();
  await until(() => root.querySelector('.prose')?.textContent.includes('Second'), 'the clicked item render');
  assert.equal(state.error, '');
  assert.equal(root.querySelector('#dv-viewer').__viewer.file, 'second.md');
  assert.match(root.querySelector('.prose').textContent, /Second/);
});

test('an invalid item address names the fallback without adding an address when none was requested', async () => {
  const text = JSON.stringify({ items: [{ name: 'first.md', content: '# First' }, { name: 'second.md', content: '# Second' }] });
  const addresses = [];
  await mount({ text, item: 'missing.md', onAddress: item => addresses.push(item) });
  assert.deepEqual(addresses, ['first.md']);
  addresses.length = 0;
  await mount({ text, onAddress: item => addresses.push(item) });
  assert.deepEqual(addresses, []);
});

test('direct Markdown cannot install shell CSS and HTML preview stays sandboxed', async () => {
  await mount({ text: '# Title\n\n<style>body{display:none}</style>\n\n<div class="[body:has(&)]:hidden fixed inset-0" style="position:fixed;inset:0">Cover</div>\n' });
  assert.equal(root.querySelector('style'), null);
  assert.equal(root.querySelector('.prose [style]'), null);
  assert.equal(root.querySelector('.prose [class]'), null);
  assert.match(window.ViewRegistry.markdownHtml('```js\nconst x = 1;\n```', true), /class="language-js"/);
  assert.match(root.querySelector('.prose').getAttribute('style'), /contain:layout style paint/);
  assert.equal(window.document.getElementById('shell').textContent, 'Shell');
  const preview = window.ViewRegistry.modules.find(m => m.id === 'preview');
  window.URL.createObjectURL = () => 'blob:html-preview';
  const html = preview.render({ ext: 'html', content: '<html><script>1</script></html>', isolateCss: true });
  assert.match(html, /sandbox="allow-scripts allow-modals"/);
  assert.doesNotMatch(html, /allow-same-origin/);
});

test('a late item fetch cannot replace the selected item', async () => {
  const slow = Promise.withResolvers();
  answer = slow.promise;
  const state = await mount({ text: JSON.stringify({ kind: 'data-view/1', items: [
    { name: 'local.md', content: '# Local\n' }, { src: 'other/repo@content-branch:docs/readme.md' },
  ] }) });
  const pending = state.open(1);
  await state.open(0);
  slow.resolve('# Late\n');
  await pending;
  assert.equal(root.querySelector('#dv-viewer').__viewer.file, 'local.md');
  assert.match(root.textContent, /Local/);
});
