// python/session-render-links.py: what a reply carries for the session's
// branches now that the Branches deck rides the caption's 🌿 mark. Driven as a
// subprocess over a real checkout under a scratch estate, with GitHub skipped
// (SESSION_RENDER_LINKS_NO_GH) and TMPDIR pointed at the scratch folder.
import { test } from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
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
  return { git, commit, push, run, done: () => rmSync(dir, { recursive: true, force: true }) };
}

test('no deck line: a pushed branch that changed no page prints nothing', () => {
  const e = estate();
  try {
    assert.match(e.run(), /^No render link: no checkout under /, 'nothing ahead of main says so');
    e.git('checkout', '-q', '-b', 'claude/work');
    e.commit('lib/a.js');
    e.push();
    assert.equal(e.run(), '');
  } finally { e.done(); }
});

test('a changed page prints its render link, which reply-check accepts, and unpushed commits say so', () => {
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
    assert.deepEqual(py('skills/hooks/reply-check.py', '[m.has_link(t) for t in args]', { args: [unpushed[0], out, 'pages/x.html'] }), [true, true, false]);
    assert.ok(!/🔷|view=branches/.test(out), 'the deck is the caption\'s, not this output\'s');
    assert.equal(out.split('\n').length, 1, 'only the page, not every changed file');
  } finally { e.done(); }
});
