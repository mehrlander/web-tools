// screenshot.mjs interaction scenario: Ctrl+F inside a deck (inquiry
// view-search-9l12tr, question 3). Opens docs/loader.md in the finder's file
// deck, presses Ctrl+F, and types a word, so the shot shows the find bar
// under the deck's header and the matches marked in the file. W=<word> finds
// something else.
//
//   node node/render/screenshot.mjs app/index.html \
//     --script node/render/scenarios/deck-find.mjs \
//     --out node/.preview/deck-find.png
//
// Add --width 390 --height 844 --touch for the phone shot.
export default async function (page) {
  await page.waitForFunction(() => window.Alpine && window.__app && window.DeckFind, null, { timeout: 30000 });
  await page.waitForSelector('[x-data="quickFind()"]', { state: 'attached', timeout: 20000 });
  await page.evaluate(async () => {
    const el = document.querySelector('[x-data="quickFind()"]');
    await window.Alpine.$data(el).readAddr({ repo: 'mehrlander/web-tools', ref: '', path: 'docs/loader.md' });
  });
  await page.waitForTimeout(4000);
  await page.keyboard.press('Control+f');
  await page.waitForTimeout(400);
  await page.keyboard.type(process.env.W || 'loader');
  await page.waitForTimeout(800);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(800);
}
