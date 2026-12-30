// The inquiry record's contract in skills/inquiries/SKILL.md, made
// checkable. No generator reads inquiries/, so nothing else would
// notice a file whose id drifts from its name, a status outside the set, a
// missing program (a seed may have none), or the retired lead: key. A record's program names a
// programs[] entry in web-tools-private's .web-tools.json, whose standing
// session keeps the record.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { privateDir, privateRoot, privateSkip } from '../private-root.mjs';

// inquiries/ at the store's root; tracker/inquiries/ until that move lands.
const dir = privateDir('inquiries') || privateDir('tracker/inquiries');
const skip = !dir && privateSkip('inquiries');
const files = dir ? readdirSync(dir).filter((f) => /\.(?:md|json)$/.test(f)).sort() : [];
const STATUS = new Set(['seed', 'draft', 'open', 'closed', 'dropped']);
const PROGRAMS = (() => {
  try { return new Set(JSON.parse(readFileSync(path.join(privateRoot, '.web-tools.json'), 'utf8')).programs.map((p) => p.name)); }
  catch { return null; }
})();

const front = (text) => {
  if (/^\s*\{/.test(text)) return JSON.parse(text);
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) return null;
  return Object.fromEntries(m[1].split('\n').filter((l) => l.includes(':'))
    .map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
};

test('every inquiry file meets the record contract', { skip }, () => {
  const bad = [];
  for (const f of files) {
    const text = readFileSync(path.join(dir, f), 'utf8');
    const k = front(text);
    if (!k) { bad.push(`${f}: no frontmatter`); continue; }
    if (k.id !== f.replace(/\.\w+$/, '')) bad.push(`${f}: id ${k.id} does not match the filename`);
    if (!/^[a-z0-9-]+-[0-9a-z]{6}$/.test(k.id || '')) bad.push(`${f}: id is not <slug>-<rrrrrr>`);
    if (!k.title) bad.push(`${f}: no title`);
    if (!STATUS.has(k.status)) bad.push(`${f}: status ${k.status} is not one of ${[...STATUS].join(', ')}`);
    if ('lead' in k) bad.push(`${f}: lead: is retired; the program's standing session keeps the record`);
    // A seed is an idea no program keeps yet, so it may name none, then or once dropped.
    if (!k.program) { if (!['seed', 'dropped'].includes(k.status)) bad.push(`${f}: no program:`); }
    else if (PROGRAMS && !PROGRAMS.has(k.program)) bad.push(`${f}: program ${k.program} is not a programs[] name in .web-tools.json`);
    if (['closed', 'dropped'].includes(k.status) && !k.closed) bad.push(`${f}: ${k.status} without closed:`);
    if (text.includes('—')) bad.push(`${f}: em dash`);
    if (f.endsWith('.json')) { if (!Array.isArray(k.log)) bad.push(`${f}: no log`); continue; }
    const heads = text.split('\n').filter((l) => l.startsWith('## '));
    if (heads.at(-1) !== '## Progress log') bad.push(`${f}: ## Progress log is not the last section`);
  }
  assert.deepEqual(bad, []);
});

test('an inquiry initiative names a row of docs/aims-initiatives.csv', { skip }, () => {
  const keys = new Set(readFileSync(path.join(repoRoot, 'docs/aims-initiatives.csv'), 'utf8')
    .split('\n').slice(1).map((l) => l.split(',')[0]).filter(Boolean));
  const bad = files.map((f) => [f, front(readFileSync(path.join(dir, f), 'utf8'))?.initiative])
    .filter(([, i]) => i && !keys.has(i)).map(([f, i]) => `${f}: ${i}`);
  assert.deepEqual(bad, []);
});
