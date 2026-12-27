// python/bound-boolean-attrs.py — an Alpine boolean attribute bound to a value
// that can be undefined, which turns the attribute ON.
//
// THE MECHANISM, because the rule reads as superstition without it. Alpine's
// x-bind ends with a coercion:
//
//     if (result === undefined && typeof expression === 'string'
//         && expression.match(/\./)) result = ''
//
// and bind() removes an attribute only for null, undefined and false. '' is
// none of those, so a boolean attribute takes the other branch and gets
// written. `:disabled="row.busy"` on a row with no `busy` key disables the
// button, silently, with the author looking at a field that is plainly not
// true.
//
// WHY A SCAN AND NOT MORE UNIT TESTS. Two controls shipped dead this way (PR
// #469: the FAB drawer's layer strip, where every row including the selected
// one was unclickable, and the transform workbench's bundle checklist, where
// no key could be toggled). Both components had passing suites. A test that
// calls a method on the component cannot see an attribute the template put on
// a button, so the check has to read the markup.
//
// What is pinned here is the CLASSIFIER and the repo's cleanliness, in that
// order. The classifier is the whole design: the loose rule ("a dotted
// expression can be undefined") flags `!a.b` and `a.b === 1` and every guard
// in the tree, and is wrong about all of them. Two shapes are exposed and
// nothing else: a bare fetch, and the last operand of a `||`/`&&` chain, since
// those operators hand back an operand rather than a boolean.
//
// python3/stdlib, so this drives it the way a person does and reads what it
// prints.

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { put, scratch } from './scratch-git.mjs';

const script = path.join(repoRoot, 'python', 'bound-boolean-attrs.py');

// Returns { code, out }. The script exits 1 under --check when it finds
// anything, so a non-zero exit is an outcome here rather than a failure.
const run = (args, cwd = repoRoot) => {
  const r = spawnSync('python3', [script, ...args], { cwd, encoding: 'utf8' });
  return { code: r.status, out: r.stdout + r.stderr };
};

const withFile = (body, fn) => fn(path.join(put(scratch('boolattr-'), { 'probe.html': body }), 'probe.html'));

// Every expression on a line of its own in one probe: scan() is the whole
// report, flagged() the expressions reported.
const scan = (...exprs) => withFile(exprs.map((e) => `<button :disabled="${e}"></button>\n`).join(''), (f) => run([f]).out);
const flagged = (...exprs) => {
  const lines = new Set([...scan(...exprs).matchAll(/probe\.html:(\d+): /g)].map((m) => +m[1]));
  return exprs.filter((e, i) => lines.has(i + 1));
};

test('a bare property read is flagged, and the fix is offered', () => {
  const out = scan('L.sealed');
  assert.match(out, /an undefined here SETS the attribute/);
  assert.match(out, /:disabled="L\.sealed"/);
  assert.match(out, /:disabled="!!L\.sealed"/, 'the fix is always the same');
});

test('every accessor shape that only fetches is flagged', () => {
  const all = ['L.sealed', 'a?.b', 'a.b.c', 'slots[id].loading', 'aSeg().busy', 'a().b?.c'];
  assert.deepEqual(flagged(...all), all);
});

test('an operator that ANSWERS FOR ITS TYPE is left alone', () => {
  // This is the half a looser scan gets wrong, and it is most of the tree.
  // Negation, comparison and a ternary all produce their own value; `||` and
  // `&&` do not, which is the next test.
  assert.deepEqual(flagged('!!L.sealed', '!a.b', 'a.b === 1', 'a.b ? 1 : 0', 'guard.on !== false'), []);
});

// ── The last operand of || and && ────────────────────────────────────────
// Added 2026-08-23. These two cases used to sit in the list above, on the
// reading that any operator yields a boolean. They do not: `||` and `&&` hand
// back an OPERAND. pages/dictate.html bound `:disabled="!token || saving"`,
// where `saving` names the repo being written to and is '' the rest of the
// time, so with a token in hand the expression was '' and bind() wrote it.
// Both of that page's writing destinations were dead buttons with the token
// sitting right there.
//
// Note what is NOT involved: no dot, so Alpine's undefined-to-'' coercion
// never fired, and no key was missing. An ordinary falsy string is enough,
// because bind() removes an attribute only for null, undefined and false.

test('the last operand of a || or && chain IS the value, so a bare one is flagged', () => {
  const all = ['!token || saving', 'a.b || c.d', '!a.b && x.y', 'loading || err', 'a || b || c'];
  assert.deepEqual(flagged(...all), all);
  assert.match(scan('!token || saving'), /:disabled="!!\(!token \|\| saving\)"/,
    'the fix WRAPS, since !! in front would negate only the first operand');
});

test('a last operand that answers for itself ends the chain', () => {
  assert.deepEqual(flagged('!token || !!saving', "s || 'x'", 'a || b === 1', 'x && !y.z', 'a || fn(b, c)', 'a || (b ? 1 : 0)'), []);
});

test('splitting is by TOP-LEVEL operator only', () => {
  // An operator inside a call or an index does not divide the expression, so
  // none of these is read as a chain with a bare tail.
  assert.deepEqual(flagged('fn(a || b)', 'items[i || 0].ready === true', '!!(a || b)'), []);
  // A bracket inside a string opens nothing, so the && after it still divides.
  assert.deepEqual(flagged("s !== '(' && x.y"), ["s !== '(' && x.y"]);
});

test('a call with arguments is a contract, not a field that may be missing', () => {
  // `isStaging(row.repo, row.name)` and its kind are the noise a chain-ending
  // rule would add; the author wrote the function to answer this question.
  assert.deepEqual(flagged('isStaging(row.repo, row.name)', 'fn(a.b)'), []);
});

test('an expression with no dot cannot reach the coercion at all', () => {
  // Alpine's own condition: it fires only on expression.match(/\./).
  assert.deepEqual(flagged('busy', 'flags[key]'), []);
});

test('only Alpine boolean attributes are in scope', () => {
  // :title="a.b" coming back undefined writes title="", which is harmless and
  // is not this bug.
  withFile('<i :title="a.b" :class="a.b" :value="a.b"></i>', (f) => {
    assert.match(run([f]).out, /none/);
  });
  withFile('<i :inert="a.b"></i>', (f) => assert.match(run([f]).out, /:inert/));
  withFile('<input x-bind:readonly="a.b">', (f) => assert.match(run([f]).out, /:readonly/));
});

test('--check exits non-zero on a finding and zero on a clean tree', () => {
  withFile('<button :disabled="a.b"></button>', (f) => {
    assert.equal(run(['--check', f]).code, 1);
  });
  withFile('<button :disabled="!!a.b"></button>', (f) => {
    assert.equal(run(['--check', f]).code, 0);
  });
});

// The gate itself. Everything above pins the classifier; this is the claim that
// matters to a reader of the app.
test('no bound boolean attribute in lib, pages, app, popups or a skill demo can be undefined', () => {
  const { code, out } = run(['--check']);
  assert.equal(code, 0, 'bound-boolean-attrs found bindings that set the attribute:\n' + out);
});

test('with no paths given, lib, pages, app, popups and the skill demos are all scanned', () => {
  const files = ['lib/a.js', 'pages/a.html', 'app/index.html', 'popups/a.html', 'skills/demo/demo.html'];
  const { out } = run([], put(scratch('boolattr-roots-'), Object.fromEntries(files.map((f) => [f, '<button :disabled="a.b"></button>']))));
  for (const f of files) assert.ok(out.includes(path.normalize(f) + ':1:'), `${f} is scanned: ${out}`);
});
