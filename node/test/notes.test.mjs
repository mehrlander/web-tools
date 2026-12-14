// node/test/notes.test.mjs
// The notes skill's writer (skills/notes/note.py), driven against a
// throwaway store: a bare origin and a clone parked on another branch, which is
// how a session's checkout of the store usually sits.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';

const NOTE = path.join(repoRoot, 'skills', 'notes', 'note.py');
const ENV = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };

const tmp = mkdtempSync(path.join(tmpdir(), 'notes-'));
const git = (cwd, ...args) => execFileSync('git', args, { cwd, env: ENV, encoding: 'utf8' });
git(tmp, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
git(tmp, 'clone', '-q', 'origin.git', 'store');
const store = path.join(tmp, 'store');
writeFileSync(path.join(store, '.web-tools.json'), '{"notes": "notes"}\n');
git(store, 'add', '.');
git(store, 'commit', '-qm', 'init');
git(store, 'push', '-q', 'origin', 'main');
git(store, 'checkout', '-qb', 'claude/elsewhere');

const run = (...args) => spawnSync('python3', [NOTE, '--store', path.join(store, 'notes'), ...args],
  { env: ENV, encoding: 'utf8' });
const onMain = () => git(store, 'show', 'origin/main:notes/notes.jsonl')
  .trim().split('\n').map((l) => JSON.parse(l));

test('add writes one line to main, whatever branch the checkout is on', () => {
  const r = run('add', 'mehrlander/web-tools#803', 'Merged cleanly.', '--author', 'claude/x');
  assert.equal(r.status, 0, r.stderr);
  const [n] = onMain();
  assert.equal(n.id, r.stdout.trim());
  assert.deepEqual(Object.keys(n), ['id', 'at', 'author', 'about', 'text']);
  assert.equal(n.about, 'mehrlander/web-tools#803');
  assert.equal(git(store, 'branch', '--show-current').trim(), 'claude/elsewhere');
  assert.equal(existsSync(path.join(store, 'notes')), false, 'the working tree is left alone');
});

test('an anchor that is not JSON is refused plainly, and nothing is written', () => {
  const before = onMain().length;
  const r = run('add', 'mehrlander/web-tools#803', 'Anchored.', '--anchor', 'docs/venues.md', '--author', 'claude/x');
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /--anchor takes a JSON text-quote anchor/);
  assert.doesNotMatch(r.stderr, /Traceback/);
  assert.equal(onMain().length, before);
});

test('a reply is a note about a note, and show nests it under its parent', () => {
  const parent = onMain()[0].id;
  const r = run('reply', parent, 'Correction: CI had not run.', '--author', 'mehrlander');
  assert.equal(r.status, 0, r.stderr);
  const reply = onMain().at(-1);
  assert.equal(reply.about, `note:${parent}`);
  const shown = run('show', 'mehrlander/web-tools#803').stdout.split('\n');
  const at = shown.findIndex((l) => l.startsWith(reply.id) || l.trim().startsWith(reply.id));
  assert.ok(at > 0 && shown[at].startsWith('  '), 'the reply is indented under the note it answers');
});

test('every locator form the skill documents is accepted', () => {
  for (const about of ['owner/repo', 'owner/repo@claude/b', 'owner/repo:docs/X.md',
    'owner/repo:docs/SNAGS.md#a-slug', 'owner/repo@main:lib/x.js']) {
    assert.equal(run('add', about, 'ok', '--author', 'claude/x').status, 0, about);
  }
});

test('what is not a locator, an empty note, and a reply to nothing are refused', () => {
  assert.notEqual(run('add', 'not a locator', 'x', '--author', 'a').status, 0);
  assert.notEqual(run('add', 'owner/repo:docs/a b.md', 'x', '--author', 'a').status, 0);
  assert.notEqual(run('add', 'owner/repo', '   ', '--author', 'a').status, 0);
  assert.notEqual(run('reply', 'nzzzz', 'x', '--author', 'a').status, 0);
});

test('the store is found by the declaration on main, whatever branch the checkout is on', () => {
  const root = path.join(tmp, 'project');
  git(tmp, 'clone', '-q', 'origin.git', 'project/store');
  git(path.join(root, 'store'), 'checkout', '-q', '--orphan', 'claude/old');
  git(path.join(root, 'store'), 'rm', '-rqf', '.');
  const r = spawnSync('python3', [NOTE, 'show', 'mehrlander/web-tools#803'],
    { env: { ...ENV, CLAUDE_PROJECT_DIR: root }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Merged cleanly\./);
});

test('from a folder inside a checkout, the store is found beside the checkout holding the script', () => {
  // The snag notes-store-search-from-the-skill-folder: findings.py run from
  // skills/tend, with the store checked out beside web-tools.
  const estate = path.join(tmp, 'estate');
  const tools = path.join(estate, 'web-tools');
  mkdirSync(path.join(tools, 'skills', 'notes'), { recursive: true });
  mkdirSync(path.join(tools, 'skills', 'tend'), { recursive: true });
  git(tools, 'init', '-q');
  copyFileSync(NOTE, path.join(tools, 'skills', 'notes', 'note.py'));
  git(estate, 'clone', '-q', path.join(tmp, 'origin.git'), 'store');
  const { CLAUDE_PROJECT_DIR, ...env } = ENV;
  const r = spawnSync('python3', [path.join(tools, 'skills', 'notes', 'note.py'), 'show', 'mehrlander/web-tools#803'],
    { cwd: path.join(tools, 'skills', 'tend'), env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Merged cleanly\./);
});

test('store discovery prioritizes plausible directories and still trusts main over branch hints', () => {
  const result = JSON.parse(execFileSync('python3', ['-c', `
import json, os, subprocess, sys, tempfile
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, sys.argv[1])
import note
with tempfile.TemporaryDirectory() as temporary:
    estate = Path(temporary)
    project = estate / 'project'
    project.mkdir()
    preferred = estate / 'z-store'
    preferred.mkdir()
    (preferred / '.web-tools.json').write_text(json.dumps({'notes': 'branch-hint'}), encoding='utf-8')
    hidden = estate / 'zz-old-branch'
    hidden.mkdir()
    for index in range(30):
        (project / ('asset-' + str(index))).write_text('not a checkout', encoding='utf-8')
        (estate / ('asset-' + str(index))).write_text('not a checkout', encoding='utf-8')
    calls = []
    mode = 'preferred'
    def fake_git(command, **kwargs):
        assert kwargs.get('encoding') == 'utf-8', 'Git text must be explicitly UTF-8'
        repo = command[2]
        assert os.path.isdir(repo), 'files must never be probed as Git checkouts'
        assert command[3:] == ['show', 'origin/main:.web-tools.json']
        calls.append(repo)
        notes = 'main-store' if mode == 'preferred' and repo == str(preferred) else None
        if mode == 'fallback' and repo == str(hidden):
            notes = 'main-only-store'
        return subprocess.CompletedProcess(command, 0, json.dumps({'notes': notes}), '')
    with patch.dict(os.environ, {'CLAUDE_PROJECT_DIR': str(project)}), patch('subprocess.run', side_effect=fake_git):
        assert note.find_store(None) == (str(preferred), 'main-store')
        assert calls == [str(preferred)], calls
        calls.clear()
        mode = 'fallback'
        assert note.find_store(None) == (str(hidden), 'main-only-store')
        assert calls[0] == str(preferred), calls
        assert len(calls) == len(set(calls)), 'a checkout must not be probed twice'
        assert len(calls) <= 3, calls
    print(json.dumps({'preferred_calls': 1, 'fallback_calls': len(calls)}))
`, path.dirname(NOTE)], { env: ENV, encoding: 'utf8' }));
  assert.equal(result.preferred_calls, 1);
  assert.ok(result.fallback_calls <= 3);
});

test('Unicode notes survive Git plumbing and display under a non-UTF-8 Python console', () => {
  const text = 'Résumé, café, 雪 and 🧪.', author = 'codex/雪';
  const env = { ...ENV, PYTHONUTF8: '0', PYTHONIOENCODING: 'cp1252' };
  const unicodeRun = (...args) => spawnSync('python3', [NOTE, '--store', path.join(store, 'notes'), ...args],
    { env, encoding: 'utf8' });
  for (const value of [text, '続く second note.']) {
    const r = unicodeRun('add', 'owner/repo:docs/unicode.md', value, '--author', author);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(onMain().at(-1).text, value);
    assert.equal(onMain().at(-1).author, author);
  }
  const shown = unicodeRun('show', 'owner/repo:docs/unicode.md');
  assert.equal(shown.status, 0, shown.stderr);
  assert.ok(shown.stdout.includes(text));
  assert.ok(shown.stdout.includes(author));
});

test('the skill is registered with the plugin and the portable index', () => {
  assert.ok(readFileSync(path.join(repoRoot, 'skills', 'notes', 'SKILL.md'), 'utf8')
    .startsWith('---\nname: notes\n'));
  const market = JSON.parse(readFileSync(path.join(repoRoot, '.claude-plugin', 'marketplace.json'), 'utf8'));
  assert.ok(market.plugins.find((p) => p.name === 'portable').skills.includes('./notes'));
  const row = parseCsv(readFileSync(path.join(repoRoot, 'docs', 'portable.csv'), 'utf8'))
    .find((p) => p.path === 'skills/notes/SKILL.md');
  assert.equal(row?.command, '/portable:notes');
});

test('a note may vote, withdraw writes an empty vote, and anything else is refused', () => {
  const about = 'mehrlander/web-tools-private:user-calls/aaaa1111-x.json';
  const r = run('add', about, 'Still holds.', '--author', 'gemini', '--vote', 'up');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(onMain().at(-1).vote, 'up');
  assert.equal(run('add', about, 'Taken back.', '--author', 'gemini', '--vote', 'withdraw').status, 0);
  assert.equal(onMain().at(-1).vote, '', 'withdraw is the empty vote, as in the Text collection');
  assert.notEqual(run('add', about, 'x', '--author', 'gemini', '--vote', 'agrees').status, 0);
});

test('a note may be marked a run note, and no other kind', () => {
  const about = 'mehrlander/web-tools:programs/sessions/README.md';
  const r = run('add', about, 'Run of today: nothing moved.', '--author', 'claude:abc', '--kind', 'run');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(onMain().at(-1).kind, 'run');
  assert.equal(run('add', about, 'Talk.', '--author', 'claude:abc').status, 0);
  assert.equal('kind' in onMain().at(-1), false, 'unmarked, a note has no kind');
  assert.notEqual(run('add', about, 'x', '--author', 'claude:abc', '--kind', 'chat').status, 0);
});

test('a note may name its readers in `to`, checked by form and against the declared programs', () => {
  const about = 'mehrlander/web-tools:docs/APP.md';
  const before = onMain().length;
  // The store declares no programs yet, so any program-shaped name passes.
  const r = run('add', about, 'For you.', '--author', 'claude:abc', '--to', '0a1b2c3d', '--to', 'testing',
    '--to', 'owner', '--to', 'claude:0a1b2c3d');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(onMain().at(-1).to, ['claude:0a1b2c3d', 'testing', 'owner'], 'a bare short is claude:<short>, once');
  assert.equal(run('add', about, 'No readers.', '--author', 'claude:abc').status, 0);
  assert.equal('to' in onMain().at(-1), false, 'with no reader the field is left out');
  for (const bad of ['claude:xyz', 'Owner', 'some one', '']) {
    const no = run('add', about, 'x', '--author', 'claude:abc', '--to', bad);
    assert.notEqual(no.status, 0, bad);
    assert.match(no.stderr, /not a reader/);
  }
  git(store, 'fetch', '-q', 'origin', 'main');
  git(store, 'checkout', '-qB', 'declare', 'origin/main');
  writeFileSync(path.join(store, '.web-tools.json'), '{"notes": "notes", "programs": [{"name": "testing"}]}\n');
  git(store, 'commit', '-qam', 'programs');
  git(store, 'push', '-q', 'origin', 'HEAD:main');
  git(store, 'checkout', '-q', 'claude/elsewhere');
  assert.equal(run('add', about, 'x', '--author', 'claude:abc', '--to', 'tasting').status, 1, 'an undeclared program is refused');
  assert.equal(run('add', about, 'Again.', '--author', 'claude:abc', '--to', 'testing').status, 0);
  assert.equal(onMain().length, before + 3);
});

test('to lists the notes addressed to a reader, newest first, and show prints one note by id', () => {
  const listed = run('to', 'testing');
  assert.equal(listed.status, 0, listed.stderr);
  const ids = [...listed.stdout.matchAll(/^(n[0-9a-z]+) {2}/gm)].map((m) => m[1]);
  // Newest first; notes written in one second keep the order they were written in, as Python's stable sort leaves them.
  const want = onMain().filter((n) => (n.to || []).includes('testing')).sort((a, b) => b.at.localeCompare(a.at)).map((n) => n.id);
  assert.deepEqual(ids, want);
  assert.match(run('to', '0a1b2c3d').stdout, /For you\./, 'a bare short reads as claude:<short>');
  assert.equal(run('to', 'codex').stdout, '');
  const id = onMain().find((n) => n.text === 'For you.').id;
  run('reply', id, 'Seen.', '--author', 'claude:0a1b2c3d');
  const one = run('show', id).stdout.split('\n');
  assert.match(one[0], new RegExp(`^${id} .* mehrlander/web-tools:docs/APP\\.md  to claude:0a1b2c3d, testing, owner$`));
  assert.equal(one[1], '  For you.');
  assert.match(one[2], /^ {2}n[0-9a-z]+ .* claude:0a1b2c3d$/, 'the reply nests under it');
  assert.notEqual(run('show', 'nzzzzzzzzzzzz').status, 0);
});
