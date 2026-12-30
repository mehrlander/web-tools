// A refused save puts the token form over the page and leaves what was typed there
// (lib/gh-auth.js). Only a real browser can hold this: whether the reader has touched the
// page is the browser's to say, and so is what can be reached under a dialog the page
// holds open.
//
// test:browser: pages/shorter.html --width 390 --height 844 --touch
import assert from 'node:assert/strict';

const FORM = '[data-slot="token-form"]', TEXT = 'textarea >> nth=0', OLD = 'ghp_' + 'o'.repeat(36), NEW = 'ghp_' + 'n'.repeat(36);

export default async function (page) {
  let sent = [];
  await page.route('https://api.github.com/repos/o/r/**', (route) => {
    sent.push(route.request().headers().authorization);
    return route.fulfill({ status: 401, json: { message: 'Bad credentials' } });
  });
  const ask = (method) => page.evaluate((method) => (window.__client ||= new window.GH({ token: window.GH.token(), repo: 'o/r' })).req('contents/a.md', method === 'PUT' ? { method, body: '{}' } : {}).catch(() => {}), method);
  await page.evaluate((t) => window.ghAuth.save(t), OLD);
  await page.locator(TEXT).fill('not saved yet');
  await page.locator(TEXT).press('End');   // a key pressed on the page, which a filled field alone is not
  const typed = () => page.locator(TEXT).inputValue();
  await ask('PUT');
  await page.locator(FORM + ' [name=t]').fill(NEW);
  await page.keyboard.press('Enter');
  await page.locator(FORM + ' [name=back]').click();
  assert.equal(await typed(), 'not saved yet', 'a saved token does not reload a page with work on it');
  assert.equal(await page.locator(FORM).count(), 0);
  await ask('PUT');
  assert.deepEqual(sent.map((s) => s?.slice(-1)), ['o', 'n'], 'and the client made before goes on with the new one');
  // Over a dialog the page holds open, nothing outside which can be reached.
  await page.locator(FORM + ' [name=close]').click();
  await page.evaluate(() => { const d = document.createElement('dialog'); d.id = 'own'; d.textContent = 'The page\'s own'; document.body.append(d); d.showModal(); });
  await ask('PUT');
  await page.locator(FORM + ' [name=close]').click({ timeout: 5000 });
  assert.deepEqual([await page.locator('#own').evaluate((d) => d.open), await typed()], [true, 'not saved yet']);
  // A page nobody has touched reads again with the new token.
  await page.reload();
  await page.waitForFunction(() => window.ghAuth && window.Alpine?.version, null, { timeout: 20000 });
  await ask('GET');
  const [again] = await Promise.all([page.waitForEvent('load', { timeout: 10000 }).then(() => true), page.locator(FORM).evaluate((f, t) => { f.querySelector('[name=t]').value = t; f.querySelector('form').requestSubmit(); }, OLD)]);
  assert.equal(again, true);
}
