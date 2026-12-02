// The suite's jsdom patch (bootstrap.mjs) empties a MutationObserver's list of
// nodes on disconnect. This fails when a jsdom upgrade stops the patch from
// applying, instead of the suite silently slowing down.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { makeWindow, observerPatched } from './bootstrap.mjs';

const require = createRequire(import.meta.url);

test('the jsdom observer patch applies and keeps the node list from growing', () => {
  assert.ok(observerPatched, 'bootstrap.mjs could not patch MutationObserver-impl.js; check jsdom');
  const { implForWrapper } = require('jsdom/lib/generated/idl/utils.js');
  const { window } = makeWindow({ html: '<!doctype html><html><body><div></div></body></html>' });
  const div = window.document.querySelector('div');
  const observer = new window.MutationObserver(() => {});
  for (let i = 0; i < 5; i++) { observer.observe(div, { childList: true }); observer.disconnect(); }
  observer.observe(div, { childList: true });
  assert.equal(implForWrapper(observer)._nodeList.length, 1);
});
