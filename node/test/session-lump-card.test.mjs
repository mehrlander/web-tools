// lib/kits/session-render.js: the Turns tab's card (card() with o.lump), which
// draws an exchange as the ask, one fold per stretch of work, the messages
// between sessions, and the final reply.
//
// Held here: calls after the final reply fold and address like the calls
// before it; a search marks the messages it matched; only the session tool's
// send_message is a message to another session, and only a session's id is
// linked; and each clock is the reader's own, not the record's UTC.
//
// The process runs in Los Angeles, since a clock cut from the UTC instant
// reads the same as a local one in a UTC container.

process.env.TZ = 'America/Los_Angeles';

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, runLib } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><body></body>' });
window.chatRender = {
  ready: async () => {},
  message: (t) => {
    const n = window.document.createElement('div');
    n.setAttribute('data-role', t.role);
    n.textContent = (t.ts ? t.ts + ' ' : '') + (t.md || '');
    return n;
  },
};
runLib(window, 'lib/kits/repo-address.js', 'lib/kits/closing-state.js', 'lib/kits/session-render.js', 'lib/kits/turn-views.js');
const { turns, card, isSend, clockOf } = window.sessionRender;

const at = (s) => `2026-12-01T18:05:${String(s).padStart(2, '0')}Z`;
const SEND = 'mcp__claude-code-remote__send_message';
const call = (s, name, input = {}) => ({ at: at(s), name, arg: '', input, ok: true });
const record = (calls, extra = {}) => ({
  schema: 18, exchanges: 1, prompts_stored: 1,
  prompts: [{ at: at(0), text: 'Check the budget table' }],
  replies: [{ at: at(10), text: 'The budget table is right.' }],
  calls, ...extra,
});
const draw = async (r, o = {}) => {
  const host = window.document.createElement('div');
  await card(turns(r), host, { lump: true, ...o });
  return host;
};
// One word per block of the card: a message's role, `fold`, or a peer row's way.
const shape = (host) => [...host.children].map((n) => n.getAttribute('data-role')
  || (n.hasAttribute('data-lump') ? 'fold' : n.hasAttribute('data-peer') ? 'peer ' + n.getAttribute('data-peer') : n.tagName));

test('calls after the final reply fold as the calls before it do', async () => {
  const before = await draw(record([call(2, 'Bash'), call(3, 'Read')]));
  assert.deepEqual(shape(before), ['user', 'fold', 'assistant']);
  const after = await draw(record([call(12, 'Bash'), call(13, 'Read'), call(14, 'Bash')]));
  assert.deepEqual(shape(after), ['user', 'assistant', 'fold']);
  assert.match(after.lastChild.textContent, /^3 tool calls/);
});

test('a message sent after the final reply keeps its To row', async () => {
  const host = await draw(record([call(12, 'Bash'), call(13, SEND, { session_id: 'session_01Other', message: 'Done.' }), call(14, 'Bash')]));
  assert.deepEqual(shape(host), ['user', 'assistant', 'fold', 'peer out', 'fold']);
  assert.match(host.querySelector('[data-peer=out]').textContent, /Done\./);
});

test("an owner's message before any work heads the card beside the launch message", async () => {
  const launch = { at: at(-0), kind: 'harness', body: '<cross-session-message from-session="session_01Boss">Start on the table.</cross-session-message>' };
  const r = record([call(5, 'Bash')], { injected: [launch], prompts: [{ at: at(3), text: 'Leave the totals alone' }] });
  const host = await draw(r, { spawn: { peer: 'session_01Boss' } });
  assert.deepEqual(shape(host), ['peer in', 'user', 'fold', 'assistant']);
  assert.match(host.children[1].textContent, /Leave the totals alone/);
});

test("Antigravity's send_message names no session, so it is work like the rest", async () => {
  const own = call(3, 'send_message', { Message: 'Take part two.', Recipient: 'worker-2' });
  assert.equal(isSend(own), false);
  assert.equal(isSend(call(3, 'send_message', { session_id: 'session_01Other' })), true);
  assert.deepEqual(shape(await draw(record([own]))), ['user', 'fold', 'assistant']);
});

test('the footer sets code aside before it reads bold', async () => {
  const footer = window.document.createElement('div');
  await draw(record([], { replies: [{ at: at(10), text: 'Done.\n\n`12/1 10:05` read `lib/**/a.js` and `node/**/b.js`' }] }), { footer });
  assert.deepEqual([...footer.querySelectorAll('code')].map((n) => n.textContent), ['12/1 10:05', 'lib/**/a.js', 'node/**/b.js']);
  assert.equal(footer.querySelector('strong'), null);
});

test('with a footer, the reply\'s close moves into it and the calls after the reply still follow it', async () => {
  const footer = window.document.createElement('div');
  const host = await draw(record([call(12, 'Bash')], { replies: [{ at: at(10),
    text: 'The table is right.\n\n`12/1 10:05am` 💬[1](https://x.test/t) `816k`\n\n🟢 **Ready to merge:** the branch.' }] }), { footer });
  assert.deepEqual(shape(host), ['user', 'assistant', 'fold']);
  assert.equal(host.children[1].textContent.replace(/^[\d:]+ /, ''), 'The table is right.');
  assert.equal(footer.querySelector('[data-turn-closing]').textContent, '🟢Ready to merge: the branch.');
  assert.equal(footer.querySelector('[data-turn-caption]').textContent, '12/1 10:05am 💬1', 'without its context figure');
});

test('a search marks the messages it matched, as the deck does', async () => {
  const marks = (host) => [...host.querySelectorAll('[data-session-prose-match]')].map((n) => n.getAttribute('data-role'));
  const r = record([call(2, 'Bash')]);
  assert.deepEqual(marks(await draw(r, { find: 'budget' })), ['user', 'assistant']);
  assert.deepEqual(marks(await draw(r, { find: 'budget', lump: false })), ['user', 'assistant'], 'the deck, for comparison');
  assert.deepEqual(marks(await draw(r)), [], 'no search, no mark');
});

test('a sentence matched inside a stretch is marked in the open fold', async () => {
  const r = record([call(2, 'Bash')], {
    replies: [{ at: at(1), text: 'Let me read the ledger.' }, { at: at(10), text: 'It is right.' }] });
  const host = await draw(r, { find: 'ledger' });
  const fold = host.querySelector('[data-lump]');
  assert.equal(fold.open, true, 'the stretch opens on the match');
  fold.dispatchEvent(new window.Event('toggle'));
  const hit = fold.querySelector('[data-session-prose-match]');
  assert.match(hit?.textContent || '', /read the ledger/);
});

test('a mail send is an ordinary call, and a session message is not', async () => {
  assert.equal(isSend({ name: SEND }), true);
  for (const name of ['mcp__Gmail__send_message', 'mcp__Slack__send_message', 'SendMessage', '']) assert.equal(isSend({ name }), false, name);
  const r = record([call(2, 'mcp__Gmail__send_message', { to: ['a@example.com'] }), call(3, 'Bash')]);
  assert.deepEqual(shape(await draw(r)), ['user', 'fold', 'assistant']);
  assert.equal(window.TurnViews.of(r, 1).peers, 0, 'nor does the turn count it as a message');
  assert.equal(window.TurnViews.of(record([call(2, SEND)]), 1).peers, 1);
});

test('only a session id is linked', async () => {
  const to = async (session_id) => (await draw(record([call(2, SEND, { session_id, message: 'Done.' })]))).querySelector('[data-peer=out]');
  const parent = await to('@parent');
  assert.equal(parent.querySelector('a'), null, 'claude.ai/code/@parent is no page');
  assert.match(parent.textContent, /To\s*parent session/);
  assert.equal((await to('session_01Other')).querySelector('a').getAttribute('href'), 'https://claude.ai/code/session_01Other');
  assert.equal((await to('')).querySelector('a'), null);
});

test('a turn prints the reader\'s clock', async () => {
  assert.equal(clockOf('2026-12-01T18:05:00Z'), '10:05:00');
  assert.equal(clockOf(''), '');
  assert.equal(clockOf('not a time'), '');
  const r = record([call(2, SEND, { session_id: 'session_01Other', message: 'Done.' })], {
    relayed: [{ at: at(4), origin: 'another Claude session', from_session: 'session_01Peer', text: 'Hello' }] });
  assert.deepEqual([...new Set(turns(r).map((t) => t.ts.slice(0, 5)))].filter(Boolean), ['10:05']);
  assert.equal(window.TurnViews.peers(r)[0].ts, '10:05:04');
  assert.match((await draw(r)).querySelector('[data-role=user]').textContent, /^10:05:00/);
});
