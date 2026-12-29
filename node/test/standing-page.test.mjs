// pages/standing.html, a row for each standing session: a refusal does not read
// as "nothing waits on you", Read again asks GitHub again, and a call already
// answered is not one that waits.
import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { openPage } from './open-page.mjs';

const { window } = makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/standing.html' });
window.indexedDB = globalThis.indexedDB;
const STORE = 'mehrlander/web-tools-private', AT = new Date().toISOString(), DAY = AT.slice(0, 10), [Y, M] = DAY.split('-');
const row = (id, agent, o = {}) => ({ v: 30, id, agent, day: DAY, started: AT, ended: AT, branches: [], repos: [], spawned: [], ...o });
const INDEX = { generatedAt: AT, rows: [
  row('00000001', 'session_owner', { spawned: [['session_code', '🧱 Code', ['program-session', 'code'], AT]] }),
  row('aaaa1111', 'session_code', { branches: ['claude/x'], repos: [{ name: 'tools' }] })] };
const TOPIC = `${STORE}@background:sessions/topics/${Y}/${M}/${DAY}-aaaa1111.json`;
const store = (files = {}, answers = {}) => fakeGH({
  files: { [STORE + ':state/sessions.json']: INDEX, [TOPIC]: { topic_status: [{ status: 'open', waits_on: 'owner', waiting: 'Sign the wording' }] },
    [STORE + ':user-calls/aaaa1111-q.json']: { id: 'aaaa1111-q', question: 'Which?', status: 'open', created: AT },
    [STORE + ':user-calls/aaaa1111-done.json']: { id: 'aaaa1111-done', question: 'Done?', status: 'open', created: AT }, [STORE + ':user-calls/aaaa1111-done.answers.jsonl']: '{"answer":"Yes"}\n', ...files },
  answers: { 'pulls': [{ number: 5, title: 'Open work', html_url: 'https://example.com/5', head: { ref: 'claude/x' } }], ...answers } });
const NEEDS = ['last-write', 'kept-files', 'state-files', 'user-calls', 'watch-feed', 'closing-state'].map((k) => 'kits/' + k + '.js');
const loads = Object.fromEntries(['gz-payload', 'swipe-deck', 'chat-render', 'session-render', 'session-export'].map((k) => ['kits/' + k + '.js', null]));
async function open(gh) {
  window.dispatchEvent(new window.Event('web-tools:token-changed'));   // forgets what the page before held
  const p = await openPage(window, 'standing.html', { gh, needs: NEEDS, loads });
  await until(() => p.data().programs.length && !p.data().busy, 'the sessions');
  return p;
}

test('a row shows what waits on the owner, and a call with an answer does not', async () => {
  const d = (await open(store())).data(), [p] = d.programs;
  assert.deepEqual([[...p.waits], [...p.calls].map((c) => c.id), [...p.prs].map((x) => x.number), d.left], [['Sign the wording'], ['aaaa1111-q'], [5], null]);
});

test('what GitHub refused is named over the list, and Read again asks for all of it anew', async () => {
  const gh = store({ [TOPIC]: 503 }, { pulls: 403, [`git/trees/main:user-calls`]: 503 }), p = await open(gh), d = p.data();
  await d.load(true);   // the calls the first case read are held for the visit
  await p.says('Could not be read: ');
  for (const what of ['the topics of', 'the open calls', 'the pull requests of tools']) assert.ok(d.left.tip.includes(what), what + ' in ' + d.left.tip);
  assert.ok(p.notes.some((n) => n.why === 'Not shown: the open calls'));
  gh.files[TOPIC] = { topic_status: [] };
  Object.assign(gh.answers, { pulls: [] });
  delete gh.answers['git/trees/main:user-calls'];
  await p.tap(p.visible('[role="alert"] button').find((b) => b.textContent.includes('Read again')));
  await until(() => !d.busy, 'the second read');
  assert.equal(d.left, null);
  assert.equal(d.programs[0].calls.length, 1);
  delete gh.files[STORE + ':user-calls/aaaa1111-q.json'];
  await d.load(true);
  assert.equal(d.programs[0].calls.length, 0, 'a call closed since is gone');
});

test('closing the deck marks the session it was closed on', async () => {
  const d = (await open(store())).data();
  let deck;
  window.swipeDeck = globalThis.swipeDeck = { open: (o) => (deck = o) && {} };
  d.openDeck(0);
  assert.equal(d.last, '');
  deck.onClose();
  assert.equal(d.last, d.programs[0].id);
});
