// A stored walkthrough names where it came from (the owner, 2026-12-08: "a
// walkthrough link from a session, the panel should specify the source
// session and link back to it (maybe see the relevant topic too if there is
// one, and even link the turn?)"). python/look-link.py save records the
// session, the save time (`made`) and, when known, the repo, branch and pull
// request; lib/kits/look.js draws one quiet line under the dock's footer:
// the session (its title once the topics companion is read, else its short
// id), the topic it was on at `made`, a link to that turn, and a link to the
// work. A record without a session draws no line.
//
// The session shows as a mark, not its id or title (the owner, 2026-12-10):
// a standing session as its own emoji, any other as Lists.sessionEmoji's ⛺.
// The mark's tooltip carries the title, else the short id, the seat, the
// topic and the date saved. A record holding a claude.ai id in place of the
// local one is resolved to its short through the sessions cache rows, else
// linked on claude.ai.
//
// The registry is a fake GitHub holding the files each case names.

import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { runLib, STATE_FILES } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { py } from './python.mjs';
import { scratch } from './scratch-git.mjs';
import { lookPage, card, loaded, wait } from './look-realm.mjs';

const ID = '261208-abc123';
const PATH = 'looks/2026/12/261208-abc123.json';
const TOPICS = 'sessions/topics/2026/11';
const COMPANION = `${TOPICS}/2026-11-30-32929c1e.json`;

const BG = 'mehrlander/web-tools-private@background:';

function realm(files, { tips = false, hover = false } = {}) {
  const { GH } = fakeGH({ files });
  return lookPage('<p data-at="a">A</p>', { hash: 'look=' + ID, gh: GH, token: 't0ken', before(w) {
    w.matchMedia = (q) => ({ matches: hover && /hover: hover/.test(q), addEventListener() {}, removeEventListener() {} });
    runLib(w, ...STATE_FILES, 'lib/kits/lists.js');
    if (tips) w.TitleTip = {};
  } });
}
const line = (w) => w.document.querySelector('[data-look="dock"] [data-look-source]');
const base = { id: ID, intro: '', steps: [{ at: 'a', say: 'Here' }], page: 'test/', made: '2026-12-08T21:20:00Z' };
const SITE = 'https://mehrlander.github.io/web-tools/pages/';

test('the dock names the session, the turn and the work a stored walkthrough came from', async () => {
  const rec = { ...base, session: '32929c1e-2eb6-5b9a-9e0d-cb784fd10843', repo: 'mehrlander/web-tools', branch: 'claude/x', pr: 1962 };
  const w = realm({ [PATH]: rec });
  await loaded(w);
  await wait(40);
  const l = line(w);
  assert.ok(l, 'one source line');
  assert.equal(l.querySelector('[data-source-session]').href, SITE + 'session.html#id=32929c1e');
  assert.equal(l.querySelector('[data-source-session]').textContent, '⛺', 'the tent, not its id');
  assert.match(l.querySelector('[data-source-session]').title, /^Session 32929c1e\nSaved /, 'with no title to read, the tooltip names it by its short');
  assert.equal(l.querySelector('[data-source-turn]').href, SITE + 'turn.html#id=32929c1e&at=2026-12-08T21%3A20%3A00Z');
  assert.equal(l.querySelector('[data-source-work]').href, SITE + 'branch.html#gh=mehrlander/web-tools&pr=1962', 'a PR wins over the branch');
  assert.equal(l.querySelector('[data-source-turn]').textContent, '', 'the turn and the work are icons');
  assert.equal(l.querySelector('[data-source-topic]'), null, 'no topic without a companion');
});

test('the session\'s title and its topic at the save come from the topics companion, a month back if need be', async () => {
  const rec = { ...base, session: '32929c1e-2eb6', repo: 'mehrlander/web-tools', branch: 'claude/x' };
  const companion = { title: 'Walkthrough dock above the floor', agenda: [
    { topic: 'Floor panel covers the dock', at: '2026-11-30T20:00:00Z' },
    { topic: 'Source line on the dock', at: '2026-12-08T21:15:00Z' },
    { topic: 'Something later', at: '2026-12-08T22:00:00Z' }] };
  const w = realm({ [PATH]: rec, [BG + COMPANION]: companion, [`${BG}${TOPICS}/2026-11-29-aaaaaaaa.json`]: {} });
  await loaded(w);
  await wait(80);
  const l = line(w);
  const tip = l.querySelector('[data-source-session]').title.split('\n');
  assert.equal(tip[0], 'Walkthrough dock above the floor', 'the title is in the tooltip');
  assert.equal(tip[1], 'Topic: Source line on the dock');
  assert.match(tip[2], /^Saved Dec [89], 2026/);
  assert.ok(!l.textContent.includes('Walkthrough dock above the floor'), 'and not on the line');
  assert.equal(l.querySelector('[data-source-topic]').textContent, 'Source line on the dock', 'the last topic begun before the save');
  assert.equal(l.querySelector('[data-source-work]').href, SITE + 'branch.html#gh=mehrlander/web-tools@claude%2Fx');
});

const MENU = 'state/session-menu.json';
const CONFIG = '.web-tools.json';
const programs = { programs: [{ name: 'testing', label: 'Testing', emoji: '🛡️', session: 'session_01Ug8CX8pNWnUqVDjwo1PrRi' }],
  standing: [{ name: 'bach', label: 'Bach', emoji: '🎼', session: 'session_01Ug8CX7vPt3rBW9wDi6dRXB' }] };

test('a claude.ai id is resolved to its record short through the sessions cache rows', async () => {
  const rec = { ...base, session: 'session_01Ug8CXB2xMHRLg67AMvi4ic' };
  const menu = { recent: [], branches: { 'claude/x': ['d2c10576', '2026-12-08T22:00:00Z', 'ask', 'session_01Ug8CXB2xMHRLg67AMvi4ic'] } };
  const w = realm({ [PATH]: rec, [MENU]: menu });
  await loaded(w);
  await wait(80);
  const l = line(w);
  assert.equal(l.querySelector('[data-source-session]').href, SITE + 'session.html#id=d2c10576', 'not #id=01Ug8CXB');
  assert.equal(l.querySelector('[data-source-turn]').href, SITE + 'turn.html#id=d2c10576&at=2026-12-08T21%3A20%3A00Z');
  assert.equal(l.querySelector('[data-source-session]').textContent, '⛺');
});

test('the whole cache answers when the phone\'s copy does not, and a bare claude.ai id is read too', async () => {
  const rec = { ...base, session: '01Ug8CX9BPJnvJay1vQHeMLF' };
  const cache = { rows: [{ id: 'aaaa1111', agent: 'https://claude.ai/code/session_01Ug8CX9BPJnvJay1vQHeMLF' }] };
  const w = realm({ [PATH]: rec, [MENU]: { recent: [], branches: {} }, 'state/sessions.json': cache });
  await loaded(w);
  await wait(80);
  assert.equal(line(w).querySelector('[data-source-session]').href, SITE + 'session.html#id=aaaa1111');
});

test('the whole cache answers on a page the toss renderer showed, which has no window.gh', async () => {
  const rec = { ...base, session: '01Ug8CX9BPJnvJay1vQHeMLF' };
  const cache = { rows: [{ id: 'aaaa1111', agent: 'https://claude.ai/code/session_01Ug8CX9BPJnvJay1vQHeMLF' }] };
  const { GH } = fakeGH({ files: { [PATH]: rec, [MENU]: { recent: [], branches: {} }, 'state/sessions.json': cache } });
  const w = lookPage('<p data-at="a">A</p>', { hash: 'look=' + ID, gh: GH, token: 't0ken' });
  w.GH.prototype.load = async (p) => runLib(w, 'lib/' + p);
  assert.equal(w.gh, undefined);
  await loaded(w);
  await wait(80);
  assert.equal(line(w).querySelector('[data-source-session]').href, SITE + 'session.html#id=aaaa1111');
});

test('a claude.ai id no cache row names links the session on claude.ai, with no turn', async () => {
  const rec = { ...base, session: 'session_01Ug8CXADM9gNAysPyjTAzMs' };
  const w = realm({ [PATH]: rec });
  await loaded(w);
  await wait(80);
  const l = line(w);
  assert.equal(l.querySelector('[data-source-session]').href, 'https://claude.ai/code/session_01Ug8CXADM9gNAysPyjTAzMs');
  assert.equal(l.querySelector('[data-source-turn]'), null);
  assert.equal(l.querySelector('[data-source-session]').textContent, '⛺');
});

test('a standing session shows its seat\'s emoji, and the tooltip says whose seat, as a title-tip where the kit is loaded', async () => {
  const rec = { ...base, session: '537f7a2a-0276-593e-8473-30334e52eba9', agent: 'session_01Ug8CX8pNWnUqVDjwo1PrRi' };
  const w = realm({ [PATH]: rec, [CONFIG]: programs }, { tips: true });
  await loaded(w);
  await wait(80);
  const a = line(w).querySelector('[data-source-session]');
  assert.equal(a.href, SITE + 'session.html#id=537f7a2a');
  assert.equal(a.textContent, '🛡️');
  assert.equal(a.getAttribute('title'), null, 'no native title beside the title-tip');
  assert.match(a.dataset.titleTip, /^Standing session of the Testing program\nSaved Dec [89], 2026/);
});

test('with no topics companion, the title is the one the crawl last saw for it', async () => {
  const rec = { ...base, session: 'aaaa1111', agent: 'session_01Ug8CX9BPJnvJay1vQHeMLF' };
  const seen = { titles: { session_01Ug8CX9BPJnvJay1vQHeMLF: ['Diagrams tab: gallery (Bach worker)', '2026-12-08'] } };
  const at = async (hover) => {
    const w = realm({ [PATH]: rec, 'state/session-titles.json': seen }, { hover });
    await loaded(w);
    await wait(80);
    return line(w).querySelector('[data-source-session]');
  };
  assert.match((await at(false)).title, /^Session aaaa1111\n/, 'a screen that cannot hover does not read the titles for it');
  const a = await at(true);
  assert.equal(a.textContent, '⛺');
  assert.match(a.title, /^Diagrams tab: gallery \(Bach worker\)\nSaved /);
});

test('a standing session no program owns keeps its own emoji too', async () => {
  const rec = { ...base, session: '5bb7471f', agent: 'session_01Ug8CX7vPt3rBW9wDi6dRXB' };
  const w = realm({ [PATH]: rec, [CONFIG]: programs }, { tips: true });
  await loaded(w);
  await wait(80);
  const a = line(w).querySelector('[data-source-session]');
  assert.equal(a.textContent, '🎼');
  assert.match(a.dataset.titleTip, /^Bach standing session\nSaved Dec [89], 2026/);
});

test('a mark that cannot be worked out leaves the line up and says why in the console', async () => {
  const rec = { ...base, session: 'session_01Ug8CXB2xMHRLg67AMvi4ic' };
  const w = realm({ [PATH]: rec, [MENU]: { recent: [null] } });
  const lines = [];
  w.console.info = (t) => lines.push(t);
  await loaded(w);
  await wait(80);
  assert.ok(line(w).querySelector('[data-source-session]'));
  assert.match(lines.join('\n'), /no mark for its session: /);
});

test('a walkthrough saved without a session draws no source line', async () => {
  const w = realm({ [PATH]: { ...base, session: '' } });
  await loaded(w);
  await wait(40);
  assert.ok(w.document.querySelector('[data-look="dock"]'));
  assert.equal(line(w), null);
});

test('save records the branch and pull request only when known', () => {
  const steps = path.join(scratch('look-'), 'steps.json');
  writeFileSync(steps, '[{"say":"Note"}]');
  const now = 'import datetime\nnow = datetime.datetime(2026, 12, 8, 21, 20, tzinfo=datetime.timezone.utc)\n';
  const [plain, full, homeless, agent] = py('python/look-link.py', now + `
[m.record([{"at": "a"}], "p", session="s", look_id="261208-zz99aa", now=now, **more) for more in args]`, { args: [
    {}, { repo: 'mehrlander/web-tools', branch: 'claude/x', pr: 7 }, { branch: 'claude/x' }, { agent: 'session_01Ug8CX8pNWnUqVDjwo1PrRi' }] });
  assert.deepEqual(Object.keys(plain), ['id', 'intro', 'steps', 'page', 'session', 'made']);
  assert.deepEqual([full.repo, full.branch, full.pr, full.made], ['mehrlander/web-tools', 'claude/x', 7, '2026-12-08T21:20:00Z']);
  assert.equal(homeless.branch, undefined, 'no repo, no work named');
  assert.equal(agent.agent, 'session_01Ug8CX8pNWnUqVDjwo1PrRi');
  // And save hands on what its command line and this checkout say.
  const saved = py('python/look-link.py', `
saved = []
m.commit = saved.append
for branch, more in [('claude/here', []), ('claude/here', ['--branch', 'claude/x', '--pr', '7']), ('', []), ('', ['--pr', '7'])]:
    m.working_branch = lambda: ('o/r' if branch else '', branch)
    assert m.main(['save', args, '--page', 'lib/kits/demos/look.html', *more]) == 0
[[r.get('repo'), r.get('branch'), r.get('pr')] for r in saved]`, { args: steps });
  assert.deepEqual(saved, [['o/r', 'claude/here', null], ['o/r', 'claude/x', 7], [null, null, null], ['mehrlander/web-tools', null, 7]]);
});

test('save takes a local or a claude.ai id, and keeps this session\'s local id beside its claude.ai one', () => {
  const env = { CLAUDE_CODE_SESSION_ID: '94f4c24e-8609', CLAUDE_CODE_REMOTE_SESSION_ID: 'cse_01Ug8CX7fiLgcyaKQnYUw6v3' };
  const [dflt, own, bare, other, local] = py('python/look-link.py', [null, 'session_01Ug8CX7fiLgcyaKQnYUw6v3', '01Ug8CX7fiLgcyaKQnYUw6v3',
    'session_01Ug8CX8pNWnUqVDjwo1PrRi', '32929c1e-2eb6'].map((given) => ['session_ids', given, env]));
  const here = ['94f4c24e-8609', 'session_01Ug8CX7fiLgcyaKQnYUw6v3'];
  assert.deepEqual(dflt, here, 'by default, both of this session\'s ids');
  assert.deepEqual(own, here, 'its own claude.ai id brings its local id');
  assert.deepEqual(bare, here, 'the bare form too');
  assert.deepEqual(other, ['session_01Ug8CX8pNWnUqVDjwo1PrRi', 'session_01Ug8CX8pNWnUqVDjwo1PrRi'], 'another session\'s stays as given');
  assert.deepEqual(local, ['32929c1e-2eb6', ''], 'another session\'s local id has no claude.ai id here');
});

test('a read that fails is noted, and asked for again by the next walkthrough', async () => {
  const rec = { ...base, session: '537f7a2a-0276-593e-8473-30334e52eba9', agent: 'session_01Ug8CX8pNWnUqVDjwo1PrRi' };
  const notes = [], w = realm({ [PATH]: rec, [CONFIG]: programs });
  w.__note = (e, at) => notes.push(at.why);
  const get = w.GH.prototype.get;
  let down = true;
  w.GH.prototype.get = function (p, o) { return down && p === '.web-tools.json' ? Promise.reject(Object.assign(new Error('503'), { status: 503 })) : get.call(this, p, o); };
  await loaded(w);
  await wait(80);
  assert.match(notes.join(), /^\.web-tools\.json was not read/);
  down = false;
  w.Look.stop();
  w.location.hash = 'look=' + ID + '&stop=1';
  w.Look.fromLocation();
  await wait(80);
  assert.equal(line(w).querySelector('[data-source-session]').textContent, '🛡️');
});
