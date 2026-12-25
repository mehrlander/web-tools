// A page whose library does not all arrive says so (lib/gh-auth.js, "A page that
// did not start"). Only a real browser can hold this: which event the end of a
// module script raises, and what document.readyState is by then, are the browser's.
//
// test:browser: pages/index.html
import assert from 'node:assert/strict';

const NOTICE = '[data-slot="boot-failed"]';

export default async function (page) {
  assert.equal(await page.locator(NOTICE).count(), 0, 'a page that starts says nothing');
  await page.route(/\/alpine-bundle\.js/, (route) => route.fulfill({ status: 503, json: { message: 'Service unavailable' } }));
  await page.reload();
  await page.locator(NOTICE).waitFor({ timeout: 20000 });
  assert.match(await page.locator(NOTICE).innerText(), /This page did not start\s+Failed to load script lib\/alpine-bundle\.js: .*503/);
  const box = await page.locator(NOTICE).boundingBox();
  assert.ok(box.y >= 0 && box.y < 40, 'the notice is at the top of the screen, at ' + box.y);
  await page.unroute(/\/alpine-bundle\.js/);
  await page.locator(NOTICE + ' [name=reload]').click();
  await page.locator('[x-data]').first().waitFor({ state: 'attached' });
  await page.waitForFunction(() => window.Alpine?.version && !document.querySelector('[data-slot="boot-failed"]'), null, { timeout: 20000 });
}
