// kits/lineup.js: one page drawn several ways under a strip of pills. The
// strip, the regions and `#v=` in the address have to say the same option,
// whichever of a pill, a link or Back chose it.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, runLib, until } from './bootstrap.mjs';

const OPTIONS = [{ key: 'rows', name: 'Rows', say: 'one line each' }, { key: 'tiles', name: 'Tiles' }, { key: 'Bars', name: 'Bars', mark: 'X' }];
const page = (hash = '') => {
  const { window: w } = makeWindow({
    url: 'https://localhost/lineup.html' + hash,
    html: '<!doctype html><body><main id="at"><ul data-lineup-option="rows"></ul><div data-lineup-option="tiles Bars"></div></main></body>',
  });
  runLib(w, 'lib/vanilla-bundle.js', 'lib/kits/url-params.js', 'lib/kits/lineup.js');
  const said = [];
  w.addEventListener('lineup:change', (e) => said.push(e.detail.key));
  const handle = w.Lineup.mount({ options: OPTIONS, at: '#at' });
  const drawn = () => ({
    key: handle.key,
    pressed: [...w.document.querySelectorAll('[data-lineup-pill][aria-pressed="true"]')].map((b) => b.dataset.lineupPill),
    shown: [...w.document.querySelectorAll('[data-lineup-option]')].filter((x) => !x.hidden).map((x) => x.dataset.lineupOption),
    hash: w.location.hash,
  });
  return { w, handle, said, drawn };
};

test('the first option is drawn where the address names none, and the address then names it', () => {
  const { drawn, said, w } = page();
  assert.deepEqual(drawn(), { key: 'rows', pressed: ['rows'], shown: ['rows'], hash: '#v=rows' });
  assert.deepEqual(said, ['rows'], 'announced once at mount');
  assert.equal(w.document.querySelector('[data-lineup-pill="Bars"]').textContent, 'X · Bars');
});

test('a pill chooses, and the rest of the fragment is left byte for byte', () => {
  const { w, drawn, said } = page('#gz=H4sI-_%2B&bare&v=tiles');
  assert.deepEqual(drawn().shown, ['tiles Bars']);
  w.document.querySelector('[data-lineup-pill="rows"]').click();
  assert.deepEqual(drawn(), { key: 'rows', pressed: ['rows'], shown: ['rows'], hash: '#gz=H4sI-_%2B&bare&v=rows' });
  assert.deepEqual(said, ['tiles', 'rows']);
});

test('a link to another option of the open page, and Back, choose it', async () => {
  const { w, drawn } = page('#v=rows');
  w.location.hash = '#v=bars';
  await until(() => drawn().key === 'Bars', 'the option the link names');
  assert.deepEqual(drawn().pressed, ['Bars']);
  w.location.hash = '#v=nothing-here';
  w.location.hash = '#v=tiles';
  await until(() => drawn().key === 'tiles', 'an unknown key changes nothing, a known one does');
  w.history.go(-3);
  await until(() => drawn().key === 'rows', 'Back');
});

test('the menu opens under the mark, lists each option, and closes on a choice', () => {
  const { w, drawn } = page();
  const mark = w.document.querySelector('[aria-label="The options"]'), menu = w.document.querySelector('[role="menu"]');
  mark.click();
  assert.equal(menu.hidden, false);
  const rows = [...menu.querySelectorAll('[role="menuitemradio"]')];
  assert.deepEqual(rows.map((r) => r.textContent), ['ARows: one line each', 'BTiles', 'XBars']);
  rows[1].click();
  assert.equal(menu.hidden, true);
  assert.equal(drawn().key, 'tiles');
});

test('an option with no key, or no options at all, is refused', () => {
  const { w } = page();
  assert.throws(() => w.Lineup.mount({ options: [] }), /non-empty/);
  assert.throws(() => w.Lineup.mount({ options: [{ name: 'x' }] }), /option 0 has no key/);
});
