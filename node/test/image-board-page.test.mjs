// pages/image-board.html, the form for a choice among found images: the picks
// and the note outlive a reload, a word being typed outlives an answer that
// arrives, a second answer is never added unnoticed, and a refused read or
// search is said.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { openPage } from './open-page.mjs';

const { window } = makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/image-board.html' });
const { document } = window;
const CALL = 'me/store:user-calls/a.json', LOG = 'me/store:user-calls/a.answers.jsonl', HASH = '#user-call=' + CALL;
const line = (n) => JSON.stringify({ answer: 'Picked', by: 'me', at: '2026-12-01T00:00:00Z', note: '', picks: Array.from({ length: n }, (_, i) => ({ id: 'iconify a:p' + i, href: '' })) }) + '\n';
const store = (files = {}) => fakeGH({ files: { [CALL]: { id: 'a', question: 'Which?', board: { q: ['gem'], src: 'icons' } }, ...files }, answers: { '/user': { login: 'me' } } });
// The icon search: every request it is asked, answered by `reply`.
let asked = [], reply;
const icons = (url) => url.includes('/search?') ? { icons: ['a:one', 'a:two', 'b:three'] }
  : { icons: Object.fromEntries(new URL(url).searchParams.get('icons').split(',').map((n) => [n, { body: '<path/>' }])) };
window.fetch = async (url) => { asked.push(url); const got = await reply(url); return typeof got === 'number' ? { ok: false, status: got } : { ok: true, status: 200, json: async () => got }; };
const open = (gh, o) => { asked = []; reply = icons; return openPage(window, 'image-board.html', { gh, needs: ['kits/call-answer.js'], ...o }); };
const tile = async (id) => { await until(() => document.querySelector(`#grid [data-id="${id}"]`), 'the icon ' + id); return document.querySelector(`#grid [data-id="${id}"]`); };
const type = (el, text) => { el.focus(); el.value = text; el.dispatchEvent(new window.Event('input', { bubbles: true })); };
const note = () => document.getElementById('note');

test('the note and the picks not sent yet are there after a reload, over an answer already sent', async () => {
  window.localStorage.clear();
  const gh = store({ [LOG]: line(1) });
  const p = await open(gh, { hash: HASH });
  (await tile('iconify a:one')).click();
  type(note(), 'the first one');
  const q = await open(gh, { hash: HASH });
  await q.says('2 picked');
  assert.equal(note().value, 'the first one');
  await q.tap('Send again');
  await q.says('Sent 2');
  assert.equal(gh.files[LOG].trim().split('\n').length, 2);
  assert.equal(Object.keys(window.localStorage).filter((k) => k.startsWith('image-board:')).length, 0, 'and nothing is kept once it is sent');
  assert.deepEqual(p.notes, []);
});

test('picks kept before the note was kept too are still read', async () => {
  window.localStorage.clear();
  window.localStorage.setItem('image-board:' + CALL, JSON.stringify([{ id: 'iconify a:one', href: 'x', img: '' }]));
  await (await open(store(), { hash: HASH })).says('1 picked');
});

test('a word typed in the search box, and the caret in the note, stay when an answer arrives', async () => {
  window.localStorage.clear();
  let go; const wait = new Promise((r) => { go = r; });
  const p = await open(store(), { hash: HASH });
  await tile('iconify a:one');
  reply = async (url) => { await wait; return icons(url); };
  const add = () => document.querySelector('#add input');
  add().value = 'ruby';
  add().form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal(add().value, '', 'a word taken leaves the box');
  add().focus(); add().value = 'sapp';
  const box = add();
  go();
  await until(() => document.querySelectorAll('#grid [data-id="iconify a:one"]').length === 2, 'the second search');
  assert.deepEqual([add().value, document.activeElement === box], ['sapp', true]);
  type(note(), 'half a no');
  const field = note();
  (await tile('iconify a:two')).click();
  await tick();
  assert.deepEqual([note() === field, field.value, document.activeElement === field], [true, 'half a no', true]);
  assert.deepEqual(p.notes, []);
});

test('an answer given elsewhere since the page was read stops the send, and Send again adds one', async () => {
  window.localStorage.clear();
  const gh = store(), p = await open(gh, { hash: HASH });
  (await tile('iconify a:one')).click();
  gh.files[LOG] = line(3);
  await p.tap('Send');
  await p.says('Not sent: it was answered since this page read it');
  assert.equal(gh.files[LOG], line(3));
  await p.tap('Send again');
  await p.says('Sent 1');
  assert.equal(gh.files[LOG].trim().split('\n').length, 2);
});

test('a call that could not be read says why and is read again at a tap, and one that is no address searches nothing', async () => {
  window.localStorage.clear();
  const gh = store({ [CALL]: 503 }), p = await open(gh, { hash: HASH });
  await p.says('The call could not be read: GitHub had a fault of its own (503)');
  assert.ok(!p.shows('It needs your GitHub token'), 'with a token saved');
  assert.equal(p.notes[0].why, 'The call is not shown');
  gh.files[CALL] = store().files[CALL];
  await p.tap('Try again');
  await p.says('Which?');
  await tile('iconify a:one');
  await (await open(gh, { hash: '#user-call=nonsense' })).says('Not a call address: nonsense');
  assert.deepEqual(asked, []);
});

test('a page still reading its call says so', async () => {
  window.localStorage.clear();
  let go; const gh = store(), call = gh.files[CALL];
  gh.files[CALL] = () => new Promise((r) => { go = () => r(call); });
  const p = await open(gh, { hash: HASH });
  assert.equal(document.querySelectorAll('#grid .loading').length, 1);
  go();
  await p.says('Which?');
});

test('icon sets that could not be read are counted, not called an empty search', async () => {
  window.localStorage.clear();
  const p = await open(store(), { hash: '#q=gem' });
  await tile('iconify a:one');
  reply = (url) => url.includes('/search?') ? icons(url) : 503;
  document.querySelector('#add input').value = 'ruby';
  document.querySelector('#add').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await p.says('2 icon sets could not be read');
  assert.ok(!p.shows('Nothing found.'));
  assert.equal(p.notes.length, 2);
});

test('the box that posts on a pull request says when its repository is public', async () => {
  const label = () => document.getElementById('post')?.closest('label').textContent.trim().replace(/\s+/g, ' ');
  for (const [repo, says] of [[{ private: false }, 'Post on #12 public'], [{ private: true }, 'Post on #12']]) {
    let read = 0;
    await open(fakeGH({ files: { [CALL]: { id: 'a', question: 'Which?', pr: 'me/shown#12', board: { q: ['gem'], src: 'icons' } } },
      answers: { '/user': { login: 'me' }, '/repos/me/shown': () => { read++; return repo; } } }), { hash: HASH });
    await until(() => read, 'the repository to have been read');
    await tile('iconify a:one');
    await until(() => label() === says, says);
  }
});

test('a pick in the row says that it is removed, and is marked with its tile', async () => {
  window.localStorage.clear();
  await open(store(), { hash: '#q=gem' });
  (await tile('iconify a:one')).click();
  await until(() => document.querySelector('#act [data-id]'), 'the row of picks');
  const pick = () => document.querySelector('#act [data-id="iconify a:one"]');
  assert.equal(pick().getAttribute('aria-label'), 'Remove one');
  const over = (type) => document.querySelector('#grid [data-id="iconify a:one"]').dispatchEvent(new window.Event(type, { bubbles: true }));
  over('pointerover');
  assert.ok(pick().hasAttribute('data-same'));
  over('pointerout');
  assert.ok(!pick().hasAttribute('data-same'));
  pick().click();
  await until(() => !pick(), 'the pick to go');
});
