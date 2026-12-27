// node/walkthrough-check.mjs, the advisory check .github/workflows/walkthrough.yml
// runs on every pull request: which changed-file lists reach a renderable
// (through kits/recent-renders.js targets(), the FAB New list's own rule),
// which bodies carry a Walkthrough line inside the guide, and the verdict the
// two make. The workflow never fails a PR, so a regression here is the only
// place a broken check would show.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { repoRoot } from '../repo-root.mjs';
import { renderables, guideWalk, verdict, routeManifest } from '../walkthrough-check.mjs';

const manifest = routeManifest();
const ids = (files) => renderables(files, manifest).map(t => t.id);

// A route with a narrow file of its own, read from the manifest so the test
// follows the CSV rather than a key copied out of it.
const narrow = (() => {
  const counts = new Map();
  for (const r of manifest.routes) for (const p of r.files || []) counts.set(p, (counts.get(p) || 0) + 1);
  for (const r of manifest.routes) for (const p of r.files || []) if (counts.get(p) === 1) return { key: r.key, path: p };
  return null;
})();

const guide = (inner) => '[//]: # (guide)\n' + inner + '\n[//]: # (/guide)\n\nfooter';
const WALK = '👁️‍🗨️ [Walkthrough](https://mehrlander.github.io/web-tools/pages/branch.html#look=261210-abc123)';

test('renderables: pages/*.html and routed views count; documents, data, generated pages, nested pages and the shell do not', () => {
  assert.ok(narrow, 'the route table has a route with a file of its own');
  assert.deepEqual(ids(['pages/branch.html']), ['page:pages/branch.html']);
  assert.deepEqual(ids([narrow.path]), ['view:' + narrow.key]);
  assert.deepEqual(ids(['docs/APP.md', 'data/x.csv', 'node/walkthrough-check.mjs', '.github/workflows/walkthrough.yml']), []);
  assert.deepEqual(ids(['pages/index.html']), [], 'the hook writes pages/index.html, so it is not a session\'s page');
  assert.deepEqual(ids(['pages/sub/x.html']), [], 'only top-level pages/*.html');
  assert.deepEqual(ids([manifest.shell]), [], 'the shell touches every route and so names none');
  assert.deepEqual(ids(['lib/kits/repo-activity-cache.js']), [], 'a file many routes share is near them, not on them');
  assert.deepEqual(ids(['docs/kits.csv', 'docs/docs.csv', 'docs/components.csv', 'data/csv-census.csv', 'data/comments/web-tools.json']), [],
    'files the commit hook restamps reach no view, though the route table names them');
});

test('guideWalk: a #look= Walkthrough inside the guide markers, placed directly under the heading', () => {
  assert.deepEqual(guideWalk(guide('## What this PR does\n' + WALK + '\nThe line.')),
    { guide: true, walk: 'https://mehrlander.github.io/web-tools/pages/branch.html#look=261210-abc123', placed: true });
  assert.equal(guideWalk(guide('## What this PR does\n\n' + WALK)).placed, true, 'blank lines between do not matter');
  assert.equal(guideWalk(guide('## What this PR does\nThe line.\n' + WALK)).placed, true);
  assert.equal(guideWalk(guide('## What this PR does\n👁️‍🗨️ [Walkthrough](https://x/pages/a.html)')).walk, '', 'no #look= id');
  assert.equal(guideWalk(guide('## What this PR does\n' + WALK.replace('261210-abc123', 'DOES-NOT-EXIST'))).walk, '', 'an invalid id is not a stored walkthrough');
  assert.equal(guideWalk(guide('## What this PR does\n## Risk\n' + WALK)).placed, false, 'the next section does not count');
  assert.equal(guideWalk(guide('## What this PR does\nThe line.') + '\n' + WALK).walk, '', 'outside the markers');
  assert.deepEqual(guideWalk('## What this PR does\n' + WALK), { guide: false, walk: '', placed: false }, 'no markers, no guide');
  assert.deepEqual(guideWalk(null), { guide: false, walk: '', placed: false });
});

test('verdict: n/a without a renderable, ok with a placed line, a notice otherwise', () => {
  const body = guide('## What this PR does\n' + WALK + '\nThe line.');
  const v = (files, b) => verdict({ files, body: b, manifest });
  assert.equal(v(['docs/APP.md'], '').state, 'n/a');
  assert.equal(v(['docs/APP.md'], '').notice, false);
  assert.equal(v(['pages/branch.html'], body).state, 'ok');
  assert.equal(v(['pages/branch.html'], body).notice, false);
  assert.equal(v(['pages/branch.html'], guide('## What this PR does\nThe line.')).state, 'missing');
  assert.equal(v(['pages/branch.html'], guide('## What this PR does\nThe line.\nMore text.\n' + WALK)).state, 'misplaced');
  assert.equal(v(['pages/branch.html'], 'no guide here').state, 'no-guide');
  for (const s of ['missing', 'misplaced', 'no-guide']) {
    const r = v(['pages/branch.html'], s === 'missing' ? guide('## What this PR does\nx') : s === 'misplaced' ? guide('## What this PR does\nx\nmore\n' + WALK) : '');
    assert.equal(r.notice, true, s + ' raises a notice');
    assert.match(r.message, /pages\/branch\.html/, s + ' names the page');
  }
  assert.match(v([narrow.path], '').message, / view/, 'a view is named as a view');
});

test('the workflow passes the body through env and never fails the PR', () => {
  const yml = readFileSync(path.join(repoRoot, '.github/workflows/walkthrough.yml'), 'utf8');
  const steps = Object.values(yaml.load(yml).jobs).flatMap(job => job.steps).filter(step => step.run);
  for (const step of steps) assert.doesNotMatch(step.run, /\$\{\{/, 'no expression is spliced into the shell');
  const check = steps.find(step => step.run.includes('node node/walkthrough-check.mjs'));
  assert.equal(check.env.PR_BODY, '${{ github.event.pull_request.body }}');
  assert.equal(check['continue-on-error'], true);
});
