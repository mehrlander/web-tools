// The app's app-wide intake gestures: the window drop (PR #443) and the
// window paste beside it. Both shipped as shell code with their coverage in
// stage.test.mjs, which holds the FOLD (what an arriving thing becomes) and
// says nothing about the GESTURE (which events are taken, which are declined,
// and where the view goes afterwards). That split is the whole design, so this
// file tests the half the intake tests deliberately do not reach.
//
// The shell is not a lib module, so it runs through makeShell. `win` is the
// stub the shell's own listeners register on, which is what makes the handlers
// callable here: wireAppDrop/wireAppPaste hand them to window.addEventListener
// and nothing else holds a reference.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import jsdomPkg from 'jsdom';
import { repoRoot } from '../repo-root.mjs';
import { makeShell, page } from './shell.mjs';

// A shell with its window listeners captured by type, plus a StageIntake stand-in
// recording what it was asked to do. The intake's real behavior is stage.test.mjs's
// subject; what matters here is that the gesture calls it at all, and with what.
function wired({ view = 'repos', added = [{ name: 'one.md' }] } = {}) {
  const handlers = {};
  const win = { addEventListener: (type, fn) => { (handlers[type] ??= []).push(fn); } };
  win.dispatchEvent = (e) => { (win.announced ||= []).push(e.detail?.active); return true; };
  const { shell, history, location, toasts } = makeShell({ browserStore: { repo: '' }, win });
  const calls = [];
  win.StageIntake = { capture: (dt) => dt,
    takePaste: async (cd, opts) => { calls.push({ kind: 'takePaste', cd, opts }); return { added, offers: [] }; },
    takeDrop: async (dt) => { calls.push({ kind: 'takeDrop', dt }); return added; },
    focus: (it) => { calls.push({ kind: 'focus', it }); },
  };
  shell.view = view;
  shell.syncUrl = () => {};
  shell.wireAppDrop();
  shell.wireAppPaste();
  const fire = async (type, e) => { for (const fn of handlers[type] || []) await fn(e); };
  return { shell, handlers, calls, fire, win, history, location, toasts };
}

// A ClipboardEvent stand-in: jsdom's carries no clipboardData, and what is under
// test is the routing, not the platform's construction of the event.
const evt = (target = { tagName: 'DIV' }, cd = { types: ['text/plain'], getData: () => '' }) => {
  const e = { clipboardData: cd, target, defaultPrevented: false };
  e.preventDefault = () => { e.defaultPrevented = true; };
  return e;
};

test('the shell registers one paste listener, and it is the only one', () => {
  const { handlers } = wired();
  assert.equal(handlers.paste?.length, 1,
    'two readers of one clipboard is how a flavor gets taken out from under the offer bar');
});

test('a paste off the Stage stages, routes, and opens the one thing that landed', async () => {
  const { shell, calls, fire } = wired({ view: 'map' });
  const e = evt();
  await fire('paste', e);
  assert.equal(e.defaultPrevented, true, 'the app took the paste, so the document must not also handle it');
  assert.equal(calls.filter(c => c.kind === 'takePaste').length, 1);
  assert.equal(shell.view, 'stage', 'a paste on another view is a navigation too');
  assert.ok(calls.some(c => c.kind === 'focus'), 'one item opens on itself');
});

test('with the launcher there, a paste opens the floor panel\'s Stage and leaves the view, as a drop does', async () => {
  const { shell, fire } = wired({ view: 'map' }), shown = [];
  shell._fabData = () => ({ showStaged: (added) => shown.push(added) });
  await fire('paste', evt());
  assert.deepEqual([shell.view, shown], ['map', [[{ name: 'one.md' }]]]);
});

test('a batch lands and stays listed', async () => {
  const { shell, calls, fire } = wired({ view: 'map', added: [{ name: 'a.md' }, { name: 'b.md' }] });
  await fire('paste', evt());
  assert.equal(shell.view, 'stage');
  assert.equal(calls.some(c => c.kind === 'focus'), false,
    'a modal over a set nobody has seen listed is the wrong first look at it');
});

test('a paste that stages nothing does not yank the view', async () => {
  const { shell, fire } = wired({ view: 'map', added: [] });
  await fire('paste', evt());
  assert.equal(shell.view, 'map');
});

test('on the Stage a paste stages in place: no route, no auto-open', async () => {
  const { shell, calls, fire } = wired({ view: 'stage' });
  await fire('paste', evt());
  assert.equal(calls.filter(c => c.kind === 'takePaste').length, 1, 'it is still taken');
  assert.equal(shell.view, 'stage');
  assert.equal(calls.some(c => c.kind === 'focus'), false, 'you are already looking at the bench');
});

test('a paste into a form field keeps its native paste', async () => {
  for (const target of [{ tagName: 'INPUT' }, { tagName: 'TEXTAREA' }, { tagName: 'SELECT' },
                        { tagName: 'DIV', isContentEditable: true }]) {
    const { shell, fire } = wired({ view: 'map' });
    const e = evt(target);
    await fire('paste', e);
    assert.equal(e.defaultPrevented, false, `${target.tagName} lost its own paste`);
    assert.equal(shell.view, 'map', 'and typing into a field is not a navigation');
  }
});

test('off the Stage a field paste is left entirely alone, offers included', async () => {
  const { calls, fire } = wired({ view: 'map' });
  await fire('paste', evt({ tagName: 'INPUT' }));
  assert.equal(calls.length, 0,
    'recording an offer onto a bar that is off screen tells the reader nothing');
});

test('on the Stage a field paste still offers what the field cannot hold', async () => {
  const { calls, fire } = wired({ view: 'stage' });
  await fire('paste', evt({ tagName: 'INPUT' }));
  const c = calls.find(x => x.kind === 'takePaste');
  assert.ok(c, 'the clipboard is read on the way past');
  assert.equal(c.opts.editable, true, 'and the intake is told the target was a field');
});

test('a paste with no clipboardData is declined rather than thrown on', async () => {
  const { calls, fire } = wired({ view: 'map' });
  await fire('paste', evt({ tagName: 'DIV' }, null));
  assert.equal(calls.length, 0);
});

// ---- the drop, which shipped in PR #443 with no shell test of its own ----

const dragEvt = (types = ['Files'], target = { tagName: 'DIV' }) => {
  const e = { dataTransfer: { types, items: [], files: [], getData: () => '' }, target, relatedTarget: null, defaultPrevented: false };
  e.preventDefault = () => { e.defaultPrevented = true; };
  return e;
};

test('a drag of files raises the cue and makes the window a drop target', async () => {
  const { shell, fire } = wired();
  await fire('dragenter', dragEvt());
  assert.equal(shell._appDrag, 1, 'the cue is up');
  const over = dragEvt();
  await fire('dragover', over);
  assert.equal(over.defaultPrevented, true,
    'without a prevented dragover there is no drop event at all');
});

test('a drag carrying nothing worth staging never raises the cue', async () => {
  const { shell, fire } = wired();
  await fire('dragenter', dragEvt(['application/x-moz-file-promise']));
  assert.equal(shell._appDrag, 0);
});

test('a drag over a form field keeps its native drop', async () => {
  const { shell, fire } = wired();
  await fire('dragenter', dragEvt(['Files'], { tagName: 'INPUT' }));
  assert.equal(shell._appDrag, 0, 'dropping a path into the destination box is a real thing to do');
});

test('leaving the window clears the counter rather than decrementing it', async () => {
  const { shell, fire } = wired();
  await fire('dragenter', dragEvt());
  await fire('dragenter', dragEvt());
  await fire('dragenter', dragEvt());
  assert.equal(shell._appDrag, 3, 'nested enters count');
  await fire('dragleave', { relatedTarget: {} });
  assert.equal(shell._appDrag, 2);
  await fire('dragleave', { relatedTarget: null });
  assert.equal(shell._appDrag, 0,
    'an unbalanced enter/leave pair must not leave the cue standing');
});

test('a drop the Stage view already handled is not staged twice', async () => {
  const { calls, fire } = wired({ view: 'stage' });
  const e = dragEvt();
  e.preventDefault();          // the Stage view's own root, on the way up
  await fire('drop', e);
  assert.equal(calls.length, 0, 'defaultPrevented is the tell');
});

test('a drop anywhere else stages, routes, and opens the one file', async () => {
  const { shell, calls, fire } = wired({ view: 'map' });
  await fire('drop', dragEvt());
  assert.ok(calls.some(c => c.kind === 'takeDrop'));
  assert.equal(shell.view, 'stage');
  assert.ok(calls.some(c => c.kind === 'focus'));
});

// A file let go over the launcher (anything inside [data-fab-wrap]) stages
// onto the floor panel's Stage page (kits/fab-stage.js, showStaged) and the view stays.
test('a drop on the FAB stages onto the floor panel\'s Stage page and stays on the view', async () => {
  const { shell, calls, fire } = wired({ view: 'map' });
  const shown = [];
  shell._fabData = () => ({ showStaged: (added) => shown.push(added) });
  const onFab = { tagName: 'DIV', closest: (sel) => (sel === '[data-fab-wrap]' ? {} : null) };
  await fire('drop', dragEvt(['Files'], onFab));
  assert.ok(calls.some(c => c.kind === 'takeDrop'));
  assert.deepEqual(shown, [[{ name: 'one.md' }]], 'the Stage page opens on what landed');
  assert.equal(shell.view, 'map', 'no route to the Stage view');
  assert.ok(!calls.some(c => c.kind === 'focus'), 'no request left for the bench to open later');
});

// ---- a dropped link to a Web Tools address navigates instead of staging ----
// inquiries/app-link-drop-jur75f.md. The drag exposes only the types,
// so the cue can say a link is coming but not which; the drop reads the URL.

const ORIGIN = 'https://mehrlander.github.io';
// A target inside the FAB: the launcher or a segment of its drop wheel,
// marked data-fab-drop (lib/alpineComponents/fab.js). `how` '' is the
// wheel's backdrop, null a target off the FAB.
const fabAt = (how = 'go') => ({ tagName: 'DIV',
  closest: (sel) => (sel === '[data-fab-drop]' && how !== null ? { getAttribute: () => how } : null) });
// A link drag, dropped by default on the launcher, where a link is taken.
const linkEvt = (url, how = 'go') => {
  const e = dragEvt(['text/uri-list', 'text/plain'], fabAt(how));
  e.dataTransfer.getData = (t) => (t === 'text/uri-list' || t === 'text/plain' ? url : '');
  return e;
};
function linked(view = 'map') {
  const w = wired({ view });
  const { shell, history, location } = w;
  location.href = ORIGIN + '/web-tools/app/?view=map';
  location.pathname = '/web-tools/app/';
  location.search = '?view=map';
  const pushed = [];
  history.pushState = (_s, _t, href) => { pushed.push(href); };
  const restored = [];
  shell.restoreFromUrl = async () => { restored.push(pushed.at(-1)); shell.view = 'routed'; };
  return { ...w, pushed, restored };
}

test('a dragged link shows the dock bands and nothing page-wide', async () => {
  const { shell, fire } = linked();
  await fire('dragenter', linkEvt(''));
  assert.equal(shell.dockZonesOn, true);
  assert.equal('dragHeadline' in shell, false, 'the whole-page cue and its headline are gone');
  await fire('dragleave', { relatedTarget: null });
  assert.equal(shell.dockZonesOn, false, 'the bands go with the drag');
});

// The owner, 2026-12-08: the docking bands and the FAB respond, the rest of
// the page does not. Since 2026-12-17 a link dropped off the FAB takes the
// page's default (pageLinkDrop), which stages it as the floor panel does,
// even a Web Tools link: prevented, so the tab stays, and no toast (the
// owner: "if you just drop on the page possibly it should just stage it").
test('a link dropped off the FAB takes the page default: staged, the tab stays, no toast', async () => {
  for (const how of [null, '']) {
    const { shell, calls, fire, pushed, toasts } = linked();
    const shown = [], released = [];
    shell._fabData = () => ({ showStaged: (added) => shown.push(added), floorRelease: () => released.push(1) });
    const before = toasts.length;
    const e = linkEvt(ORIGIN + '/web-tools/app/?view=sessions', how);
    await fire('drop', e);
    assert.equal(e.defaultPrevented, true, 'the browser does not navigate');
    assert.deepEqual(pushed, [], 'no route, even for a Web Tools link');
    assert.ok(calls.some(c => c.kind === 'takeDrop'), 'staged');
    assert.equal(shown.length, 1, 'the floor panel\'s Stage page opens');
    assert.equal(toasts.length, before, 'no toast');
    assert.equal(released.length, 1, 'a floor panel risen for the drag is let down');
    assert.equal(shell.pageDropHow(), 'stage', 'the one place a page could declare another default');
  }
});

test('the wheel\'s Stage stages even a Web Tools link, onto the floor panel\'s Stage page', async () => {
  const { shell, calls, fire, pushed } = linked();
  const shown = [];
  shell._fabData = () => ({ showStaged: (added) => shown.push(added) });
  await fire('drop', linkEvt(ORIGIN + '/web-tools/app/?view=sessions', 'stage'));
  assert.deepEqual(pushed, [], 'no route');
  assert.ok(calls.some(c => c.kind === 'takeDrop'));
  assert.equal(shown.length, 1, 'the Stage page opens');
  assert.equal(shell.view, 'map', 'the view stays');
});

// The wheel's New tab segment was retired on 2026-12-08 (the owner: only
// Stage and Open are needed), so a 'tab' choice is no target and its drop
// takes the page default.
test('a retired New tab choice is no target, and its drop takes the page default', async () => {
  const { shell, calls, fire, pushed } = linked();
  assert.equal(shell.fabDropChoice(fabAt('tab')), null);
  assert.equal(shell.fabDropChoice(fabAt('bogus')), null, 'an unknown choice is no target');
  await fire('drop', linkEvt('https://example.com/a', 'tab'));
  assert.deepEqual(pushed, []);
  assert.ok(calls.some(c => c.kind === 'takeDrop'), 'staged');
});

// The launcher's disc is 'info' (inquiries/drop-reception-ty6mwn.md,
// question 3 (A)): the drop opens the FAB's reception card with what the
// address says, read by the same resolver Open here would route by, and
// nothing opens or stages until the card's buttons say so (takeDropped).
test('a link dropped on the disc opens the reception card and nothing else', async () => {
  const { shell, calls, fire, pushed } = linked();
  const got = [];
  shell._fabData = () => ({ receiveDrop: (d) => got.push(d), deliverDrop: () => false });
  const url = 'https://github.com/mehrlander/web-tools/pull/12';
  await fire('drop', linkEvt(url, 'info'));
  assert.deepEqual(pushed, [], 'no route yet');
  assert.equal(calls.length, 0, 'nothing staged yet');
  assert.equal(got.length, 1);
  assert.equal(got[0].uri, url);
  assert.equal(got[0].reading.kind, 'pull request');
  assert.equal(got[0].reading.pr, '12');
  assert.match(got[0].reading.opens, /pages\/branch\.html#gh=mehrlander\/web-tools&pr=12$/, 'the route Go would take');
  assert.deepEqual(await got[0].lookup, { state: 'none' }, 'a pull request has no lookup');
  // The card's Go and Stage, from the drop it holds.
  await shell.takeDropped(got[0], 'go');
  assert.equal(pushed.length, 1, 'Go routes as the ear would');
  await shell.takeDropped(got[0], 'stage');
  assert.ok(calls.some(c => c.kind === 'takeDrop' && c.dt.getData('text') === url), 'Stage stages the link text');
});

// The Open ear (the owner, 2026-12-11): the browser goes to the link itself,
// whatever the app would make of it, and nothing routes or stages.
test('a link dropped on Open leaves the app for it; the card\'s Open does the same', async () => {
  const { shell, calls, fire, pushed, location } = linked();
  const went = [];
  location.assign = (u) => went.push(u);
  await fire('drop', linkEvt(ORIGIN + '/web-tools/app/?view=sessions', 'open'));
  assert.deepEqual(went, [ORIGIN + '/web-tools/app/?view=sessions']);
  await shell.takeDropped({ uri: 'https://example.com/a' }, 'open');
  assert.deepEqual(went.at(-1), 'https://example.com/a');
  assert.deepEqual(pushed, []);
  assert.equal(calls.length, 0);
  assert.equal(shell.navigateAway('javascript:alert(1)'), false, 'only a web address is opened');
  assert.equal(went.length, 2);
});

// A session link on the disc: the card says whether the sessions cache holds
// a record, and shows it; a matching id with no record says so in one line.
test('a session link on the disc is looked up in the sessions cache, found or not', async () => {
  const { shell, fire, win } = linked();
  const got = [];
  shell._fabData = () => ({ receiveDrop: (d) => got.push(d) });
  shell.hasToken = () => true;
  win.GH = class {};
  const rows = [{ id: 'a5dce315', agent: 'https://claude.ai/code/session_01Known', title: 'Search', started: '2026-12-01T21:03:46Z', ended: '2026-12-11T22:15:35Z', mins: 125, state: 'ready', attached: ['web-tools'] }];
  shell.findSession = async (match) => ({ row: rows.find(match) });
  await fire('drop', linkEvt('https://claude.ai/code/session_01Known', 'info'));
  const found = await got[0].lookup;
  assert.equal(got[0].reading.kind, 'session');
  assert.equal(found.state, 'found');
  assert.deepEqual(Object.fromEntries(found.rows), { Title: 'Search', Record: 'a5dce315', Started: '2026-12-01 21:03Z', Ended: '2026-12-11 22:15Z', Length: '2 h 5 min', State: 'ready', Repos: 'web-tools' });
  await fire('drop', linkEvt('https://claude.ai/code/session_01Unknown', 'info'));
  const missing = await got[1].lookup;
  assert.equal(missing.state, 'missing');
  assert.match(missing.note, /No published record yet; records appear when a session stops/);
  assert.equal(missing.link, 'https://claude.ai/code/session_01Unknown');
});

// Go on a session with no record ends on the reception card's not-published
// line with the claude.ai link, not on an error toast (the owner, 2026-12-11).
test('Go on a session with no record shows it unpublished, not an error', async () => {
  const { shell, fire, toasts } = linked();
  const got = [];
  shell._fabData = () => ({ receiveDrop: (d) => got.push(d) });
  shell.findSession = async () => ({});
  const before = toasts.length;
  await fire('drop', linkEvt('https://claude.ai/code/session_01Unknown', 'go'));
  assert.equal(toasts.length, before, 'no toast');
  assert.equal(got.length, 1);
  assert.equal(got[0].lookup.state, 'missing');
  assert.equal(got[0].lookup.link, 'https://claude.ai/code/session_01Unknown');
});

test('a link dropped on a page\'s ear goes to that page, and an unknown one takes the page default', async () => {
  const { shell, calls, fire, pushed } = linked();
  const handed = [];
  shell._fabData = () => ({ deliverDrop: (id, d) => { handed.push([id, d.uri]); return id === 'pin'; } });
  assert.equal(shell.fabDropChoice(fabAt('page:pin')), 'page:pin');
  assert.equal(shell.fabDropChoice(fabAt('page:bad id')), null);
  await fire('drop', linkEvt('https://example.com/a', 'page:pin'));
  assert.deepEqual(handed, [['pin', 'https://example.com/a']]);
  assert.deepEqual(pushed, []);
  assert.equal(calls.length, 0);
  await fire('drop', linkEvt('https://example.com/a', 'page:gone'));
  assert.ok(calls.some(c => c.kind === 'takeDrop'), 'a page no longer listening: staged');
});

// THE DOCK PADS (dropPads): two 112 by 80 pads, Dock below centred just
// above the floor panel's targets and Dock beside at the right edge, each
// 12px clear of the FAB's disc and ears, of the floor targets and of each
// other. The keeps are the wheel as it stands centred in the shots
// (node/render/scenarios/drop-targets.mjs) at 1280x800 and 390x844.
const keepAt = (cx, cy, ears) => [{ l: cx - 31, t: cy - 31, r: cx + 31, b: cy + 31 },
  ...ears.map(([x, y]) => ({ l: x - 44, t: y - 44, r: x + 44, b: y + 44 }))];
const WIDE = keepAt(640, 400, [[591, 308], [689, 308]]);
const PHONE = keepAt(195, 422, [[146, 330], [244, 330]]);
const overlaps = (a, b, gap = 0) => a.l < b.r + gap && a.r + gap > b.l && a.t < b.b + gap && a.b + gap > b.t;

test('the dock pads sit above the floor targets, clear of the wheel and of each other', () => {
  const { shell } = makeShell({ browserStore: { repo: '' } });
  const box = (m, at) => shell.dropPads(m).find(z => z.at === at)?.box;
  // Wide, the floor panel open (its top at 576): below centred over it.
  const open = { W: 1280, H: 800, top: 58, floorTop: 576, keep: WIDE };
  assert.deepEqual(box(open, 'below'), { l: 584, t: 484, r: 696, b: 564 });
  assert.deepEqual(box(open, 'side'), { l: 1156, t: 277, r: 1268, b: 357 });
  // Shut: the top of the panel's shut targets (734) is the line, so below stands over it.
  const shut = { ...open, floorTop: 734 };
  assert.deepEqual(box(shut, 'below'), { l: 584, t: 642, r: 696, b: 722 });
  assert.deepEqual(box(shut, 'side'), { l: 1156, t: 356, r: 1268, b: 436 });
  // A phone: no beside. Shut, below over the footer; open, the disc is in
  // the way at the centre, so below moves left along the same row.
  const phone = { W: 390, H: 844, top: 56, floorTop: 778, keep: PHONE };
  assert.equal(box(phone, 'side'), undefined, 'beside needs sm');
  assert.deepEqual(box(phone, 'below'), { l: 139, t: 686, r: 251, b: 766 });
  assert.deepEqual(box({ ...phone, floorTop: 523 }, 'below'), { l: 35, t: 431, r: 147, b: 511 });
  // The FAB at home in the corner, no wheel centred: below stays centred.
  const home = keepAt(1228, 748, [[1124, 748], [1154, 674], [1228, 644]]);
  assert.deepEqual(box({ ...shut, keep: home }, 'below'), { l: 584, t: 642, r: 696, b: 722 });
  for (const z of shell.dropPads(open)) assert.match(z.style, /^left:\d+px;top:\d+px;width:112px;height:80px$/);
  // No room at all: a pad with no clear place is left out.
  assert.deepEqual(shell.dropPads({ W: 300, H: 200, top: 56, floorTop: 150, keep: [] }), []);
});

test('across window sizes and panel heights no pad meets the wheel, the floor targets or the other pad', () => {
  const { shell } = makeShell({ browserStore: { repo: '' } });
  let seen = 0;
  for (const W of [360, 390, 640, 768, 1024, 1280, 1440, 1920])
    for (const H of [390, 600, 700, 844, 900, 1080])
      for (const frac of [1, 0.85, 0.72, 0.62, 0.5]) {
        const top = 56, floorTop = Math.round(H * frac) - (frac === 1 ? 94 : 0);
        const cx = W / 2, cy = H / 2;
        const keep = keepAt(cx, cy, [[cx - 86, cy - 58], [cx, cy - 104], [cx + 86, cy - 58]]);
        const pads = shell.dropPads({ W, H, top, floorTop, keep });
        for (const p of pads) {
          seen++;
          const b = p.box;
          assert.ok(b.l >= 12 && b.r <= W - 12 && b.t >= top + 12 && b.b <= floorTop - 12, `${p.at} inside the room at ${W}x${H}, floor ${floorTop}`);
          for (const k of keep) assert.ok(!overlaps(b, k, 12), `${p.at} clear of the wheel at ${W}x${H}, floor ${floorTop}`);
        }
        if (pads.length === 2) assert.ok(!overlaps(pads[0].box, pads[1].box, 12), `the pads apart at ${W}x${H}`);
        if (W >= 640 && H >= 700) assert.equal(pads.length, 2, `both pads find room at ${W}x${H}, floor ${floorTop}`);
      }
  assert.ok(seen > 300);
});

test('dropping an app address pushes it and routes there, staging nothing', async () => {
  const { shell, calls, fire, pushed, restored } = linked();
  const e = linkEvt(ORIGIN + '/web-tools/app/?view=sessions#x=1');
  await fire('drop', e);
  assert.deepEqual(pushed, ['/web-tools/app/?view=sessions#x=1'], 'one history entry, so Back returns');
  assert.equal(restored.length, 1, 'routed through restoreFromUrl, the dispatch boot and popstate share');
  assert.equal(shell.view, 'routed');
  assert.equal(calls.length, 0, 'nothing reached the Stage');
  assert.equal(e.defaultPrevented, true);
});

test('a repo page opens as its app view, its fragment handed to the page', async () => {
  const { pushed, fire } = linked();
  await fire('drop', linkEvt(ORIGIN + '/web-tools/pages/turn.html#id=01ab23cd&turn=3'));
  assert.deepEqual(pushed,
    ['/web-tools/app/?app=mehrlander/web-tools:pages/turn.html#id=01ab23cd&turn=3']);
});

// A render link names a page in its #gh=; the drop opens that page's app
// address, not toss-render as a hub page (the full-app-address inquiry, question 5).
const TOSS = ORIGIN + '/web-tools/pages/toss-render.html';

test('a render link opens the page it names, branch and pin kept, its query in the fragment', async () => {
  const { pushed, fire } = linked();
  await fire('drop', linkEvt(TOSS + '#gh=mehrlander/budget-drs@claude/sharp-faraday-vldker@6167b67b:app/view/app.html?view=revenue&tab=fund-882'));
  assert.deepEqual(pushed,
    ['/web-tools/app/?app=mehrlander/budget-drs@claude/sharp-faraday-vldker@6167b67b:app/view/app.html#view=revenue&tab=fund-882']);
});

test('a pinned app address keeps its branch through both spellings the router reads', async () => {
  const { shell } = linked();
  shell.appViews = [];
  for (const u of [{ app: 'mehrlander/budget-drs@claude/x@6167b67b:app/view/app.html' },
                   { appRepo: 'mehrlander/budget-drs', appRef: 'claude/x@6167b67b', appPath: 'app/view/app.html' }]) {
    const v = await shell.appViewFromUrl(u);
    assert.equal(v.ref, '6167b67b', JSON.stringify(u));
    assert.equal(v.branch, 'claude/x', JSON.stringify(u));
  }
});

test('a foreign link, a stage link and an unrelated path still stage', async () => {
  for (const url of ['https://example.com/a.md',
                     ORIGIN + '/web-tools/app/#stage=owner/repo:a.md',
                     ORIGIN + '/other/thing.html',
                     ORIGIN + '/web-tools/lib/kits/csv.js']) {
    const { shell, calls, fire, pushed } = linked();
    await fire('drop', linkEvt(url));
    assert.deepEqual(pushed, [], url + ' must not navigate');
    assert.ok(calls.some(c => c.kind === 'takeDrop'), url + ' stages');
    assert.equal(shell.view, 'stage');
  }
});

// The rules themselves are kits/link-route.js's, tabled in link-route.test.mjs.
// What is pinned here is that the drop reaches them: a link the paste always
// took now opens from a drop too.
test('a dropped Claude session link opens its deck, as a pasted one does', async () => {
  const { shell, calls, fire, pushed } = linked();
  const opened = [];
  shell.openSessionByAgent = async (id) => { opened.push(id); return true; };
  await fire('drop', linkEvt('https://claude.ai/code/session_01Ug8CXAqWHW6BgX6YjgMpTe'));
  assert.deepEqual(opened, ['session_01Ug8CXAqWHW6BgX6YjgMpTe']);
  assert.deepEqual(pushed, []);
  assert.equal(calls.length, 0, 'nothing reached the Stage');
});

test('a link drag announces itself for the FAB, and the drop ends it', async () => {
  const { fire, win } = linked();
  await fire('dragenter', linkEvt(''));
  await fire('dragover', linkEvt(''));
  assert.deepEqual(win.announced, [true], 'one announcement for the whole drag');
  const over = linkEvt('');
  over.target = { tagName: 'DIV', closest: (sel) => (sel === '[data-own-drop]' ? { getAttribute: () => 'link' } : null) };
  await fire('dragover', over);
  await fire('dragover', linkEvt(''));
  assert.deepEqual(win.announced, [true, true, true], 'again as a page zone takes the drag (quiet) and lets it go');
  await fire('drop', linkEvt(ORIGIN + '/web-tools/app/?view=sessions'));
  assert.deepEqual(win.announced, [true, true, true, false]);
  const files = wired();
  await files.fire('dragenter', dragEvt(['Files']));
  assert.equal(files.win.announced, undefined, 'a file drag is no link drag');
});

test('plain text naming an app address is text, not a link', async () => {
  const { calls, fire, pushed } = linked();
  const e = dragEvt(['text/plain']);
  e.dataTransfer.getData = () => ORIGIN + '/web-tools/app/?view=sessions';
  await fire('drop', e);
  assert.deepEqual(pushed, []);
  assert.ok(calls.some(c => c.kind === 'takeDrop'));
});

// ---- the tap-driven paste, which is the phone's whole intake ----
//
// wireAppPaste's window listener is worth nothing on iOS (Safari raises no
// paste event without a focused editable), so a tap is the only route there,
// and its REPORTING is the part worth pinning: what it says when it takes
// nothing has to distinguish "there was nothing to take" from "the read
// failed", because the first is the ordinary case and the second is a bug.

function withClipboard(result, { view = 'map' } = {}) {
  const { shell, toasts, win } = makeShell({ browserStore: { repo: '' }, win: { addEventListener: () => {} } });
  const focused = [], takes = [];
  win.io = { pasteItems: async () => {
    if (result instanceof Error) throw result;
    return result.length ? [{ kind: 'text', type: 'text/plain', text: 'ordinary text' }] : [];
  } };
  win.StageIntake = { capture: (dt) => dt,
    takeFlavors: async (flavors) => { takes.push(flavors); return { added: result, offers: [] }; },
    focus: (it) => focused.push(it),
  };
  shell.view = view;
  shell.syncUrl = () => {};
  return { shell, toasts, focused, takes };
}

test('an empty clipboard is reported as information, not as an error', async () => {
  const { shell, toasts } = withClipboard([]);
  await shell.pasteAnywhere();
  assert.equal(toasts.length, 1);
  assert.notEqual(toasts[0].cls, 'alert-error',
    'tapping Paste before copying anything is the ordinary case, and red reads as a broken button');
  assert.equal(toasts[0].cls, 'alert-info');
  assert.equal(shell.view, 'map', 'and taking nothing is not a navigation');
});

test('the empty message says what happened, not why', async () => {
  const { toasts, shell } = withClipboard([]);
  await shell.pasteAnywhere();
  assert.match(toasts[0].msg, /clipboard/i);
  // io.pasteItems() returns an empty list both for an empty clipboard and for a
  // read the platform refused without throwing, and from here the two are
  // indistinguishable. So the wording must not claim the clipboard was empty.
  assert.doesNotMatch(toasts[0].msg, /is empty/i);
});

test('a read that throws is still an error, and keeps the red', async () => {
  const { shell, toasts } = withClipboard(new Error('the clipboard kit is not loaded yet'));
  await shell.pasteAnywhere();
  assert.equal(toasts[0].cls, 'alert-error',
    'a failure that a fix could remove is exactly what the error colour is for');
  assert.match(toasts[0].msg, /not loaded/);
});

test('a deferred clipboard failure releases the app paste button for a retry', { timeout: 5000 }, async t => {
  const dom = new jsdomPkg.JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://localhost/', runScripts: 'outside-only',
  });
  t.after(() => dom.window.close());
  const win = dom.window, doc = win.document;
  let focused = false, failRead = true, reads = 0;
  doc.hasFocus = () => focused;
  doc.execCommand = () => false;
  Object.defineProperty(win, 'isSecureContext', { value: true });
  Object.defineProperty(win.navigator, 'clipboard', { value: {
    readText: async () => {
      reads++;
      if (failRead) throw new Error('Clipboard read refused');
      return 'retry text';
    },
  } });
  win.console.log = () => {};
  win.console.error = () => {};
  const { shell, toasts } = makeShell({ browserStore: { repo: '' }, win });
  const received = [];
  win.StageIntake = { takeFlavors: async flavors => {
    received.push(flavors);
    return { added: [], offers: [] };
  } };
  shell.captureCorrespondence = () => null;
  shell.pasteRoute = async () => false;
  shell.takeCorrespondence = async () => false;
  shell.view = 'map';
  win.eval(readFileSync(join(repoRoot, 'lib/kits/io.js'), 'utf8'));

  const pending = shell.pasteAnywhere();
  assert.equal(shell.pasteBusy, true);
  assert.equal(reads, 0, 'the unfocused request waits for a page click');
  focused = true;
  doc.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  assert.equal(reads, 1, 'the read starts synchronously inside the click');
  await pending;
  assert.equal(shell.pasteBusy, false, 'the failure reaches the app finally block');
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].cls, 'alert-error');
  assert.match(toasts[0].msg, /Paste unavailable/);
  assert.equal(doc.querySelector('textarea'), null, 'the failed fallback leaves no input behind');

  failRead = false;
  await shell.pasteAnywhere();
  assert.equal(reads, 2, 'the next tap performs a fresh read');
  assert.equal(received.length, 1);
  assert.equal(received[0][0].text, 'retry text');
  assert.equal(shell.pasteBusy, false);
  assert.equal(shell.view, 'map');
});

test('a paste that lands routes to the Stage and opens the one item', async () => {
  const { shell, focused } = withClipboard([{ name: 'one.csv' }]);
  await shell.pasteAnywhere();
  assert.equal(shell.view, 'stage');
  assert.equal(focused.length, 1);
});

test('a second tap while the first is still reading is dropped', async () => {
  const { shell, takes } = withClipboard([{ name: 'one.csv' }]);
  const a = shell.pasteAnywhere();
  const b = shell.pasteAnywhere();
  await Promise.all([a, b]);
  assert.equal(takes.length, 1);
  assert.equal(shell.view, 'stage');
});

// ---- the FAB's paste, from this side ----
//
// The app filled the launcher's menu with its own paste through the `menu`
// contract from 2026-08-19 to 2026-08-22, and then the row was promoted into
// the fab so it would appear on every page rather than only on the one already
// showing a Stage. Two obligations moved here with it, and both fail silently
// if dropped:
//
//   THE METHOD IS THE DECLARATION. The fab finds a document that can show the
//   Stage by scanning for a mounted component exposing pasteAnywhere. Rename
//   it and every paste on this app silently starts parking itself and
//   navigating to a page it is already on.
//
//   THE FAR END OF THE HANDOFF IS HERE. A paste taken anywhere else arrives as
//   parked flavors, and nothing else on this page reads them.

test('the app declares its header as a toggle the launcher\'s ring flips, and contributes no menu row', () => {
  // The launcher shows or hides the header (the owner, 2026-12-10: "Like full
  // screen mode"), reading the toggles entry keyed 'header': by the long press
  // until 2026-12-18, by the ring's header circle since. The app's `menu` row for the same switch went with the
  // long-press menu. The paste never was the app's to contribute: it is
  // built into the fab, and a contributed copy would show twice.
  const { shell } = makeShell({ browserStore: { repo: '' } });
  assert.equal(shell.menu, undefined, 'no menu row');
  const t = shell.toggles.find(x => x.key === 'header');
  assert.ok(t && typeof t.set === 'function', 'the header toggle is declared');
  assert.equal(t.on, shell.headerOn);
  t.set(!t.on);
  assert.equal(shell.headerOn, !t.on, 'and its set flips the header');
});

test('pasteAnywhere survives as the fab handle, since it is what the scan looks for', async () => {
  const { shell } = withClipboard([{ name: 'one.csv' }]);
  assert.equal(typeof shell.pasteAnywhere, 'function');
  await shell.pasteAnywhere();
  assert.equal(shell.view, 'stage', 'one implementation, and the fab is one of its triggers');
});

test('no control in the page calls pasteAnywhere, which the FAB finds by name', () => {
  // The header carried a button for a day and it came out (2026-08-19).
  const doc = new jsdomPkg.JSDOM(page).window.document;
  const all = (root) => [...root.querySelectorAll('*')].flatMap(el => [el, ...(el.localName === 'template' ? all(el.content) : [])]);
  const calls = all(doc).filter(el => [...el.attributes].some(a => /pasteAnywhere/.test(a.value)));
  assert.deepEqual(calls.map(el => el.outerHTML), [], 'a paste button in the page is a decision, not something to drift back in');
});

// ---- the parked paste arriving ----

// A shell with the handoff kit stubbed at the shape drainStageHandoff uses,
// plus the intake's flavor fold. What the kit itself does with storage, TTL and
// blobs is stage-handoff.test.mjs's subject.
function withParked(flavors, { added = [{ name: 'one.md' }], view = 'landing' } = {}) {
  const { shell, toasts, win } = makeShell({ browserStore: { repo: '' }, win: { addEventListener: () => {} } });
  const focused = [];
  const calls = [];
  win.StageHandoff = { drain: () => flavors };
  win.StageIntake = { capture: (dt) => dt,
    takeFlavors: async (fl) => { calls.push(fl); return { added, offers: [] }; },
    focus: (it) => focused.push(it),
  };
  shell.view = view;
  shell.syncUrl = () => {};
  return { shell, toasts, focused, calls, win };
}

test('a parked paste is folded in and the Stage is opened on it', async () => {
  const { shell, focused, calls } = withParked([{ kind: 'text', type: 'text/plain', text: 'x' }]);
  await shell.drainStageHandoff();
  assert.equal(calls.length, 1, 'the flavors reach the intake, which is what decides what they become');
  assert.equal(shell.view, 'stage');
  assert.equal(focused.length, 1, 'one arrival opens on itself, the same as a paste taken here');
});

test('nothing parked is silence: no toast, no navigation', async () => {
  const { shell, toasts, calls } = withParked([]);
  await shell.drainStageHandoff();
  assert.deepEqual(calls, []);
  assert.equal(shell.view, 'landing', 'every ordinary boot runs this and must not be moved by it');
  assert.equal(toasts.length, 0);
});

test('a batch arrives listed rather than opening one of itself', async () => {
  const { shell, focused } = withParked([{ kind: 'text', type: 'text/plain', text: 'x' }],
                                        { added: [{ name: 'a.md' }, { name: 'b.md' }] });
  await shell.drainStageHandoff();
  assert.equal(shell.view, 'stage');
  assert.equal(focused.length, 0);
});

test('a fold that throws reports rather than taking the boot down with it', async () => {
  const { shell, toasts, win } = withParked([{ kind: 'text', type: 'text/plain', text: 'x' }]);
  win.StageIntake.takeFlavors = async () => { throw new Error('bad payload'); };
  await shell.drainStageHandoff();
  assert.equal(shell.view, 'landing', 'a failed arrival must not strand the boot on an empty Stage');
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].cls, 'alert-error');
});

// A frame's wiring follows its document: a new page in the same Window (or a
// new Window) is wired again, and the earlier listeners go first, so a drop is
// taken once. A flag on the window used to skip the new page entirely.
test('a framed page is re-wired when its document changes, and a drop is taken once', () => {
  const { shell } = makeShell({ browserStore: { repo: '' } });
  const taken = [];
  shell.pageLinkDrop = () => { taken.push(1); };
  const win = (document) => { const ls = [];
    return { document, AbortController, ls, addEventListener: (type, fn, o) => ls.push({ type, fn, signal: o?.signal }),
      fire(type, ev) { ls.filter(l => l.type === type && !l.signal?.aborted).forEach(l => l.fn(ev)); } }; };
  const doc = () => ({ querySelectorAll: () => [] });
  const frame = { on: {}, addEventListener(t, fn) { this.on[t] = fn; } };
  const drop = () => ({ dataTransfer: { types: ['text/uri-list'] }, target: { tagName: 'DIV', closest: () => null },
    defaultPrevented: false, preventDefault(){} });
  const w1 = win(doc());
  frame.contentWindow = w1;
  shell.wireFrame(frame);
  shell.wireFrame(frame);
  w1.fire('drop', drop());
  assert.equal(taken.length, 1, 'wired once, however often the frame is scanned');
  w1.document = doc();
  frame.on.load();
  w1.fire('drop', drop());
  assert.equal(taken.length, 2, 'a new page in the same Window is wired again, and the old listeners are gone');
  w1.document = doc();
  w1.ls.length = 0;
  frame.on.load();
  w1.fire('drop', drop());
  assert.equal(taken.length, 3, 'and where the new page took the old listeners with it');
  const w2 = win(doc());
  frame.contentWindow = w2;
  shell.wireFrame(frame);
  w2.fire('drop', drop());
  assert.equal(taken.length, 4, 'a new Window is wired at the next scan, without waiting for load');
});

// A link dropped on a framed page is the app's, unless the page keeps it: a
// drop the page prevented, one over a field, or one inside `data-own-drop`.
// The app takes it by the page default (pageLinkDrop: prevented, staged):
// only the FAB and the dock bands, both in the app's own document, open or
// dock a link.
test('a framed page hands a link drop to the app unless it keeps the drop', () => {
  const { shell } = makeShell({ browserStore: { repo: '' } });
  const taken = [];
  shell.takeAppDrop = () => { throw new Error('a drop on a framed page opens nothing'); };
  shell.pageLinkDrop = () => { taken.push(1); };
  const on = {};
  shell.wireFrameDrop({ addEventListener: (t, fn) => { (on[t] ||= []).push(fn); }, location: { href: 'blob:x' } });
  const dt = { types: ['text/uri-list'], getData: () => '' };
  const el = (own = false, tagName = 'DIV') => ({ tagName, closest: (sel) => (own && sel === '[data-own-drop]' ? {} : null) });
  const fire = (type, ev) => { let prevented = false;
    on[type].forEach(fn => fn({ dataTransfer: dt, target: el(), defaultPrevented: false,
      preventDefault(){ prevented = true; }, ...ev })); return prevented; };
  const info = console.info; console.info = () => {};
  try {
    assert.equal(fire('dragover', {}), true, 'a link drag over the page is accepted');
    fire('drop', {});
    assert.equal(taken.length, 1, 'the drop reaches the app');
    fire('drop', { defaultPrevented: true });
    fire('drop', { target: el(true) });
    fire('drop', { target: el(false, 'TEXTAREA') });
    assert.equal(taken.length, 1, 'a prevented drop, a data-own-drop container and a field keep theirs');
    fire('drop', { dataTransfer: { types: ['Files'] } });
    assert.equal(taken.length, 1, 'files stay the page\'s');
    // A zone that declares the kinds it takes keeps only those.
    const zone = (kinds) => ({ tagName: 'DIV', closest: (sel) => (sel === '[data-own-drop]' ? { getAttribute: () => kinds } : null) });
    fire('drop', { target: zone('files') });
    assert.equal(taken.length, 2, 'a files-only zone lets a link drop through to the app');
    fire('drop', { target: zone('files text') });
    fire('drop', { target: zone('link') });
    assert.equal(taken.length, 2, 'a zone that takes text or links keeps the link drop');
  } finally { console.info = info; }
});

// The cue grammar's matcher: data-own-drop kinds against dataTransfer.types.
test('a zone takes the drags its data-own-drop names', () => {
  const { shell } = makeShell({ browserStore: { repo: '' } });
  const link = { types: ['text/uri-list', 'text/plain'] }, file = { types: ['Files'] }, text = { types: ['text/plain'] };
  assert.deepEqual([link, file, text].map(dt => shell.dropTakes('files', dt)), [false, true, false]);
  assert.deepEqual([link, file, text].map(dt => shell.dropTakes('text', dt)), [true, false, true]);
  assert.deepEqual([link, file, text].map(dt => shell.dropTakes('link', dt)), [true, false, false]);
  assert.deepEqual([link, file, text].map(dt => shell.dropTakes('', dt)), [true, true, true], 'a bare attribute takes every drag');
  const ev = (target, types) => ({ target, dataTransfer: { types } });
  const field = { tagName: 'TEXTAREA', closest: () => null };
  assert.equal(shell.dropClaimed(ev(field, ['text/plain'])), true, 'a field takes dragged text');
  assert.equal(shell.dropClaimed(ev(field, ['Files'])), false, 'a field does not take a file');
});

// The FAB stays a drop target over a page that keeps its drops: the drag is
// announced, and the page's drop is left alone.
test('a link drag over a page that keeps its drops still lights the FAB', () => {
  const { shell, winEvents } = makeShell({ browserStore: { repo: '' } });
  const on = {};
  shell.wireFrameDrop({ addEventListener: (t, fn) => { (on[t] ||= []).push(fn); }, location: { href: 'blob:x' } });
  let prevented = false;
  on.dragover.forEach(fn => fn({ dataTransfer: { types: ['text/uri-list'] }, defaultPrevented: false,
    target: { tagName: 'DIV', closest: (sel) => (sel === '[data-own-drop]' ? {} : null) }, preventDefault(){ prevented = true; } }));
  assert.equal(prevented, false, 'the page keeps the drag');
  assert.deepEqual(winEvents.map(e => [e.type, e.detail.active]), [['web-tools:link-drag', true]]);
  shell.endLinkDrag();
  assert.deepEqual(winEvents.map(e => e.detail.active), [true, false]);
});

// A framed page that navigates to the app's own address (pages/session.html
// forwards `#id=…&user-call=…` to the Docs view from its first script) would
// load the app inside the app. The app routes there itself instead, pushing
// history, and drops the app view with its frame and tab. A frame the app
// pointed at itself on purpose, the dock's, is left alone.
test('a framed page that navigates to the app hands the address to the app', () => {
  const { shell, history, location } = makeShell({ browserStore: { repo: '' } });
  Object.assign(location, { origin: 'https://localhost', href: 'https://localhost/web-tools/app/?view=app', pathname: '/web-tools/app/', search: '?view=app' });
  const pushed = [], routed = [];
  history.pushState = (_s, _t, href) => pushed.push(href);
  shell.restoreFromUrl = () => { routed.push(pushed.at(-1)); };
  shell.appView = { key: 'mehrlander/web-tools:pages/session.html', path: 'pages/session.html' };
  const frame = (src, attrs = {}) => ({ getAttribute: (k) => (k === 'src' ? src : null), hasAttribute: (k) => !!attrs[k],
    ownerDocument: { baseURI: 'https://localhost/web-tools/app/' } });
  const at = (href) => ({ location: { href }, stop(){ this.stopped = true; } });
  const info = console.info; console.info = () => {};
  try {
    assert.equal(shell.frameReachedApp(frame('../pages/toss-render.html'), at('https://localhost/web-tools/pages/session.html#id=99670af5')), false, 'a page is a page');
    assert.equal(shell.frameReachedApp(frame('../pages/toss-render.html'), at('https://example.com/web-tools/app/?view=docs')), false, 'another origin is not this app');
    assert.equal(shell.frameReachedApp(frame('/web-tools/app/?view=recent'), at('https://localhost/web-tools/app/?view=recent')), false, 'a frame pointed at the app on purpose');
    assert.equal(shell.frameReachedApp(frame('', { 'data-dock-frame': true }), at('https://localhost/web-tools/app/?view=recent')), false, 'the dock');
    assert.deepEqual(pushed, []);
    const w = at('https://localhost/web-tools/app/?view=docs&item=99670af5-walkthrough&session=99670af5');
    assert.equal(shell.frameReachedApp(frame('blob:https://localhost/x'), w), true);
    assert.deepEqual(pushed, ['/web-tools/app/?view=docs&item=99670af5-walkthrough&session=99670af5'], 'one history entry, the app\'s');
    assert.deepEqual(routed, pushed, 'routed through the one dispatch');
    assert.equal(shell.appView, null, 'the app view goes, its frame and tab with it');
    assert.equal(w.stopped, true, 'the nested app stops loading');
    assert.equal(shell.frameReachedApp(frame('x.html'), at('https://localhost/web-tools/app/index.html?view=map')), true, 'index.html is the app too');
  } finally { console.info = info; }
});
