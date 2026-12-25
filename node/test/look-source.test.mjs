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
// The registry is stubbed as in look-store.test.mjs, with req() added for
// the directory listing that finds the session's topics companion.

import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { TextEncoder, TextDecoder } from 'node:util';
import path from 'node:path';
import { makeWindow, repoRoot, withBase64 } from './bootstrap.mjs';

const KIT = readFileSync(path.join(repoRoot, 'lib/kits/look.js'), 'utf8');
const LISTS = readFileSync(path.join(repoRoot, 'lib/kits/lists.js'), 'utf8');
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const open = [];
afterEach(() => { for (const w of open.splice(0)) { try { w.Look?.stop(); } catch {} w.close(); } });

const ID = '261208-abc123';
const PATH = 'looks/2026/12/261208-abc123.json';
const TOPICS = 'sessions/topics/2026/11';
const COMPANION = `${TOPICS}/2026-11-30-32929c1e.json`;

function fakeGH(files, dirs) {
  function GH(conf) { Object.assign(this, conf); }
  const key = (p, ref) => (ref === 'background' ? 'bg:' : '') + p;
  GH.prototype.get = async function (p, opts) {
    const k = key(p, (opts && opts.ref) || this.ref);
    if (!(k in files)) { const e = new Error('GitHub Error 404: Not Found'); e.status = 404; throw e; }
    return { text: JSON.stringify(files[k]) };
  };
  GH.prototype.req = async function (p) {
    const m = /^contents\/(.+)\?ref=background$/.exec(p);
    if (!m || !(m[1] in dirs)) { const e = new Error('GitHub Error 404: Not Found'); e.status = 404; throw e; }
    return dirs[m[1]].map(name => ({ name, type: 'file' }));
  };
  return withBase64(GH);
}

function realm(files, dirs = {}, { tips = false, hover = false } = {}) {
  const { window } = makeWindow({
    html: '<!doctype html><html><head></head><body><p data-at="a">A</p></body></html>',
    url: 'https://localhost/test/#look=' + ID,
  });
  window.Element.prototype.getClientRects = function () { return this.closest('[hidden]') ? [] : [{}]; };
  window.Element.prototype.animate = function () { return { cancel() {} }; };
  window.scrollTo = () => {};
  window.matchMedia = (q) => ({ matches: hover && /hover: hover/.test(q), addEventListener() {}, removeEventListener() {} });
  window.TextEncoder = TextEncoder;
  window.TextDecoder = TextDecoder;
  window.GH = fakeGH(files, dirs);
  window.TOKEN = 't0ken';
  new window.Function(LISTS)();
  if (tips) window.TitleTip = {};
  new window.Function(KIT)();
  open.push(window);
  return window;
}
const loaded = (w) => new Promise(r => w.document.readyState === 'complete' ? r() : w.addEventListener('load', () => r()));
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
  const w = realm({ [PATH]: rec, ['bg:' + COMPANION]: companion }, { [TOPICS]: ['2026-11-29-aaaaaaaa.json', '2026-11-30-32929c1e.json'] });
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
  const w = realm({ [PATH]: rec, [CONFIG]: programs }, {}, { tips: true });
  await loaded(w);
  await wait(80);
  const a = line(w).querySelector('[data-source-session]');
  assert.equal(a.href, SITE + 'session.html#id=537f7a2a');
  assert.equal(a.textContent, '🛡️');
  assert.equal(a.getAttribute('title'), null, 'no native title beside the title-tip');
  assert.match(a.dataset.titleTip, /^Standing session of the Testing program\nSaved Dec [89], 2026/);
});

test('with no topics companion, the title is the one the session that started it gave it', async () => {
  const rec = { ...base, session: 'aaaa1111', agent: 'session_01Ug8CX9BPJnvJay1vQHeMLF' };
  const cache = { rows: [{ id: 'bbbb2222', spawned: [['session_01Ug8CX9BPJnvJay1vQHeMLF', 'Diagrams tab: gallery (Bach worker)', ['worker'], '2026-12-08']] }] };
  const at = async (hover) => {
    const w = realm({ [PATH]: rec, 'state/sessions.json': cache }, {}, { hover });
    await loaded(w);
    await wait(80);
    return line(w).querySelector('[data-source-session]');
  };
  assert.match((await at(false)).title, /^Session aaaa1111\n/, 'a screen that cannot hover does not read the cache for it');
  const a = await at(true);
  assert.equal(a.textContent, '⛺');
  assert.match(a.title, /^Diagrams tab: gallery \(Bach worker\)\nSaved /);
});

test('a standing session no program owns keeps its own emoji too', async () => {
  const rec = { ...base, session: '5bb7471f', agent: 'session_01Ug8CX7vPt3rBW9wDi6dRXB' };
  const w = realm({ [PATH]: rec, [CONFIG]: programs }, {}, { tips: true });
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
  const py = (args) => spawnSync('python3', ['-c', `
import importlib.util as u, datetime, json
s = u.spec_from_file_location('m', 'python/look-link.py'); m = u.module_from_spec(s); s.loader.exec_module(m)
now = datetime.datetime(2026, 12, 8, 21, 20, tzinfo=datetime.timezone.utc)
print(json.dumps(m.record([{"at": "a"}], "p", session="s", look_id="261208-zz99aa", now=now${args ? ', ' + args : ''})))`],
    { cwd: repoRoot, encoding: 'utf8' });
  const plain = JSON.parse(py('').stdout);
  assert.deepEqual(Object.keys(plain), ['id', 'intro', 'steps', 'page', 'session', 'made']);
  const full = JSON.parse(py('repo="mehrlander/web-tools", branch="claude/x", pr=7').stdout);
  assert.deepEqual([full.repo, full.branch, full.pr, full.made], ['mehrlander/web-tools', 'claude/x', 7, '2026-12-08T21:20:00Z']);
  assert.equal(JSON.parse(py('branch="claude/x"').stdout).branch, undefined, 'no repo, no work named');
  assert.equal(JSON.parse(py('agent="session_01Ug8CX8pNWnUqVDjwo1PrRi"').stdout).agent, 'session_01Ug8CX8pNWnUqVDjwo1PrRi');
});

test('save takes a local or a claude.ai id, and keeps this session\'s local id beside its claude.ai one', () => {
  const r = spawnSync('python3', ['-c', `
import importlib.util as u, json
s = u.spec_from_file_location('m', 'python/look-link.py'); m = u.module_from_spec(s); s.loader.exec_module(m)
env = {"CLAUDE_CODE_SESSION_ID": "94f4c24e-8609", "CLAUDE_CODE_REMOTE_SESSION_ID": "cse_01Ug8CX7fiLgcyaKQnYUw6v3"}
print(json.dumps([m.session_ids(g, env) for g in [None, "session_01Ug8CX7fiLgcyaKQnYUw6v3", "01Ug8CX7fiLgcyaKQnYUw6v3",
  "session_01Ug8CX8pNWnUqVDjwo1PrRi", "32929c1e-2eb6"]]))`], { cwd: repoRoot, encoding: 'utf8' });
  const [dflt, own, bare, other, local] = JSON.parse(r.stdout);
  const here = ['94f4c24e-8609', 'session_01Ug8CX7fiLgcyaKQnYUw6v3'];
  assert.deepEqual(dflt, here, 'by default, both of this session\'s ids');
  assert.deepEqual(own, here, 'its own claude.ai id brings its local id');
  assert.deepEqual(bare, here, 'the bare form too');
  assert.deepEqual(other, ['session_01Ug8CX8pNWnUqVDjwo1PrRi', 'session_01Ug8CX8pNWnUqVDjwo1PrRi'], 'another session\'s stays as given');
  assert.deepEqual(local, ['32929c1e-2eb6', ''], 'another session\'s local id has no claude.ai id here');
});
