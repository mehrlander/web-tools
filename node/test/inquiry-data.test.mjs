// An inquiry record kept as data (inquiries/<id>.json): the page's reader,
// InquiryRecords.read, gives the same answer from the data as from the Markdown
// it was converted from (node/build/inquiry-data.mjs), the prose that reader
// passes over is kept, and inquiry.py adds an entry with its time and author
// filled in and refuses an incomplete one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { privateDir, privateSkip } from '../private-root.mjs';
import { R, print, toData } from '../build/inquiry-data.mjs';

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

const dir = privateDir(R.DIR);
test('every Markdown record reads the same as data', { skip: !dir && privateSkip(R.DIR) }, () => {
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.md'))) {
    const text = readFileSync(path.join(dir, f), 'utf8').replace(/^## Open questions$/m, '## Questions');
    if (R.front(text)?.id) assert.deepEqual(shown(R.read(print(toData(text)))), shown(R.read(text)), f);
  }
});

test('inquiry.py fills in the time and author, and refuses an incomplete entry', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'inquiry-'));
  try {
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
  } finally { rmSync(root, { recursive: true, force: true }); }
});
