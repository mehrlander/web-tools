// pages/idea-board.html: a link to another board, followed in the same tab, draws that
// board, and a change of anything else in the address leaves the one on the screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { openPage } from './open-page.mjs';

const { window } = makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/idea-board.html' });
const read = [];

test('another board in the address is drawn', async () => {
  const FILE = 'alpineComponents/idea-board.js';   // the board itself is idea-board.test.mjs's
  const p = await openPage(window, 'idea-board.html', { gh: fakeGH(), hash: '#src=me/home:a.json', needs: [FILE],
    loads: { [FILE]: () => window.document.addEventListener('alpine:init', () => window.Alpine.data('ideaBoard', () => ({ init() { read.push(window.location.hash); } }))) } });
  await until(() => read.length, 'the first board');
  const go = (hash) => { window.history.replaceState(null, '', hash); window.dispatchEvent(new window.Event('hashchange')); };
  go('#src=me/home:a.json&at=2');
  go('#src=me/home:b.json');
  await until(() => read.length > 1, 'the second board');
  assert.deepEqual(read, ['#src=me/home:a.json', '#src=me/home:b.json']);
  assert.equal(p.root.ownerDocument.querySelectorAll('[x-data="ideaBoard()"]').length, 1);
});
