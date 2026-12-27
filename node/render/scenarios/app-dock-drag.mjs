// The dock's drag (kits/shell-dock.js, viewDragStart), staged with real drag
// events on the header's tabs, and the launcher's long-press menu, which has
// carried no Dock row since 2026-12-08.
//
//   npm run shot -- app/index.html --query view=lists --width 1440 --height 900 \
//     --script node/render/scenarios/app-dock-drag.mjs
//
// STATE=drag   the Map tab mid-drag, both zones lit, Beside under the pointer  (the default)
// STATE=side   the Map tab dropped on Beside
// STATE=below  the Map tab dropped on Below
// STATE=menu   the launcher's long-press menu, which must show no Dock row
//
// Each drop state also prints the address the drop wrote, so a run shows the
// ?dock= and ?dockat= it left.
//
// test:browser: app/index.html --query view=lists --width 1440 --height 900

const STATE = process.env.STATE || 'drag';

export default async (page) => {
  await page.waitForFunction(() => window.Alpine && document.querySelector('[data-nav="map"]')
    && document.querySelector('[x-data^="fab"]'), null, { timeout: 20000 });
  await page.waitForTimeout(600);

  if (STATE === 'menu') {
    await page.evaluate(() => window.Alpine.$data(document.querySelector('[x-data^="fab"]')).openRadial());
    await page.waitForTimeout(500);
    if (await page.locator('[data-fab-radial-item^="page:Dock"], [data-fab-radial-item="page:Undock"]').count())
      throw new Error('the ring carries a Dock circle');
    return;
  }

  // The mouse comes over the tab first, which brings the drag's file.
  await page.hover('[data-nav="map"]');
  await page.waitForFunction(() => window.__app.VIEW_DRAG);
  const zone = STATE === 'below' ? 'below' : 'side';
  await page.evaluate(async (zone) => {
    const dt = new DataTransfer();
    const fire = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
    const tab = document.querySelector('[data-nav="map"]');
    fire(tab, 'dragstart');
    await new Promise(r => setTimeout(r, 50));
    fire(document.body, 'dragenter');
    await new Promise(r => setTimeout(r, 150));
    const z = document.querySelector('[data-dock-zone="' + zone + '"]');
    fire(z, 'dragenter');
    fire(z, 'dragover');
    window.__dockDrag = { dt, fire, tab, z };
  }, zone);
  await page.waitForTimeout(300);
  if (STATE === 'drag') return;

  await page.evaluate(() => {
    const { fire, tab, z } = window.__dockDrag;
    fire(z, 'drop');
    fire(tab, 'dragend');
  });
  await page.waitForTimeout(1500);
  console.log('address: ' + await page.evaluate(() => location.search));
};
