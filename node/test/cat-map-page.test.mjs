// pages/cat-map.html: another answer in the address is drawn in the same tab, an answer
// that comes late is not drawn over it, and one that cannot be read says why.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { openPage } from './open-page.mjs';

const { window } = makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/cat-map.html' });
const wait = {};
window.fetch = globalThis.fetch = async (u) => { await wait[u]; return /none/.test(u) ? { ok: false, status: 404 } : { ok: true, json: async () => ({ title: 'Answer ' + u }) }; };

test('another answer in the address is drawn, and a late one is not drawn over it', async () => {
  const p = await openPage(window, 'cat-map.html', { gh: fakeGH(), hash: '#src=a.json' });
  const go = async (src) => { window.history.replaceState(null, '', '#src=' + src); window.dispatchEvent(new window.Event('hashchange')); await tick(); };
  await p.says('Answer a.json');
  let come;
  wait['slow.json'] = new Promise((r) => { come = r; });
  await go('slow.json');
  const late = p.data().load('tap');
  await go('b.json');
  await p.says('Answer b.json');
  come();
  await late;
  assert.ok(p.shows('Answer b.json') && !p.shows('Answer slow.json'));
  await go('none.json');
  await until(() => p.shows('No answer at none.json') && !p.shows('Answer b.json'), 'the reason');
});
