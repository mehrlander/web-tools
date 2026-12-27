// alpineComponents/file-browser.js: a folder's files over a strip of slides,
// with the real picker beside it. What the strip's own scrolling does needs a
// page with a layout; here the reader moves by its arrows.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, startAlpine, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window } = makeWindow();
const gh = fakeGH({ files: { 'me/a:docs/README.md': 'hello', 'me/a:docs/b.md': 'far', 'me/a:docs/c.md': 'near', 'me/a:docs/d.md': 502 } });
window.GH = gh.GH;
const noted = [], shown = [];
window.__note = (e, about) => noted.push(about.why);
const Alpine = await startAlpine(window, ['lib/kits/repo-address.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/file-browser.js']);
Alpine.data('viewer', () => ({ init() { this.$el.__viewer = { show: (p, text) => shown.push(p + ': ' + text) }; } }));
Alpine.store('browser', { gh: new gh.GH({ token: 't' }) });
Alpine.data('dragSplitter', () => ({}));

test('a file that did not read is asked for again when the reader comes back to it', async () => {
  const { el, data } = await mount(window, "fileBrowser({ repo: 'me/a', dir: 'docs' })");
  await until(() => data.folderFiles.length === 4 && data.at === 3, 'the folder, on its README');
  const slide = () => el.querySelector('[data-slide="2"]');
  await until(() => /Could not load it/.test(slide().textContent), 'the failure of the file beside it');
  assert.deepEqual(noted, ['me/a:docs/d.md is not shown']);
  data.go(0); await until(() => shown.includes('docs/b.md: far'), 'the far file');
  gh.files['me/a:docs/d.md'] = 'back';
  data.go(2);
  await until(() => shown.includes('docs/d.md: back'), 'the file, read again');
  assert.doesNotMatch(slide().textContent, /Could not load it/);
  assert.equal(el.querySelectorAll('[data-fb-held] > [data-slot="2"]').length, 1, 'with one place for its held edits');
});
