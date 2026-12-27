// node/test/finds.test.mjs
// The find-session skill's Finds writer (skills/find-session/finds.py), driven
// against a throwaway registry: a bare origin holding lists/finds.json and a
// clone parked on another branch, as a session's checkout usually sits.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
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
writeFileSync(path.join(reg, '.web-tools.json'), JSON.stringify({
  programs: [{ name: 'sessions', label: 'Sessions', session: 'session_01Ug8CX9xPk1ZyngCSXmxb2a' }],
}, null, 2) + '\n');
git(reg, 'add', '.');
git(reg, 'commit', '-qm', 'init');
git(reg, 'push', '-q', 'origin', 'main');
git(reg, 'checkout', '-qb', 'claude/elsewhere');

const run = (...args) => spawnSync('python3', [FINDS, '--repo', reg, ...args], { env: ENV, encoding: 'utf8' });
const onMain = () => JSON.parse(git(path.join(tmp, 'origin.git'), 'show', 'main:lists/finds.json')).items;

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
    '📌 [Logged Finds](https://mehrlander.github.io/web-tools/app/?floor=finds): **Dropping links onto the app**',
    `- 🖋️ [Content standing session](${SESSION})`,
    `- [web-tools#1705](${PR}) Open a dropped link in place`,
    `- [\`208b13646\`](${COMMIT}) Open inquiry finds-log`,
    `- [\`lib/kits/lists.js\`](${FILE})`,
    `- 🎫 [Inquiry: Logging a find in chat](${INQUIRY})`,
  ].join('\n'));
  const [e] = onMain();
  assert.equal(e.id, 'f-dropping-links-onto-the');
  assert.equal(e.n, 1, 'the first find is F1');
  assert.deepEqual(Object.keys(e).slice(0, 2), ['id', 'n'], 'the index sits beside the id');
  assert.equal(e.session, 'a5dce315');
  assert.equal('found' in e, false, 'where the thing found stands is no longer recorded');
  assert.match(r.stderr, /--found is no longer recorded; ignored/, 'an older call still logs, with a note');
  assert.deepEqual(e.asked, { standing: 'Search' });
  assert.equal(e.hits.length, 5);
  assert.match(e.note, /web-tools#1705/, 'the list row keeps a note until it draws hits itself');
  assert.equal(git(reg, 'branch', '--show-current').trim(), 'claude/elsewhere');
  assert.equal(git(reg, 'status', '--porcelain', 'lists'), '', 'and its files are as they were');
});

test('a find with no hits says nothing found and records no state', () => {
  const r = run('add', 'A session about sonnets', '--ask', 'Was there one?');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /\*\*A session about sonnets\*\* · nothing found\n$/);
  assert.equal('found' in onMain()[0], false);
  assert.equal(onMain()[0].n, 2, 'the next find takes one past the highest index');
});

test('a find with hits records no found state either', () => {
  const r = run('add', 'Another find', '--ask', 'Where?', '--hit', 'chat', 'https://claude.ai/chat/x', 'A chat',
    '--hit', 'page', 'https://mehrlander.github.io/web-tools/app/?view=map', 'The Map');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /- 🏷️ \[A chat\]\(https:\/\/claude\.ai\/chat\/x\)/);
  assert.match(r.stdout, /- 🔷 \[The Map\]\(https:\/\/mehrlander\.github\.io\/web-tools\/app\/\?view=map\)/, 'a page is a diamond and its title');
  assert.equal('found' in onMain()[0], false);
});

test('again dates a repeat ask, adds new hits once, and says Updated', () => {
  run('add', 'A find asked for twice', '--ask', 'Where was it?', '--hit', 'pr', PR, '--hit', 'commit', COMMIT,
    '--hit', 'file', FILE, '--hit', 'session', SESSION, '--hit', 'inquiry', INQUIRY);
  const { id } = onMain()[0];
  const r = run('again', id, '--hit', 'pr', PR, '--hit', 'branch',
    'https://mehrlander.github.io/web-tools/pages/branch.html#gh=mehrlander/web-tools@claude/app-link-drop');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^📌 \[Updated Finds\]/);
  const e = onMain().find((x) => x.id === id);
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

test('a cue is stored after the text, and the block leads with the cue, bold kept', () => {
  const r = run('add', "Defining show as the owner's request verb", '--ask', 'What do I mean by show?',
    '--cue', 'A meaning for **show**', '--hit', 'session', SESSION, 'Content standing session');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^📌 \[Logged Finds\]\([^)]+\): A meaning for \*\*show\*\*\n/);
  const [e] = onMain();
  assert.deepEqual(Object.keys(e).slice(0, 4), ['id', 'n', 'text', 'cue']);
  assert.equal(e.cue, 'A meaning for **show**');
  assert.equal('image' in e, false);
  assert.equal(e.text, "Defining show as the owner's request verb");
});

test('--kind records a dish or a find, and refuses any other kind of ask', () => {
  const r = run('add', 'Everything on the glossary work', '--ask', 'Dish on the glossary work', '--kind', 'dish',
    '--hit', 'pr', PR, 'Glossary rows');
  assert.equal(r.status, 0, r.stderr);
  const [e] = onMain();
  assert.equal(e.kind, 'dish');
  assert.equal(e.text, 'Everything on the glossary work');
  const plain = run('add', 'No kind given', '--ask', 'x');
  assert.equal(plain.status, 0, plain.stderr);
  assert.equal('kind' in onMain()[0], false, 'an entry without --kind carries no kind');
  const before = onMain().length;
  const bad = run('add', 'Bad kind', '--ask', 'x', '--kind', 'question');
  assert.notEqual(bad.status, 0);
  assert.doesNotMatch(bad.stderr, /Traceback/);
  assert.equal(onMain().length, before);
});

test('a cue with no bold is bolded whole, and --image is no longer taken', () => {
  const r = run('add', 'Plain', '--ask', 'x', '--cue', 'A plain cue', '--dry-run');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /: \*\*A plain cue\*\* · nothing found/);
  const bad = run('add', 'Bad image', '--ask', 'x', '--image', 'frog');
  assert.notEqual(bad.status, 0);
  assert.doesNotMatch(bad.stderr, /Traceback/);
});

// harvest: a tiny session archive in the registry's working tree, one whole
// record, one sharded record (head plus a shard, assembled by the registry's
// own shards.py load, stubbed here), and one that ended before --since.
const SHARDS_STUB = `import json
from pathlib import Path
def load(path, root=None):
    head = json.loads(Path(path).read_text(encoding="utf-8"))
    if "shards" not in head:
        return head
    rec = {k: v for k, v in head.items() if k not in ("format", "keys", "shards")}
    for s in head["shards"]:
        body = json.loads((Path(root) / s["path"]).read_text(encoding="utf-8"))
        for field, ops in body["ops"].items():
            rows = rec.setdefault(field, [])
            for op in ops:
                rows[op["at"]:op["at"] + op["del"]] = op["rows"]
    return rec
`;
const human = (at, text) => ({ at, text, line: { origin: { kind: 'human' } } });
const say = (at, text) => ({ at, text });
mkdirSync(path.join(reg, 'sessions', 'tools'), { recursive: true });
mkdirSync(path.join(reg, 'sessions', '2026', '11'), { recursive: true });
mkdirSync(path.join(reg, 'sessions', '2026', '12'), { recursive: true });
mkdirSync(path.join(reg, 'sessions', 'shards', '2026', '12', '2026-12-02-bbbbbbbb'), { recursive: true });
writeFileSync(path.join(reg, 'sessions', 'tools', 'shards.py'), SHARDS_STUB);
writeFileSync(path.join(reg, 'sessions', '2026', '11', '2026-11-30-aaaaaaaa.json'), JSON.stringify({
  short: 'aaaaaaaa', ended: '2026-12-01T02:00:00Z', title: 'Whole record',
  prompts: [human('2026-11-30T23:00:00Z', 'Which session built the old thing?'),
    human('2026-12-01T01:00:00Z', 'Where did we put the chart kit?'),
    { at: '2026-12-01T01:30:00Z', text: 'Which session? (a task notification)', origin: 'task_notification' },
    human('2026-12-01T01:40:00Z', 'Thanks, carry on.')],
  replies: [say('2026-12-01T01:00:05Z', 'Looking.'), say('2026-12-01T01:01:00Z', 'The chart kit is lib/kits/chart.js, merged in #12.'),
    say('2026-12-01T01:02:00Z', '`Stop hook:` still running a fairly long line of noise that is the longest of all here.')],
}, null, 2));
writeFileSync(path.join(reg, 'sessions', '2026', '11', '2026-11-20-cccccccc.json'), JSON.stringify({
  short: 'cccccccc', ended: '2026-11-21T00:00:00Z', prompts: [human('2026-11-20T10:00:00Z', 'Do we have a kit for this?')], replies: [],
}));
const shard = 'sessions/shards/2026/12/2026-12-02-bbbbbbbb/1.json';
writeFileSync(path.join(reg, 'sessions', '2026', '12', '2026-12-02-bbbbbbbb.json'), JSON.stringify({
  short: 'bbbbbbbb', ended: '2026-12-02T12:00:00Z', agent_session: 'https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a',
  format: 'sharded/1', keys: ['short', 'ended', 'prompts', 'replies'], shards: [{ seq: 1, path: shard }],
}));
writeFileSync(path.join(reg, shard), JSON.stringify({ format: 'sharded/1', seq: 1, ops: {
  prompts: [{ at: 0, del: 0, rows: [human('2026-12-02T10:00:00Z', 'Did the sharded loader land?'),
    human('2026-12-02T11:00:00Z', 'Is there a test for the HARVEST command?')] }],
  replies: [{ at: 0, del: 0, rows: [say('2026-12-02T10:00:09Z', 'Yes, it merged.'), say('2026-12-02T11:00:09Z', 'Not yet.')] }],
} }));

// Local records, as the Lenovo captures them: a Codex one, an Antigravity one
// whose prompts are wrapped, and a Codex helper run, whose prompts are not the
// owner's. They start before --since and end after it.
const localRecord = (short, engine, kind, prompts, more = {}) => writeFileSync(
  path.join(reg, 'sessions', '2026', '11', '2026-11-25-' + short + '.json'), JSON.stringify({
    format: 'local-conversation/2', engine, kind, short, ended: '2026-12-01T05:00:00Z', title: '', prompts,
    opening_ask: prompts[0]?.text || '', replies: [say('2026-12-01T04:30:00Z', 'Here it is.')], ...more }));
const harvest = (...args) => {
  const r = run('harvest', '--since', '2026-12-01', '--json', ...args);
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};

test('harvest lists find-shaped owner asks since the date, sharded records included', () => {
  const c = harvest();
  assert.deepEqual(c.map((x) => x.ask), ['Where did we put the chart kit?', 'Did the sharded loader land?',
    'Is there a test for the HARVEST command?']);
  assert.equal(c[0].session, 'aaaaaaaa');
  assert.equal(c[0].name, 'Whole record');
  assert.equal(c[0].reply, 'The chart kit is lib/kits/chart.js, merged in #12.', 'the answer, not the progress line or the Stop-hook note');
  assert.equal(c[1].session, 'bbbbbbbb');
  assert.equal(c[1].standing, 'Sessions', 'a standing session is named by its seat');
  assert.equal(c[1].reply, 'Yes, it merged.');
  assert.equal(c[1].at, '2026-12-02T10:00:00.000Z');
});

test('add --session --at records the asking session and time, and harvest then skips it', () => {
  // Its own words, so only the session and the time can tie it to the ask.
  const r = run('add', 'The sharded loader', '--ask', 'Is the loader in?', '--session', 'bbbbbbbb',
    '--at', '2026-12-02T10:00:00Z', '--standing', 'Sessions');
  assert.equal(r.status, 0, r.stderr);
  const e = onMain()[0];
  assert.equal(e.session, 'bbbbbbbb');
  assert.deepEqual(e.asked, { standing: 'Sessions', at: '2026-12-02T10:00:00.000Z' });
  assert.equal(harvest().length, 2);
  const all = harvest('--all');
  assert.equal(all.length, 3);
  assert.equal(all.find((x) => x.session === 'bbbbbbbb' && x.logged).ask, 'Did the sharded loader land?');
  const text = run('harvest', '--since', '2026-12-01');
  assert.match(text.stdout, /^3 find-shaped asks since 2026-12-01, 1 already in Finds; showing the 2 not logged/);
  assert.match(text.stdout, /--session aaaaaaaa --at 2026-12-01T01:00:00\.000Z/);
});

test('harvest reads Codex and Antigravity asks, and no helper run\'s', () => {
  const typed = (at, text, kind) => ({ at, text, provenance: { kind } });
  localRecord('c0dec0dec0dec0de', 'codex', 'user', [typed('2026-12-01T03:00:00Z', 'Which session named the dock?', 'user')], { title: 'Dock names' });
  localRecord('9e319e319e319e31', 'antigravity', 'user', [typed('2026-12-01T04:00:00Z',
    '<USER_REQUEST>\nWhere did we file the <b>menu</b> page?\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\nnoon\n</ADDITIONAL_METADATA>', 'human')]);
  localRecord('6a6a6a6a6a6a6a6a', 'codex', 'subagent', [typed('2026-12-01T03:30:00Z', 'Which session is this?', 'user')]);
  const c = harvest('--all').filter((x) => x.session.length === 16);
  assert.deepEqual(c.map((x) => [x.session, x.name, x.ask]), [
    ['c0dec0dec0dec0de', 'Dock names', 'Which session named the dock?'],
    ['9e319e319e319e31', 'Where did we file the <b>menu</b> page?', 'Where did we file the <b>menu</b> page?']]);
  assert.equal(c[1].reply, 'Here it is.');
});

test('harvest refuses a bad date without a traceback', () => {
  const r = run('harvest', '--since', '12/1');
  assert.notEqual(r.status, 0);
  assert.doesNotMatch(r.stderr, /Traceback/);
});
