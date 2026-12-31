// An inquiry record kept as data (inquiries/<id>.json): the page's reader,
// InquiryRecords.read, gives the same answer from the data as from the Markdown
// it was converted from (node/build/inquiry-data.mjs), the prose that reader
// passes over is kept, and inquiry.py adds an entry with its time and author
// filled in and refuses an incomplete one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { privateDir, privateSkip } from '../private-root.mjs';
import { R, convert, convertAll, print, toData, unkept } from '../build/inquiry-data.mjs';
import { scratch } from './scratch-git.mjs';

const MD = `---
id: sample-abc123
title: "A sample: inquiry"
status: open
opened: 2026-12-01
program: content
---

# A sample: inquiry

Goal: one page per inquiry.

Why it was opened.

## Questions

A sentence before the list.

1. **First.** Which way?
   - (A) left
   - (B) right
   Route: *owner*, after question 2.
2. **Second.** By when? Route: *evidence*, from the log.

## Positions

- **Content standing session, 2026-12-02** ([turn](https://mehrlander.github.io/web-tools/pages/session.html#id=aaaa1111)). Mine.

  1. (A), as it is shorter.
  2. By Friday.

## Decisions

- 2026-12-03 10:00Z: question 1 is (A).

## Related

- [other-abc124](other-abc124.md): beside it.

## Progress log

- 2026-12-01 09:00Z: The Content standing session opened it. Next: the owner answers question 1.
`;
const parts = { questions: ['n', 'title', 'stem', 'options', 'after', 'route'], positions: ['who', 'date', 'time', 'note', 'by', 'parts', 'general', 'answers'],
  decisions: ['date', 'time', 'text', 'qs', 'calls', 'pending'], landing: ['text', 'prs', 'qs', 'merged'], related: ['id', 'label', 'note'], log: ['date', 'time', 'text', 'next', 'lead', 'by', 'same', 'qs', 'actors'] };
const shown = (r) => JSON.parse(JSON.stringify({ goal: r.goal, intro: r.intro, prior: r.prior, standing: r.standing, front: r.front,
  ...Object.fromEntries(Object.entries(parts).map(([k, ks]) => [k, r[k].map((x) => Object.fromEntries(ks.map((f) => [f, x[f]])))])) }));

test('the data reads as the Markdown did, and holds what the reader passes over', () => {
  const d = toData(MD, ['Content']);
  assert.deepEqual(shown(R.read(print(d))), shown(R.read(MD, { programs: ['Content'] })));
  assert.deepEqual(d.other, [{ heading: 'Questions', body: 'A sentence before the list.' }]);
  assert.equal(R.siblingId('inquiries/sample-abc123.json'), 'sample-abc123');
  assert.equal(R.parse('sample-abc123.json', print(d)).questions, 2);
});

test('a position whose heading says more than its author, date and sessions keeps that heading', () => {
  const text = MD.replace('- **Content standing session, 2026-12-02**', '- **Content standing session (via worker 28f32dc5), 2026-12-02**');
  assert.equal(toData(MD, ['Content']).positions[0].heading, undefined);
  const d = toData(text, ['Content']);
  assert.match(d.positions[0].heading, /via worker 28f32dc5/);
  assert.deepEqual(unkept(text, d), []);
});

test('a folder is converted in one run: links between its records are renamed, and a record that cannot be converted is named and left', () => {
  const root = scratch('inquiry-all-'), dir = path.join(root, 'inquiries'), put = (n, t) => writeFileSync(path.join(dir, n), t);
  const at = (n) => readFileSync(path.join(dir, n), 'utf8');
  const other = (id, body = '') => `---\nid: ${id}\ntitle: Other\nstatus: open\n---\n\n# Other\n\nGoal: one. ${body}\n\n## Progress log\n\n- 2026-12-01: Opened.\n`;
  mkdirSync(dir);
  writeFileSync(path.join(root, '.web-tools.json'), JSON.stringify({ programs: [{ label: 'Content' }] }));
  put('sample-abc123.md', MD.replace('Why it was opened.', 'After [bad](bad-abc125.md#decisions), [other](./other-abc124.md#questions), [kept](kept-abc126.md), [a task](../tracker/tasks/other-abc124.md) and [notes](materials/other-abc124.md).'));
  put('other-abc124.md', other('other-abc124', 'See [sample](sample-abc123.md).'));
  put('bad-abc125.md', other('worse-abc125'));
  put('both-abc127.md', other('both-abc127'));
  put('both-abc127.json', '{ "id": "both-abc127" }\n');
  put('kept-abc126.json', print({ id: 'kept-abc126', goal: 'After [sample](sample-abc123.md) and [bad](bad-abc125.md).' }));
  const got = convertAll(dir);
  assert.deepEqual(got.converted.sort(), ['other-abc124', 'sample-abc123']);
  assert.deepEqual(got.failed, { 'bad-abc125': 'its id is worse-abc125', 'both-abc127': 'its data is already there beside it' });
  assert.deepEqual(readdirSync(dir).sort(), ['bad-abc125.md', 'both-abc127.json', 'both-abc127.md', 'kept-abc126.json', 'other-abc124.json', 'sample-abc123.json']);
  const d = JSON.parse(at('sample-abc123.json'));
  assert.equal(d.intro, 'After [bad](bad-abc125.md#decisions), [other](./other-abc124.json#questions), [kept](kept-abc126.json), [a task](../tracker/tasks/other-abc124.md) and [notes](materials/other-abc124.md).');
  assert.equal(d.related[0].id, 'other-abc124');
  assert.match(JSON.parse(at('other-abc124.json')).goal, /\(sample-abc123\.json\)/);
  assert.equal(JSON.parse(at('kept-abc126.json')).goal, 'After [sample](sample-abc123.json) and [bad](bad-abc125.md).', 'a record that was data already has its links renamed too');
  assert.deepEqual(convertAll(dir).converted, [], 'a second run finds nothing to convert');
});

const dir = privateDir(R.DIR);
test('every Markdown record reads the same as data', { skip: !dir && privateSkip(R.DIR) }, () => {
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.md'))) {
    const text = readFileSync(path.join(dir, f), 'utf8').replace(/^## Open questions$/m, '## Questions');
    if (R.front(text)?.id) assert.deepEqual(shown(R.read(print(toData(text)))), shown(R.read(text)), f);
    assert.equal(convert(path.basename(f, '.md'), text).why, undefined, f);
  }
});

test('inquiry.py fills in the time and author, and refuses an incomplete entry', () => {
  const root = scratch('inquiry-');
  mkdirSync(path.join(root, 'inquiries'));
  writeFileSync(path.join(root, '.web-tools.json'), JSON.stringify({ programs: [{ name: 'content', label: 'Content', session: 'session_Content1' }] }));
  const file = path.join(root, 'inquiries/sample-abc123.json');
  writeFileSync(file, print(toData(MD, ['Content'])));
  const run = (...a) => spawnSync('python3', [path.join(repoRoot, 'skills/inquiries/inquiry.py'), '--root', root, ...a],
    { encoding: 'utf8', input: '', env: { ...process.env, CLAUDE_CODE_REMOTE_SESSION_ID: 'cse_Content1' } });
  const before = readFileSync(file, 'utf8');
  for (const [a, why] of [
    [['log', 'sample-abc123', '--text', 'Read it.'], /--next/],
    [['log', 'sample-abc123', '--text', 'Read it.', '--next', 'x', '--next-by', 'Nobody'], /Nobody is not/],
    [['decision', 'sample-abc123', '--text', 'Yes.'], /name the question/],
    [['decision', 'sample-abc123', '--text', 'Yes.', '--questions', '9'], /no question 9/],
    [['question', 'sample-abc123', '--title', 'Third'], /--route/],
    [['position', 'sample-abc123', '--question', '1', '--text', 'A \u2014 B'], /em dash/],
  ]) { const r = run(...a); assert.notEqual(r.status, 0); assert.match(r.stderr, why); }
  assert.equal(readFileSync(file, 'utf8'), before);
  const ok = run('log', 'sample-abc123', '--text', 'Read it.', '--next', 'the owner picks', '--next-by', 'owner', '--questions', '1');
  assert.equal(ok.status, 0, ok.stderr);
  const last = R.read(readFileSync(file, 'utf8')).log.at(-1);
  assert.match(last.date + ' ' + last.time, /^\d{4}-\d\d-\d\d \d\d:\d\d$/);
  assert.deepEqual([last.by, last.next, last.actors[0].kind, last.qs, last.sessions], ['Content', 'the owner picks', 'owner', [1], ['session_Content1']]);
});

test('inquiry.py opens a record, links two both ways, and keeps one landing entry a pull request', () => {
  const root = scratch('inquiry-new-'), dir = path.join(root, 'inquiries');
  mkdirSync(dir);
  writeFileSync(path.join(root, '.web-tools.json'), JSON.stringify({ programs: [{ name: 'content', label: 'Content', session: 'session_Content1' }] }));
  const run = (...a) => spawnSync('python3', [path.join(repoRoot, 'skills/inquiries/inquiry.py'), '--root', root, ...a],
    { encoding: 'utf8', input: '', env: { ...process.env, CLAUDE_CODE_REMOTE_SESSION_ID: 'cse_Content1' } });
  const open = (slug, program = 'content') => run('new', slug, '--title', 'A question', '--goal', 'one answer.', '--program', program, '--text', 'Where it arose.',
    '--next', 'the owner picks', '--next-by', 'owner');
  assert.match(open('new-one', 'nobody').stderr, /not a program/);
  assert.match(open('New One').stderr, /slug/);
  assert.deepEqual(readdirSync(dir), []);
  const [a, b] = ['new-one', 'new-two'].map((s) => { const r = open(s); assert.equal(r.status, 0, r.stderr); return path.basename(r.stdout.trim(), '.json'); });
  const at = (id) => R.read(readFileSync(path.join(dir, id + '.json'), 'utf8'));
  assert.match(a, /^new-one-[a-z0-9]{6}$/);
  assert.deepEqual([at(a).front.status, at(a).front.program, at(a).goal, at(a).log[0].next], ['open', 'content', 'one answer.', 'the owner picks']);
  assert.equal(run('related', a, b, '--text', 'it asks the wider question.', '--back', 'it asks the narrower one.').status, 0);
  assert.deepEqual([at(a).related[0].id, at(b).related[0].id, at(b).related[0].note], [b, a, 'it asks the narrower one.']);
  assert.equal(run('log', a, '--text', 'Read it.', '--next', 'Ask the owner which', '--next-by', 'content').status, 0);
  assert.equal(at(a).log.at(-1).next, 'the Content standing session: Ask the owner which', 'the step opens with who takes it');
  assert.match(run('landing', a, '--text', '[the change](https://github.com/o/r/pull/12): Open draft').stderr, /web-tools#12/);
  for (const s of ['web-tools#12: Open draft', 'web-tools#123: Open draft', 'web-tools#12: Merged 2026-12-29']) assert.equal(run('landing', a, '--text', s).status, 0);
  assert.deepEqual(at(a).landing.map((l) => [l.text, l.merged]), [['web-tools#123: Open draft', false], ['web-tools#12: Merged 2026-12-29', true]]);
});

test('a seed needs no next step and becomes an open inquiry without losing its source or history', () => {
  const root = scratch('inquiry-seed-'), dir = path.join(root, 'inquiries');
  mkdirSync(dir);
  writeFileSync(path.join(root, '.web-tools.json'), JSON.stringify({ programs: [{ name: 'content' }] }));
  const run = (...a) => spawnSync('python3', [path.join(repoRoot, 'skills/inquiries/inquiry.py'), '--root', root, ...a],
    { encoding: 'utf8', input: '', env: { ...process.env, CLAUDE_CODE_REMOTE_SESSION_ID: 'cse_Content1' } });
  const start = run('seed', 'page-list', '--title', 'List', '--origin', 'source', '--text', 'Keep the list.');
  assert.equal(start.status, 0, start.stderr);
  const file = path.join(root, start.stdout.trim()), read = () => JSON.parse(readFileSync(file, 'utf8'));
  const seed = read();
  assert.equal(seed.status, 'seed');
  assert.equal(seed.log[0].next, undefined);
  assert.match(seed.background, /Keep the list\./);
  const promote = program => run('promote', seed.id, '--program', program, '--title', 'Where?', '--goal', 'Place the list.',
    '--text', 'The owner asked.', '--next', 'pick', '--next-by', 'owner');
  assert.notEqual(promote('unknown').status, 0);
  assert.deepEqual(read(), seed);
  assert.equal(promote('content').status, 0);
  const opened = read();
  for (const k of ['id', 'opened', 'origin', 'background']) assert.equal(opened[k], seed[k]);
  assert.deepEqual(opened.log[0], seed.log[0]);
  assert.deepEqual([opened.status, opened.title, opened.log[1].next], ['open', 'Where?', 'the owner: pick']);
  assert.notEqual(promote('content').status, 0);
  assert.deepEqual(read(), opened);
});
