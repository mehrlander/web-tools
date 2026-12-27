// The Docs view's Default tab (lib/alpineComponents/default-bundle.js) lists
// the portable default skill's parts as data. This holds that data to the
// tree: every file in skills/default/ is a part, every part exists, every
// copy is the one the plugin-copies commit rule writes, and every hook a part
// names is a file the plugin carries.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { repoRoot } from '../repo-root.mjs';
import { mapSource } from './map-source.mjs';
import { makeWindow, mount, startAlpine, until } from './bootstrap.mjs';
import { makeShell } from './shell.mjs';

const read = (p) => readFileSync(path.join(repoRoot, p), 'utf8');
const ctx = { window: {}, document: { addEventListener() {} } };
vm.runInNewContext(read('lib/alpineComponents/default-bundle.js'), ctx);
// Out of the vm's realm, so deepEqual compares plain arrays.
const B = { ...ctx.window.DefaultBundle, PARTS: structuredClone(ctx.window.DefaultBundle.PARTS),
            COPIES: structuredClone(ctx.window.DefaultBundle.COPIES) };

test('every file in skills/default/ is a part, and every part exists', () => {
  const own = readdirSync(path.join(repoRoot, 'skills/default')).filter((f) => !f.startsWith('.') && !f.startsWith('__'))
    .map((f) => 'skills/default/' + f).sort();
  const parts = B.PARTS.map((p) => p.path);
  assert.deepEqual(parts.filter((p) => p.startsWith('skills/default/')).sort(), own);
  for (const p of parts) assert.ok(existsSync(path.join(repoRoot, p)), p + ' is missing');
  assert.ok(read('skills/default/SKILL.md').includes('../documentation/SKILL.md'), 'SKILL.md still loads the documentation skill by path');
  assert.ok(parts.includes('skills/documentation/SKILL.md'));
});

test('the copies are the plugin-copies rule\'s outputs, byte for byte', () => {
  const rule = read('docs/commit-rules.csv').split('\n').find((l) => l.split(',')[1] === 'plugin-copies');
  assert.ok(rule, 'docs/commit-rules.csv has a plugin-copies rule');
  const outs = rule.split(',')[5].split(';').sort();
  assert.deepEqual(B.COPIES.map((p) => p.path).sort(), outs);
  for (const c of B.COPIES) {
    assert.equal(read(c.path), read(c.copyOf), c.path + ' matches ' + c.copyOf);
    assert.ok(B.isOriginal(B.HUB, c.copyOf));
    assert.equal(B.copyOf(c.copyOf).path, c.path);
  }
  assert.ok(!B.isOriginal(B.HUB, 'docs/APP.md'));
  assert.ok(!B.isOriginal('someone/else', B.COPIES[0].copyOf));
});

test('every hook or script a part names exists', () => {
  for (const p of [...B.PARTS, { path: 'the bundle', hooks: [B.WATCH] }]) for (const h of p.hooks) {
    assert.ok(B.HOOKS[h], p.path + ' names unknown hook ' + h);
    assert.ok(existsSync(path.join(repoRoot, B.HOOKS[h].path)), B.HOOKS[h].path + ' is missing');
  }
  const wired = read('skills/hooks/hooks.json');
  for (const h of ['invoke-default', 'default-files-hint']) assert.ok(wired.includes('hooks/' + path.basename(B.HOOKS[h].path)), h + ' is wired in hooks.json');
});

test('the shell routes Default as a Docs tab of its own, and the Skills card points to it', () => {
  const shell = read('app/index.html');
  const { shell: s } = makeShell({ search: '?view=docs&tab=default&item=skills/default/SKILL.md' });
  s.syncUrl = () => {};
  s.VIEWS.find((v) => v.key === 'docs').open.call(s, s.parseUrl());
  assert.deepEqual([s.view, s.docsTab, s.docsDefaultSeen, s.docsDefaultItem], ['docs', 'default', true, 'skills/default/SKILL.md']);
  assert.match(shell, /x-data="defaultBundle\(\)"/);
  assert.match(mapSource(), /s\.name === 'default' \? '\?view=docs&tab=default'/);
  assert.match(read('lib/alpineComponents/docs-held.js'), /DefaultBundle\?\.isOriginal\(r\.repo, r\.path\)/);
});

test('going back to the bare address shows the first part, and a tap empties the last part\'s held edits', async () => {
  const { window } = makeWindow();
  window.SourcePeek = { read: async (spec) => ({ text: 'text of ' + spec.split(':').pop() }) };
  const Alpine = await startAlpine(window, ['lib/kits/repo-address.js', 'lib/alpineComponents/default-bundle.js']);
  const shown = [];
  Alpine.data('viewer', () => ({ init() { this.$el.__viewer = { show: (p) => shown.push(p) }; } }));
  const app = window.__app = Alpine.reactive({ docsDefaultItem: '', syncUrl() {} });
  const { el, data } = await mount(window, 'defaultBundle()'), [first, second] = B.PARTS;
  await until(() => shown.at(-1) === first.path, 'the first part');
  const slot = el.querySelector('[data-held-edits-slot]');
  slot.append('2 held edits');
  el.querySelector(`[data-default-part="${second.path}"]`).click();
  await until(() => shown.at(-1) === second.path, 'the second part');
  assert.equal(slot.textContent, ''); assert.equal(app.docsDefaultItem, second.path);
  app.docsDefaultItem = '';
  await until(() => shown.at(-1) === first.path && data.sel === first.path, 'the first part again');
});
