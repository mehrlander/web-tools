// pages/standing.html, a row for each standing session: a refusal does not read
// as "nothing waits on you", Read again asks GitHub again, and a call already
// answered is not one that waits. A row opens its role's page
// (alpineComponents/standing-role.js): Work, Inquiries and Sessions.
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
const NEEDS = ['last-write', 'kept-files', 'state-files', 'user-calls', 'watch-feed', 'closing-state', 'programs', 'repo-sessions-cache', 'inquiry-records', 'panel-tip', 'swipe-deck', 'drag-splitter', 'linked-swiper'].map((k) => 'kits/' + k + '.js').concat('alpineComponents/standing-role.js');
async function open(gh, hash = '') {
  window.dispatchEvent(new window.Event('web-tools:token-changed'));   // forgets what the page before held
  const p = await openPage(window, 'standing.html', { gh, hash, needs: NEEDS });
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

// The roles as web-tools-private declares them, and what a role's page reads.
const B = 'session_0bach', OLD = 'session_0old', W1 = 'session_0w1', W2 = 'session_0w2';
const thread = (id, title, sessions, o = {}) => ({ id, title, goal: 'keep it', state: 'waiting', next: 'the owner picks', waits_on: 'owner', last_activity: AT, sessions, inquiries: [], ...o });
const record = (id, title, next_by, o = {}) => JSON.stringify({ id, title, status: 'open', opened: DAY, program: 'code', goal: 'a goal', questions: [{ n: 1, title: 'How', text: 'How so?' }],
  log: [{ date: DAY, author: 'x', text: 'Opened.', next: 'the next step.', next_by }], ...o });
const PROGRAM = (label) => ({ kind: 'program', label }), OWNER = { kind: 'owner', label: 'the owner' };
const ROLES = {
  [STORE + ':.web-tools.json']: { programs: [{ name: 'code', label: 'Code', emoji: '🧱', session: 'session_code', since: AT, path: 'programs/code' }],
    standing: [{ name: 'bach', label: 'Bach', emoji: '🎼', session: B, since: AT, page: 'personas/bach/role.md', past: [{ session: OLD, to: AT }] }] },
  [STORE + ':state/sessions.json']: { generatedAt: AT, rows: [
    row('bbbb2222', B, { exchanges: 9, state: 'choice', spawned: [[W1, 'worker: Draw it', [], AT], ['session_code', '🧱 Code', ['program-session'], AT]] }),
    row('bbbb1111', OLD, { spawned: [[W2, 'worker: Older job', [], AT]] }), row('aaaa1111', 'session_code'), row('dddd1111', W1, { state: 'clean' })] },
  [`${STORE}@background:sessions/workthreads/current.json`]: { workthreads: [
    thread('wt-1', 'Diagram kit', ['aaaa1111', 'bbbb2222']), thread('wt-2', 'Held edits', ['bbbb2222', 'eeee1111'], { inquiries: ['alpha-111111', 'held-edits-222222'] }),
    thread('wt-3', 'By the one before', ['bbbb1111']), thread('wt-4', 'Landed work', ['bbbb2222'], { state: 'landed' }), thread('wt-5', 'Not its own', ['aaaa1111'])] },
  [`${STORE}@background:state/session-topics.json`]: { sessions: { bbbb2222: { title: 'Conducting', summary: 'It conducted.', topic_status: [{ topic: 'Fan-out', status: 'open', waits_on: 'owner' }, { topic: 'Old', status: 'done' }] }, eeee1111: { title: 'A helper' } } },
  [STORE + ':inquiries/alpha-111111.json']: record('alpha-111111', 'Another matter', [PROGRAM('Code')]),
  [STORE + ':inquiries/held-edits-222222.json']: record('held-edits-222222', 'Held edits, shown', [OWNER, PROGRAM('Bach')]),
  [STORE + ':inquiries/first-333333.json']: record('first-333333', 'Bach first', [PROGRAM('Bach'), OWNER]),
  [STORE + ':inquiries/shut-444444.json']: record('shut-444444', 'Closed one', [PROGRAM('Bach')], { status: 'closed' }) };
const role = async (hash = '#role=bach') => {
  const p = await open(store(ROLES), hash), view = () => window.Alpine.$data(window.document.querySelector('[data-at="standing-role"]'));
  await until(() => window.document.querySelector('[data-at="standing-role"]') && !view().busy, "the role's page");
  await until(() => rows().length, 'its rows');
  return { p, view };
};
const $$ = (sel) => [...window.document.querySelectorAll(sel)], text = (n) => n.textContent.replace(/\s+/g, ' ').trim();
const rows = () => $$('[data-role-row]').map((r) => r.dataset.roleRow), groups = () => $$('[data-role-group]').map(text);

test('the declared roles are the rows, and a role no session holds has none', async () => {
  const d = (await open(store(ROLES))).data();
  assert.deepEqual([...d.programs].map((p) => p.program), ['code', 'bach']);
  assert.deepEqual([...d.programs[1].workers].map((w) => w.label), ['🧱 Code', 'Draw it']);
});

test('Work lists the open threads a holder took part in, those where one had the latest turn first', async () => {
  const { view } = await role();
  assert.deepEqual([rows(), groups()], [['wt-2', 'wt-3', 'wt-1'], ['Bach had the latest turn2', 'Another session had the latest turn1']]);
  const card = window.document.createElement('div');
  card.innerHTML = view().workCard(view().items()[0]);
  const links = [...card.querySelectorAll('a')];
  assert.deepEqual(links.map(text), ['Held edits, shown', 'Another matter', '🎼 Bach', 'A helper'].map((t) => t.replace('🎼 ', '🎼')), 'the inquiry whose title is nearest leads');
  assert.match(links[0].getAttribute('href'), /inquiry\.html#id=held-edits-222222$/);
  assert.match(text(card), /Keep it.*The owner picks/);
});

test('Inquiries lists the open records whose next step names the role, and Sessions who held it and what they started', async () => {
  const { p, view } = await role('#role=bach&tab=inquiries');
  assert.deepEqual([rows(), groups()], [['first-333333', 'held-edits-222222'], ['Bach moves next1', 'Another moves first1']]);
  assert.match(view().inquiriesCard(view().items()[0]), /The next step\./);
  await p.tap($$('[data-role-tab="sessions"]')[0]);
  await until(() => rows()[0] === B, 'the sessions');
  assert.deepEqual(groups(), ['Holds the role1', 'Held the role before1', 'Started by it3']);
  assert.deepEqual(rows(), [B, OLD, W1, 'session_code', W2]);
  assert.deepEqual($$('[data-role-row] [role=img]:first-child').map((e) => e.getAttribute('aria-label')), ['Standing session', 'Standing session', 'Worker session', 'Standing session', 'Worker session']);
  assert.match(view().sessionsCard(view().items()[0]), /It conducted\.[\s\S]*Fan-out/);
  assert.match(window.location.hash, /^#role=bach&tab=sessions/, 'the address follows the tab');
  assert.equal($$('[data-at="standing-role"] a[href*="user-call"], [data-at="standing-role"] a[href*="view=calls"]').length, 0, 'no call is listed');
});

test("a row opens its role's page, an address from before opens it too, and closing it marks the row", async () => {
  const p = await open(store(ROLES), '#open=bach'), d = p.data();
  await until(() => $$('[data-at="standing-role"]').length, 'the page the address names');
  assert.equal(d.role, 'bach');
  await p.tap($$('[aria-label="All standing sessions"]')[0]);
  await until(() => !d.role && !window.location.hash, 'the list again');
  assert.deepEqual([d.last, window.location.hash], [d.programs[1].id, '']);
  await p.tap($$('#p-code')[0]);
  await until(() => d.role === 'code');
  assert.equal(window.location.hash, '#role=code');
});
