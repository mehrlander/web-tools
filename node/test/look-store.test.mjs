// A walkthrough stored once and opened by a short id: `#look=<id>` in
// lib/kits/look.js, `save` in python/look-link.py, and the Rendered view's Walkthroughs tab
// (lib/alpineComponents/looks.js).
//
// The registry is a fake GitHub, read through the page's own client. Pinned: an id starts the stored walkthrough exactly as steps= would,
// intro included; a failure is one line in the dock saying why; a walkthrough
// that came from an id travels to its next page as the id and the stop, and
// whole once its steps have changed on the way; `save --dry-run` prints the
// short link and the long one and writes nothing; and the list's rows.

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { makeWindow, repoRoot, runLib } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { py } from './python.mjs';
import { GIT_ENV, scratchRepo } from './scratch-git.mjs';
import { lookPage, KIT, card, said, loaded, wait } from './look-realm.mjs';

const ID = '261201-abc123';
const PATH = 'looks/2026/12/261201-abc123.json';

// A page on `body`, and every read it made, with the client's repo, ref and token.
const recorded = (files, reads) => {
  const { GH } = fakeGH({ files }), get = GH.prototype.get;
  GH.prototype.get = function (p, opts) {
    reads.push({ repo: this.repo, ref: this.ref, token: this.token, path: p, cache: opts?.cache });
    return get.call(this, p, opts);
  };
  return GH;
};
function realm(body, hash, { at, files = {}, token = 't0ken' } = {}) {
  const reads = [];
  const w = lookPage(body, { hash, at, token, gh: recorded(files, reads), before(w) { if (!token) w.ghAuth = { resolve: () => '' }; } });
  return { w, reads };
}

const record = (steps, intro = '') => ({ id: ID, intro, steps, page: 'test/', session: 'abcdef12-3456', made: '2026-12-01T10:00:00Z' });

test('look=<id> reads the stored walkthrough with the reader\'s token and starts it as steps= would', async () => {
  const steps = [{ at: 'a', say: 'First' }, { at: 'b', say: 'Second' }];
  const { w, reads } = realm('<p data-at="a">A</p><p data-at="b">B</p>', 'look=' + ID,
    { files: { [PATH]: record(steps, 'What to look at') } });
  await loaded(w);
  await wait(40);
  // The dock's source line reads the registry afterwards; the record is read once.
  assert.equal(reads.filter(r => r.path === PATH).length, 1);
  assert.deepEqual({ ...reads[0] }, { repo: 'mehrlander/web-tools-private', ref: 'main', token: 't0ken', path: PATH, cache: 'no-store' },
    'the registry on main, through the contents API, fresh');
  assert.equal(said(w), 'What to look at', 'the stored intro is a card of its own, as intro= makes it here');
  // The same steps carried inline read to the same sequence.
  const inline = w.Look.fromHash('#intro=' + encodeURIComponent('What to look at') + '&steps=' + w.Look.encode(steps));
  assert.deepEqual([...inline].map(s => s.say), ['What to look at', 'First', 'Second']);
  card(w).querySelector('[aria-label="Next"]').click();
  await wait(30);
  assert.equal(said(w), 'First');
  assert.match(w.location.hash, /look=261201-abc123/, 'the id stays in the address');
  assert.match(w.location.hash, /stop=2/, 'and the stop rides beside it');
});

test('look=<id> opens at the stop the address names', async () => {
  const steps = [{ at: 'a', say: 'First' }, { at: 'b', say: 'Second' }];
  const { w } = realm('<p data-at="a">A</p><p data-at="b">B</p>', 'look=' + ID + '&stop=2', { files: { [PATH]: record(steps) } });
  await loaded(w);
  await wait(40);
  assert.equal(said(w), 'Second');
});

test('a walkthrough that cannot be loaded says so in one line, and why', async () => {
  const missing = realm('<p data-at="a">A</p>', 'look=' + ID, { files: {} });
  await loaded(missing.w);
  await wait(40);
  assert.match(said(missing.w), /^This walkthrough could not be loaded: nothing is stored under 261201-abc123 in mehrlander\/web-tools-private, or this token cannot read it\.$/);

  const signedOut = realm('<p data-at="a">A</p>', 'look=' + ID, { files: { [PATH]: record([{ at: 'a', say: 'x' }]) }, token: '' });
  await loaded(signedOut.w);
  await wait(40);
  assert.equal(signedOut.reads.length, 0, 'nothing is asked of GitHub without a token');
  assert.equal(said(signedOut.w), 'This walkthrough could not be loaded: no GitHub token is saved in this browser.');

  const bad = realm('<p data-at="a">A</p>', 'look=nope', {});
  await loaded(bad.w);
  await wait(40);
  assert.equal(bad.reads.length, 0);
  assert.equal(said(bad.w), 'This walkthrough could not be loaded: “nope” is not a walkthrough id.');
});

test('a walkthrough from an id goes to another page as the id and the stop, not as every step', async () => {
  const steps = [{ at: 'test/!a', say: 'here' }, { at: 'pages/other.html!b', say: 'over there' }];
  const { w } = realm('<p data-at="a">a</p>', 'look=' + ID, { files: { [PATH]: record(steps) }, at: 'https://localhost/test/?use=abc' });
  await loaded(w);
  await wait(40);
  assert.equal(said(w), 'here');
  let went = '';
  w.Look.leave = (href) => { went = href; };
  card(w).querySelector('[aria-label="Next"]').click();
  const u = new URL(went);
  const h = new URLSearchParams(u.hash.slice(1));
  assert.equal(u.pathname, '/pages/other.html');
  assert.equal(u.searchParams.get('use'), 'abc', 'the pin rides along');
  assert.equal(h.get('look'), ID);
  assert.equal(h.get('stop'), '2');
  assert.equal(h.get('steps'), null, 'the steps are not re-encoded');
});

test('a page the toss renderer frames, with no address of its own, reads a stored walkthrough through the site above it', async () => {
  const window = lookPage('<iframe id="view"></iframe>', { at: 'https://mehrlander.github.io/web-tools/pages/toss-render.html', kit: false });
  const w = window.document.getElementById('view').contentWindow, reads = [], asked = [];
  assert.equal(w.location.hostname, '', 'the frame cannot say which site it is on, as a blob: page cannot');
  w.TOKEN = 't0ken';
  w.__import = async (url) => {
    asked.push(url);
    return { default: recorded({ [PATH]: { id: ID, intro: '', steps: [{ say: 'Read.' }] } }, reads) };
  };
  new w.Function(KIT.replaceAll('await import(', 'await window.__import('))();
  const got = await w.Look.resolveHash('#look=' + ID);
  assert.deepEqual(asked.map(u => new URL(u).origin + new URL(u).pathname), ['https://mehrlander.github.io/web-tools/lib/gh-api.js']);
  // One address is one module, run once. Under the page's own, the walkthrough
  // would run it first, without the boot, and leave the page no `gh`.
  assert.notEqual(asked[0], new URL('gh-api.js', 'https://mehrlander.github.io/web-tools/lib/entry.js').href, 'not the copy lib/entry.js boots the page with');
  assert.equal(got.steps[0].say, 'Read.');
});

test('steps changed on the way no longer match the record, so they travel whole', async () => {
  // A tapped link stamps the stops before it with this page; the record does
  // not say that, so the id would lose it.
  const steps = [{ at: 'go', tap: true, say: 'Open it' }, { at: 'x', say: 'Arrived' }];
  const { w } = realm('<a data-at="go" href="/pages/other.html">Other</a>', 'look=' + ID, { files: { [PATH]: record(steps) } });
  await loaded(w);
  await wait(40);
  const a = w.document.querySelector('[data-at="go"]');
  let seen = '';
  a.addEventListener('click', (e) => { seen = a.getAttribute('href'); e.preventDefault(); });
  a.click();
  const h = new URLSearchParams(new URL(seen).hash.slice(1));
  assert.equal(h.get('look'), null);
  assert.ok(h.get('steps'), 'the stamped steps travel in the link');
  assert.equal(h.get('stop'), '2');
});

test('a page that routes in place is still offered a stop on its own path for a walkthrough from an id', async () => {
  const steps = [{ at: 'test/?v=1!a', say: 'one' }, { at: 'test/?v=2!a', say: 'two' }];
  const { w } = realm('<p data-at="a">a</p>', 'look=' + ID, { files: { [PATH]: record(steps) }, at: 'https://localhost/test/?v=1' });
  let offered = '';
  w.addEventListener('look:route', (e) => { offered = e.detail.href; e.preventDefault(); w.history.pushState(null, '', e.detail.href); });
  await loaded(w);
  await wait(40);
  w.Look.leave = () => assert.fail('nothing reloads');
  card(w).querySelector('[aria-label="Next"]').click();
  await wait(60);
  const u = new URL(offered);
  assert.equal(u.search, '?v=2');
  assert.equal(new URLSearchParams(u.hash.slice(1)).get('look'), ID);
});

// A record that answers when the case says.
const heldRealm = async (t, body) => {
  const { w } = realm(body, 'look=' + ID, { files: { [PATH]: record([{ at: 'a', say: 'Stored' }]) } });
  const get = w.GH.prototype.get;
  let go;
  const held = new Promise(r => { go = r; });
  w.GH.prototype.get = async function (...a) { await held; return get.apply(this, a); };
  await loaded(w);
  await wait(30);
  return { w, go };
};

test('stop() ends a walkthrough that is still being read', async (t) => {
  const { w, go } = await heldRealm(t, '<p data-at="a">A</p>');
  assert.equal(w.Look.active(), true);
  w.Look.stop();
  assert.equal(w.Look.active(), false);
  go();
  await wait(60);
  assert.equal(card(w), null);
});

test('a walkthrough a page starts meanwhile is not replaced when the stored one arrives', async (t) => {
  const { w, go } = await heldRealm(t, '<p data-at="a">A</p><p data-at="b">B</p>');
  w.Look.start([{ at: 'b', say: 'mine' }]);
  go();
  await wait(60);
  assert.equal(said(w), 'mine');
});

test('an intro of the link\'s own travels with it to the next page', async () => {
  const steps = [{ at: 'a', say: 'First' }, { at: 'other.html!b', say: 'Second' }];
  const { w } = realm('<p data-at="a">A</p>', 'look=' + ID + '&intro=Hi&stop=3', { files: { [PATH]: record(steps) } });
  await loaded(w);
  await wait(60);
  const go = [...card(w).querySelectorAll('a[href]')].find(a => /other\.html/.test(a.href));
  const at = w.Look.fromHash(new URL(go.href).hash);
  assert.deepEqual([...at].map(s => s.say), ['Hi', 'First', 'Second'], 'as many cards as stop=3 counts');
});

test('look-link.py save --dry-run prints the short link, then the long one, and commits nothing', () => {
  const steps = [{ at: 'text:Files', say: 'The files' }, { say: 'Done' }];
  const [status, out, days] = py('python/look-link.py', `
import contextlib, datetime, io
def commit(*a): raise SystemExit('a dry run tried to store the walkthrough')
m.commit = commit
day = lambda: datetime.datetime.now(datetime.timezone.utc).strftime('%y%m%d')
days, sys.stdin, out = [day()], io.StringIO(args), io.StringIO()
with contextlib.redirect_stdout(out):
    status = m.main(['save', '-', '--page', 'pages/branch.html', '--intro', 'Read this', '--session', 'abcdef12', '--dry-run'])
[status, out.getvalue(), days + [day()]]`, { args: JSON.stringify(steps) });
  assert.equal(status, 0);
  const [short, long, more] = out.trim().split('\n');
  assert.equal(more, undefined, 'two lines');
  assert.match(short, /^https:\/\/mehrlander\.github\.io\/web-tools\/pages\/branch\.html#look=\d{6}-[a-z0-9]{6}$/);
  assert.ok(days.includes(short.split('#look=')[1].slice(0, 6)), 'the id opens with the day it was made, in UTC');
  assert.match(long, /^https:\/\/mehrlander\.github\.io\/web-tools\/pages\/branch\.html#intro=Read%20this&steps=/);
  const enc = new URLSearchParams(long.split('#')[1]).get('steps');
  assert.deepEqual(JSON.parse(Buffer.from(enc, 'base64url').toString()), steps);
});

test('look-link.py save keeps its module API and names the stored file by the id', () => {
  const [enc, where, rec, link] = py('python/look-link.py', `
import datetime
now = datetime.datetime(2026, 12, 1, 9, 5, tzinfo=datetime.timezone.utc)
rec = m.record([{"at": "a"}], "app/?view=map", intro="Hi", session="s1", look_id="261201-zz99aa", now=now)
[m.encode([{"at": "a"}]), m.store_path(rec["id"]), rec, m.page_link("app/?view=map#x=1", "look=" + rec["id"])]`);
  assert.equal(enc, 'W3siYXQiOiJhIn1d');
  assert.equal(where, 'looks/2026/12/261201-zz99aa.json');
  assert.deepEqual(rec, { id: '261201-zz99aa', intro: 'Hi', steps: [{ at: 'a' }], page: 'app/?view=map', session: 's1', made: '2026-12-01T09:05:00Z' });
  assert.equal(link, 'https://mehrlander.github.io/web-tools/app/?view=map#x=1&look=261201-zz99aa', 'a page with a fragment of its own keeps it');
});

test('a failed save emits no success URL, and names its embedded fallback as not stored', () => {
  const r = spawnSync('python3', ['-c', `
import importlib.util as u
s = u.spec_from_file_location('m', 'python/look-link.py'); m = u.module_from_spec(s); s.loader.exec_module(m)
def fail(*args): raise RuntimeError('fixture write denied')
m.commit = fail
raise SystemExit(m.main(['save', '-', '--page', 'app/?view=map']))
`], { cwd: repoRoot, input: '[{"at":"skill-strip"}]', encoding: 'utf8' });
  assert.equal(r.status, 1, r.stderr);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /not stored: fixture write denied/);
  assert.match(r.stderr, /Embedded fallback \(not stored\): https:.*steps=/);
  assert.doesNotMatch(r.stderr, /#look=/);
});

test('registry discovery resolves migrated main and verifies the complete repository identity', () => {
  py('python/look-link.py', `
import tempfile, pathlib, subprocess, os
from unittest.mock import patch
with tempfile.TemporaryDirectory() as tmp:
    root = pathlib.Path(tmp)
    hub = root / 'web-tools/main'; hub.mkdir(parents=True)
    registry = root / 'web-tools-private/main'; registry.mkdir(parents=True)
    for p, remote in [(hub, 'https://github.com/example/web-tools.git'),
                      (registry, 'https://github.com/example/web-tools-private.git')]:
        subprocess.run(['git', 'init', '-q', str(p)], check=True)
        subprocess.run(['git', '-C', str(p), 'remote', 'add', 'origin', remote], check=True)
    m.ROOT = hub
    with patch.object(m.Path, 'cwd', return_value=hub):
        assert m.checkout('example/web-tools-private') == registry
        subprocess.run(['git', '-C', str(registry), 'remote', 'set-url', 'origin', 'https://github.com/other/web-tools-private.git'], check=True)
        assert m.checkout('example/web-tools-private') is None, 'a repository with the same basename belongs to somebody else'
    # A cloud worktree can live outside the workspace's container layout.
    subprocess.run(['git', '-C', str(registry), 'remote', 'set-url', 'origin', 'https://github.com/example/web-tools-private.git'], check=True)
    (hub / 'seed.txt').write_text('seed')
    subprocess.run(['git', '-C', str(hub), 'add', 'seed.txt'], check=True)
    subprocess.run(['git', '-C', str(hub), '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'seed'], check=True)
    scratch = root / 'scratch/task'; scratch.parent.mkdir()
    subprocess.run(['git', '-C', str(hub), 'worktree', 'add', '-q', '-b', 'fixture-task', str(scratch)], check=True)
    m.ROOT = scratch
    with patch.object(m.Path, 'cwd', return_value=scratch):
        assert m.checkout('example/web-tools-private') == registry, 'follow the common Git directory back to the workspace'
`);
});

test('publication preserves the checkout, clones one commit instead of fetching into it, retries a race and refuses overwriting an id', () => {
  py('python/look-link.py', `
import tempfile, pathlib, subprocess
with tempfile.TemporaryDirectory() as tmp:
    root = pathlib.Path(tmp); bare = root / 'remote.git'; author = root / 'author'; registry = root / 'registry'
    def run(*args):
        return subprocess.check_output(['git', *map(str,args)], stderr=subprocess.STDOUT).decode().strip()
    run('init', '-q', '--bare', '--initial-branch=main', bare)
    run('clone', '-q', bare, author)
    run('-C', author, 'config', 'user.name', 'Fixture')
    run('-C', author, 'config', 'user.email', 'fixture@example.invalid')
    for n in range(2):
        (author / 'keep.txt').write_text(str(n))
        run('-C', author, 'add', 'keep.txt'); run('-C', author, 'commit', '-qm', 'seed')
    run('-C', author, 'push', '-q', 'origin', 'main')
    run('clone', '-q', '--depth=1', bare.as_uri(), registry)
    run('-C', registry, 'config', 'user.name', 'Fixture')
    run('-C', registry, 'config', 'user.email', 'fixture@example.invalid')
    before = run('-C', registry, 'rev-parse', 'HEAD')
    (registry / 'local-only.txt').write_text('keep me')
    status = run('-C', registry, 'status', '--porcelain')
    real = m.git; calls = []; seen = []; raced = False
    shallow = (registry / '.git' / 'shallow').read_text()
    def racing(repo, *args, **kw):
        global raced
        calls.append(args); seen.append((repo, args))
        if args[0] == 'push' and not raced:
            raced = True
            (author / 'race.txt').write_text('other writer')
            run('-C', author, 'add', 'race.txt'); run('-C', author, 'commit', '-qm', 'race')
            run('-C', author, 'push', '-q', 'origin', 'main')
        return real(repo, *args, **kw)
    m.git = racing; m.time.sleep = lambda seconds: None
    path = 'looks/2026/12/261210-abc123.json'; body = '{"id":"261210-abc123"}\\n'
    m.push(registry, path, body, 'fixture walkthrough')
    assert raced and len([a for a in calls if a[0] == 'push']) == 2
    assert any(a[0] == 'clone' and '--depth=1' in a for a in calls), 'publication should clone one commit'
    assert not any(a[0] == 'fetch' and str(repo) == str(registry) for repo, a in seen), 'the checkout was fetched into'
    assert not (registry / '.git' / 'shallow.lock').exists()
    assert run('--git-dir', bare, 'show', 'main:' + path) == body.strip()
    assert run('--git-dir', bare, 'show', 'main:race.txt') == 'other writer'
    assert run('-C', registry, 'rev-parse', 'HEAD') == before
    assert run('-C', registry, 'status', '--porcelain') == status
    assert (registry / '.git' / 'shallow').read_text() == shallow, 'the checkout lost history'
    tip = run('--git-dir', bare, 'rev-parse', 'main')
    m.push(registry, path, body, 'same walkthrough')
    assert run('--git-dir', bare, 'rev-parse', 'main') == tip
    try: m.push(registry, path, 'different', 'collision')
    except RuntimeError as e: assert 'refusing to replace' in str(e)
    else: raise AssertionError('collision was overwritten')
`);
});

test('publication subprocesses have timeouts and a permanent push denial is not retried', () => {
  py('python/look-link.py', `
import subprocess
from unittest.mock import patch
def timeout(*args, **kw):
    assert kw['timeout'] == 120
    raise subprocess.TimeoutExpired(args[0], kw['timeout'])
with patch.object(m.subprocess, 'run', side_effect=timeout):
    try: m.git('.', 'fetch', 'origin', 'main')
    except RuntimeError as e: assert 'timed out' in str(e)
    else: raise AssertionError('timeout escaped')
calls = []
def denied(repo, *args, **kw):
    calls.append(args)
    if args[0] == 'show': return subprocess.CompletedProcess(args, 1, '', 'missing')
    if args[0] == 'ls-tree': return subprocess.CompletedProcess(args, 0, '', '')
    if args[0] == 'push': return subprocess.CompletedProcess(args, 1, '', 'permission denied')
    return subprocess.CompletedProcess(args, 0, 'false\\n' if args[0] == 'rev-parse' and '--is-shallow-repository' in args else 'abc\\n', '')
with patch.object(m, 'git', side_effect=denied):
    try: m.push('.', 'record.json', '{}', 'test')
    except RuntimeError as e: assert 'permission denied' in str(e)
    else: raise AssertionError('denial was accepted')
assert len([a for a in calls if a[0] == 'push']) == 1
`);
});

// The Walkthroughs list's component, without a page to draw on.
function mountedList(GH) {
  const { window: w } = makeWindow({ url: 'https://localhost/app/' });
  let looks;
  w.Alpine = { data: (name, make) => { looks = make(); } };
  Object.assign(w, { GH, TOKEN: 't0ken' });
  runLib(w, 'lib/vanilla-bundle.js', 'lib/kits/repo-address.js', 'lib/kits/user-calls.js', 'lib/kits/kept-files.js', 'lib/kits/page-reach.js', 'lib/kits/link-route.js', 'lib/alpineComponents/looks.js');
  w.document.dispatchEvent(new w.Event('alpine:init'));
  return looks;
}

test('the Walkthroughs list reads the folder newest first, each row opening its short link', async () => {
  const older = { id: '261130-aaaaaa', intro: '', steps: [{ say: 'Only a note' }], page: 'pages/branch.html', session: 'session_01Ug8CX8EkCAFrqStmn38YoP', made: '2026-11-30T08:00:00Z' };
  const newer = { id: '261201-bbbbbb', intro: 'The new pill', steps: [{ at: 'a' }, { at: 'b' }], page: 'app/?view=rendered', session: '39b6c9ca-9ea0', made: '2026-12-01T08:00:00Z' };
  const none = { id: '261201-cccccc', intro: 'No session', steps: [{ at: 'a' }], page: 'pages/x.html', session: '', made: '2026-12-01T07:00:00Z' };
  const { GH } = fakeGH({ files: { 'looks/2026/11/261130-aaaaaa.json': older, 'looks/2026/12/261201-cccccc.json': none, 'looks/2026/12/261201-bbbbbb.json': newer, 'looks/2026/12/261202-dddddd.json': 'not JSON' } });
  const list = mountedList(GH);
  await list.start();
  const { rows } = list;
  assert.equal(list.error, '');
  assert.equal(list.left.text, '1 walkthrough could not be read: 261202-dddddd.json', 'a file that does not parse is named, not drawn');
  assert.deepEqual([...rows].map(r => r.id), ['261201-bbbbbb', '261201-cccccc', '261130-aaaaaa']);
  assert.equal(rows[0].title, 'The new pill');
  assert.equal(rows[0].href, 'https://mehrlander.github.io/web-tools/app/?view=rendered#look=261201-bbbbbb');
  assert.equal(rows[0].session, 'https://mehrlander.github.io/web-tools/pages/session.html#id=39b6c9ca');
  assert.equal(rows[0].day, '2026-12-01');
  assert.equal(rows[0].steps, 2);
  assert.deepEqual([rows[0].opens.name, rows[1].opens.name], ['Rendered', 'x.html'], 'a row names what it opens');
  assert.equal(rows[1].session, '', 'no session, no link');
  assert.equal(rows[2].title, 'Only a note', 'no intro: the first message');
  assert.equal(rows[2].session, 'https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP', 'a claude.ai id opens on claude.ai');
});

test('Rendered\'s By page rows link each change to its PR, the target at the merge, its walkthrough there and its session', async () => {
  const { window: w } = makeWindow({ url: 'https://localhost/app/' });
  runLib(w, 'lib/vanilla-bundle.js', 'lib/kits/page-reach.js', 'lib/kits/recent-renders.js', 'lib/kits/repo-address.js', 'lib/kits/link-route.js', 'lib/alpineComponents/looks.js');
  const L = w.Looks, R = w.PageReach;
  const index = R.index([
    { path: 'lib/alpineComponents/local-work.js', pages: 'web-tools:view/local', kits: '' },
    { path: 'lib/alpineComponents/fab.js', pages: 'web-tools:view/local;web-tools:pages/branch.html', kits: '' },
  ], []);
  const body = '[//]: # (guide)\n## What this PR does\nLocal work reads cleaner.\nWalk: #look=261204-abc\n[//]: # (/guide)\nhttps://claude.ai/code/session_01AbCdEfGh';
  const out = L.pageRows(R, index, [
    { number: 9, title: 'Local', merged_at: '2026-12-04T10:00:00Z', merge_commit_sha: 'abcdef1234567890', body, files: ['lib/alpineComponents/local-work.js'] },
    { number: 8, title: 'FAB', merged_at: '2026-12-03T10:00:00Z', merge_commit_sha: '1111111111112222', body: '', files: ['lib/alpineComponents/fab.js'] },
  ], [{ id: '261204-zzz', page: 'pages/branch.html', made: '2026-12-02T00:00:00Z', href: 'x' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(out.rows.map(r => [r.id, r.label, r.view]))), [['view/local', 'Local', true], ['pages/branch.html', 'branch.html', false]]);
  const [local, branch] = out.rows;
  const c = local.changes[0];
  assert.equal(c.sentence, 'Local work reads cleaner.');
  assert.equal(c.href, 'https://github.com/mehrlander/web-tools/pull/9');
  assert.equal(c.pinned, 'https://mehrlander.github.io/web-tools/pages/toss-render.html?top&gh=mehrlander/web-tools@main@abcdef123456:app/index.html&view=local');
  assert.equal(c.walk, c.pinned + '#look=261204-abc');
  assert.equal(c.session, 'https://claude.ai/code/session_01AbCdEfGh');
  assert.deepEqual([...local.shared.map(s => s.number)], [8], 'a shared change sits apart under a row that exists');
  assert.equal(local.shared[0].pinned, 'https://mehrlander.github.io/web-tools/pages/toss-render.html?top&gh=mehrlander/web-tools@main@111111111111:app/index.html&view=local');
  assert.equal(branch.changes.length, 0);
  assert.equal(branch.looks.length, 1, 'a page with only a walkthrough still has its row');
  assert.equal(L.pinnedHref('web-tools:pages/branch.html', 'abc'), 'https://mehrlander.github.io/web-tools/pages/toss-render.html?top&gh=mehrlander/web-tools@main@abc:pages/branch.html');
  const card = L.cardHtml(local);
  assert.ok(card.includes('data-part="own"') && card.includes('data-part="shared"') && !card.includes('data-part="looks"'));
  w.close();
});

test('a failed git command never prints the registry\'s address, which can hold a token', () => {
  const { dir, git } = scratchRepo();
  git('remote', 'add', 'origin', 'nowhere://someone:s3cr3t-token@example.invalid/registry');
  const [said, masked] = py('python/look-link.py', `
def why():
    try: m.push(args, 'looks/x.json', '{}', 'x')
    except RuntimeError as e: return str(e)
[why(), m.masked("fatal: unable to access 'https://x:s3cr3t-token@github.com/o/r/': no")]`, { args: dir, env: GIT_ENV });
  assert.match(said, /^git clone failed: /);
  assert.doesNotMatch(said + masked, /s3cr3t|someone/);
  assert.match(masked, /https:\/\/github\.com\/o\/r/);
});
