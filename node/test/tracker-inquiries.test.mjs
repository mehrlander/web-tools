// The inquiry record's contract in docs/TRACKER.md ("Inquiries"), made
// checkable. No generator reads tracker/inquiries/, so nothing else would
// notice a file whose id drifts from its name, a status outside the set, or a
// lead that is not a session id.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const findInquiriesDir = () => {
  const parent = path.dirname(repoRoot);
  const cands = [
    process.env.WEB_TOOLS_PRIVATE_DIR,
    path.join(parent, 'web-tools-private-tracker-in-private'),
    path.join(parent, 'web-tools-private', 'main'),
    path.join(parent, 'web-tools-private-main'),
    path.join(parent, 'web-tools-private'),
    repoRoot,
  ].filter(Boolean).map((r) => path.join(r, 'tracker', 'inquiries'));
  return cands.find((d) => existsSync(d)) || '';
};

const dir = findInquiriesDir();
const files = dir ? readdirSync(dir).filter((f) => f.endsWith('.md')).sort() : [];
const STATUS = new Set(['draft', 'open', 'closed', 'dropped']);

const front = (text) => {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) return null;
  return Object.fromEntries(m[1].split('\n').filter((l) => l.includes(':'))
    .map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
};

test('every inquiry file meets the record contract', () => {
  const bad = [];
  for (const f of files) {
    const text = readFileSync(path.join(dir, f), 'utf8');
    const k = front(text);
    if (!k) { bad.push(`${f}: no frontmatter`); continue; }
    if (k.id !== f.replace(/\.md$/, '')) bad.push(`${f}: id ${k.id} does not match the filename`);
    if (!/^[a-z0-9-]+-[0-9a-z]{6}$/.test(k.id || '')) bad.push(`${f}: id is not <slug>-<rrrrrr>`);
    if (!k.title) bad.push(`${f}: no title`);
    if (!STATUS.has(k.status)) bad.push(`${f}: status ${k.status} is not one of ${[...STATUS].join(', ')}`);
    if (k.lead && !/^session_[A-Za-z0-9]+$/.test(k.lead)) bad.push(`${f}: lead ${k.lead} is not a session id`);
    if (k.status === 'draft' && !k.lead) bad.push(`${f}: draft without lead:`);
    if (['closed', 'dropped'].includes(k.status) && !k.closed) bad.push(`${f}: ${k.status} without closed:`);
    if (text.includes('—')) bad.push(`${f}: em dash`);
    const heads = text.split('\n').filter((l) => l.startsWith('## '));
    if (heads.at(-1) !== '## Progress log') bad.push(`${f}: ## Progress log is not the last section`);
  }
  assert.deepEqual(bad, []);
});

test('an inquiry initiative names a row of docs/aims-initiatives.csv', () => {
  const keys = new Set(readFileSync(path.join(repoRoot, 'docs/aims-initiatives.csv'), 'utf8')
    .split('\n').slice(1).map((l) => l.split(',')[0]).filter(Boolean));
  const bad = files.map((f) => [f, front(readFileSync(path.join(dir, f), 'utf8'))?.initiative])
    .filter(([, i]) => i && !keys.has(i)).map(([f, i]) => `${f}: ${i}`);
  assert.deepEqual(bad, []);
});
