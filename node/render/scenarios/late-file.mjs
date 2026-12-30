// A page whose own file comes late says what it waits for and is drawn when the file is
// in (lib/gh-boot.js). The floor button used to start Alpine after 13.5 seconds, and the
// page was then blank for good.
//
// test:browser: pages/links.html --width 390
import assert from 'node:assert/strict';

export default async function (page) {
  const LATE = /\/lib\/kits\/repo-address\.js/;
  await page.route(LATE, async (route) => { await new Promise((r) => setTimeout(r, 17000)); return route.fallback(); }, { times: 1 });
  await page.reload();
  await page.locator('[data-slot="boot-failed"]').waitFor({ timeout: 25000 });
  assert.match(await page.locator('[data-slot="boot-failed"]').innerText(), /This page is still loading\s+lib\/kits\/repo-address\.js has not come in 15 seconds/);
  assert.equal(await page.evaluate(() => !!window.Alpine), false, 'nothing starts Alpine meanwhile');
  await page.waitForFunction(() => /\S/.test(document.querySelector('[x-data="links"]')?.innerText || '') && !document.querySelector('[data-slot="boot-failed"]'), null, { timeout: 25000 });
  assert.match(await page.evaluate(() => window.__notes.map((n) => n.message).join()), /repo-address\.js has not come/);
}
