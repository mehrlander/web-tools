// A test file does no more its own way than test-habits.txt records of it, so
// what the tests share is not written again. node/testing/habits.mjs holds the
// habits, the shared way for each, and how the record is lowered.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HABITS, countFile, formatRecord, habitsIn, lowered, overRecord, parseRecord, readRecord, testFiles } from '../testing/habits.mjs';

test('no test file does more its own way than the record allows', () => {
  const over = overRecord(readRecord(), Object.fromEntries(testFiles().map((f) => [f, countFile(f)])));
  assert.equal(over.length, 0, over.join('\n') + '\n\nnpm run test:habits -- <file> prints each line. Where a case needs its own way, say why on the line before: // own way: <reason>');
});

// Each habit: a source that has it, and one near it that does not.
const EXAMPLES = {
  github: ['window.GH = class { async get() {} };', 'const gh = fakeGH({ files: {} }); window.GH = gh.GH;'],
  alpine: ['window.Alpine = Alpine; Alpine.start();', 'const Alpine = await startAlpine(window);'],
  load: ["new window.Function(readFileSync('lib/kits/csv.js', 'utf8'))();", "runLib(window, 'lib/kits/csv.js'); new Function('w', lift(read('lib/x.js'), 'f'));"],
  wait: ['await new Promise((r) => setTimeout(r, 50));', "await tick(); await until(() => el.textContent, 'the text'); const settle = () => { n = 0; };"],
  layout: ['window.Element.prototype.scrollTo = function () {};', 'fakeLayout(window);'],
  lift: ["function cut(s) { let depth = 0; for (const c of s) if (c === '{') depth++; return depth; }", "lift(source, 'cut');"],
  repo: ["execFileSync('git', ['init', dir]);", "scratchRepo({ files: {} }); run(['--init']);"],
  temp: ["const dir = mkdtempSync(path.join(tmpdir(), 'x-'));", "const dir = scratch('x-');"],
  python: ["const code = 'importlib.util.spec_from_file_location(name, path)';", "py('python/x.py', 'm.f(1)');"],
  source: ["const src = readFileSync('lib/kits/csv.js', 'utf8'); assert.match(src, /rows/);", "const csv = readFileSync('docs/kits.csv', 'utf8'); assert.match(csv, /rows/); assert.match(el.textContent, /lib/);"],
  style: ["assert.ok(el.classList.contains('px-2'));", "assert.ok(el.classList.contains('hidden')); assert.ok(el.className.includes('btn-active'));"],
};

test('each habit is seen where it is and not where the shared way is used', () => {
  assert.deepEqual(Object.keys(EXAMPLES), Object.keys(HABITS));
  for (const [habit, [has, not]] of Object.entries(EXAMPLES)) {
    assert.deepEqual(habitsIn(has).map((h) => h.habit), [habit], has);
    assert.deepEqual(habitsIn(not), [], not);
  }
});

test('a place that says why it has its own way is not counted, and one that gives no reason is', () => {
  const wait = 'await new Promise((r) => setTimeout(r, 50));';
  assert.deepEqual(habitsIn(`// own way: the timer is in a child process\n${wait}`), []);
  assert.deepEqual(habitsIn(`${wait} // own way: the timer is in a child process`), []);
  assert.deepEqual(habitsIn(`// own way:\n${wait}\n${wait}`).map((h) => h.line), [2, 3]);
});

test('a count over the record says what to use instead, and one under it passes', () => {
  const record = parseRecord('# head\na.test.mjs\n  temp 1, wait 2\nb.test.mjs\n');
  assert.deepEqual(record, { 'a.test.mjs': { temp: 1, wait: 2 }, 'b.test.mjs': {} });
  assert.deepEqual(overRecord(record, { 'a.test.mjs': { wait: 1 }, 'b.test.mjs': {} }), []);
  const over = overRecord(record, { 'a.test.mjs': { wait: 3 }, 'new.test.mjs': { temp: 1 } });
  assert.equal(over.length, 2);
  assert.match(over[0], /^a\.test\.mjs: .*3 where 2 are recorded\.\n +Use until\(/);
  assert.match(over[1], /^new\.test\.mjs: .*1 where 0 are recorded\.\n +Use scratch\(/);
});

test('the command lowers a count, never raises one, and drops a file that is gone', () => {
  const next = lowered({ 'a.test.mjs': { wait: 2, temp: 1 }, 'gone.test.mjs': { wait: 1 } }, { 'a.test.mjs': { wait: 5 }, 'new.test.mjs': { wait: 1 } });
  assert.deepEqual(next, { 'a.test.mjs': { wait: 2 } });
  assert.deepEqual(parseRecord(formatRecord({ ...next, 'z.test.mjs': {} })), { 'a.test.mjs': { wait: 2 }, 'z.test.mjs': {} });
});
