// npm run test:slow-frames still slows the frames of a jsdom window, which it
// does by knowing the timer jsdom draws them on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { repoRoot } from '../repo-root.mjs';

const frames = (preload) => {
  const code = `const { JSDOM } = require('jsdom'), { window } = new JSDOM('', { pretendToBeVisual: true });
    const t0 = performance.now(); let n = 0;
    window.requestAnimationFrame(function next() { if (++n < 3) return window.requestAnimationFrame(next); console.log(performance.now() - t0); window.close(); });`;
  const r = spawnSync(process.execPath, ['--require', preload, '-e', code], { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return Number(r.stdout);
};

test('three frames take over half a second with the slow frames loaded', () => {
  assert.ok(frames('./node/testing/slow-frames.cjs') > 500);
});
