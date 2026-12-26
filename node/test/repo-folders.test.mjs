// alpineComponents/repo-folders.js: the folder panel beside the Repos cards,
// over one small tree: the figure's arcs, the contents of the picked folder,
// the terms ring, and what it says when a read fails.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, readerSettles, startAlpine, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const HUB = 'mehrlander/web-tools', GLOSSARY = HUB + ':docs/glossary/senses.csv';
const { window } = makeWindow({ url: 'https://localhost/app/?view=map&tab=estate&use=claude/x' });
const gh = fakeGH({ files: {
  [HUB + ':README.md']: 'x', [HUB + ':lib/a.js']: 'x', [HUB + ':lib/kits/b.js']: 'x', [HUB + ':lib/kits/c.js']: 'x', [HUB + ':docs/d.md']: 'x',
  [GLOSSARY]: 'term,home,status,gloss\nkit,lib/kits/b.js,current,A file\nold,lib/a.js,retired,Gone\nrepo,README.md,,The whole',
} });
window.GH = gh.GH;
const noted = [], followed = [];
window.__note = (e, about) => noted.push(about.why);
window.LinkRoute = { follow: (e) => { e.preventDefault(); followed.push(e.currentTarget.getAttribute('href')); } };
await startAlpine(window, ['lib/kits/csv.js', 'lib/alpineComponents/repo-folders.js']);
const { el, data } = await mount(window, 'repoFolders()');
const node = (path) => [...el.querySelectorAll('svg [data-i]')].find((g) => g.getAttribute('aria-label') === path);

test('the figure gives each folder its files, and the list the picked folder, one level at a time', async () => {
  await data.pick(HUB); await until(() => node('lib/kits'), 'the figure');
  const at = (p) => data.figure.nodes.find((n) => n.path === p);
  assert.deepEqual(['', 'lib', 'lib/kits', 'docs'].map((p) => [at(p).depth, at(p).files]), [[0, 6], [1, 3], [2, 2], [1, 2]]);
  assert.ok(at('lib').span > at('docs').span && at('lib/kits').a0 >= at('lib').a0 && at('lib/kits').a1 <= at('lib').a1 + 1e-9);
  const was = node('lib');
  was.focus();
  was.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await until(() => node('lib') !== was && window.document.activeElement === node('lib'), 'the picked folder keeps the focus');
  assert.deepEqual([data.contents.dirs.map((d) => d.path + ' ' + d.files).join(), data.contents.files.map((f) => f.name).join()], ['lib/kits 2', 'a.js']);
});

test('a step of the breadcrumb goes back to that folder', async () => {
  const button = (name) => [...el.querySelectorAll('[data-part="list"] button')].find((b) => b.textContent.trim().split(/\s+/)[0] === name);
  const listed = () => [...el.querySelectorAll('[data-part="list"] li')].map((li) => li.textContent.trim().split(/\s+/)[0]).join();
  button('kits').click();
  await until(() => listed() === 'b.js,c.js', 'the folder in it');
  button('lib').click();
  await until(() => listed() === 'kits,a.js', 'the folder above');
});

test('Files opens the picked folder in the app that is open, in the build it runs', () => {
  el.querySelector('a[href*="view=files"]').click();
  assert.deepEqual(followed, ['?repo=' + HUB + '&view=files&path=lib&use=claude/x']);
});

test('a term sits at the folder of its home, and a glossary that failed is asked for again', async () => {
  const text = gh.files[GLOSSARY]; gh.files[GLOSSARY] = 503;
  await data.toggleRing(); assert.match(data.sensesErr, /Could not read the glossary/);
  gh.files[GLOSSARY] = text;
  await data.toggleRing(); await data.toggleRing();
  assert.equal(data.sensesErr, '');
  assert.equal(data.terms.map((t) => t.term + '@' + t.node.path).sort().join(), 'kit@lib/kits,repo@', 'a retired sense is left out');
});

test('a tree that could not be read says so, and is read again on asking', async () => {
  noted.length = 0; let down = true;
  gh.answers['git/trees/**'] = () => down ? 502 : undefined;
  await data.pick('me/b');
  assert.match(await readerSettles(el), /Could not read the tree/);
  assert.deepEqual(noted, ['the folders of me/b are not drawn']);
  down = false; gh.files['me/b:x/y.md'] = 'x';
  el.querySelector('[data-tree-err] button').click();
  await until(() => node('x'), 'the tree');
  assert.doesNotMatch(await readerSettles(el), /Could not read|truncated/);
  gh.answers['git/trees/**'] = { tree: [{ path: 'z/y.md', type: 'blob', size: 1 }], truncated: true };
  await data.pick('me/large');
  await until(() => node('z'), 'the part of the tree there is');
  assert.match(await readerSettles(el), /GitHub truncated this tree, so the map is partial/);
});
