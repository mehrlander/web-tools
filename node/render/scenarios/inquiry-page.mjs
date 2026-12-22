// Shoot pages/inquiry.html on a real record, read from the web-tools-private
// checkout beside this one through a placeholder token, as
// placeholder-token.mjs does for the shortcut pages.
//
//   SHOT_GIT_API=1 npm run shot -- pages/inquiry.html --hash "id=finds-log-0td19o" \
//     --script node/render/scenarios/inquiry-page.mjs --measure
//
// SHOT_GIT_API=1 answers each pull request the record names from the
// registry's activity cache (cdn.mjs gitEvidence), the nearest record of a
// pull request's state a render without network has.
//
// PANE=<timeline|sessions|record> taps that tab once the page has drawn, the
// way a phone reader reaches it; the tabs show below lg only. Q=<n> taps the
// question n's number, which marks it and scrolls to it. HOVER=<n> rests the
// pointer on the n-th session row, which marks that session's other
// appearances.
export default async (page) => {
  await page.evaluate(() => { try { localStorage.setItem('ghToken', 'local-preview'); } catch {} });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-part="questions"]', { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(2500);
  if (process.env.PANE) {
    await page.evaluate((p) => {
      const b = [...document.querySelectorAll('[data-part="tabs"] button')].find((x) => x.textContent.trim().toLowerCase().startsWith(p));
      b?.click();
    }, process.env.PANE);
    await page.waitForTimeout(800);
  }
  if (process.env.Q) {
    await page.evaluate((n) => document.querySelector('#q' + n + ' button')?.click(), process.env.Q);
    await page.waitForTimeout(800);
  }
  if (process.env.HOVER) {
    const row = page.locator('[data-part="sessions"] [data-who]').nth(Number(process.env.HOVER));
    await row.hover().catch(() => {});
    await page.waitForTimeout(400);
  }
};
