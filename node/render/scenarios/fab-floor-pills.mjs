// The floor panel's bar of subjects, its footer tools, and a real touch
// swipe between subjects, at phone width.
//
//   FAB_FLOOR_SHOTS=<dir> npm run shot -- app/index.html --width 390 --height 844 \
//     --touch --script node/render/scenarios/fab-floor-pills.mjs
//
// FAB_FLOOR_SHOTS saves bar.png (the panel on Branches), tools.png (the footer's
// Console tool open), and swipe-before.png, swipe-mid.png (finger still
// down) and swipe-after.png for a touch swipe left on the body, from Branches to
// Topics. The swipe is raw touch input (Input.dispatchTouchEvent), so the
// browser's own scrolling moves the snap track, as a finger would; Chromium's
// Input.synthesizeScrollGesture did not reach the track in this harness. The harness's
// own shot is the last state. The script throws where a state does not arrive.

import path from 'node:path';

export default async function (page) {
  await page.waitForSelector('[x-data*="fab()"]', { state: 'attached', timeout: 20000 });
  const dir = process.env.FAB_FLOOR_SHOTS || '';
  const shot = async (name) => { if (dir) await page.screenshot({ path: path.join(dir, name) }); };
  const state = () => page.evaluate(() => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    const t = document.querySelector('[data-fab-floor-track]');
    return { bottom: d.bottom, tools: [...document.querySelectorAll('[data-fab-floor-footer] [role=tab]')].map(t => t.getAttribute('aria-label')), left: t ? Math.round(t.scrollLeft) : null, width: t ? t.clientWidth : null,
             pills: [...document.querySelectorAll('[data-fab-bottom-tabs] [role="tab"]')].map(p => p.querySelector('span').textContent.trim()),
             bar: Math.round(document.querySelector('[data-fab-bottom-head]').getBoundingClientRect().height) };
  });

  await page.evaluate(() => Alpine.$data(document.querySelector('[x-data*="fab()"]')).openFloor('branches'));
  await page.waitForSelector('[data-fab-floor-track]', { state: 'visible', timeout: 5000 });
  await page.waitForTimeout(800);
  const bar = await state();
  console.log('bar:', JSON.stringify(bar));
  if (bar.pills.join() !== 'New,Branches,Topics,Standing,Finds,Questions,Stage') throw new Error('the bar holds ' + bar.pills.join());
  if (await page.locator('[data-fab-bottom-calls], [data-fab-floor-page="calls"]').count()) throw new Error('the retired Calls page is still reachable');
  await shot('bar.png');

  await page.click('[data-fab-floor-footer] [aria-label="Console"]');
  await page.waitForTimeout(500);
  const tools = await state();
  console.log('tools:', JSON.stringify(tools));
  if (tools.bottom !== 'console' || tools.tools.join() !== 'Console,Probe,Notes,Peek') throw new Error('the footer did not open the console: ' + JSON.stringify(tools));
  await shot('tools.png');

  await page.click('[data-fab-bottom-branches]');
  await page.waitForTimeout(600);
  await shot('swipe-before.png');
  const box = await page.locator('[data-fab-floor-track]').boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const y = Math.round(box.y + 80);
  let x = Math.round(box.x + box.width * 0.82);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 0; i < 12; i++) {
    x -= Math.round(box.width * 0.055);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    await page.waitForTimeout(16);
  }
  const mid = await state();
  console.log('swipe, finger down:', JSON.stringify(mid));
  if (!(mid.left % mid.width > 1 && mid.width - (mid.left % mid.width) > 1)) throw new Error('the track did not follow the finger: ' + JSON.stringify(mid));
  await shot('swipe-mid.png');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(900);
  const after = await state();
  console.log('swipe:', JSON.stringify(after));
  if (after.bottom !== 'topics') throw new Error('a swipe left from Branches did not land on Topics: ' + JSON.stringify(after));
  if (after.tools.join() !== 'Console,Probe,Notes,Peek') throw new Error('the footer tools changed after the swipe');
  await shot('swipe-after.png');
}
