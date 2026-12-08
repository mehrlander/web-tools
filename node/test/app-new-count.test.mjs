// The app header's New count (app/index.html, newCount) counts the New
// badge's open rows alone. It also counted the FAB's headlines not yet
// acknowledged (newsWaiting), and the app opened the floor panel's New page
// on its own while one waited (newsNotice), until 2026-12-08, when the owner
// set both aside until walkthroughs exist. This holds them out.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeShell, page } from './shell.mjs';

test('the header\'s New count is the open rows alone, and the app no longer opens the New page on its own', () => {
  const { shell } = makeShell();
  assert.equal(shell.newsNotice, undefined, 'no newsNotice');
  assert.equal(shell.newsWaiting, undefined, 'no headline count from the FAB');
  assert.equal(shell.newHeaderTap, undefined, 'the header button opens the New list itself');
  assert.equal(shell.newCount, shell.newOpenRows.length);
  assert.doesNotMatch(page, /newsNotice\(|newsWaiting/, 'nothing in the page calls or reads them');
  assert.match(page, /@click="newShow\('', \$el\)" data-at="new-list"/, 'the header button opens the New list');
});
