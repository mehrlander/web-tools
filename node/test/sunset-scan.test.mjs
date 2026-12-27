// python/sunset-scan.py: the removal dates written in comments, and which are
// due. The markers here are put together from two halves, since the scan reads
// this file too.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { py } from './python.mjs';
import { put, scratch, scratchRepo } from './scratch-git.mjs';

const SCRIPT = path.join(repoRoot, 'python/sunset-scan.py');
const mark = day => '// SUN' + `SET(${day}): the old name`;
const scan = (...args) => spawnSync('python3', [SCRIPT, ...args], { encoding: 'utf8' });

test('neither the script nor the copy of its comments reads as a marker', () => {
  assert.deepEqual(py('python/sunset-scan.py', '[r[1] for r in m.scan(".") if r[1].startswith(("python/sunset-scan.py", "data/comments/"))]'), []);
});

test('a date the calendar lacks is due and named, and each marker on a line counts', () => {
  const { dir } = scratchRepo({ files: { 'a.js': mark('2020-02-30') + '\n' + mark('2999-01-01') + ' ' + mark('2020-01-01') + '\n',
    'data/comments/x.json': mark('2020-01-01') } });
  const r = scan('--strict', dir);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /2 marker\(s\) due/);
  assert.match(r.stdout, /a\.js:1 {2}\(2020-02-30 is not a date\)/);
  assert.match(r.stdout, /2020-01-01 {2}a\.js:2/);
  assert.match(scan('--all', dir).stdout, /1 upcoming/);
});

test('a folder that is not there is refused; one that is no checkout is walked', () => {
  const r = scan('--strict', '/no/such/folder');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /is not a folder/);
  const dir = put(scratch('sunset-'), { 'a.js': mark('2020-01-01'), 'dist/a.js': mark('2020-01-01') });
  assert.match(scan(dir).stdout, /1 marker\(s\) due/);
});
