// node/test/paste-session-branch.test.mjs
// Verifies that pasting a Claude session URL or a branch identifier routes
// to the respective detail takeover deck instead of staging as content.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeShell } from './shell.mjs';
import { fakeGH } from './fake-gh.mjs';

function fakeClipboard(text, { file = false } = {}) {
  return {
    getData: (flavor) => (flavor === 'text/plain' ? text : ''),
    items: file ? [{ kind: 'file' }] : [{ kind: 'string' }],
    files: file ? [{ name: 'screen.png', type: 'image/png' }] : [],
  };
}

// A GitHub client that holds the sessions cache and nothing else.
function cacheGH(rows) {
  return class FakeGH {
    async get(p) {
      if (p === 'state/sessions.json') return { text: JSON.stringify({ rows }) };
      throw new Error('404');
    }
  };
}

test('placeBranch reads repo@branch, github tree URLs, and assistant branches', () => {
  const { shell, win } = makeShell({ browserStore: { repo: 'mehrlander/web-tools' } });
  shell.estateRepos = [{ repo: 'mehrlander/web-tools' }, { repo: 'mehrlander/home' }];
  const place = (text) => { const r = win.LinkRoute.branch(text); return r ? shell.placeBranch(r) : null; };

  // 1. Full owner/repo@branch
  assert.deepEqual(place('mehrlander/web-tools@claude/some-work'), {
    repo: 'mehrlander/web-tools',
    name: 'claude/some-work',
  });

  // 2. Short repo@branch expanded from estate repos
  assert.deepEqual(place('home@feat/budget'), {
    repo: 'mehrlander/home',
    name: 'feat/budget',
  });

  // 3. GitHub tree/branch URL
  assert.deepEqual(place('https://github.com/mehrlander/web-tools/tree/claude/active-work'), {
    repo: 'mehrlander/web-tools',
    name: 'claude/active-work',
  });

  // 4. Assistant-prefixed bare branch
  assert.deepEqual(place('claude/quick-patch-1234'), {
    repo: 'mehrlander/web-tools',
    name: 'claude/quick-patch-1234',
  });

  // 5. Non-branches and addresses decline
  assert.equal(place(''), null);
  assert.equal(place('just some text'), null);
  assert.equal(place('mehrlander/web-tools:docs/a.md'), null);
  assert.equal(place('claude/branch\nother/line'), null);
});

test('pasteRoute navigates to branch detail on branch paste', async () => {
  const stamped = [];
  const { shell, events, history } = makeShell({
    browserStore: { repo: 'mehrlander/web-tools' },
    win: { RepoAddress: { fromPaste: () => null } },
  });
  shell.estateRepos = [{ repo: 'mehrlander/web-tools' }];
  // Either history call: the address is the shell's sync, which pushes a new
  // entry for a new URL and replaces only an unchanged one.
  history.replaceState = (a, b, url) => stamped.push(url);
  history.pushState = (a, b, url) => stamped.push(url);

  const cd = fakeClipboard('web-tools@claude/my-test-branch');
  const handled = await shell.pasteRoute(cd);

  assert.equal(handled, true, 'pasteRoute should handle branch paste');
  assert.equal(shell.view, 'branches', 'should switch view to branches');
  assert.ok(stamped.some(u => /item=mehrlander%2Fweb-tools%40claude%2Fmy-test-branch|item=mehrlander\/web-tools@claude\/my-test-branch/.test(u)),
    'should stamp branch detail in address bar');

  const branchEvent = events.find(e => e.type === 'web-tools:open-branch-detail');
  assert.ok(branchEvent, 'should dispatch web-tools:open-branch-detail');
  assert.deepEqual(branchEvent.detail, {
    repo: 'mehrlander/web-tools',
    name: 'claude/my-test-branch',
  });
});

test('pasteRoute navigates to session detail on Claude session URL paste', async () => {
  const stamped = [];
  const { shell, win, events, history } = makeShell({
    browserStore: { repo: 'mehrlander/web-tools' },
    win: {
      RepoAddress: { fromPaste: () => null },
    },
  });
  history.pushState = (a, b, url) => stamped.push(url);
  // Set TOKEN and GH after construction (makeShell script overrides win.TOKEN on construction)
  win.TOKEN = 'test-token';
  win.GH = cacheGH([{ id: '8656253f', agent: 'https://claude.ai/code/session_01Xqmvcv6DYk3xkw5zWHZqR7', day: '2026-09-11' }]);

  const cd = fakeClipboard('https://claude.ai/code/session_01Xqmvcv6DYk3xkw5zWHZqR7');
  const handled = await shell.pasteRoute(cd);

  assert.equal(handled, true, 'pasteRoute should handle Claude session URL');
  assert.equal(shell.view, 'sessions', 'should switch view to sessions');
  assert.ok(stamped.some(u => /item=8656253f/.test(u)), 'should stamp session ID in address bar');

  const sessEvent = events.find(e => e.type === 'web-tools:open-session');
  assert.ok(sessEvent, 'should dispatch web-tools:open-session');
  assert.equal(sessEvent.detail.id, '8656253f');
});

test('pasteRoute shows toast when Claude session URL is not yet in sessions cache', async () => {
  const { shell, win, toasts } = makeShell({
    browserStore: { repo: 'mehrlander/web-tools' },
    win: {
      RepoAddress: { fromPaste: () => null },
    },
  });
  win.TOKEN = 'test-token';
  win.GH = cacheGH([]);

  const cd = fakeClipboard('https://claude.ai/code/session_01UnknownSession');
  const handled = await shell.pasteRoute(cd);

  assert.equal(handled, true, 'session URL should be handled rather than staging as text');
  assert.equal(toasts.length, 1, 'should emit a warning toast');
  assert.match(toasts[0].msg, /has no record in the sessions cache/);
});

test('pasteRoute declines file-carrying clipboards and multi-line content to the Stage', async () => {
  const { shell } = makeShell({
    win: { RepoAddress: { fromPaste: () => null } },
  });

  // 1. File in clipboard always wins (declines to Stage)
  const fileCd = fakeClipboard('https://claude.ai/code/session_01ABC', { file: true });
  assert.equal(await shell.pasteRoute(fileCd), false);

  // 1b. A file in any position declines, not only the first item
  const lateFileCd = { ...fakeClipboard('claude/quick-patch-1'), items: [{ kind: 'string' }, { kind: 'file' }] };
  assert.equal(await shell.pasteRoute(lateFileCd), false);

  // 2. Multi-line text declines to Stage
  const multiCd = fakeClipboard('https://claude.ai/code/session_01ABC\nsecond line');
  assert.equal(await shell.pasteRoute(multiCd), false);

  // 3. Plain prose declines to Stage
  const proseCd = fakeClipboard('just some normal text about sessions and branches');
  assert.equal(await shell.pasteRoute(proseCd), false);
});

// A rundown hands a session over as a copy line ending in its record's short
// id, or as the session page's link. Both open the detail deck by row id.
// The short-id shapes themselves are tabled in link-route.test.mjs.

test('pasteRoute opens session detail for a rundown copy line', async () => {
  const stamped = [];
  const { shell, win, events, history } = makeShell({
    browserStore: { repo: 'mehrlander/web-tools' },
    win: { RepoAddress: { fromPaste: () => null } },
  });
  history.pushState = (a, b, url) => stamped.push(url);
  win.TOKEN = 'test-token';
  win.GH = cacheGH([{ id: '8fbc1397', agent: 'https://claude.ai/code/session_011bWZz3KcA5K2WJVX6x8x8T' }]);

  const handled = await shell.pasteRoute(fakeClipboard('## 👉 Approve one rule for skill descriptions [8fbc1397]\n'));

  assert.equal(handled, true);
  assert.equal(shell.view, 'sessions');
  assert.ok(stamped.some(u => /item=8fbc1397/.test(u)), 'should stamp the session in the address bar');
  const ev = events.find(e => e.type === 'web-tools:open-session');
  assert.equal(ev?.detail?.id, '8fbc1397');
});

test('pasteRoute explains a rundown id with no record, and lets a bare unknown id stage', async () => {
  const { shell, win, toasts, events } = makeShell({
    browserStore: { repo: 'mehrlander/web-tools' },
    win: { RepoAddress: { fromPaste: () => null } },
  });
  win.TOKEN = 'test-token';
  win.GH = cacheGH([{ id: '56f0064f', agent: 'https://claude.ai/code/session_01SuqUMNCJYb941WoroGX2Q6' }]);

  // The bracketed form is the estate's own, so a miss is reported, not staged.
  assert.equal(await shell.pasteRoute(fakeClipboard('## 👉 Merge #955 [a42d85d1]')), true);
  assert.equal(toasts.length, 1);
  assert.match(toasts[0].msg, /a42d85d1 has no record/);

  // A bare eight-hex string may be a commit SHA: unknown, it declines to the Stage.
  assert.equal(await shell.pasteRoute(fakeClipboard('9f4d4f00')), false);
  assert.equal(toasts.length, 1, 'a bare miss raises no toast');

  // Known, it opens.
  assert.equal(await shell.pasteRoute(fakeClipboard('56f0064f')), true);
  assert.equal(events.filter(e => e.type === 'web-tools:open-session').at(-1)?.detail?.id, '56f0064f');
});

test('a dropped branch link is found among the branches the activity cache lists, or said to be missing', async () => {
  const { shell } = makeShell({ browserStore: { repo: '' } });
  shell.branchNames = { 'me/home': ['main', 'claude/x'] };
  const look = (name) => shell.dropLookup({ kind: 'branch', repo: 'me/home', name });
  const found = await look('claude/x');
  assert.equal(found.state, 'found');
  assert.deepEqual(found.rows, [['Branch', 'claude/x']]);
  assert.equal((await look('claude/gone')).state, 'missing');
});

test('a sessions cache that did not read is said to be unread, not to lack the session', async () => {
  const id = 'session_01UnknownSession', url = 'https://claude.ai/code/' + id;
  for (const [token, GH, why] of [['tkn', fakeGH({ files: { 'mehrlander/web-tools-private:state/sessions.json': 403 } }).GH, /could not be read: .*403/], ['', fakeGH({}).GH, /needs a GitHub token/]]) {
    const notes = [], got = [], { shell, win } = makeShell({ browserStore: { repo: '' }, win: { __note: (e, { why }) => notes.push(why) } });
    Object.assign(win, { TOKEN: token, GH });
    shell._fabData = () => ({ receiveDrop: (d) => got.push(d) });
    assert.equal(await shell.pasteRoute(fakeClipboard(url)), true);
    for (const said of [got[0].lookup, await shell.dropLookup({ kind: 'session', agent: id })]) {
      assert.equal(said.state, 'unchecked');
      assert.match(said.note, why);
      assert.equal(said.link, url);
    }
    assert.equal(notes.filter((why) => why === 'A session was not looked up').length, token ? 2 : 0);
  }
});
