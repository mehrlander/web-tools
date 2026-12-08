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

function realm(files, dirs = {}) {
  const { window } = makeWindow({
    html: '<!doctype html><html><head></head><body><p data-at="a">A</p></body></html>',
    url: 'https://localhost/test/#look=' + ID,
  });
  window.Element.prototype.getClientRects = function () { return this.closest('[hidden]') ? [] : [{}]; };
  window.Element.prototype.animate = function () { return { cancel() {} }; };
  window.scrollTo = () => {};
  window.TextEncoder = TextEncoder;
  window.TextDecoder = TextDecoder;
  window.GH = fakeGH(files, dirs);
  window.TOKEN = 't0ken';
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
  assert.equal(l.querySelector('[data-source-session]').textContent, '32929c1e', 'the short id until a title is read');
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
  assert.equal(l.querySelector('[data-source-session]').textContent, 'Walkthrough dock above the floor');
  assert.equal(l.querySelector('[data-source-topic]').textContent, 'Source line on the dock', 'the last topic begun before the save');
  assert.equal(l.querySelector('[data-source-work]').href, SITE + 'branch.html#gh=mehrlander/web-tools@claude%2Fx');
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
});
