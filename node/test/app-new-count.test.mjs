// The app header's New count (app/index.html, newCount) is the floor panel's
// New page rows not yet marked reviewed (fab.js, pagesUnreviewed), and a tap
// opens that page (inquiry new-badge-k5o3y2, question 7). It once also
// counted the FAB's headlines not yet acknowledged (newsWaiting), and the app
// opened the New page on its own while one waited (newsNotice), until
// 2026-12-08, when the owner set both aside until walkthroughs exist. This
// holds them out.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeShell, page } from './shell.mjs';

test('the header\'s New count is the New page\'s unreviewed rows, and the app does not open the page on its own', () => {
  const { shell } = makeShell();
  assert.equal(shell.newsNotice, undefined, 'no newsNotice');
  assert.equal(shell.newsWaiting, undefined, 'no headline count from the FAB');
  assert.equal(shell.newOpenRows, undefined, 'no rows of its own: the per-unit registry is retired');
  assert.equal(shell.newCount, 0, 'nothing counted before the FAB is up');
  const unreviewed = [{ key: 'a' }, { key: 'b' }];
  let opened = '';
  shell._fabData = () => ({ pagesUnreviewed: unreviewed, bottom: '', openFloor: (t) => { opened = t; } });
  shell.newFabReady = true;
  assert.equal(shell.newCount, 2, 'the FAB\'s unreviewed rows');
  shell.newOpen();
  assert.equal(opened, 'new', 'the tap opens the New page');
  assert.doesNotMatch(page, /newsNotice\(|newsWaiting|data-new-chip|data-at="new-panel"/, 'nothing reads the retired parts');
  assert.match(page, /@click="newOpen\(\)" data-at="new-list"/, 'the header button opens the New page');
});
