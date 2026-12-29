// python/session-render-links.py: what a reply carries for the session's
// branches. Driven as a subprocess over a real checkout under a scratch estate, with GitHub skipped
// (SESSION_RENDER_LINKS_NO_GH) and TMPDIR pointed at the scratch folder.
import { test } from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, mkdirSync, symlinkSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { py } from './python.mjs';

const SCRIPT = path.join(repoRoot, 'python/session-render-links.py');
// A 🥏 link to the page, pinned as branch@commit or as the commit alone.
const PAGE = /^🥏 \[pages\/x\.html\]\(https:\/\/mehrlander\.github\.io\/web-tools\/pages\/toss-render\.html#gh=acme\/app@(claude\/work@)?[0-9a-f]{7,40}:pages\/x\.html\)$/;
const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));

function estate() {
  const dir = mkdtempSync(path.join(tmpdir(), 'session-render-links-'));
  const repo = path.join(dir, 'app');
  mkdirSync(repo);
  const git = (...args) => execFileSync('git',
    ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args],
    { cwd: repo, env: ENV, encoding: 'utf8' });
  const commit = (file, text = 'x\n') => {
    mkdirSync(path.join(repo, path.dirname(file)), { recursive: true });
    writeFileSync(path.join(repo, file), text);
    git('add', '.');
    git('commit', '-q', '-m', file);
  };
  git('init', '-q', '-b', 'main');
  git('remote', 'add', 'origin', 'https://github.com/acme/app.git');
  commit('base.txt');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  const push = () => git('update-ref', 'refs/remotes/origin/claude/work', 'HEAD');
  const run = () => execFileSync('python3', [SCRIPT, '--root', dir], {
    env: { ...ENV, TMPDIR: dir, SESSION_RENDER_LINKS_NO_GH: '1' }, encoding: 'utf8' }).trim();
  return { dir, git, commit, push, run, done: () => rmSync(dir, { recursive: true, force: true }) };
}

test('a pushed branch that changed no page prints nothing', () => {
  const e = estate();
  try {
    assert.match(e.run(), /^No render link: no checkout under /, 'nothing ahead of main says so');
    e.git('checkout', '-q', '-b', 'claude/work');
    e.commit('lib/a.js');
    e.push();
    assert.equal(e.run(), '');
  } finally { e.done(); }
});

test('a changed page prints its render link, and unpushed commits say so', () => {
  const e = estate();
  try {
    e.git('checkout', '-q', '-b', 'claude/work');
    e.commit('pages/x.html', '<p>hi</p>\n');
    const unpushed = e.run().split('\n');
    assert.match(unpushed[0], /^No render link: 1 commit on claude\/work not pushed/);
    // showing.py names the branch beside the commit only once the web-tools
    // checkout it reads has an origin/main whose renderer takes that form; a
    // PR's CI checkout (fetch-depth 1) has none, so the pin is the commit alone.
    // Which form is showing.py's call, so either passes here.
    assert.match(unpushed[1], PAGE);
    e.push();
    const out = e.run();
    assert.match(out, PAGE);
    assert.ok(!/🔷|view=branches/.test(out), 'no deck of the branches');
    assert.equal(out.split('\n').length, 1, 'only the page, not every changed file');
  } finally { e.done(); }
});

// A PATH holding git, python3 and, when given, a stand-in for `gh`.
function tools(dir, gh) {
  const bin = path.join(dir, 'bin');
  mkdirSync(bin);
  for (const name of ['git', 'python3'])
    symlinkSync(execFileSync('sh', ['-c', 'command -v ' + name], { encoding: 'utf8' }).trim(), path.join(bin, name));
  if (gh) { writeFileSync(path.join(bin, 'gh'), gh); chmodSync(path.join(bin, 'gh'), 0o755); }
  return (...args) => execFileSync('python3', [SCRIPT, '--root', dir, ...args],
    { env: { ...ENV, PATH: bin, TMPDIR: dir, SESSION_RENDER_LINKS_NO_GH: '' }, encoding: 'utf8' }).trim();
}

test('a checkout with no origin/main is said to be unknown, not to have nothing', () => {
  const e = estate();
  try {
    e.git('checkout', '-q', '-b', 'claude/work');
    e.commit('pages/x.html');
    e.git('update-ref', '-d', 'refs/remotes/origin/main');
    const out = e.run();
    assert.match(out, /^CANNOT TELL: git gave no count of commits past origin\/main in app/);
    assert.equal(out.split('\n').length, 1, out);
  } finally { e.done(); }
});

test('with `gh` not installed the links still print, and one line says why a merged branch may show', () => {
  const e = estate();
  try {
    e.git('checkout', '-q', '-b', 'claude/work');
    e.commit('pages/x.html');
    e.push();
    const [why, link, ...rest] = tools(e.dir)().split('\n');
    assert.match(why, /^`gh` is not installed/);
    assert.match(link, PAGE);
    assert.deepEqual(rest, []);
  } finally { e.done(); }
});

test('a branch with no GitHub origin gets the reason and no link to a made-up repository', () => {
  const e = estate();
  try {
    e.git('checkout', '-q', '-b', 'claude/work');
    e.commit('pages/x.html');
    e.git('remote', 'remove', 'origin');
    e.git('update-ref', 'refs/remotes/origin/main', 'HEAD~1');
    const out = e.run();
    assert.match(out, /has no GitHub origin/);
    assert.doesNotMatch(out, /owner\/repo/);
  } finally { e.done(); }
});

test('the links of a merged branch are not worked out unless they are printed', () => {
  const e = estate();
  try {
    e.git('checkout', '-q', '-b', 'claude/work');
    e.commit('pages/x.html');
    e.push();
    const head = e.git('rev-parse', 'HEAD').trim();
    const run = tools(e.dir, `#!/bin/sh\necho '[{"merged_at": "2026-01-01", "head": {"sha": "${head}"}}]'\n`);
    assert.match(run(), /every branch ahead of main has a merged pull request/);
    assert.match(run('--json'), /toss-render/, 'the JSON lists them for a merged branch too');
    const asked = py('python/session-render-links.py', `
calls = []
m.showing = lambda c: calls.append(1) or ([], [])
m.merged = lambda *a: True
sys.argv = ['x', '--root', args]
m.main()
len(calls)`, { args: e.dir, env: { ...ENV } });
    assert.equal(asked, 0);
  } finally { e.done(); }
});
