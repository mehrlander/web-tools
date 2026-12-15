// Opens the fab's Traffic floor page on whatever the page has called since it
// loaded (gh-boot's ledgers, window.__jobs and window.__traffic).
//
//   npm run shot -- app/index.html --script node/render/scenarios/fab-traffic.mjs
export default async (page) => {
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    const el = [...document.querySelectorAll('[x-data]')].find(e => (e.getAttribute('x-data') || '').startsWith('fab'));
    window.Alpine.$data(el).openFloor('traffic');
  });
  await page.waitForTimeout(1000);
};
