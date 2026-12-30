// What an Alpine expression or a tap handler throws is in the page's record with its own
// words (lib/alpine-bundle.js, crossOrigin). Only a real browser can hold this: it is the
// browser that gives the page "Script error." in place of an error from another site's
// script.
//
// test:browser: pages/approve.html
import assert from 'node:assert/strict';

export default async function (page) {
  await page.waitForFunction(() => window.Alpine?.version, null, { timeout: 20000 });
  await page.evaluate(() => {
    const el = document.createElement('div');
    el.setAttribute('x-data', '{}');
    el.innerHTML = '<b x-text="noSuchRow.name"></b><button id="broken-tap" @click="noSuchTap()">Tap</button>';
    document.body.append(el);
  });
  await page.evaluate(() => document.getElementById('broken-tap').click());
  await page.waitForFunction(() => window.__notes.length > 1);
  assert.deepEqual(await page.evaluate(() => window.__notes.map((n) => [n.message, n.why])), [
    ['noSuchRow is not defined', 'Nothing caught this error, in noSuchRow.name'],
    ['noSuchTap is not defined', 'Nothing caught this error, in noSuchTap()'],
  ]);
}
