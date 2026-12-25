// A search that could not read all it asks says so, and does not answer that
// there is nothing: the shared search core (lib/kits/estate-search.js) and the
// finder over it (alpineComponents/quick-find.js), on the real client with
// GitHub refusing one read at a time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeClock, makeWindow, mount, startAlpine, STATE_FILES, forgetFiles } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const REG = 'me/registry', SHA = '1b65a1985' + '0'.repeat(31);
const gh = fakeGH(), notes = [];
const { window } = makeWindow();
Object.assign(window, { GH: gh.GH, TOKEN: 't', gh: { load: async () => {} }, __note: (e, about) => { if (!/^(Not read: state|This device keeps)/.test(about.why)) notes.push(about.why); },
  __app: { REGISTRY_REPO: REG, DEFAULT_REPO: 'me/tools', hasToken: () => true, estateRepos: [{ repo: 'me/tools' }, { repo: 'me/home' }], estateNav: [], appNav: [], estateHidden: [] } });
await startAlpine(window, ['lib/alpine-bundle.js', 'lib/kits/repo-sessions-cache.js', 'lib/kits/chat-archive.js', 'lib/kits/session-index.js',
  'lib/kits/file-index.js', 'lib/kits/content-index.js', ...STATE_FILES, 'lib/kits/estate-search.js', 'lib/kits/view-declarations.js', 'lib/alpineComponents/quick-find.js']);
const ES = window.EstateSearch, X = window.SessionIndex, CI = window.ContentIndex;
window.ViewDeclarations.declare('sessions', { search: { prefix: ['session', 'sessions'], inline: true, title: 'Sessions', does: 'filter' } });
const { data: finder } = await mount(window, 'quickFind()');

const commit = { sha: SHA, commit: { author: { name: 'Claude', date: '2026-12-01T00:00:00Z' }, message: 'Release\n\nClaude-Session: https://claude.ai/code/session_01Ab' } };
const shard = (id, text) => X.buildShard({ [id]: X.tokens(text) });
// The estate as GitHub answers it, but for what a case changes.
const setup = (files = {}, answers = {}) => {
  ES.reset(); forgetFiles(window); notes.length = 0; gh.unanswered.length = 0;
  for (const o of [gh.files, gh.answers]) for (const k of Object.keys(o)) delete o[k];
  Object.assign(gh.files, {
    [REG + ':state/sessions.json']: { rows: [{ id: 'aaaa1111', day: '2026-10-02', title: 'Tools', agent: 'https://claude.ai/code/session_01Ab' }, { id: 'bbbb2222', day: '2026-11-02' }] },
    [REG + ':state/sessions-index/2026-10.json']: shard('aaaa1111', 'cobalt'), [REG + ':state/sessions-index/2026-11.json']: shard('bbbb2222', 'orchard'),
    [REG + ':state/session-topics.json']: { sessions: {} },
  }, files);
  Object.assign(gh.answers, { 'commits/*': 422 }, answers);
};
const find = (o) => ES.sessions({ registry: REG, token: 't', ...o });
const who = (o = {}) => ES.commitSessions({ sha: '1b65a198', repos: ['me/tools', 'me/home'], registry: REG, token: 't', ...o });
const rows = (id) => Array.from(finder.sections.find((s) => s.id === id)?.rows || [], (r) => r.label);

test('a commit no repository holds is not one that no repository could be asked about', async () => {
  setup();
  let got = await who();
  assert.deepEqual([got.hits.length, got.unread.length, notes.length], [0, 0, 0], '422 is GitHub saying it has no such commit');
  finder.q = '1b65a198';
  await finder.lookupCommit('1b65a198');
  assert.deepEqual(rows('commits'), ['No repo has this commit']);

  for (const status of [404, 409]) { setup({}, { 'commits/*': status }); assert.equal((await who()).unread.length, 0, String(status)); }

  for (const status of [403, 500, 0]) {
    setup({}, { 'commits/*': (r) => { if (r.repo === 'me/home') throw Object.assign(new Error('no'), { status }); return 422; } });
    got = await who();
    assert.deepEqual(Array.from(got.unread, (u) => u.id), ['me/home'], String(status));
    await finder.lookupCommit('1b65a198');
    assert.deepEqual(rows('commits'), ['Could not be read: home']);
  }
  assert.ok(notes.length);
});

test('a commit found says its session was not read, where the list of sessions was refused', async () => {
  setup({}, { 'commits/*': (r) => (r.repo === 'me/tools' ? commit : 422) });
  assert.equal((await who()).hits[0].session.id, 'aaaa1111');
  setup({ [REG + ':state/sessions.json']: 403 }, { 'commits/*': (r) => (r.repo === 'me/tools' ? commit : 422) });
  await finder.lookupCommit('1b65a198');
  const sec = finder.sections.find((s) => s.id === 'commits');
  assert.equal(sec.rows[0].sub, 'session not read');
  assert.equal(sec.rows[1].label, 'Could not be read: the list of sessions');
});

test('a month GitHub refused is told from a month with no index, and both from an answer', async () => {
  setup();
  const whole = await find({ q: 'xyzzy' });
  assert.deepEqual([whole.total, whole.note], [0, '']);
  finder.q = 'session:xyzzy';
  await finder.searchSessions('xyzzy');
  assert.ok(finder.rows.some((r) => r.label === 'No session holds it'));

  setup({ [REG + ':state/sessions-index/2026-10.json']: 403 });
  const cut = await find({ q: 'cobalt' });
  assert.deepEqual([cut.total, cut.note], [0, 'Could not be read: 2026-10.']);
  assert.equal(cut.noteTip, '2026-10: GitHub refused the read (403)');
  assert.deepEqual(notes, ['Search leaves out what was said in 2026-10']);
  finder.q = 'session:cobalt';
  await finder.searchSessions('cobalt');
  const labels = Array.from(finder.rows, (r) => r.label);
  assert.ok(labels.includes('Could not be read: 2026-10.'));
  assert.ok(!labels.includes('No session holds it'));

  setup({ [REG + ':state/sessions-index/2026-10.json']: 404 });
  assert.equal((await find({ q: 'cobalt' })).note, '1 month is not indexed.');
  assert.deepEqual(notes, []);
  setup({ [REG + ':state/sessions-index/2026-10.json']: 404, [REG + ':state/sessions-index/2026-11.json']: 404 });
  assert.equal((await find({ q: 'cobalt' })).note, 'No conversation index yet: session details only.');
  setup({ [REG + ':state/session-topics.json']: 500 });
  assert.equal((await find({ q: 'cobalt' })).note, 'Could not be read: the session summaries.');
});

test('an id whose list of sessions was refused says so, and is asked again', async () => {
  setup({ [REG + ':state/sessions.json']: 403 });
  finder.q = 'aaaa1111';
  await finder.lookupSession('aaaa1111');
  assert.deepEqual(rows('session-ids'), ['The list of sessions could not be read: GitHub refused the read (403)']);
  assert.equal(notes.length, 1);
  setup();
  await finder.lookupSession('aaaa1111');
  assert.deepEqual(rows('session-ids'), ['aaaa1111']);
});

test('words in files and chats: what did not read is not what is not indexed', async () => {
  const manifest = { repos: { 'me/tools': { docs: 1, shards: ['state/content-index/t.json'] }, 'me/home': { docs: 1, shards: ['state/content-index/h.json'] } } };
  const words = CI.buildShard({ 'a.md': { blob: 'b', terms: X.tokens('cobalt') } });
  setup({ [REG + ':' + CI.MANIFEST]: manifest, [REG + ':state/content-index/t.json']: words, [REG + ':state/content-index/h.json']: 500 });
  const files = await ES.files({ mode: 'contents', q: 'cobalt', repos: ['me/tools', 'me/home', 'me/new'], registry: REG, token: 't' });
  assert.deepEqual([files.total, files.note], [1, '1 index could not be read: home.']);
  assert.deepEqual([Array.from(files.missing), files.unread.length], [['me/new'], 1]);

  const month = (m) => 'me/chats:annotations/catalog/by-month/' + m + '.json';
  setup({ 'me/chats:annotations/catalog/frontier.json': { providers: { claude: { months: ['2026-05', '2026-06', '2026-07'] } } },
    [month('2026-07')]: [{ url: 'https://claude.ai/chat/1', date: '2026-07-02', title: 'Cobalt', summary: '', tags: [] }], [month('2026-06')]: 500 });
  const chats = await ES.chats({ q: 'cobalt', repo: 'me/chats', token: 't' });
  assert.deepEqual([chats.total, chats.note], [1, 'Could not be read: 2026-06. No catalog shard for 2026-05; those months were not searched.']);
});

test('a list that did not read is asked for again after half a minute, and belongs to its registry', async (t) => {
  const clock = fakeClock(t, window);
  const index = (name) => ({ repos: { 'me/tools': { sha: '1', dirs: { '': [name] } } } });
  setup({ [REG + ':state/files.json']: 500, 'you/registry:state/files.json': index('yours.md') });
  const names = async (registry) => Array.from((await ES.indexNames({ q: 's.md', registry, token: 't' }))?.hits || ['no index'], (h) => h.path || h);
  assert.deepEqual(await names(REG), ['no index']);
  gh.files[REG + ':state/files.json'] = index('ours.md');
  assert.deepEqual(await names(REG), ['no index'], 'not on every key');
  await clock.advance(31_000);
  assert.deepEqual(await names(REG), ['ours.md']);
  assert.deepEqual(await names('you/registry'), ['yours.md']);
});
