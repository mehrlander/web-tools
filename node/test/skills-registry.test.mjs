// skills/manifest.csv — the skills registry, held to the folder both ways.
//
// Found undeclared by the 2026-08-09 reconciliation, and it was the clearest
// case of the class: a real registry, exact coverage (34 of 34 on the day it was
// checked), a `meta.snapshot_date` implying someone refreshes it, and no gate
// and no builder anywhere in the repo. Its accuracy rested entirely on whoever
// last added a skill remembering to add a row. This is the check that was
// missing, not a new convention.
//
// It stays hand-kept rather than generated. The manifest is a SNAPSHOT served
// to other repos over raw.githubusercontent, and a description written for that
// audience is not always the SKILL.md front-matter line verbatim. Generating it
// would decide that question by fiat; gating it leaves the judgment and removes
// the drift.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';

const skillsDir = path.join(repoRoot, 'skills');
const manifest = { skills: parseCsv(readFileSync(path.join(skillsDir, 'manifest.csv'), 'utf8')) };

// A directory without a SKILL.md is not a skill: hooks/ is the plugin's hook
// bundle, which has shared this tree since 2026-09-27.
const onDisk = readdirSync(skillsDir, { withFileTypes: true })
  .filter(e => e.isDirectory() && existsSync(path.join(skillsDir, e.name, 'SKILL.md')))
  .map(e => e.name).sort();

test('every skill directory has exactly one manifest row, and every row a directory', () => {
  const rows = manifest.skills.map(s => s.name);
  assert.equal(new Set(rows).size, rows.length, 'a skill name appears in two rows');
  assert.deepEqual([...rows].sort(), onDisk,
    'skills/manifest.csv and skills/ disagree; add the row, or drop it if the skill is gone');
});

test('every row carries a description', () => {
  for (const s of manifest.skills) {
    assert.ok(s.description && s.description.length > 30,
      `${s.name}: a description short enough to be a placeholder is not a trigger line`);
  }

});

// The manifest is served to other repos by absolute URL, so a wrong source is
// not a cosmetic error: it points consumers at a tree that may not be this one.
test('the skill that fetches the library names this repo and this folder', () => {
  // The URL used to be copied into the manifest as `source`. It is stated by
  // load-skill, which is the thing that does the fetching, so it is read there.
  const skill = readFileSync(path.join(repoRoot, 'skills/load-skill/SKILL.md'), 'utf8');
  // Every library address it gives, but the one it shows as another source.
  const from = [...skill.matchAll(/raw\.githubusercontent\.com\/([^\s`"]*?\/skills)\b/g)].map(m => m[1]).filter(a => !a.startsWith('other/repo/'));
  assert.ok(from.length);
  assert.deepEqual([...new Set(from)], ['mehrlander/web-tools/main/skills'],
    'the loader skill must name this repo and this folder; other repos fetch against it');
});

// archive/skills/archive.csv — the retired skills, held to their folder the same
// way. The Map view's Skills tab renders it as the foot of Yours, so a folder
// with no row would be a retired skill nobody can find, and a row with no folder
// would link a SKILL.md that is not there.
const archiveDir = path.join(repoRoot, 'archive', 'skills');
const archived = parseCsv(readFileSync(path.join(archiveDir, 'archive.csv'), 'utf8'));

test('every archived skill folder has exactly one archive row, and every row a folder', () => {
  const rows = archived.map(s => s.name);
  const folders = readdirSync(archiveDir, { withFileTypes: true })
    .filter(e => e.isDirectory() && existsSync(path.join(archiveDir, e.name, 'SKILL.md')))
    .map(e => e.name).sort();
  assert.equal(new Set(rows).size, rows.length, 'a skill name appears in two archive rows');
  assert.deepEqual([...rows].sort(), folders,
    'archive/skills/archive.csv and archive/skills/ disagree; add the row with the folder');
});

test('a retired skill is out of the roster, dated, explained, and its successor exists', () => {
  for (const s of archived) {
    assert.ok(!onDisk.includes(s.name), `${s.name}: retired but still a folder under skills/`);
    assert.match(s.retired, /^\d{4}-\d{2}-\d{2}$/, `${s.name}: retired is a date`);
    assert.ok(s.reason && s.reason.length > 20, `${s.name}: the reason says why`);
    if (s.successor) assert.ok(existsSync(path.join(repoRoot, s.successor)),
      `${s.name}: successor ${s.successor} is not in the tree`);
  }
});
