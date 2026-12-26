// The floor panel's Questions page, read through its own loader. cdn.mjs answers
// the read of web-tools-private lists/questions.json from the checkout beside
// this one, so the page shows that checkout's questions; the token is a stand-in,
// since nothing reaches GitHub.
//
//   npm run shot -- app/index.html --width 1280 --height 800 --script node/render/scenarios/fab-questions-page.mjs
//   npm run shot -- app/index.html --width 390 --height 844 --touch --script node/render/scenarios/fab-questions-page.mjs
//
// The script throws where the page shows no question. It ends with the
// panel-tip open on the first question asked more than once.
//
// test:browser: needs=web-tools-private app/index.html --width 1280 --height 800

export default async function (page) {
  await page.waitForSelector('[x-data*="fab()"]', { state: 'attached', timeout: 20000 });
  await page.evaluate(() => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    d._savedToken = () => 'stand-in';
    d.openFloor('questions');
  });
  await page.waitForSelector('[data-fab-question]', { state: 'visible', timeout: 15000 });
  await page.waitForTimeout(800);
  const seen = await page.evaluate(() => {
    const p = document.querySelector('[data-fab-floor-list="questions"]');
    const rows = [...p.querySelectorAll('[data-fab-question]')];
    return { questions: rows.length, repeated: rows.filter(r => +r.dataset.times > 1).length,
      marks: p.querySelectorAll('[data-fab-question-session]').length,
      first: p.querySelector('[data-fab-question-link]')?.getAttribute('href') };
  });
  console.log('questions:', JSON.stringify(seen));
  if (!seen.questions) throw new Error('the Questions page: ' + JSON.stringify(seen));
  // Open the panel-tip on the first question asked more than once, from its
  // first session's mark, so the shot shows that session's askings.
  const mark = page.locator('[data-fab-question]:not([data-times="1"]) [data-fab-question-session]').first();
  if (await mark.count()) {
    await mark.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);       // a scroll closes the panel-tip, so let it settle first
    await mark.click();
    await page.waitForTimeout(500);
  }
}
