// makeWindow() closes its windows after the file's last test (bootstrap.mjs).
// Each case runs a small test file of its own in a child process.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { repoRoot } from '../repo-root.mjs';

const BOOTSTRAP = pathToFileURL(path.join(repoRoot, 'node/test/bootstrap.mjs')).href;
function run(t, name, body) {
  const dir = mkdtempSync(path.join(tmpdir(), 'window-close-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, name);
  writeFileSync(file, `import test from 'node:test';
import { makeWindow } from ${JSON.stringify(BOOTSTRAP)};
const { window } = makeWindow();
${body}`);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;   // the child reports as a run of its own
  return spawnSync(process.execPath, ['--test-reporter=tap', file], { cwd: repoRoot, env, encoding: 'utf8', timeout: 60000 });
}

test('a pending page timer does not hold the process, and nothing closes before the last test and what it left queued are done', (t) => {
  const r = run(t, 'gap.test.mjs', `
window.eval('setTimeout(() => {}, 600000)');
test('first', () => {});
await new Promise((ok) => setTimeout(ok, 100));
test('second', () => {
  if (!window.document) throw new Error('closed early');
  window.document.body.innerHTML = '<p></p>';
  setTimeout(() => window.document.querySelector('p').remove(), 0);
});
`);
  assert.equal(r.status, 0, r.error ? 'the timer held the process: ' + r.error.message : r.stdout + r.stderr);
  assert.match(r.stdout, /^# pass 2$/m);
});

test('a frame asked for before the clock is faked does not hold the process', (t) => {
  const r = run(t, 'frame.test.mjs', `
import { fakeClock } from ${JSON.stringify(BOOTSTRAP)};
const { setTimeout: later } = globalThis;
test('faked with a frame waiting', async (t) => {
  let drawn = 0;
  window.requestAnimationFrame(() => { drawn++; });
  const time = fakeClock(t);
  await new Promise((ok) => later(ok, 100));
  await time.advance(10);
  if (!drawn) throw new Error('the frame never came');
});
test('a later frame, on the real clock', () => new Promise((ok) => window.requestAnimationFrame(ok)));
`);
  assert.equal(r.status, 0, r.error ? 'the frame timer held the process: ' + r.error.message : r.stdout + r.stderr);
});

test('a rejection after the last test still fails the file', (t) => {
  const r = run(t, 'late.test.mjs', `
test('only', () => { setTimeout(() => Promise.reject(new Error('raised late')), 200); });
`);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /raised late/);
});

test('a script that is not a test file prints no test report', (t) => {
  const r = run(t, 'script.mjs', 'window.close();');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
});

test('an Alpine expression error no case looked at fails the file, and one taken out of problems does not', (t) => {
  const page = `
import { startAlpine, mount } from ${JSON.stringify(BOOTSTRAP)};
const page = makeWindow();
await startAlpine(page.window);
`;
  const missed = run(t, 'missed.test.mjs', page + `
test('draws', async () => { await mount(page.window, '<div x-data="{}"><p x-text="nowhere.name"></p></div>'); });
`);
  assert.equal(missed.status, 1, missed.stdout + missed.stderr);
  assert.match(missed.stdout, /Alpine printed 1 different expression error[^]*nowhere is not defined/);
  const taken = run(t, 'taken.test.mjs', page + `
test('draws', async () => {
  await mount(page.window, '<div x-data="{}"><p x-text="nowhere.name"></p></div>');
  if (page.problems.splice(0).length !== 1) throw new Error('not captured');
});
`);
  assert.equal(taken.status, 0, taken.stdout + taken.stderr);
});
