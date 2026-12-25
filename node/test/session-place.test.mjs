// alpineComponents/session-brief.js: the session panel's place, its tab and
// the turn on its Turns tab, as an app address names them (docs/APP.md,
// Addresses: `&itemtab=` and `&at=`, record-addresses-j78nq4 questions 2
// and 3). Pinned here: an `at` option opens the Turns tab on the turn holding
// that instant, the instant pages/turn.html's `#at=` names; and the panel
// reports its tab and selected turn to its host through `onPlace`, with the
// turn named by the instant of its ask, so the reported value reopens it.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, tick, repoRoot, captureAlpineErrors } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const at = (m) => '2026-10-01T10:' + String(m).padStart(2, '0') + ':00Z';
const record = {
  schema: 13, short: 'ab12cd34', day: '2026-10-01', started: at(0), ended: at(30), repos: [],
  prompts: [{ at: at(0), text: 'Plan the launch' }, { at: at(10), text: 'Check the budget' }, { at: at(20), text: 'Write it up' }],
  replies: [{ at: at(5), text: 'The launch plan is ready.' }, { at: at(15), text: 'The budget holds.' }, { at: at(25), text: 'Written.' }],
};

const { window, problems } = makeWindow({ html: '<html><body><div id="t" x-data="sessionBrief(window.__t)"></div></body></html>' });
window.claudeMark = { svg: () => '<svg></svg>' };
window.gh = { load: async () => {} };
window.GH = fakeGH().GH;
window.readAloud = {};
window.TitleTip = {};
window.ClosingState = {};
window.chatRender = { ready: async () => {}, message: (t) => { const d = window.document.createElement('div'); d.textContent = t.md; return d; } };
for (const file of ['lib/vanilla-bundle.js', 'lib/kits/repo-address.js', 'lib/kits/closing-state.js', 'lib/kits/repo-sessions-cache.js',
                    'lib/kits/session-render.js', 'lib/kits/swipe-deck.js', 'lib/kits/linked-swiper.js', 'lib/kits/turn-views.js']) {
  new window.Function('window', readFileSync(path.join(repoRoot, file), 'utf8'))(window);
}
window.sessionExport = { index: () => ({ el: window.document.createElement('div') }) };
window.Element.prototype.scrollIntoView = function () {};
window.Element.prototype.scrollTo = function () {};
const places = [];
// The ask of the second turn, a few seconds early, as a caption hook stamps it.
// Each place is copied into this realm, since deepEqual compares prototypes.
window.__t = { record, repo: 'me/private', framed: true, at: '2026-10-01T10:09:58Z', onPlace: (p) => places.push({ ...p }) };
const { default: Alpine } = await import('alpinejs/dist/module.esm.js');
window.Alpine = Alpine;
captureAlpineErrors(Alpine);
new window.Function(readFileSync(path.join(repoRoot, 'lib/alpine-bundle.js'), 'utf8'))();
new window.Function(readFileSync(path.join(repoRoot, 'lib/kits/session-record.js'), 'utf8') + readFileSync(path.join(repoRoot, 'lib/alpineComponents/session-brief.js'), 'utf8'))();
Alpine.start();
const el = window.document.getElementById('t');
const d = Alpine.$data(el);
const until = async (ok) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 20)); return ok(); };
await until(() => d.tSel !== '');
await tick(4);

test('mounting is quiet', () => assert.deepEqual(problems, []));

test('an `at` opens the Turns tab on the turn holding that instant', () => {
  assert.equal(d.pane, 'turns');
  assert.equal(d.tSel, '1', 'the second turn, whose ask opened two seconds after the instant');
});

test('the panel reports its turn by its ask\'s instant, and its tab as it changes', async () => {
  assert.deepEqual(places.at(-1), { tab: 'turns', at: at(10) }, 'the selected turn, named by the value that reopens it');
  d.goTurn(2);
  await tick(4);
  assert.deepEqual(places.at(-1), { tab: 'turns', at: at(20) });
  d.show('overview');
  await tick(4);
  assert.deepEqual(places.at(-1), { tab: 'overview', at: '' }, 'off the Turns tab, no turn rides');
});
