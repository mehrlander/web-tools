// The app shell's way out of a frame, and the sidebar mark that no longer
// opens a menu. Both were held by the visit log's wiring test until the visit
// log (kits/visit-log.js) retired on 2026-12-15 with the fab's Visited floor
// page; these two checks are about the shell, so they stay.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { makeShell } from './shell.mjs';

const page = readFileSync(path.join(repoRoot, 'app/index.html'), 'utf8');
const win = {};
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/repo-address.js'), 'utf8'))(win);

function shellWith() {
  return makeShell({ browserStore: { repo: 'mehrlander/web-tools', ref: '', defaultRef: 'main' }, win });
}

test('the sidebar leads with the app switcher, and the trail behind it opens no mark menu', () => {
  // The app's mark led the trail and opened a menu (Dashboard, Home on main,
  // Visited) until 2026-12-12. The mark is now the app switcher, which sits
  // before the trail in the sidebar's top bar at every width; Home on main
  // is the fab floor header's house button, and the Visited list is retired.
  const { shell } = shellWith();
  const crumbs = shell.sidebarCrumbs;
  assert.equal(crumbs[0].key, 'repo', 'a repo trail starts at the repo; the mark is outside it');
  assert.ok(!crumbs.some(c => c.img), 'a mark is back on the trail');
  assert.ok(!/x-show="markMenu"/.test(page), 'the mark menu panel is still in the page');
  const hosts = [...page.matchAll(/x-data="appSwitch\(\{ self: 'web-tools'[^"]*"/g)];
  assert.equal(hosts.length, 2, 'the switcher should sit in the header and in the sidebar top bar');
  const bar = page.slice(page.indexOf('<!-- Sidebar top bar'), page.indexOf('id="sidebarCrumbs"'));
  assert.match(bar, /x-data="appSwitch\(/, 'the sidebar top bar lost its switcher');
  for (const h of hosts) assert.match(h[0], /home: \(\) =>/, 'the Web Tools row has no route home');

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
