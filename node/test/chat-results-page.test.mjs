// pages/chat-results.html, a search of the chat archive: a search or a chat that
// cannot be read says why, and a file is read whatever its size or name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { openPage } from './open-page.mjs';

const { window } = makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/chat-results.html' });
const AT = 'me/chats:results/a.json', CHAT = 'me/chats:chats/long #1.md';
const SEARCH = { query: 'Where was it?', results: [{ id: 'r1', title: 'A long chat', provider: 'claude', source: { repo: 'me/chats', path: 'chats/long #1.md' } }] };
let ready, opened;
// The kit's place is taken by what the page asks of it.
const loads = { 'kits/chat-render.js': () => { window.chatRender = globalThis.chatRender = { ready: () => ready(), markdown: () => '', message: () => '', openTranscript: (m) => { opened = m; } }; }, 'kits/swipe-deck.js': null };
const open = (gh) => { ready = async () => {}; opened = null; return openPage(window, 'chat-results.html', { gh, hash: '#src=' + AT, loads }); };

test('a search that could not be read says why and is read again at a tap', async () => {
  const gh = fakeGH({ files: { [AT]: 503 } }), p = await open(gh);
  await p.says('The search results could not be read: GitHub had a fault of its own (503)');
  assert.ok(p.notes.some((n) => n.why === 'The search results are not shown'));
  gh.files[AT] = SEARCH;
  await p.tap('Try again');
  await p.says('Where was it?');
});

test('a renderer that does not load is said, not waited for', async () => {
  const gh = fakeGH({ files: { [AT]: SEARCH } }), fails = async () => { throw new Error('marked.umd.js did not load'); };
  loads['kits/url-params.js'] = () => { ready = fails; };
  const p = await openPage(window, 'chat-results.html', { gh, hash: '#src=' + AT, loads });
  delete loads['kits/url-params.js'];
  await p.says('The chats cannot be drawn: marked.umd.js did not load');
});

test('a chat is read past the size GitHub sends at once, and with a # in its name', async () => {
  // GitHub answers a file over 1 MB with no content, and its text comes by its sha.
  const gh = fakeGH({ files: { [AT]: SEARCH, [CHAT]: 'The whole chat.' }, answers: {
    'contents/chats/**': (r) => r.path.endsWith('long #1.md') ? { content: '', encoding: 'none', sha: 'big', size: 2e6 } : undefined,
    'git/blobs/big': { raw: Buffer.from('The whole chat.') } } });
  const p = await open(gh);
  await p.tap('Read the chat');
  await until(() => opened, 'the chat');
  assert.equal(opened, 'The whole chat.');
});
