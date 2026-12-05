// screenshot.mjs interaction scenario: the header's find pill filtering a
// declared list that has no filter box of its own (kits/list-filter.js,
// inquiry view-search-9l12tr, question 1). Run on a view with such a list,
// such as the Map's Patterns tab; presses Ctrl+F and types Q (default "list").
//
//   node node/render/screenshot.mjs app/index.html --query 'view=map&tab=patterns' \
//     --script node/render/scenarios/list-filter.mjs \
//     --out node/.preview/list-filter.png
//
// Add --width 390 --height 844 --touch for the phone shot.
export default async function (page) {
  await page.waitForFunction(() => window.Alpine && window.__app && window.ListFilter, null, { timeout: 30000 });
  await page.waitForTimeout(6000);
  await page.keyboard.press('Control+f');
  await page.waitForTimeout(500);
  await page.keyboard.type(process.env.Q || 'list');
  await page.waitForTimeout(1200);
}
