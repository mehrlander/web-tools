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
  const { shell, history, location } = makeShell({ browserStore: { repo: '' }, win });
  const calls = [];
  win.StageIntake = {
    takePaste: async (cd, opts) => { calls.push({ kind: 'takePaste', cd, opts }); return { added, offers: [] }; },
    takeDrop: async (dt) => { calls.push({ kind: 'takeDrop', dt }); return added; },
    focus: (it) => { calls.push({ kind: 'focus', it }); },
  };
  shell.view = view;
  shell.syncUrl = () => {};
  shell.wireAppDrop();
  shell.wireAppPaste();
  const fire = async (type, e) => { for (const fn of handlers[type] || []) await fn(e); };
  return { shell, handlers, calls, fire, win, history, location };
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
  assert.equal(shell._appDrag, 2, 'nested enters count');
  await fire('dragleave', { relatedTarget: {} });
  assert.equal(shell._appDrag, 1);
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

// ---- a dropped link to a Web Tools address navigates instead of staging ----
// tracker/inquiries/app-link-drop-jur75f.md. The drag exposes only the types,
// so the cue can say a link is coming but not which; the drop reads the URL.

const ORIGIN = 'https://mehrlander.github.io';
const linkEvt = (url) => {
  const e = dragEvt(['text/uri-list', 'text/plain']);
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

test('a dragged link raises a cue that names both outcomes', async () => {
  const { shell, fire } = linked();
  await fire('dragenter', linkEvt(''));
  assert.equal(shell.dragHeadline, 'Drop to open or stage');
  assert.match(shell._dragNote, /Web Tools link opens.*other link stages/);
  await fire('dragleave', { relatedTarget: null });
  assert.equal(shell.dragHeadline, 'Drop to stage', 'the headline resets with the cue');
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
  await fire('drop', linkEvt(ORIGIN + '/web-tools/app/?view=sessions'));
  assert.deepEqual(win.announced, [true, false]);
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
  const focused = [];
  win.io = { pasteItems: async () => {
    if (result instanceof Error) throw result;
    return result.length ? [{ kind: 'text', type: 'text/plain', text: 'ordinary text' }] : [];
  } };
  win.StageIntake = {
    takeFlavors: async () => ({ added: result, offers: [] }),
    focus: (it) => focused.push(it),
  };
  shell.view = view;
  shell.syncUrl = () => {};
  return { shell, toasts, focused };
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
  const { shell } = withClipboard([{ name: 'one.csv' }]);
  const a = shell.pasteAnywhere();
  const b = shell.pasteAnywhere();
  await Promise.all([a, b]);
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

test('the app contributes the header row and never a copy of the paste', () => {
  // The header row ran from 2026-08-28 to 2026-09-03 and was retired on the
  // reasoning that the drawer's Render tab held the same control "one
  // tab-switch away". That reasoning was tested in the field on 2026-09-08 and
  // failed: a reader who KNEW the toggle existed still could not find it on a
  // phone, because an app view opens at shellMode 'none', so it arrives with no
  // header and no clue one exists, and the toggle is one word at the end of the
  // width-preset row inside the fourth tab. One tab-switch away is only cheap
  // once you know which tab. So the row is back, and this comment is the
  // evidence rather than a second opinion.
  //
  // The paste half is the invariant and never moved: whatever the app
  // contributes must never include it, since a contributed copy would show
  // twice on any page already rendering a Stage, which is what promoting it
  // into the fab was for.
  const { shell } = makeShell({ browserStore: { repo: '' } });
  const labels = (shell.menu || []).map(m => m.label.toLowerCase());
  assert.equal(labels.some(l => l.includes('paste')), false,
    'the paste is built into the fab; a contributed copy would show twice');
  // The header row alone: the Dock row left the menu on 2026-12-08 (a view
  // docks by a drag onto the dock's zones, or by its ?dock= address).
  assert.deepEqual(labels, ['hide the header']);
});

test('pasteAnywhere survives as the fab handle, since it is what the scan looks for', async () => {
  const { shell } = withClipboard([{ name: 'one.csv' }]);
  assert.equal(typeof shell.pasteAnywhere, 'function');
  await shell.pasteAnywhere();
  assert.equal(shell.view, 'stage', 'one implementation, and the fab is one of its triggers');
});

test('the long press is still the only chrome route: no second button in the markup', () => {
  // The header carried one for a day and it came out (2026-08-19), leaving the
  // menu row as the phone's only intake. Asserted because the failure mode is
  // silent in both directions: a re-added button nobody decided on, or the
  // handle the fab reaches for quietly renamed.
  assert.equal(/<button @click="pasteAnywhere\(\)"/.test(page), false,
    'a paste button in the chrome is a decision, not something to drift back in');
  assert.match(page, /async pasteAnywhere\(\)/,
    'and the call the fab scans for must still be here');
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
  win.StageIntake = {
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
  shell.takeAppDrop = (dt) => { taken.push(dt); };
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
  const w2 = win(doc());
  frame.contentWindow = w2;
  shell.wireFrame(frame);
  w2.fire('drop', drop());
  assert.equal(taken.length, 3, 'a new Window is wired at the next scan, without waiting for load');
});

// A link dropped on a framed page goes to the app, unless the page keeps it:
// a drop the page prevented, one over a field, or one inside `data-own-drop`.
test('a framed page hands a link drop to the app unless it keeps the drop', () => {
  const { shell } = makeShell({ browserStore: { repo: '' } });
  const taken = [];
  shell.takeAppDrop = (dt) => { taken.push(dt); };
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
