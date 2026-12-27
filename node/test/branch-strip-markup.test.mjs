// node/test/branch-strip-markup.test.mjs: verify toss render page strips,
// changed views routes, and standard data-title-tip tooltips.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESTATE_FILES } from './estate-source.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

const estateSrc = ESTATE_FILES.map(f => readFileSync(path.join(repoRoot, f), 'utf8')).join('\n');
const branchBriefSrc = readFileSync(path.join(repoRoot, 'lib/alpineComponents/branch-brief.js'), 'utf8');
const sessionBriefSrc = readFileSync(path.join(repoRoot, 'lib/alpineComponents/session-brief.js'), 'utf8');

test('the branch row renders frisbee dropdown button and omits staging button', () => {
  // Extract branchRowBody definition
  const startMatch = estateSrc.match(/const branchRowBody = \(panel = false\) => `([\s\S]*?)`;\s*return branchRowBody;/);
  assert.ok(startMatch, 'branchRowBody found in the estate\'s files');
  const body = startMatch[1];

  // 1. Toss render pages frisbee button
  assert.ok(body.includes('branchPages(row).length'), 'has branchPages conditional');
  const frisbeeMatch = body.match(/<template x-if="branchPages\(row\)\.length">([\s\S]*?)<\/template>/);
  assert.ok(frisbeeMatch, 'frisbee template block found');
  const frisbeeBtn = frisbeeMatch[1];
  assert.ok(
    frisbeeBtn.includes("@click.stop=\"openRowCard(row, 'renders', $event)\"") &&
    frisbeeBtn.includes('select-none leading-none">🥏</span>'),
    'has interactive frisbee button opening renders row card'
  );
  assert.ok(
    !frisbeeBtn.includes('ph ph-caret-down'),
    'dispenses with the dropdown caret on the frisbee button'
  );
  assert.ok(
    !body.includes('ph-stack'),
    'dispenses with the icon button for staging session/branch files'
  );
  assert.ok(
    estateSrc.includes("rowCard.kind === 'renders'"),
    'the card draws the renders kind'
  );
  assert.ok(
    !estateSrc.includes('Pages this branch changed, rendered via toss.'),
    'the card dispenses with redundant subtitle paragraph in renders card'
  );
  assert.ok(
    !estateSrc.includes('btn btn-xs btn-primary gap-1 font-mono shrink-0 normal-case'),
    'the card dispenses with bulky blue button in renders card'
  );
  assert.ok(
    !estateSrc.includes('x-show="row.failures" @click.stop="openSessionCard(row, \'tools\', $event)"'),
    'session rows omit standalone failure button'
  );

  // 2. Changed views strip (branchRoutes)
  assert.ok(body.includes('branchRoutes(row)'), 'has branchRoutes conditional');
  assert.ok(
    body.includes('<i class="ph ph-signpost text-base text-base-content/40 shrink-0"') &&
    body.includes('data-title-tip="Views this branch changes"></i>'),
    'signpost icon carries standard data-title-tip'
  );
  assert.ok(
    body.includes(':data-title-tip="rt.label + (rt.url ? \', on this branch: \' : rt.main ? \', on main (no tip crawled): \' : \': \')') &&
    body.includes('+ rt.hits.join(\', \')"'),
    'route chips use :data-title-tip instead of :title'
  );

  // 3. No title or :title attributes remain in branchRowBody
  const titleAttrMatches = body.match(/\b(?::?title)\s*=/g) || [];
  assert.deepEqual(
    titleAttrMatches,
    [],
    'all title and :title attributes in branchRowBody are replaced with data-title-tip or aria-label'
  );

  // 4. No em dash in branchRowBody
  assert.ok(!body.includes('\u2014'), 'no em dash in branchRowBody');
});

test('branch-brief.js Look row aligns toss render pages and uses data-title-tip tooltips', () => {
  assert.ok(
    branchBriefSrc.includes('data-title-tip="What this branch changes, as something to open"'),
    'signpost icon in branch-brief uses data-title-tip'
  );
  assert.ok(
    branchBriefSrc.includes(':data-title-tip="c.title"'),
    'route chips in branch-brief use :data-title-tip'
  );
  assert.ok(
    branchBriefSrc.includes('data-title-tip="Pages this branch changed, rendered via toss"') &&
    branchBriefSrc.includes('rendered via toss">🥏</span>'),
    'leading frisbee icon before pageChips in branch-brief'
  );
  assert.ok(
    branchBriefSrc.includes(':data-title-tip="t.title"'),
    'page chips in branch-brief use :data-title-tip'
  );
  assert.ok(
    !/\bt\.mark\b/.test(branchBriefSrc),
    'no t.mark repeated in branch-brief page chips'
  );
});

test('the frisbee leads the page chips in both briefs', () => {
  for (const [src, loop, what] of [[branchBriefSrc, 'x-for="t in pageChips"', 'page chips'], [sessionBriefSrc, 'x-for="g in pageGroups"', 'page groups']]) {
    const frisbee = src.indexOf('>🥏</span>');
    const chips = src.indexOf(loop);
    assert.ok(frisbee >= 0 && chips >= 0, `both the frisbee and the ${what} loop are in the markup`);
    assert.ok(frisbee < chips, `the frisbee leads the ${what}`);
  }
});

test('session-brief.js page strip aligns toss render pages with leading frisbee icon and data-title-tip', () => {
  assert.ok(
    sessionBriefSrc.includes('data-title-tip="Pages this session changed, rendered via toss"') &&
    sessionBriefSrc.includes('rendered via toss">🥏</span>'),
    'leading frisbee icon in session-brief page chips'
  );
  assert.ok(
    sessionBriefSrc.includes(':data-title-tip="t.title"'),
    'page chips in session-brief use :data-title-tip'
  );
  assert.ok(
    !/\bt\.mark\b/.test(sessionBriefSrc),
    'no t.mark repeated in session-brief page chips'
  );
});
