// python/build-tooltips.py: the tooltips a file declares. A comment that shows
// how one is written declares none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { py } from './python.mjs';
import { put, scratch } from './scratch-git.mjs';

test('PanelTip.wire in a comment is not a tooltip', () => {
  const dir = put(scratch(), { 'a.js': '// PanelTip.wire(el, fn) shows a panel.\nPanelTip.wire(button, show);\n' });
  const rows = py('python/build-tooltips.py', 'm.ROOT = m.Path(args)\nm.scan("a.js")', { args: dir });
  assert.deepEqual(rows.map(r => [r[0], r[1]]), [[2, 'panel-tip']]);
});
