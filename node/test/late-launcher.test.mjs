// A page whose launcher's file arrives after Alpine has started: the mount waits
// without an error, and the file starts it. Toss does this with a document
// address, where the renderer starts Alpine and the launcher loads beside it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, startAlpine, runLib, until } from './bootstrap.mjs';
import { FRAME } from './fab-source.mjs';
import { repoRoot } from '../repo-root.mjs';

test('Alpine meets the launcher\'s mount before its file, says nothing, and the file starts it', async () => {
  const { window, problems } = makeWindow({ html: '<!doctype html><html><body><div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/toss-render.html"></div></body></html>' });
  const line = readFileSync(path.join(repoRoot, 'lib/gh-boot.js'), 'utf8').match(/^.*window\.fab = .*$/m)[0];
  // Alpine is Node's own here, and looks a name up in Node's global as it would in a page's.
  // own way: the boot file starts by reading the network, so its one line is lifted out and run
  new Function('window', line)(globalThis);
  const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js'], { kits: false });
  const mount = window.document.querySelector('[x-data]');
  assert.equal(Alpine.$data(mount).openDrawer, undefined, 'empty until the file is in');
  assert.deepEqual(problems, []);
  runLib(window, FRAME);
  await until(() => mount.matches('[data-web-tools-fab]') || mount.querySelector('[data-fab-wrap]'), 'the launcher');
  assert.equal(typeof Alpine.$data(mount).openDrawer, 'function');
});
