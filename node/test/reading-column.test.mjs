// skills/hooks/reading-column.py — a Tailwind class that narrows text
// to a reading column (html-style rule 3), plus the guard hook that refuses
// one at edit time.
//
// What is pinned here is the CLASSIFIER, the guard's decision, and the repo's
// cleanliness. The classifier first, because the obvious version of this scan
// is wrong in a way that reads as a finding twice over:
//
//   1. `max-w-*` anywhere. There are 189 in this repo and only 69 were the
//      rule: `max-w-none` is how a `prose` block gets UNCAPPED, `modal-box
//      max-w-2xl` is daisyUI component sizing, and 5xl through 7xl are page
//      shells with nothing on a text element.
//   2. The token anywhere on the line. Both findings name themselves in
//      ordinary prose: code comments explain why a cap was removed, and
//      `prose` is an English word. Unanchored, the first run of this scanner
//      reported 234 findings of which 161 were the word "prose" in a comment.
//
// So the scan is anchored to class attributes, and the size list is exactly
// what rule 3 names. Measured 2026-09-01 on the Map view's tab gloss, which is
// where this started: the sentence wanted 842px, `max-w-3xl` gave it 768, and
// `text-balance` evened the halves to 426 and 412, so the break landed
// mid-phrase beside a 1242px tab strip.
//
// The guard is tested through its stdin contract, the way the harness calls it,
// because its one interesting property is not in the scanner: it judges the
// RESULT of the pending edit, so a file that already carried a violation cannot
// be edited until it is clean, while a fixing edit always passes.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { put, scratch } from './scratch-git.mjs';

const hooks = path.join(repoRoot, 'skills', 'hooks');
const script = path.join(hooks, 'reading-column.py');
const guard = path.join(hooks, 'reading-column-guard.sh');

// Returns { code, out }. The script exits 1 under --check on a finding, so a
// non-zero exit is an outcome here rather than a failure.
function run(args) {
  try {
    return { code: 0, out: execFileSync('python3', [script, ...args], { cwd: repoRoot, encoding: 'utf8' }) };
  } catch (e) {
    return { code: e.status, out: (e.stdout || '') + (e.stderr || '') };
  }
}

const page = (body) => path.join(put(scratch('reading-column-'), { 'page.html': body }), 'page.html');

// What the scanner reports in a page, by class. A page of many lines costs one
// start of Python.
const found = (...lines) => [...run([page(lines.join('\n'))]).out.matchAll(/^.*page\.html:\d+: (.*)$/gm)].map((m) => m[1]);
const el = (cls) => `<div class="mx-auto ${cls}">x</div>`;

// The guard's stdin contract. Returns the deny reason, or '' when it allows.
function ask(payload) {
  const out = execFileSync('bash', [guard], { input: JSON.stringify(payload), encoding: 'utf8' });
  if (!out.trim()) return '';
  return JSON.parse(out).hookSpecificOutput.permissionDecisionReason;
}

const SIZES = ['max-w-prose', 'max-w-2xl', 'max-w-3xl', 'max-w-4xl'];
test('every size rule 3 names is reported', () => {
  assert.deepEqual(found(...SIZES.map(el), '<div class="container mx-auto">x</div>'), [...SIZES, 'container mx-auto']);
});

// The sizes that are page shells and components, not reading measures. A scan
// that flags these sends someone to "fix" working layout.
test('wider shells and smaller component widths are never reported', () => {
  assert.deepEqual(found(...['max-w-5xl', 'max-w-6xl', 'max-w-7xl', 'max-w-xl', 'max-w-lg', 'max-w-md', 'max-w-sm', 'max-w-xs', 'max-w-full'].map(el)), []);
});

test('!max-w-none is the prose UNDO and is never reported', () => {
  assert.deepEqual(found(el('prose prose-sm !max-w-none')), []);
});

test('the PLAIN max-w-none is reported, because it loses to the cascade', () => {
  // The bang is the whole rule. Typography ships plain unlayered CSS setting
  // `.prose{max-width:65ch}`; Tailwind v4 puts its utilities in
  // `@layer utilities`, and an unlayered rule beats every layer whatever the
  // source order. So the plain utility reads as the undo and is not one. This
  // scanner taught the plain form until 2026-09-02, and four files carried it
  // while four others already carried the bang.
  assert.deepEqual(found(el('prose prose-sm max-w-none')), ['prose']);
});

test('a prose run with no undo at all is reported: same 65ch cap, no max-w-* to grep', () => {
  assert.deepEqual(found(el('prose prose-sm px-6')), ['prose']);
});

// Both findings name themselves in English. This is the 161-false-positive case.
test('the class named in a comment is not a finding', () => {
  assert.deepEqual(found('<!-- the list carried max-w-3xl while the right rail did not -->', '// this doc is the prose around that'), []);
});

test('modal-box sizing is exempt', () => {
  assert.deepEqual(found(el('modal-box max-w-2xl p-0')), []);
});

test('reading-column-ok suppresses the line, and the line above it', () => {
  assert.deepEqual(found(el('max-w-2xl') + ' <!-- reading-column-ok -->'), []);
  // The line above is what a finding inside a template literal needs: the line
  // itself can carry neither a JS comment nor anything but markup.
  assert.deepEqual(found('<!-- reading-column-ok -->', el('max-w-2xl')), []);
});

test('--check exits non-zero on a finding and zero on a clean tree', () => {
  assert.equal(run(['--check', page(el('max-w-3xl'))]).code, 1);
  assert.equal(run([page(el('max-w-3xl'))]).code, 0, 'advisory without --check');
  const clean = run(['--check', page(el('text-base'))]);
  assert.deepEqual([clean.code, clean.out], [0, 'reading-column: none in 1 file(s); no text is narrowed to a reading column\n']);
});

test('a name in the arm of a condition is found, and a container with other names before mx-auto', () => {
  assert.deepEqual(found(`<div :class="open ? 'prose text-sm' : ''">x</div>`), ['prose']);
  assert.deepEqual(found('<div class="container px-4 mx-auto">x</div>'), ['container mx-auto']);
  assert.deepEqual(found(`<div :class="open ? 'prose !max-w-none' : ''">x</div>`), []);
});

test('a scan that read nothing does not answer like a clean one', () => {
  const none = run(['--check', path.join(scratch('reading-column-'), 'nosuch')]);
  assert.equal(none.code, 2);
  assert.equal(run(['--check', scratch('reading-column-')]).code, 2, 'a folder with no page in it');
});

test('the guard refuses a Write that introduces one, and passes a clean one', () => {
  assert.match(ask({ tool_name: 'Write', tool_input: { file_path: '/tmp/x.html', content: '<p class="max-w-4xl">x</p>' } }),
    /max-w-4xl narrows text to a reading column and is not allowed/);
  assert.equal(ask({ tool_name: 'Write', tool_input: { file_path: '/tmp/x.html', content: '<p>x</p>' } }), '');
});

// The property the scanner does not have: it judges the result, not the payload.
test('the guard refuses an unrelated edit to a file that still carries one, and allows the fix', () => {
  const f = page('<p class="text-base max-w-3xl">hi</p>');
  assert.match(ask({ tool_name: 'Edit', tool_input: { file_path: f, old_string: 'hi', new_string: 'hello' } }),
    /would still narrow text to a reading column/);
  assert.equal(ask({ tool_name: 'Edit', tool_input: { file_path: f, old_string: 'text-base max-w-3xl', new_string: 'text-base' } }), '');
});

test('the guard ignores a file type that has no classes, such as a doc quoting the markup', () => {
  assert.equal(ask({ tool_name: 'Write', tool_input: { file_path: '/tmp/x.md', content: 'do not use `class="max-w-3xl"`' } }), '');
});

// Cleanliness. Reported with the list, since a bare exit code sends someone
// back to the command to find out what moved.
test('the repo narrows no text to a reading column', () => {
  const { code, out } = run(['--check', 'lib', 'pages', 'app']);
  assert.equal(code, 0, `reading-column found violations:\n${out}`);
});

// The rule and the check have to name the same sizes, or the skill is
// describing a gate that does not exist.
test('the skill names exactly the sizes the scanner enforces', () => {
  const skill = readFileSync(path.join(repoRoot, 'skills', 'html-style', 'SKILL.md'), 'utf8');
  const rule = skill.split('**3. ')[1].split('**4.')[0];
  for (const cls of [...SIZES, 'container mx-auto', 'max-w-none']) {
    assert.ok(rule.includes(cls), `rule 3 does not name ${cls}`);
  }
  // The two cases at the top run the scanner on every size Tailwind names, so
  // one added to it or dropped from it fails there.
});

// ── the arbitrary form ──────────────────────────────────────────────────────
//
// The third disguise, and the one that got past the gate: a size list cannot
// see a value. A `ch` cap is always the rule, because the unit is a measure of
// characters; an absolute cap is the rule only inside the band the named sizes
// cover, so a 9rem menu below it and a 92rem page shell above it stay clean.

test('a ch cap is a reading column whatever the number', () => {
  const caps = ['max-w-[64ch]', 'max-w-[68ch]', 'max-w-[30ch]', 'max-w-[120ch]'];
  assert.deepEqual(found(...caps.map(el)), caps);
});

test('an absolute cap is the rule only inside the band the named sizes cover', () => {
  // 920px is the one that started this: above max-w-4xl (896) and below the
  // 5xl the docstring calls a page shell, so neither list reached it.
  const caps = ['max-w-[920px]', 'max-w-[860px]', 'max-w-[42rem]', 'max-w-[60rem]', 'max-w-[63.9rem]'];
  assert.deepEqual(found(...caps.map(el)), caps);
  // A component below the band and a page shell above it are both fine.
  assert.deepEqual(found(...['max-w-[9rem]', 'max-w-[110px]', 'max-w-[34rem]', 'max-w-[41.9rem]', 'max-w-[64rem]', 'max-w-[92rem]'].map(el)), []);
});

test('a relative or computed cap is not a fixed measure and is left alone', () => {
  assert.deepEqual(found(...['max-w-[92vw]', 'max-w-[45%]', 'max-w-[calc(100vw-2rem)]', 'max-w-[min(20rem,calc(100vw-7rem))]'].map(el)), []);
});

test('the arbitrary form takes the same opt-out as the named one', () => {
  assert.deepEqual(found(el('max-w-[64ch]') + ' <!-- reading-column-ok -->'), []);
});

test('rule 3 names the arbitrary form, since the gate now refuses it', () => {
  const skill = readFileSync(path.join(repoRoot, 'skills', 'html-style', 'SKILL.md'), 'utf8');
  const rule = skill.split('**3. ')[1].split('**4.')[0];
  for (const cls of ['max-w-[64ch]', 'max-w-[920px]']) {
    assert.ok(rule.includes(cls), `rule 3 does not name ${cls}`);
  }
  assert.ok(rule.includes('42rem') && rule.includes('64rem'),
    'rule 3 has to state the band the case above holds the scanner to');
});
