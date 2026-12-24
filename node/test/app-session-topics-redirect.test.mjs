// The Sessions view's Areas and Topics tabs retired on 2026-12-17 (the owner:
// "Ok yes can remove them now") into the Gemini tab's By area and By topic
// orderings, which draw the same bodies (estate.js sessionPane). The shell
// reads an old address as the ordering, so a saved link lands where its
// content now lives (app/index.html, sessionTopicsRedirect).

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeShell } from './shell.mjs';

for (const [tab, order] of [['topics', 'area'], ['topic-map', 'topic']]) {
  test(`?view=sessions&tab=${tab} opens the Gemini tab ordered ${order}`, () => {
    const { shell } = makeShell({ search: `?view=sessions&tab=${tab}&topic=status:open` });
    const u = shell.parseUrl();
    assert.equal(u.view, 'sessions');
    assert.equal(u.tab, 'gemini');
    assert.equal(u.order, order);
    assert.equal(shell.sessionTopicSpec, 'status:open', 'the address keeps its other keys');
    assert.equal(shell.sessionTab, 'gemini', 'the shell boots on the tab');
    assert.equal(shell.sessionOrder, order, 'and on the ordering');
  });
}

test('the old key `lens` redirects as `tab` does', () => {
  const { shell } = makeShell({ search: '?view=sessions&lens=topic-map' });
  const u = shell.parseUrl();
  assert.equal(u.tab, 'gemini');
  assert.equal(u.order, 'topic');
});

test('a Gemini address and other Sessions tabs pass unchanged', () => {
  const { shell } = makeShell({ search: '?view=sessions&tab=repos' });
  assert.equal(shell.parseUrl().tab, 'repos');
  const g = makeShell({ search: '?view=sessions&tab=gemini&order=area' }).shell.parseUrl();
  assert.deepEqual([g.tab, g.order], ['gemini', 'area']);
});

// The Programs tab retired on 2026-12-18 into the Sessions list's Programs
// group, and the list stopped narrowing by topic (the owner: "relieve the
// topics"); the Table still narrows by one.
test('?view=sessions&tab=programs opens the list', () => {
  const { shell } = makeShell({ search: '?view=sessions&tab=programs' });
  const u = shell.parseUrl();
  assert.equal(u.view, 'sessions');
  assert.ok(!u.tab || u.tab === 'list', 'no tab, or the list');
  assert.ok(['', 'list'].includes(shell.sessionTab), 'the shell boots on the list');
});

for (const search of ['?view=sessions&topic=routing', '?view=sessions&tab=list&topic=routing']) {
  test(`${search} opens the Table narrowed to the topic`, () => {
    const { shell } = makeShell({ search });
    const u = shell.parseUrl();
    assert.equal(u.tab, 'table');
    assert.equal(shell.sessionTab, 'table');
    assert.equal(shell.sessionTopicSpec, 'routing');
  });
}
