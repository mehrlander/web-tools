// kits/pill-drag.js: the click a drop's release fires is swallowed however
// late it arrives, and only that one (budget-drs#179). A drop handler that
// redraws a long list can hold the click back past any fixed deadline, and
// the late click then reached the label and undid the drop.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, repoRoot } from './bootstrap.mjs';

const { window } = makeWindow({ html: `<!doctype html><html><body>
  <span id="pill" data-pill-drag="repo" data-pill-from="row" data-pill-scope="s">repo</span>
  <div id="zone" data-pill-zone="list" data-pill-scope="s"></div></body></html>` });
const doc = window.document;
doc.elementFromPoint = () => doc.getElementById('zone');
window.eval(readFileSync(path.join(repoRoot, 'lib/kits/pill-drag.js'), 'utf8'));

const pill = doc.getElementById('pill');
const fire = (type, x = 0, y = 0, extra = {}) => {
  const e = new window.Event(type, { bubbles: true, cancelable: true });
  Object.assign(e, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: y, ...extra });
  pill.dispatchEvent(e);
};
const click = () => pill.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
let taps = 0;
pill.addEventListener('click', () => taps++);

const drops = [];
const realNow = Date.now;
window.PillDrag.on('s', { drop(d) {
  drops.push(d);
  // A long synchronous redraw: the release's click comes well past 400 ms.
  const t = realNow() + 1500;
  Date.now = () => t;
} });

test('the click after a slow drop is swallowed, and the next tap is not', () => {
  try {
    fire('pointerdown', 0, 0);
    fire('pointermove', 20, 0);
    fire('pointerup', 20, 0);
    assert.deepEqual(drops.map((d) => d.zone), ['list'], 'the drop lands');
    click();
    assert.equal(taps, 0, 'the late click of the release is the drag\'s');
    fire('pointerdown', 0, 0);
    fire('pointerup', 0, 0);
    click();
    assert.equal(taps, 1, 'a later tap reaches the label');
  } finally { Date.now = realNow; }
});

test('a release that fires no click does not swallow the next tap', () => {
  fire('pointerdown', 0, 0);
  fire('pointermove', 20, 0);
  fire('pointerup', 20, 0);
  assert.equal(drops.length, 2);
  // No click follows (an iPhone long press); the next press clears the flag.
  fire('pointerdown', 0, 0);
  fire('pointerup', 0, 0);
  click();
  assert.equal(taps, 2, 'the tap after a clickless release is a tap');
  Date.now = realNow;
});

test('a key press also clears a pending swallow', () => {
  fire('pointerdown', 0, 0);
  fire('pointermove', 20, 0);
  fire('pointerup', 20, 0);
  Date.now = realNow;
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  click();
  assert.equal(taps, 3);
});
