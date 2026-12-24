import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

function loadKit() {
  const src = readFileSync(path.join(repoRoot, 'lib/kits/skill-outputs.js'), 'utf8');
  const ctx = { window: {}, URLSearchParams };
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: 'lib/kits/skill-outputs.js' });
  return ctx.window.SkillOutputs;
}

const SO = loadKit();

test('sortRunDirs orders dated folders newest first and excludes dotfiles', () => {
  assert.deepEqual(
    SO.sortRunDirs(['2026-10-01-alpha', '.gitkeep', '2026-12-18-beta', '2026-11-05-gamma', 'a/b']),
    ['2026-12-18-beta', '2026-11-05-gamma', '2026-10-01-alpha']
  );
});

test('normalizeManifest reads output.json fields and resolves full paths', () => {
  const raw = JSON.stringify({
    schema: 'skill-output/1',
    skill: 'show-diff',
    date: '2026-12-18',
    slug: 'sample',
    title: 'Sample diff',
    session: 'abc123',
    entry: 'diff.html',
    status: 'specimen',
    artifacts: [
      { path: 'diff.html', role: 'primary', label: 'HTML diff' },
      { path: 'output.json', role: 'manifest', label: 'Manifest' },
    ],
    inputs: [{ addr: 'mehrlander/web-tools:skills/show-diff/SKILL.md', note: 'Source' }],
  });
  const b = SO.normalizeManifest(raw, { skill: 'show-diff', folder: '2026-12-18-sample' });
  assert.equal(b.hasManifest, true);
  assert.equal(b.title, 'Sample diff');
  assert.equal(b.status, 'specimen');
  assert.equal(b.entryPath, 'skill-outputs/show-diff/2026-12-18-sample/diff.html');
  assert.equal(b.manifestPath, 'skill-outputs/show-diff/2026-12-18-sample/output.json');
  assert.equal(b.artifacts[1].fullPath, 'skill-outputs/show-diff/2026-12-18-sample/output.json');
  assert.equal(b.inputs.length, 1);
});

test('normalizeManifest falls back to index.html, diff.html, html, or json when output.json is absent', () => {
  const b1 = SO.normalizeManifest(null, { skill: 'page-design-loop', folder: '2026-12-18-run', files: ['run.json', 'notes.md', 'index.html'] });
  assert.equal(b1.hasManifest, false);
  assert.equal(b1.date, '2026-12-18');
  assert.equal(b1.entry, 'index.html');
  assert.equal(b1.entryPath, 'skill-outputs/page-design-loop/2026-12-18-run/index.html');

  const b2 = SO.normalizeManifest(null, { skill: 'show-diff', folder: '2026-12-18-edit', files: ['notes.md', 'diff.html'] });
  assert.equal(b2.entry, 'diff.html');

  const b3 = SO.normalizeManifest(null, { skill: 'passage-reading', folder: '2026-12-18-read', files: ['reading.json', 'notes.md'] });
  assert.equal(b3.entry, 'reading.json');
});

test('outputHref builds in-app links for HTML and JSON entries and empty string for Markdown', () => {
  const htmlHref = SO.outputHref({
    title: 'Diff view',
    folder: '2026-12-18-diff',
    entryPath: 'skill-outputs/show-diff/2026-12-18-diff/diff.html',
  });
  assert.equal(
    htmlHref,
    '?view=app&appRepo=mehrlander%2Fweb-tools-private&appPath=skill-outputs%2Fshow-diff%2F2026-12-18-diff%2Fdiff.html&appLabel=Diff+view'
  );

  const jsonHref = SO.outputHref(
    {
      title: 'Reading',
      folder: '2026-12-18-read',
      entryPath: 'skill-outputs/passage-reading/2026-12-18-read/reading.json',
    },
    { ref: 'gemini/skill-outputs-pilot' }
  );
  assert.equal(
    jsonHref,
    '?view=app&appRepo=mehrlander%2Fweb-tools&appPath=pages%2Fopen.html&appLabel=Reading&appRef=gemini%2Fskill-outputs-pilot#src=mehrlander/web-tools-private:skill-outputs/passage-reading/2026-12-18-read/reading.json'
  );

  const jsonMainHref = SO.outputHref(
    {
      title: 'Reading',
      folder: '2026-12-18-read',
      entryPath: 'skill-outputs/passage-reading/2026-12-18-read/reading.json',
    },
    { ref: 'main' }
  );
  assert.ok(!jsonMainHref.includes('appRef='));

  const mdHref = SO.outputHref({
    title: 'Notes',
    folder: '2026-12-18-notes',
    entryPath: 'skill-outputs/doc-audit/2026-12-18-notes/report.md',
  });
  assert.equal(mdHref, '');
});

test('normalizeManifest leaves out artifacts that name no path', () => {
  const raw = JSON.stringify({ schema: 'skill-output/1', entry: 'index.html', artifacts: [
    { path: 'index.html', label: 'Page' }, { path: '/data/rows.json' }, { path: '' }, { path: 7 }, { label: 'no path' }, null,
  ] });
  const m = SO.normalizeManifest(raw, { skill: 'show-diff', folder: '2026-12-18-sample' });
  assert.deepEqual(Array.from(m.artifacts, a => a.path), ['index.html', 'data/rows.json']);
});
