// skills/peeves/peeves.csv — the owner's pet peeves, the list the peeves skill
// carries and the peeves-critic agent preloads. The rows are curated from the
// owner's own corrections in the recorded sessions; this gate holds their
// shape, not their truth, which only the owner can judge.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';

const rows = parseCsv(readFileSync(path.join(repoRoot, 'skills', 'peeves', 'peeves.csv'), 'utf8'));
const agents = parseCsv(readFileSync(path.join(repoRoot, 'docs', 'agents.csv'), 'utf8'));

// Entries the owner had removed. Their ids stay unused, so a cited id never
// shifts meaning.
const DELETED = ['P09', 'P15', 'P17', 'P19', 'P20', 'P27', 'P40', 'P59', 'P61', 'P73'];

test('ids run P01 upward, missing only the deleted ones, so a cited id never shifts meaning', () => {
  const nums = rows.map(r => Number(r.id.slice(1)));
  rows.forEach((r, i) => assert.match(r.id, /^P\d{2,}$/, `row ${i + 1}`));
  nums.forEach((n, i) => i && assert.ok(n > nums[i - 1], `${rows[i].id} is out of order`));
  const gaps = [];
  for (let n = 1; n <= nums.at(-1); n++) if (!nums.includes(n)) gaps.push('P' + String(n).padStart(2, '0'));
  assert.deepEqual(gaps, DELETED, 'a gap other than a deleted entry, or a deleted id reused');
});

test('every peeve can be checked: a statement, what tripping it looks like, a session count', () => {
  for (const r of rows) {
    assert.ok(r.peeve && r.look_for, `${r.id}: needs a peeve and a look_for`);
    assert.match(r.sessions, /^\d+$/, `${r.id}: sessions is a whole number`);
    assert.doesNotMatch(r.peeve + r.look_for, /[–—]/, `${r.id}: a dash joining ideas, in the list that forbids them`);
  }
});

test('every peeve has its own short name, the label the Map view lists it by', () => {
  const names = rows.map(r => r.name);
  assert.equal(new Set(names).size, names.length, 'two peeves share a name');
  for (const r of rows) {
    assert.ok(r.name, `${r.id}: no name`);
    assert.ok(r.name.split(/\s+/).length <= 6, `${r.id}: "${r.name}" is a sentence, not a name`);
  }
});

test('consolidations preserve cited IDs and point directly to an entry with the same status', () => {
  const byId = new Map(rows.map(r => [r.id, r]));
  for (const r of rows) {
    assert.ok(['active', 'guidance'].includes(r.status), `${r.id}: unknown status`);
    if (!r.merged_into) continue;
    const target = byId.get(r.merged_into);
    assert.ok(target && target.id !== r.id, `${r.id}: missing or self-referencing target`);
    assert.ok(!target.merged_into && target.status !== 'guidance', `${r.id}: target must be an active entry`);
    assert.equal(r.status, target.status, `${r.id}: status differs from its target`);
  }
  const active = rows.filter(r => !r.merged_into && r.status === 'active');
  assert.equal(active.length, 35);
  assert.equal(rows.filter(r => r.status === 'guidance').length, 7);
  assert.equal(byId.get('P03').merged_into, 'P10', 'the jargon note follows the Term loading consolidation');
});

test('a peeve a script or hook catches names the document or check that does', () => {
  for (const r of rows.filter(r => r.detector !== 'reader'))
    assert.ok(r.owner, `${r.id}: detector ${r.detector} with no owner naming it`);
});

test('the skill and its critic agree on where the list lives', () => {
  assert.ok(existsSync(path.join(repoRoot, 'skills', 'peeves', 'SKILL.md')));
  const critic = agents.find(a => a.id === 'portable:peeves-critic');
  assert.ok(critic, 'the peeves-critic agent has a roster row');
  assert.equal(critic.preloads, 'portable:peeves', 'the critic preloads the peeves skill');
  const body = readFileSync(path.join(repoRoot, critic.path), 'utf8');
  assert.match(body, /skills\/peeves\/peeves\.csv/, 'the critic names the list file for its fallback read');
});

test('the critic agent file itself preloads the peeves skill, not only its roster row', () => {
  const critic = agents.find(a => a.id === 'portable:peeves-critic');
  const text = readFileSync(path.join(repoRoot, critic.path), 'utf8').replace(/\r\n/g, '\n');
  const fm = text.match(/^---\n([\s\S]*?)\n---/);
  assert.ok(fm, 'the critic has YAML frontmatter');
  const skills = fm[1].match(/^skills:\n((?:[ \t]+- .*\n?)+)/m);
  assert.ok(skills, 'the critic frontmatter has a skills: list');
  const listed = skills[1].split('\n').map(l => l.replace(/^\s*-\s*/, '').trim()).filter(Boolean);
  assert.ok(listed.includes('portable:peeves'), 'the frontmatter skills: list preloads portable:peeves');
});
