// The floor panel's Questions page, read through its own loader. cdn.mjs answers
// the read of web-tools-private lists/questions.json from the checkout beside
// this one, so the page shows that checkout's questions; the token is a stand-in,
// since nothing reaches GitHub.
//
//   npm run shot -- app/index.html --width 1280 --height 800 --script node/render/scenarios/fab-questions-page.mjs
//   npm run shot -- app/index.html --width 390 --height 844 --touch --script node/render/scenarios/fab-questions-page.mjs
//
// The script throws where the page shows no question.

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
    const p = document.querySelector('[data-fab-floor-page="questions"]');
    return { questions: p.querySelectorAll('[data-fab-question]').length, hits: p.querySelectorAll('[data-fab-question-hit]').length,
      first: p.querySelector('[data-fab-question-link]')?.getAttribute('href') };
  });
  console.log('questions:', JSON.stringify(seen));
  if (!seen.questions) throw new Error('the Questions page: ' + JSON.stringify(seen));
}
