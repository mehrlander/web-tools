// node/testing/breaks.mjs: what it says of a planted break, and that the product
// file is as it was afterwards. Run on a small repository of its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { plant, RESULTS } from '../testing/breaks.mjs';
import { scratchRepo } from './scratch-git.mjs';

const SUM = 'export const sum = (a, b) => a + b;\nexport const unread = 1;\n';
const repo = scratchRepo({ files: {
  'sum.mjs': SUM,
  'sum.test.mjs': `import test from 'node:test';
import { sum } from './sum.mjs';
test('adds', () => { if (sum(1, 2) !== 3) throw new Error('wrong'); });
test('is a function', () => { if (typeof sum !== 'function') throw new Error('wrong'); });
`,
  'named.test.mjs': `import test from 'node:test';
import { sum } from './sum.mjs';
test('adds like sum.mjs', () => { if (sum(1, 2) !== 3) throw new Error('wrong'); });
`,
  '.gitignore': 'built.mjs\n',
  'red.test.mjs': 'throw new Error("already failing");\n',
} });
const one = (b) => {
  const [r] = plant([{ file: 'sum.mjs', old: 'a + b', new: 'a - b', test: 'sum.test.mjs', ...b }], repo.dir);
  assert.equal(readFileSync(path.join(repo.dir, 'sum.mjs'), 'utf8'), SUM, 'the product file is restored');
  return [r.result, r.caught];
};

test('a break is caught by the cases that fail, or missed', () => {
  assert.deepEqual(one({}), [RESULTS.caught, ['adds']]);
  assert.deepEqual(one({ old: 'unread = 1', new: 'unread = 2' }), [RESULTS.missed, []]);
  assert.deepEqual(one({ case: 'is a function' }), [RESULTS.other, ['adds']]);
});

test('a break that proves nothing is not called caught', () => {
  assert.deepEqual(one({ new: 'a +' }), [RESULTS.load, []]);
  assert.match(one({ old: 'export' })[0], /stands in sum\.mjs 2 times/);
  assert.match(one({ test: 'red.test.mjs' })[0], /fails unbroken/);
});

test('a case may be named for a file', () => {
  assert.deepEqual(one({ test: 'named.test.mjs' }), [RESULTS.caught, ['adds like sum.mjs']]);
});

test('a break with no new text takes the old text out', () => {
  const [r] = plant([{ file: 'sum.mjs', old: '\nexport const unread = 1;', test: 'sum.test.mjs' }], repo.dir);
  assert.deepEqual([r.result, r.new], [RESULTS.missed, '']);
});

test('a file git could not restore is left alone', () => {
  repo.put({ 'built.mjs': SUM });
  const [r] = plant([{ file: 'built.mjs', old: 'a + b', new: 'a - b', test: 'sum.test.mjs' }], repo.dir);
  assert.match(r.result, /git does not keep built\.mjs/);
});

test('a product file with uncommitted changes is left alone', () => {
  repo.put({ 'sum.mjs': SUM + '// edited\n' });
  const [r] = plant([{ file: 'sum.mjs', old: 'a + b', new: 'a - b', test: 'sum.test.mjs' }], repo.dir);
  assert.match(r.result, /uncommitted/);
  assert.equal(readFileSync(path.join(repo.dir, 'sum.mjs'), 'utf8'), SUM + '// edited\n');
});
