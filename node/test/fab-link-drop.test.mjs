// fab-link-drop.test.mjs — the FAB as a drop target for a link (the inquiry
// app-link-drop-jur75f in web-tools-private, question 6 (A)). The app
// announces a link drag with 'web-tools:link-drag' (app/index.html,
// noteLinkDrag); the launcher lights while one is in flight, and grows while
// the pointer is over it. The drop itself is the app's: shell-intake.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const doc = window.document;
const Alpine = await startAlpine(window, [
  'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
]);

test('a link drag in the app lights the launcher, and the pointer over it marks it', async () => {
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="app/index.html"></div>';
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const announce = (active) => window.dispatchEvent(new window.CustomEvent('web-tools:link-drag', { detail: { active } }));
  const launcher = () => host.querySelector('[role="button"][aria-label]');
  try {
    assert.equal(launcher().getAttribute('data-link-drop'), null, 'at rest it is no drop target');
    announce(true); await tick(2);
    assert.equal(launcher().getAttribute('data-link-drop'), 'lit');
    assert.match(launcher().className, /ring-\[var\(--color-info\)\]/);
    assert.equal(launcher().getAttribute('aria-label'), 'Drop a link to open it in Web Tools');
    assert.ok(launcher().querySelector('i.ph-arrow-square-in'), 'the import glyph replaces the mark');
    launcher().dispatchEvent(new window.Event('dragenter', { bubbles: true })); await tick(2);
    assert.equal(launcher().getAttribute('data-link-drop'), 'over');
    assert.match(launcher().className, /scale-110/);
    launcher().dispatchEvent(new window.Event('dragleave', { bubbles: true })); await tick(2);
    assert.equal(launcher().getAttribute('data-link-drop'), 'lit');
    announce(false); await tick(2);
    assert.equal(launcher().getAttribute('data-link-drop'), null, 'the cue ends with the drag');
    assert.doesNotMatch(launcher().className, /color-info/);
  } finally { host.remove(); }
});

test('a dragenter with no link drag in flight leaves the launcher alone', async () => {
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="app/index.html"></div>';
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  try {
    const l = host.querySelector('[role="button"][aria-label]');
    l.dispatchEvent(new window.Event('dragenter', { bubbles: true })); await tick(2);
    assert.equal(l.getAttribute('data-link-drop'), null);
  } finally { host.remove(); }
});
