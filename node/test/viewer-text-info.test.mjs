// alpineComponents/viewer.js: the `textInfo` host option. A text file's header
// shows a button for the FAB's Text tab in place of the lines and size.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, until } from './bootstrap.mjs';

const { window } = makeWindow({
  html: `<!doctype html><html><body>
    <div id="asks" x-data="viewer({ textInfo: true })"></div>
    <div id="bare" x-data="viewer()"></div>
  </body></html>`,
});

const Alpine = await startAlpine(window, ['lib/alpine-bundle.js', 'lib/alpineComponents/viewer.js']);
const data = (id) => Alpine.$data(window.document.getElementById(id));
const text = (d) => Object.assign(d, { file: 'a.md', content: '# T\n', mode: 'raw', meta: null });

// Which of the two the header shows: the button, or the lines and size.
const shows = (id) => {
  const el = window.document.getElementById(id);
  return { button: el.querySelector('[data-viewer-text-info]').style.display !== 'none',
           line: el.querySelector('[x-text="stats"]').style.display !== 'none' };
};

test('the button replaces the lines and size only where the host asks', async () => {
  text(data('asks')); text(data('bare'));
  await until(() => shows('asks').button && shows('bare').line);
  assert.deepEqual(shows('asks'), { button: true, line: false });
  assert.deepEqual(shows('bare'), { button: false, line: true });
});

test('a module that reported its own figures keeps the line', async () => {
  const d = text(data('asks'));
  d.meta = '3 sheets';
  await until(() => shows('asks').line);
  assert.deepEqual(shows('asks'), { button: false, line: true });
  assert.equal(d.stats, '3 sheets');
});

test('the button asks the FAB for its Text tab', async () => {
  const asked = [];
  window.addEventListener('web-tools:open-drawer', (e) => asked.push(e.detail));
  await text(data('asks')).openText();
  assert.equal(JSON.stringify(asked), '[{"tab":"text"}]');
});

test('the header has the button, shown only once a text is open', async () => {
  text(data('asks'));
  assert.ok(await until(() => shows('asks').button));
  data('asks').content = '';
  await until(() => !shows('asks').button);
  assert.equal(shows('asks').button, false);
  assert.ok(window.document.querySelector('#bare [data-viewer-text-info]'), 'one template for every host');
});
