// The floor panel's Prompts page, read through its own loader. cdn.mjs answers
// the reads of web-tools-private lists/prompts.json, lists/questions.json and
// lists/finds.json from the checkout beside this one, so the page shows that
// checkout's prompts; the token is a stand-in, since nothing reaches GitHub.
// The shots show the owner's own prompts: keep them out of public places.
//
//   npm run shot -- app/index.html --width 1280 --height 800 --script node/render/scenarios/fab-prompts-page.mjs
//   npm run shot -- app/index.html --width 390 --height 844 --touch --script node/render/scenarios/fab-prompts-page.mjs
//
// The script throws where the page shows no prompt. It ends with the
// panel-tip open on the first prompt that has a find near it, else one that
// yielded a question.
//
// test:browser: needs=web-tools-private app/index.html --width 1280 --height 800

export default async function (page) {
  await page.waitForSelector('[x-data*="fab()"]', { state: 'attached', timeout: 20000 });
  await page.evaluate(() => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    d._savedToken = () => 'stand-in';
    d.openFloor('prompts');
  });
  await page.waitForSelector('[data-fab-prompt]', { state: 'visible', timeout: 20000 });
  await page.waitForTimeout(800);
  const seen = await page.evaluate(() => {
    const p = document.querySelector('[data-fab-floor-page="prompts"]');
    const vis = (sel) => [...p.querySelectorAll(sel)].filter(e => e.style.display !== 'none').length;
    return { rows: p.querySelectorAll('[data-fab-prompt]').length, questions: vis('[data-fab-prompt-questions]'),
             finds: vis('[data-fab-prompt-finds]'), first: p.querySelector('[data-fab-prompt-link]')?.getAttribute('href') };
  });
  console.log('prompts:', JSON.stringify(seen));
  if (!seen.rows) throw new Error('the Prompts page: ' + JSON.stringify(seen));
  const mark = page.locator('[data-fab-prompt-finds]:visible, [data-fab-prompt-questions]:visible').first();
  if (await mark.count()) {
    await mark.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);       // a scroll closes the panel-tip, so let it settle first
    await mark.click();
    await page.waitForTimeout(500);
  }
}
