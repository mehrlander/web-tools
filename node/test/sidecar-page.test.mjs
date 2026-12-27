// pages/sidecar.html, the companion of one session: what GitHub refused is named
// with a way to read it again, only a 404 counts as nothing there, no older
// thing stands as the latest, and one session's answer is never drawn under
// another.
import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { openPage } from './open-page.mjs';

const { window } = makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/sidecar.html' });
window.indexedDB = globalThis.indexedDB;
const STORE = 'mehrlander/web-tools-private', DAY = new Date().toISOString().slice(0, 10), [Y, M] = DAY.split('-');
const at = (min) => new Date(Date.now() - min * 60000).toISOString();
const SIG = (id) => `${STORE}@background:sessions/activity/${DAY}/${id}.json`, REC = (id) => `${STORE}:sessions/${Y}/${M}/${DAY}-${id}.json`;
const TOPICS = (id) => `${STORE}@background:sessions/topics/${Y}/${M}/${DAY}-${id}.json`, SHARD = (n) => `${STORE}:sessions/shards/${n}.json`;
const signal = (id) => ({ id, state: 'idle', updatedAt: at(2), response: 'Reply of ' + id, agent: 'https://claude.ai/code/session_01' + id });
const record = (id) => ({ short: id, agent_session: 'session_01' + id, prompts: [{ at: at(30), text: 'First of ' + id }, { at: at(20), text: 'Latest of ' + id }] });
const store = (files = {}) => fakeGH({
  files: {
    [STORE + ':state/session-menu.json']: { recent: [['aaaa1111', at(60), 'Ask of a']] },
    [SIG('aaaa1111')]: signal('aaaa1111'), [SIG('bbbb2222')]: signal('bbbb2222'), [REC('aaaa1111')]: record('aaaa1111'), [REC('bbbb2222')]: record('bbbb2222'),
    [STORE + ':user-calls/aaaa1111-q.json']: { id: 'aaaa1111-q', question: 'Which one?', status: 'open', created: at(10) },
    [STORE + ':user-calls/aaaa1111-done.json']: { id: 'aaaa1111-done', question: 'Answered already?', status: 'open', created: at(15) },
    [STORE + ':user-calls/aaaa1111-done.answers.jsonl']: '{"answer":"Yes"}\n',
    [TOPICS('aaaa1111')]: { analyzed_at: at(1), asks: [{ kind: 'choice-needed', at: at(25), line: 'Passed ask' }, { kind: 'choice-needed', at: at(5), line: 'Standing ask' }] },
    ...files,
  },
});
const NEEDS = ['kits/last-write.js', 'kits/kept-files.js', 'kits/user-calls.js', 'kits/closing-state.js'];
async function open(gh, id = 'aaaa1111', o) {
  const p = await openPage(window, 'sidecar.html', { gh, hash: id && '#id=' + id, needs: NEEDS, ...o });
  if (o?.token !== '') await until(() => p.data().short && !p.data().busy && !p.data().listing, 'the session and the list');
  return p;
}

test('a session shows its latest prompt, its open calls and the asks still standing', async () => {
  const p = await open(store()), d = p.data();
  await p.says('Latest of aaaa1111');
  assert.equal(d.left, null);
  assert.deepEqual([[...d.calls].map((c) => c.id), [...d.asks].map((a) => a.line)], [['aaaa1111-q'], ['Standing ask']]);
  assert.equal(d.sessions.length, 2);
  // The picker leads with the words that name a session, its id alone where it has none.
  d.names = { x1: '**Mend** the pages' };
  assert.deepEqual([d.label({ id: 'x1' }), d.label({ id: 'x2' })], ['Mend the pages · no recent signal', 'x2 · no recent signal']);
  // A prompt the timer reads settles an ask older than it.
  d.prompts = [{ at: at(1), text: 'Newer' }, ...d.prompts];
  assert.equal(d.asks.length, 0);
});

test('with every read refused the page says what it could not read, and reads it again at a tap', async () => {
  const gh = store();
  gh.answers['**'] = 503;
  const p = await open(gh), d = p.data();
  assert.match(d.left.text, /^Could not be read: /);
  await p.says('Could not be read: the live signal');
  for (const what of ['the live signal', 'the prompts', 'the open calls', "Gemini's reading", "the sessions' names", 'the sessions of ' + DAY]) assert.ok(d.left.tip.includes(what + ': GitHub had a fault of its own (503)'), what + ' in ' + d.left.tip);
  assert.ok(p.notes.length >= 6);
  delete gh.answers['**'];
  await p.tap(p.visible('main button').find((b) => b.textContent.includes('Read again')));
  await p.says('Latest of aaaa1111');
  await until(() => !d.left, 'the list to be read too');
});

test('a session with no signal, topic file or record is quiet, not failed', async () => {
  const p = await open(store(), 'cccc3333'), d = p.data();
  assert.deepEqual([d.left, p.notes.length, d.prompts.length], [null, 0, 0]);
  assert.equal(p.visible('a[aria-label="Open the session"]').length, 0, 'and no link that leads nowhere');
});

test('a part of a long record that could not be read does not leave an older prompt as the latest', async () => {
  const part = (text, min) => ({ ops: { prompts: [{ rows: [{ at: at(min), text }] }] } });
  const gh = store({ [REC('aaaa1111')]: { short: 'aaaa1111', shards: [{ path: 'sessions/shards/1.json' }, { path: 'sessions/shards/2.json' }] },
    [SHARD(1)]: part('Older', 900), [SHARD(2)]: 503 });
  const p = await open(gh), d = p.data();
  assert.equal(d.prompts.length, 0);
  assert.ok(d.left.tip.includes('the prompts'));
  gh.files[SHARD(2)] = part('Newest', 9); gh.files[SHARD(1)] = 503;
  await d.open('aaaa1111');
  assert.deepEqual([[...d.prompts].map((x) => x.text), d.left.text], [['Newest'], 'Could not be read: earlier prompts']);
});

test('a slow answer for the session picked before is dropped', async () => {
  let go; const gh = store(), rec = gh.files[REC('aaaa1111')];
  const p = await open(gh, 'bbbb2222'), d = p.data();
  gh.files[REC('aaaa1111')] = () => new Promise((r) => { go = () => r(rec); });
  const first = d.pick('aaaa1111');
  await until(() => go, 'the record to be asked for');
  await d.pick('bbbb2222');
  go(); await first; await tick();
  assert.deepEqual([d.short, d.prompts[0].text, d.calls.length, d.busy], ['bbbb2222', 'Latest of bbbb2222', 0, false]);
});

test('the session named is read before the list, and without a token the page says so and asks nothing', async () => {
  const gh = store();
  await open(gh);
  const first = (re) => gh.requests.findIndex((r) => re.test(r.path));
  assert.ok(first(/sessions\/activity\/[\d-]+\/aaaa1111\.json$/) < first(/session-menu\.json$/));
  const none = store(), p = await open(none, 'aaaa1111', { token: '' });
  await p.says('this browser has no GitHub token saved');
  assert.deepEqual(none.requests, []);
});

test('the draft is kept as it is typed, and a refused copy is marked', async () => {
  const gh = store(), p = await open(gh), d = p.data(), box = p.visible('textarea')[0];
  box.value = 'Half a thou'; box.dispatchEvent(new window.Event('input', { bubbles: true }));
  await d.pick('bbbb2222');
  await d.pick('aaaa1111');
  assert.equal(d.draft, 'Half a thou');
  window.copy.text = async () => false;
  await d.copy('x', 'draft');
  await until(() => p.button('Copy draft').querySelector('.ph-warning'), 'the refusal');
});
