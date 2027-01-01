// Curatorial matters (matter/2): schema parity between python/matter.py and
// lib/kits/curatorial-matters.js, Python CLI lifecycle, overlap detection,
// Alpine curatorialMatter component, and form-page close URLs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeWindow, runLib, startAlpine, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { py } from './python.mjs';
import { scratch, scratchRepo } from './scratch-git.mjs';
import { repoRoot } from '../repo-root.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
runLib(window, 'lib/kits/kept-files.js', 'lib/kits/curatorial-matters.js', 'lib/kits/matters.js');
const CM = window.CuratorialMatters;
const J = (x) => JSON.parse(JSON.stringify(x));
const SCRIPT = join(repoRoot, 'python/matter.py');

const GOOD = {
  schema: 'matter/2',
  id: 'clean-doc-fixes-a1b2c3',
  title: 'Clean doc fixes',
  why: 'Small corrections ready to review in one sitting.',
  status: 'open',
  created: '2027-01-01T20:00:00+00:00',
  updated: '2027-01-01T20:00:00+00:00',
  curator: 'Gemini',
  items: [
    { kind: 'proposition', ref: '90', note: 'Removes dead diagram cue.' },
    { kind: 'inquiry', ref: 'curatorial-matters-pl0ww0' },
    { kind: 'user-call', ref: 'user-calls/abcd1234-pick.json' },
    { kind: 'pr', ref: 'mehrlander/web-tools#2800' },
  ],
};

const BAD = [
  ['wrong schema', { ...GOOD, schema: 'matter/9' }, /schema must be matter\/2/],
  ['bad id suffix', { ...GOOD, id: 'no-sfx' }, /six-character suffix/],
  ['empty title', { ...GOOD, title: '' }, /title is one line/],
  ['multiline why', { ...GOOD, why: 'one\ntwo' }, /why is one sentence/],
  ['bad status', { ...GOOD, status: 'held' }, /status is open or closed/],
  ['empty curator', { ...GOOD, curator: ' ' }, /curator is one line/],
  ['empty items', { ...GOOD, items: [] }, /items names at least one entry/],
  ['bad item kind', { ...GOOD, items: [{ kind: 'file', ref: 'a.md' }] }, /kind is proposition/],
  ['bad proposition ref', { ...GOOD, items: [{ kind: 'proposition', ref: 'abc' }] }, /proposition number/],
  ['bad inquiry ref', { ...GOOD, items: [{ kind: 'inquiry', ref: 'bad' }] }, /inquiry id/],
  ['bad pr ref', { ...GOOD, items: [{ kind: 'pr', ref: 'web-tools#1' }] }, /owner\/repo#number/],
  ['duplicate item', { ...GOOD, items: [{ kind: 'proposition', ref: '90' }, { kind: 'proposition', ref: '90' }] }, /listed twice/],
  ['unknown root field', { ...GOOD, extra: 1 }, /unknown field extra/],
];

test('curatorial-matters.js and python/matter.py agree on valid and invalid matter/2 records', () => {
  assert.deepEqual(J(CM.check(GOOD)), []);
  assert.deepEqual(J(window.Matters.check(GOOD)), []);
  const said = py('python/matter.py', [GOOD, ...BAD.map(([, o]) => o)].map((o) => ['errors', o]));
  assert.deepEqual(said.shift(), []);
  BAD.forEach(([name, obj, re], i) => {
    const jsErrs = J(CM.check(obj));
    assert.match(jsErrs.join('; '), re, name);
    assert.deepEqual(said[i], jsErrs, `${name}: JS and Python match`);
  });
});

test('Matters.standalone routes propositions to pages/proposition.html and curatorial matters to pages/matter.html', () => {
  assert.equal(window.Matters.standalone({ id: '90', proposition: { n: 90 } }), 'https://mehrlander.github.io/web-tools/pages/proposition.html#id=90');
  assert.equal(window.Matters.standalone({ id: '42' }), 'https://mehrlander.github.io/web-tools/pages/proposition.html#id=42');
  assert.equal(window.Matters.standalone(GOOD), 'https://mehrlander.github.io/web-tools/pages/matter.html#id=clean-doc-fixes-a1b2c3');
  assert.equal(window.Matters.byRelease([GOOD]).size, 0, 'matter/2 is skipped by doc-only release index');
});

test('CuratorialMatters.overlaps detects files shared across propositions in a sitting', () => {
  const shared = CM.overlaps([
    { ref: '90', files: ['mehrlander/web-tools:skills/a.md', 'mehrlander/web-tools:docs/one.md'] },
    { ref: '91', files: ['mehrlander/web-tools:skills/a.md'] },
    { ref: '92', files: ['mehrlander/web-tools:docs/two.md'] },
  ]);
  assert.deepEqual(J(shared), [{ file: 'mehrlander/web-tools:skills/a.md', propositions: ['90', '91'] }]);
  assert.deepEqual(J(CM.overlaps([{ ref: '1', files: ['a.md'] }, { ref: '2', files: ['b.md'] }])), []);
});

test('python/matter.py CLI supports new, check, add, list, show, remove, and close', () => {
  const box = scratch('curatorial-cli-');
  const store = scratchRepo({ files: { 'matters/.keep': '' }, at: join(box, 'store') });
  const run = (...args) => spawnSync('python3', ['-B', SCRIPT, ...args, '--store', store.dir], { encoding: 'utf8' });

  let r = run('new', '--title', 'Pilot sitting', '--why', 'Check CLI.', '--curator', 'Gemini',
    '--id', 'pilot-sitting-abc123', '--item', 'proposition:90', '--item-note', 'proposition:90=Quick fix');
  assert.equal(r.status, 0, r.stderr);
  const file = join(store.dir, 'matters/pilot-sitting-abc123.json');
  assert.ok(existsSync(file));

  const ck = spawnSync('python3', ['-B', SCRIPT, 'check', file, '--json'], { encoding: 'utf8' });
  assert.equal(ck.status, 0, ck.stderr);
  assert.equal(JSON.parse(ck.stdout).ok, true);

  assert.equal(run('add', 'pilot-sitting-abc123', '--item', 'inquiry:curatorial-matters-pl0ww0').status, 0);
  const listed = JSON.parse(run('list', '--json').stdout);
  assert.equal(listed.length, 1);
  assert.equal(listed[0].items.length, 2);

  const shown = JSON.parse(run('show', 'pilot-sitting-abc123', '--json').stdout);
  assert.equal(shown.items[0].note, 'Quick fix');

  assert.equal(run('remove', 'pilot-sitting-abc123', '--item', 'inquiry:curatorial-matters-pl0ww0').status, 0);
  assert.equal(run('remove', 'pilot-sitting-abc123', '--item', 'proposition:90').status, 1, 'cannot remove last item');

  assert.equal(run('close', 'pilot-sitting-abc123', '--note', 'Done.').status, 0);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).status, 'closed');
  assert.equal(JSON.parse(run('list', '--status', 'open', '--json').stdout).length, 0);
  assert.equal(JSON.parse(run('list', '--status', 'closed', '--json').stdout).length, 1);
});

test('curatorialMatter component renders bundled items, detects overlaps, and handles onClose', async () => {
  const { window: w } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
  const two = {
    ...GOOD,
    id: 'overlap-check-z1y2x3',
    items: [
      { kind: 'proposition', ref: '90' },
      { kind: 'proposition', ref: '91' },
      { kind: 'inquiry', ref: 'curatorial-matters-pl0ww0' },
      { kind: 'user-call', ref: 'user-calls/abcd1234-pick.json' },
      { kind: 'pr', ref: 'mehrlander/web-tools#2800' },
    ],
  };
  const files = {
    'mehrlander/web-tools-private:matters/overlap-check-z1y2x3.json': two,
    'mehrlander/web-tools-private:inquiries/curatorial-matters-pl0ww0.json': { id: 'curatorial-matters-pl0ww0', title: 'Curatorial matters', status: 'open', goal: 'Bundle review items.', questions: [{ n: 1 }] },
    'mehrlander/web-tools-private:user-calls/abcd1234-pick.json': { schema: 'user-call/1', question: 'Keep this?', open: true },
  };
  const gh = fakeGH({
    files,
    answers: { 'pulls/2800': { title: 'Test PR', state: 'open', draft: true, head: { ref: 'gemini/test' } } },
  });
  w.GH = gh.GH;
  w.TOKEN = 't';
  const Alpine = await startAlpine(w, [
    'lib/vanilla-bundle.js', 'lib/kits/kept-files.js', 'lib/kits/repo-address.js', 'lib/kits/word-counts.js',
    'lib/kits/curatorial-matters.js', 'lib/kits/matters.js', 'lib/kits/doc-releases.js',
    'lib/alpineComponents/matter-brief.js', 'lib/alpineComponents/curatorial-matter.js',
  ]);
  w.Matters.one = async (ref) => ({ id: String(ref), title: `Prop ${ref}`, status: 'open', summary: 'Summary', why: 'Why', releases: [{ id: `${ref}-1` }] });
  w.DocReleases.some = async (ids) => ids.map((id) => ({ id, status: 'held', file: 'mehrlander/web-tools:docs/shared.md', edits: [{ from: 'a b', to: 'a c' }] }));

  let closed = false;
  w.__cmOpts = { id: 'overlap-check-z1y2x3', onClose: () => { closed = true; } };
  const host = w.document.createElement('div');
  host.setAttribute('x-data', 'curatorialMatter(window.__cmOpts)');
  w.document.body.appendChild(host);
  Alpine.initTree(host);

  await until(() => host.querySelector('[data-part="curatorial-matter-page"]') && host.querySelector('[data-part="overlap-bar"]'), 'curatorial page and overlap bar');
  await tick(3);

  assert.equal(host.querySelectorAll('[data-curatorial-item]').length, 5);
  assert.match(host.querySelector('[data-part="overlap-bar"]').textContent, /docs\/shared\.md/);
  assert.match(host.querySelector('[data-part="overlap-bar"]').textContent, /P90, P91/);

  host.querySelector('[data-curatorial-item="inquiry:curatorial-matters-pl0ww0"]').click();
  await until(() => host.querySelector('[data-part="item-summary"]'), 'inquiry summary card');
  assert.match(host.querySelector('[data-part="item-summary"]').textContent, /Curatorial matters/);

  host.querySelector('[data-part="close"]').click();
  assert.equal(closed, true);

  Alpine.destroyTree(host);
  host.remove();
});

test('form pages include selected item params in their close return URLs', () => {
  const propHtml = readFileSync(join(repoRoot, 'pages/proposition.html'), 'utf8');
  const sessHtml = readFileSync(join(repoRoot, 'pages/session.html'), 'utf8');
  const brHtml = readFileSync(join(repoRoot, 'pages/branch.html'), 'utf8');
  assert.match(propHtml, /view=props&matter=/);
  assert.match(sessHtml, /view=sessions'.*&item=/);
  assert.match(brHtml, /view=branches'.*&item=/);
});
