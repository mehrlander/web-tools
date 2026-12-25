// The app shell's way out of a frame, and the mark that leads its sidebar and
// its header: the app switcher.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, repoRoot } from './bootstrap.mjs';
import { makeShell, page } from './shell.mjs';

const win = {};

function shellWith() {
  return makeShell({ browserStore: { repo: 'mehrlander/web-tools', ref: '', defaultRef: 'main' }, win });
}

test('the sidebar and the header each carry the app switcher, and the trail starts after it', () => {
  const { shell } = shellWith();
  const crumbs = shell.sidebarCrumbs;
  assert.equal(crumbs[0].key, 'repo', 'a repo trail starts at the repo; the mark is outside it');
  assert.equal(crumbs.length, 1, 'on the default branch the repo is the whole trail');
  const doc = new (makeWindow().window.DOMParser)().parseFromString(page, 'text/html');
  const hosts = [...doc.querySelectorAll('[x-data]')].filter(el => el.getAttribute('x-data').startsWith('appSwitch('));
  assert.deepEqual(hosts.map(h => h.closest('header, aside')?.localName), ['header', 'aside']);
  assert.equal(hosts[1].nextElementSibling.id, 'sidebarCrumbs', 'the mark leads the sidebar\'s trail');
  for (const h of hosts) {
    const went = [];
    const opts = new Function('window', 'appSwitch', 'return ' + h.getAttribute('x-data'))(
      { __app: { goDashboard: () => went.push('home'), crumbHome: () => went.push('home') } }, (o) => o);
    opts.home();
    assert.deepEqual([opts.self, went], ['web-tools', ['home']], 'its Web Tools row goes home');
  }

  // At the app level the trail names the app and goes to the dashboard.
  const top = makeShell({ browserStore: { repo: '' }, win }).shell;
  let went = 0;
  top.goDashboard = () => { went++; };
  const [home] = top.sidebarCrumbs;
  assert.equal(home.label, 'Web Tools');
  home.action();
  assert.equal(went, 1, 'the app-level crumb did not go to the dashboard');
});

test('a framed app leaves through the shell, because the sandbox forbids the tab', () => {
  // The reported symptom of an earlier row: it "reloaded but did not
  // navigate", which is the shape of a BLOCKED TOP NAVIGATION.
  // pages/toss-render.html mounts address mode with `allow-scripts
  // allow-same-origin allow-popups allow-forms allow-modals allow-downloads`
  // and no allow-top-navigation, so `window.top.location.href` is refused and
  // the fallback navigated the frame instead. allow-same-origin is the way
  // out: the subject calls __tossLeave and the unsandboxed shell navigates
  // itself. The app switcher (lib/alpineComponents/app-switch.js) hands its
  // address to the shell's _go, the navigation that leaves.
  const toss = readFileSync(path.join(repoRoot, 'pages/toss-render.html'), 'utf8');
  const addressMode = toss.match(/mountFrame\(html, '([^']*allow-same-origin[^']*)'/);
  assert.ok(addressMode, 'the address-mode mountFrame call was not found');
  assert.ok(!addressMode[1].includes('allow-top-navigation'),
    'address mode now permits top navigation; the __tossLeave hop may be unnecessary, ' +
    'but do not drop it without re-testing on a phone');
  assert.match(toss, /window\.__tossLeave = /, 'the shell lost the handle the framed app leaves through');

  const framed = (top) => {
    const m = makeShell({ browserStore: { repo: 'mehrlander/web-tools', ref: '', defaultRef: 'main' },
                          search: '?use=claude/x', win });
    m.location.href = 'blob:https://mehrlander.github.io/abc';
    m.win.top = top; m.win.self = m.win;
    return m;
  };
  const url = 'https://mehrlander.github.io/web-tools/app/?view=map&tab=views';

  // The real case: the shell offers the handle and the top write would throw.
  let left = '';
  const a = framed({ __tossLeave: (u) => { left = u; },
                     location: { set href(v) { throw new Error('sandbox: top navigation refused'); } } });
  a.shell._go(url);
  assert.match(left, /\?view=map&tab=views$/, 'the handoff did not reach __tossLeave');
  assert.equal(a.location.href, 'blob:https://mehrlander.github.io/abc',
    'the frame navigated itself, which reloads inside the preview and never leaves it');

  // A framer that is not our renderer: no handle, but the write may be allowed.
  const topLoc = { href: 'https://example.invalid/' };
  const b = framed({ location: topLoc });
  b.shell._go(url);
  assert.match(topLoc.href, /\?view=map&tab=views$/);
  assert.equal(b.location.href, 'blob:https://mehrlander.github.io/abc');

  // Neither available: SAY SO, and open no tab the reader did not ask for.
  const opened = [];
  win.open = (u) => { opened.push(u); };
  const c = framed({ location: { set href(v) { throw new Error('blocked'); } } });
  c.shell._go(url);
  assert.deepEqual(opened, [], 'a sealed frame opened a tab the reader did not ask for');
  assert.equal(c.location.href, 'blob:https://mehrlander.github.io/abc',
    'the frame navigated itself, which is the bug being fixed');
  assert.ok(c.toasts.some(t => /framed in/.test(t.msg || '')),
    'a sealed frame failed silently, which reads as a dead button');
  delete win.open;
});
