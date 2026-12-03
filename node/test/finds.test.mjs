// node/test/finds.test.mjs
// The find-session skill's Finds writer (skills/find-session/finds.py), driven
// against a throwaway registry: a bare origin holding lists/finds.json and a
// clone parked on another branch, as a session's checkout usually sits.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const FINDS = path.join(repoRoot, 'skills', 'find-session', 'finds.py');
const ENV = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t',
  CLAUDE_CODE_SESSION_ID: 'a5dce315-433f-55ac-8ddb-58cb598688cf' };

const tmp = mkdtempSync(path.join(tmpdir(), 'finds-'));
const git = (cwd, ...args) => execFileSync('git', args, { cwd, env: ENV, encoding: 'utf8' });
git(tmp, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
git(tmp, 'clone', '-q', 'origin.git', 'registry');
const reg = path.join(tmp, 'registry');
mkdirSync(path.join(reg, 'lists'));
writeFileSync(path.join(reg, 'lists', 'finds.json'), JSON.stringify({ title: 'Finds', items: [] }, null, 2) + '\n');
git(reg, 'add', '.');
git(reg, 'commit', '-qm', 'init');
git(reg, 'push', '-q', 'origin', 'main');
git(reg, 'checkout', '-qb', 'claude/elsewhere');

const run = (...args) => spawnSync('python3', [FINDS, '--repo', reg, ...args], { env: ENV, encoding: 'utf8' });
const onMain = () => JSON.parse(git(reg, 'show', 'origin/main:lists/finds.json')).items;

const SESSION = 'https://mehrlander.github.io/web-tools/pages/session.html#id=39b6c9ca';
const PR = 'https://github.com/mehrlander/web-tools/pull/1705';
const COMMIT = 'https://github.com/mehrlander/web-tools/commit/208b1364652fb0b81b9cc3338f88b73ef1b6480f';
const FILE = 'https://github.com/mehrlander/web-tools/blob/main/lib/kits/lists.js';
const INQUIRY = 'https://github.com/mehrlander/web-tools/blob/main/tracker/inquiries/finds-log-0td19o.md';

test('add writes one entry to main and prints the block, rows drawn by kind', () => {
  const r = run('add', 'Dropping links onto the app', '--ask', 'Which session did link drop?',
    '--hit', 'session', SESSION, 'Content standing session', '--glyph', '1=🖋️',
    '--hit', 'pr', PR, 'Open a dropped link in place',
    '--hit', 'commit', COMMIT, 'Open inquiry finds-log',
    '--hit', 'file', FILE,
    '--hit', 'inquiry', INQUIRY, 'Logging a find in chat',
    '--found', 'landed', '--standing', 'Search');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), [
    '📌 [Logged Finds](https://mehrlander.github.io/web-tools/app/?view=search&tab=finds): **Dropping links onto the app**',
    `- 🖋️ [Content standing session](${SESSION})`,
    `- [web-tools#1705](${PR}) Open a dropped link in place`,
    `- [\`208b13646\`](${COMMIT}) Open inquiry finds-log`,
    `- [\`lib/kits/lists.js\`](${FILE})`,
    `- 🎫 [Inquiry: Logging a find in chat](${INQUIRY})`,
  ].join('\n'));
  const [e] = onMain();
  assert.equal(e.id, 'f-dropping-links-onto-the');
  assert.equal(e.session, 'a5dce315');
  assert.equal(e.found, 'landed');
  assert.deepEqual(e.asked, { standing: 'Search' });
  assert.equal(e.hits.length, 5);
  assert.match(e.note, /web-tools#1705/, 'the list row keeps a note until it draws hits itself');
  assert.equal(git(reg, 'branch', '--show-current').trim(), 'claude/elsewhere');
  assert.equal(existsSync(path.join(reg, 'lists', 'finds.json')), true);
});

test('a find with no hits says nothing found and is logged as none', () => {
  const r = run('add', 'A session about sonnets', '--ask', 'Was there one?');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /\*\*A session about sonnets\*\* · nothing found\n$/);
  assert.equal(onMain()[0].found, 'none');
});

test('a hit without a found state leaves found unset rather than guessing', () => {
  const r = run('add', 'Another find', '--ask', 'Where?', '--hit', 'chat', 'https://claude.ai/chat/x', 'A chat',
    '--hit', 'page', 'https://mehrlander.github.io/web-tools/app/?view=map', 'The Map');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /- 🏷️ \[A chat\]\(https:\/\/claude\.ai\/chat\/x\)/);
  assert.match(r.stdout, /- 🔷 \[The Map\]\(https:\/\/mehrlander\.github\.io\/web-tools\/app\/\?view=map\)/, 'a page is a diamond and its title');
  assert.equal('found' in onMain()[0], false);
});

test('again dates a repeat ask, adds new hits once, and says Updated', () => {
  const r = run('again', 'f-dropping-links-onto-the', '--hit', 'pr', PR, '--hit', 'branch',
    'https://mehrlander.github.io/web-tools/pages/branch.html#gh=mehrlander/web-tools@claude/app-link-drop');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^📌 \[Updated Finds\]/);
  const e = onMain().find((x) => x.id === 'f-dropping-links-onto-the');
  assert.equal(e.again.length, 1);
  assert.equal(e.hits.length, 6, 'the known PR is not added twice');
  assert.match(r.stdout, /- \+1 more in \[Finds\]/, 'rows cap at five');
});

test('a bad kind or a bare URL is refused, and nothing is written', () => {
  const before = onMain().length;
  for (const hit of [['thread', SESSION], ['pr', 'github.com/x/y/pull/1']]) {
    const r = run('add', 'Bad', '--ask', 'x', '--hit', ...hit);
    assert.notEqual(r.status, 0);
    assert.doesNotMatch(r.stderr, /Traceback/);
  }
  assert.equal(onMain().length, before);
});

test('a cue and an image are stored after the text, and the block leads with the cue, bold kept', () => {
  const r = run('add', "Defining show as the owner's request verb", '--ask', 'What do I mean by show?',
    '--cue', 'A meaning for **show**', '--image', '👀', '--hit', 'session', SESSION, 'Content standing session');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^📌 \[Logged Finds\]\([^)]+\): 👀 A meaning for \*\*show\*\*\n/);
  const [e] = onMain();
  assert.deepEqual(Object.keys(e).slice(0, 4), ['id', 'text', 'cue', 'image']);
  assert.equal(e.cue, 'A meaning for **show**');
  assert.equal(e.image, '👀');
  assert.equal(e.text, "Defining show as the owner's request verb");
});

test('a cue with no bold is bolded whole, and an image that is not an emoji is refused', () => {
  const r = run('add', 'Plain', '--ask', 'x', '--cue', 'A plain cue', '--dry-run');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /: \*\*A plain cue\*\* · nothing found/);
  const bad = run('add', 'Bad image', '--ask', 'x', '--image', 'frog');
  assert.notEqual(bad.status, 0);
  assert.doesNotMatch(bad.stderr, /Traceback/);
});
