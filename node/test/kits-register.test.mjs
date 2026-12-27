// Smoke test: each kit listed here loads as a plain script against a bare window
// and registers exactly the global its header promises — the gh.load contract.
// (build.js is exercised by the build pipeline's verify-build instead: it
// expects the baked-in __REPO/ref context that node/build/ provides.)

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { loadKit, repoRoot } from './bootstrap.mjs';
import { unasked } from './part-facts.mjs';

const KITS = {
  'cm6.js': 'cm6',
  'console.js': 'consoleKit',   // hooks window 'error' events at load
  'export.js': 'exporter',
  'io.js': 'io',
  'pdf.js': 'pdf',
};

for (const [file, globalName] of Object.entries(KITS)) {
  test(`${file} registers window.${globalName}`, () => {
    const w = loadKit(file, {
      window: { addEventListener: () => {} },
      console: { ...console },
    });
    assert.equal(typeof w[globalName], 'object', `window.${globalName} is set`);
    assert.ok(Object.keys(w[globalName]).length > 0, `window.${globalName} is non-empty`);
  });
}

test('wsl.js (async gh.load shape) registers window.wsl once awaited', async () => {
  const w = { addEventListener: () => {} };
  // wsl.js's first move is gh.load('kits/wsl-core.js'); satisfy it locally.
  // It references `gh` bare, which resolves in the Node global scope here.
  // Genuinely asynchronous, as gh.load is: a kit that does not await it reads window.wslCore too early.
  const calls = [];
  globalThis.gh = { load: async (p) => {
    calls.push(p);
    await new Promise(r => setTimeout(r, 0));
    loadKit(p.replace(/^kits\//, ''), { window: w });
  } };
  try {
    loadKit('wsl.js', { window: w, console: { ...console } });
    await w.__kitReturn;
  } finally {
    delete globalThis.gh;
  }
  assert.equal(typeof w.wsl, 'object');
  assert.deepEqual(calls, ['kits/wsl-core.js'], 'wsl-core is loaded once');
  for (const k of ['getBillNumber', 'consolidate', 'groupWithCompanions', 'classifyPensionBill'])
    assert.equal(typeof w.wsl[k], 'function', `wsl.${k} passes through from wsl-core`);
  assert.equal(typeof w.wsl.parseLegislationXml, 'function');
});

// Which kits a file must load for itself is held for the files of a component
// (holdParts, part-facts.mjs). This half holds for every file.
test('no file of the library uses a kit before the call that loads it', () => {
  const files = ['lib', 'lib/kits', 'lib/alpineComponents'].flatMap((d) => readdirSync(path.join(repoRoot, d)).filter((f) => f.endsWith('.js')).map((f) => d + '/' + f));
  assert.deepEqual(files.flatMap((f) => unasked([f])).filter((b) => b.endsWith('used before it is asked for')), []);
});
