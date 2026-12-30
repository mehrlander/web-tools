// fab.js's guardFocusZoom: on an iPhone or iPad the top document's viewport tag
// gains maximum-scale=1, so a field under 16px does not zoom the page, and
// elsewhere the tag is left alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const src = readFileSync(path.join(repoRoot, 'lib/alpineComponents/fab.js'), 'utf8');
const body = src.slice(src.indexOf('const guardFocusZoom'), src.indexOf('guardFocusZoom(window);'));
// own way: the guard is private to fab.js, and is run alone on a stand-in window
const guard = new Function(body + '; return guardFocusZoom;')();
const run = (userAgent, maxTouchPoints, content = 'width=device-width') => {
  const meta = { content };
  const win = { navigator: { userAgent, maxTouchPoints }, document: { querySelector: () => meta } };
  win.top = win;
  guard(win); guard(win);
  return meta.content;
};

test('the focus zoom is stopped on iPhone and iPad alone, once', () => {
  assert.equal(run('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0)', 5), 'width=device-width, maximum-scale=1');
  assert.equal(run('Mozilla/5.0 (Macintosh; Intel Mac OS X)', 5), 'width=device-width, maximum-scale=1');
  assert.equal(run('Mozilla/5.0 (Macintosh; Intel Mac OS X)', 0), 'width=device-width');
  assert.equal(run('Mozilla/5.0 (Linux; Android 16)', 5), 'width=device-width');
});
