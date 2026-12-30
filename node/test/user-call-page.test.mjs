// pages/user-call.html: a link to another call opens it in the same tab, and the words
// typed in the first and not sent are there when the reader comes back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { openPage } from './open-page.mjs';

const { window } = makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/user-call.html' });
window.ResizeObserver = globalThis.ResizeObserver = class { observe() {} disconnect() {} };
const call = (n) => ({ schema: 'user-call/1', id: 'c0ffee02-' + n, session: 'c0ffee02', kind: 'decision', question: 'Ship ' + n + '?', brief: 'Ready.', recommend: 'Ship it', options: ['Ship it', 'Wait'] });
const at = (n) => 'me/home:user-calls/c0ffee02-' + n + '.json';
const gh = fakeGH({ files: { [at('one')]: call('one'), [at('two')]: call('two') }, answers: { '/user': { login: 'me' } } });

test('another call opens in the same tab, and the words typed in the first are kept', async () => {
  const p = await openPage(window, 'user-call.html', { gh, hash: '#src=' + at('one'), needs: ['kits/user-calls.js', 'alpineComponents/user-call-form.js'] });
  const form = () => window.Alpine.$data(window.document.getElementById('mount'));
  const go = async (n) => { window.history.replaceState(null, '', '#src=' + at(n)); window.dispatchEvent(new window.Event('hashchange')); await until(() => window.document.title === 'Ship ' + n + '? · User call', 'the title of ' + n); };
  await until(() => window.document.title === 'Ship one? · User call', 'the first call');
  const first = form();
  first.talkDraft = 'not sent yet';
  await go('two');
  assert.deepEqual([form().c.id, form().talkDraft], ['c0ffee02-two', '']);
  await go('one');
  assert.deepEqual([form().c.id, form().talkDraft], ['c0ffee02-one', 'not sent yet']);
  form().c.question = 'Ship it now?';
  await until(() => p.shows('Ship it now?'), 'and the form still draws');
  assert.equal(p.data().src, at('one'));
});

test('the page says when the call shows, and that one which cannot be read has failed', async () => {
  let place;
  window.__loadPlace = (name, root, { rows }) => { place = { name, shows: () => root().querySelector(rows), failed: () => [...root().querySelectorAll('[data-shown="failed"]')].some((el) => el.style.display !== 'none') }; };
  const p = await openPage(window, 'user-call.html', { gh, hash: '#src=' + at('one'), needs: ['kits/user-calls.js', 'alpineComponents/user-call-form.js'] });
  await until(() => place?.shows(), 'the call');
  assert.deepEqual([place.name, place.failed()], ['page/user-call', false]);
  await openPage(window, 'user-call.html', { gh, hash: '#src=' + at('none'), needs: ['kits/user-calls.js', 'alpineComponents/user-call-form.js'] });
  await until(() => place.failed(), 'the message');
  assert.equal(place.shows(), null);
});

test('with no address the page takes one, a whole link included', async () => {
  const p = await openPage(window, 'user-call.html', { gh, hash: '', needs: ['kits/user-calls.js', 'alpineComponents/user-call-form.js'] });
  p.data().srcInput = 'https://mehrlander.github.io/web-tools/pages/user-call.html#src=' + at('two');
  p.data().open();
  await until(() => p.data().src === at('two'), 'the call');
});
