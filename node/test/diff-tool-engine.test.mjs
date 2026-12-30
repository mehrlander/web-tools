// Holds kits/text-diff.js and pages/diff-tool.html to their contracts.
//
// The engine is the part with no visual tell when it goes wrong: a mis-anchored
// diff still renders as a clean grid. So the ops sequence is checked
// structurally (it must reconstruct both sides exactly and stay monotone) and
// its edit count is compared against a brute-force LCS, which is optimal by
// construction. Patience diff is allowed to be non-minimal, since anchoring on
// unique lines is the point, but it must stay within a stated factor.
//
// Two subjects, loaded the way each is written. The kit is a plain IIFE that
// attaches window.textDiff, so it is evaluated against a global stub. The
// page's component factory is lifted out of the HTML and evaluated directly: it
// touches `this.$watch` only inside init(), so its normalization, patch and
// state methods run against a bare object with no Alpine and no DOM.
//
// The kit is shared with the Stage's comparison (lib/kits/stage-compare.js),
// so these tests cover both consumers' engine.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { repoRoot } from '../repo-root.mjs';
import { loadKit } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

// htmlToText() is the one method that needs a DOM. jsdom supplies the parser
// rather than the engine being changed to accommodate the test.
globalThis.DOMParser = new JSDOM('').window.DOMParser;


// The kit: a plain IIFE that attaches window.textDiff.
const kitSrc = await readFile(path.join(repoRoot, 'lib', 'kits', 'text-diff.js'), 'utf8');
const win = globalThis;
// The ambient bundle first, the same order gh-boot's BOOT manifest uses: the
// kit escapes through window.esc, which this file supplies.
new Function('window', await readFile(path.join(repoRoot, 'lib', 'vanilla-bundle.js'), 'utf8'))(win);
new Function('window', kitSrc)(win);
const textDiff = win.textDiff;
assert.ok(textDiff && textDiff.lines, 'kits/text-diff.js did not attach window.textDiff');

// The page component, for the layers above the engine.
const html = await readFile(path.join(repoRoot, 'pages', 'diff-tool.html'), 'utf8');
const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const src = blocks.find(b => b.includes('function diffApp()'));
assert.ok(src, 'diffApp() factory not found in pages/diff-tool.html');
const factory = new Function('window', 'localStorage', 'location', 'history', 'gh', 'Alpine', 'document', src + '\nreturn diffApp();');
const freshApp = (env = {}) => factory(Object.assign(Object.create(win), env.window), env.localStorage, env.location, env.history, env.gh,
  { store: () => null }, { documentElement: { style: { setProperty() {} } } });
const app = freshApp();
const { GzPayload } = loadKit('gz-payload.js'), { RepoAddress } = loadKit('repo-address.js'), { UrlParams } = loadKit('url-params.js');

// ── helpers ────────────────────────────────────────────────────────────────

// Walk the ops back into both inputs. Any mis-indexed or dropped op shows up
// here, which is the property that actually matters for rendering.
function reconstruct(ops, a, b) {
  const left = [], right = [];
  for (const op of ops) {
    if (op.type === 'eq') { left.push(a[op.a]); right.push(b[op.b]); }
    else if (op.type === 'del') left.push(a[op.a]);
    else right.push(b[op.b]);
  }
  return { left, right };
}

// Ops must also be monotone in both indices, or the rendered line numbers run
// backwards even when the reconstruction happens to pass.
function assertMonotone(ops) {
  let lastA = -1, lastB = -1;
  for (const op of ops) {
    if (op.type === 'eq' || op.type === 'del') {
      assert.ok(op.a > lastA, `a index went backwards at ${JSON.stringify(op)}`);
      lastA = op.a;
    }
    if (op.type === 'eq' || op.type === 'add') {
      assert.ok(op.b > lastB, `b index went backwards at ${JSON.stringify(op)}`);
      lastB = op.b;
    }
  }
}

function editCount(ops) {
  return ops.filter(o => o.type !== 'eq').length;
}

// Optimal edit distance by full DP. Only used on inputs small enough for it.
function optimalEdits(a, b) {
  const n = a.length, m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  return (n - dp[0][0]) + (m - dp[0][0]);
}

function check(a, b, label, slack = 2) {
  const ops = app.diffLines(a, b);
  const { left, right } = reconstruct(ops, a, b);
  assert.deepEqual(left, a, `${label}: ops do not reconstruct A`);
  assert.deepEqual(right, b, `${label}: ops do not reconstruct B`);
  assertMonotone(ops);
  const got = editCount(ops), best = optimalEdits(a, b);
  assert.ok(got >= best, `${label}: ${got} edits beats the optimum ${best}, which is impossible`);
  assert.ok(got <= best * slack + 4,
    `${label}: ${got} edits against an optimum of ${best} is worse than the allowed factor`);
  return ops;
}

const lines = s => s.split('\n');

// ── the shapes a version comparison actually takes ─────────────────────────

test('identical input yields only equalities', () => {
  const a = lines('one\ntwo\nthree');
  const ops = check(a, a.slice(), 'identical');
  assert.equal(editCount(ops), 0);
  assert.ok(ops.every(o => o.type === 'eq'));
});

test('empty against empty', () => {
  const ops = app.diffLines([''], ['']);
  assert.deepEqual(reconstruct(ops, [''], ['']).left, ['']);
  assert.equal(editCount(ops), 0);
});

test('one side empty is all insertions', () => {
  const b = lines('a\nb\nc');
  const ops = check([], b, 'empty A');
  assert.equal(editCount(ops), 3);
  assert.ok(ops.every(o => o.type === 'add'));
});

test('a single changed line in the middle', () => {
  const a = lines('a\nb\nc\nd\ne');
  const b = lines('a\nb\nCHANGED\nd\ne');
  const ops = check(a, b, 'one changed line');
  assert.equal(editCount(ops), 2);   // one delete plus one insert
});

test('insertion at the head keeps the tail aligned', () => {
  const a = lines('a\nb\nc');
  const b = lines('new\na\nb\nc');
  const ops = check(a, b, 'head insertion');
  assert.equal(editCount(ops), 1);
});

test('a moved block does not smear across the file', () => {
  const a = lines('h1\nx\ny\nz\nh2\np\nq');
  const b = lines('h1\nh2\np\nq\nx\ny\nz');
  const ops = check(a, b, 'moved block', 3);
  assert.equal(editCount(ops), 6, 'the three moved lines, out and in');
});

test('repeated lines do not mis-anchor', () => {
  // Every line is duplicated, so nothing is a unique anchor and the block
  // falls through to Myers. This is the case patience alone cannot handle.
  const a = lines('x\nx\nx\nx\nA\nx\nx\nx\nx');
  const b = lines('x\nx\nx\nx\nB\nx\nx\nx\nx');
  const ops = check(a, b, 'all duplicates');
  assert.equal(editCount(ops), 2);
  // The same with the ends changed too, so trimming them cannot leave a block
  // of one line against one line.
  const ends = check(lines('P\nx\nx\nA\nx\nx\nQ'), lines('R\nx\nx\nB\nx\nx\nS'), 'duplicates between changes');
  assert.equal(editCount(ends), 6);
});

test('a realistic two-version document', () => {
  const base = Array.from({ length: 400 }, (_, i) => `Sec. ${i}. The provision reads as written.`);
  const edited = base.slice();
  edited[10] = 'Sec. 10. The provision reads as amended.';
  edited.splice(200, 0, 'Sec. 200a. A new section.');
  edited.splice(300, 3);
  const ops = check(base, edited, 'two versions');
  // Trimming plus anchoring should leave the edit count near the true change,
  // not proportional to the document.
  assert.ok(editCount(ops) < 20, `expected a small edit count, got ${editCount(ops)}`);
});

test('long inputs stay bounded: two 6000-line files', () => {
  // The predecessor engine allocated an n*m Int32Array here (144 million
  // entries, ~576 MB) and could not finish. This is the regression guard.
  const a = Array.from({ length: 6000 }, (_, i) => `line ${i}`);
  const b = a.slice();
  b[2500] = 'line 2500 changed';
  b.splice(4000, 0, 'inserted');
  const t0 = process.cpuUsage();
  const ops = app.diffLines(a, b);
  const ms = process.cpuUsage(t0).user / 1000;   // this process's own time, whatever else runs
  assert.deepEqual(reconstruct(ops, a, b).left, a);
  assert.deepEqual(reconstruct(ops, a, b).right, b);
  assert.equal(editCount(ops), 3);
  assert.ok(ms < 2000, `took ${ms.toFixed(0)}ms, which is too slow to be interactive`);
});

test('two unrelated large texts degrade to a replacement, and say so', () => {
  // No shared line at all, and far past MYERS_CAP: the block must come back as
  // one delete run plus one insert run, with the warning set.
  const a = Array.from({ length: 3000 }, (_, i) => `alpha ${i}`);
  const b = Array.from({ length: 3000 }, (_, i) => `beta ${i}`);
  const ops = app.diffLines(a, b);
  assert.deepEqual(reconstruct(ops, a, b).left, a);
  assert.deepEqual(reconstruct(ops, a, b).right, b);
  assert.match(textDiff.lastWarning, /too different to align/);
  assert.equal(editCount(ops), 6000);
});

test('the warning clears on the next clean diff', () => {
  const unrelated = word => Array.from({ length: 3000 }, (_, i) => word + i);
  app.diffLines(unrelated('alpha'), unrelated('beta'));
  assert.notEqual(textDiff.lastWarning, '', 'the case needs a warning to clear');
  app.diffLines(['x'], ['y']);
  assert.equal(textDiff.lastWarning, '', 'a small diff should leave no warning behind');
  assert.equal(app._diffWarn, '', 'the page mirrors the kit rather than keeping its own');
});

test('randomised inputs always reconstruct', () => {
  // Deterministic PRNG so a failure is reproducible from the seed.
  let seed = 20260729;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let trial = 0; trial < 200; trial++) {
    const n = 1 + Math.floor(rnd() * 40);
    const a = Array.from({ length: n }, () => 'L' + Math.floor(rnd() * 12));
    const b = a.filter(() => rnd() > 0.25);
    for (let i = 0; i < 6; i++) if (rnd() > 0.5) b.splice(Math.floor(rnd() * (b.length + 1)), 0, 'N' + Math.floor(rnd() * 12));
    check(a, b, `random trial ${trial} (seed ${seed})`, 3);
  }
});

// ── word-level diff inside a changed line ──────────────────────────────────

test('word diff marks only what moved', () => {
  const { lh, rh } = app.wordDiff('the quick brown fox', 'the slow brown fox');
  assert.match(lh, /<span class="w-del">quick<\/span>/);
  assert.match(rh, /<span class="w-add">slow<\/span>/);
  assert.ok(!lh.includes('>the<'), 'unchanged words should not be marked');
});

test('word diff escapes markup rather than emitting it', () => {
  const { lh, rh } = app.wordDiff('<b>x</b>', '<i>x</i>');
  assert.ok(!/<b>/.test(lh), 'source markup must be escaped');
  assert.ok(lh.includes('&lt;b&gt;'));
  assert.ok(rh.includes('&lt;i&gt;'));
});

test('word diff bails out on a pathological line instead of hanging', () => {
  const long = Array.from({ length: 5000 }, (_, i) => 'w' + i).join(' ');
  const t0 = process.cpuUsage();
  const { lh, rh } = app.wordDiff(long, long + ' tail');
  const ms = process.cpuUsage(t0).user / 1000;   // this process's own time, whatever else runs
  assert.ok(!lh.includes('w-del') && !rh.includes('w-add'), 'over the cap the line is returned plain');
  assert.ok(ms < 300, `took ${ms.toFixed(0)}ms; the cap is not doing its job`);
});

// ── patch round trip ───────────────────────────────────────────────────────

test('a generated patch applies back to the modified text', () => {
  const A = 'alpha\nbravo\ncharlie\ndelta\necho\nfoxtrot\n';
  const B = 'alpha\nbravo\nCHARLIE\ndelta\nnew line\necho\n';
  app.slots.A = { src: 'text', value: '', name: 'a.txt', content: A, loading: false, error: '' };
  app.slots.B = { src: 'text', value: '', name: 'b.txt', content: B, loading: false, error: '' };
  app.rules = [];
  app.stripHtml = false;
  app._opsCache = null;

  for (const ctx of [0, 1, 3, 8, 999]) {
    app.patchContext = ctx;
    app.genPatch();
    assert.ok(app.patch.includes('@@'), `context ${ctx}: no hunk emitted`);
    const applied = app.applyPatch(A.replace(/\n$/, ''), app.patch);
    assert.equal(applied, B.replace(/\n$/, ''), `context ${ctx}: patch did not round trip`);
  }
  // applyPatch reads neither the counts nor the new side's start, and git does.
  const a = lines('a\nb\nc\nd\ne'), b = lines('a\nb\nnew\nc\nd\ne');
  const [header] = textDiff.patch(textDiff.lines(a, b), a, b, { context: 1 }).match(/^@@.*@@$/m);
  assert.equal(header, '@@ -2,2 +2,3 @@');
});

test('with no context, a one-sided hunk is numbered as diff -U0 numbers it', () => {
  // GNU patch and git apply place such a hunk by its number alone, so a number
  // one too high puts an inserted line one row late without any error.
  const side = (text) => ({ src: 'text', value: '', name: 'f', content: text, loading: false, error: '' });
  const cases = [
    ['a\nb\nc\n', 'a\nb\nnew\nc\n', '@@ -2,0 +3,1 @@'],
    ['a\nb\nc\n', 'new\na\nb\nc\n', '@@ -0,0 +1,1 @@'],
    ['a\nb\nc\n', 'a\nc\n', '@@ -2,1 +1,0 @@'],
    ['a\nb\nc\n', 'b\nc\n', '@@ -1,1 +0,0 @@'],
  ];
  for (const [A, B, header] of cases) {
    app.slots.A = side(A); app.slots.B = side(B);
    app.rules = []; app.stripHtml = false; app._opsCache = null;
    app.patchContext = 0;
    app.genPatch();
    assert.ok(app.patch.includes(header), `expected ${header} in:\n${app.patch}`);
    assert.equal(app.applyPatch(A.trimEnd(), app.patch), B.trimEnd());
  }
});

// A patch is read by other tools, so these write files and run them. The page's
// own applier is held to the same answer: it once agreed with the generator's
// mistakes, which is why the round trip above missed them.
const applied = (tool, before, patch) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'text-diff-'));
  try {
    writeFileSync(path.join(dir, 'f'), before);
    writeFileSync(path.join(dir, 'p'), patch);
    const [cmd, args] = tool === 'git' ? ['git', ['apply', '--unidiff-zero', 'p']] : ['patch', ['-p1', '-s', '-i', 'p']];
    const r = spawnSync(cmd, args, { cwd: dir, env: { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(dir) }, encoding: 'utf8' });
    if (r.status !== 0) return tool + ': ' + (r.stderr || r.stdout);
    // git and patch both delete a file a patch empties.
    try { return readFileSync(path.join(dir, 'f'), 'utf8'); } catch { return ''; }
  } finally { rmSync(dir, { recursive: true, force: true }); }
};
const patchOf = (A, B, context) => {
  const a = A.split('\n'), b = B.split('\n');
  return textDiff.patch(textDiff.lines(a, b), a, b, { context, nameA: 'f', nameB: 'f' });
};

test('git and GNU patch accept the patch, and so does the page', () => {
  const tools = ['git', 'patch'].filter(t => spawnSync(t, ['--version']).status === 0);
  assert.ok(tools.includes('git'));
  for (const [name, A, B] of [
    ['a change by the end of the file', 'a\nb\nc\nd\n', 'a\nb\nX\nd\n'],
    ['a line added after line 2', 'a\nb\nc\nd\ne\n', 'a\nb\nNEW\nc\nd\ne\n'],
    ['a line added at the top', 'a\nb\n', 'NEW\na\nb\n'],
    ['a removed comment', '-- old comment\nselect 1\n', 'select 1\n'],
    ['no final newline on either side', 'a\nb', 'a\nc'],
    ['a final newline added', 'a\nb', 'a\nb\n'],
    ['a final newline dropped with the last line', 'a\nb\n', 'a'],
    ['an empty file filled', '', 'a\nb\n'],
    ['a file emptied', 'a\nb\n', ''],
  ]) for (const context of [0, 3]) {
    const p = patchOf(A, B, context);
    for (const tool of tools) assert.equal(applied(tool, A, p), B, `${tool}, context ${context}: ${name}\n${p}`);
    assert.equal(app.applyPatch(A, p), B, `the page, context ${context}: ${name}\n${p}`);
  }
});

test('a removed line that starts with dashes is drawn as removed', () => {
  const rows = textDiff.patchRows(patchOf('-- old comment\nselect 1\n', 'select 1\n', 3));
  assert.deepEqual(rows.slice(0, 5).map(r => r.t), ['meta', 'meta', 'hunk', 'del', 'ctx']);
});

test('identical sides produce no patch', () => {
  const same = 'one\ntwo\n';
  app.slots.A.content = same;
  app.slots.B.content = same;
  app._opsCache = null;
  app.genPatch();
  assert.equal(app.patch, '');
  assert.match(app.patchLines[0].text, /identical/);
});

test('applying a patch with no hunks is an error, not silence', () => {
  assert.throws(() => app.applyPatch('a\nb', 'not a patch at all'), /No hunks/);
});

test('a malformed hunk header names its line', () => {
  assert.throws(() => app.applyPatch('a\nb', '@@ garbage @@\n+x'), /Malformed hunk header on line 1/);
});

// ── normalization ──────────────────────────────────────────────────────────

test('the prose preset breaks on sentence ends', () => {
  app.rules = [{ find: '([.!?][")’”]?)\\s+', replace: '$1\\n', on: true }];
  app.stripHtml = false;
  app.validateRules();
  const out = app.normalize('One thing. Then another! A third? Done.');
  assert.deepEqual(out.split('\n'), ['One thing.', 'Then another!', 'A third?', 'Done.']);
});

test('a rule that is not valid regex is flagged and skipped, not thrown', () => {
  app.rules = [{ find: '([unclosed', replace: 'x', on: true }];
  app.validateRules();
  assert.equal(app.rules[0].bad, true);
  assert.equal(app.normalize('keep me'), 'keep me');
});

test('stripping HTML keeps block boundaries as line breaks', () => {
  app.rules = [];
  app.stripHtml = true;
  const out = app.normalize('<div><p>First para</p><p>Second para</p></div>');
  const kept = out.split('\n').map(s => s.trim()).filter(Boolean);
  assert.deepEqual(kept, ['First para', 'Second para']);
});

test('script and style content does not survive the strip', () => {
  app.stripHtml = true;
  app.rules = [];
  const out = app.normalize('<p>keep</p><script>var secret = 1;</script><style>.x{}</style>');
  assert.ok(!out.includes('secret'));
  assert.ok(!out.includes('.x{}'));
  assert.ok(out.includes('keep'));
});

test('normalization is off by default and leaves text alone', () => {
  assert.equal(freshApp().normalize('\n  <b>as is</b>  \n'), '\n  <b>as is</b>  \n');
});

// ── the page's own path from two texts to a patch ──────────────────────────
const compare = (A, B, o = {}) => {
  const page = Object.assign(freshApp(), o);
  Object.assign(page.slots.A, { name: 'f', content: A });
  Object.assign(page.slots.B, { name: 'f', content: B });
  page.recompute();
  return page;
};

test('the patch the page writes for two files is one git accepts', () => {
  for (const [name, A, B] of [
    ['a change in the last line', 'one\ntwo\nthree\n', 'one\ntwo\nTHREE\n'],
    ['blank lines first', '\n\none\ntwo\n', '\n\none\nTWO\n'],
    ['an indented first line', '  one\ntwo\n', '  one\nTWO\n'],
  ]) {
    const page = compare(A, B);
    assert.equal(applied('git', A, page.patch), B, name + '\n' + page.patch);
    assert.equal(page.applyPatch(A, page.patch), B, name);
  }
});

test('two texts that show no change say why', () => {
  assert.equal(compare('one\ntwo', 'one\ntwo').same, 'The two sides are identical.');
  assert.equal(compare('one\ntwo\n', 'one\ntwo').same, 'Only the newline at the end of the file differs.');
  assert.deepEqual(compare('one\ntwo\n', 'one\ntwo').stats, { add: 0, del: 0, sim: 100 }, 'a paste of a file is not a change in it');
  assert.equal(compare('one', 'ONE', { ignoreCase: true }).same, 'No differences but those ignored.');
  assert.equal(compare('one', 'two').same, '');
});

test('the counts are of the whole comparison, though the drawing stops', () => {
  const A = Array.from({ length: 10000 }, (_, i) => 'line ' + i), B = A.map((l, i) => i % 7 ? l : l + ' changed');
  const page = compare(A.join('\n'), B.join('\n'));
  assert.deepEqual(page.stats, { add: 1429, del: 1429, sim: 86 });
  assert.ok(page.numChanges < 1429, 'the arrows step through what is drawn');
  assert.match(page.notice, new RegExp(`${1429 - page.numChanges} more changes below them`));
});

test('a patch for another text is refused, and says where', () => {
  const patch = compare('one\ntwo\nthree\n', 'one\nTWO\nthree\n').patch, page = freshApp();
  assert.throws(() => page.applyPatch('alpha\nbeta\ngamma\n', patch), /line 1 is not “one”/);
  assert.throws(() => page.applyPatch('one\n', '@@ -40 +40 @@\n-two\n+TWO\n'), /it changes line 40, and this one has 1 line/);
  assert.equal(page.applyPatch('one\r\ntwo  \r\nthree\r\n', patch), 'one\r\nTWO\nthree\r\n', 'Windows line ends and spaces at an end are no other text');
  assert.equal(page.applyPatch('one\n\ntwo\nthree\n', '@@ -1,4 +1,4 @@\n one\n\n-two\n+TWO\n three\n'), 'one\n\nTWO\nthree\n', 'a blank context line that lost its space');
});

// ── state round trip ───────────────────────────────────────────────────────

test('state survives a save and load', () => {
  app.slots.A = { src: 'gh', value: 'o/r@main:p', name: 'left', content: 'a\nb', loading: false, error: '' };
  app.slots.B = { src: 'url', value: 'https://x', name: 'right', content: 'a\nc', loading: false, error: '' };
  app.rules = [{ find: 'x', replace: 'y', on: true }];
  app.stripHtml = true;
  app.ignoreCase = true;
  app.view = 'unified';

  const saved = JSON.parse(JSON.stringify(app.state()));
  Object.assign(app, { rules: [], stripHtml: false, ignoreCase: false, view: 'split' });
  app.slots.A.content = '';
  app.slots.B.content = '';

  app.loadState(saved);
  assert.equal(app.slots.A.content, 'a\nb');
  assert.equal(app.slots.B.name, 'right');
  assert.equal(app.stripHtml, true);
  assert.equal(app.ignoreCase, true);
  assert.equal(app.view, 'unified');
  assert.deepEqual(app.rules, [{ find: 'x', replace: 'y', on: true, bad: false }]);
});

test('a v1 file from the previous page still opens', () => {
  app.loadState({ v: 1, filename: 'fetchUser.js', original: 'old\n', modified: 'new\n' });
  assert.equal(app.slots.A.content, 'old\n');
  assert.equal(app.slots.B.content, 'new\n');
  assert.equal(app.slots.A.name, 'fetchUser.js');
});

test('an unknown state version is refused', () => {
  assert.throws(() => app.loadState({ v: 99 }), /Unsupported file version/);
});

// ── the kit's own surface, which the stage's Diff lens uses ─────────────────

test('the page and the kit are the same engine, not two copies', () => {
  const { lines, words, esc } = textDiff;
  Object.assign(textDiff, { lines: () => 'kit lines', words: () => 'kit words', esc: () => 'kit esc' });
  try {
    assert.equal(app.diffLines(['x'], ['y']), 'kit lines');
    assert.equal(app.wordDiff('a b', 'a c'), 'kit words');
    assert.equal(app.esc('<x>'), 'kit esc');
  } finally { Object.assign(textDiff, { lines, words, esc }); }
});

test('rows() flattens ops to the stage lens shape, with full context', () => {
  const a = ['keep', 'old', 'tail'], b = ['keep', 'new', 'tail'];
  const rows = textDiff.rows(textDiff.lines(a, b), a, b);
  assert.deepEqual(rows, [
    { t: 'ctx', line: 'keep' },
    { t: 'del', line: 'old' },
    { t: 'add', line: 'new' },
    { t: 'ctx', line: 'tail' },
  ]);
});

test('rows() reconstructs both sides too, so a copied dump is faithful', () => {
  const a = Array.from({ length: 300 }, (_, i) => 'a' + i);
  const b = a.slice();
  b.splice(50, 5);
  b.splice(120, 0, 'inserted one', 'inserted two');
  b[200] = 'changed';
  const rows = textDiff.rows(textDiff.lines(a, b), a, b);
  assert.deepEqual(rows.filter(r => r.t !== 'add').map(r => r.line), a);
  assert.deepEqual(rows.filter(r => r.t !== 'del').map(r => r.line), b);
});

test('the pair the stage used to refuse now diffs', () => {
  // stage.js capped its old LCS table at n*m > 4,000,000 and threw "files too
  // large to diff". This pair is 25 million cells.
  const a = Array.from({ length: 5000 }, (_, i) => 'line ' + i);
  const b = a.slice();
  b[4999] = 'line 4999 changed';
  const rows = textDiff.rows(textDiff.lines(a, b), a, b);
  assert.equal(rows.filter(r => r.t === 'add').length, 1);
  assert.equal(rows.filter(r => r.t === 'del').length, 1);
});

test('words() handles a null or empty side without throwing', () => {
  assert.deepEqual(textDiff.words('', ''), { lh: '', rh: '' });
  const { lh, rh } = textDiff.words(null, 'added');
  assert.equal(lh, '');
  assert.match(rh, /w-add/);
});

test('an indented changed line emits no empty highlight spans', () => {
  // '  x'.split(/(\s+)/) leads with an empty token; wrapping it produced a
  // zero-width colored span on every indented line the diff touched.
  const { lh, rh } = textDiff.words('    return old;', '    return next;');
  for (const html of [lh, rh]) {
    assert.ok(!/<span class="w-(add|del)"><\/span>/.test(html), `empty span in ${html}`);
  }
  assert.match(lh, /w-del/);
  assert.match(rh, /w-add/);
});

test('a patch of a rewrite longer than a call may take arguments is still a patch', () => {
  const side = (c) => Array.from({ length: 130000 }, (_, i) => c + i), a = side('a'), b = side('b');
  const text = textDiff.patch(textDiff.lines(a, b), a, b);
  assert.ok(textDiff.lastWarning, 'nothing in them lines up');
  assert.equal(text.split('\n').filter((l) => /^[-+][ab]\d/.test(l)).length, 260000);
});

test('numbered rows carry each side\'s line numbers, and say when a block could not be lined up', () => {
  assert.deepEqual([...textDiff.numbered('one\r\ntwo \n', 'one\ntwo\nthree\n', { trimEnd: true })],
    [{ type: 'eq', a: 1, b: 1, text: 'one' }, { type: 'eq', a: 2, b: 2, text: 'two' }, { type: 'add', a: '', b: 3, text: 'three' }]);
  assert.deepEqual([...textDiff.numbered('', '')], []);
  const far = (c) => Array.from({ length: 3000 }, (_, i) => c + i).join('\n');
  assert.match(textDiff.numbered(far('a'), far('b')).warning, /too different to align/);
});

// ── what a side holds, and what this device keeps ──────────────────────────
// A device whose storage outlives a page, over a made-up GitHub.
function device(files = {}) {
  const store = new Map(), g = fakeGH({ files }), notes = [];
  const localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  const open = async (address = '') => {
    const u = new URL('https://example.test/pages/diff-tool.html' + address);
    const location = { origin: u.origin, pathname: u.pathname, search: u.search, hash: u.hash };
    const history = { state: null, replaceState(_s, _t, to) { const n = new URL(to, u); location.search = n.search; location.hash = n.hash; } };
    const window = { GH: g.GH, innerWidth: 390, __note: (e, about) => notes.push(about.why), __pickerLoaded: true, GzPayload,
      RepoAddress, UrlParams: { get: (k) => UrlParams.get(k, location), withKey: UrlParams.withKey }, copy: { text: async () => false } };
    const page = freshApp({ window, localStorage, location, history });
    page.$watch = () => {};
    await page.init();
    // An edit as the page hears one: the box, then its watcher.
    const type = (id, text) => { page.slots[id].content = text; page.own(); page.onEdit(); };
    return Object.assign(page, { type, location });
  };
  return { open, g, notes, kept: () => JSON.parse(store.get('diffTool.v2')) };
}
const texts = (page) => [page.slots.A.content, page.slots.B.content];

test('a new text takes its own name, unless the reader typed one', async () => {
  const page = await device({ 'x/y:one.txt': 'one', 'x/y:two.txt': 'two' }).open();
  const get = async (path) => { page.slots.A.value = 'x/y:' + path; await page.fill('A'); return page.slots.A.name; };
  assert.equal(await get('one.txt'), 'one.txt');
  assert.equal(await get('two.txt'), 'two.txt');
  page.put('A', 'pasted');
  assert.deepEqual([page.slots.A.name, page.slots.A.value], ['', ''], 'a paste is no file and has no address');
  Object.assign(page.slots.A, { name: 'mine', named: true });
  assert.equal(await get('one.txt'), 'mine');
});

test('of two reads of a side, the newer stands', async () => {
  let release;
  const slow = new Promise((r) => { release = r; });
  const page = await device({ 'x/y:late.txt': async () => { await slow; return 'late'; }, 'x/y:quick.txt': 'quick' }).open();
  const s = page.slots.A;
  s.value = 'x/y:late.txt';
  const late = page.fill('A');
  s.value = 'x/y:quick.txt';
  await page.fill('A');
  release();
  await late;
  assert.deepEqual([s.name, s.content, s.loading], ['quick.txt', 'quick', false]);
});

test('a link whose files do not read shows no earlier comparison, and leaves it kept', async () => {
  const d = device();
  const first = await d.open();
  first.type('A', 'my draft'); first.type('B', 'my other draft');
  const page = await d.open('?a=x/y:a.txt&b=x/y:b.txt');
  assert.deepEqual(texts(page), ['', '']);
  assert.equal(page.tab, 'sources');
  assert.match(page.slots.A.error, /no such file.*: x\/y:a\.txt$/);
  assert.deepEqual(d.notes, ['Side A is not filled', 'Side B is not filled']);
  page.persist();
  assert.deepEqual(texts(await d.open()), ['my draft', 'my other draft']);
  const cut = await d.open('#d=H4sIAAAA');
  assert.deepEqual(texts(cut), ['', '']);
  assert.match(cut.slots.A.error, /cut short/);
});

test('a link\'s texts do not replace the reader\'s own, and an edit of them loses neither', async () => {
  const d = device({ 'x/y:a.txt': 'theirs a', 'x/y:b.txt': 'theirs b' });
  const first = await d.open();
  first.type('A', 'my draft'); first.type('B', 'my other draft');
  const page = await d.open('?a=x/y:a.txt&b=x/y:b.txt&use=main');
  assert.deepEqual(texts(page), ['theirs a', 'theirs b']);
  page.persist();
  assert.equal(d.kept().slots.A.content, 'my draft');
  assert.equal(page.earlier, true, 'the menu offers them');
  page.type('A', 'theirs a, edited');
  assert.equal(page.location.search, '?use=main', 'a reload opens the edited texts, not the link');
  const again = await d.open(page.location.search);
  assert.deepEqual(texts(again), ['theirs a, edited', 'theirs b']);
  again.bringBack();
  assert.deepEqual(texts(again), ['my draft', 'my other draft']);
  again.bringBack();
  assert.deepEqual(texts(again), ['theirs a, edited', 'theirs b'], 'and back');
});

test('copying a share link leaves this page\'s address alone, and a refused copy shows the link', async () => {
  const d = device(), page = await d.open();
  page.type('A', 'first');
  await page.shareLink();
  assert.match(page.share, /#d=/);
  assert.equal(page.location.hash, '');
  page.type('A', 'edited since');
  assert.deepEqual(texts(await d.open(page.location.search + page.location.hash)), ['edited since', '']);
  assert.equal((await d.open(new URL(page.share).hash)).slots.A.content, 'first');
});

test('a text too long to keep is said to be, and is read again where it has an address', async () => {
  const long = 'x'.repeat(600 * 1024), d = device({ 'x/y:long.txt': long });
  const page = await d.open();
  page.slots.A.value = 'x/y:long.txt';
  await page.fill('A');
  page.type('B', long);
  assert.match(page.notKept('A'), /reads it again/);
  assert.match(page.notKept('B'), /loses it/);
  const again = await d.open();
  assert.equal(again.slots.A.content.length, long.length);
  assert.match(again.slots.B.error, /too long to keep/);
});

test('a listing that failed is said beside the one repository offered, and asked for again', async () => {
  const d = device(), page = await d.open();
  const picker = {};
  page.pickerFor = () => picker;
  let up = false;
  const gh = { repo: 'x/y', repos: async () => { if (!up) throw Object.assign(new Error('500'), { status: 500 }); return [{ full_name: 'x/y' }, { full_name: 'x/z' }]; } };
  const offered = freshApp({ window: { GH: d.g.GH, gh, __note() {} }, gh });
  offered.pickerFor = () => picker;
  assert.deepEqual(await offered.grabRoots('A'), [{ repo: 'x/y', ref: '' }]);
  await new Promise((r) => setTimeout(r));
  assert.deepEqual(picker, { error: 'Could not list the repositories: GitHub had a fault of its own (500)', _loaded: false });
  up = true;
  assert.equal((await offered.grabRoots('A')).length, 2);
});
