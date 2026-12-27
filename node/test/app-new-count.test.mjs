// The app header's New count (app/index.html, newCount) is the floor panel's
// New page rows not yet marked reviewed (kits/fab-new.js, pagesUnreviewed), and a tap
// opens that page (inquiry new-badge-k5o3y2, question 7). It once also
// counted the FAB's headlines not yet acknowledged (newsWaiting), and the app
// opened the New page on its own while one waited (newsNotice), until
// 2026-12-08, when the owner set both aside until walkthroughs exist. This
// holds them out.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick } from './bootstrap.mjs';
import { makeShell, page } from './shell.mjs';

test('the header\'s New count is the New page\'s unreviewed rows, and the app does not open the page on its own', async () => {
  const { shell } = makeShell();
  assert.equal(shell.newsNotice, undefined, 'no newsNotice');
  assert.equal(shell.newsWaiting, undefined, 'no headline count from the FAB');
  assert.equal(shell.newOpenRows, undefined, 'no rows of its own: the per-unit registry is retired');
  assert.equal(shell.newCount, 0, 'nothing counted before the FAB is up');
  const unreviewed = [{ key: 'a' }, { key: 'b' }];
  let opened = '';
  shell._fabData = () => ({ pagesUnreviewed: unreviewed, bottom: '', loadPages: async () => {}, openFloor: (t) => { opened = t; } });
  await shell.loadNew();
  assert.equal(opened, '', 'the boot read opens nothing');
  assert.equal(shell.newCount, 2, 'the FAB\'s unreviewed rows');
  shell.newOpen();
  assert.equal(opened, 'new', 'the tap opens the New page');
  assert.doesNotMatch(page, /newsNotice\(|newsWaiting|data-new-chip|data-at="new-panel"/, 'nothing reads the retired parts');
});

test('the button shares one row count across text, visibility and accessibility bindings', async () => {
  const button = page.match(/<button [^>]*data-at="new-list"[\s\S]*?<\/button>/)[0];
  const { window } = makeWindow();
  try {
    let reads = 0, taps = 0;
    window.header = { pending: 2, newFloorOpen: false, newOpen() { taps++; },
      get newCount() { reads++; return this.pending; } };
    window.document.body.innerHTML = '<div x-data="window.header">' + button + '</div>';
    const Alpine = await startAlpine(window, []);
    const el = window.document.querySelector('button');
    assert.equal(reads, 1);
    assert.equal(el.textContent.trim(), '2');
    assert.equal(el.getAttribute('aria-label'), '2 new, not yet reviewed');
    assert.equal(el.disabled, false);
    el.click();
    assert.equal(taps, 1, 'the button opens the New page');
    const header = Alpine.$data(el.parentElement);
    header.newFloorOpen = true;
    await tick();
    assert.equal(el.getAttribute('aria-expanded'), 'true');
    assert.equal(reads, 1);
    header.pending = 0;
    await tick();
    assert.equal(reads, 2);
    assert.equal(el.textContent.trim(), '0');
    assert.equal(el.getAttribute('aria-hidden'), 'true');
    assert.equal(el.disabled, true);
    assert.ok(el.classList.contains('invisible'));
  } finally { window.close(); }
});
